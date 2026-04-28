#!/usr/bin/env python3
"""
plot_templates.py — small charting helpers used by generate_graphs.py and summarise.py

Contains minimal, dependency-light plotting primitives using matplotlib.
"""
from typing import List, Dict, Optional
import os

try:
    import matplotlib
    matplotlib.use('Agg')
    import matplotlib.pyplot as plt
    HAS_MATPLOTLIB = True
except Exception:
    HAS_MATPLOTLIB = False


def ensure_out_dir(out_dir: str):
    charts_dir = os.path.join(out_dir)
    os.makedirs(charts_dir, exist_ok=True)
    return charts_dir


def seq_dot_plot(base: str,
                 out_dir: str,
                 samples: List[Dict],
                 title: Optional[str] = None,
                 y_max: Optional[float] = 50.0,
                 ref_line: Optional[float] = 20.0) -> Optional[str]:
    """
    Create a sequential latency dot plot for the first-N requests.

    samples: list of {'index': int, 'ts_s': float, 'duration_ms': float}
    """
    if not HAS_MATPLOTLIB:
        return None

    charts_dir = ensure_out_dir(out_dir)
    xs = [s['index'] for s in samples]
    ys = [s['duration_ms'] for s in samples]

    plt.figure(figsize=(10, 3.5))
    plt.scatter(xs, ys, s=36, color='#1f77b4')
    plt.xlabel('Request number')
    plt.ylabel('Response time (ms)')
    if title:
        plt.title(title)

    # Y-axis limits
    if y_max is not None:
        plt.ylim(0, y_max)

    # Shade above threshold
    if ref_line is not None:
        plt.axhspan(ref_line, plt.ylim()[1], color='red', alpha=0.08)
        plt.axhline(ref_line, color='red', linestyle='--', linewidth=1)

    # Annotate max point
    if ys:
        max_idx = int(xs[ys.index(max(ys))])
        max_val = max(ys)
        plt.annotate(f'{max_val:.1f} ms', xy=(max_idx, max_val), xytext=(max_idx + 0.5, max_val + (y_max or max_val) * 0.05),
                     fontsize=9, arrowprops=dict(arrowstyle='->', lw=0.8))

    plt.grid(True, alpha=0.25)
    plt.tight_layout()

    out_path = os.path.join(charts_dir, f'{base}_sequential_dotplot.png')
    plt.savefig(out_path, dpi=150)
    plt.close()
    return out_path


def dual_axis_latency_vu(base: str, out_dir: str, xs: List[float], left_series: Dict[str, List[float]], vu_series: List[float], title: str, left_ylim: Optional[List[float]] = None, right_ylim: Optional[List[float]] = None, ref_lines: Optional[List[float]] = None, ramp_cutoff: Optional[float] = None) -> Optional[str]:
    if not HAS_MATPLOTLIB:
        return None
    charts_dir = ensure_out_dir(out_dir)
    fig, ax1 = plt.subplots(figsize=(10, 4.5))
    for name, series in left_series.items():
        ax1.plot(xs, series, label=name, linewidth=2)
    ax1.set_xlabel('Elapsed time (s)')
    ax1.set_ylabel('Latency (ms)')
    if left_ylim:
        ax1.set_ylim(left_ylim)

    ax2 = ax1.twinx()
    ax2.fill_between(xs, 0, vu_series, color='gray', alpha=0.2)
    ax2.set_ylabel('Active VUs')
    if right_ylim:
        ax2.set_ylim(right_ylim)

    if ref_lines:
        for rl in ref_lines:
            ax1.axhline(rl, color='red', linestyle='--', linewidth=1)

    if ramp_cutoff is not None:
        ax1.axvspan(xs[0], ramp_cutoff, color='blue', alpha=0.05)
        ax1.axvspan(ramp_cutoff, xs[-1], color='green', alpha=0.03)

    ax1.set_title(title)
    ax1.grid(True, alpha=0.25)
    ax1.legend(loc='upper left')
    out_path = os.path.join(charts_dir, f'{base}_latency_vu.png')
    fig.tight_layout()
    fig.savefig(out_path, dpi=150)
    plt.close(fig)
    return out_path


