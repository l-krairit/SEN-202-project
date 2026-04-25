// T1 — Health Baseline
// Type: Sanity/Baseline
// Sends 50 sequential requests to /healthz and records latency percentiles.
// Pass criteria: p99 < 20ms, 0 errors.

import http from 'k6/http';
import { check, sleep } from 'k6';
import { Trend, Counter } from 'k6/metrics';
import { BASE_URL, buildSummary, trendStats } from '../../config.js';

const healthLatency = new Trend('health_latency', true);
const errorCount = new Counter('health_errors');

export const options = {
  vus: 1,
  iterations: 50,
  thresholds: {
    health_latency: ['p(99)<20'],
    health_errors: ['count==0'],
  },
};

export default function () {
  const res = http.get(`${BASE_URL}/healthz`, {
    tags: { name: 'GET /healthz' },
  });

  const ok = check(res, {
    'status is 200': (r) => r.status === 200,
    'body has status ok': (r) => {
      try { return JSON.parse(r.body).status === 'ok'; } catch (_) { return false; }
    },
    'db is ok': (r) => {
      try { return JSON.parse(r.body).db === 'ok'; } catch (_) { return false; }
    },
  });

  healthLatency.add(res.timings.duration);
  if (!ok) errorCount.add(1);
}

export function handleSummary(data) {
  const healthStats = trendStats(data, 'health_latency');
  const errors = data.metrics.health_errors ? data.metrics.health_errors.values.count : 0;
  const passed = errors === 0 && healthStats && healthStats.p99 < 20;

  const summary = buildSummary(
    'T1_health_baseline',
    { base_url: BASE_URL, iterations: 50, concurrency: 1 },
    data,
    passed ? 'PASS' : 'FAIL',
    passed
      ? `Health baseline OK. p99=${healthStats.p99.toFixed(1)}ms, all 50 requests succeeded.`
      : `FAIL: p99=${healthStats ? healthStats.p99.toFixed(1) : 'N/A'}ms (threshold 20ms), errors=${errors}`,
    {
      'GET /healthz': healthStats
        ? { p50: healthStats.p50, p95: healthStats.p95, p99: healthStats.p99,
            min: healthStats.min, max: healthStats.max, error_count: errors }
        : {},
    }
  );

  // Detailed per-iteration data is in the raw NDJSON file.
  const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const outPath = `results/summaries/t1_health_baseline_${ts}.json`;
  console.log(`\nT1 result: ${summary.verdict} — writing to ${outPath}`);
  return { [outPath]: JSON.stringify(summary, null, 2) };
}
