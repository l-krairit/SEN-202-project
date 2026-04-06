import express from "express";
import { requireClientSecret } from "../middleware/secrets.js";
import { leaderboardSSE } from "../sse/leaderboard.js";

const router = express.Router();

// Do not apply client secret middleware globally; will use per-route

// GET /v1/leaderboard?range=today|alltime&limit=50
// Query = {range: str, limit: int}
// Res = {range: str, date?: str, entries: [{rank: int, name: str, score: int, time_ms: int}]}
router.get("/", (req, res, next) => {
  requireClientSecret(req, res, () => {
    try {
      const range = req.query.range || "today";
      const limit = Math.min(parseInt(req.query.limit) || 50, 100);

      if (!["today", "alltime"].includes(range)) {
        return res.status(400).json({
          error: "Invalid range parameter",
          details: 'Range must be either "today" or "alltime"',
        });
      }

      const leaderboardData = leaderboardSSE.getLeaderboardData(range, limit);
      res.json(leaderboardData);
    } catch (error) {
      next(error);
    }
  });
});

// GET /v1/leaderboard/stream?range=today|alltime
// Query = {range: str}
// SSE Events: {event: "leaderboard", data: {range: str, entries: [...]}}, {event: "heartbeat", data: {timestamp: int}}
router.get("/stream", (req, res, next) => {
  try {
    const range = req.query.range || "today";

    if (!["today", "alltime"].includes(range)) {
      return res.status(400).json({
        error: "Invalid range parameter",
        details: 'Range must be either "today" or "alltime"',
      });
    }

    // No client secret required for SSE stream
    leaderboardSSE.addClient(res, range);

    // The response is handled by the SSE system
    // No need to call res.json() here
  } catch (error) {
    next(error);
  }
});

export default router;