def horizontal_box_plot(base: str, out_dir: str, labels: List[str], data: List[List[float]], title: str, xlim: Optional[List[float]] = None, ref_lines: Optional[List[float]] = None) -> Optional[str]:
    if not HAS_MATPLOTLIB:
        return None
    charts_dir = ensure_out_dir(out_dir)
    plt.figure(figsize=(8, max(2, 0.6 * len(labels))))
    plt.boxplot(data, vert=False, showmeans=True)
    plt.yticks(range(1, len(labels) + 1), labels)
    plt.xlabel('Latency (ms)')
    plt.title(title)
    if xlim:
        plt.xlim(xlim)
    if ref_lines:
        for rl in ref_lines:
            plt.axvline(rl, color='red', linestyle='--', linewidth=1)
    out_path = os.path.join(charts_dir, f'{base}_boxplot.png')
    plt.tight_layout()
    plt.savefig(out_path, dpi=150)
    plt.close()
    return out_path


def grouped_bar_p95(base: str, out_dir: str, groups: List[str], series: Dict[str, List[float]], title: str, ylim: Optional[List[float]] = None, ref_lines: Optional[List[float]] = None) -> Optional[str]:
    if not HAS_MATPLOTLIB:
        return None
    charts_dir = ensure_out_dir(out_dir)
    import numpy as np
    labels = groups
    x = np.arange(len(labels))
    n = len(series)
    width = 0.8 / n if n else 0.7
    plt.figure(figsize=(8, 4.5))
    for i, (name, vals) in enumerate(series.items()):
        plt.bar(x + i * width, vals, width=width, label=name)
        for xi, v in zip(x + i * width, vals):
            plt.text(xi, v + (0.02 * (ylim[1] if ylim else max(vals or [1]))), f'{v}', ha='center', va='bottom', fontsize=8)
    plt.xticks(x + width * (n - 1) / 2, labels)
    plt.ylabel('p95 latency (ms)')
    plt.title(title)
    if ylim:
        plt.ylim(ylim)
    if ref_lines:
        for rl in ref_lines:
            plt.axhline(rl, color='red', linestyle='--', linewidth=1)
    plt.legend()
    out_path = os.path.join(charts_dir, f'{base}_grouped_p95.png')
    plt.tight_layout()
    plt.savefig(out_path, dpi=150)
    plt.close()
    return out_path


def waterfall_gantt(base: str, out_dir: str, records: List[Dict], title: str, pass_threshold_ms: Optional[int] = None) -> Optional[str]:
    if not HAS_MATPLOTLIB:
        return None
    charts_dir = ensure_out_dir(out_dir)
    # records: [{'id': int, 'start_ms': float, 'duration_ms': float, 'success': bool}]
    records_sorted = sorted(records, key=lambda r: r['start_ms'])
    labels = [f"Req {r['id']}" for r in records_sorted]
    starts = [r['start_ms'] for r in records_sorted]
    durations = [r['duration_ms'] for r in records_sorted]
    colors = ['green' if r.get('success', True) else 'red' for r in records_sorted]

    fig, ax = plt.subplots(figsize=(10, max(4, 0.15 * len(records_sorted))))
    y_pos = range(len(records_sorted))
    ax.barh(y_pos, durations, left=starts, color=colors)
    ax.set_yticks(y_pos)
    ax.set_yticklabels(labels)
    ax.invert_yaxis()
    ax.set_xlabel('ms from spike start')
    ax.set_title(title)
    if pass_threshold_ms is not None:
        ax.axvline(pass_threshold_ms, color='red', linestyle='--')
    out_path = os.path.join(charts_dir, f'{base}_waterfall.png')
    fig.tight_layout()
    fig.savefig(out_path, dpi=150)
    plt.close(fig)
    return out_path


