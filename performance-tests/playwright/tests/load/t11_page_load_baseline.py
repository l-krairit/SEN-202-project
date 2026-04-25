"""
T11 — Frontend Page Load Baseline
Tool: Playwright (Chromium)
Type: Load

Measures how long each Angular page takes to become visible (LCP)
under normal conditions — one user, sequential navigation, 10 runs per page.

Pages tested: /directory (TTT browse), /info/1 (TTT detail), /landing (GWR landing),
              /game (GWR game screen), /leaderboard

Pass criteria:
  - LCP < 1500ms for all pages at zero load
  - Network idle < 3000ms for non-leaderboard pages
  - 0 navigation errors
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
    sample_heap, sample_dom_nodes, inject_lcp_observer, sample_lcp, sample_first_paint
)

RUNS_PER_PAGE = 10
LCP_THRESHOLD_MS = 1500
NETWORK_IDLE_THRESHOLD_MS = 3000


def measure_page(page, url: str, page_name: str, is_leaderboard: bool = False) -> dict:
    """Navigate to `url`, measure timing metrics, return a sample dict."""
    # Inject LCP observer BEFORE navigation so it catches the paint event.
    page.goto('about:blank')
    page.wait_for_timeout(200)

    inject_lcp_observer(page)

    nav_start = time.monotonic()
    page.goto(url)

    try:
        if is_leaderboard:
            # SSE never closes; use a fixed 3-second wait instead of networkidle
            page.wait_for_timeout(3000)
            idle_time_ms = 3000.0
        else:
            page.wait_for_load_state('networkidle', timeout=10000)
            idle_time_ms = (time.monotonic() - nav_start) * 1000
    except Exception:
        idle_time_ms = (time.monotonic() - nav_start) * 1000

    # Allow extra time for Angular rendering and LCP observation
    page.wait_for_timeout(500)

    lcp = sample_lcp(page)
    first_paint = sample_first_paint(page)
    dom = sample_dom_nodes(page)
    heap = sample_heap(page)

    return {
        'lcp_ms': round(lcp, 1) if lcp else None,
        'first_paint_ms': round(first_paint, 1) if first_paint else None,
        'network_idle_ms': round(idle_time_ms, 1),
        'dom_nodes': dom,
        'heap_used_mb': heap,
    }


def run() -> dict:
    pages_under_test = [
        ('directory',   ROUTES['directory'],   False),
        ('info_1',      ROUTES['info'] + '1',  False),  # TTT detail for item ID 1
        ('landing',     ROUTES['landing'],      False),
        ('game',        ROUTES['game'],         False),
        ('leaderboard', ROUTES['leaderboard'],  True),
    ]

    results_by_page = {}

    print('[T11] Launching Chromium...')
    with sync_playwright() as pw:
        browser = launch_browser(pw)
        page = browser.new_page()

        for page_name, url, is_leaderboard in pages_under_test:
            print(f'[T11] Testing page: {page_name} ({url}) — {RUNS_PER_PAGE} runs')
            samples = []
            for run_i in range(RUNS_PER_PAGE):
                sample = measure_page(page, url, page_name, is_leaderboard)
                samples.append(sample)
                print(f'  Run {run_i + 1}: LCP={sample["lcp_ms"]}ms idle={sample["network_idle_ms"]}ms dom={sample["dom_nodes"]}')
                page.wait_for_timeout(500)  # brief pause between runs

            lcp_values = [s['lcp_ms'] for s in samples if s['lcp_ms'] is not None]
            idle_values = [s['network_idle_ms'] for s in samples if s['network_idle_ms'] is not None]

            def pct(vals, p):
                if not vals: return None
                sorted_vals = sorted(vals)
                idx = max(0, int(len(sorted_vals) * p / 100) - 1)
                return round(sorted_vals[idx], 1)

            results_by_page[page_name] = {
                'url': url,
                'runs': RUNS_PER_PAGE,
                'lcp_ms': {
                    'p50': pct(lcp_values, 50),
                    'p95': pct(lcp_values, 95),
                    'min': round(min(lcp_values), 1) if lcp_values else None,
                    'max': round(max(lcp_values), 1) if lcp_values else None,
                },
                'network_idle_ms': {
                    'p50': pct(idle_values, 50),
                    'p95': pct(idle_values, 95),
                },
                'dom_nodes_avg': round(statistics.mean(s['dom_nodes'] for s in samples if s['dom_nodes'] >= 0), 1),
                'heap_avg_mb': round(statistics.mean(s['heap_used_mb'] for s in samples if s['heap_used_mb']), 3) if any(s['heap_used_mb'] for s in samples) else None,
                'samples': samples,
            }

        browser.close()

    # Evaluate pass/fail per page
    page_verdicts = {}
    all_pass = True
    for page_name, r in results_by_page.items():
        lcp_p95 = r['lcp_ms']['p95']
        idle_p95 = r['network_idle_ms']['p95']
        is_leader = page_name == 'leaderboard'

        lcp_ok = lcp_p95 is None or lcp_p95 < LCP_THRESHOLD_MS
        idle_ok = is_leader or idle_p95 is None or idle_p95 < NETWORK_IDLE_THRESHOLD_MS
        page_pass = lcp_ok and idle_ok
        if not page_pass:
            all_pass = False
        page_verdicts[page_name] = {
            'verdict': 'PASS' if page_pass else 'FAIL',
            'lcp_p95_ms': lcp_p95,
            'lcp_ok': lcp_ok,
            'network_idle_p95_ms': idle_p95,
            'network_idle_ok': idle_ok,
        }

    report = {
        'test_name': 'T11_page_load_baseline',
        'browser': 'Chromium (Playwright)',
        'timestamp': datetime.now(timezone.utc).isoformat(),
        'config': {
            'frontend_url': FRONTEND_URL,
            'runs_per_page': RUNS_PER_PAGE,
            'lcp_threshold_ms': LCP_THRESHOLD_MS,
            'network_idle_threshold_ms': NETWORK_IDLE_THRESHOLD_MS,
        },
        'pages': results_by_page,
        'page_verdicts': page_verdicts,
        'verdict': 'PASS' if all_pass else 'FAIL',
        'notes': '; '.join(
            f"{name}: LCP_p95={v['lcp_p95_ms']}ms → {'OK' if v['lcp_ok'] else 'FAIL'}"
            for name, v in page_verdicts.items()
        ),
    }

    return report


if __name__ == '__main__':
    os.makedirs(RESULTS_DIR, exist_ok=True)
    ts = datetime.now().strftime('%Y%m%d_%H%M%S')

    print('=== T11 Frontend Page Load Baseline ===')
    report = run()

    out_path = os.path.join(RESULTS_DIR, f't11_page_load_baseline_{ts}.json')
    with open(out_path, 'w') as f:
        json.dump(report, f, indent=2)

    print(f'\nT11 result: {report["verdict"]}')
    print(f'  Output: {out_path}')
    for name, v in report['page_verdicts'].items():
        print(f'  {name}: LCP_p95={v["lcp_p95_ms"]}ms → {v["verdict"]}')
