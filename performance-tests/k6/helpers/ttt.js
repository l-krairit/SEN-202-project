// k6/helpers/ttt.js — Reusable TTT browse helpers shared by T2, T5, T9a, T9b.
import http from 'k6/http';
import { check } from 'k6';
import { BASE_URL, AUTH_HEADERS } from '../config.js';

/**
 * Fetch the TTT item list.
 * @param {string} locale - "en" or "th" (default "en")
 * @returns {Array} items array or [] on failure
 */
export function getItemList(locale) {
  locale = locale || 'en';
  const res = http.get(
    `${BASE_URL}/v1/text-to-track/items?lang=${locale}`,
    { headers: AUTH_HEADERS, tags: { name: 'GET /v1/text-to-track/items' } }
  );
  check(res, { 'ttt list 200': (r) => r.status === 200 });
  try {
    const body = JSON.parse(res.body);
    return body.items || [];
  } catch (_) {
    return [];
  }
}

/**
 * Fetch a single TTT item by ID.
 * @param {number|string} id
 * @param {string} locale - "en" or "th" (default "en")
 * @returns {object|null} item object or null on failure
 */
export function getItemDetail(id, locale) {
  locale = locale || 'en';
  const res = http.get(
    `${BASE_URL}/v1/text-to-track/items/${id}?lang=${locale}`,
    { headers: AUTH_HEADERS, tags: { name: 'GET /v1/text-to-track/items/:id' } }
  );
  check(res, { 'ttt detail 200': (r) => r.status === 200 });
  try {
    return JSON.parse(res.body);
  } catch (_) {
    return null;
  }
}
