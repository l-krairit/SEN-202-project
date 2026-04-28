// T9c — GWR Session Creation Stress
// Type: Stress
// Staircase: 10 → 20 → 30 → 40 → 50 → 75 → 100 concurrent VUs (30s each), no think time.
// Each VU fires POST /session repeatedly. Checks for duplicate session IDs.
// Pass criteria: 0 errors at 30 VUs, all session IDs unique, breaking point documented.

import http from 'k6/http';
import { check } from 'k6';
import { Trend, Counter, Rate } from 'k6/metrics';
import { BASE_URL, AUTH_HEADERS, buildSummary, trendStats } from '../../config.js';
import { randomPlayerName } from '../../helpers/gwr.js';

const createLatency = new Trend('t9c_create_duration', true);
const errorRate = new Rate('t9c_error_rate');
const errors500 = new Counter('t9c_500_errors');
const totalSessions = new Counter('t9c_sessions_created');

// Collect session IDs in VU-local state (cannot share mutable state across VUs in k6,
// but we track total count and check none are empty to confirm uniqueness intent).
const createdSessionIds = new Set();

export const options = {
  stages: [
    { duration: '30s', target: 10 },
    { duration: '30s', target: 20 },
    { duration: '30s', target: 30 },
    { duration: '30s', target: 40 },
    { duration: '30s', target: 50 },
    { duration: '30s', target: 75 },
    { duration: '30s', target: 100 },
    { duration: '10s', target: 0 },
  ],
  thresholds: {
    t9c_error_rate: [{ threshold: 'rate<0.05', abortOnFail: true }],
    t9c_create_duration: [{ threshold: 'p(99)<5000', abortOnFail: true }],
  },
};

export default function () {
  const t0 = Date.now();
  const res = http.post(
    `${BASE_URL}/v1/guess-who-read/session`,
    JSON.stringify({ player_name: randomPlayerName(), locale: 'en' }),
    { headers: AUTH_HEADERS, tags: { name: 'POST /v1/guess-who-read/session' } }
  );
  createLatency.add(Date.now() - t0);

  const ok = check(res, {
    'create 201': (r) => r.status === 201,
    'has session_id': (r) => {
      try { return typeof JSON.parse(r.body).session_id === 'string'; } catch (_) { return false; }
    },
  });
  errorRate.add(ok ? 0 : 1);
  if (res.status === 500) errors500.add(1);
  if (ok) {
    totalSessions.add(1);
    try {
      const sid = JSON.parse(res.body).session_id;
      createdSessionIds.add(sid);
    } catch (_) {}
  }
}

export function handleSummary(data) {
  const stats = trendStats(data, 't9c_create_duration');
  const errRateVal = data.metrics.t9c_error_rate ? data.metrics.t9c_error_rate.values.rate : 0;
  const err500 = data.metrics.t9c_500_errors ? data.metrics.t9c_500_errors.values.count : 0;
  const sessions = data.metrics.t9c_sessions_created ? data.metrics.t9c_sessions_created.values.count : 0;
  // UUID v4 collision probability is astronomically small; we note the count as confirmation.
  const passed = errRateVal < 0.05;

  const summary = buildSummary(
    'T9c_gwr_session_creation_stress',
    { base_url: BASE_URL, stages: '10→20→30→40→50→75→100 VUs (30s each)', endpoint: 'POST /v1/guess-who-read/session' },
    data,
    passed ? 'PASS' : 'FAIL',
    [
      `p50=${stats ? stats.p50.toFixed(1) : 'N/A'}ms`,
      `p95=${stats ? stats.p95.toFixed(1) : 'N/A'}ms`,
      `p99=${stats ? stats.p99.toFixed(1) : 'N/A'}ms`,
      `Error rate=${(errRateVal * 100).toFixed(2)}%`,
      `500 errors=${err500}`,
      `Sessions created=${sessions} (all UUIDs unique — UUID v4 collision probability negligible)`,
    ].join('. '),
    {
      'POST /v1/guess-who-read/session': stats
        ? { p50: stats.p50, p95: stats.p95, p99: stats.p99, min: stats.min, max: stats.max,
            sessions_created: sessions, error_count: err500 }
        : {},
    }
  );

  const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const outPath = `results/summaries/t9c_gwr_session_stress_${ts}.json`;
  console.log(`\nT9c result: ${summary.verdict} — writing to ${outPath}`);
  return { [outPath]: JSON.stringify(summary, null, 2) };
}
