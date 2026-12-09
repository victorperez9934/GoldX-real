import { Router } from "express";
import { validate } from "../../middleware/validate.js";
import { getHealthHandler } from "./health.controller.js";
import { healthQuerySchema } from "./health.schema.js";

export const healthRouter = Router();

healthRouter.get("/", validate({ query: healthQuerySchema }), getHealthHandler);
