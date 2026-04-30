#!/usr/bin/env python3
"""
scripts/summarise.py — Post-processor for k6 NDJSON raw output files.

Usage:
  python3 scripts/summarise.py results/raw/t1_health_baseline_20250101_120000.ndjson

  # Or process all files:
  python3 scripts/summarise.py results/raw/

What it does:
  1. Reads k6 NDJSON (one JSON object per line).
  2. Filters Point records for `http_req_duration` metric.
  3. Groups by endpoint tag (data.tags.name) and 30-second time bucket.
  4. Computes p50/p75/p95/p99/min/max/mean per bucket per endpoint.
  5. Writes a timeseries JSON to results/summaries/<base>_timeseries.json.
  6. For soak tests (T8): computes early vs late p95 slope and appends to report.
"""

import argparse
import csv
import json
import os
import sys
import glob
import statistics
from datetime import datetime, timezone
from collections import defaultdict
from typing import List, Dict, Any, Optional

try:
    import matplotlib
    matplotlib.use('Agg')
    import matplotlib.pyplot as plt
    HAS_MATPLOTLIB = True
except Exception:
    HAS_MATPLOTLIB = False


BUCKET_SIZE_S = 30  # seconds per time bucket


STRESS_STAGE_TARGETS = {
    't7_write_stress': [5, 10, 20, 30, 40, 50, 75, 100],
    't9a_ttt_list_stress': [10, 20, 30, 50, 75, 100],
    't9b_ttt_detail_stress': [10, 20, 30, 50, 75, 100],
    't9c_gwr_session_stress': [10, 20, 30, 40, 50, 75, 100],
    't9d_leaderboard_stress': [10, 20, 30, 50, 75, 100],
    't9e_gwr_submit_stress': [5, 10, 15, 20, 25, 30, 35, 40, 50, 75, 100],
}


def infer_stage_targets(test_name: str) -> Optional[List[int]]:
    for prefix, targets in STRESS_STAGE_TARGETS.items():
        if test_name.startswith(prefix + '_') or test_name == prefix:
            return targets
    return None


def percentile(data: List[float], p: float) -> float:
    if not data:
        return 0.0
    sorted_data = sorted(data)
    _idx = max(0, int(len(sorted_data) * p / 100) - 1)
    # Linear interpolation for more accurate percentiles
    exact_idx = len(sorted_data) * p / 100 - 1
    lo = max(0, int(exact_idx))
    hi = min(len(sorted_data) - 1, lo + 1)
    frac = exact_idx - lo
    return sorted_data[lo] + frac * (sorted_data[hi] - sorted_data[lo])


def bucket_stats(values: List[float]) -> Dict[str, float]:
    if not values:
        return {}
    return {
        'count': len(values),
        'p50': round(percentile(values, 50), 2),
        'p75': round(percentile(values, 75), 2),
        'p95': round(percentile(values, 95), 2),
        'p99': round(percentile(values, 99), 2),
        'min': round(min(values), 2),
        'max': round(max(values), 2),
        'mean': round(statistics.mean(values), 2),
    }


def overall_stats(values: List[float], label: str) -> Dict[str, Any]:
    if not values:
        return {'label': label, 'count': 0}
    return {
        'label': label,
        'count': len(values),
        'p50': round(percentile(values, 50), 2),
        'p75': round(percentile(values, 75), 2),
        'p95': round(percentile(values, 95), 2),
        'p99': round(percentile(values, 99), 2),
        'min': round(min(values), 2),
        'max': round(max(values), 2),
        'mean': round(statistics.mean(values), 2),
    }


