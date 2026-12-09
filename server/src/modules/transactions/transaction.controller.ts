import { asyncHandler } from "../../common/asyncHandler.js";
import { getAuth } from "../../middleware/authenticate.js";
import { transactionService } from "./transaction.service.js";

export const listTransactions = asyncHandler(async (req, res) => {
  const query = req.query as unknown as {
    limit: number;
    offset: number;
    type?: "PURCHASE" | "REDEMPTION" | "TRANSFER" | "MINT" | "BURN";
    status?: "PENDING" | "PROCESSING" | "COMPLETED" | "FAILED" | "REJECTED" | "CANCELLED";
  };
  const result = await transactionService.listForUser(
    getAuth(req).id,
    query.limit,
    query.offset,
    query.type,
    query.status,
  );
  res.json(result);
});

export const getTransaction = asyncHandler(async (req, res) => {
  const auth = getAuth(req);
  const transaction = await transactionService.getForActor(req.params.id ?? "", auth);
  res.json({ transaction });
});
