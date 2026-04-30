import express from "express";
import cors from "cors";
import morgan from "morgan";
import compression from "compression";
import path from "path";
import { fileURLToPath } from "url";
import { config } from "./config.js";
import { initDatabase } from "./db.js";
import { errorHandler, notFoundHandler } from "./middleware/errors.js";

// Import routes
import healthRoutes from "./routes/health.js";
import guessWhoReadRoutes from "./routes/guess-who-read.js";
import textToTrackRoutes from "./routes/text-to-track.js";
import adminRoutes from "./routes/admin.js";
import leaderboardRoutes from "./routes/leaderboard.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

class ViewTilTouchServer {
  constructor() {
    this.app = express();
    this.setupDatabase();
    this.setupMiddleware();
    this.setupRoutes();
    this.setupErrorHandling();
  }

  setupDatabase() {
    try {
      initDatabase(config.databasePath);
      console.log("Database initialized successfully");
    } catch (error) {
      console.error("Failed to initialize database:", error);
      if (process.env.NODE_ENV !== "test") {
        process.exit(1);
      }
      throw error;
    }
  }

  setupMiddleware() {
    // Basic security and performance middleware
    this.app.use(
      cors({
        origin: true, // Allow all origins for kiosk environment
        credentials: true,
        methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
        allowedHeaders: [
          "Content-Type",
          "Authorization",
          "X-Client-Secret",
          "X-Admin-Secret",
        ],
      })
    );

    this.app.use(compression());
    this.app.use(morgan("tiny"));

    // Body parsing middleware
    this.app.use(express.json({ limit: "10mb" }));
    this.app.use(express.urlencoded({ extended: true, limit: "10mb" }));

    // Static file serving for uploads
    this.app.use(
      "/static",
      express.static(config.uploadDir, {
        maxAge: "365d", // Cache for 1 year
        etag: true,
        lastModified: true,
        setHeaders: (res, _path) => {
          // Add CORS headers for static files
          res.set("Access-Control-Allow-Origin", "*");
          res.set("Access-Control-Allow-Methods", "GET");
          res.set("Access-Control-Allow-Headers", "Range");
        },
      })
    );

    // Trust proxy for rate limiting (if behind nginx/reverse proxy)
    this.app.set("trust proxy", 1);
  }

  setupRoutes() {
    // Health check (no auth required)
    this.app.use("/", healthRoutes);

    // API versioned routes
    this.app.use("/v1/guess-who-read", guessWhoReadRoutes);
    this.app.use("/v1/text-to-track", textToTrackRoutes);
    this.app.use("/v1/admin", adminRoutes);
    this.app.use("/v1/leaderboard", leaderboardRoutes);

    // API info endpoint
    this.app.get("/v1", (req, res) => {
      res.json({
        name: "View til Touch API - Expo Edition",
        version: "1.0.0",
        description: "Backend API for View til Touch kiosk application",
        endpoints: {
          health: "GET /healthz",
          guessWhoRead: {
            createSession: "POST /v1/guess-who-read/session",
            start: "POST /v1/guess-who-read/:sessionId/start",
            submit: "POST /v1/guess-who-read/:sessionId/submit",
          },
          textToTrack: {
            list: "GET /v1/text-to-track/items?lang=en|th",
            get: "GET /v1/text-to-track/items/:id?lang=en|th",
          },
          leaderboard: {
            get: "GET /v1/leaderboard?range=today|alltime&limit=50",
            stream: "GET /v1/leaderboard/stream?range=today|alltime",
          },
          admin: {
            voices: {
              list: "GET /v1/admin/voices",
              create: "POST /v1/admin/voices",
              update: "PUT /v1/admin/voices/:id",
              updateAudio: "POST /v1/admin/voices/:id/audio",
              delete: "DELETE /v1/admin/voices/:id",
            },
            ttt: {
              create: "POST /v1/admin/ttt/items",
              update: "PUT /v1/admin/ttt/items/:id",
              updateImage: "POST /v1/admin/ttt/items/:id/image",
              delete: "DELETE /v1/admin/ttt/items/:id",
            },
          },
        },
        config: {
          roundCount: config.roundCount,
          roundTimeMs: config.roundTimeMs,
          maxAudioMB: config.maxAudioMB,
          maxImageMB: config.maxImageMB,
          timezone: config.timezone,
        },
      });
    });
  }

  setupErrorHandling() {
    // 404 handler
    this.app.use(notFoundHandler);

    // Global error handler
    this.app.use(errorHandler);
  }

  async start() {
    const port = config.port;

    return new Promise((resolve, reject) => {
      const server = this.app.listen(port, (err) => {
        if (err) {
          reject(err);
          return;
        }

        console.log(`🚀 View til Touch API server running on port ${port}`);
        console.log(`📊 Health check: http://localhost:${port}/healthz`);
        console.log(`📡 API info: http://localhost:${port}/v1`);
        console.log(`📁 Static files: http://localhost:${port}/static/`);
        console.log(`🎯 Environment: ${process.env.NODE_ENV || "development"}`);
        console.log(`🗃️  Database: ${config.databasePath}`);
        console.log(`📦 Upload directory: ${config.uploadDir}`);
        console.log(`🌏 Timezone: ${config.timezone}`);

        resolve(server);
      });

      // Graceful shutdown
      const gracefulShutdown = (signal) => {
        console.log(`\n${signal} received. Starting graceful shutdown...`);

        server.close((err) => {
          if (err) {
            console.error("Error during server shutdown:", err);
            process.exit(1);
          }

          console.log("Server closed successfully");
          process.exit(0);
        });
      };

      process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
      process.on("SIGINT", () => gracefulShutdown("SIGINT"));
    });
  }
}

// Start server if this file is run directly
if (import.meta.url === `file://${process.argv[1]}`) {
  const server = new ViewTilTouchServer();

  server.start().catch((error) => {
    console.error("Failed to start server:", error);
    process.exit(1);
  });
}

export default ViewTilTouchServer;
