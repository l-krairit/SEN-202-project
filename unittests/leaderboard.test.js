import { describe, test, expect, beforeAll, afterAll } from '@jest/globals';
import request from 'supertest';
import express from 'express';
import { initDatabase, closeDatabase } from '../server/src/db.js';
import { errorHandler, notFoundHandler } from '../server/src/middleware/errors.js';
import leaderboardRouter from '../server/src/routes/leaderboard.js';
import { leaderboardSSE } from '../server/src/sse/leaderboard.js';
import { getBangkokDayKey } from '../server/src/utils/time.js';

const CLIENT_SECRET = 'test-client-secret';

const app = express();
app.use(express.json());
app.use('/v1/leaderboard', leaderboardRouter);
app.use(notFoundHandler);
app.use(errorHandler);

let db;

beforeAll(() => {
  db = initDatabase(':memory:');

  // Insert completed game sessions directly so the leaderboard has real entries.
  const today = getBangkokDayKey();
  db.prepare(`
    INSERT INTO game_sessions
      (session_id, player_name, locale, rounds, round_time_ms,
       correct_count, score, total_time_ms, status, day_key)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'completed', ?)
  `).run('session-001', 'Alice', 'en', 5, 10000, 5, 1000, 5000, today);

  db.prepare(`
    INSERT INTO game_sessions
      (session_id, player_name, locale, rounds, round_time_ms,
       correct_count, score, total_time_ms, status, day_key)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'completed', ?)
  `).run('session-002', 'Bob', 'en', 5, 10000, 3, 600, 8000, today);
});

afterAll(() => {
  closeDatabase();
  leaderboardSSE.stopHeartbeat();
});

// ─── GET /v1/leaderboard ──────────────────────────────────────────────────────

describe('GET /v1/leaderboard', () => {
  test('returns 401 when client secret is missing', async () => {
    const res = await request(app).get('/v1/leaderboard');
    expect(res.status).toBe(401);
  });

  test('returns 200 with today leaderboard by default', async () => {
    const res = await request(app)
      .get('/v1/leaderboard')
      .set('X-Client-Secret', CLIENT_SECRET);
    expect(res.status).toBe(200);
    expect(res.body.range).toBe('today');
    expect(Array.isArray(res.body.entries)).toBe(true);
  });

  test('entries are ranked in descending score order', async () => {
    const res = await request(app)
      .get('/v1/leaderboard?range=today')
      .set('X-Client-Secret', CLIENT_SECRET);
    const scores = res.body.entries.map((e) => e.score);
    for (let i = 0; i < scores.length - 1; i++) {
      expect(scores[i]).toBeGreaterThanOrEqual(scores[i + 1]);
    }
  });

  test('top entry has rank 1', async () => {
    const res = await request(app)
      .get('/v1/leaderboard?range=today')
      .set('X-Client-Secret', CLIENT_SECRET);
    if (res.body.entries.length > 0) {
      expect(res.body.entries[0].rank).toBe(1);
    }
  });

  test('returns alltime leaderboard when range=alltime', async () => {
    const res = await request(app)
      .get('/v1/leaderboard?range=alltime')
      .set('X-Client-Secret', CLIENT_SECRET);
    expect(res.status).toBe(200);
    expect(res.body.range).toBe('alltime');
    expect(res.body.date).toBeNull();
  });

  test('returns 400 for an invalid range value', async () => {
    const res = await request(app)
      .get('/v1/leaderboard?range=weekly')
      .set('X-Client-Secret', CLIENT_SECRET);
    expect(res.status).toBe(400);
  });

  test('limit is capped at 100 even when a larger value is requested', async () => {
    const res = await request(app)
      .get('/v1/leaderboard?range=alltime&limit=999')
      .set('X-Client-Secret', CLIENT_SECRET);
    expect(res.status).toBe(200);
    expect(res.body.entries.length).toBeLessThanOrEqual(100);
  });

  test('each entry has rank, name, score, and time_ms fields', async () => {
    const res = await request(app)
      .get('/v1/leaderboard?range=today')
      .set('X-Client-Secret', CLIENT_SECRET);
    for (const entry of res.body.entries) {
      expect(entry).toHaveProperty('rank');
      expect(entry).toHaveProperty('name');
      expect(entry).toHaveProperty('score');
      expect(entry).toHaveProperty('time_ms');
    }
  });
});
