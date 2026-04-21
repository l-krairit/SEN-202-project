import { describe, test, expect } from '@jest/globals';
import { getBangkokDayKey, getBangkokTime, now } from '../server/src/utils/time.js';

describe('getBangkokDayKey', () => {
  test('returns a string in YYYY-MM-DD format', () => {
    const result = getBangkokDayKey(new Date('2024-06-15T10:00:00Z'));
    expect(result).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  test('returns correct Bangkok date for UTC mid-morning (same day)', () => {
    // 2024-06-15 05:00 UTC = 2024-06-15 12:00 Bangkok (UTC+7)
    expect(getBangkokDayKey(new Date('2024-06-15T05:00:00Z'))).toBe('2024-06-15');
  });

  test('UTC 16:59 is still the same day in Bangkok', () => {
    // 2024-01-15 16:59 UTC = 2024-01-15 23:59 Bangkok — still Jan 15
    expect(getBangkokDayKey(new Date('2024-01-15T16:59:00Z'))).toBe('2024-01-15');
  });

  test('UTC 17:01 is the next day in Bangkok (crosses midnight UTC+7)', () => {
    // 2024-01-15 17:01 UTC = 2024-01-16 00:01 Bangkok — already Jan 16
    expect(getBangkokDayKey(new Date('2024-01-15T17:01:00Z'))).toBe('2024-01-16');
  });

  test('uses current date when no argument is provided', () => {
    const result = getBangkokDayKey();
    expect(result).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  test('formats single-digit months and days with zero padding', () => {
    // 2024-01-05 05:00 UTC = 2024-01-05 12:00 Bangkok
    expect(getBangkokDayKey(new Date('2024-01-05T05:00:00Z'))).toBe('2024-01-05');
  });
});

describe('getBangkokTime', () => {
  test('returns a Date instance', () => {
    const result = getBangkokTime(new Date('2024-01-15T10:00:00Z'));
    expect(result).toBeInstanceOf(Date);
  });

  test('shifts hours forward by 7 from UTC', () => {
    // 10:00 UTC → 17:00 Bangkok
    const result = getBangkokTime(new Date('2024-01-15T10:00:00Z'));
    expect(result.getHours()).toBe(17);
  });

  test('rolls over to next day when UTC hour + 7 exceeds 24', () => {
    // 20:00 UTC → 03:00 next day Bangkok
    const result = getBangkokTime(new Date('2024-01-15T20:00:00Z'));
    expect(result.getHours()).toBe(3);
  });

  test('uses current date when no argument is provided', () => {
    expect(getBangkokTime()).toBeInstanceOf(Date);
  });
});

describe('now', () => {
  test('returns a Date instance', () => {
    expect(now()).toBeInstanceOf(Date);
  });

  test('returns approximately the current time', () => {
    const before = Date.now();
    const result = now();
    const after = Date.now();
    expect(result.getTime()).toBeGreaterThanOrEqual(before);
    expect(result.getTime()).toBeLessThanOrEqual(after);
  });
});
