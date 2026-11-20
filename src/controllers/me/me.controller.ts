import type { RequestHandler } from "express";

export const getMe: RequestHandler = async (_req, _res) => {

    console.log("me")

    _res.send().json({ status: "ok" });
};
