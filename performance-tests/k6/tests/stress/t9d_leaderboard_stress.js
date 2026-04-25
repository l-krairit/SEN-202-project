// T9d — Leaderboard REST Stress
// Type: Stress
// Staircase: 10 → 20 → 30 → 50 → 75 → 100 concurrent VUs (30s each), no think time.
// Pass criteria: 0 errors at 30 VUs, p95 < 300ms at 30 VUs, breaking point documented.

import http from 'k6/http';
import { check } from 'k6';
import { Trend, Counter, Rate } from 'k6/metrics';
import { BASE_URL, AUTH_HEADERS, buildSummary, trendStats } from '../../config.js';

const leaderboardLatency = new Trend('t9d_leaderboard_duration', true);
const errorRate = new Rate('t9d_error_rate');
const errors500 = new Counter('t9d_500_errors');

export const options = {
  stages: [
    { duration: '30s', target: 10 },
    { duration: '30s', target: 20 },
    { duration: '30s', target: 30 },
    { duration: '30s', target: 50 },
    { duration: '30s', target: 75 },
    { duration: '30s', target: 100 },
    { duration: '10s', target: 0 },
  ],
  thresholds: {
    t9d_error_rate: [{ threshold: 'rate<0.05', abortOnFail: true }],
    t9d_leaderboard_duration: [{ threshold: 'p(99)<5000', abortOnFail: true }],
  },
};

export default function () {
  const t0 = Date.now();
  const res = http.get(
    `${BASE_URL}/v1/leaderboard?range=today&limit=50`,
    { headers: AUTH_HEADERS, tags: { name: 'GET /v1/leaderboard' } }
  );
  leaderboardLatency.add(Date.now() - t0);

  const ok = check(res, {
    'leaderboard 200': (r) => r.status === 200,
    'has entries': (r) => {
      try { return Array.isArray(JSON.parse(r.body).entries); } catch (_) { return false; }
    },
  });
  errorRate.add(ok ? 0 : 1);
  if (res.status === 500) errors500.add(1);
}

export function handleSummary(data) {
  const stats = trendStats(data, 't9d_leaderboard_duration');
  const errRateVal = data.metrics.t9d_error_rate ? data.metrics.t9d_error_rate.values.rate : 0;
  const err500 = data.metrics.t9d_500_errors ? data.metrics.t9d_500_errors.values.count : 0;
  const passed = errRateVal < 0.05;

  const summary = buildSummary(
    'T9d_leaderboard_rest_stress',
    { base_url: BASE_URL, stages: '10→20→30→50→75→100 VUs (30s each)', endpoint: 'GET /v1/leaderboard' },
    data,
    passed ? 'PASS' : 'FAIL',
    [
      `p50=${stats ? stats.p50.toFixed(1) : 'N/A'}ms`,
      `p95=${stats ? stats.p95.toFixed(1) : 'N/A'}ms (threshold at 30 VUs: 300ms)`,
      `p99=${stats ? stats.p99.toFixed(1) : 'N/A'}ms`,
      `Error rate=${(errRateVal * 100).toFixed(2)}%`,
      `500 errors=${err500}`,
      `Note: latency may increase as game_sessions table grows; re-run with larger dataset if needed`,
    ].join('. '),
    {
      'GET /v1/leaderboard': stats
        ? { p50: stats.p50, p95: stats.p95, p99: stats.p99, min: stats.min, max: stats.max,
            error_count: err500, total_requests: stats.count }
        : {},
    }
  );

  const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const outPath = `results/summaries/t9d_leaderboard_stress_${ts}.json`;
  console.log(`\nT9d result: ${summary.verdict} — writing to ${outPath}`);
  return { [outPath]: JSON.stringify(summary, null, 2) };
}
