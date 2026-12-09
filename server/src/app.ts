import cors from "cors";
import express from "express";
import helmet from "helmet";
import swaggerUi from "swagger-ui-express";
import { corsOptions } from "./config/cors.js";
import { openApiSpec } from "./docs/openapi.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { notFoundHandler } from "./middleware/notFound.js";
import { apiRateLimit } from "./middleware/rateLimit.js";
import { requestLogger } from "./middleware/requestLogger.js";
import { apiRouter } from "./routes/index.js";

const apiHelmet = helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" },
});

const docsHelmet = helmet({
  contentSecurityPolicy: false,
  crossOriginResourcePolicy: { policy: "cross-origin" },
});

export const app = express();

app.disable("x-powered-by");
app.use((req, res, next) => {
  if (req.path.startsWith("/api/docs")) {
    docsHelmet(req, res, next);
    return;
  }

  apiHelmet(req, res, next);
});
app.use(cors(corsOptions));
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: false }));
app.use(requestLogger);
app.get("/api/openapi.json", (_req, res) => {
  res.json(openApiSpec);
});
app.use("/api/docs", swaggerUi.serve, swaggerUi.setup(openApiSpec, { customSiteTitle: "GoldX API" }));
app.use("/api", apiRateLimit, apiRouter);
app.use(notFoundHandler);
app.use(errorHandler);
