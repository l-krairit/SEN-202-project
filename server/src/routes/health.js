import express from "express";
import { getDatabase } from "../db.js";

const router = express.Router();

router.get("/healthz", (req, res) => {
  try {
    // Test database connection
    const db = getDatabase();
    db.prepare("SELECT 1").get();

    res.json({
      status: "ok",
      db: "ok",
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error("Health check failed:", error);
    res.status(500).json({
      status: "error",
      db: "error",
      error: error.message,
      timestamp: new Date().toISOString(),
    });
  }
});

export default router;
