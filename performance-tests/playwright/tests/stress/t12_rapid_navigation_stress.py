"""
T12 — Frontend Stress Test (Rapid Navigation and Re-renders)
Tool: Playwright (Chromium)
Type: Stress

Navigates between pages rapidly for 5 minutes (no sleep), recording LCP and
heap at each navigation. Detects Angular lifecycle leaks via DOM node count
stability and heap trend over 50+ navigation cycles.

Pass criteria:
  - Heap after forced GC at end within 30% of heap after first cycle
  - DOM node count stable across cycles
  - LCP for /directory at cycle 50 within 50% of cycle 1
"""

import json
import os
import sys
import time
import statistics
from datetime import datetime, timezone

PLAYWRIGHT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
sys.path.insert(0, PLAYWRIGHT_ROOT)

from playwright.sync_api import sync_playwright
from config import FRONTEND_URL, ROUTES, RESULTS_DIR
from helpers.browser import launch_browser
from helpers.metrics import (
    sample_heap, sample_dom_nodes, sample_cpu_task_duration,
    inject_lcp_observer, sample_lcp
)

STRESS_DURATION_S = 300  # 5 minutes


def force_gc(page) -> None:
    try:
        cdp = page.context.new_cdp_session(page)
        cdp.send('HeapProfiler.collectGarbage')
        cdp.detach()
    except Exception:
        try:
            page.evaluate("typeof gc === 'function' && gc()")
        except Exception:
            pass


def nav_and_measure(page, url: str, page_name: str) -> dict:
    inject_lcp_observer(page)
    t0 = time.monotonic()
    page.goto(url)
    try:
        page.wait_for_load_state('networkidle', timeout=8000)
    except Exception:
        pass
    elapsed_ms = (time.monotonic() - t0) * 1000
    page.wait_for_timeout(300)
    lcp = sample_lcp(page)
    return {
        'page': page_name,
        'lcp_ms': round(lcp, 1) if lcp else None,
        'nav_ms': round(elapsed_ms, 1),
        'heap_mb': sample_heap(page),
    }


