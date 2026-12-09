import { z } from "zod";
import { compareDecimal } from "@/lib/decimal";

export const emailSchema = z.string().trim().email("Enter a valid email address").max(254);

export const passwordSchema = z
  .string()
  .min(8, "Password must be 8 to 72 characters")
  .max(72, "Password must be 8 to 72 characters")
  .regex(/[A-Za-z]/, "Password must include a letter and a number")
  .regex(/\d/, "Password must include a letter and a number");

export const personNameSchema = z.string().trim().min(1, "Enter a name").max(80, "Use 80 characters or fewer");

export const quantityField = z
  .string()
  .trim()
  .regex(/^(?:0|[1-9]\d*)(?:\.\d{1,18})?$/, "Enter grams as a decimal with up to 18 places")
  .refine((value) => {
    const aboveZero = compareDecimal(value, "0");
    const withinCap = compareDecimal(value, "10000");
    return aboveZero === 1 && withinCap !== null && withinCap <= 0;
  }, "Quantity must be greater than 0 and at most 10000 grams");

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Enter your password").max(72, "Password must be 72 characters or fewer"),
});

export const registerSchema = z.object({
  firstName: personNameSchema,
  lastName: personNameSchema,
  email: emailSchema,
  password: passwordSchema,
});

export const chainAccountSchema = z.object({
  network: z.enum(["ETHEREUM", "POLYGON", "SEPOLIA", "AMOY"]),
  address: z
    .string()
    .trim()
    .regex(/^0x[0-9a-fA-F]{40}$/i, "Enter a 20-byte hex address starting with 0x")
    .refine((value) => !/^0x0{40}$/i.test(value), "The zero address cannot be saved"),
});

export const recoverySchema = z.object({
  email: emailSchema,
});

export const profileSchema = z.object({
  firstName: personNameSchema,
  lastName: personNameSchema,
});

export const redeemSchema = z.object({
  quantityGrams: quantityField,
  redemptionMethod: z.enum(["VAULT_PICKUP", "INSURED_DELIVERY"], {
    required_error: "Select a redemption method",
  }),
});
