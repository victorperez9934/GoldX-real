import { asyncHandler } from "../../common/asyncHandler.js";
import { getHealth } from "./health.service.js";

export const getHealthHandler = asyncHandler(async (req, res) => {
  const verbose = req.query.verbose === "true";
  const report = await getHealth(verbose);
  res.status(report.status === "ok" ? 200 : 503).json(report);
});
