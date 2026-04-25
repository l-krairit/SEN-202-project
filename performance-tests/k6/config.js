// k6/config.js — Single source of truth for all k6 backend tests.
// Import from this file; never hardcode URLs or secrets in test files.

export const BASE_URL = __ENV.BASE_URL || 'http://localhost:8080';
export const CLIENT_SECRET = __ENV.CLIENT_SECRET || 'demo-client-secret-2024';

export const AUTH_HEADERS = {
  'X-Client-Secret': CLIENT_SECRET,
  'Content-Type': 'application/json',
};

// Default thresholds by test category — individual tests may override.
export const LOAD_THRESHOLDS = {
  http_req_failed: [{ threshold: 'rate<0.01', abortOnFail: false }],
  http_req_duration: [{ threshold: 'p(95)<2000', abortOnFail: false }],
};

export const STRESS_THRESHOLDS = {
  http_req_failed: [{ threshold: 'rate<0.05', abortOnFail: true }],
  http_req_duration: [{ threshold: 'p(99)<10000', abortOnFail: true }],
};

// Helper: build the standard summary JSON object from k6 handleSummary data.
export function buildSummary(testName, config, data, verdict, notes, perEndpoint) {
  const dur = data.metrics.http_req_duration;
  const reqs = data.metrics.http_reqs;
  const failed = data.metrics.http_req_failed;

  const totalReqs = reqs ? reqs.values.count : 0;
  const errRate = failed ? failed.values.rate : 0;
  const errorCount = Math.round(totalReqs * errRate);

  return {
    test_name: testName,
    timestamp: new Date().toISOString(),
    config: config,
    summary: {
      total_requests: totalReqs,
      success_count: totalReqs - errorCount,
      error_count: errorCount,
      error_rate_pct: parseFloat((errRate * 100).toFixed(2)),
      rps_avg: reqs ? parseFloat(reqs.values.rate.toFixed(2)) : 0,
    },
    latency_ms: dur
      ? (() => {
          const v = dur.values;
          const safe = (val) => val != null ? parseFloat(val.toFixed(2)) : null;
          return {
            p50: safe(v['p(50)'] != null ? v['p(50)'] : v['med']),
            p75: safe(v['p(75)']),
            p95: safe(v['p(95)']),
            p99: safe(v['p(99)']),
            min: safe(v.min),
            max: safe(v.max),
            avg: safe(v.avg),
          };
        })()
      : {},
    per_endpoint: perEndpoint || {},
    timeseries: [], // populated by scripts/summarise.py from raw NDJSON
    verdict: verdict,
    notes: notes,
  };
}

// Helper: extract Trend metric stats from handleSummary data.
// NOTE: k6 handleSummary exposes 'med' for the median (not 'p(50)'), and does
// not include 'p(75)' by default. All values are guarded against undefined.
export function trendStats(data, metricName) {
  const m = data.metrics[metricName];
  if (!m || !m.values) return null;
  const v = m.values;
  const safe = (val) => (val != null ? parseFloat(val.toFixed(2)) : null);
  return {
    p50: safe(v['p(50)'] != null ? v['p(50)'] : v['med']),
    p75: safe(v['p(75)']),   // null when not explicitly requested
    p95: safe(v['p(95)']),
    p99: safe(v['p(99)']),
    min: safe(v.min),
    max: safe(v.max),
    avg: safe(v.avg),
    count: v.count,
  };
}
