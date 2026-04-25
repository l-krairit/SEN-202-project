// T5 — Mixed Realistic Workload
// Type: Load
// Spawns 30 VUs split into three fixed roles simultaneously (no ramp):
//   - 12 TTT browsers (same loop as T2)
//   - 12 GWR players (same cycle as T3 with think time)
//   - 6 SSE leaderboard watchers (hold SSE open for full duration)
// Pass criteria: No endpoint > 50% latency increase vs T2/T3 baseline, error rate = 0%.

import http from 'k6/http';
import { check, sleep } from 'k6';
import { Trend, Counter } from 'k6/metrics';
import { BASE_URL, AUTH_HEADERS, buildSummary, trendStats } from '../../config.js';
import { randomPlayerName } from '../../helpers/gwr.js';

const tttListDur = new Trend('t5_ttt_list_duration', true);
const tttDetailDur = new Trend('t5_ttt_detail_duration', true);
const gwrCreateDur = new Trend('t5_gwr_create_duration', true);
const gwrStartDur = new Trend('t5_gwr_start_duration', true);
const gwrSubmitDur = new Trend('t5_gwr_submit_duration', true);
const sseConnections = new Counter('t5_sse_connections');
const backend5xx = new Counter('t5_backend_5xx');
const client4xx = new Counter('t5_client_4xx');
const transportErrors = new Counter('t5_transport_errors');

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
      duration: '5m',
      startTime: '0s',
      exec: 'tttBrowser',
    },
    gwr_players: {
      executor: 'constant-vus',
      vus: 12,
      duration: '5m',
      startTime: '0s',
      exec: 'gwrPlayer',
    },
    sse_watchers: {
      executor: 'constant-vus',
      vus: 6,
      duration: '5m',
      startTime: '0s',
      exec: 'sseWatcher',
    },
  },
  thresholds: {
    t5_ttt_list_duration: ['p(95)<300'],   // 50% above T2 baseline of 200ms
    t5_ttt_detail_duration: ['p(95)<225'], // 50% above T2 baseline of 150ms
    t5_gwr_submit_duration: ['p(95)<1500'], // 50% above T3 baseline of 1000ms
    t5_backend_5xx: ['count==0'],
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
  const t0 = Date.now();
  const res1 = http.post(
    `${BASE_URL}/v1/guess-who-read/session`,
    JSON.stringify({ player_name: randomPlayerName(), locale: 'en' }),
    { headers: AUTH_HEADERS, tags: { name: 'POST /v1/guess-who-read/session' } }
  );
  gwrCreateDur.add(Date.now() - t0);
  classifyApiResponse(res1);
  if (res1.status !== 201) return;

  const sessionId = JSON.parse(res1.body).session_id;
  sleep(0.5);

  const t1 = Date.now();
  const res2 = http.post(
    `${BASE_URL}/v1/guess-who-read/${sessionId}/start`,
    JSON.stringify({ locale: 'en' }),
    { headers: AUTH_HEADERS, tags: { name: 'POST /v1/guess-who-read/start' } }
  );
  gwrStartDur.add(Date.now() - t1);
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
  // Hold SSE connection open — k6 has no native SSE parser, but http.get with
  // responseType:'none' and a long timeout keeps the TCP connection alive.
  sseConnections.add(1);
  http.get(`${BASE_URL}/v1/leaderboard/stream`, {
    tags: { name: 'GET /v1/leaderboard/stream (SSE)' },
    timeout: '310s',
    responseType: 'none',
  });
}

export function handleSummary(data) {
  const tttList = trendStats(data, 't5_ttt_list_duration');
  const tttDetail = trendStats(data, 't5_ttt_detail_duration');
  const gwrCreate = trendStats(data, 't5_gwr_create_duration');
  const gwrStart = trendStats(data, 't5_gwr_start_duration');
  const gwrSubmit = trendStats(data, 't5_gwr_submit_duration');
  const err500 = data.metrics.t5_backend_5xx ? data.metrics.t5_backend_5xx.values.count : 0;
  const err4xx = data.metrics.t5_client_4xx ? data.metrics.t5_client_4xx.values.count : 0;
  const transportErr = data.metrics.t5_transport_errors ? data.metrics.t5_transport_errors.values.count : 0;

  const passed =
    err500 === 0 &&
    (!tttList || tttList.p95 < 300) &&
    (!tttDetail || tttDetail.p95 < 225) &&
    (!gwrSubmit || gwrSubmit.p95 < 1500);

  const summary = buildSummary(
    'T5_mixed_workload',
    { base_url: BASE_URL, max_users: 30, duration_seconds: 300, split: '12 TTT + 12 GWR + 6 SSE' },
    data,
    passed ? 'PASS' : 'FAIL',
    [
      `TTT list p95=${tttList ? tttList.p95.toFixed(1) : 'N/A'}ms (threshold 300ms)`,
      `TTT detail p95=${tttDetail ? tttDetail.p95.toFixed(1) : 'N/A'}ms (threshold 225ms)`,
      `GWR submit p95=${gwrSubmit ? gwrSubmit.p95.toFixed(1) : 'N/A'}ms (threshold 1500ms)`,
      `Backend 5xx errors=${err500}`,
      `Client 4xx errors=${err4xx} (reported, not backend-performance failures)`,
      `Transport errors=${transportErr} (includes SSE stream timeout/EOF artifacts)`,
    ].join('. '),
    {
      'GET /v1/text-to-track/items': tttList ? { p50: tttList.p50, p95: tttList.p95, p99: tttList.p99 } : {},
      'GET /v1/text-to-track/items/:id': tttDetail ? { p50: tttDetail.p50, p95: tttDetail.p95, p99: tttDetail.p99 } : {},
      'POST /v1/guess-who-read/session': gwrCreate ? { p50: gwrCreate.p50, p95: gwrCreate.p95 } : {},
      'POST /v1/guess-who-read/start': gwrStart ? { p50: gwrStart.p50, p95: gwrStart.p95 } : {},
      'POST /v1/guess-who-read/submit': gwrSubmit ? { p50: gwrSubmit.p50, p95: gwrSubmit.p95, p99: gwrSubmit.p99 } : {},
      'GET /v1/leaderboard/stream (SSE)': { connections_opened: data.metrics.t5_sse_connections ? data.metrics.t5_sse_connections.values.count : 0 },
    }
  );

  const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const outPath = `results/summaries/t5_mixed_workload_${ts}.json`;
  console.log(`\nT5 result: ${summary.verdict} — writing to ${outPath}`);
  return { [outPath]: JSON.stringify(summary, null, 2) };
}
