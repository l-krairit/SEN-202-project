import Database from "better-sqlite3";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let db = null;

export function initDatabase(dbPath) {
  try {
    // If database is already initialized and connected, return it
    if (db && db.open) {
      console.log(`Database already connected at ${dbPath}`);
      return db;
    }

    // Close existing connection if any
    if (db) {
      try {
        db.close();
      } catch (_error) {
        // Ignore close errors
      }
      db = null;
    }

    // Ensure directory exists
    const dbDir = path.dirname(dbPath);
    if (!fs.existsSync(dbDir)) {
      fs.mkdirSync(dbDir, { recursive: true });
    }

    db = new Database(dbPath);
    db.pragma("journal_mode = WAL");
    db.pragma("foreign_keys = ON");

    console.log(`Connected to SQLite database at ${dbPath}`);

    // Run migrations
    runMigrations();

    return db;
  } catch (error) {
    console.error("Failed to initialize database:", error);
    throw error;
  }
}

function runMigrations() {
  // Create migrations tracking table
  db.exec(`
    CREATE TABLE IF NOT EXISTS _migrations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      filename TEXT UNIQUE NOT NULL,
      executed_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);

  const migrationsDir = path.join(__dirname, "migrations");

  if (!fs.existsSync(migrationsDir)) {
    console.log("No migrations directory found");
    return;
  }

  const migrationFiles = fs
    .readdirSync(migrationsDir)
    .filter((file) => file.endsWith(".sql"))
    .sort();

  const executedMigrations = db
    .prepare("SELECT filename FROM _migrations")
    .all()
    .map((row) => row.filename);

  for (const file of migrationFiles) {
    if (executedMigrations.includes(file)) {
      console.log(`Migration ${file} already executed`);
      continue;
    }

    console.log(`Running migration: ${file}`);
    const migrationPath = path.join(migrationsDir, file);
    const migrationSQL = fs.readFileSync(migrationPath, "utf8");

    try {
      db.exec(migrationSQL);
      db.prepare("INSERT INTO _migrations (filename) VALUES (?)").run(file);
      console.log(`Migration ${file} completed successfully`);
    } catch (error) {
      console.error(`Migration ${file} failed:`, error);
      throw error;
    }
  }
}

export function getDatabase() {
  if (!db) {
    throw new Error("Database not initialized. Call initDatabase() first.");
  }
  return db;
}

export function closeDatabase() {
  if (db) {
    db.close();
    db = null;
    console.log("Database connection closed");
  }
}

// CLI migration runner
if (process.argv.includes("--migrate")) {
  const dbPath = process.env.DATABASE_PATH || "./data/viewtiltouch.sqlite";
  initDatabase(dbPath);
  console.log("Migrations completed");
  process.exit(0);
}
