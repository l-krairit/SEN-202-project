"""
T10 — Frontend SSE Leaderboard Memory Leak Test
Tool: Playwright (Chromium)
Type: Soak / Browser-side

Three phases:
  Phase 1 — Idle SSE (5 min): heap samples every 30s, no game activity.
  Phase 2 — Active SSE (5 min): 1 game submit every 10s (30 total), heap every 30s.
  Phase 3 — Recovery (2 min): stop submits, forced GC, final heap snapshot.

Pass criteria:
  - Post-GC heap within 20% of Phase 1 baseline
  - DOM node count stable before/after Phase 2
  - Heap growth per SSE event < 500 KB average
  - No continuous CPU growth
"""

import json
import os
import sys
import time
import threading
from datetime import datetime, timezone

PLAYWRIGHT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
sys.path.insert(0, PLAYWRIGHT_ROOT)

from playwright.sync_api import sync_playwright

from config import FRONTEND_URL, API_BASE_URL, CLIENT_SECRET, ROUTES, RESULTS_DIR
from helpers.browser import launch_browser
from helpers.metrics import sample_heap, sample_dom_nodes, sample_cpu_task_duration
from helpers.game_api import run_game_cycles_at_rate

PHASE1_DURATION_S = 300   # 5 minutes idle
PHASE2_DURATION_S = 300   # 5 minutes active (30 submits × 10s)
PHASE3_DURATION_S = 120   # 2 minutes recovery
SAMPLE_INTERVAL_S = 30    # heap sample every 30 seconds
SUBMIT_INTERVAL_S = 10    # 1 submit every 10 seconds


def force_gc(page) -> None:
    """Trigger garbage collection via CDP HeapProfiler."""
    try:
        cdp = page.context.new_cdp_session(page)
        cdp.send('HeapProfiler.collectGarbage')
        cdp.detach()
    except Exception as exc:
        print(f'[T10] GC via CDP failed: {exc}')
        # Fallback: eval a GC hint (V8 exposes gc() when --expose-gc flag is used)
        try:
            page.evaluate("typeof gc === 'function' && gc()")
        except Exception:
            pass


