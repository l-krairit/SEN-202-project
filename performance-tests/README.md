# View 'til Touch — Performance Test Suite

**Course:** SEN-202 Software Quality Assurance

Tests T1–T9 use [k6](https://k6.io/). Tests T10–T13 use [Playwright](https://playwright.dev/python/) (Python).

---

## Prerequisites

The Docker stack must be running before any tests are executed.

```bash
cd /home/mozart/SEN-202-project
docker compose up -d
# Verify
curl http://localhost:8080/healthz
```

---

## Install k6

```bash
# Ubuntu / Debian
sudo gpg --no-default-keyring --keyring /usr/share/keyrings/k6-archive-keyring.gpg \
    --keyserver hkp://keyserver.ubuntu.com:80 --recv-keys C5AD17C747E3415A3642D57D77C6C491D6AC1D69
echo "deb [signed-by=/usr/share/keyrings/k6-archive-keyring.gpg] https://dl.k6.io/deb stable main" \
    | sudo tee /etc/apt/sources.list.d/k6.list
sudo apt-get update && sudo apt-get install k6
```

---

## Install Playwright (Python)

```bash
python3 -m pip install playwright requests
python3 -m playwright install chromium

# For stress-test graph generation (latency + CPU stair plots)
python3 -m pip install matplotlib
```

---

## Running Tests

### Run a single backend test

```bash
cd /home/mozart/SEN-202-project/performance-tests
k6 run --env CLIENT_SECRET=demo-client-secret-2024 \
       --out json=results/raw/t1_$(date +%Y%m%d_%H%M%S).ndjson \
       k6/tests/load/t1_health_baseline.js
```

### Run all backend tests (T1–T9)

```bash
cd /home/mozart/SEN-202-project/performance-tests
bash scripts/run_backend_tests.sh
```

### Run all frontend tests (T10–T13)

```bash
cd /home/mozart/SEN-202-project/performance-tests
bash scripts/run_frontend_tests.sh
```

### Run all tests and produce combined report

```bash
cd /home/mozart/SEN-202-project/performance-tests
bash scripts/run_all.sh
```

---

## Output

All results are written to `results/`:

```
results/
├── raw/         ← k6 raw NDJSON output (large; for post-processing)
├── cpu/         ← Docker CPU samples during stress tests (CSV)
├── summaries/   ← Clean JSON summaries (one per test run)
├── plots/       ← Generated stress graphs (PNG)
├── graph_index.json ← Summary file to graph file mapping
└── combined_report.json  ← All test summaries + overall verdict
```

Stress-test timeseries summaries additionally include:

- `stress_staircase.latency_by_concurrency`: p50/p95/p99 latency per staircase step
- `stress_staircase.cpu_by_concurrency`: CPU average/max per staircase step (when CPU CSV is present)
- `graphs.latency_vs_concurrency`: staircase latency plot path
- `graphs.cpu_vs_concurrency`: staircase CPU plot path

CPU note:

- CPU is stored as percent of all host CPU threads (`cpu_pct_all_threads`), not per-thread percent.
- Example: on an 8-thread host, a full single core is reported as ~12.5%.

Graph coverage note:

- Every test summary gets at least one graph in `results/plots/`.
- Backend tests: latency-over-time (plus stress staircase latency/CPU where available).
- Frontend soak/stress/spike tests: memory/DOM/nav/success graphs based on test purpose.

---

## Test Coverage

| Test | Tool | Type | Key Question |
|------|------|------|-------------|
| T1 | k6 | Sanity | Health check baseline |
| T2 | k6 | Load | TTT browse 30 users |
| T3 | k6 | Load | GWR game flow 20 users |
| T4 | k6 | Spike | 30 simultaneous submits |
| T5 | k6 | Load | Mixed realistic workload |
| T6 | k6 | Load | 30 SSE connections |
| T7 | k6 | Stress | SQLite write stress 5→100 VUs |
| T8 | k6 | Soak | 15-minute stability |
| T9a | k6 | Stress | TTT list breaking point |
| T9b | k6 | Stress | TTT detail breaking point |
| T9c | k6 | Stress | GWR session creation stress |
| T9d | k6 | Stress | Leaderboard REST stress |
| T9e | k6 | Stress | GWR submit deep stress |
| T10 | Playwright | Soak | Frontend SSE memory leak |
| T11 | Playwright | Load | Page load baseline |
| T12 | Playwright | Stress | Rapid navigation stress |
| T13 | Playwright | Spike | Cold-start + leaderboard burst |

Note: stress staircases are configured to scale up to a maximum of 100 concurrent users where applicable.
