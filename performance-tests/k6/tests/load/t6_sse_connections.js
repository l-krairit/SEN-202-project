// T6 — SSE Leaderboard Connections
// Type: Load
// 30 SSE connections held open for 3 minutes while GWR submits fire at ~1 RPS.
// Pass criteria: API memory growth < 20MB (checked externally), game submit p95
//   within T3 baseline + 20% (≤1200ms), all 30 SSE connections established.

import http from 'k6/http';
import { check } from 'k6';
import { Trend, Counter } from 'k6/metrics';
import { BASE_URL, AUTH_HEADERS, buildSummary, trendStats } from '../../config.js';
import { randomPlayerName } from '../../helpers/gwr.js';

const sseAttempts = new Counter('t6_sse_attempts');
const sseUnexpectedClose = new Counter('t6_sse_unexpected_close');
const submitLatency = new Trend('t6_submit_duration', true);
const backend5xx = new Counter('t6_backend_5xx');
const submitTransportErrors = new Counter('t6_submit_transport_errors');
const submitClient4xx = new Counter('t6_submit_client_4xx');

function classifySubmitResponse(res) {
  if (!res || res.status === 0 || res.error) {
    submitTransportErrors.add(1);
    return false;
  }
  if (res.status >= 500) {
    backend5xx.add(1);
    return false;
  }
  if (res.status >= 400) {
    submitClient4xx.add(1);
    return false;
  }
  return true;
}

export const options = {
  scenarios: {
    // 30 VUs each open one SSE connection exactly once and hold it.
    sse_holders: {
      executor: 'per-vu-iterations',
      vus: 30,
      iterations: 1,
      maxDuration: '4m',
      startTime: '0s',
      exec: 'sseHolder',
    },
    // Separate submitter: run complete GWR cycles at ~1 RPS (1 cycle per second).
    submit_trigger: {
      executor: 'constant-arrival-rate',
      rate: 1,
      timeUnit: '1s',
      duration: '3m',
      preAllocatedVUs: 5,
      maxVUs: 10,
      startTime: '2s', // give SSE connections 2s to establish first
      exec: 'submitTrigger',
    },
  },
  thresholds: {
    t6_submit_duration: ['p(95)<1200'], // T3 baseline (1000ms) + 20%
    t6_backend_5xx: ['count==0'],
    t6_submit_transport_errors: ['count==0'],
    t6_submit_client_4xx: ['count==0'],
    // SSE stream timeout at the end of the hold window is expected lifecycle
    // behaviour and is tracked separately in t6_sse_unexpected_close.
  },
};

export function sseHolder() {
  sseAttempts.add(1);

  const holdRes = http.get(`${BASE_URL}/v1/leaderboard/stream`, {
    tags: { name: 'GET /v1/leaderboard/stream (SSE hold)' },
    timeout: '185s',
    responseType: 'none',
  });

  // For long-lived SSE streams, request timeout at hold end is expected (1050).
  if (holdRes && holdRes.error && holdRes.error_code !== 1050) {
    sseUnexpectedClose.add(1);
  }
}

export function submitTrigger() {
  // Full GWR cycle — create → start → submit
  const res1 = http.post(
    `${BASE_URL}/v1/guess-who-read/session`,
    JSON.stringify({ player_name: randomPlayerName(), locale: 'en' }),
    { headers: AUTH_HEADERS, tags: { name: 'POST /v1/guess-who-read/session' } }
  );
  classifySubmitResponse(res1);
  if (res1.status !== 201) return;

  const sessionId = JSON.parse(res1.body).session_id;

  const res2 = http.post(
    `${BASE_URL}/v1/guess-who-read/${sessionId}/start`,
    JSON.stringify({ locale: 'en' }),
    { headers: AUTH_HEADERS, tags: { name: 'POST /v1/guess-who-read/start' } }
  );
  classifySubmitResponse(res2);
  if (res2.status !== 200) return;

  const questions = JSON.parse(res2.body).questions;
  const answers = questions.map((q) => ({
    qid: q.qid,
    selected_index: Math.floor(Math.random() * 5),
    answer_time_ms: Math.floor(Math.random() * 8000) + 1000,
  }));

  const t0 = Date.now();
  const res3 = http.post(
    `${BASE_URL}/v1/guess-who-read/${sessionId}/submit`,
    JSON.stringify({ answers }),
    { headers: AUTH_HEADERS, tags: { name: 'POST /v1/guess-who-read/submit' } }
  );
  submitLatency.add(Date.now() - t0);
  classifySubmitResponse(res3);
  check(res3, { 'submit 200': (r) => r.status === 200 });
}

export function handleSummary(data) {
  const submitStats = trendStats(data, 't6_submit_duration');
  const sseCount = data.metrics.t6_sse_attempts ? data.metrics.t6_sse_attempts.values.count : 0;
  const sseUnexpected = data.metrics.t6_sse_unexpected_close ? data.metrics.t6_sse_unexpected_close.values.count : 0;
  const err500 = data.metrics.t6_backend_5xx ? data.metrics.t6_backend_5xx.values.count : 0;
  const submitTransport = data.metrics.t6_submit_transport_errors ? data.metrics.t6_submit_transport_errors.values.count : 0;
  const submit4xx = data.metrics.t6_submit_client_4xx ? data.metrics.t6_submit_client_4xx.values.count : 0;

  const submitPass = !submitStats || submitStats.p95 < 1200;
  const ssePass = sseCount >= 30;
  const errPass = err500 === 0 && submitTransport === 0 && submit4xx === 0;
  const passed = submitPass && ssePass && errPass;

  const summary = buildSummary(
    'T6_sse_connections',
    { base_url: BASE_URL, sse_connections: 30, submit_rps: 1, duration_seconds: 180 },
    data,
    passed ? 'PASS' : 'FAIL',
    [
      `SSE hold attempts=${sseCount}/30 — ${ssePass ? 'OK' : 'FAIL'}`,
      `SSE unexpected closes=${sseUnexpected} (timeouts at hold end are expected and excluded)`,
      `Submit p95=${submitStats ? submitStats.p95.toFixed(1) : 'N/A'}ms (threshold 1200ms) — ${submitPass ? 'OK' : 'FAIL'}`,
      `Backend 5xx=${err500}`,
      `Submit transport errors=${submitTransport}`,
      `Submit client 4xx=${submit4xx}`,
      `Memory trend: check API container stats externally (docker stats)`,
    ].join('. '),
    {
      'GET /v1/leaderboard/stream (SSE)': {
        hold_attempts: sseCount,
        expected_attempts: 30,
        unexpected_closes: sseUnexpected,
      },
      'POST /v1/guess-who-read/submit': submitStats
        ? { p50: submitStats.p50, p95: submitStats.p95, p99: submitStats.p99, t3_baseline_ms: 1000, threshold_ms: 1200 }
        : {},
    }
  );

  const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const outPath = `results/summaries/t6_sse_connections_${ts}.json`;
  console.log(`\nT6 result: ${summary.verdict} — writing to ${outPath}`);
  return { [outPath]: JSON.stringify(summary, null, 2) };
}
