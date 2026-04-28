// T2 — TTT Browse Load Test
// Type: Load
// Ramps from 1→30 VUs over 30s, holds for 2 minutes.
// Each VU: GET items list → pick random item → GET item detail → sleep 2s.
// Pass criteria: p95 < 200ms for list, p95 < 150ms for detail, 0 errors.

import http from 'k6/http';
import { check, sleep } from 'k6';
import { Trend } from 'k6/metrics';
import { BASE_URL, buildSummary, trendStats } from '../../config.js';
import { getItemList, getItemDetail } from '../../helpers/ttt.js';

const listLatency = new Trend('ttt_list_duration', true);
const detailLatency = new Trend('ttt_detail_duration', true);

export const options = {
  stages: [
    { duration: '30s', target: 30 },
    { duration: '2m', target: 30 },
    { duration: '10s', target: 0 },
  ],
  thresholds: {
    ttt_list_duration: ['p(95)<200'],
    ttt_detail_duration: ['p(95)<150'],
    http_req_failed: ['rate<0.01'],
  },
};

// Cache a shared list of item IDs fetched once per VU init.
let cachedItemIds = [];

export default function () {
  // Fetch the item list
  const listStart = Date.now();
  const items = getItemList('en');
  listLatency.add(Date.now() - listStart);

  if (items && items.length > 0) {
    // Update local cache of known IDs
    if (cachedItemIds.length === 0) {
      cachedItemIds = items.map((i) => i.id);
    }

    // Pick a random item to fetch detail for
    const randomId = cachedItemIds[Math.floor(Math.random() * cachedItemIds.length)];
    const detailStart = Date.now();
    getItemDetail(randomId, 'en');
    detailLatency.add(Date.now() - detailStart);
  }

  sleep(2); // visitor reading the description
}

export function handleSummary(data) {
  const listStats = trendStats(data, 'ttt_list_duration');
  const detailStats = trendStats(data, 'ttt_detail_duration');
  const errRate = data.metrics.http_req_failed ? data.metrics.http_req_failed.values.rate : 0;

  const listPass = listStats && listStats.p95 < 200;
  const detailPass = detailStats && detailStats.p95 < 150;
  const errPass = errRate < 0.01;
  const passed = listPass && detailPass && errPass;

  const summary = buildSummary(
    'T2_ttt_browse_load',
    { base_url: BASE_URL, max_users: 30, duration_seconds: 150, stages: '0→30 VUs over 30s, hold 2m' },
    data,
    passed ? 'PASS' : 'FAIL',
    [
      `List p95=${listStats ? listStats.p95.toFixed(1) : 'N/A'}ms (threshold 200ms) — ${listPass ? 'OK' : 'FAIL'}`,
      `Detail p95=${detailStats ? detailStats.p95.toFixed(1) : 'N/A'}ms (threshold 150ms) — ${detailPass ? 'OK' : 'FAIL'}`,
      `Error rate=${(errRate * 100).toFixed(2)}% — ${errPass ? 'OK' : 'FAIL'}`,
    ].join('. '),
    {
      'GET /v1/text-to-track/items': listStats
        ? { p50: listStats.p50, p95: listStats.p95, p99: listStats.p99, count: listStats.count }
        : {},
      'GET /v1/text-to-track/items/:id': detailStats
        ? { p50: detailStats.p50, p95: detailStats.p95, p99: detailStats.p99, count: detailStats.count }
        : {},
    }
  );

  const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const outPath = `results/summaries/t2_ttt_browse_load_${ts}.json`;
  console.log(`\nT2 result: ${summary.verdict} — writing to ${outPath}`);
  return { [outPath]: JSON.stringify(summary, null, 2) };
}