def sse_timeline(base: str, out_dir: str, events: List[Dict], title: str, window_ms: Optional[int] = None) -> Optional[str]:
    if not HAS_MATPLOTLIB:
        return None
    charts_dir = ensure_out_dir(out_dir)
    # events: [{'submit_id': int, 'submit_ms': float, 'sse_ms': float, 'success': bool}]
    by_submit = {}
    for e in events:
        sid = e['submit_id']
        by_submit.setdefault(sid, []).append(e)

    fig, ax = plt.subplots(figsize=(10, max(4, 0.15 * len(by_submit))))
    y = 0
    y_ticks = []
    y_labels = []
    for sid in sorted(by_submit.keys()):
        row = by_submit[sid][0]
        submit_ms = row.get('submit_ms')
        sse_ms = row.get('sse_ms')
        ax.plot([submit_ms, sse_ms], [y, y], marker='o')
        y_ticks.append(y)
        y_labels.append(f'Submit #{sid}')
        y -= 1

    ax.set_yticks(y_ticks)
    ax.set_yticklabels(y_labels)
    ax.set_xlabel('ms from spike start')
    ax.set_title(title)
    if window_ms is not None:
        ax.axvline(window_ms, color='red', linestyle='--')
    fig.tight_layout()
    out_path = os.path.join(charts_dir, f'{base}_sse_timeline.png')
    fig.savefig(out_path, dpi=150)
    plt.close(fig)
    return out_path


def throughput_curve(base: str, out_dir: str, concurrencies: List[int], requests_per_stage: List[int], bucket_duration_s: int, title: str) -> Optional[str]:
    if not HAS_MATPLOTLIB:
        return None
    charts_dir = ensure_out_dir(out_dir)
    rps = [round(reqs / float(bucket_duration_s), 2) for reqs in requests_per_stage]
    fig, ax = plt.subplots(figsize=(10, 4.5))
    ax.plot(concurrencies, rps, marker='o', linewidth=2)
    ax.set_xlabel('Concurrency (VUs)')
    ax.set_ylabel('Achieved RPS')
    ax.set_title(title)
    # mark peak
    peak_idx = int(rps.index(max(rps))) if rps else 0
    ax.scatter([concurrencies[peak_idx]], [rps[peak_idx]], marker='*', s=150, color='gold')
    fig.tight_layout()
    out_path = os.path.join(charts_dir, f'{base}_throughput_curve.png')
    fig.savefig(out_path, dpi=150)
    plt.close(fig)
    return out_path


def latency_stair_multi_line(base: str, out_dir: str, concurrencies: List[int], p50: List[float], p95: List[float], p99: List[float], title: str, vline_at: Optional[int] = None, ref_lines: Optional[List[int]] = None) -> Optional[str]:
    if not HAS_MATPLOTLIB:
        return None
    charts_dir = ensure_out_dir(out_dir)
    fig, ax = plt.subplots(figsize=(10, 4.5))
    ax.plot(concurrencies, p50, label='p50', linewidth=1.5)
    ax.plot(concurrencies, p95, label='p95', linewidth=2)
    ax.plot(concurrencies, p99, label='p99', linewidth=2, linestyle='--')
    ax.set_xlabel('Concurrency (VUs)')
    ax.set_ylabel('Latency (ms)')
    ax.set_title(title)
    if vline_at:
        ax.axvline(vline_at, color='gray', linestyle='--')
    if ref_lines:
        for rl in ref_lines:
            ax.axhline(rl, color='red', linestyle='--')
    ax.set_xscale('linear')
    ax.grid(True, alpha=0.25)
    ax.legend()
    out_path = os.path.join(charts_dir, f'{base}_latency_stair.png')
    fig.tight_layout()
    fig.savefig(out_path, dpi=150)
    plt.close(fig)
    return out_path


def error_rate_bar(base: str, out_dir: str, concurrencies: List[int], error_rates: List[float], pass_threshold: float = 5.0) -> Optional[str]:
    if not HAS_MATPLOTLIB:
        return None
    charts_dir = ensure_out_dir(out_dir)
    fig, ax = plt.subplots(figsize=(10, 4.5))
    colors = ['green' if e == 0 else ('red' if e >= pass_threshold else 'orange') for e in error_rates]
    ax.bar(concurrencies, error_rates, color=colors)
    ax.set_xlabel('Concurrency (VUs)')
    ax.set_ylabel('Error rate (%)')
    ax.set_title('Error Rate vs Concurrency')
    ax.axhline(pass_threshold, color='red', linestyle='--')
    fig.tight_layout()
    out_path = os.path.join(charts_dir, f'{base}_error_rate.png')
    fig.savefig(out_path, dpi=150)
    plt.close(fig)
    return out_path
