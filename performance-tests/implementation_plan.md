# View 'til Touch — Performance Test Plan

**Course:** SEN-202 Software Quality Assurance  
**Project:** View 'til Touch (Museum/Expo Kiosk)  
**Deployment Context:** Book fair kiosk, touchscreen display, up to 30 concurrent users  
**Backend:** Express + better-sqlite3 (SQLite WAL mode), port 8080  
**Test Framework:** k6 (backend tests T1–T9), Playwright Python (browser test T10)  
**Output:** JSON reports per test run

---

## Context & Rationale

View 'til Touch is **not a web-scale internet app**. It runs on a single machine at a book fair kiosk. "Performance" here means:

- The kiosk screen stays responsive while multiple visitors interact
- Game sessions create/submit simultaneously without data corruption
- The leaderboard SSE stream stays live without degrading other requests
- SQLite (synchronous, single-writer via better-sqlite3) does not become a bottleneck under the expected crowd

**Realistic load ceiling:** 30 concurrent visitors, with bursts during popular time slots (e.g., all 30 hitting Submit at the same time after a group activity).

The tests below are designed to answer real questions about this specific system, not to stress-test for internet scale.

---

## System Under Test (SUT)

| Component | URL | Auth Header |
|---|---|---|
| Health check | `GET /healthz` | none |
| TTT browse | `GET /v1/text-to-track/items?lang=en` | `X-Client-Secret` |
| TTT detail | `GET /v1/text-to-track/items/:id?lang=en` | `X-Client-Secret` |
| GWR create session | `POST /v1/guess-who-read/session` | `X-Client-Secret` |
| GWR start session | `POST /v1/guess-who-read/:id/start` | `X-Client-Secret` |
| GWR submit answers | `POST /v1/guess-who-read/:id/submit` | `X-Client-Secret` |
| Leaderboard (REST) | `GET /v1/leaderboard` | `X-Client-Secret` |
| Leaderboard (SSE) | `GET /v1/leaderboard/stream` | `X-Client-Secret` |

---

## Test Suite Overview

| # | Test Name | Type | Key Question |
|---|---|---|---|
| T1 | Health Baseline | Sanity | Is the server up and fast at zero load? |
| T2 | TTT Browse Load | Load | Can catalog browsing handle 30 users normally? |
| T3 | GWR Full Game Flow Load | Load | Can the game flow handle 20 concurrent players? |
| T4 | Simultaneous Submit Spike | Spike | What if 30 players submit at the exact same moment? |
| T5 | Mixed Realistic Workload | Load | Does real mixed usage stay stable? |
| T6 | SSE Leaderboard Connections | Load | Do 30 open SSE connections degrade game API latency? |
| T7 | SQLite Write Stress | Stress | At what concurrency does the system degrade or error? |
| T8 | Soak / Stability | Soak | Does performance drift over 10 minutes of sustained load? |

All tests output a structured JSON report to `results/<test_name>_<timestamp>.json`.

---

## T1 — Health Baseline

**Endpoint:** `GET /healthz`  
**Type:** Sanity / Baseline  

**Purpose:** Establish a reference point before any load. Measure raw no-load response time. All later tests compare against this. If T1 already shows high latency, the machine itself is the problem.

**Logic:**
- Send 50 sequential requests to `/healthz`
- No concurrency — purely sequential
- Record response time for each request
- Compute p50, p95, p99, min, max

**What to observe:**
- p99 should be under 20 ms — this is a trivial health check with no DB logic
- Any non-200 means the server is not ready; stop all testing
- This also warms up any TCP connection overhead so it does not skew later tests

**Pass criteria:** p99 < 20 ms, 0 errors

---

## T2 — TTT Browse Load Test

**Endpoints:** `GET /v1/text-to-track/items`, `GET /v1/text-to-track/items/:id`  
**Type:** Load  

**Purpose:** Text-to-Track is the passive browse experience. At a book fair, many visitors will scroll the catalog simultaneously without interacting with the game. This is the highest-frequency read workload. SQLite in WAL mode handles concurrent reads well in theory — this test confirms that holds for 30 users.

**Logic:**
- Ramp from 1 → 30 virtual users over 30 seconds (add 1 new user per second)
- Hold at 30 users for 2 minutes
- Each virtual user loops continuously:
  1. GET /items?lang=en
  2. Pick a random item ID from the returned list
  3. GET /items/:id?lang=en
  4. Sleep 2 seconds (think time — visitor reading the description)
- Record latency separately for the list endpoint and the detail endpoint

**What to observe:**
- p95 for list endpoint should stay under 200 ms at 30 users
- p95 for detail endpoint should stay under 150 ms (single-row SELECT by primary key)
- Error rate should be 0% — pure reads, SQLite WAL allows unlimited concurrent readers
- Transport-level connection resets (HTTP EOF before response body) are not expected on read-only endpoints
- If latency climbs significantly, the bottleneck is likely the synchronous nature of better-sqlite3 or Express request queuing — not SQLite read contention itself

**Pass criteria:** p95 < 200 ms for both endpoints, error rate = 0%, throughput stable during steady state

---

## T3 — GWR Full Game Flow Load Test

**Endpoints:** `POST /session` → `POST /:id/start` → `POST /:id/submit`  
**Type:** Load  

**Purpose:** The core write-heavy flow. Each complete game involves 3 sequential API calls, each writing to SQLite. With 20 players active at once, writes will queue behind each other because better-sqlite3 is synchronous (one writer at a time). The question is whether the queue stays short enough to feel responsive.

**Logic:**
- Ramp from 1 → 20 concurrent virtual players over 30 seconds
- Hold at 20 for 3 minutes
- Each virtual player executes one complete game cycle:
  1. POST /session with a random player name and locale "en"
  2. Sleep 500 ms (reading the instructions screen)
  3. POST /:id/start with locale "en"
  4. Sleep random 3–8 seconds (playing the game — time varies per player)
  5. POST /:id/submit with 10 randomly generated answers
  6. Sleep 5 seconds before starting a new game cycle
- Record latency per step separately

**What to observe:**
- The submit step will be slowest — it scores answers, inserts game_answers rows, updates game_sessions, and broadcasts to SSE clients
- p95 for submit should stay under 1000 ms at 20 concurrent players; exceeding 2000 ms means the write queue is backing up significantly
- Session creation and start should stay under 300 ms p95
- Transport-level EOF errors (connection resets under SQLite write contention) are tolerated up to 5%; 500 responses must remain 0 — a 500 indicates SQLite BUSY or LOCKED bubbling up to the client with no retry
- Check that correct session IDs are returned and subsequent calls use them correctly (data integrity under concurrency)

**Pass criteria:** submit p95 < 1000 ms, HTTP 500 error count = 0, transport error rate < 5%

---

## T4 — Simultaneous Submit Spike Test

