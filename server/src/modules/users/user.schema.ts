import { z } from "zod";
import { personNameSchema } from "../../common/schemas.js";

export const updateProfileSchema = z
  .object({
    firstName: personNameSchema.optional(),
    lastName: personNameSchema.optional(),
  })
  .refine((value) => value.firstName !== undefined || value.lastName !== undefined, {
    message: "Provide a first name or a last name",
  });
