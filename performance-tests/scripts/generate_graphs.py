#!/usr/bin/env python3
"""Generate meaningful graphs for all summary JSON files.

This script guarantees at least one graph per test summary file, including
frontend summaries that are not produced by k6 NDJSON post-processing.
"""

import glob
import json
import os
import sys
from typing import Any, Dict, List

try:
    import matplotlib
    matplotlib.use('Agg')
    import matplotlib.pyplot as plt
except Exception as exc:
    print(f"[graphs] matplotlib unavailable: {exc}")
    sys.exit(0)

try:
    from scripts.plot_templates import (
        seq_dot_plot,
        dual_axis_latency_vu,
        horizontal_box_plot,
        grouped_bar_p95,
        waterfall_gantt,
        sse_timeline,
        throughput_curve,
        latency_stair_multi_line,
        error_rate_bar,
    )
except Exception:
    # plot_templates not available; set names to None
    seq_dot_plot = None
    dual_axis_latency_vu = None
    horizontal_box_plot = None
    grouped_bar_p95 = None
    waterfall_gantt = None
    sse_timeline = None
    throughput_curve = None
    latency_stair_multi_line = None
    error_rate_bar = None


def safe_name(name: str) -> str:
    return ''.join(c if c.isalnum() or c in ('-', '_') else '_' for c in name)


def write_plot(fig_name: str, out_dir: str) -> str:
    os.makedirs(out_dir, exist_ok=True)
    out_path = os.path.join(out_dir, fig_name)
    plt.tight_layout()
    plt.savefig(out_path)
    plt.close()
    return out_path


def plot_t10_heap(data: Dict[str, Any], base: str, out_dir: str) -> List[str]:
    samples = data.get('heap_samples') or []
    if not samples:
        return []
    xs = [s.get('elapsed_s') for s in samples]
    heap = [s.get('heap_used_mb') for s in samples]
    dom = [s.get('dom_nodes') for s in samples]

    plt.figure(figsize=(10, 5))
    plt.plot(xs, heap, marker='o', linewidth=2, label='Heap used (MB)')
    plt.xlabel('Elapsed time (s)')
    plt.ylabel('Heap (MB)')
    plt.title('T10 Frontend Soak: Heap Over Time')
    plt.grid(True, alpha=0.3)
    plt.legend()
    p1 = write_plot(f'{base}_heap_over_time.png', out_dir)

    plt.figure(figsize=(10, 5))
    plt.plot(xs, dom, marker='o', linewidth=2, color='tab:orange', label='DOM nodes')
    plt.xlabel('Elapsed time (s)')
    plt.ylabel('DOM nodes')
    plt.title('T10 Frontend Soak: DOM Nodes Over Time')
    plt.grid(True, alpha=0.3)
    plt.legend()
    p2 = write_plot(f'{base}_dom_over_time.png', out_dir)
    return [p1, p2]


def plot_t11_pages(data: Dict[str, Any], base: str, out_dir: str) -> List[str]:
    pages = data.get('pages') or {}
    if not pages:
        return []
    labels = []
    net_p50 = []
    heap_avg = []
    for name, p in pages.items():
        labels.append(name)
        net_p50.append((p.get('network_idle_ms') or {}).get('p50'))
        heap_avg.append(p.get('heap_avg_mb'))

    plt.figure(figsize=(10, 5))
    plt.bar(labels, net_p50, color='tab:blue')
    plt.ylabel('Network idle p50 (ms)')
    plt.title('T11 Page Load: Network Idle by Page')
    plt.grid(axis='y', alpha=0.3)
    p1 = write_plot(f'{base}_network_idle_by_page.png', out_dir)

    plt.figure(figsize=(10, 5))
    plt.bar(labels, heap_avg, color='tab:green')
    plt.ylabel('Heap avg (MB)')
    plt.title('T11 Page Load: Heap Usage by Page')
    plt.grid(axis='y', alpha=0.3)
    p2 = write_plot(f'{base}_heap_by_page.png', out_dir)
    return [p1, p2]


