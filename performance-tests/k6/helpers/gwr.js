// k6/helpers/gwr.js — Reusable GWR game-flow helpers shared by T3, T4, T5, T7, T9c, T9e.
import http from 'k6/http';
import { check } from 'k6';
import { BASE_URL, AUTH_HEADERS } from '../config.js';

const PARAMS = { headers: AUTH_HEADERS };

/**
 * Create a new GWR game session.
 * @param {string} playerName
 * @param {string} locale - "en" or "th"
 * @returns {object} { session_id, rounds, round_time_ms } or null on failure
 */
export function createSession(playerName, locale) {
  locale = locale || 'en';
  const res = http.post(
    `${BASE_URL}/v1/guess-who-read/session`,
    JSON.stringify({ player_name: playerName, locale: locale }),
    { headers: AUTH_HEADERS, tags: { name: 'POST /v1/guess-who-read/session' } }
  );
  const ok = check(res, { 'create session 201': (r) => r.status === 201 });
  if (!ok) return null;
  try {
    return JSON.parse(res.body);
  } catch (_) {
    return null;
  }
}

/**
 * Start a GWR session — generates 5 questions.
 * @param {string} sessionId
 * @param {string} locale
 * @returns {object} { questions: [...], locale, round_time_ms } or null on failure
 */
export function startSession(sessionId, locale) {
  locale = locale || 'en';
  const res = http.post(
    `${BASE_URL}/v1/guess-who-read/${sessionId}/start`,
    JSON.stringify({ locale: locale }),
    { headers: AUTH_HEADERS, tags: { name: 'POST /v1/guess-who-read/start' } }
  );
  const ok = check(res, { 'start session 200': (r) => r.status === 200 });
  if (!ok) return null;
  try {
    return JSON.parse(res.body);
  } catch (_) {
    return null;
  }
}

/**
 * Submit answers for a GWR session. Generates random answers from the
 * questions returned by startSession().
 * @param {string} sessionId
 * @param {Array} questions - array of question objects from startSession()
 * @returns {object} { score, correct_count, total_time_ms, results } or null
 */
export function submitAnswers(sessionId, questions) {
  const answers = questions.map((q) => ({
    qid: q.qid,
    selected_index: Math.floor(Math.random() * 5),
    answer_time_ms: Math.floor(Math.random() * 8000) + 1000,
  }));
  const res = http.post(
    `${BASE_URL}/v1/guess-who-read/${sessionId}/submit`,
    JSON.stringify({ answers: answers }),
    { headers: AUTH_HEADERS, tags: { name: 'POST /v1/guess-who-read/submit' } }
  );
  const ok = check(res, { 'submit answers 200': (r) => r.status === 200 });
  if (!ok) return null;
  try {
    return JSON.parse(res.body);
  } catch (_) {
    return null;
  }
}

/**
 * Run a complete GWR game cycle: create → start → submit.
 * Returns { createRes, startRes, submitRes }.
 * @param {string} playerName
 * @param {string} locale
 */
export function runFullGameCycle(playerName, locale) {
  locale = locale || 'en';
  const createData = createSession(playerName, locale);
  if (!createData) return { createRes: null, startRes: null, submitRes: null };

  const startData = startSession(createData.session_id, locale);
  if (!startData || !startData.questions) {
    return { createRes: createData, startRes: null, submitRes: null };
  }

  const submitData = submitAnswers(createData.session_id, startData.questions);
  return { createRes: createData, startRes: startData, submitRes: submitData };
}

/**
 * Generate a random player name for test VUs.
 */
export function randomPlayerName() {
  const names = ['Alice', 'Bob', 'Charlie', 'Diana', 'Eve', 'Frank', 'Grace', 'Hank',
                 'Ivy', 'Jack', 'Karen', 'Leo', 'Mia', 'Nora', 'Oscar', 'Pat'];
  return names[Math.floor(Math.random() * names.length)] + '_' + Math.floor(Math.random() * 9999);
}
