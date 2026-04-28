// T8 — Soak / Stability Test
// Type: Soak
// Same three-scenario split as T5 (12 TTT + 12 GWR + 6 SSE) run for 15 minutes.
// Pass criteria: p95 latency at minute 13-15 within 30% of minute 1-2 baseline,
//   memory growth < 50MB over 15 minutes (checked externally), 0 errors.

import http from 'k6/http';
import { check, sleep } from 'k6';
import { Trend, Counter } from 'k6/metrics';
import { BASE_URL, AUTH_HEADERS, buildSummary, trendStats } from '../../config.js';
import { randomPlayerName } from '../../helpers/gwr.js';

const tttListDur = new Trend('t8_ttt_list_duration', true);
const tttDetailDur = new Trend('t8_ttt_detail_duration', true);
const gwrSubmitDur = new Trend('t8_gwr_submit_duration', true);
const backend5xx = new Counter('t8_backend_5xx');
const client4xx = new Counter('t8_client_4xx');
const transportErrors = new Counter('t8_transport_errors');
const sseConnectionCount = new Counter('t8_sse_connections');

function classifyApiResponse(res) {
  if (!res || res.status === 0 || res.error) {
    transportErrors.add(1);
    return false;
  }
  if (res.status >= 500) {
    backend5xx.add(1);
    return false;
  }
  if (res.status >= 400) {
    client4xx.add(1);
    return false;
  }
  return true;
}

export const options = {
  scenarios: {
    ttt_browsers: {
      executor: 'constant-vus',
      vus: 12,
      duration: '15m',
      startTime: '0s',
      exec: 'tttBrowser',
    },
    gwr_players: {
      executor: 'constant-vus',
      vus: 12,
      duration: '15m',
      startTime: '0s',
      exec: 'gwrPlayer',
    },
    sse_watchers: {
      executor: 'constant-vus',
      vus: 6,
      duration: '15m',
      startTime: '0s',
      exec: 'sseWatcher',
    },
  },
  thresholds: {
    t8_backend_5xx: ['count==0'],
    // Soak goal: latency should not drift. We set generous thresholds and compare
    // early vs late percentiles via the raw NDJSON timeseries in summarise.py.
    t8_gwr_submit_duration: ['p(95)<2000'],
    t8_ttt_list_duration: ['p(95)<400'],
  },
};

let cachedItemIds = [];

export function tttBrowser() {
  const t0 = Date.now();
  const listRes = http.get(
    `${BASE_URL}/v1/text-to-track/items?lang=en`,
    { headers: AUTH_HEADERS, tags: { name: 'GET /v1/text-to-track/items' } }
  );
  tttListDur.add(Date.now() - t0);
  const listOk = classifyApiResponse(listRes) && listRes.status === 200;
  check(listRes, { 'ttt list 200': (r) => r.status === 200 });

  if (!listOk) {
    sleep(2);
    return;
  }

  let items = [];
  try {
    items = JSON.parse(listRes.body).items || [];
  } catch (_) {
    client4xx.add(1);
  }

  if (items && items.length > 0) {
    if (cachedItemIds.length === 0) {
      cachedItemIds = items.map((i) => i.id);
    }
    const id = cachedItemIds[Math.floor(Math.random() * cachedItemIds.length)];
    const t1 = Date.now();
    const detailRes = http.get(
      `${BASE_URL}/v1/text-to-track/items/${id}?lang=en`,
      { headers: AUTH_HEADERS, tags: { name: 'GET /v1/text-to-track/items/:id' } }
    );
    tttDetailDur.add(Date.now() - t1);
    classifyApiResponse(detailRes);
    check(detailRes, { 'ttt detail 200': (r) => r.status === 200 });
  }
  sleep(2);
}

