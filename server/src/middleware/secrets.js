import { config } from "../config.js";

export function requireClientSecret(req, res, next) {
  const providedSecret = req.headers["x-client-secret"];

  if (!providedSecret || providedSecret !== config.clientSecret) {
    return res.status(401).json({
      error: "Unauthorized",
      details: "Valid X-Client-Secret header required",
    });
  }

  next();
}

export function requireAdminSecret(req, res, next) {
  const providedSecret = req.headers["x-admin-secret"];

  if (!providedSecret || providedSecret !== config.adminSecret) {
    return res.status(401).json({
      error: "Unauthorized",
      details: "Valid X-Admin-Secret header required",
    });
  }

  next();
}
