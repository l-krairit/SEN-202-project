#!/usr/bin/env bash
# scripts/run_all.sh
# Orchestrate the complete SEN-202 performance test suite:
#   1. Run all k6 backend tests (T1–T9)
#   2. Run all Playwright frontend tests (T10–T13)
#   3. Aggregate all result summaries into a combined report
#
# Usage:
#   cd /home/mozart/SEN-202-project/performance-tests
#   bash scripts/run_all.sh
#
# Quick-run (skip long soak tests):
#   SKIP_SOAK=1 bash scripts/run_all.sh
#
# Skip individual layers:
#   SKIP_BACKEND=1  bash scripts/run_all.sh
#   SKIP_FRONTEND=1 bash scripts/run_all.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PERF_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
SUM_DIR="${PERF_ROOT}/results/summaries"
REPORT_PATH="${PERF_ROOT}/results/combined_report.json"

SKIP_BACKEND="${SKIP_BACKEND:-0}"
SKIP_FRONTEND="${SKIP_FRONTEND:-0}"

# Pass through soak/stress/spike skips to sub-scripts
export SKIP_SOAK="${SKIP_SOAK:-0}"
export SKIP_STRESS="${SKIP_STRESS:-0}"
export SKIP_SPIKE="${SKIP_SPIKE:-0}"

START_TS="$(date -Iseconds)"

echo "=================================================================="
echo "SEN-202 Performance Test Suite — Full Run"
echo "Started: ${START_TS}"
echo "  SKIP_BACKEND=${SKIP_BACKEND}"
echo "  SKIP_FRONTEND=${SKIP_FRONTEND}"
echo "  SKIP_SOAK=${SKIP_SOAK}"
echo "  SKIP_STRESS=${SKIP_STRESS}"
echo "  SKIP_SPIKE=${SKIP_SPIKE}"
echo "=================================================================="

LOG_DIR="${PERF_ROOT}/results/logs"
mkdir -p "${SUM_DIR}" "${PERF_ROOT}/results/raw" "${LOG_DIR}"

# ── Logging (tee to file + terminal) ─────────────────────────────────────────
RUN_TS="$(date +%Y%m%d_%H%M%S)"
LOG_FILE="${LOG_DIR}/run_all_${RUN_TS}.log"
exec > >(tee "${LOG_FILE}") 2>&1
echo "Master log   : ${LOG_FILE}"
echo "(sub-script logs will appear in results/logs/ separately)"

# ── 1. Backend tests ──────────────────────────────────────────────────────────
if [[ "${SKIP_BACKEND}" != "1" ]]; then
  echo ""
  echo "▶  Phase 1: Backend (k6)"
  bash "${SCRIPT_DIR}/run_backend_tests.sh"
else
  echo "Skipping backend tests (SKIP_BACKEND=1)"
fi

# ── 2. Frontend tests ─────────────────────────────────────────────────────────
if [[ "${SKIP_FRONTEND}" != "1" ]]; then
  echo ""
  echo "▶  Phase 2: Frontend (Playwright)"
  bash "${SCRIPT_DIR}/run_frontend_tests.sh"
else
  echo "Skipping frontend tests (SKIP_FRONTEND=1)"
fi

# ── 3. Aggregate combined report ──────────────────────────────────────────────
echo ""
echo "▶  Phase 3: Generating combined report..."

# Detect Python
if command -v /home/mozart/miniconda3/bin/python3 &>/dev/null; then
  PYTHON3="/home/mozart/miniconda3/bin/python3"
else
  PYTHON3="python3"
fi

# Inline Python aggregator (avoids a separate script dependency)
"${PYTHON3}" - <<'PYEOF'
import json
import os
import glob
import sys
from datetime import datetime, timezone

perf_root = os.path.abspath(os.path.join(os.path.dirname(__file__) if '__file__' in dir() else '.', '..'))
sum_dir = os.path.join(perf_root, 'results', 'summaries')
report_path = os.path.join(perf_root, 'results', 'combined_report.json')

# Exclude *_timeseries.json files — those are raw k6 bucket data from
# summarise.py and do not contain a verdict field. Only collect proper
# test summary files written by handleSummary (k6) or the Python tests.
all_files = sorted(glob.glob(os.path.join(sum_dir, '*.json')))
summary_files = [f for f in all_files if not f.endswith('_timeseries.json')]
if not summary_files:
    print('[aggregate] No summary JSON files found in', sum_dir)
    sys.exit(0)

tests = []
all_verdicts = []

for fp in summary_files:
    try:
        with open(fp) as f:
            data = json.load(f)
        verdict = data.get('verdict', 'UNKNOWN')
        all_verdicts.append(verdict)
        tests.append({
            'file': os.path.basename(fp),
            'test_name': data.get('test_name', 'unknown'),
            'verdict': verdict,
            'notes': data.get('notes', ''),
        })
    except Exception as e:
        tests.append({'file': os.path.basename(fp), 'error': str(e), 'verdict': 'ERROR'})
        all_verdicts.append('ERROR')

overall = 'PASS' if all(v == 'PASS' for v in all_verdicts) else 'FAIL'

report = {
    'suite': 'SEN-202 Performance Test Suite',
    'generated_at': datetime.now(timezone.utc).isoformat(),
    'overall_verdict': overall,
    'total_tests': len(tests),
    'passed': sum(1 for v in all_verdicts if v == 'PASS'),
    'failed': sum(1 for v in all_verdicts if v in ('FAIL', 'ERROR')),
    'tests': tests,
}

with open(report_path, 'w') as f:
    json.dump(report, f, indent=2)

print(f'[aggregate] Combined report → {report_path}')
print(f'[aggregate] Overall: {overall}  ({report["passed"]}/{report["total_tests"]} PASS)')
PYEOF

echo ""
echo "▶  Phase 4: Generating graphs for all test summaries..."
"${PYTHON3}" "${SCRIPT_DIR}/generate_graphs.py" || true

END_TS="$(date -Iseconds)"

echo ""
echo "=================================================================="
echo "All done. Started: ${START_TS} | Ended: ${END_TS}"
echo "Combined report: ${REPORT_PATH}"
echo "=================================================================="

# Print a quick verdict
if [[ -f "${REPORT_PATH}" ]]; then
  python3 - "${REPORT_PATH}" <<'PYEOF'
import json, sys
with open(sys.argv[1]) as f:
    r = json.load(f)
print(f"OVERALL: {r['overall_verdict']}  ({r['passed']}/{r['total_tests']} tests passed)")
for t in r['tests']:
    mark = '✓' if t['verdict'] == 'PASS' else '✗'
    print(f"  {mark} {t['test_name']}: {t['verdict']}")
PYEOF
fi