**Endpoint:** `POST /v1/guess-who-read/:id/submit`  
**Type:** Spike  

**Purpose:** Simulates the most stressful realistic scenario: a facilitator-led group activity where all 30 players submit within the same 1–2 second window. Because better-sqlite3 serialises writes, these 30 requests form a queue. The question is whether all complete successfully (just slower) or whether some fail or timeout.

**Logic:**
- Setup phase (not measured): pre-create 30 game sessions and start all of them
- Spike phase: fire all 30 submit requests with a 33 ms stagger between each VU (VU 0 fires immediately, VU 29 fires at ~967 ms — total window under 1 second)
- Record time-to-complete for each individual submit request, and the time for the very last one to finish
- Also: open one SSE leaderboard connection before the spike and count how many leaderboard broadcast events it receives (should receive 30 updates, possibly batched)

**What to observe:**
- All 30 should return 200 — if any return 500 or timeout, that is a critical finding
- The last-to-complete time reveals queue depth. At 50 ms per write, 30 requests = ~1.5 s for the last one — acceptable. At 500 ms per write under contention, the last one waits 15 s — problematic for UX
- The SSE client should receive leaderboard updates; missed broadcasts mean the real-time feature is unreliable under spike load

**Pass criteria:** 100% success rate (all 30 return 200), last submit completes within 5 seconds, SSE leaderboard receives updates

---

## T5 — Mixed Realistic Workload

**Endpoints:** all client-facing endpoints simultaneously  
**Type:** Load  

**Purpose:** At the actual book fair, different visitors do different things simultaneously — some browse TTT, some play GWR, the leaderboard is open on a second screen. This is the closest simulation of an actual busy hour. It tests whether SSE connections interfere with active game API calls and whether the mixed read/write workload on SQLite behaves as expected.

**Logic:**
- Spawn 30 virtual users split into fixed roles (no ramp — start all at once to simulate arriving visitors):
  - 12 users: TTT browsers (same loop as T2)
  - 12 users: GWR players (same cycle as T3, with think time)
  - 6 users: leaderboard watchers — open an SSE connection and hold it open for the full test duration
- Run for 5 minutes
- Record latency per endpoint group separately, total error rate, overall RPS

**What to observe:**
- Compare TTT p95 here vs T2 — if it is more than 50% higher, the GWR writes or SSE connections are starving reads
- Compare GWR submit p95 here vs T3 — similar comparison
- The 6 open SSE connections should not produce noticeable overhead; Node.js handles persistent connections via event emitters and the broadcast loop is O(n) over listeners
- Check that leaderboard watchers receive GWR submit events in real time (within 2 seconds of each submit completing)

**Pass criteria:** No endpoint shows more than 50% latency increase vs its isolated T2/T3 baseline (list p95 < 300 ms, detail p95 < 225 ms, submit p95 < 1500 ms), backend 5xx error count = 0. Transport errors (SSE stream EOF, connection resets under write contention) are measured separately and do not fail the test.

---

## T6 — SSE Connection Stress

**Endpoint:** `GET /v1/leaderboard/stream`  
**Type:** Load  

**Purpose:** Each open SSE connection is a persistent HTTP connection that Express must maintain with an active response object and a registered listener for leaderboard updates. Thirty simultaneous open connections is the realistic maximum. This test checks that holding 30 SSE connections does not consume memory unboundedly, exhaust file descriptors, or add significant overhead to leaderboard broadcasts during game submits.

**Logic:**
- Open 30 SSE client connections simultaneously, all staying open for 3 minutes
- In parallel, fire GWR game submits at 1 RPS (one per second) to trigger leaderboard broadcasts
- Record: API process memory sampled every 30 seconds, latency of each game submit (should not be affected by the 30 SSE listeners), arrival time of SSE leaderboard events at each of the 30 clients, heartbeat arrival timing (spec says every 30 seconds)

**What to observe:**
- Memory should remain roughly stable over 3 minutes with 30 SSE connections open — a steady climb indicates a listener leak (e.g., listeners not removed on client disconnect)
- Each game submit triggers a broadcast to all 30 SSE listeners; this is synchronous work inside the submit handler. At 30 clients it adds very little overhead, but verify submit latency does not increase vs T3 baseline
- All 30 SSE clients should receive each leaderboard update event within 2 seconds of the triggering submit completing
- Heartbeats should arrive at ~30 second intervals on each connection (± 2 seconds)

**Pass criteria:** API memory growth < 20 MB over 3 minutes, game submit p95 stays within T3 baseline + 20%, all 30 SSE clients receive events, heartbeats on schedule

---

## T7 — SQLite Write Stress (Breaking Point)

**Endpoint:** `POST /v1/guess-who-read/:id/submit`  
**Type:** Stress  

**Purpose:** Find the practical capacity ceiling of the SQLite write path by incrementally increasing load beyond the expected 30-user ceiling. This tells us how much safety margin exists. The kiosk does not need to serve 1000 users — but knowing where it starts to fail (e.g., at 50 or 100 concurrent submits) is good engineering knowledge.

**Logic:**
- Pre-create batches of game sessions for each step (setup outside measurement window)
- Run submit-only load at increasing concurrency steps: 5 → 10 → 20 → 30 → 40 → 50 → 75 → 100
- Hold each step for 30 seconds, then move to the next
- At each step record: p50, p95, p99 latency, error rate, requests per second
- Stop if error rate exceeds 5% or p99 exceeds 10 seconds

**What to observe:**
- Throughput (RPS) will increase with concurrency up to a point, then flatten (saturation point) and eventually decline (overloaded point)
- Latency will increase roughly linearly with concurrency beyond the saturation point because writes queue behind each other
- First errors will likely be 500s from SQLite throwing BUSY under high contention, or request timeouts if Express drops connections
- The team should confirm the saturation point is comfortably above 30 — which is the kiosk's max realistic load
- If saturation is at or below 30, that is a reportable finding with an architectural explanation (synchronous SQLite writer)

**Pass criteria (relative):** System sustains 30 concurrent submits with p99 < 3 seconds and 0 errors. Document the exact concurrency level where errors first appear and what the error type is.

---

## T8 — Soak / Stability Test

**Endpoints:** Full mixed workload (same as T5)  
**Type:** Soak  

**Purpose:** The book fair runs all day. The kiosk is never restarted. This test runs the realistic mixed workload for 10 minutes to detect slow-moving problems: memory leaks from accumulated SSE listeners, SQLite WAL file growth, or response time drifting upward as the session count in the database grows.

**Logic:**
- Same user split as T5: 12 TTT browsers, 12 GWR players, 6 SSE leaderboard watchers
- Run for **15 minutes** at steady state without any ramp-down
- Every 30 seconds, record a snapshot: p95 latency for each endpoint group, API process memory usage, SSE client connection count
- At the end, compare the p95 at minute 13–15 versus minute 1–2
- In the report, plot memory and latency as a time-series and **extrapolate the trend line** to estimate 8-hour behaviour — this is standard practice; you do not need to run for 8 hours to demonstrate a leak or drift

