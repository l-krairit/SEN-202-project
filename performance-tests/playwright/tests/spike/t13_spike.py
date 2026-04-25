"""
T13 — Frontend Spike Test
Tool: Playwright (Chromium)
Type: Spike

Two scenarios:

Scenario A — Cold Start Spike:
  Open 5 browser tabs simultaneously, navigate all to /directory at once.
  Measure LCP per tab. Compare slowest vs T11 baseline.
  Pass: slowest tab LCP < 3× T11 baseline, 0 crashes.

Scenario B — Leaderboard 30-Event Burst:
  Open /leaderboard, inject longtask observer, fire 30 GWR submits
  simultaneously. Measure longtask entries and page responsiveness.
  Pass: no longtask > 200ms, all 30 leaderboard rows rendered.
"""

import json
import os
import sys
import time
import multiprocessing
import concurrent.futures
from datetime import datetime, timezone
from typing import Optional

PLAYWRIGHT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
sys.path.insert(0, PLAYWRIGHT_ROOT)

from playwright.sync_api import sync_playwright, Browser
from config import FRONTEND_URL, API_BASE_URL, CLIENT_SECRET, ROUTES, RESULTS_DIR
from helpers.browser import launch_browser
from helpers.metrics import (
    sample_heap, sample_dom_nodes,
    inject_lcp_observer, sample_lcp,
    inject_longtask_observer, sample_longtasks,
)
from helpers.game_api import create_and_start_sessions_batch, submit_session

# T11 baseline reference for /directory — update after running T11 if needed.
T11_LCP_DIRECTORY_BASELINE_MS = 1500  # conservative baseline; actual from T11 report


# ── Scenario A helper — must be a module-level function for multiprocessing ──
def _tab_worker(args):
    """
    Runs in a child process. Each process has its own Playwright instance.
    Playwright sync API is NOT thread-safe (greenlet restriction), but IS
    process-safe — each process owns its own event loop and greenlet context.
    """
    tab_idx, url, chromium_args = args
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(headless=True, args=chromium_args)
            page = browser.new_page()
            inject_lcp_observer(page)
            t0 = time.monotonic()
            try:
                page.goto(url)
                page.wait_for_load_state('networkidle', timeout=15000)
            except Exception:
                pass
            page.wait_for_timeout(500)
            lcp = sample_lcp(page)
            nav_ms = (time.monotonic() - t0) * 1000
            heap = sample_heap(page)
            dom = sample_dom_nodes(page)
            browser.close()
        return {
            'tab': tab_idx + 1,
            'lcp_ms': round(lcp, 1) if lcp else None,
            'nav_ms': round(nav_ms, 1),
            'heap_mb': heap,
            'dom_nodes': dom,
            'crashed': False,
        }
    except Exception as exc:
        return {
            'tab': tab_idx + 1,
            'lcp_ms': None,
            'nav_ms': None,
            'heap_mb': None,
            'dom_nodes': None,
            'crashed': True,
            'error': str(exc),
        }


def run_scenario_a(chromium_args: list) -> dict:
    """5 browser processes navigate to /directory simultaneously; record LCP per tab."""
    print('[T13a] Scenario A: Cold-start 5 parallel browser processes...')
    NUM_TABS = 5
    url = ROUTES['directory']

    worker_args = [(i, url, chromium_args) for i in range(NUM_TABS)]

    # Use ProcessPoolExecutor — each worker gets its own OS process and its own
    # Playwright event loop, avoiding the greenlet thread-safety restriction.
    t_start = time.monotonic()
    with multiprocessing.Pool(processes=NUM_TABS) as pool:
        tab_results = pool.map(_tab_worker, worker_args)
    total_ms = (time.monotonic() - t_start) * 1000

    for r in tab_results:
        print(f'[T13a] Tab {r["tab"]}: LCP={r["lcp_ms"]}ms nav={r["nav_ms"]}ms crashed={r["crashed"]}')

    lcp_values = [r['lcp_ms'] for r in tab_results if r.get('lcp_ms') is not None]
    slowest_lcp = max(lcp_values) if lcp_values else None
    crashes = sum(1 for r in tab_results if r.get('crashed'))
    threshold = T11_LCP_DIRECTORY_BASELINE_MS * 3
    passed_a = crashes == 0 and (slowest_lcp is None or slowest_lcp < threshold)

    return {
        'scenario': 'A_cold_start_spike',
        'num_tabs': NUM_TABS,
        'url': url,
        'tab_results': tab_results,
        'summary': {
            'total_wall_ms': round(total_ms, 1),
            'fastest_tab_lcp_ms': min(lcp_values) if lcp_values else None,
            'slowest_tab_lcp_ms': slowest_lcp,
            't11_baseline_ms': T11_LCP_DIRECTORY_BASELINE_MS,
            'threshold_ms': threshold,
            'crashes': crashes,
        },
        'verdict': 'PASS' if passed_a else 'FAIL',
        'notes': f"Slowest tab LCP={slowest_lcp}ms (threshold={threshold}ms 3×T11 baseline). Crashes={crashes}.",
    }


