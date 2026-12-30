import type { RequestHandler } from "express";
import type { ZodType, ZodTypeDef } from "zod";

export function validateBody<T>(schema: ZodType<T>): RequestHandler {
  return (req, res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      res.status(400).json({
        error: "Invalid request body",
        details: result.error.flatten(),
      });
      return;
    }
    req.body = result.data;
    next();
  };
}

export function validateQuery<T>(
    schema: ZodType<T, ZodTypeDef, unknown>,
): RequestHandler {
  return (req, res, next) => {
    const result = schema.safeParse(req.query);
    if (!result.success) {
      res.status(400).json({
        error: "Invalid query parameters",
        details: result.error.flatten(),
      });
      return;
    }
    res.locals.validatedQuery = result.data;
    next();
  };
}
