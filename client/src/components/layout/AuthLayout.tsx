import { Link, Navigate, Outlet } from "react-router-dom";
import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { LoadingBlock, StatePanel } from "@/components/feedback/StatePanel";
import { useAuth } from "@/components/auth/AuthProvider";
import { api, isApiError } from "@/lib/api";

export function RequireAuth() {
  const { session, user, isLoading, error, logout } = useAuth();

  if (!session) {
    return <Navigate to="/login" replace />;
  }

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-6">
        <LoadingBlock label="Loading your account" />
      </div>
    );
  }

  if (error || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-6">
        <div className="w-full max-w-lg">
          <StatePanel
            title="Account unavailable"
            description={error?.message ?? "The account could not be loaded."}
            action={
              <Button type="button" onClick={() => void logout()}>
                Return to sign in
              </Button>
            }
          />
        </div>
      </div>
    );
  }

  return <Outlet />;
}

export function RequireCustomer() {
  const { user } = useAuth();

  if (!user) {
    return null;
  }

  if (user.role !== "CUSTOMER") {
    return <Navigate to="/admin" replace />;
  }

  return <Outlet />;
}

export function RequirePremiumAccess() {
  const access = useQuery({ queryKey: ["premium-access"], queryFn: () => api.premiumAccess() });

  if (access.isLoading) {
    return <LoadingBlock label="Checking premium access" />;
  }

  if (access.error || !access.data) {
    return (
      <StatePanel
        title="Premium unavailable"
        description={isApiError(access.error) ? access.error.message : "Premium access could not be loaded."}
      />
    );
  }

  if (!access.data.active && access.data.paymentsOpen) {
    return <Navigate to="/premium" replace />;
  }

  return <Outlet />;
}

export function RequireStaff() {
  const { user } = useAuth();

  if (!user) {
    return null;
  }

  if (user.role === "CUSTOMER") {
    return <Navigate to="/" replace />;
  }

  return <Outlet />;
}

export function GuestOnly({ children }: { children: ReactNode }) {
  const { session, user, isLoading } = useAuth();

  if (session && isLoading) {
    return (
      <div className="flex min-h-40 items-center">
        <LoadingBlock label="Opening your desk" />
      </div>
    );
  }

  if (user) {
    return <Navigate to={user.role === "CUSTOMER" ? "/" : "/admin"} replace />;
  }

  return children;
}

export function AuthLayout() {
  return (
    <div className="grid min-h-screen lg:grid-cols-[minmax(320px,420px)_1fr]">
      <section className="flex flex-col justify-between bg-sidebar px-8 py-10 text-sidebar-foreground">
        <Link to="/login" className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-md bg-gold font-serif text-sidebar">GX</span>
          <span>
            <span className="block font-serif text-2xl tracking-tight">GoldX</span>
            <span className="text-xs tracking-[0.16em] text-sidebar-muted uppercase">Private gold ledger</span>
          </span>
        </Link>
        <div className="hidden max-w-sm space-y-4 lg:block">
          <h1 className="font-serif text-4xl leading-tight tracking-tight">Allocated gold, recorded gram by gram.</h1>
          <p className="text-sm leading-6 text-sidebar-muted">
            Balances, fees, and redemptions come from the GoldX ledger. This desk does not place market orders or
            deliver physical gold.
          </p>
        </div>
        <p className="text-xs text-sidebar-muted">Local MVP. No payment, identity, or custody provider is connected.</p>
      </section>
      <main className="flex items-center justify-center bg-background px-6 py-12">
        <div className="w-full max-w-md">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
