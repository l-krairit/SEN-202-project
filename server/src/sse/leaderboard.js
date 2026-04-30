import { getDatabase } from "../db.js";
import { getBangkokDayKey } from "../utils/time.js";

class LeaderboardSSE {
  constructor() {
    this.todayClients = new Set();
    this.alltimeClients = new Set();
    this.heartbeatInterval = null;

    this.startHeartbeat();
  }

  addClient(res, range) {
    const client = {
      res,
      range,
      id: Math.random().toString(36).substr(2, 9),
    };

    // Set up SSE headers
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "Cache-Control",
    });

    res.flushHeaders();

    // Send initial connection message
    res.write("event: connected\n");
    res.write(`data: {"message":"Connected to ${range} leaderboard"}\n\n`);
    client.res.flush?.();

    // Add to appropriate client set
    if (range === "today") {
      this.todayClients.add(client);
    } else {
      this.alltimeClients.add(client);
    }

    // Send current leaderboard data immediately
    this.sendLeaderboardUpdate(range);

    // Handle client disconnect
    res.on("close", () => {
      if (range === "today") {
        this.todayClients.delete(client);
      } else {
        this.alltimeClients.delete(client);
      }
    });

    res.on("error", (err) => {
      console.error("SSE client error:", err);
      if (range === "today") {
        this.todayClients.delete(client);
      } else {
        this.alltimeClients.delete(client);
      }
    });

    return client;
  }

  sendToClients(clients, event, data) {
    const deadClients = [];

    for (const client of clients) {
      try {
        client.res.write(`event: ${event}\n`);
        client.res.write(`data: ${JSON.stringify(data)}\n\n`);

        // CRITICAL: Flush immediately after writing
        if (typeof client.res.flush === 'function') {
          client.res.flush();
        }
      } catch (error) {
        console.error("Failed to send to SSE client:", error);
        deadClients.push(client);
      }
    }

    deadClients.forEach((client) => clients.delete(client));
  }

  sendLeaderboardUpdate(range = "both") {
    try {
      if (range === "today" || range === "both") {
        const todayData = this.getLeaderboardData("today", 10);
        this.sendToClients(this.todayClients, "leaderboard", todayData);
      }

      if (range === "alltime" || range === "both") {
        const alltimeData = this.getLeaderboardData("alltime", 10);
        this.sendToClients(this.alltimeClients, "leaderboard", alltimeData);
      }
    } catch (error) {
      console.error("Failed to send leaderboard update:", error);
    }
  }

  getLeaderboardData(range, limit = 50) {
    try {
      const db = getDatabase();
      let query, params;

      // Get top 10 sessions for legacy marking
      let legacySessions = [];
      const legacyNames = new Set();
      const legacySessionIds = new Set();

      // Find all sessions that were ever rank 1 (legacy)
      // For today leaderboard, only consider today; for alltime, consider all
      let legacyQuery, legacyParams;
      if (range === "today") {
        const today = getBangkokDayKey();
        legacyQuery = `
          SELECT session_id, player_name FROM game_sessions
          WHERE status = 'completed' AND day_key = ?
          ORDER BY score DESC, total_time_ms ASC LIMIT 1
        `;
        legacyParams = [today];
      } else {
        legacyQuery = `
          SELECT session_id, player_name FROM game_sessions
          WHERE status = 'completed'
          ORDER BY score DESC, total_time_ms ASC LIMIT 1
        `;
        legacyParams = [];
      }
      legacySessions = db.prepare(legacyQuery).all(...legacyParams);
      legacySessions.forEach((s) => {
        legacyNames.add(s.player_name);
        legacySessionIds.add(s.session_id);
      });

      // Mark legacy_leader in DB for these sessions (idempotent)
      legacySessionIds.forEach((sessionId) => {
        db.prepare(
          "UPDATE game_sessions SET legacy_leader = 1 WHERE session_id = ?"
        ).run(sessionId);
      });

      // Get leaderboard entries
      if (range === "today") {
        const today = getBangkokDayKey();
        query = `
          SELECT player_name, score, total_time_ms, legacy_leader,
                 ROW_NUMBER() OVER (ORDER BY score DESC, total_time_ms ASC) as rank
          FROM game_sessions 
          WHERE status = 'completed' AND day_key = ? 
          ORDER BY score DESC, total_time_ms ASC 
          LIMIT ?
        `;
        params = [today, limit];
      } else {
        query = `
          SELECT player_name, score, total_time_ms, legacy_leader,
                 ROW_NUMBER() OVER (ORDER BY score DESC, total_time_ms ASC) as rank
          FROM game_sessions 
          WHERE status = 'completed' 
          ORDER BY score DESC, total_time_ms ASC 
          LIMIT ?
        `;
        params = [limit];
      }

      const entries = db.prepare(query).all(...params);

      return {
        range,
        date: range === "today" ? getBangkokDayKey() : null,
        entries: entries.map((entry) => ({
          rank: entry.rank,
          name: entry.player_name,
          score: entry.score,
          time_ms: entry.total_time_ms,
          legacy: entry.legacy_leader === 1 ? true : false,
        })),
      };
    } catch (error) {
      console.error("Failed to get leaderboard data:", error);
      // Return empty leaderboard data if database is not available
      return {
        range,
        date: range === "today" ? getBangkokDayKey() : null,
        entries: [],
      };
    }
  }

  startHeartbeat() {
    this.heartbeatInterval = setInterval(() => {
      this.sendToClients(this.todayClients, "heartbeat", {
        timestamp: Date.now(),
      });
      this.sendToClients(this.alltimeClients, "heartbeat", {
        timestamp: Date.now(),
      });
    }, 15000); // Every 15 seconds
  }

  stopHeartbeat() {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = null;
    }
  }

  getClientCount() {
    return {
      today: this.todayClients.size,
      alltime: this.alltimeClients.size,
      total: this.todayClients.size + this.alltimeClients.size,
    };
  }

  closeAllConnections() {
    // Close all client connections
    for (const client of this.todayClients) {
      try {
        client.res.end();
      } catch (error) {
        console.error("Error closing today client:", error);
      }
    }

    for (const client of this.alltimeClients) {
      try {
        client.res.end();
      } catch (error) {
        console.error("Error closing alltime client:", error);
      }
    }

    this.todayClients.clear();
    this.alltimeClients.clear();
    this.stopHeartbeat();
  }
}

// Create singleton instance
export const leaderboardSSE = new LeaderboardSSE();

// Graceful shutdown
process.on("SIGTERM", () => {
  console.log("Closing SSE connections...");
  leaderboardSSE.closeAllConnections();
});

process.on("SIGINT", () => {
  console.log("Closing SSE connections...");
  leaderboardSSE.closeAllConnections();
});
