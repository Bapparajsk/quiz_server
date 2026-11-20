import { Router } from "express";
import { asyncHandler } from "../utils/asyncHandler.js";

export const meRouter = Router();

meRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    res.json({ userId: req.userId });
  }),
);