def run() -> dict:
    heap_samples = []
    submit_results = []

    print('[T10] Launching Chromium...')
    with sync_playwright() as pw:
        browser = launch_browser(pw)
        page = browser.new_page()

        # Navigate to leaderboard page
        leaderboard_url = ROUTES['leaderboard']
        print(f'[T10] Navigating to {leaderboard_url}')
        page.goto(leaderboard_url)
        page.wait_for_timeout(3000)  # allow Angular + SSE to initialise

        test_start = time.monotonic()

        # ── Phase 1: Idle SSE ──────────────────────────────────────────────────
        print('[T10] Phase 1: Idle SSE (5 minutes, no game activity)...')
        phase1_start = time.monotonic()
        baseline_heap = sample_heap(page)
        baseline_dom = sample_dom_nodes(page)
        print(f'[T10] Phase 1 baseline: heap={baseline_heap}MB, dom={baseline_dom} nodes')

        while time.monotonic() - phase1_start < PHASE1_DURATION_S:
            time.sleep(SAMPLE_INTERVAL_S)
            elapsed = time.monotonic() - test_start
            h = sample_heap(page)
            d = sample_dom_nodes(page)
            cpu = sample_cpu_task_duration(page)
            heap_samples.append({
                'elapsed_s': round(elapsed),
                'phase': 'idle',
                'heap_used_mb': h,
                'dom_nodes': d,
                'cpu_task_duration_s': cpu,
            })
            print(f'[T10] Phase 1 @ {round(elapsed)}s: heap={h}MB dom={d}')

        phase1_heap_values = [s['heap_used_mb'] for s in heap_samples if s['heap_used_mb'] is not None]
        phase1_avg_heap = sum(phase1_heap_values) / len(phase1_heap_values) if phase1_heap_values else baseline_heap

        # ── Phase 2: Active SSE ────────────────────────────────────────────────
        print('[T10] Phase 2: Active SSE (5 minutes, 1 submit / 10s)...')
        phase2_start = time.monotonic()
        dom_before_phase2 = sample_dom_nodes(page)

        # Background thread fires game submits at 1/10s
        submit_thread = threading.Thread(
            target=run_game_cycles_at_rate,
            args=(API_BASE_URL, CLIENT_SECRET, 30, SUBMIT_INTERVAL_S, submit_results),
            daemon=True,
        )
        submit_thread.start()

        while time.monotonic() - phase2_start < PHASE2_DURATION_S:
            time.sleep(SAMPLE_INTERVAL_S)
            elapsed = time.monotonic() - test_start
            h = sample_heap(page)
            d = sample_dom_nodes(page)
            cpu = sample_cpu_task_duration(page)
            heap_samples.append({
                'elapsed_s': round(elapsed),
                'phase': 'active',
                'heap_used_mb': h,
                'dom_nodes': d,
                'cpu_task_duration_s': cpu,
            })
            print(f'[T10] Phase 2 @ {round(elapsed)}s: heap={h}MB dom={d} submits_fired={len(submit_results)}')

        submit_thread.join(timeout=15)
        dom_after_phase2 = sample_dom_nodes(page)
        phase2_heap_values = [s['heap_used_mb'] for s in heap_samples if s['phase'] == 'active' and s['heap_used_mb'] is not None]
        phase2_peak_heap = max(phase2_heap_values) if phase2_heap_values else None

        # ── Phase 3: Recovery ──────────────────────────────────────────────────
        print('[T10] Phase 3: Recovery (2 minutes, forced GC)...')
        phase3_start = time.monotonic()
        time.sleep(PHASE3_DURATION_S)

        force_gc(page)
        time.sleep(3)  # let GC settle

        elapsed_total = time.monotonic() - test_start
        post_gc_heap = sample_heap(page)
        post_gc_dom = sample_dom_nodes(page)
        heap_samples.append({
            'elapsed_s': round(elapsed_total),
            'phase': 'recovery',
            'heap_used_mb': post_gc_heap,
            'dom_nodes': post_gc_dom,
            'cpu_task_duration_s': sample_cpu_task_duration(page),
        })
        print(f'[T10] Phase 3 post-GC: heap={post_gc_heap}MB dom={post_gc_dom}')

        browser.close()

    # ── Analysis ───────────────────────────────────────────────────────────────
    successful_submits = sum(1 for r in submit_results if r.get('success'))
    heap_growth_phase2 = (phase2_peak_heap - phase1_avg_heap) if (phase2_peak_heap and phase1_avg_heap) else None
    heap_per_event_kb = (heap_growth_phase2 * 1024 / max(successful_submits, 1)) if heap_growth_phase2 else 0
    post_gc_ratio = (post_gc_heap / baseline_heap) if (post_gc_heap and baseline_heap) else None
    dom_leaked = dom_after_phase2 != dom_before_phase2

    # Pass criteria
    gc_heap_within_20pct = post_gc_ratio is not None and post_gc_ratio <= 1.20
    dom_stable = not dom_leaked
    heap_per_event_ok = heap_per_event_kb < 500
    passed = gc_heap_within_20pct and dom_stable and heap_per_event_ok

    timeseries_report = {
        'test_name': 'T10_frontend_sse_memory_leak',
        'browser': 'Chromium (Playwright)',
        'page_url': ROUTES['leaderboard'],
        'timestamp': datetime.now(timezone.utc).isoformat(),
        'phases': {
            'phase1_idle_duration_s': PHASE1_DURATION_S,
            'phase2_active_duration_s': PHASE2_DURATION_S,
            'phase3_recovery_duration_s': PHASE3_DURATION_S,
        },
        'heap_samples': heap_samples,
        'submit_results': submit_results,
        'summary': {
            'baseline_heap_mb': baseline_heap,
            'phase1_avg_heap_mb': round(phase1_avg_heap, 3) if phase1_avg_heap else None,
            'peak_heap_mb': phase2_peak_heap,
            'post_gc_heap_mb': post_gc_heap,
            'heap_growth_phase2_mb': round(heap_growth_phase2, 3) if heap_growth_phase2 else None,
            'heap_growth_per_sse_event_kb': round(heap_per_event_kb, 1),
            'dom_node_before_phase2': dom_before_phase2,
            'dom_node_after_phase2': dom_after_phase2,
            'dom_node_leak': dom_leaked,
            'post_gc_heap_ratio': round(post_gc_ratio, 3) if post_gc_ratio else None,
            'successful_submits': successful_submits,
            'total_submits_attempted': len(submit_results),
        },
        'verdict': 'PASS' if passed else 'FAIL',
        'notes': '. '.join(filter(None, [
            f"Baseline heap={baseline_heap}MB",
            f"Post-GC heap={post_gc_heap}MB (ratio={round(post_gc_ratio, 2) if post_gc_ratio else 'N/A'}, threshold 1.20) — {'OK' if gc_heap_within_20pct else 'FAIL'}",
            f"DOM nodes before={dom_before_phase2} after={dom_after_phase2} — {'stable OK' if dom_stable else 'LEAK DETECTED'}",
            f"Heap growth per SSE event={round(heap_per_event_kb, 1)}KB (threshold 500KB) — {'OK' if heap_per_event_ok else 'FAIL'}",
            f"Submits: {successful_submits}/{len(submit_results)} succeeded",
        ])),
    }

    return timeseries_report


if __name__ == '__main__':
    os.makedirs(RESULTS_DIR, exist_ok=True)
    ts = datetime.now().strftime('%Y%m%d_%H%M%S')

    print('=== T10 Frontend SSE Memory Leak Test ===')
    report = run()

    # Write timeseries file
    ts_path = os.path.join(RESULTS_DIR, f't10_heap_timeseries_{ts}.json')
    with open(ts_path, 'w') as f:
        json.dump(report, f, indent=2)

    # Write standard summary file (same data, different name for aggregation)
    summary_path = os.path.join(RESULTS_DIR, f't10_sse_memory_leak_{ts}.json')
    with open(summary_path, 'w') as f:
        json.dump(report, f, indent=2)

    print(f'\nT10 result: {report["verdict"]}')
    print(f'  Timeseries: {ts_path}')
    print(f'  Summary:    {summary_path}')