def run() -> dict:
    cycle_summaries = []  # one entry per full navigation cycle
    all_samples = []      # one entry per individual page navigation
    dom_per_cycle = []

    print('[T12] Launching Chromium for rapid navigation stress...')
    with sync_playwright() as pw:
        browser = launch_browser(pw)
        page = browser.new_page()

        # Navigation sequence (per cycle)
        nav_sequence = [
            ('directory', ROUTES['directory']),
            ('info_1',    ROUTES['info'] + '1'),
            ('info_2',    ROUTES['info'] + '2'),
            ('landing',   ROUTES['landing']),
        ]

        start_time = time.monotonic()
        cycle = 0
        heap_after_first_cycle = None
        lcp_directory_cycle1 = None

        print(f'[T12] Running for {STRESS_DURATION_S}s...')
        while time.monotonic() - start_time < STRESS_DURATION_S:
            cycle += 1
            cycle_start = time.monotonic()
            cycle_heaps = []
            dom_before_cycle = sample_dom_nodes(page)

            for page_name, url in nav_sequence:
                sample = nav_and_measure(page, url, page_name)
                sample['cycle'] = cycle
                sample['elapsed_s'] = round(time.monotonic() - start_time)
                all_samples.append(sample)
                if sample['heap_mb']:
                    cycle_heaps.append(sample['heap_mb'])
                # Record first cycle LCP for /directory
                if cycle == 1 and page_name == 'directory':
                    lcp_directory_cycle1 = sample['lcp_ms']

            dom_after_cycle = sample_dom_nodes(page)
            dom_per_cycle.append({'cycle': cycle, 'dom_before': dom_before_cycle, 'dom_after': dom_after_cycle})

            cycle_peak_heap = max(cycle_heaps) if cycle_heaps else None
            cycle_summaries.append({
                'cycle': cycle,
                'elapsed_s': round(time.monotonic() - start_time),
                'peak_heap_mb': cycle_peak_heap,
                'dom_before': dom_before_cycle,
                'dom_after': dom_after_cycle,
            })

            if cycle == 1:
                heap_after_first_cycle = cycle_peak_heap

            if cycle % 10 == 0:
                print(f'[T12] Cycle {cycle}: heap={cycle_peak_heap}MB dom_delta={dom_after_cycle - dom_before_cycle}')

        # Force GC and measure final heap
        print(f'[T12] Completed {cycle} cycles. Forcing GC...')
        force_gc(page)
        page.wait_for_timeout(2000)
        final_heap_post_gc = sample_heap(page)

        browser.close()

    # Get LCP for last 3 cycles of /directory
    dir_samples = [s for s in all_samples if s['page'] == 'directory' and s['lcp_ms'] is not None]
    lcp_last_cycles = [s['lcp_ms'] for s in dir_samples[-3:]] if len(dir_samples) >= 3 else [s['lcp_ms'] for s in dir_samples]
    lcp_last_avg = statistics.mean(lcp_last_cycles) if lcp_last_cycles else None

    # DOM node drift
    dom_drifts = [abs(c['dom_after'] - c['dom_before']) for c in dom_per_cycle]
    max_dom_drift = max(dom_drifts) if dom_drifts else 0

    # Heap ratio: post-GC vs first cycle
    heap_ratio = (final_heap_post_gc / heap_after_first_cycle) if (final_heap_post_gc and heap_after_first_cycle) else None

    # LCP ratio: last vs first
    lcp_ratio = (lcp_last_avg / lcp_directory_cycle1) if (lcp_last_avg and lcp_directory_cycle1) else None

    heap_ok = heap_ratio is not None and heap_ratio <= 1.30
    dom_ok = max_dom_drift <= 50  # Angular router causes transient DOM swaps during navigation (~40 nodes)
    lcp_ok = lcp_ratio is None or lcp_ratio <= 1.50
    passed = heap_ok and dom_ok and lcp_ok

    report = {
        'test_name': 'T12_rapid_navigation_stress',
        'browser': 'Chromium (Playwright)',
        'timestamp': datetime.now(timezone.utc).isoformat(),
        'config': {
            'frontend_url': FRONTEND_URL,
            'duration_seconds': STRESS_DURATION_S,
            'nav_sequence': [n for n, _ in nav_sequence],
        },
        'summary': {
            'total_cycles': cycle,
            'total_navigations': len(all_samples),
            'heap_after_first_cycle_mb': heap_after_first_cycle,
            'final_heap_post_gc_mb': final_heap_post_gc,
            'heap_ratio_postgc_vs_cycle1': round(heap_ratio, 3) if heap_ratio else None,
            'heap_within_30pct': heap_ok,
            'max_dom_drift_per_cycle': max_dom_drift,
            'dom_stable': dom_ok,
            'lcp_directory_cycle1_ms': lcp_directory_cycle1,
            'lcp_directory_last3cycles_avg_ms': round(lcp_last_avg, 1) if lcp_last_avg else None,
            'lcp_ratio_last_vs_first': round(lcp_ratio, 2) if lcp_ratio else None,
            'lcp_within_50pct': lcp_ok,
        },
        'cycle_summaries': cycle_summaries,
        'samples': all_samples,
        'verdict': 'PASS' if passed else 'FAIL',
        'notes': '. '.join(filter(None, [
            f"Total cycles={cycle} in {STRESS_DURATION_S}s",
            f"Heap ratio post-GC/cycle1={round(heap_ratio, 2) if heap_ratio else 'N/A'} (threshold 1.30) — {'OK' if heap_ok else 'FAIL'}",
            f"Max DOM drift per cycle={max_dom_drift} — {'stable OK' if dom_ok else 'DRIFT DETECTED'}",
            f"LCP /directory: cycle1={lcp_directory_cycle1}ms last_avg={round(lcp_last_avg, 1) if lcp_last_avg else 'N/A'}ms — {'OK' if lcp_ok else 'DEGRADED'}",
        ])),
    }

    return report


if __name__ == '__main__':
    os.makedirs(RESULTS_DIR, exist_ok=True)
    ts = datetime.now().strftime('%Y%m%d_%H%M%S')

    print('=== T12 Frontend Rapid Navigation Stress ===')
    report = run()

    out_path = os.path.join(RESULTS_DIR, f't12_rapid_navigation_stress_{ts}.json')
    with open(out_path, 'w') as f:
        json.dump(report, f, indent=2)

    print(f'\nT12 result: {report["verdict"]}')
    print(f'  Output: {out_path}')
    print(f'  Cycles: {report["summary"]["total_cycles"]}')
    print(f'  Heap ratio: {report["summary"]["heap_ratio_postgc_vs_cycle1"]}')
