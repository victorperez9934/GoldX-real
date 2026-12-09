import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { useAuth } from "@/components/auth/AuthProvider";
import { isApiError } from "@/lib/api";
import { loginSchema, recoverySchema, registerSchema } from "@/lib/schemas";
import { useState } from "react";

export function LoginPage() {
  const navigate = useNavigate();
  const { login } = useAuth();
  const form = useForm({ resolver: zodResolver(loginSchema), defaultValues: { email: "", password: "" } });
  const [formError, setFormError] = useState<string | null>(null);

  return (
    <form
      className="space-y-6"
      onSubmit={form.handleSubmit(async (values) => {
        setFormError(null);
        try {
          const account = await login(values);
          navigate(account.role === "CUSTOMER" ? "/" : "/admin");
        } catch (error) {
          setFormError(isApiError(error) ? error.message : "Sign in failed");
        }
      })}
      noValidate
    >
      <div>
        <p className="text-xs tracking-[0.18em] text-primary uppercase">Sign in</p>
        <h2 className="mt-2 font-serif text-4xl tracking-tight">Welcome back</h2>
        <p className="mt-2 text-sm text-muted-foreground">Use the password for your GoldX account.</p>
      </div>
      <Field label="Email" htmlFor="email" error={form.formState.errors.email?.message}>
        <Input id="email" type="email" autoComplete="email" {...form.register("email")} />
      </Field>
      <Field label="Password" htmlFor="password" error={form.formState.errors.password?.message}>
        <Input id="password" type="password" autoComplete="current-password" {...form.register("password")} />
      </Field>
      {formError ? <p className="text-sm text-destructive">{formError}</p> : null}
      <Button type="submit" className="w-full" disabled={form.formState.isSubmitting}>
        {form.formState.isSubmitting ? "Signing in" : "Sign in"}
      </Button>
      <p className="text-sm text-muted-foreground">
        <Link to="/recover" className="text-foreground underline-offset-4 hover:underline">
          Password recovery
        </Link>
        <span className="px-2">·</span>
        <Link to="/register" className="text-foreground underline-offset-4 hover:underline">
          Create an account
        </Link>
      </p>
    </form>
  );
}

export function RegisterPage() {
  const navigate = useNavigate();
  const { register: registerAccount } = useAuth();
  const form = useForm({
    resolver: zodResolver(registerSchema),
    defaultValues: { firstName: "", lastName: "", email: "", password: "" },
  });
  const [formError, setFormError] = useState<string | null>(null);

  return (
    <form
      className="space-y-5"
      noValidate
      onSubmit={form.handleSubmit(async (values) => {
        setFormError(null);
        try {
          await registerAccount(values);
          navigate("/");
        } catch (error) {
          setFormError(isApiError(error) ? error.message : "Registration failed");
        }
      })}
    >
      <div>
        <p className="text-xs tracking-[0.18em] text-primary uppercase">Register</p>
        <h2 className="mt-2 font-serif text-4xl tracking-tight">Open an account</h2>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          Registration creates a customer profile, an internal ledger wallet, and a simulated KYC record. No identity
          document is collected.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="First name" htmlFor="firstName" error={form.formState.errors.firstName?.message}>
          <Input id="firstName" autoComplete="given-name" {...form.register("firstName")} />
        </Field>
        <Field label="Last name" htmlFor="lastName" error={form.formState.errors.lastName?.message}>
          <Input id="lastName" autoComplete="family-name" {...form.register("lastName")} />
        </Field>
      </div>
      <Field label="Email" htmlFor="email" error={form.formState.errors.email?.message}>
        <Input id="email" type="email" autoComplete="email" {...form.register("email")} />
      </Field>
      <Field
        label="Password"
        htmlFor="password"
        error={form.formState.errors.password?.message}
        hint="8 to 72 characters, with a letter and a number."
      >
        <Input id="password" type="password" autoComplete="new-password" {...form.register("password")} />
      </Field>
      {formError ? <p className="text-sm text-destructive">{formError}</p> : null}
      <Button type="submit" className="w-full" disabled={form.formState.isSubmitting}>
        {form.formState.isSubmitting ? "Creating account" : "Create account"}
      </Button>
      <p className="text-sm text-muted-foreground">
        Already registered?{" "}
        <Link to="/login" className="text-foreground underline-offset-4 hover:underline">
          Sign in
        </Link>
      </p>
    </form>
  );
}

export function RecoverPage() {
  const form = useForm({ resolver: zodResolver(recoverySchema), defaultValues: { email: "" } });
  const [checkedEmail, setCheckedEmail] = useState<string | null>(null);

  return (
    <form
      className="space-y-6"
      noValidate
      onSubmit={form.handleSubmit((values) => {
        setCheckedEmail(values.email);
      })}
    >
      <div>
        <p className="text-xs tracking-[0.18em] text-primary uppercase">Recovery</p>
        <h2 className="mt-2 font-serif text-4xl tracking-tight">Password recovery</h2>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          GoldX does not send email and does not issue reset links in this MVP. Sign in with the password chosen at
          registration.
        </p>
      </div>
      <Field label="Email" htmlFor="email" error={form.formState.errors.email?.message}>
        <Input id="email" type="email" autoComplete="email" {...form.register("email")} />
      </Field>
      <Button type="submit" className="w-full">
        Review recovery
      </Button>
      {checkedEmail ? (
        <p className="rounded-lg border border-border bg-card p-4 text-sm leading-6">
          No reset message will be sent to {checkedEmail}. There is no recovery token to redeem.
        </p>
      ) : null}
      <p className="text-sm text-muted-foreground">
        <Link to="/login" className="text-foreground underline-offset-4 hover:underline">
          Back to sign in
        </Link>
      </p>
    </form>
  );
}
