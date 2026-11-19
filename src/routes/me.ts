import { Router } from "express";
import { getAuth, requireAuth } from "@clerk/express";

export const meRouter = Router();

meRouter.get("/", requireAuth(), (req, res) => {
  const { userId } = getAuth(req);
  res.json({ userId });
});
