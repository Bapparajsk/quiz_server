import express, { Router } from "express";
import { handleClerkWebhook } from "../../../controllers/webhook/clerk-webhook.controller";
import { asyncHandler } from "../../../utils/asyncHandler.js";

export const clerkWebhookRouter = Router();

clerkWebhookRouter.post(
    "/",
    express.raw({ type: "application/json" }),
    asyncHandler(handleClerkWebhook),
);
