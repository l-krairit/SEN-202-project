# View 'til Touch — Performance Report Graph Guide

> **How to use this document:** Each section below specifies the exact graph(s) to include in your report for that test. For each graph you will find: chart type, axes, data series, annotations, and the key insight the graph must communicate. All graphs assume data from the standard JSON output format.

---

## T1 — Health Baseline

### Graph: Sequential Latency Dot Plot

| Property | Detail |
|---|---|
| **Chart type** | Scatter plot (dot plot) |
| **X-axis** | Request number (1 → 50) |
| **Y-axis** | Response time (ms), 0–50 ms range |
| **Series** | Single series: raw latency per request |
| **Reference lines** | Horizontal dashed line at **20 ms** (pass threshold for p99) |
| **Annotations** | Label the dot at the highest value with its exact ms value; shade the region above 20 ms in light red |

**Why this chart:** Sequential requests eliminate concurrency noise. The dot plot reveals outliers (e.g., request #3 spiked to 18 ms due to TCP setup) that a summary stat would hide. A clean cluster below 20 ms confirms the server is ready; any visible upward drift across 50 requests hints at a slow warm-up issue.

**Companion stat box** (place beside graph):

```
p50:  X ms
p95:  X ms
p99:  X ms
min:  X ms
max:  X ms
Verdict: PASS / FAIL
```

---

## T2 — TTT Browse Load Test

### Graph A: Latency Over Time — Ramp-Up + Steady State

| Property | Detail |
|---|---|
| **Chart type** | Line chart |
| **X-axis** | Elapsed time (seconds), 0 → 150 s |
| **Y-axis (left)** | p95 latency (ms) |
| **Y-axis (right)** | Active virtual users (VU count) |
| **Series** | `p95 — List endpoint`, `p95 — Detail endpoint`, `VU count` (right axis, filled area in light grey) |
| **Reference lines** | Horizontal dashed at **200 ms** (list threshold) and **150 ms** (detail threshold) |
| **Annotations** | Vertical dashed line at t=30 s labelled "Steady state begins (30 VUs)" |
| **X-axis regions** | Shade 0–30 s as "Ramp-up" and 30–150 s as "Steady state" in distinct background tints |

**Why this chart:** The dual-axis layout shows exactly how latency responds to the arrival of new users. If both lines stay flat after the ramp ends, SQLite WAL concurrent reads are working correctly. A sudden step-up in list-endpoint p95 at the moment steady state is reached flags a bottleneck.

---

### Graph B: Latency Distribution — Box Plot at Steady State

| Property | Detail |
|---|---|
| **Chart type** | Horizontal box plot (two boxes side by side) |
| **Y-axis** | Endpoint name (`List /items`, `Detail /items/:id`) |
| **X-axis** | Latency (ms), 0–300 ms |
| **Box boundaries** | p25–p75 (IQR), whiskers to p5–p95, dot for median, diamond for mean |
| **Reference lines** | Vertical dashed lines at 200 ms and 150 ms pass thresholds |

**Why this chart:** Complements Graph A by showing the full distribution shape at steady state. A tight box with no outliers past the threshold line = clean pass. A wide box or outliers crossing the threshold = tail latency issue.

---

## T3 — GWR Full Game Flow Load Test

### Graph A: Per-Step p95 Latency vs Concurrent Players

| Property | Detail |
|---|---|
| **Chart type** | Grouped bar chart |
| **X-axis** | Phase of game flow: `POST /session`, `POST /start`, `POST /submit` |
| **Y-axis** | p95 latency (ms), 0–1200 ms |
| **Bar groups** | One group of 3 bars per phase; group labels at x-axis |
| **Series** | `p50`, `p95`, `p99` (three bars per phase, different shades) |
| **Reference lines** | Horizontal dashed at 300 ms (session/start threshold) and 1000 ms (submit threshold) |
| **Annotations** | Label each p95 bar with its exact value |

**Why this chart:** Immediately shows which step in the game flow is the bottleneck. Submit should be the tallest bar by design (it does the most DB work). If /session or /start bars approach 300 ms, the simpler writes are unexpectedly slow.

---

### Graph B: Submit Latency Over Time (Ramp + Hold)

| Property | Detail |
|---|---|
| **Chart type** | Line chart |
| **X-axis** | Elapsed time (s), 0 → 210 s |
| **Y-axis (left)** | Submit p95 latency (ms) |
| **Y-axis (right)** | Active VUs (0 → 20) |
| **Series** | `Submit p95`, `VU count` (right axis, grey area) |
| **Reference lines** | Horizontal at 1000 ms and 2000 ms ("warning zone") |
| **X-axis regions** | Shade 0–30 s "Ramp-up", 30–210 s "Steady state" |
| **Annotations** | If p95 exceeds 1000 ms at any point, mark that timestamp with a red dot and label "Threshold breach" |

**Why this chart:** Shows whether write-queue pressure accumulates during the steady state window or stabilises quickly. A flat line after 30 s = queue drains as fast as it fills. A slow upward slope = writes are accumulating, system is not in equilibrium.

---

## T4 — Simultaneous Submit Spike Test

### Graph A: Submit Completion Waterfall (30 Requests)

| Property | Detail |
|---|---|
| **Chart type** | Horizontal bar chart (Gantt/waterfall style) |
| **Y-axis** | Request ID (1–30), sorted by start time (staggered ≤100 ms apart) |
| **X-axis** | Wall-clock time from spike start (ms) |
| **Bars** | Each bar spans from request start to request complete (duration = latency) |
| **Bar colour** | Green = completed successfully; red = error or timeout |
| **Reference lines** | Vertical dashed at **5000 ms** (pass threshold for last submit) |
| **Annotations** | Label the last bar with "Last complete: X ms"; label the first bar with "First complete: X ms"; annotate the gap as "Queue depth ≈ X ms" with a double-headed arrow |

**Why this chart:** The single most diagnostic chart in the spike test. You can literally see the write queue: early requests complete quickly (short bar), later ones wait for earlier ones to finish (longer bars). The gap between first and last bar is the serialisation tax. If all bars end before 5 s, the system passes.

---

### Graph B: SSE Event Arrival Timeline

| Property | Detail |
|---|---|
| **Chart type** | Timeline / event strip chart |
| **X-axis** | Wall-clock time from spike start (ms) |
| **Y-axis** | Event label: `Submit #1`, `Submit #2`, … `Submit #30` |
| **Markers** | Two markers per row: filled circle = "submit completed (API returned 200)", open square = "SSE leaderboard event received by client" |
| **Lines** | Thin horizontal line connecting the two markers = SSE delivery delay per submit |
| **Reference lines** | Vertical dashed at 2000 ms from last submit = "SSE delivery window" |

**Why this chart:** Shows whether SSE broadcasts keep up with the spike or fall behind. If open squares lag far behind filled circles during the burst, the broadcast mechanism queues; if they track closely, real-time updates are reliable.

---

## T5 — Mixed Realistic Workload

### Graph: Baseline Comparison — Isolated vs Mixed

| Property | Detail |
|---|---|
| **Chart type** | Grouped horizontal bar chart |
| **Y-axis** | Endpoint group: `TTT List`, `TTT Detail`, `GWR Submit` |
| **X-axis** | p95 latency (ms) |
| **Bar groups** | Two bars per endpoint: `Isolated (T2/T3 baseline)` in blue, `Mixed workload (T5)` in orange |
| **Reference lines** | Vertical dashed at +50% of each baseline value (the pass threshold for degradation) |
| **Annotations** | Label each T5 bar with the % increase vs baseline (e.g., "+18%"). Bars exceeding the 50% line should be red |

**Why this chart:** This is the central question of T5 — does mixing workloads hurt any group? Side-by-side bars make the comparison instantaneous. A bar barely taller than its baseline pair = no interference. A bar significantly taller = SSE or write contention is starving that endpoint.

---

### Companion: SSE Event Delivery Heatmap (optional detail)

| Property | Detail |
|---|---|
| **Chart type** | Heatmap / matrix |
| **X-axis** | Time buckets (30 s intervals over 5 min) |
| **Y-axis** | SSE client ID (1–6) |
| **Cell colour** | Green = received expected events in that window; yellow = delayed; red = missed |

**Why this chart:** Shows whether all 6 persistent SSE clients stay healthy throughout the mixed workload, or whether some drop events during write-heavy periods.

---

## T6 — SSE Connection Stress

### Graph A: API Memory Over Time (30 SSE Connections Open)

| Property | Detail |
|---|---|
| **Chart type** | Line chart |
| **X-axis** | Elapsed time (s), 0 → 180 s, sampled every 30 s |
| **Y-axis** | API process memory (MB) |
| **Series** | Single line: `Heap used (MB)` |
| **Reference lines** | Horizontal dashed at `baseline + 20 MB` (pass threshold); dashed trend line extrapolated to 600 s (10 min) |
| **Annotations** | Shade between the baseline and +20 MB band in light green ("acceptable zone"); label the trend line's projected value at 10 min |

**Why this chart:** Memory stability is the core concern for persistent SSE connections. A flat line = no listener leak. An upward-sloping line, even gentle, should trigger investigation before the 8-hour fair day.

---

### Graph B: Submit Latency vs SSE Connection Count

| Property | Detail |
|---|---|
| **Chart type** | Scatter plot with reference band |
| **X-axis** | Submit request number (1–180, at ~1 RPS over 3 min) |
| **Y-axis** | Submit latency (ms) |
| **Series** | Single scatter series: each submit's latency |
| **Reference band** | Horizontal shaded band = T3 baseline p95 ± 20% (the pass band) |
| **Annotations** | If any point exits the pass band, circle it and note "Latency spike at t=Xs" |

**Why this chart:** Proves that 30 open SSE connections are not adding overhead to the synchronous broadcast step inside each submit handler. Points should stay within the T3 baseline band. Any points outside suggest the O(n) broadcast loop is taking measurable time.

---

## T7 — SQLite Write Stress (Breaking Point)

### Graph A: Throughput Curve — RPS vs Concurrency

| Property | Detail |
|---|---|
| **Chart type** | Line chart |
| **X-axis** | Concurrency step (5, 10, 20, 30, 40, 50, 60, 75, 100) |
| **Y-axis** | Achieved RPS |
| **Series** | Single line: `Actual RPS` |
| **Annotations** | Mark the peak RPS point with a star and label "Saturation point: X VUs". After the peak, shade the region red and label "Overloaded". Mark the 30 VU point with a vertical dashed line labelled "Kiosk max load". |

**Why this chart:** This is the classic "throughput cliff" chart. RPS rises with concurrency until the SQLite serialisation bottleneck saturates it, then flattens and declines. The kiosk is safe if the 30 VU mark sits on the ascending slope, well before saturation.

---

### Graph B: Latency Staircase — p50/p95/p99 vs Concurrency

| Property | Detail |
|---|---|
| **Chart type** | Multi-line chart |
| **X-axis** | Concurrency step (5, 10, 20, 30, 40, 50, 60, 75, 100) |
| **Y-axis** | Latency (ms), log scale recommended if p99 diverges widely |
| **Series** | Three lines: `p50`, `p95`, `p99` |
| **Reference lines** | Horizontal dashed at 1000 ms and 3000 ms; vertical dashed at 30 VUs |
| **Annotations** | Mark the first step where any error appeared with a red triangle on the x-axis and label "First error at X VUs (error type: SQLITE_BUSY / timeout)" |

**Why this chart:** Linear latency growth with concurrency is expected (writes queue). The key question is whether p99 shoots up dramatically ("long tail") before the 30 VU mark, or whether the system degrades gracefully. A steep p99 curve diverging from p50 at low concurrency = individual requests are getting starved, not just slowed.

---

### Graph C: Error Rate vs Concurrency (companion)

| Property | Detail |
|---|---|
| **Chart type** | Bar chart |
| **X-axis** | Concurrency step |
| **Y-axis** | Error rate (%) |
| **Reference lines** | Horizontal dashed at 5% (stop threshold) |
| **Bar colour** | Green = 0%, yellow = >0%, red = ≥5% |

---

## T8 — Soak / Stability Test (15 Minutes)

### Graph A: Latency Trend Over Time — All Endpoint Groups

| Property | Detail |
|---|---|
| **Chart type** | Line chart with trend overlay |
| **X-axis** | Elapsed time (minutes), 0 → 15 |
| **Y-axis** | p95 latency (ms) |
| **Series** | Three lines: `TTT p95`, `GWR Submit p95`, `Leaderboard p95` |
| **Trend lines** | Linear regression trend line for each series (dashed, same colour, lighter shade) |
| **Annotations** | At x=15, extend each trend line to x=480 (8 hours) with a faint dotted line. Label the projected 8-hour value. If the projection exceeds 2× the minute-1 value, label it in red: "Projected degradation at 8 h: +X%" |
| **X-axis regions** | Shade 0–2 min "Warm-up window"; 13–15 min "End-of-soak comparison window" |

**Why this chart:** The trend line + 8-hour extrapolation is the core output of a soak test. It converts a 15-minute observation into an actionable prediction without running overnight. A flat trend line = stable for all-day operation. An upward slope, even shallow, will compound to a visible problem by hour 6–8.

---

### Graph B: Memory Over Time with Trend Extrapolation

| Property | Detail |
|---|---|
| **Chart type** | Area chart |
| **X-axis** | Elapsed time (minutes), 0 → 15, sampled every 30 s |
| **Y-axis** | API process memory (MB) |
| **Series** | Filled area: `Heap used (MB)`; dashed line: `Linear trend` |
| **Annotations** | Extend trend to 8 hours. Label: "Projected heap at 8 h: X MB". Mark the pass threshold (`baseline + 50 MB`) with a horizontal dashed line. If the 8-hour projection exceeds baseline + 500 MB, shade the extrapolated region red. |
| **Reference lines** | Horizontal dashed at `baseline + 50 MB` (pass threshold for 15 min); `baseline + 500 MB` (estimated daily concern) |

---

### Graph C: SSE Connection Health Strip

| Property | Detail |
|---|---|
| **Chart type** | Heatmap strip |
| **X-axis** | Time (30 s buckets, 0 → 15 min) |
| **Y-axis** | SSE watcher ID (1–6) |
| **Cell colour** | Green = event received in window; grey = heartbeat only; red = no signal received |

**Why this chart:** Confirms that persistent SSE connections opened at minute 0 are still alive and receiving events at minute 15. A single red cell that never recovers signals a silent disconnect bug.

---

## T9 Sub-Tests — Per-Endpoint Stress (T9a–T9e)

Each T9 sub-test gets **one standardised two-panel graph** following the same template. This creates a visual language across all five sub-tests so comparisons between endpoints are immediate.

### Standard Template: Breaking Point Panel (apply to T9a, T9b, T9c, T9d, T9e)

**Panel 1 — Throughput & Latency Dual Axis**

| Property | Detail |
|---|---|
| **Chart type** | Combo chart: line + bar |
| **X-axis** | Concurrency step (varies per test — see individual notes below) |
| **Y-axis (left)** | p95 latency (ms) — line |
| **Y-axis (right)** | RPS achieved — bars |
| **Series** | `p95 latency` (line, left axis), `RPS` (bars, right axis) |
| **Reference lines** | Vertical dashed at 30 VUs "Kiosk ceiling"; horizontal dashed at each test's specific pass threshold |
| **Annotations** | Star at peak RPS bar = saturation point. Red triangle on x-axis at first error step. |

**Panel 2 — Error Rate Indicator**

| Property | Detail |
|---|---|
| **Chart type** | Small bar chart, stacked |
| **X-axis** | Concurrency step |
| **Y-axis** | Requests per step split as: `Success` (green) vs `Error` (red) |
| **Annotations** | First red segment appears = breaking point. Label it. |

---

### T9a — TTT Item List Stress: Steps 10 → 20 → 30 → 50 → 75 → 100

**Additional graph:** Compare throughput curve shape to T9b (Detail) on the same axes — overlaid lines — to show whether list vs detail queries have different saturation points.

---

### T9b — TTT Item Detail Stress: Steps 10 → 20 → 30 → 50 → 75 → 100

Use standard template. Note in annotation: "Primary key lookup — expect higher RPS ceiling than T9a list scan."

---

### T9c — GWR Session Creation Stress: Steps 10 → 20 → 30 → 40 → 50 → 75 → 100

**Additional graph: Session ID Uniqueness Check**

| Property | Detail |
|---|---|
| **Chart type** | Single number / badge (not a chart per se) |
| **Display** | Total sessions created vs unique session IDs. Show as: `1200 created / 1200 unique = 100% unique ✓` or flag any duplicates. |

---

### T9d — Leaderboard REST Stress: Steps 10 → 20 → 30 → 50 → 75 → 100

**Additional graph: Latency vs DB Row Count**

| Property | Detail |
|---|---|
| **Chart type** | Scatter with two clusters |
| **X-axis** | Concurrent requesters |
| **Y-axis** | p95 latency (ms) |
| **Series** | `100 rows in DB` (blue dots), `1000 rows in DB` (orange dots) |
| **Annotations** | If the two clusters diverge at higher concurrency, annotate: "Index degradation suspected at X rows" |

**Why this chart:** The leaderboard query does ORDER BY — its performance depends on row count. Comparing 100-row vs 1000-row scenarios at the same concurrency reveals whether an index is being used.

---

### T9e — GWR Submit Stress (Deep): Steps 5 → 10 → 15 → 20 → 25 → 30 → 35 → 40 → 50 → 75 → 100

**Additional graph: Write Queue Depth Visualisation**

| Property | Detail |
|---|---|
| **Chart type** | Range chart (high-low bar) |
| **X-axis** | Concurrency step |
| **Y-axis** | Time to complete (ms) |
| **Series** | For each step: bottom of bar = first submit complete time, top of bar = last submit complete time. Bar height = queue depth. |
| **Reference lines** | Horizontal dashed at 5000 ms (queue depth pass threshold) |
| **Annotations** | Label each bar's height in ms: "Queue depth: X ms". Shade bars where depth exceeds 5 s in red. |

**Why this chart:** This is the "serialisation tax made explicit" chart. At 30 VUs, if the first completes in 80 ms and the last in 2400 ms, the bar height is 2320 ms — that is exactly the write queue waiting time. It is far more tangible than a p99 number.

---

## T10 — Frontend SSE Memory Leak Test

### Graph A: Heap Size Timeline — Three Phases

| Property | Detail |
|---|---|
| **Chart type** | Line chart |
| **X-axis** | Elapsed time (minutes), 0 → 12 |
| **Y-axis** | JS heap used (MB) |
| **Series** | Single line: `usedJSHeapSize (MB)` |
| **X-axis regions** | Shade Phase 1 (0–5 min) light blue "Idle SSE"; Phase 2 (5–10 min) light orange "Active SSE (30 submits)"; Phase 3 (10–12 min) light green "Recovery" |
| **Annotations** | Mark each submit event during Phase 2 as a small vertical tick on the x-axis. Mark the forced GC point in Phase 3 with a downward arrow labelled "GC triggered". Draw a horizontal dashed line at the Phase 1 baseline value, labelled "Baseline heap". Draw a ±20% band around baseline — the pass zone for post-GC heap. |

**Why this chart:** The most important chart in the browser tests. The visual question is: does the heap line return to the baseline band after the GC arrow in Phase 3? If yes, memory was temporarily retained but is collectable (healthy). If it sits above the band, objects are leaked.

---

### Graph B: Heap Growth Per SSE Event (Phase 2 Detail)

| Property | Detail |
|---|---|
| **Chart type** | Bar chart |
| **X-axis** | SSE event number (1–30, every ~10 seconds) |
| **Y-axis** | Incremental heap growth per event (KB) |
| **Reference lines** | Horizontal dashed at 500 KB (pass threshold per event) |
| **Annotations** | Overlay a trend line (linear regression). If the trend line is flat or declining, annotate "GC cycles keeping pace". If rising, annotate "Leak rate: +X KB/event → projected +X MB/8 h" |

---

### Graph C: DOM Node Count — Before vs After Phase 2

| Property | Detail |
|---|---|
| **Chart type** | Simple bar chart (2 bars) |
| **X-axis** | `Before Phase 2`, `After Phase 2` |
| **Y-axis** | DOM node count |
| **Reference lines** | Horizontal at "Before Phase 2" value |
| **Bar colour** | Identical height = green "No DOM leak ✓"; taller "After" bar = red "DOM leak detected" |

---

## T11 — Frontend Page Load Baseline

### Graph: LCP Per Page — Box Plot Across 10 Runs

| Property | Detail |
|---|---|
| **Chart type** | Horizontal box plot (one box per page) |
| **Y-axis** | Page name: `Landing`, `TTT Browse`, `TTT Detail`, `GWR Game`, `Leaderboard` |
| **X-axis** | LCP time (ms), 0 → 3000 ms |
| **Box boundaries** | p25–p75 (IQR), whiskers to p5–p95, dot for median |
| **Reference lines** | Vertical dashed at **1500 ms** (pass threshold) |
| **Bar colour** | Box entirely left of 1500 ms = green; box crosses or exceeds 1500 ms = orange/red |
| **Annotations** | Label median value inside each box. Flag the GWR page separately: "AudioCacheService preload included in network idle time" |

**Why this chart:** Sorted by page complexity, this instantly shows which pages are fast and which need optimisation work. The box width reveals consistency: a wide box on GWR suggests audio file size variability.

---

### Companion: Metric Breakdown per Page (Stacked Bar)

| Property | Detail |
|---|---|
| **Chart type** | Horizontal stacked bar |
| **Y-axis** | Page name |
| **X-axis** | Time (ms) |
| **Segments** | `Time to First Paint`, `First Paint → LCP`, `LCP → Network Idle` |
| **Colour** | Each segment a different colour with a legend |

**Why this chart:** Breaks the total load time into rendering phases. If "LCP → Network Idle" is huge on GWR, the problem is audio loading, not Angular rendering. That distinction drives different fixes.

---

## T12 — Frontend Rapid Navigation Stress

### Graph A: Heap Trend Across Navigation Cycles

| Property | Detail |
|---|---|
| **Chart type** | Line chart |
| **X-axis** | Navigation cycle number (1 → ~50 over 5 minutes) |
| **Y-axis** | Heap used (MB) |
| **Series** | Single line: heap after each full cycle |
| **Reference lines** | Horizontal dashed at `Cycle 1 heap + 30%` (pass threshold for final GC heap) |
| **Annotations** | Mark the forced GC snapshot at the end with a downward arrow. Label the final post-GC value and whether it falls within the pass threshold band. If the heap trend line has slope > 0, annotate: "Leak rate: ~+X MB/100 cycles → projected X MB after 8-hour session" |

---

### Graph B: LCP Degradation Over Cycles

| Property | Detail |
|---|---|
| **Chart type** | Line chart |
| **X-axis** | Cycle number |
| **Y-axis** | LCP for TTT Browse (ms) |
| **Reference lines** | Horizontal dashed at `Cycle 1 LCP × 1.5` (50% degradation pass threshold) |
| **Annotations** | If any cycle exceeds the threshold, mark it with a red dot. Add a linear trend line. |

**Why this chart:** LCP degradation over cycles reveals whether detached DOM subtrees or retained Angular component instances are slowing the rendering pipeline. A flat LCP line = Angular's component lifecycle is clean.

---

### Graph C: DOM Node Count Per Cycle

| Property | Detail |
|---|---|
| **Chart type** | Step chart (or line) |
| **X-axis** | Cycle number |
| **Y-axis** | DOM node count after network idle |
| **Reference lines** | Horizontal at cycle 1 count |
| **Annotations** | Any monotonic increase = "DOM node leak detected — likely Blob URL or unremoved list item". A flat line = "Component lifecycle clean ✓" |

---

## T13 — Frontend Spike Test

### Graph A (Scenario A): 5-Tab Cold Start — LCP Race Chart

| Property | Detail |
|---|---|
| **Chart type** | Horizontal bar chart |
| **Y-axis** | Tab ID (Tab 1 – Tab 5) |
| **X-axis** | Time from navigation start (ms) |
| **Segments** | Two segments per bar: `Time to First Paint` (lighter shade), `First Paint → LCP` (darker shade) |
| **Reference lines** | Vertical dashed at T11 single-tab LCP baseline; vertical dashed at `T11 LCP × 3` (pass threshold) |
| **Annotations** | Label each bar's total LCP value. Highlight the slowest tab in orange. |

**Why this chart:** Shows whether the 5-tab spike degrades all tabs equally (shared backend bottleneck) or just some (rendering lottery). If one tab is 3× slower than the rest, it likely got the last turn at the API queue.

---

### Graph B (Scenario B): Leaderboard 30-Event Spike — Long Task Timeline

| Property | Detail |
|---|---|
| **Chart type** | Timeline / Gantt |
| **X-axis** | Wall-clock time (ms from spike start) |
| **Y-axis** | Task type: `SSE Events received`, `Long Tasks (>50 ms)`, `DOM Renders` |
| **Row 1 — SSE Events** | Tick mark for each of the 30 SSE events received |
| **Row 2 — Long Tasks** | Filled bar for each long task (width = duration); any bar > 200 ms = red |
| **Row 3 — DOM Renders** | Tick mark each time the leaderboard table DOM updates |
| **Reference lines** | Vertical dashed at 200 ms long task threshold (red line) |
| **Annotations** | Label the longest task with its duration in ms. If all tasks < 50 ms, annotate "No jank detected — Angular batching working ✓" |

**Why this chart:** The long task timeline is the definitive test of whether the leaderboard UI freezes during the 30-submit spike. A dense cluster of short tasks = Angular is processing events efficiently. One long red bar spanning hundreds of ms = visible freeze, taps will be unresponsive.

---

## Combined Report: Executive Overview Table

Include this single summary table on the first page of the report, with colour-coded cells:

| Test | Type | Key Metric | Result | Verdict |
|---|---|---|---|---|
| T1 Health Baseline | Sanity | p99 latency | X ms | 🟢 PASS / 🔴 FAIL |
| T2 TTT Browse | Load | p95 list / detail | X / X ms | 🟢 / 🔴 |
| T3 GWR Game Flow | Load | submit p95 | X ms | 🟢 / 🔴 |
| T4 Simultaneous Spike | Spike | 30/30 success, last at X ms | — | 🟢 / 🔴 |
| T5 Mixed Workload | Load | max degradation vs baseline | +X% | 🟢 / 🔴 |
| T6 SSE Connections | Load | memory growth, event delivery | +X MB | 🟢 / 🔴 |
| T7 Write Stress | Stress | errors first at X VUs | — | 🟢 / 🔴 |
| T8 Soak | Soak | p95 drift, memory drift | +X%, +X MB | 🟢 / 🔴 |
| T9a–T9e | Stress | breaking points | documented | 🟢 / 🔴 |
| T10 SSE Memory Leak | Soak | post-GC heap vs baseline | +X% | 🟢 / 🔴 |
| T11 Page Load | Load | LCP all pages | X ms max | 🟢 / 🔴 |
| T12 Nav Stress | Stress | heap drift, LCP drift | +X% | 🟢 / 🔴 |
| T13a Cold Start | Spike | slowest tab LCP | X ms | 🟢 / 🔴 |
| T13b Leaderboard Spike | Spike | longest task | X ms | 🟢 / 🔴 |

> **Colour key:** 🟢 All thresholds met · 🟡 Warning (within 20% of threshold) · 🔴 Threshold breached

---

## Implementation Notes for Chart Rendering

These graphs can be produced with any standard charting library. Recommended options:

| Context | Library | Notes |
|---|---|---|
| Python post-processing script | `matplotlib` + `seaborn` | Integrates with `summarise.py`; output PNG per chart |
| Interactive HTML report | `Chart.js` or `Plotly.js` | Good for box plots and combo charts |
| Jupyter notebook | `plotly express` | Fast iteration; export to HTML or PNG |
| Google Sheets / Excel | Built-in | Sufficient for simple bar and line charts if data is pasted manually |

The `summarise.py` script can be extended with a `--charts` flag that generates all PNG files into `results/charts/` alongside the JSON summaries.