> **Note on soak duration:** A 15-minute soak is sufficient for a kiosk context. Memory leaks and latency drift that would cause problems over an 8-hour fair day will produce a visible trend slope within 10–15 minutes. The key output is the trend line gradient, not the absolute end value. Full overnight soaks are only run in production-like staging environments before major releases.

**What to observe:**
- If p95 latency trends upward over 10 minutes (even slowly), something is accumulating — most likely DB row count affecting query plans, or a memory leak causing GC pressure
- Memory growth: a few MB is fine (Node.js GC is not perfectly tight), but more than 10 MB/minute growth is a sign of a leak, likely from SSE listener objects not being cleaned up on disconnect
- SQLite WAL file: after 10 minutes of writes, the WAL file should be checkpointed periodically and not grow unboundedly (better-sqlite3 in WAL mode does this automatically at 1000 pages by default)
- The SSE leaderboard watchers that opened at minute 0 should still be receiving events at minute 10 — if any silently drop, the SSE connection management has a timeout bug

**Pass criteria:** p95 latency at minute 15 within 30% of minute 1 baseline, total memory growth < 50 MB over 15 minutes, 0 errors throughout, SSE connections still live at minute 15

---

## Output Format

Each test script produces a JSON file at `results/<test_name>_<timestamp>.json`:

```json
{
  "test_name": "T3_gwr_full_game_load",
  "timestamp": "2026-04-21T10:30:00Z",
  "config": {
    "base_url": "http://localhost:8080",
    "max_users": 20,
    "duration_seconds": 180
  },
  "summary": {
    "total_requests": 1800,
    "success_count": 1800,
    "error_count": 0,
    "error_rate_pct": 0.0,
    "rps_avg": 10.0
  },
  "latency_ms": {
    "p50": 42,
    "p75": 85,
    "p95": 210,
    "p99": 480,
    "min": 12,
    "max": 950
  },
  "per_endpoint": {
    "POST /session": { "p50": 30, "p95": 90, "error_count": 0 },
    "POST /start":   { "p50": 45, "p95": 130, "error_count": 0 },
    "POST /submit":  { "p50": 80, "p95": 210, "error_count": 0 }
  },
  "timeseries": [
    { "elapsed_s": 30, "p95_ms": 195, "rps": 9.8 },
    { "elapsed_s": 60, "p95_ms": 208, "rps": 10.1 }
  ],
  "verdict": "PASS",
  "notes": "All endpoints within thresholds. Submit p95 peaks at 210ms under 20 concurrent users."
}
```

---

## T9 — Per-Endpoint Backend Stress Tests

**Endpoints:** Each client-facing endpoint stressed individually  
**Type:** Stress  

**Purpose:** T7 already stresses the GWR submit path specifically. T9 extends the same "find the breaking point" logic to every other significant endpoint independently. This isolates which endpoints have the tightest capacity ceiling and why — the root cause differs per endpoint (read query complexity, write serialisation, SSE fan-out, static file I/O).

There are five sub-tests, each run as a separate script:

---

### T9a — TTT Item List Stress

**Endpoint:** `GET /v1/text-to-track/items?lang=en`

**Logic:**
- Increase concurrent requesters in steps: 10 → 20 → 30 → 50 → 75 → 100
- Each step runs for 30 seconds; no think time between requests (maximum pressure)
- Record p50, p95, p99, error rate, RPS at each step
- Stop when error rate > 5% or p99 > 5 seconds

**What to observe:**
- This is a pure SELECT with no writes, so SQLite WAL should allow very high concurrency
- The bottleneck will likely be Express's synchronous request handling or better-sqlite3 connection overhead rather than the query itself
- If errors appear at low concurrency (e.g., below 50), check whether better-sqlite3 is creating a new DB connection per request or reusing one
- The throughput curve flattening point tells you the maximum read RPS this endpoint can sustain

**Pass criteria:** 0 errors at 30 concurrent, document the exact step where errors first appear

---

### T9b — TTT Item Detail Stress

**Endpoint:** `GET /v1/text-to-track/items/:id?lang=en`

**Logic:**
- Same step pattern: 10 → 20 → 30 → 50 → 75 → 100 concurrent requesters
- Rotate through all valid item IDs so cache effects are consistent (not all hitting the same row)
- 30 seconds per step, no think time
- Record per-step: p50, p95, p99, error rate

**What to observe:**
- Single-row SELECT by primary key — should be fast and handle high concurrency well
- Slightly different from T9a because this hits a different query plan (WHERE id = ?) versus a full table scan for the list
- Compare breaking point vs T9a — both are reads, but the list query scans more rows

**Pass criteria:** 0 errors at 30 concurrent, breaking point documented

---

### T9c — GWR Session Creation Stress

**Endpoint:** `POST /v1/guess-who-read/session`  
Body: `{ "player_name": "<random>", "locale": "en" }`

**Logic:**
- Steps: 10 → 20 → 30 → 40 → 50 → 75 → 100 concurrent requesters
- Each request inserts a new row into game_sessions — this is a write, so SQLite serialises
- 30 seconds per step, no think time
- Record p50, p95, p99, error rate, RPS
- Also check: do any duplicate session IDs appear? (data integrity under concurrent inserts)

**What to observe:**
- This is a simple INSERT with UUID generation — lighter than the submit endpoint
- The breaking point should be higher than submit (T9e) because it does far less work per write
- Errors here (500s) would indicate SQLite BUSY with no retry — the same concern as T7 but isolated to this lighter write
- Verify that all inserted sessions have unique IDs even under high concurrency (UUID v4 collision risk is negligible but worth confirming)

**Pass criteria:** 0 errors at 30 concurrent, all session IDs unique, breaking point documented

---

### T9d — Leaderboard REST Stress

**Endpoint:** `GET /v1/leaderboard`

**Logic:**
- Steps: 10 → 20 → 30 → 50 → 75 → 100 concurrent requesters
- 30 seconds per step, no think time
- Record p50, p95, p99, error rate

**What to observe:**
- This query does an ORDER BY score DESC with a LIMIT — a read with sorting, more expensive than a simple key lookup
- The leaderboard page on the kiosk polls this (or uses SSE); understanding its read ceiling matters
- As the game_sessions table grows over the day (more completed games), this query touches more rows — check whether latency at 100 rows in the DB differs from 1000 rows (run once at each)
- If the leaderboard uses an index on (score, total_time_ms), it should stay fast regardless of row count

**Pass criteria:** 0 errors at 30 concurrent, p95 < 300 ms at 30 concurrent, breaking point documented

---

