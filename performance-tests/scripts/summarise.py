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

import json
import os
import sys
import glob
import statistics
from datetime import datetime, timezone
from collections import defaultdict
from typing import List, Dict, Any, Optional


BUCKET_SIZE_S = 30  # seconds per time bucket


def percentile(data: List[float], p: float) -> float:
    if not data:
        return 0.0
    sorted_data = sorted(data)
    idx = max(0, int(len(sorted_data) * p / 100) - 1)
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


def process_ndjson(filepath: str) -> Dict[str, Any]:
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

    for endpoint, pairs in sorted(raw.items()):
        # Group by 30-second bucket (relative to test start)
        buckets: Dict[int, List[float]] = defaultdict(list)
        all_endpoint_vals = []

        for ts_s, duration_ms in pairs:
            elapsed_s = ts_s - global_start
            bucket_idx = int(elapsed_s // BUCKET_SIZE_S)
            buckets[bucket_idx].append(duration_ms)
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

    # Overall stats across all endpoints
    total_overall = overall_stats(all_values_combined, 'all_endpoints')

    report = {
        'test_name': test_name,
        'source_file': filepath,
        'processed_at': datetime.now(timezone.utc).isoformat(),
        'lines_read': total_lines,
        'lines_skipped': skipped,
        'global_start_epoch': global_start,
        'test_duration_s': max(ts for pairs in raw.values() for ts, _ in pairs) - global_start,
        'bucket_size_s': BUCKET_SIZE_S,
        'total_requests': len(all_values_combined),
        'overall_all_endpoints': total_overall,
        'endpoints': endpoint_reports,
    }

    return report


def process_file(filepath: str, out_dir: str) -> str:
    """Process one NDJSON file, write timeseries JSON, return output path."""
    report = process_ndjson(filepath)
    base = os.path.basename(filepath).rsplit('.', 1)[0]
    out_path = os.path.join(out_dir, f'{base}_timeseries.json')
    with open(out_path, 'w') as f:
        json.dump(report, f, indent=2)
    print(f'[summarise] Written → {out_path}')
    return out_path


def main():
    if len(sys.argv) < 2:
        print('Usage: python3 summarise.py <file.ndjson|directory/>')
        sys.exit(1)

    target = sys.argv[1]
    out_dir = os.path.join(os.path.dirname(__file__), '..', 'results', 'summaries')
    os.makedirs(out_dir, exist_ok=True)

    if os.path.isdir(target):
        files = glob.glob(os.path.join(target, '*.ndjson'))
        if not files:
            print(f'No .ndjson files found in {target}')
            sys.exit(0)
        for f in sorted(files):
            process_file(f, out_dir)
    elif os.path.isfile(target):
        process_file(target, out_dir)
    else:
        print(f'Error: {target} is not a file or directory')
        sys.exit(1)


if __name__ == '__main__':
    main()