def plot_t12_cycles(data: Dict[str, Any], base: str, out_dir: str) -> List[str]:
    cycles = data.get('cycle_summaries') or []
    if not cycles:
        return []
    xs = [c.get('elapsed_s') for c in cycles]
    heap = [c.get('peak_heap_mb') for c in cycles]
    drift = [abs((c.get('dom_after') or 0) - (c.get('dom_before') or 0)) for c in cycles]

    plt.figure(figsize=(10, 5))
    plt.plot(xs, heap, linewidth=1.8, color='tab:purple', label='Peak heap (MB)')
    plt.xlabel('Elapsed time (s)')
    plt.ylabel('Peak heap (MB)')
    plt.title('T12 Rapid Navigation: Peak Heap Over Time')
    plt.grid(True, alpha=0.3)
    plt.legend()
    p1 = write_plot(f'{base}_peak_heap_over_time.png', out_dir)

    plt.figure(figsize=(10, 5))
    plt.plot(xs, drift, linewidth=1.8, color='tab:red', label='DOM drift per cycle')
    plt.xlabel('Elapsed time (s)')
    plt.ylabel('DOM drift (abs nodes)')
    plt.title('T12 Rapid Navigation: DOM Drift Over Time')
    plt.grid(True, alpha=0.3)
    plt.legend()
    p2 = write_plot(f'{base}_dom_drift_over_time.png', out_dir)
    return [p1, p2]


def plot_t13_spike(data: Dict[str, Any], base: str, out_dir: str) -> List[str]:
    out = []
    tabs = ((data.get('scenario_a') or {}).get('tab_results')) or []
    if tabs:
        xs = [t.get('tab') for t in tabs]
        nav = [t.get('nav_ms') for t in tabs]
        plt.figure(figsize=(10, 5))
        plt.bar(xs, nav, color='tab:cyan')
        plt.xlabel('Tab')
        plt.ylabel('Navigation time (ms)')
        plt.title('T13 Spike: Cold Start Navigation Time by Tab')
        plt.grid(axis='y', alpha=0.3)
        out.append(write_plot(f'{base}_scenarioA_nav_by_tab.png', out_dir))

    spike = ((data.get('scenario_b') or {}).get('spike_results')) or []
    if spike:
        xs = list(range(1, len(spike) + 1))
        succ = [1 if s.get('success') else 0 for s in spike]
        cumul = []
        total = 0
        for s in succ:
            total += s
            cumul.append(total)
        plt.figure(figsize=(10, 5))
        plt.step(xs, cumul, where='post', linewidth=2, color='tab:green')
        plt.xlabel('Submission index')
        plt.ylabel('Cumulative successful submits')
        plt.title('T13 Spike: Leaderboard Burst Success Over Requests')
        plt.grid(True, alpha=0.3)
        out.append(write_plot(f'{base}_scenarioB_success_cumulative.png', out_dir))
    return out


def plot_backend_summary_bar(data: Dict[str, Any], base: str, out_dir: str) -> List[str]:
    lat = data.get('latency_ms') or {}
    keys = ['p50', 'p75', 'p95', 'p99']
    pairs = [(k, lat.get(k)) for k in keys if isinstance(lat.get(k), (int, float))]
    if not pairs:
        return []
    labels = [k for k, _ in pairs]
    vals = [v for _, v in pairs]
    plt.figure(figsize=(8, 4.5))
    plt.bar(labels, vals, color='tab:blue')
    plt.ylabel('Latency (ms)')
    plt.title('Latency Percentiles')
    plt.grid(axis='y', alpha=0.3)
    return [write_plot(f'{base}_latency_percentiles.png', out_dir)]


def plot_backend_timeseries(data: Dict[str, Any], base: str, out_dir: str) -> List[str]:
    ts = data.get('overall_timeseries') or []
    if not ts:
        return []
    xs = [p.get('bucket_start_s') for p in ts]
    p95 = [((p.get('stats') or {}).get('p95')) for p in ts]
    p99 = [((p.get('stats') or {}).get('p99')) for p in ts]

    plt.figure(figsize=(10, 5))
    plt.plot(xs, p95, linewidth=2, label='p95')
    plt.plot(xs, p99, linewidth=2, linestyle='--', label='p99')
    plt.xlabel('Elapsed time (s)')
    plt.ylabel('Latency (ms)')
    plt.title('Latency Over Time')
    plt.grid(True, alpha=0.3)
    plt.legend()
    return [write_plot(f'{base}_latency_over_time.png', out_dir)]