def load_cpu_series(cpu_file: str, global_start_epoch: float, duration_s: float) -> Optional[Dict[str, Any]]:
    if not cpu_file or not os.path.isfile(cpu_file):
        return None

    per_epoch = defaultdict(lambda: {'total': 0.0, 'api': 0.0})
    sample_count = 0

    with open(cpu_file, 'r') as f:
        reader = csv.DictReader(f)
        for row in reader:
            try:
                epoch_s = int(float(row.get('epoch_s', '0')))
                container = (row.get('container') or '').lower()
                host_threads = int(float(row.get('host_cpu_threads', '0') or 0))
                raw_cpu_pct = float(row.get('cpu_pct_raw', row.get('cpu_pct', '0')) or 0)
                norm_cpu_pct = row.get('cpu_pct_all_threads')
                if norm_cpu_pct is None or norm_cpu_pct == '':
                    denom = host_threads if host_threads > 0 else 1
                    cpu_pct = raw_cpu_pct / denom
                else:
                    cpu_pct = float(norm_cpu_pct)
            except Exception:
                continue

            elapsed_s = epoch_s - global_start_epoch
            if elapsed_s < 0 or elapsed_s > duration_s + BUCKET_SIZE_S:
                continue

            per_epoch[epoch_s]['total'] += cpu_pct
            if 'api' in container:
                per_epoch[epoch_s]['api'] += cpu_pct
            sample_count += 1

    if not per_epoch:
        return None

    points = []
    api_vals = []
    total_vals = []
    for epoch_s in sorted(per_epoch.keys()):
        elapsed_s = round(epoch_s - global_start_epoch, 3)
        api_cpu = round(per_epoch[epoch_s]['api'], 2)
        total_cpu = round(per_epoch[epoch_s]['total'], 2)
        points.append({
            'epoch_s': epoch_s,
            'elapsed_s': elapsed_s,
            'api_cpu_pct': api_cpu,
            'total_cpu_pct': total_cpu,
        })
        api_vals.append(api_cpu)
        total_vals.append(total_cpu)

    return {
        'cpu_file': cpu_file,
        'sample_rows_read': sample_count,
        'samples': len(points),
        'api_avg_pct': round(statistics.mean(api_vals), 2) if api_vals else None,
        'api_max_pct': round(max(api_vals), 2) if api_vals else None,
        'total_avg_pct': round(statistics.mean(total_vals), 2) if total_vals else None,
        'total_max_pct': round(max(total_vals), 2) if total_vals else None,
        'timeseries': points,
    }