### T9e — GWR Submit Stress (isolated, deeper than T7)

**Endpoint:** `POST /v1/guess-who-read/:id/submit`

**Logic:**
- This is an extension of T7 but with finer-grained steps and more data collected
- Steps: 5 → 10 → 15 → 20 → 25 → 30 → 35 → 40 → 50 → 75 → 100
- Pre-create all sessions before each step (setup not measured)
- At each step, also record: time for first submit to complete vs last submit to complete (queue depth indicator), whether any SSE clients connected during the test receive all expected broadcasts
- 30 seconds per step

**What to observe:**
- The gap between first-complete and last-complete at each concurrency level reveals the write queue depth directly
- At 30 concurrent: if first completes in 80 ms and last completes in 2.4 s, you have ~30 × 80 ms = 2.4 s queue — that is the serialisation cost made explicit
- Any 500 errors indicate SQLite BUSY bubbling up to the client — a missing retry or transaction timeout
- SSE broadcast reliability: do all pre-connected SSE clients receive an event for every submit, even when 40+ submits are queuing?

**Pass criteria:** 0 errors at 30 concurrent, queue depth (last - first complete time) < 5 s at 30 concurrent, breaking point above 30 documented

---

## T10 — Frontend SSE Leaderboard Memory Leak Test

**Tool:** Playwright (Chromium)  
**Page under test:** `/leaderboard` (the Angular leaderboard page with SSE)  
**Type:** Soak / Browser-side  

**Purpose:** This test is fundamentally different from all others — it runs inside a real browser, not against the API. The leaderboard page opens an `EventSource` SSE connection to `/v1/leaderboard/stream`. As long as the page stays open, Angular subscribes to the event stream, updates the leaderboard display on each event, and the browser allocates DOM nodes, component objects, and Angular change detection cycles. The question is: does the browser heap grow over time, or does Angular clean up properly between leaderboard updates?

At a book fair, the leaderboard page may be open on a second screen for 8 hours straight. Even a small leak per SSE event (e.g., a DOM node not removed, or an Angular subscription not unsubscribed) will accumulate into a significant memory problem by end of day. The test runs for **12 minutes** (5 min idle + 5 min active + 2 min recovery) — long enough to measure the leak rate and extrapolate to 8 hours without waiting for actual failure.

**Logic:**

The test has three phases:

**Phase 1 — Idle SSE (no game activity), 5 minutes:**
- Open the leaderboard page in Playwright's Chromium
- Connect to the Chrome DevTools Protocol (CDP) to access the JavaScript heap
- Every 30 seconds, call `Performance.getMetrics()` and `HeapProfiler.takeHeapSnapshot()` (or use `page.evaluate` to call `window.performance.memory.usedJSHeapSize`)
- Record heap size at each sample
- No game submits happen during this phase — the SSE connection is open but only heartbeats arrive
- Goal: confirm that heartbeat events alone do not cause heap growth

**Phase 2 — Active SSE (game submits at 1 per 10 seconds), 5 minutes:**
- While keeping the same leaderboard page open, start firing GWR game submits from a Python script at 1 submit every 10 seconds (30 submits total over 5 minutes)
- Each submit triggers a leaderboard SSE event, which Angular receives and re-renders the leaderboard table
- Continue sampling heap every 30 seconds
- Goal: measure heap growth per SSE leaderboard update — if the heap grows by X bytes per update and never gets collected, that is a leak

**Phase 3 — Recovery check, 2 minutes:**
- Stop the game submits
- Wait 2 minutes with no activity (SSE heartbeats only)
- Force a garbage collection via CDP (`HeapProfiler.collectGarbage`)
- Take a final heap snapshot
- Compare post-GC heap vs Phase 1 baseline — if they are similar, memory was just deferred GC (fine); if post-GC heap is significantly higher than baseline, objects are being retained and cannot be collected (genuine leak)

**What to observe:**

- **Heap size trend during Phase 2:** Plot heap size vs time. A flat or sawtooth pattern (allocate → GC → allocate) is healthy. A steadily rising line with no drops is a leak.
- **Heap size per SSE event:** Divide total heap growth in Phase 2 by 30 (number of events). If each event adds even 100 KB that is never released, 3000 events over an 8-hour day = 300 MB — a serious problem on a kiosk machine.
- **Post-GC recovery in Phase 3:** The key diagnostic. If heap returns to near-baseline after forced GC, Angular is just keeping objects in young generation longer than necessary (not a real leak). If it does not return to baseline, something is holding references that prevent collection — likely an Angular subscription not cleaned up in `ngOnDestroy`, or the SSE `EventSource` object not being closed when the component is destroyed (though in this case the page stays open, so `EventSource` staying alive is expected and correct).
- **CPU during Phase 2:** Use Playwright's `page.metrics()` to sample `TaskDuration` (total CPU time) every 30 seconds. Angular's change detection runs on every SSE event. If each leaderboard update triggers a full app-wide change detection sweep (not just the leaderboard component), CPU will gradually eat into the kiosk's performance over time.
- **DOM node count:** Check `document.querySelectorAll('*').length` before and after Phase 2. If the leaderboard table re-renders by appending new rows rather than replacing existing ones, the DOM grows unboundedly.

**Output format:**

In addition to the standard JSON report, this test produces a `t10_heap_timeseries.json` with a data point every 30 seconds:

```json
{
  "test_name": "T10_frontend_sse_memory_leak",
  "browser": "Chromium (Playwright)",
  "page_url": "http://localhost:8081/#/leaderboard",
  "phases": {
    "phase1_idle_duration_s": 300,
    "phase2_active_duration_s": 300,
    "phase3_recovery_duration_s": 120
  },
  "heap_samples": [
    { "elapsed_s": 0,   "phase": "idle",     "heap_used_mb": 12.4, "dom_nodes": 142 },
    { "elapsed_s": 30,  "phase": "idle",     "heap_used_mb": 12.6, "dom_nodes": 142 },
    { "elapsed_s": 300, "phase": "active",   "heap_used_mb": 14.1, "dom_nodes": 142 },
    { "elapsed_s": 330, "phase": "active",   "heap_used_mb": 14.3, "dom_nodes": 158 },
    { "elapsed_s": 600, "phase": "recovery", "heap_used_mb": 13.0, "dom_nodes": 142 }
  ],
  "summary": {
    "baseline_heap_mb": 12.4,
    "peak_heap_mb": 15.1,
    "post_gc_heap_mb": 13.0,
    "heap_growth_per_sse_event_kb": 56,
    "dom_node_leak": false,
    "cpu_task_duration_delta_ms": 220
  },
  "verdict": "PASS",
  "notes": "Heap returns to near-baseline after GC. DOM node count stable. No leak detected."
}
```

