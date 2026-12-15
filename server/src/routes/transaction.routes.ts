import { Router } from "express";
import { createTransaction } from "../services/transaction.service.js";
import { getCurrentUserId } from "../services/currentUser.service.js";
import { createTransactionSchema, transactionParamsSchema } from "../validators/transaction.validator.js";
import { parse } from "./management.js";
import {
  cancelTransactionController,
  createTransactionController,
  getTransactionOptionsController,
  getTransactionFilterOptionsController,
  listTransactionsController,
} from "../controllers/transaction.controller.js";

export const transactionRouter = Router();

transactionRouter.get("/options", getTransactionOptionsController);
transactionRouter.get("/filter-options", getTransactionFilterOptionsController);
transactionRouter.get("/", listTransactionsController);
transactionRouter.post("/", createTransactionController);
transactionRouter.patch("/:id/cancel", cancelTransactionController);
transactionRouter.put("/:id", async (req, res) => {
  const { id } = parse(transactionParamsSchema, req.params);
  const input = parse(createTransactionSchema, req.body);
  res.json({item: await createTransaction(await getCurrentUserId(), input, id)});
});
