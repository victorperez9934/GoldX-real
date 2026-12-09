import { emailSchema, passwordSchema, personNameSchema } from "../../common/schemas.js";
import { z } from "zod";

export const registerSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  firstName: personNameSchema,
  lastName: personNameSchema,
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(72),
});