**Pass criteria:**
- Post-GC heap in Phase 3 within 20% of Phase 1 baseline (objects are released when GC runs)
- DOM node count after Phase 2 equals DOM node count before Phase 2 (no orphaned nodes)
- Heap growth per SSE event < 500 KB on average (after accounting for GC cycles)
- No continuous CPU growth trend over Phase 2 (change detection is not accumulating work)

---

## Implementation Notes

### Backend Tests T1–T9: k6

**Why k6:**
k6 runs virtual users as lightweight coroutines (not OS threads), so spinning up 100 concurrent users costs almost no memory on the test machine itself — the load generator does not become the bottleneck. It has built-in percentile tracking (p50, p95, p99), a `--out json` flag that writes every metric to a JSON file without extra tooling, and a `stages` API that makes ramp-up/step patterns clean to express. The test scripts are plain JavaScript with no framework overhead.

**k6 concepts used across T1–T9:**

- `options.vus` / `options.stages` — controls virtual user count and ramp shape. Load tests use `stages` (ramp up → hold → ramp down). Stress tests use a `stages` staircase (step up every 30 s). Spike tests use an instant jump.
- `http.get` / `http.post` — standard request functions. Headers (including `X-Client-Secret`) are passed as the options object on every call.
- `check()` — asserts status codes and response shape inline; failures count toward the error rate in the report.
- `sleep()` — adds think time between requests to model realistic user behaviour.
- `Trend`, `Counter`, `Rate` — custom k6 metrics for per-endpoint latency tracking when a single test hits multiple endpoints.
- `--out json=results/raw/t2_ttt_browse_load_<timestamp>.ndjson` — writes raw metric events to NDJSON; `summarise.py` then computes the 30-second-bucket timeseries, slope, and optionally CPU and graph outputs.

**Installation and usage:**
```bash
# Install k6 (macOS / Linux)
brew install k6          # macOS
sudo apt install k6      # Debian/Ubuntu

# Run a single test (from the performance-tests/ directory)
k6 run --env CLIENT_SECRET=demo-client-secret-2024 \
       --out json=results/raw/t1_health_baseline_<ts>.ndjson \
       k6/tests/load/t1_health_baseline.js

# Run all backend tests in sequence
bash scripts/run_backend_tests.sh   # handles CPU sampling, summarise.py, and graph generation
```

---

## Project File Directory Structure

This section explains the full directory layout, the role of each file, and why it is organised this way. The structure follows industry conventions for both k6 and Playwright projects while keeping the two toolchains cleanly separated under one `performance-tests/` root.

```
performance-tests/
│
│   README.md                  ← How to install tools and run all tests
│   .env                       ← Secret values (CLIENT_SECRET, ADMIN_SECRET).
│                                 Never commit this file to git.
│   .gitignore                 ← Ignores .env, results/, node_modules/,
│                                 __pycache__/, .playwright/
│
├── k6/                        ← All backend tests. k6 is the only tool here.
│   │
│   ├── config.js              ← Single source of truth for k6 tests:
│   │                             BASE_URL, auth headers, default thresholds.
│   │                             Every test imports from here — change the URL
│   │                             once and all tests pick it up.
│   │
│   ├── helpers/               ← Reusable k6 utility functions.
│   │   ├── auth.js            ← Returns the X-Client-Secret header object so
│   │   │                         tests don't repeat the header construction.
│   │   ├── gwr.js             ← createSession(), startSession(), submitAnswers()
│   │   │                         helper functions shared by T3, T4, T5, T9c, T9e.
│   │   └── ttt.js             ← getItemList(), getItemDetail() helpers
│   │                             shared by T2, T5, T9a, T9b.
│   │
│   ├── tests/
│   │   ├── load/              ← Tests that simulate expected normal usage.
│   │   │   ├── t1_health_baseline.js
│   │   │   ├── t2_ttt_browse_load.js
│   │   │   ├── t3_gwr_game_load.js
│   │   │   ├── t5_mixed_workload.js
│   │   │   └── t6_sse_connections.js
│   │   │
│   │   ├── stress/            ← Tests that push beyond the normal ceiling.
│   │   │   ├── t7_write_stress.js
│   │   │   ├── t9a_ttt_list_stress.js
│   │   │   ├── t9b_ttt_detail_stress.js
│   │   │   ├── t9c_gwr_session_stress.js
│   │   │   ├── t9d_leaderboard_stress.js
│   │   │   └── t9e_gwr_submit_stress.js
│   │   │
│   │   ├── spike/             ← Tests with instant load jumps.
│   │   │   └── t4_simultaneous_spike.js
│   │   │
│   │   └── soak/              ← Tests that run for an extended duration.
│   │       └── t8_soak.js
│   │
│
├── playwright/                ← All frontend browser tests. Python + Playwright.
│   │
│   ├── config.py              ← Single source of truth for Playwright tests:
│   │                             FRONTEND_URL, API_BASE_URL, CLIENT_SECRET,
│   │                             Chromium launch args (--enable-precise-memory-info).
│   │
│   ├── helpers/               ← Reusable Playwright utility functions.
│   │   ├── metrics.py         ← sample_heap(), sample_dom_nodes(),
│   │   │                         sample_lcp() — called from every test.
│   │   ├── game_api.py        ← Python requests-based helpers to create/start/
│   │   │                         submit GWR sessions from a background thread.
│   │   │                         Used in T10 and T13b to trigger SSE events
│   │   │                         while the browser is being observed.
│   │   └── browser.py         ← launch_browser() — centralises Chromium launch
│   │                             options so all tests use the same flags.
│   │
│   ├── tests/
│   │   ├── load/
│   │   │   └── t11_page_load_baseline.py
│   │   │
│   │   ├── stress/
│   │   │   └── t12_rapid_navigation_stress.py
│   │   │
│   │   ├── spike/
│   │   │   └── t13_spike.py   ← Contains both Scenario A (cold-start 5 tabs)
│   │   │                         and Scenario B (leaderboard 30-event burst).
│   │   │                         They share setup code so one file makes sense.
│   │   │
│   │   └── soak/
│   │       └── t10_sse_memory_leak.py
│   │
│   └── requirements.txt       ← playwright, requests
│                                 Pin versions here for reproducibility.
│
├── scripts/
│   ├── summarise.py           ← Post-processes k6's raw NDJSON output.
│   │                             Groups http_req_duration records into 30-second
│   │                             buckets per endpoint, computes p50/p75/p95/p99/
│   │                             min/max/mean per bucket, detects soak-test drift
│   │                             via linear regression slope, merges docker CPU
│   │                             samples (from --cpu-file CSV), and generates
│   │                             matplotlib plots (latency-over-time,
│   │                             latency-vs-concurrency, cpu-over-time,
│   │                             cpu-vs-concurrency) into results/plots/.
│   │                             Called automatically by run_backend_tests.sh
│   │                             after each k6 test completes.
│   ├── generate_graphs.py     ← Generates additional charts for all summary JSON
│   │                             files (including frontend summaries) into
│   │                             results/charts/. Called by run_backend_tests.sh
│   │                             after all backend tests complete.
│   ├── plot_templates.py      ← Reusable matplotlib chart helper functions
│   │                             (seq_dot_plot, dual_axis_latency_vu,
│   │                             horizontal_box_plot, grouped_bar_p95,
│   │                             waterfall_gantt, sse_timeline, throughput_curve,
│   │                             etc.) shared by summarise.py and
│   │                             generate_graphs.py.
│   ├── run_backend_tests.sh   ← Loops through all k6 test files in order,
│   │                             calls k6 run --out json for each, runs a
│   │                             docker-stats CPU sampler in the background for
│   │                             stress/soak tests, calls summarise.py on each
│   │                             raw NDJSON, then calls generate_graphs.py once
│   │                             all tests finish.
│   ├── run_frontend_tests.sh  ← Loops through all Playwright test files in order,
│   │                             calls python for each.
│   └── run_all.sh             ← Calls run_backend_tests.sh then
│                                 run_frontend_tests.sh, then writes a single
│                                 combined_report.json aggregating all results.
│
└── results/                   ← All test output lands here. Never committed to git.
    │                             Created automatically on first run.
    │
    ├── raw/                   ← Raw k6 NDJSON output (one file per k6 test run).
    │   ├── t1_health_baseline_20260421_103000.ndjson
    │   ├── t2_ttt_browse_load_20260421_103015.ndjson
    │   └── ...
    │
    ├── summaries/             ← JSON summaries from k6 handleSummary() callbacks
    │   │                         and from summarise.py timeseries post-processing.
    │   │                         Playwright test JSON reports also land here.
    │   ├── t1_health_baseline_20260421_103000.json
    │   ├── t1_health_baseline_20260421_103000_timeseries.json
    │   ├── t2_ttt_browse_load_20260421_103015.json
    │   └── ...
    │
    ├── plots/                 ← Matplotlib PNG plots produced by summarise.py
    │   │                         for each k6 test (latency over time, latency vs
    │   │                         concurrency staircase, CPU over time, CPU vs
    │   │                         concurrency). One set of charts per test run.
    │   └── ...
    │
    ├── charts/                ← Additional charts produced by generate_graphs.py,
    │   │                         including frontend test charts (heap over time,
    │   │                         DOM over time, etc.).
    │   └── ...
    │
    ├── cpu/                   ← Docker CPU sampling CSV files (one per stress/
    │   │                         soak test run) collected by run_backend_tests.sh.
    │   │                         Columns: epoch_s, container, cpu_pct_raw,
    │   │                         cpu_pct_all_threads, host_cpu_threads.
    │   └── ...
    │
    ├── logs/                  ← Full console output from each test run session,
    │   │                         captured by tee in the run scripts.
    │   └── ...
    │
    └── combined_report.json   ← Single file aggregating all test summaries
                                  and overall pass/fail verdict. This is what
                                  you submit as evidence.
```