def cpu_by_stage(cpu_series: Dict[str, Any], stage_targets: List[int]) -> List[Dict[str, Any]]:
    if not cpu_series or not cpu_series.get('timeseries'):
        return []

    buckets = defaultdict(lambda: {'api': [], 'total': []})
    for p in cpu_series['timeseries']:
        idx = int(p['elapsed_s'] // BUCKET_SIZE_S)
        buckets[idx]['api'].append(p['api_cpu_pct'])
        buckets[idx]['total'].append(p['total_cpu_pct'])

    out = []
    for idx, target in enumerate(stage_targets):
        vals = buckets.get(idx)
        if not vals:
            continue
        api_vals = vals['api']
        total_vals = vals['total']
        out.append({
            'stage_index': idx,
            'concurrency': target,
            'api_cpu_avg_pct': round(statistics.mean(api_vals), 2) if api_vals else None,
            'api_cpu_max_pct': round(max(api_vals), 2) if api_vals else None,
            'total_cpu_avg_pct': round(statistics.mean(total_vals), 2) if total_vals else None,
            'total_cpu_max_pct': round(max(total_vals), 2) if total_vals else None,
        })
    return out


def plot_stair_graphs(base: str,
                      out_dir: str,
                      overall_timeseries: List[Dict[str, Any]],
                      cpu_series: Optional[Dict[str, Any]],
                      latency_stair: List[Dict[str, Any]],
                      cpu_stair: List[Dict[str, Any]]) -> Dict[str, str]:
    if not HAS_MATPLOTLIB:
        return {}

    plots_dir = os.path.join(out_dir, '..', 'plots')
    os.makedirs(plots_dir, exist_ok=True)
    out = {}

    if overall_timeseries:
        xs = [x['bucket_start_s'] for x in overall_timeseries]
        p95 = [x['stats'].get('p95') for x in overall_timeseries]
        p99 = [x['stats'].get('p99') for x in overall_timeseries]
        avg = [x['stats'].get('mean') for x in overall_timeseries]

        plt.figure(figsize=(9, 5))
        plt.plot(xs, avg, label='avg latency (ms)', linewidth=1.8)
        plt.plot(xs, p95, label='p95 latency (ms)', linewidth=2)
        plt.plot(xs, p99, label='p99 latency (ms)', linewidth=2, linestyle='--')
        plt.xlabel('Elapsed time (s)')
        plt.ylabel('Latency (ms)')
        plt.title('Latency Over Time')
        plt.grid(True, alpha=0.3)
        plt.legend()
        plt.tight_layout()
        lat_time_path = os.path.join(plots_dir, f'{base}_latency_over_time.png')
        plt.savefig(lat_time_path)
        plt.close()
        out['latency_over_time'] = lat_time_path

    if cpu_series and cpu_series.get('timeseries'):
        xs = [x['elapsed_s'] for x in cpu_series['timeseries']]
        api = [x.get('api_cpu_pct') for x in cpu_series['timeseries']]
        total = [x.get('total_cpu_pct') for x in cpu_series['timeseries']]

        plt.figure(figsize=(9, 5))
        plt.plot(xs, api, label='API CPU (% of all host CPU threads)', linewidth=2)
        plt.plot(xs, total, label='Total containers CPU (% of all host CPU threads)', linewidth=1.8, linestyle='--')
        plt.xlabel('Elapsed time (s)')
        plt.ylabel('CPU usage (%)')
        plt.title('CPU Usage Over Time')
        plt.grid(True, alpha=0.3)
        plt.legend()
        plt.tight_layout()
        cpu_time_path = os.path.join(plots_dir, f'{base}_cpu_over_time.png')
        plt.savefig(cpu_time_path)
        plt.close()
        out['cpu_over_time'] = cpu_time_path

    if latency_stair:
        xs = [x['concurrency'] for x in latency_stair]
        p95 = [x.get('p95_ms') for x in latency_stair]
        p99 = [x.get('p99_ms') for x in latency_stair]

        plt.figure(figsize=(9, 5))
        plt.step(xs, p95, where='post', label='p95 latency (ms)', linewidth=2)
        plt.step(xs, p99, where='post', label='p99 latency (ms)', linewidth=2, linestyle='--')
        plt.xlabel('Concurrent requests (VUs)')
        plt.ylabel('Latency (ms)')
        plt.title('Latency vs Concurrent Requests (Stress Staircase)')
        plt.grid(True, alpha=0.3)
        plt.legend()
        plt.tight_layout()
        lat_path = os.path.join(plots_dir, f'{base}_latency_vs_concurrency.png')
        plt.savefig(lat_path)
        plt.close()
        out['latency_vs_concurrency'] = lat_path

    if cpu_stair:
        xs = [x['concurrency'] for x in cpu_stair]
        api_avg = [x.get('api_cpu_avg_pct') for x in cpu_stair]
        total_avg = [x.get('total_cpu_avg_pct') for x in cpu_stair]

        plt.figure(figsize=(9, 5))
        plt.step(xs, api_avg, where='post', label='API CPU avg (%)', linewidth=2)
        plt.step(xs, total_avg, where='post', label='Total containers CPU avg (%)', linewidth=2, linestyle='--')
        plt.xlabel('Concurrent requests (VUs)')
        plt.ylabel('CPU usage (%)')
        plt.title('CPU Usage vs Concurrent Requests (Stress Staircase)')
        plt.grid(True, alpha=0.3)
        plt.legend()
        plt.tight_layout()
        cpu_path = os.path.join(plots_dir, f'{base}_cpu_vs_concurrency.png')
        plt.savefig(cpu_path)
        plt.close()
        out['cpu_vs_concurrency'] = cpu_path

    return out


def compute_slope(timeseries_entries: List[Dict]) -> Optional[float]:
    """
    Compute linear regression slope of p95 values over time buckets.
    Used to detect performance degradation in soak tests (T8).
    Returns ms/minute slope (positive = degrading, negative = improving).
    """
    if len(timeseries_entries) < 3:
        return None
    xs = [e['bucket_start_s'] / 60.0 for e in timeseries_entries]  # minutes
    ys = [e['stats']['p95'] for e in timeseries_entries if e['stats']]
    if len(xs) != len(ys) or len(xs) < 2:
        return None
    n = len(xs)
    mean_x = statistics.mean(xs)
    mean_y = statistics.mean(ys)
    numerator = sum((xs[i] - mean_x) * (ys[i] - mean_y) for i in range(n))
    denominator = sum((xs[i] - mean_x) ** 2 for i in range(n))
    if denominator == 0:
        return 0.0
    return round(numerator / denominator, 4)  # ms/minute


def process_ndjson(filepath: str, cpu_file: Optional[str] = None, retain_raw: bool = False, raw_first_n: int = 50) -> Dict[str, Any]:
    """Parse one k6 NDJSON file and return the timeseries report dict."""
    basename = os.path.basename(filepath)
    test_name = basename.rsplit('.', 1)[0]  # strip .ndjson

    # endpoint_name → list of (timestamp_s, duration_ms) tuples
    raw: Dict[str, List] = defaultdict(list)
    total_lines = 0
    skipped = 0

    print(f'[summarise] Reading {filepath}...')
    with open(filepath, 'r') as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            total_lines += 1
            try:
                obj = json.loads(line)
            except json.JSONDecodeError:
                skipped += 1
                continue

            # k6 NDJSON format: {"type":"Point","metric":"http_req_duration","data":{...}}
            if obj.get('type') != 'Point':
                continue
            if obj.get('metric') != 'http_req_duration':
                continue

            data = obj.get('data', {})
            ts_str = data.get('time')  # RFC3339 with nanoseconds
            tags = data.get('tags', {})
            value = data.get('value')

            if ts_str is None or value is None:
                skipped += 1
                continue

            # Parse timestamp
            try:
                # k6 timestamps: 2025-01-01T12:00:00.123456789Z
                # fromisoformat can't handle nanoseconds — truncate to microseconds
                ts_str_trunc = ts_str[:26].rstrip('Z') + '+00:00'
                ts = datetime.fromisoformat(ts_str_trunc)
                ts_s = ts.timestamp()
            except Exception:
                skipped += 1
                continue

            endpoint = tags.get('name', tags.get('url', 'unknown'))
            raw[endpoint].append((ts_s, float(value)))

    if not raw:
        return {
            'test_name': test_name,
            'file': filepath,
            'error': 'No http_req_duration Point records found',
            'lines_read': total_lines,
        }

    # Find global start time (min timestamp across all endpoints)
    global_start = min(ts for pairs in raw.values() for ts, _ in pairs)

    # Build timeseries per endpoint
    endpoint_reports = {}
    all_values_combined = []
    overall_buckets: Dict[int, List[float]] = defaultdict(list)

    for endpoint, pairs in sorted(raw.items()):
        # Group by 30-second bucket (relative to test start)
        buckets: Dict[int, List[float]] = defaultdict(list)
        all_endpoint_vals = []

        for ts_s, duration_ms in pairs:
            elapsed_s = ts_s - global_start
            bucket_idx = int(elapsed_s // BUCKET_SIZE_S)
            buckets[bucket_idx].append(duration_ms)
            overall_buckets[bucket_idx].append(duration_ms)
            all_endpoint_vals.append(duration_ms)
            all_values_combined.append(duration_ms)

        timeseries = []
        for bucket_idx in sorted(buckets.keys()):
            vals = buckets[bucket_idx]
            timeseries.append({
                'bucket_start_s': bucket_idx * BUCKET_SIZE_S,
                'bucket_end_s': (bucket_idx + 1) * BUCKET_SIZE_S,
                'stats': bucket_stats(vals),
            })

        # Compute slope (for soak test degradation analysis)
        slope = compute_slope(timeseries)

        # Early vs late comparison (first 33% vs last 33% of buckets)
        n_buckets = len(timeseries)
        early_cutoff = max(1, n_buckets // 3)
        late_cutoff = n_buckets - early_cutoff
        early_vals = [v for b in timeseries[:early_cutoff] for v in buckets[b['bucket_start_s'] // BUCKET_SIZE_S]]
        late_vals = [v for b in timeseries[late_cutoff:] for v in buckets[b['bucket_start_s'] // BUCKET_SIZE_S]]

        endpoint_reports[endpoint] = {
            'overall': overall_stats(all_endpoint_vals, endpoint),
            'slope_p95_ms_per_min': slope,
            'early_p95_ms': round(percentile(early_vals, 95), 2) if early_vals else None,
            'late_p95_ms': round(percentile(late_vals, 95), 2) if late_vals else None,
            'timeseries': timeseries,
        }

        # Optionally retain a small raw sample array for request-level charts
        if retain_raw:
            first_n = int(raw_first_n or 50)
            sample_list = []
            for i, (ts_s, duration_ms) in enumerate(pairs[:first_n]):
                sample_list.append({
                    'index': i + 1,
                    'ts_s': round(ts_s, 6),
                    'duration_ms': round(duration_ms, 3),
                    'end_ts_s': round(ts_s + (duration_ms / 1000.0), 6),
                })
            endpoint_reports[endpoint]['raw_first_n'] = sample_list

    # Overall stats across all endpoints
    total_overall = overall_stats(all_values_combined, 'all_endpoints')

    overall_timeseries = []
    for bucket_idx in sorted(overall_buckets.keys()):
        overall_timeseries.append({
            'bucket_start_s': bucket_idx * BUCKET_SIZE_S,
            'bucket_end_s': (bucket_idx + 1) * BUCKET_SIZE_S,
            'stats': bucket_stats(overall_buckets[bucket_idx]),
        })

    test_duration_s = max(ts for pairs in raw.values() for ts, _ in pairs) - global_start
    stage_targets = infer_stage_targets(test_name)
    latency_stair = []
    if stage_targets:
        for idx, concurrency in enumerate(stage_targets):
            vals = overall_buckets.get(idx)
            if not vals:
                continue
            stats = bucket_stats(vals)
            latency_stair.append({
                'stage_index': idx,
                'concurrency': concurrency,
                'p50_ms': stats.get('p50'),
                'p95_ms': stats.get('p95'),
                'p99_ms': stats.get('p99'),
                'avg_ms': stats.get('mean'),
                'requests': stats.get('count'),
            })

    cpu_series = load_cpu_series(cpu_file, global_start, test_duration_s)
    cpu_stair = cpu_by_stage(cpu_series, stage_targets) if stage_targets and cpu_series else []

    report = {
        'test_name': test_name,
        'source_file': filepath,
        'processed_at': datetime.now(timezone.utc).isoformat(),
        'lines_read': total_lines,
        'lines_skipped': skipped,
        'global_start_epoch': global_start,
        'test_duration_s': test_duration_s,
        'bucket_size_s': BUCKET_SIZE_S,
        'total_requests': len(all_values_combined),
        'overall_all_endpoints': total_overall,
        'overall_timeseries': overall_timeseries,
        'endpoints': endpoint_reports,
    }

    if retain_raw:
        report['raw_retained'] = True
        report['raw_first_n'] = int(raw_first_n or 50)

    if stage_targets:
        report['stress_staircase'] = {
            'target_concurrency': stage_targets,
            'latency_by_concurrency': latency_stair,
        }
    if cpu_series:
        report['cpu_usage'] = cpu_series
    if cpu_stair:
        report.setdefault('stress_staircase', {})['cpu_by_concurrency'] = cpu_stair

    return report


def process_file(filepath: str, out_dir: str, cpu_file: Optional[str] = None, retain_raw: bool = False, raw_first_n: int = 50) -> str:
    """Process one NDJSON file, write timeseries JSON, return output path."""
    report = process_ndjson(filepath, cpu_file=cpu_file, retain_raw=retain_raw, raw_first_n=raw_first_n)
    base = os.path.basename(filepath).rsplit('.', 1)[0]

    staircase = report.get('stress_staircase', {})
    overall_timeseries = report.get('overall_timeseries', [])
    cpu_series = report.get('cpu_usage')
    latency_stair = staircase.get('latency_by_concurrency', [])
    cpu_stair = staircase.get('cpu_by_concurrency', [])
    graphs = plot_stair_graphs(base, out_dir, overall_timeseries, cpu_series, latency_stair, cpu_stair)
    if graphs:
        report['graphs'] = graphs
    elif report.get('stress_staircase') and not HAS_MATPLOTLIB:
        report['graph_warning'] = 'matplotlib not installed; graph images were not generated'

    out_path = os.path.join(out_dir, f'{base}_timeseries.json')
    with open(out_path, 'w') as f:
        json.dump(report, f, indent=2)
    print(f'[summarise] Written → {out_path}')
    return out_path


def main():
    parser = argparse.ArgumentParser(description='Summarise k6 NDJSON and optionally attach CPU + graphs.')
    parser.add_argument('target', help='NDJSON file or directory of NDJSON files')
    parser.add_argument('--cpu-file', dest='cpu_file', default=None,
                        help='Optional CSV file from docker CPU sampler (single-file mode only)')
    parser.add_argument('--charts', dest='charts', action='store_true', default=False,
                        help='Include small raw arrays for charts (first N samples per endpoint)')
    parser.add_argument('--first-n', dest='first_n', type=int, default=50,
                        help='Number of raw samples to retain per endpoint when --charts is set (default: 50)')
    args = parser.parse_args()

    target = args.target
    out_dir = os.path.join(os.path.dirname(__file__), '..', 'results', 'summaries')
    os.makedirs(out_dir, exist_ok=True)

    if os.path.isdir(target):
        files = glob.glob(os.path.join(target, '*.ndjson'))
        if not files:
            print(f'No .ndjson files found in {target}')
            sys.exit(0)
        for f in sorted(files):
            process_file(f, out_dir, retain_raw=args.charts, raw_first_n=args.first_n)
    elif os.path.isfile(target):
        process_file(target, out_dir, cpu_file=args.cpu_file, retain_raw=args.charts, raw_first_n=args.first_n)
    else:
        print(f'Error: {target} is not a file or directory')
        sys.exit(1)


if __name__ == '__main__':
    main()
