dotenv.config();
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const config = {
	port: parseInt(process.env.PORT) || 8080,
	databasePath: process.env.DATABASE_PATH || path.join(__dirname, "../data/viewtiltouch.sqlite"),
	uploadDir: process.env.UPLOAD_DIR || path.join(__dirname, "../data/uploads"),
	staticBaseUrl: process.env.STATIC_BASE_URL || "http://localhost:8080/static",
	roundCount: parseInt(process.env.ROUND_COUNT) || 10,
	roundTimeMs: parseInt(process.env.ROUND_TIME_MS) || 10000,
	timezone: process.env.TIMEZONE || "Asia/Bangkok",

	clientSecret: process.env.CLIENT_SECRET || "change-me-client",
	adminSecret: process.env.ADMIN_SECRET || "change-me-admin",

	maxAudioMB: parseInt(process.env.MAX_AUDIO_MB) || 30,
	maxImageMB: parseInt(process.env.MAX_IMAGE_MB) || 10,
	keepOldAssets: process.env.KEEP_OLD_ASSETS === "true",

	// Derived values
	get maxAudioBytes() {
		return this.maxAudioMB * 1024 * 1024;
	},
	get maxImageBytes() {
		return this.maxImageMB * 1024 * 1024;
	},
};
