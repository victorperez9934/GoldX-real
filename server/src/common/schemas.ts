import { z } from "zod";
import { assertPasswordAcceptable } from "../modules/auth/passwordPolicy.js";

export const quantitySchema = z
  .string()
  .trim()
  .regex(/^(?:0|[1-9]\d*)(?:\.\d{1,18})?$/, "Enter a gram quantity as a decimal string");

export const pageQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

export const idParamSchema = z.object({
  id: z.string().trim().min(1).max(64),
});

export const emailSchema = z.string().trim().email().max(254).transform((value) => value.toLowerCase());

export const personNameSchema = z.string().trim().min(1).max(80);

export const passwordSchema = z.string().superRefine((value, context) => {
  try {
    assertPasswordAcceptable(value);
  } catch (error) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: error instanceof Error ? error.message : "Password is not acceptable",
    });
  }
});