### Why this structure?

**Separating `k6/` and `playwright/`** keeps the two toolchains completely independent. k6 is a Go binary that runs JavaScript; Playwright is a Python package that drives Chromium. They have different install steps, different config files, and different output formats. Mixing them in a flat directory causes confusion about which files belong to which tool.

**Separating tests by type (`load/`, `stress/`, `spike/`, `soak/`)** inside each tool's directory mirrors how k6's own documentation organises example tests and makes it immediately clear what each test is doing when you open the folder. It also means you can run all stress tests alone with `./run_backend_tests.sh stress` without touching load or soak tests.

**The `helpers/` folders** follow k6's module system convention. k6 supports ES module imports (`import { createSession } from '../helpers/gwr.js'`), so shared logic belongs in helpers rather than being copy-pasted into every test file. For Playwright, Python modules in `helpers/` work the same way (`from helpers.metrics import sample_heap`). The key helpers to understand:
- `k6/helpers/gwr.js` is the most important — the GWR game flow (create → start → submit) is used in five different tests. Any change to the API shape only needs to be fixed in one place.
- `playwright/helpers/metrics.py` centralises all the `page.evaluate()` calls that read heap size, DOM count, and LCP so the test files themselves stay readable.
- `playwright/helpers/game_api.py` is needed because Playwright tests often need to trigger backend events (like a game submit) while watching the browser. Keeping the API call logic here means test files don't mix `requests` HTTP code with Playwright browser code inline.

**The `scripts/` folder** holds orchestration and post-processing, not tests. `summarise.py` is particularly important — k6's `--out json` produces raw NDJSON (one metric event per line, thousands of lines per test run) which is not readable directly. `summarise.py` distils it into 30-second-bucket timeseries JSON files, computes slope (for soak drift detection), and optionally plots graphs using matplotlib. `generate_graphs.py` runs after all backend tests finish and produces additional charts (including frontend test charts from Playwright summaries) in `results/charts/`. `plot_templates.py` provides shared chart helper functions used by both scripts.

**`results/raw/` vs `results/summaries/` vs `results/plots/` vs `results/charts/`** keeps different output artefacts separate. Raw NDJSON files are large and not human-readable (re-run `summarise.py` on them with different parameters if needed). Summaries are the processed JSON reports you read and submit. Plots are the per-test-run matplotlib PNGs from `summarise.py` (latency/CPU time series and staircase charts). Charts are additional views produced by `generate_graphs.py` after all tests finish.

**`results/cpu/`** holds per-second docker CPU samples collected while stress and soak tests run. `run_backend_tests.sh` starts a background `docker stats` loop for T7 and T9a–T9e, writes it to CSV, then passes `--cpu-file` to `summarise.py` so CPU usage is correlated with latency per concurrency step.

**`results/logs/`** holds the full console output from each test run session, captured by `tee` inside the run scripts, so you can review the exact k6 output and any error messages after the fact.

**k6 output and summarisation:**
k6's `--out json` produces one JSON object per line (NDJSON) — one line per metric sample. `summarise.py` reads this, filters for `http_req_duration` Point records, groups by URL tag and 30-second time bucket, computes p50/p75/p95/p99/min/max/mean per bucket using linear-interpolation percentiles, and writes `<testname>_timeseries.json` to `results/summaries/`. For stress tests it infers the staircase step targets from the test name and produces per-step latency and CPU tables. For soak tests it computes a linear regression slope of p95 over time to quantify drift.