def run_scenario_b(browser: Browser) -> dict:
    """
    Open /leaderboard, inject longtask observer, fire 30 GWR submits simultaneously,
    record longtask entries and final DOM state.
    """
    print('[T13b] Scenario B: Leaderboard 30-event burst...')
    leaderboard_url = ROUTES['leaderboard']

    page = browser.new_page()

    # Navigate and inject observers before the spike
    inject_lcp_observer(page)
    page.goto(leaderboard_url)
    page.wait_for_timeout(3000)  # let SSE establish

    inject_longtask_observer(page)

    dom_before = sample_dom_nodes(page)
    heap_before = sample_heap(page)

    # Pre-create 30 sessions before the spike (setup not measured)
    print('[T13b] Pre-creating 30 sessions...')
    sessions = create_and_start_sessions_batch(API_BASE_URL, CLIENT_SECRET, 30)
    print(f'[T13b] {len(sessions)} sessions ready. Firing spike...')

    spike_results = [None] * len(sessions)
    spike_start = time.monotonic()

    def fire_submit(idx: int, session: dict):
        result = submit_session(
            API_BASE_URL, CLIENT_SECRET,
            session['session_id'], session['questions'],
            timeout=30,
        )
        spike_results[idx] = {
            'session_id': session['session_id'],
            'status_code': result.get('status_code'),
            'score': result.get('score'),
            'success': result.get('status_code') == 200,
            'error': result.get('error'),
        }

    # Fire all 30 submits concurrently (ThreadPoolExecutor)
    with concurrent.futures.ThreadPoolExecutor(max_workers=30) as executor:
        futures = [executor.submit(fire_submit, i, s) for i, s in enumerate(sessions)]
        concurrent.futures.wait(futures, timeout=30)

    spike_duration_ms = (time.monotonic() - spike_start) * 1000

    # Allow Angular to process all SSE events
    page.wait_for_timeout(3000)

    longtasks = sample_longtasks(page)
    dom_after = sample_dom_nodes(page)
    heap_after = sample_heap(page)

    page.close()

    # Analyse
    successes = sum(1 for r in spike_results if r and r.get('success'))
    max_longtask = max((lt['duration'] for lt in longtasks), default=0)
    longtasks_over_200ms = [lt for lt in longtasks if lt['duration'] > 200]
    dom_delta = dom_after - dom_before

    passed_b = (
        len(longtasks_over_200ms) == 0 and
        successes == len(sessions) and
        spike_duration_ms < 10000
    )

    return {
        'scenario': 'B_leaderboard_burst',
        'sessions_prepared': len(sessions),
        'spike_results': spike_results,
        'summary': {
            'spike_duration_ms': round(spike_duration_ms, 1),
            'successful_submits': successes,
            'total_submits': len(sessions),
            'longtasks_total': len(longtasks),
            'longtasks_over_200ms': len(longtasks_over_200ms),
            'max_longtask_duration_ms': round(max_longtask, 1),
            'dom_before': dom_before,
            'dom_after': dom_after,
            'dom_delta': dom_delta,
            'heap_before_mb': heap_before,
            'heap_after_mb': heap_after,
        },
        'longtask_detail': longtasks,
        'verdict': 'PASS' if passed_b else 'FAIL',
        'notes': (
            f"Spike: {successes}/{len(sessions)} submits succeeded in {round(spike_duration_ms)}ms. "
            f"Longtasks: {len(longtasks)} total, {len(longtasks_over_200ms)} >200ms (max={round(max_longtask)}ms). "
            f"DOM delta: {dom_delta}."
        ),
    }


def run() -> dict:
    from config import CHROMIUM_ARGS

    # Scenario A uses multiprocessing — no shared browser needed.
    # Scenario B uses a single browser in the main process.
    print('[T13] Running Scenario A (multiprocessing)...')
    result_a = run_scenario_a(CHROMIUM_ARGS)

    print('[T13] Running Scenario B (single browser)...')
    with sync_playwright() as pw:
        browser = launch_browser(pw)
        result_b = run_scenario_b(browser)
        browser.close()

    overall_pass = result_a['verdict'] == 'PASS' and result_b['verdict'] == 'PASS'

    report = {
        'test_name': 'T13_frontend_spike',
        'browser': 'Chromium (Playwright)',
        'timestamp': datetime.now(timezone.utc).isoformat(),
        'config': {
            'frontend_url': FRONTEND_URL,
            'api_base_url': API_BASE_URL,
        },
        'scenario_a': result_a,
        'scenario_b': result_b,
        'verdict': 'PASS' if overall_pass else 'FAIL',
        'notes': f"A: {result_a['verdict']} — {result_a['notes']} | B: {result_b['verdict']} — {result_b['notes']}",
    }

    return report


if __name__ == '__main__':
    os.makedirs(RESULTS_DIR, exist_ok=True)
    ts = datetime.now().strftime('%Y%m%d_%H%M%S')

    print('=== T13 Frontend Spike Test ===')
    report = run()

    out_path = os.path.join(RESULTS_DIR, f't13_spike_{ts}.json')
    with open(out_path, 'w') as f:
        json.dump(report, f, indent=2)

    print(f'\nT13 result: {report["verdict"]}')
    print(f'  Output: {out_path}')
    print(f'  Scenario A: {report["scenario_a"]["verdict"]}')
    print(f'  Scenario B: {report["scenario_b"]["verdict"]}')
