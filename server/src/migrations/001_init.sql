PRAGMA journal_mode=WAL;
PRAGMA foreign_keys=ON;

CREATE TABLE IF NOT EXISTS voices (
  voice_id        INTEGER PRIMARY KEY,
  name_en         TEXT NOT NULL,
  name_th         TEXT NOT NULL,
  decoy_en_1      TEXT NOT NULL,
  decoy_en_2      TEXT NOT NULL,
  decoy_en_3      TEXT NOT NULL,
  decoy_en_4      TEXT NOT NULL,
  decoy_th_1      TEXT NOT NULL,
  decoy_th_2      TEXT NOT NULL,
  decoy_th_3      TEXT NOT NULL,
  decoy_th_4      TEXT NOT NULL,
  audio_relpath   TEXT NOT NULL,
  audio_version   INTEGER NOT NULL DEFAULT 1,
  is_active       INTEGER NOT NULL DEFAULT 1,
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TRIGGER IF NOT EXISTS trg_voices_updated_at
AFTER UPDATE ON voices FOR EACH ROW
BEGIN
  UPDATE voices SET updated_at = datetime('now') WHERE voice_id = OLD.voice_id;
END;

CREATE TABLE IF NOT EXISTS ttt_items (
  item_id         INTEGER PRIMARY KEY,
  title_en        TEXT NOT NULL,
  title_th        TEXT NOT NULL,
  description_en  TEXT NOT NULL,
  description_th  TEXT NOT NULL,
  image_relpath   TEXT NOT NULL,
  image_version   INTEGER NOT NULL DEFAULT 1,
  source_url      TEXT NOT NULL,
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TRIGGER IF NOT EXISTS trg_ttt_updated_at
AFTER UPDATE ON ttt_items FOR EACH ROW
BEGIN
  UPDATE ttt_items SET updated_at = datetime('now') WHERE item_id = OLD.item_id;
END;

CREATE TABLE IF NOT EXISTS game_sessions (
  session_id      TEXT PRIMARY KEY,
  player_name     TEXT NOT NULL,
  locale          TEXT NOT NULL,
  rounds          INTEGER NOT NULL,
  round_time_ms   INTEGER NOT NULL,
  correct_count   INTEGER NOT NULL DEFAULT 0,
  score           INTEGER NOT NULL DEFAULT 0,
  total_time_ms   INTEGER NOT NULL DEFAULT 0,
  status          TEXT NOT NULL DEFAULT 'in_progress',
  started_at      TEXT NOT NULL DEFAULT (datetime('now')),
  finished_at     TEXT,
  day_key         TEXT,
  legacy_leader   INTEGER NOT NULL DEFAULT 0 -- 1 if this session/player was ever first rank
);

CREATE TABLE IF NOT EXISTS game_questions (
  qid             TEXT PRIMARY KEY,
  session_id      TEXT NOT NULL,
  round_no        INTEGER NOT NULL,
  voice_id        INTEGER NOT NULL,
  audio_relpath   TEXT NOT NULL,
  correct_index   INTEGER NOT NULL,
  choice_en_1     TEXT NOT NULL,
  choice_en_2     TEXT NOT NULL,
  choice_en_3     TEXT NOT NULL,
  choice_en_4     TEXT NOT NULL,
  choice_en_5     TEXT NOT NULL,
  choice_th_1     TEXT NOT NULL,
  choice_th_2     TEXT NOT NULL,
  choice_th_3     TEXT NOT NULL,
  choice_th_4     TEXT NOT NULL,
  choice_th_5     TEXT NOT NULL,
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (session_id) REFERENCES game_sessions(session_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_game_questions_session ON game_questions(session_id);

CREATE TABLE IF NOT EXISTS game_answers (
  answer_id       INTEGER PRIMARY KEY,
  session_id      TEXT NOT NULL,
  qid             TEXT NOT NULL,
  selected_idx    INTEGER NOT NULL,
  answer_time_ms  INTEGER NOT NULL,
  correct         INTEGER NOT NULL,
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (session_id) REFERENCES game_sessions(session_id) ON DELETE CASCADE,
  FOREIGN KEY (qid)        REFERENCES game_questions(qid) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sessions_status ON game_sessions(status);
CREATE INDEX IF NOT EXISTS idx_sessions_day_score ON game_sessions(day_key, score DESC, total_time_ms ASC);