**SSE in k6 (T6):**
k6 has a built-in WebSocket API but no native SSE client. For T6 (holding 30 SSE connections open), the SSE holder scenario uses `http.get()` with `responseType: 'none'` and a long timeout, which keeps the TCP connection open without buffering the full body. A separate `constant-arrival-rate` scenario fires complete GWR game cycles (create → start → submit) at 1 RPS to trigger leaderboard broadcasts while the 30 SSE connections are held open. A request timeout at the end of the hold window is expected (k6 error code 1050) and excluded from the `t6_sse_unexpected_close` counter. This approach measures whether open SSE connections affect API latency — SSE event parsing is a browser concern tested in T10.

---

### Frontend Test T10: Playwright (Python)

**Why Playwright:**
Playwright is the only tool in this suite that runs a real Chromium browser. This is essential for T10 because we need access to the actual JavaScript heap — `window.performance.memory.usedJSHeapSize` — which only exists inside a real browser runtime. k6 has no browser heap access. Playwright's Python API also makes it straightforward to interleave heap sampling with a background thread firing game submits via `requests`.

**Installation and usage:**
```bash
pip install playwright requests
playwright install chromium

# Run via the orchestration script (recommended)
bash scripts/run_frontend_tests.sh

# Or run a single test directly from the performance-tests/ root
python playwright/tests/soak/t10_sse_memory_leak.py
```

**Key Playwright APIs used in T10:**
- `playwright.chromium.launch()` — launches a headless Chromium instance
- `browser.new_page()` — opens the leaderboard page
- `page.evaluate("window.performance.memory.usedJSHeapSize")` — reads JS heap from inside the browser; requires launching Chrome with `--enable-precise-memory-info` flag passed via `args` in `launch()`
- `page.evaluate("document.querySelectorAll('*').length")` — DOM node count
- `page.metrics()` — returns `TaskDuration` and `JSHeapUsedSize` from the Chrome DevTools Protocol
- A Python `threading.Thread` runs the game submit loop (via `requests`) concurrently with the heap sampling loop in the main thread

**Note on `window.performance.memory`:**
This API is non-standard and Chromium-only, but since the kiosk runs in a Chromium-based browser, it is exactly the right measurement. The `--enable-precise-memory-info` launch flag makes the values accurate rather than rounded to the nearest 100 KB bucket.

---

---

## Frontend Tests Overview

All frontend tests use **Playwright (Python)** running headless Chromium. They measure browser-side performance — page load time, Angular render time, navigation responsiveness, and memory/CPU — not just API response time. These are distinct from the backend tests: the same API call might complete in 50 ms on the server while the browser takes 800 ms to render the result into a visible component.

Each frontend test opens one or more real browser tabs, navigates through the Angular SPA, and measures timing using the **Web Performance API** (`window.performance.timing`, `PerformanceObserver`, `performance.getEntriesByType`) sampled via `page.evaluate()`. All tests also sample heap memory and DOM node count at regular intervals.

**Pages under test:**

> Angular uses `HashLocationStrategy`, so all routes are served under `http://localhost:8081/#/<path>`.

| Page | Hash Route | What Angular does on load |
|---|---|---|
| GWR Landing | `/#/landing` | Minimal — static layout |
| TTT Browse | `/#/directory` | Fetches item list, renders image grid |
| TTT Detail | `/#/info/:id` | Fetches single item, renders description + QR |
| GWR Game | `/#/game` | Fetches session, loads audio via AudioCacheService |
| Leaderboard | `/#/leaderboard` | Fetches initial data, opens SSE stream |

---

## T11 — Frontend Page Load Test (Normal Conditions)

**Tool:** Playwright (Python)  
**Pages:** All five routes above  
**Type:** Load  

**Purpose:** Measure how long each Angular page takes to become visible and interactive under normal conditions — one user, sequential navigation. This establishes the frontend baseline and catches pages that are slow to render even before any load is applied. On a kiosk touchscreen, a visitor expects a tap to respond within 300 ms; a page navigation that takes 3 seconds to render will feel broken.

**Logic:**

- Open one Chromium browser (no concurrency — this is a baseline measurement)
- Navigate to each page in sequence: `/#/landing` → `/#/directory` → `/#/info/1` → `/#/game` → `/#/leaderboard`
- For each navigation, record:
  - **Navigation start to first paint** (`performance.getEntriesByType('paint')[0].startTime`) — when the browser first draws anything
  - **Navigation start to largest contentful paint (LCP)** via `PerformanceObserver` — when the main visible content is rendered
  - **Navigation start to network idle** (`page.wait_for_load_state('networkidle')`) — when all API calls triggered by the route have completed
  - **DOM node count** after network idle
  - **Heap size** after network idle
- Repeat each navigation 10 times and compute p50, p95 across the 10 runs (removes cold-start outliers)
- Use `page.reload()` between runs to simulate a visitor returning to the same page, not just `page.goto()` every time

**What to observe:**
- TTT browse (`/#/directory`) will be the heaviest initial render — it fetches the full item list and renders image thumbnails via `ImageCacheService`. LCP depends on how quickly images load from `/static/`
- GWR game (`/#/game`) involves audio preloading via `AudioCacheService` — network idle time may be long if audio files are large (up to 30 MB each per config)
- Leaderboard page opens an SSE connection immediately on load; network idle will not be reached naturally (SSE never closes), so use a fixed 3-second wait instead
- Any page with LCP > 1500 ms at zero load is a candidate for optimisation before stress testing
- DOM node count gives a sense of Angular component complexity per page

**Pass criteria:** LCP < 1500 ms for all pages at zero load, network idle < 3000 ms for non-leaderboard pages, 0 navigation errors

---

## T12 — Frontend Stress Test (Rapid Navigation and Re-renders)

**Tool:** Playwright (Python)  
**Pages:** TTT browse, TTT detail, GWR game flow  
**Type:** Stress  

**Purpose:** Push Angular's rendering engine and the browser's memory management by navigating rapidly between pages and triggering repeated re-renders without any think time. In practice this simulates an impatient visitor tapping rapidly, or a kiosk being used by many visitors back-to-back without a page reload between sessions. The stress is on Angular's component lifecycle — components must mount, render, and destroy cleanly on each navigation. If `ngOnDestroy` is missing a cleanup step (unsubscribed Observable, cached image Blob URL not revoked), repeated navigation will leak memory.

**Logic:**

- Open one browser tab
- Run a rapid navigation loop for 5 minutes with no sleep between navigations:
  1. Navigate to `/#/directory` → wait for network idle → record LCP and heap
  2. Navigate to `/#/info/1` → wait for network idle → record LCP and heap
  3. Navigate to `/#/info/2` → wait for network idle → record LCP and heap
  4. Navigate to `/#/game` → wait for network idle → record LCP and heap
  5. Navigate back to `/#/landing` → record heap
  6. Repeat from step 1
- Record LCP and heap at each step; also record DOM node count every full cycle
- At the end, force GC and take a final heap snapshot

