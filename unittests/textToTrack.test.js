import { describe, test, expect, beforeAll, afterAll } from '@jest/globals';
import request from 'supertest';
import express from 'express';
import { initDatabase, closeDatabase } from '../server/src/db.js';
import { errorHandler, notFoundHandler } from '../server/src/middleware/errors.js';
import textToTrackRouter from '../server/src/routes/text-to-track.js';

// Risk R6: bilingual content must be consistently served in both EN and TH.

const CLIENT_SECRET = 'test-client-secret';

const app = express();
app.use(express.json());
app.use('/v1/text-to-track', textToTrackRouter);
app.use(notFoundHandler);
app.use(errorHandler);

let db;

beforeAll(() => {
  db = initDatabase(':memory:');

  // Insert two test items so both list and detail endpoints have data.
  db.prepare(`
    INSERT INTO ttt_items
      (title_en, title_th, description_en, description_th, image_relpath, source_url)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    'The Great Gatsby', 'เดอะเกรทแกทสบี้',
    'A novel about the American Dream', 'นวนิยายเกี่ยวกับความฝันอเมริกัน',
    'images/gatsby.jpg', 'https://example.com/gatsby',
  );

  db.prepare(`
    INSERT INTO ttt_items
      (title_en, title_th, description_en, description_th, image_relpath, source_url)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    '1984', 'ปี 1984',
    'A dystopian novel by George Orwell', 'นิยายดิสโทเปียโดยจอร์จ ออร์เวลล์',
    'images/1984.jpg', 'https://example.com/1984',
  );
});

afterAll(() => {
  closeDatabase();
});

// ─── GET /v1/text-to-track/items ─────────────────────────────────────────────

describe('GET /v1/text-to-track/items', () => {
  test('returns 401 when client secret is missing', async () => {
    const res = await request(app).get('/v1/text-to-track/items');
    expect(res.status).toBe(401);
  });

  test('returns 200 with an array of items for lang=en', async () => {
    const res = await request(app)
      .get('/v1/text-to-track/items?lang=en')
      .set('X-Client-Secret', CLIENT_SECRET);
    expect(res.status).toBe(200);
    expect(res.body.language).toBe('en');
    expect(Array.isArray(res.body.items)).toBe(true);
    expect(res.body.items.length).toBe(2);
  });

  test('returns Thai titles when lang=th', async () => {
    const res = await request(app)
      .get('/v1/text-to-track/items?lang=th')
      .set('X-Client-Secret', CLIENT_SECRET);
    expect(res.status).toBe(200);
    expect(res.body.language).toBe('th');
    const titles = res.body.items.map((i) => i.title);
    expect(titles).toContain('เดอะเกรทแกทสบี้');
    expect(titles).not.toContain('The Great Gatsby');
  });

  test('defaults to lang=en when no lang param is provided', async () => {
    const res = await request(app)
      .get('/v1/text-to-track/items')
      .set('X-Client-Secret', CLIENT_SECRET);
    expect(res.status).toBe(200);
    expect(res.body.language).toBe('en');
  });

  test('returns 400 for an unsupported lang parameter', async () => {
    const res = await request(app)
      .get('/v1/text-to-track/items?lang=fr')
      .set('X-Client-Secret', CLIENT_SECRET);
    expect(res.status).toBe(400);
  });

  test('each item has id, title, and image_relpath fields', async () => {
    const res = await request(app)
      .get('/v1/text-to-track/items?lang=en')
      .set('X-Client-Secret', CLIENT_SECRET);
    for (const item of res.body.items) {
      expect(item).toHaveProperty('id');
      expect(item).toHaveProperty('title');
      expect(item).toHaveProperty('image_relpath');
    }
  });
});

// ─── GET /v1/text-to-track/items/:id ─────────────────────────────────────────

describe('GET /v1/text-to-track/items/:id', () => {
  test('returns 401 when client secret is missing', async () => {
    const res = await request(app).get('/v1/text-to-track/items/1');
    expect(res.status).toBe(401);
  });

  test('returns 200 with full item details in English', async () => {
    const res = await request(app)
      .get('/v1/text-to-track/items/1?lang=en')
      .set('X-Client-Secret', CLIENT_SECRET);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      id:          1,
      title:       'The Great Gatsby',
      description: 'A novel about the American Dream',
      language:    'en',
    });
  });

  test('returns full item details in Thai when lang=th', async () => {
    const res = await request(app)
      .get('/v1/text-to-track/items/1?lang=th')
      .set('X-Client-Secret', CLIENT_SECRET);
    expect(res.status).toBe(200);
    expect(res.body.title).toBe('เดอะเกรทแกทสบี้');
    expect(res.body.description).toBe('นวนิยายเกี่ยวกับความฝันอเมริกัน');
    expect(res.body.language).toBe('th');
  });

  test('returns 404 for a non-existent item ID', async () => {
    const res = await request(app)
      .get('/v1/text-to-track/items/9999?lang=en')
      .set('X-Client-Secret', CLIENT_SECRET);
    expect(res.status).toBe(404);
  });

  test('returns 400 for a non-numeric item ID', async () => {
    const res = await request(app)
      .get('/v1/text-to-track/items/abc?lang=en')
      .set('X-Client-Secret', CLIENT_SECRET);
    expect(res.status).toBe(400);
  });

  test('returns 400 for item ID of 0', async () => {
    const res = await request(app)
      .get('/v1/text-to-track/items/0?lang=en')
      .set('X-Client-Secret', CLIENT_SECRET);
    expect(res.status).toBe(400);
  });
});