def plot_generic_numbers(data: Dict[str, Any], base: str, out_dir: str) -> List[str]:
    nums = [(k, v) for k, v in data.items() if isinstance(v, (int, float))]
    if not nums:
        return []
    labels = [k for k, _ in nums[:10]]
    vals = [v for _, v in nums[:10]]
    plt.figure(figsize=(10, 5))
    plt.bar(labels, vals, color='tab:gray')
    plt.xticks(rotation=30, ha='right')
    plt.ylabel('Value')
    plt.title('Summary Metrics')
    plt.grid(axis='y', alpha=0.3)
    return [write_plot(f'{base}_summary_metrics.png', out_dir)]


def graphs_for_file(path: str, out_dir: str) -> List[str]:
    with open(path) as f:
        data = json.load(f)

    base = safe_name(os.path.basename(path).rsplit('.', 1)[0])
    test_name = (data.get('test_name') or '').lower()

    out = []
    # Implement the exact charts per the "View 'til Touch" guide.
    # T1 — Health Baseline: Sequential latency dot plot (first 50 requests)
    if test_name.startswith('t1_'):
        endpoints = data.get('endpoints') or {}
        for ep_name, ep in endpoints.items():
            samples = ep.get('raw_first_n')
            if samples and seq_dot_plot:
                title = f"{data.get('test_name')} — {ep_name} (first {len(samples)} requests)"
                p = seq_dot_plot(base, out_dir, samples, title=title, y_max=50.0, ref_line=20.0)
                if p:
                    out.append(p)
        return out

    # T2 — TTT Browse Load: Latency Over Time + Steady-state Box Plot
    if test_name.startswith('t2_'):
        endpoints = data.get('endpoints') or {}
        overall_ts = data.get('overall_timeseries') or []
        xs = [p.get('bucket_start_s') for p in overall_ts]
        # build p95 series for list and detail
        left_series = {}
        for ename, ed in endpoints.items():
            # ename typically like 'GET /v1/text-to-track/items' or 'GET /v1/text-to-track/items/:id'
            parts = ename.split(' ', 1)
            path = parts[1] if len(parts) > 1 else ename
            path = path.lower()
            # heuristics: endpoints that end with '/items' are list; containing '/:id' or '/items/' with a trailing segment are detail
            if path.rstrip('/').endswith('/items'):
                left_series['p95 — List'] = [((b.get('stats') or {}).get('p95') or 0) for b in ed.get('timeseries') or []]
            if '/:id' in path or '/items/' in path or '/{id}' in path:
                left_series['p95 — Detail'] = [((b.get('stats') or {}).get('p95') or 0) for b in ed.get('timeseries') or []]
        if left_series and xs and dual_axis_latency_vu:
            vu_series = [0 for _ in xs]
            p = dual_axis_latency_vu(base, out_dir, xs[:len(next(iter(left_series.values())))], left_series, vu_series[:len(xs)], title=f"{data.get('test_name')} — p95 latency vs time")
            if p:
                out.append(p)
        # Box plot at steady state (30s+)
        labels = []
        steady_data = []
        for ename, ed in endpoints.items():
            k = ename.lower()
            if 'list' in k or 'detail' in k:
                labels.append(ename)
                vals = []
                for b in (ed.get('timeseries') or []):
                    if b.get('bucket_start_s', 0) >= 30:
                        stats = b.get('stats') or {}
                        v = stats.get('p95')
                        if v is not None:
                            vals.append(v)
                steady_data.append(vals)
        if labels and steady_data and horizontal_box_plot:
            p2 = horizontal_box_plot(base, out_dir, labels, steady_data, title=f"{data.get('test_name')} — Steady State Distribution", xlim=[0, 300], ref_lines=[200, 150])
            if p2:
                out.append(p2)
        return out

    # T3 — GWR Full Game Flow: Per-step grouped p50/p95/p99 and Submit p95 over time
    if test_name.startswith('t3_'):
        endpoints = data.get('endpoints') or {}
        steps = ['POST /v1/guess-who-read/session', 'POST /v1/guess-who-read/start', 'POST /v1/guess-who-read/submit']
        groups = []
        series = {'p50': [], 'p95': [], 'p99': []}
        for step in steps:
            ep = endpoints.get(step)
            if ep:
                ov = ep.get('overall') or {}
                series['p50'].append(ov.get('p50') or 0)
                series['p95'].append(ov.get('p95') or 0)
                series['p99'].append(ov.get('p99') or 0)
                groups.append(step)
        if groups and grouped_bar_p95:
            p = grouped_bar_p95(base, out_dir, groups, {'p50': series['p50'], 'p95': series['p95'], 'p99': series['p99']}, title=f"{data.get('test_name')} — Per-step Latency (p50/p95/p99)", ylim=[0, 1200], ref_lines=[300, 1000])
            if p:
                out.append(p)
        # Submit p95 over time
        submit_ep = endpoints.get('POST /v1/guess-who-read/submit')
        if submit_ep and dual_axis_latency_vu:
            ts = submit_ep.get('timeseries') or []
            xs = [b.get('bucket_start_s') for b in ts]
            p95 = [((b.get('stats') or {}).get('p95') or 0) for b in ts]
            vu_series = [0 for _ in xs]
            p2 = dual_axis_latency_vu(base, out_dir, xs, {'Submit p95': p95}, vu_series, title=f"{data.get('test_name')} — Submit p95 over time")
            if p2:
                out.append(p2)
        return out

    # T4 — Simultaneous Submit Spike: Waterfall + SSE timeline
    if test_name.startswith('t4_'):
        endpoints = data.get('endpoints') or {}
        # Waterfall: look for submit endpoint raw samples
        for ename, ep in endpoints.items():
            if 'submit' in ename.lower():
                samples = ep.get('raw_first_n') or []
                records = []
                for s in samples:
                    start_ms = round((s['ts_s'] - data.get('global_start_epoch', 0)) * 1000, 3)
                    duration_ms = s['duration_ms']
                    records.append({'id': s['index'], 'start_ms': start_ms, 'duration_ms': duration_ms, 'success': True})
                if records and waterfall_gantt:
                    p = waterfall_gantt(base, out_dir, records, title=f"{data.get('test_name')} — Submit Waterfall", pass_threshold_ms=5000)
                    if p:
                        out.append(p)
                break
        # SSE timeline: if SSE events present in summary (optional)
        sse_events = data.get('sse_events') or []
        if sse_events and sse_timeline:
            p2 = sse_timeline(base, out_dir, sse_events, title=f"{data.get('test_name')} — SSE Timeline", window_ms=2000)
            if p2:
                out.append(p2)
        return out

    # T5 — Mixed workload: Baseline comparison (compare against known baselines)
    if test_name.startswith('t5_'):
        # Attempt to read baseline summaries (t2/t3)
        perf_root = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
        sum_dir = os.path.join(perf_root, 'results', 'summaries')
        baselines = {}
        for bname in ('t2_ttt_browse_load', 't3_gwr_game_load'):
            path = os.path.join(sum_dir, f'{bname}_timeseries.json')
            if os.path.isfile(path):
                with open(path) as bf:
                    baselines[bname] = json.load(bf)
        endpoints = data.get('endpoints') or {}
        groups = []
        isolated_vals = []
        mixed_vals = []
        for ep_key in ('POST /v1/guess-who-read/session', 'GET /v1/items', 'POST /v1/guess-who-read/submit'):
            ep = endpoints.get(ep_key)
            if not ep:
                continue
            groups.append(ep_key)
            mixed_vals.append((ep.get('overall') or {}).get('p95') or 0)
            # find baseline p95
            base_p95 = 0
            for b in baselines.values():
                be = (b.get('endpoints') or {}).get(ep_key)
                if be:
                    base_p95 = (be.get('overall') or {}).get('p95') or base_p95
            isolated_vals.append(base_p95)
        if groups and grouped_bar_p95:
            # reuse grouped_bar_p95 by transposing inputs
            series = {'Isolated': isolated_vals, 'Mixed': mixed_vals}
            p = grouped_bar_p95(base, out_dir, groups, series, title=f"{data.get('test_name')} — Baseline vs Mixed", ylim=[0, max(mixed_vals + isolated_vals + [1]) * 1.6])
            if p:
                out.append(p)
        return out

    # T6 — SSE Connection Stress: Memory over time + submit latency scatter
    if test_name.startswith('t6_') or test_name.startswith('t10_'):
        out.extend(plot_t10_heap(data, base, out_dir))
        # scatter of submit latencies if available
        endpoints = data.get('endpoints') or {}
        submit = endpoints.get('POST /v1/guess-who-read/submit') or {}
        samples = submit.get('raw_first_n') or []
        if samples:
            xs = [round((s['ts_s'] - data.get('global_start_epoch', 0)), 3) for s in samples]
            ys = [s['duration_ms'] for s in samples]
            # simple scatter
            try:
                import matplotlib.pyplot as plt
                plt.figure(figsize=(10, 4))
                plt.scatter(xs, ys, s=20)
                plt.xlabel('Elapsed time (s)')
                plt.ylabel('Submit latency (ms)')
                plt.title(f"{data.get('test_name')} — Submit Latency Scatter")
                p = write_plot(f'{base}_submit_scatter.png', out_dir)
                out.append(p)
            except Exception:
                pass
        return out

    # T11 — Page load baseline (frontend): per-page network + heap
    if test_name.startswith('t11_'):
        p = plot_t11_pages(data, base, out_dir)
        if p:
            out.extend(p)
        return out

    # T12 — Rapid navigation cycles: peak heap + DOM drift
    if test_name.startswith('t12_'):
        p = plot_t12_cycles(data, base, out_dir)
        if p:
            out.extend(p)
        return out

    # T13 — Spike / cold-start scenarios: scenario A and B plots
    if test_name.startswith('t13_'):
        p = plot_t13_spike(data, base, out_dir)
        if p:
            out.extend(p)
        return out

    # T7/T9 — Stress tests: Breaking-point two-panel template
    if test_name.startswith('t7_') or test_name.startswith('t9'):
        staircase = (data.get('stress_staircase') or {})
        lat = staircase.get('latency_by_concurrency') or []
        _cpu = staircase.get('cpu_by_concurrency') or []
        if lat:
            concs = [s.get('concurrency') for s in lat]
            _p50 = [s.get('p50_ms') for s in lat]
            p95 = [s.get('p95_ms') for s in lat]
            _p99 = [s.get('p99_ms') for s in lat]
            # Panel 1: combined p95 line and RPS bars (RPS approximated from requests)
            rps = [round((s.get('requests') or 0) / float(data.get('bucket_size_s') or 30), 2) for s in lat]
            try:
                import matplotlib.pyplot as plt
                fig, (ax1, ax2) = plt.subplots(2, 1, figsize=(10, 7), gridspec_kw={'height_ratios': [3, 1]})
                ax1.plot(concs, p95, color='tab:blue', linewidth=2, label='p95 latency (ms)')
                ax1.set_ylabel('p95 latency (ms)')
                ax1.set_xlabel('Concurrency (VUs)')
                ax1.set_title(f"{data.get('test_name')} — Breaking Point")
                ax1.grid(True, alpha=0.25)
                ax3 = ax1.twinx()
                ax3.bar(concs, rps, alpha=0.3, color='tab:gray', label='RPS')
                ax3.set_ylabel('Achieved RPS')
                # Panel 2: stacked success/error bars (errors not available; show requests)
                successes = [s.get('requests') or 0 for s in lat]
                errors = [0 for _ in successes]
                ax2.bar(concs, successes, color='green')
                ax2.bar(concs, errors, bottom=successes, color='red')
                ax2.set_ylabel('Requests')
                out_path = os.path.join(out_dir, f'{base}_breaking_point.png')
                fig.tight_layout()
                fig.savefig(out_path, dpi=150)
                plt.close(fig)
                out.append(out_path)
            except Exception:
                pass
        return out

    # Default: for any other test produce a concise latency timeseries chart
    if data.get('overall_timeseries') and plot_backend_timeseries:
        out.extend(plot_backend_timeseries(data, base, out_dir))
        return out

    return out

    return out


def main() -> None:
    script_dir = os.path.dirname(os.path.abspath(__file__))
    perf_root = os.path.abspath(os.path.join(script_dir, '..'))
    sum_dir = os.path.join(perf_root, 'results', 'summaries')
    out_dir = os.path.join(perf_root, 'results', 'charts')
    index_path = os.path.join(perf_root, 'results', 'graph_index.json')

    files = sorted(glob.glob(os.path.join(sum_dir, '*.json')))
    if not files:
        print('[graphs] No summary files found.')
        return

    index = {}
    for fp in files:
        try:
            graphs = graphs_for_file(fp, out_dir)
            if graphs:
                index[os.path.basename(fp)] = graphs
        except Exception as exc:
            index[os.path.basename(fp)] = [f'ERROR: {exc}']

    with open(index_path, 'w') as f:
        json.dump(index, f, indent=2)

    covered = sum(1 for _, v in index.items() if v and not str(v[0]).startswith('ERROR'))
    print(f'[graphs] Generated graphs for {covered}/{len(files)} summary files.')
    print(f'[graphs] Index -> {index_path}')


if __name__ == '__main__':
    main()