**What to observe:**
- **Heap trend across cycles:** each full cycle should return heap close to the previous cycle's baseline if Angular's cleanup is correct. A steadily rising heap across 50+ cycles is a strong signal of a lifecycle leak — most likely `ImageCacheService` or `AudioCacheService` Blob URLs not being revoked on component destroy
- **LCP degradation:** if the 50th navigation to `/#/directory` is significantly slower than the 1st, the browser's rendering pipeline is accumulating work — possibly from detached DOM subtrees or retained Angular component instances
- **DOM node count per cycle:** should return to the same count after each full cycle. Growth here means Angular is not properly destroying components on route change
- **Image and audio Blob URLs:** each TTT item detail and GWR page fetches and caches media as Blob URLs. If `URL.revokeObjectURL()` is not called on destroy, these accumulate in browser memory. This is the most likely stress failure mode for this application.

**Pass criteria:** Heap after forced GC at the end within 30% of heap after first cycle, DOM node count stable across cycles, LCP for TTT browse at cycle 50 within 50% of cycle 1

---

## T13 — Frontend Spike Test (Sudden Heavy Page Load)

**Tool:** Playwright (Python)  
**Pages:** TTT browse, Leaderboard  
**Type:** Spike  

**Purpose:** Simulate two spike scenarios specific to a kiosk at a book fair:

**Scenario A — Cold start spike:** The kiosk has been idle (screen off or on the landing page). A large group of visitors arrives and multiple people start navigating simultaneously. In practice on a single kiosk this means the Angular app is navigating under load from multiple background API calls triggered at once. We simulate this by opening 5 browser tabs simultaneously and navigating all of them to the TTT browse page at the same instant, then recording how long the slowest tab takes to reach LCP.

**Scenario B — Leaderboard update spike:** The leaderboard page is open and 30 players submit their scores simultaneously (the same scenario as backend T4, but now observed from the browser side). The Angular leaderboard component receives 30 SSE events in rapid succession and must re-render 30 times (or batch them). We measure whether the browser UI freezes, how long each re-render takes, and whether the tab becomes unresponsive.

**Logic — Scenario A:**
- Open 5 browser tabs simultaneously using `browser.new_page()` in parallel (Python threads)
- Navigate all 5 to `/#/directory` at the same time (within 200 ms of each other)
- Record LCP for each tab; record time-to-network-idle for each tab
- The 5 tabs compete for the same backend API and static file server
- Compare slowest tab's LCP vs T11 single-tab baseline

**Logic — Scenario B:**
- Open one browser tab on `/leaderboard`; wait for SSE connection to establish
- Use a Python `requests` thread to fire 30 GWR submits simultaneously (same spike as backend T4)
- On the browser side, use `PerformanceObserver` to record `longtask` entries — tasks taking more than 50 ms on the main thread, which indicate UI jank
- Record: how many longtasks occur during the 30-submit spike, duration of the longest task, time from first SSE event to final stable render, whether the page becomes unresponsive (Playwright `page.evaluate` timeout would indicate this)
- Also record DOM node count before and after the spike to confirm all 30 leaderboard rows are rendered correctly

**What to observe — Scenario A:**
- Single kiosk with 5 concurrent tab navigations is an extreme scenario, but it bounds the worst-case render time
- If the slowest tab takes more than 3× the T11 baseline, the backend is queuing requests and the browser is waiting on network, not just rendering
- This also tests Angular's startup behaviour under resource contention (multiple tabs competing for the same JS bundle and `/#/directory` API calls simultaneously)

**What to observe — Scenario B:**
- The key question is whether Angular processes the 30 SSE events as 30 separate re-renders (janky) or batches them (smooth)
- A `longtask` entry longer than 200 ms during the spike means the UI froze visibly — a visitor tapping the screen at that moment would get no response
- If `longtask` entries are absent or all under 50 ms, Angular's change detection is handling the burst cleanly

**Pass criteria:**
- Scenario A: slowest tab LCP < 3× T11 baseline, 0 tab crashes
- Scenario B: no longtask > 200 ms, page remains responsive throughout spike, all 30 leaderboard entries visible after spike completes

---

## T10 (updated context) — Frontend Soak Test

*T10 as defined above covers the soak / memory leak scenario for the leaderboard page. It is the frontend equivalent of backend T8.*

---

## Pass/Fail Summary Table

### Backend Tests (k6)

| Test | Type | Key Metric | Pass Threshold |
|---|---|---|---|
| T1 Health Baseline | Sanity | p99 latency | < 20 ms, 0 errors |
| T2 TTT Browse (30 users) | Load | p95 latency | < 200 ms, 0 errors |
| T3 GWR Full Game (20 users) | Load | submit p95 | < 1000 ms, 0 HTTP 500s, transport error rate < 5% |
| T4 Simultaneous Submit (30 users) | Spike | all succeed, last < 5 s | 100% success rate |
| T5 Mixed Workload (30 users) | Load | degradation vs baseline | < 50% increase, 0 backend 5xx errors |
| T6 SSE Connections (30 open) | Load | memory + delivery | < 20 MB growth, all clients receive events |
| T7 Write Stress (5→50 concurrent) | Stress | saturation point | Errors first appear above 30; 0 errors at 30 |
| T8 Soak (15 minutes) | Soak | latency trend + memory | < 30% drift, < 50 MB growth |
| T9a TTT List Stress | Stress | breaking point | 0 errors at 30, breaking point documented |
| T9b TTT Detail Stress | Stress | breaking point | 0 errors at 30, breaking point documented |
| T9c GWR Session Creation Stress | Stress | breaking point + ID uniqueness | 0 errors at 30, all IDs unique |
| T9d Leaderboard REST Stress | Stress | breaking point | 0 errors at 30, p95 < 300 ms at 30 |
| T9e GWR Submit Stress (deep) | Stress | queue depth + breaking point | 0 errors at 30, queue < 5 s at 30 |

### Frontend Tests (Playwright)

| Test | Type | Key Metric | Pass Threshold |
|---|---|---|---|
| T10 Frontend SSE Memory Leak | Soak | heap growth + DOM nodes | Post-GC heap within 20% baseline, no DOM leak |
| T11 Page Load Baseline | Load | LCP per page | LCP < 1500 ms all pages, 0 navigation errors |
| T12 Rapid Navigation Stress | Stress | heap trend + DOM stability | Heap within 30% after GC, DOM node count stable |
| T13a Cold Start Spike (5 tabs) | Spike | slowest tab LCP | < 3× T11 baseline, 0 tab crashes |
| T13b Leaderboard Update Spike (30 events) | Spike | longtask duration | No longtask > 200 ms, all 30 rows rendered |

### Coverage Matrix

| Test Type | Backend | Frontend |
|---|---|---|
| Load | T2, T3, T5, T6 | T11 |
| Stress | T7, T9a–T9e | T12 |
| Spike | T4 | T13a, T13b |
| Soak | T8 | T10 |