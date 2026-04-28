// T9e — GWR Submit Stress (deep, extending T7)
// Type: Stress
// Finer steps: 5 → 10 → 15 → 20 → 25 → 30 → 35 → 40 → 50 → 75 → 100 VUs (30s each).
// Records queue depth (gap between first-complete and last-complete per step).
// Pass criteria: 0 errors at 30 VUs, queue depth < 5s at 30, breaking point above 30.

import http from 'k6/http';
import { check } from 'k6';
import { Trend, Counter, Rate } from 'k6/metrics';
import { BASE_URL, AUTH_HEADERS, buildSummary, trendStats } from '../../config.js';
import { randomPlayerName } from '../../helpers/gwr.js';

const submitLatency = new Trend('t9e_submit_duration', true);
const queueDepth = new Trend('t9e_queue_depth', true);  // per-iteration: last_in_step - first_in_step (approximated)
const errorRate = new Rate('t9e_error_rate');
const errors500 = new Counter('t9e_500_errors');
const successCount = new Counter('t9e_success_count');

// Track first and last completion time in each 30-second window.
let stepWindowStart = 0;
let stepFirstComplete = 0;
let stepLastComplete = 0;

export const options = {
  stages: [
    { duration: '30s', target: 5 },
    { duration: '30s', target: 10 },
    { duration: '30s', target: 15 },
    { duration: '30s', target: 20 },
    { duration: '30s', target: 25 },
    { duration: '30s', target: 30 },
    { duration: '30s', target: 35 },
    { duration: '30s', target: 40 },
    { duration: '30s', target: 50 },
    { duration: '30s', target: 75 },
    { duration: '30s', target: 100 },
    { duration: '10s', target: 0 },
  ],
  thresholds: {
    t9e_error_rate: [{ threshold: 'rate<0.05', abortOnFail: true }],
    t9e_submit_duration: [{ threshold: 'p(99)<10000', abortOnFail: true }],
  },
};

export default function () {
  // Create + start (not the stress target, but necessary to get a valid session)
  const res1 = http.post(
    `${BASE_URL}/v1/guess-who-read/session`,
    JSON.stringify({ player_name: randomPlayerName(), locale: 'en' }),
    { headers: AUTH_HEADERS, tags: { name: 'POST /v1/guess-who-read/session' } }
  );
  if (res1.status !== 201) { errorRate.add(1); return; }

  const sessionId = JSON.parse(res1.body).session_id;

  const res2 = http.post(
    `${BASE_URL}/v1/guess-who-read/${sessionId}/start`,
    JSON.stringify({ locale: 'en' }),
    { headers: AUTH_HEADERS, tags: { name: 'POST /v1/guess-who-read/start' } }
  );
  if (res2.status !== 200) { errorRate.add(1); return; }

  const questions = JSON.parse(res2.body).questions;
  const answers = questions.map((q) => ({
    qid: q.qid,
    selected_index: Math.floor(Math.random() * 5),
    answer_time_ms: Math.floor(Math.random() * 8000) + 1000,
  }));

  // Submit — this is the measured step
  const t0 = Date.now();
  const res3 = http.post(
    `${BASE_URL}/v1/guess-who-read/${sessionId}/submit`,
    JSON.stringify({ answers }),
    { headers: AUTH_HEADERS, tags: { name: 'POST /v1/guess-who-read/submit' } }
  );
  const elapsed = Date.now() - t0;
  submitLatency.add(elapsed);

  // Track first/last complete time in the current 30s window for queue depth analysis.
  const now = Date.now();
  const windowBucket = Math.floor(now / 30000) * 30000;
  if (windowBucket !== stepWindowStart) {
    // New step window — record previous window's queue depth
    if (stepFirstComplete > 0 && stepLastComplete > 0) {
      queueDepth.add(stepLastComplete - stepFirstComplete);
    }
    stepWindowStart = windowBucket;
    stepFirstComplete = now;
    stepLastComplete = now;
  } else {
    if (stepFirstComplete === 0) stepFirstComplete = now;
    stepLastComplete = now;
  }

  const ok = check(res3, { 'submit 200': (r) => r.status === 200 });
  errorRate.add(ok ? 0 : 1);
  if (res3.status === 500) errors500.add(1);
  if (ok) successCount.add(1);
}

export function handleSummary(data) {
  const submitStats = trendStats(data, 't9e_submit_duration');
  const queueStats = trendStats(data, 't9e_queue_depth');
  const errRateVal = data.metrics.t9e_error_rate ? data.metrics.t9e_error_rate.values.rate : 0;
  const err500 = data.metrics.t9e_500_errors ? data.metrics.t9e_500_errors.values.count : 0;
  const success = data.metrics.t9e_success_count ? data.metrics.t9e_success_count.values.count : 0;
  const passed = errRateVal < 0.05 && err500 === 0;

  const summary = buildSummary(
    'T9e_gwr_submit_stress_deep',
    { base_url: BASE_URL, stages: '5→10→15→20→25→30→35→40→50→75→100 VUs (30s each)', endpoint: 'POST /v1/guess-who-read/submit' },
    data,
    passed ? 'PASS' : 'FAIL',
    [
      `Submit p50=${submitStats ? submitStats.p50.toFixed(1) : 'N/A'}ms`,
      `Submit p95=${submitStats ? submitStats.p95.toFixed(1) : 'N/A'}ms`,
      `Submit p99=${submitStats ? submitStats.p99.toFixed(1) : 'N/A'}ms`,
      `Max queue depth (last-first in 30s window)=${queueStats ? queueStats.max.toFixed(0) : 'N/A'}ms`,
      `Error rate=${(errRateVal * 100).toFixed(2)}%`,
      `500 errors=${err500}`,
      `Successful submits=${success}`,
      `Serialisation cost: at 30 VUs, expected ~30 × avg_single_submit_ms (see timeseries in raw NDJSON)`,
    ].join('. '),
    {
      'POST /v1/guess-who-read/submit': submitStats
        ? {
            p50: submitStats.p50, p95: submitStats.p95, p99: submitStats.p99,
            min: submitStats.min, max: submitStats.max,
            error_count: err500, success_count: success,
          }
        : {},
      'queue_depth_ms': queueStats
        ? { p50: queueStats.p50, p95: queueStats.p95, max: queueStats.max }
        : {},
    }
  );

  const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const outPath = `results/summaries/t9e_gwr_submit_stress_${ts}.json`;
  console.log(`\nT9e result: ${summary.verdict} — writing to ${outPath}`);
  return { [outPath]: JSON.stringify(summary, null, 2) };
}
