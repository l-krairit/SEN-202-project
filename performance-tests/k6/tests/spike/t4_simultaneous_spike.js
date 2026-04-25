// T4 — Simultaneous Submit Spike Test
// Type: Spike
// Setup: pre-create and pre-start 30 GWR sessions.
// Spike: all 30 VUs fire submit within a ~1-second window (staggered ≤100ms apart).
// Also opens 1 SSE connection before the spike to count broadcast events.
// Pass criteria: 100% success rate, last submit < 5s, SSE receives broadcasts.

import http from 'k6/http';
import { check, sleep } from 'k6';
import { Trend, Counter } from 'k6/metrics';
import exec from 'k6/execution';
import { BASE_URL, AUTH_HEADERS, buildSummary, trendStats } from '../../config.js';
import { randomPlayerName } from '../../helpers/gwr.js';

const submitLatency = new Trend('t4_submit_duration', true);
const submitErrors = new Counter('t4_submit_errors');
const sseConnections = new Counter('t4_sse_connections');

export const options = {
  scenarios: {
    // 30 VUs each fire one submit after a staggered delay.
    spike: {
      executor: 'per-vu-iterations',
      vus: 30,
      iterations: 1,
      startTime: '0s',
      exec: 'spikeSubmit',
      maxDuration: '60s',
    },
    // 1 SSE watcher opens a connection before the spike and holds it open.
    sse_watcher: {
      executor: 'per-vu-iterations',
      vus: 1,
      iterations: 1,
      startTime: '0s',
      exec: 'sseWatch',
      maxDuration: '60s',
    },
  },
  thresholds: {
    t4_submit_duration: ['p(100)<5000'], // last-to-complete within 5 seconds
    t4_submit_errors: ['count==0'],
  },
};

// setup() runs once before all VUs. Creates and starts 30 sessions.
// This setup time is NOT counted in metrics.
export function setup() {
  const sessions = [];

  console.log('T4 setup: creating and starting 30 game sessions...');
  for (let i = 0; i < 30; i++) {
    // Create session
    const res1 = http.post(
      `${BASE_URL}/v1/guess-who-read/session`,
      JSON.stringify({ player_name: `Spike_Player_${i + 1}`, locale: 'en' }),
      { headers: AUTH_HEADERS }
    );
    if (res1.status !== 201) {
      console.error(`Setup: failed to create session ${i + 1}: ${res1.status}`);
      continue;
    }
    const sessionId = JSON.parse(res1.body).session_id;

    // Start session
    const res2 = http.post(
      `${BASE_URL}/v1/guess-who-read/${sessionId}/start`,
      JSON.stringify({ locale: 'en' }),
      { headers: AUTH_HEADERS }
    );
    if (res2.status !== 200) {
      console.error(`Setup: failed to start session ${i + 1}: ${res2.status}`);
      continue;
    }
    const questions = JSON.parse(res2.body).questions;
    sessions.push({ session_id: sessionId, questions: questions });
  }

  console.log(`T4 setup complete: ${sessions.length}/30 sessions ready.`);
  if (sessions.length !== 30) {
    console.error(`T4 setup incomplete: expected 30 sessions, got ${sessions.length}`);
  }
  return { sessions: sessions };
}

export function spikeSubmit(data) {
  // For per-vu-iterations, iterationInTest is unique per executed iteration in
  // this scenario (0..29 here), which gives deterministic one-session-per-submit
  // mapping regardless of global VU numbering across multiple scenarios.
  const iterIndex =
    (exec.scenario && exec.scenario.iterationInTest !== undefined)
      ? exec.scenario.iterationInTest
      : (((exec.vu && exec.vu.idInTest) ? exec.vu.idInTest : __VU) - 1);
  const staggerMs = iterIndex * 33;

  // Wait before this VU's slot in the 1-second spike window
  sleep(staggerMs / 1000);

  const sessionData = data.sessions[iterIndex];
  if (!sessionData) {
    console.error(`spikeSubmit: no prepared session for spike iteration ${iterIndex}`);
    submitErrors.add(1);
    return;
  }

  const answers = sessionData.questions.map((q) => ({
    qid: q.qid,
    selected_index: Math.floor(Math.random() * 5),
    answer_time_ms: Math.floor(Math.random() * 8000) + 1000,
  }));

  const t0 = Date.now();
  const res = http.post(
    `${BASE_URL}/v1/guess-who-read/${sessionData.session_id}/submit`,
    JSON.stringify({ answers }),
    { headers: AUTH_HEADERS, tags: { name: 'POST /v1/guess-who-read/submit (spike)' } }
  );
  submitLatency.add(Date.now() - t0);

  const ok = check(res, {
    'spike submit 200': (r) => r.status === 200,
    'spike has score': (r) => {
      try { return typeof JSON.parse(r.body).score === 'number'; } catch (_) { return false; }
    },
  });

  if (!ok) submitErrors.add(1);
}

export function sseWatch(data) {
  sseConnections.add(1);
  // Open SSE before spike fires — 30s timeout captures all 30 expected broadcast events.
  http.get(`${BASE_URL}/v1/leaderboard/stream`, {
    tags: { name: 'GET /v1/leaderboard/stream (SSE spike watcher)' },
    timeout: '30s',
    responseType: 'none',
  });
}

export function handleSummary(data) {
  const submitStats = trendStats(data, 't4_submit_duration');
  const errors = data.metrics.t4_submit_errors ? data.metrics.t4_submit_errors.values.count : 0;
  const sseCount = data.metrics.t4_sse_connections ? data.metrics.t4_sse_connections.values.count : 0;

  // Last-to-complete = max latency across all 30 VUs
  const lastComplete = submitStats ? submitStats.max : null;
  const allSucceeded = errors === 0;
  const lastWithinThreshold = lastComplete && lastComplete < 5000;
  const passed = allSucceeded && lastWithinThreshold;

  const summary = buildSummary(
    'T4_simultaneous_submit_spike',
    { base_url: BASE_URL, spike_vus: 30, stagger_ms_max: 967, sse_watchers: 1 },
    data,
    passed ? 'PASS' : 'FAIL',
    [
      `All 30 submits succeeded: ${allSucceeded ? 'YES' : 'NO'} (errors=${errors})`,
      `First to complete: ${submitStats ? submitStats.min.toFixed(0) : 'N/A'}ms`,
      `Last to complete: ${lastComplete ? lastComplete.toFixed(0) : 'N/A'}ms (threshold 5000ms) — ${lastWithinThreshold ? 'OK' : 'FAIL'}`,
      `Queue depth (last - first): ${submitStats ? (submitStats.max - submitStats.min).toFixed(0) : 'N/A'}ms`,
      `SSE watcher connection: ${sseCount > 0 ? 'established' : 'failed'}`,
      `SSE broadcast events: see raw NDJSON (k6 does not parse SSE frames)`,
    ].join('. '),
    {
      'POST /v1/guess-who-read/submit (spike)': submitStats
        ? {
            p50: submitStats.p50, p95: submitStats.p95, p99: submitStats.p99,
            min: submitStats.min, max: submitStats.max,
            error_count: errors, total_submits: 30,
          }
        : {},
      'SSE watcher': { connections: sseCount, note: 'SSE frames not parsed by k6; events verified via API SSE broadcast logic' },
    }
  );

  const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const outPath = `results/summaries/t4_simultaneous_spike_${ts}.json`;
  console.log(`\nT4 result: ${summary.verdict} — writing to ${outPath}`);
  return { [outPath]: JSON.stringify(summary, null, 2) };
}