export function gwrPlayer() {
  const res1 = http.post(
    `${BASE_URL}/v1/guess-who-read/session`,
    JSON.stringify({ player_name: randomPlayerName(), locale: 'en' }),
    { headers: AUTH_HEADERS, tags: { name: 'POST /v1/guess-who-read/session' } }
  );
  classifyApiResponse(res1);
  if (res1.status !== 201) return;

  const sessionId = JSON.parse(res1.body).session_id;
  sleep(0.5);

  const res2 = http.post(
    `${BASE_URL}/v1/guess-who-read/${sessionId}/start`,
    JSON.stringify({ locale: 'en' }),
    { headers: AUTH_HEADERS, tags: { name: 'POST /v1/guess-who-read/start' } }
  );
  classifyApiResponse(res2);
  if (res2.status !== 200) return;

  const questions = JSON.parse(res2.body).questions;
  sleep(Math.random() * 5 + 3);

  const answers = questions.map((q) => ({
    qid: q.qid,
    selected_index: Math.floor(Math.random() * 5),
    answer_time_ms: Math.floor(Math.random() * 8000) + 1000,
  }));

  const t2 = Date.now();
  const res3 = http.post(
    `${BASE_URL}/v1/guess-who-read/${sessionId}/submit`,
    JSON.stringify({ answers }),
    { headers: AUTH_HEADERS, tags: { name: 'POST /v1/guess-who-read/submit' } }
  );
  gwrSubmitDur.add(Date.now() - t2);
  classifyApiResponse(res3);
  check(res3, { 'gwr submit 200': (r) => r.status === 200 });

  sleep(5);
}

export function sseWatcher() {
  sseConnectionCount.add(1);
  http.get(`${BASE_URL}/v1/leaderboard/stream`, {
    tags: { name: 'GET /v1/leaderboard/stream (SSE soak)' },
    timeout: '910s', // 15 min + 10s buffer
    responseType: 'none',
  });
}

export function handleSummary(data) {
  const tttList = trendStats(data, 't8_ttt_list_duration');
  const tttDetail = trendStats(data, 't8_ttt_detail_duration');
  const gwrSubmit = trendStats(data, 't8_gwr_submit_duration');
  const err500 = data.metrics.t8_backend_5xx ? data.metrics.t8_backend_5xx.values.count : 0;
  const err4xx = data.metrics.t8_client_4xx ? data.metrics.t8_client_4xx.values.count : 0;
  const transportErr = data.metrics.t8_transport_errors ? data.metrics.t8_transport_errors.values.count : 0;
  const sseCons = data.metrics.t8_sse_connections ? data.metrics.t8_sse_connections.values.count : 0;

  const passed = err500 === 0;

  const summary = buildSummary(
    'T8_soak_stability',
    {
      base_url: BASE_URL,
      duration_seconds: 900,
      split: '12 TTT browsers + 12 GWR players + 6 SSE watchers',
      note: 'Latency trend (early vs late) in raw NDJSON. Memory growth checked via docker stats externally.',
    },
    data,
    passed ? 'PASS' : 'FAIL',
    [
      `TTT list p95=${tttList ? tttList.p95.toFixed(1) : 'N/A'}ms over 15min`,
      `GWR submit p95=${gwrSubmit ? gwrSubmit.p95.toFixed(1) : 'N/A'}ms over 15min`,
      `SSE connections opened=${sseCons}`,
      `Backend 5xx errors=${err500}`,
      `Client 4xx errors=${err4xx} (reported, not backend-performance failures)`,
      `Transport errors=${transportErr} (includes SSE stream timeout/EOF artifacts)`,
      `IMPORTANT: run summarise.py on raw NDJSON to compute early vs late p95 slope and memory trend`,
    ].join('. '),
    {
      'GET /v1/text-to-track/items': tttList ? { p50: tttList.p50, p95: tttList.p95, p99: tttList.p99 } : {},
      'GET /v1/text-to-track/items/:id': tttDetail ? { p50: tttDetail.p50, p95: tttDetail.p95 } : {},
      'POST /v1/guess-who-read/submit': gwrSubmit ? { p50: gwrSubmit.p50, p95: gwrSubmit.p95, p99: gwrSubmit.p99 } : {},
      'SSE connections': { total_opened: sseCons, expected: 6 },
    }
  );

  const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const outPath = `results/summaries/t8_soak_stability_${ts}.json`;
  console.log(`\nT8 result: ${summary.verdict} — writing to ${outPath}`);
  return { [outPath]: JSON.stringify(summary, null, 2) };
}
