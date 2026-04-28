#!/usr/bin/env bash
# scripts/run_frontend_tests.sh
# Run all Playwright frontend performance tests (T10–T13) sequentially.
# Must be run from the performance-tests/ directory.
#
# Usage:
#   cd /home/mozart/SEN-202-project/performance-tests
#   bash scripts/run_frontend_tests.sh
#
# Optional env vars:
#   SKIP_SOAK=1   — skip T10 (12 min soak test)
#   SKIP_STRESS=1 — skip T12 stress test
#   SKIP_SPIKE=1  — skip T13 spike test
#   PYTHON        — path to python3 interpreter (default: auto-detect)

set -euo pipefail

# ── Detect Python ─────────────────────────────────────────────────────────────
if [[ -n "${PYTHON:-}" ]]; then
  PYTHON3="${PYTHON}"
elif command -v /home/mozart/miniconda3/bin/python3 &>/dev/null; then
  PYTHON3="/home/mozart/miniconda3/bin/python3"
elif command -v python3 &>/dev/null; then
  PYTHON3="python3"
else
  echo "ERROR: python3 not found. Set PYTHON env var." >&2
  exit 1
fi

SKIP_SOAK="${SKIP_SOAK:-0}"
SKIP_STRESS="${SKIP_STRESS:-0}"
SKIP_SPIKE="${SKIP_SPIKE:-0}"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PERF_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
SUM_DIR="${PERF_ROOT}/results/summaries"
LOG_DIR="${PERF_ROOT}/results/logs"
mkdir -p "${SUM_DIR}" "${LOG_DIR}"

# ── Logging (tee to file + terminal) ─────────────────────────────────────────
RUN_TS="$(date +%Y%m%d_%H%M%S)"
LOG_FILE="${LOG_DIR}/frontend_${RUN_TS}.log"
exec > >(tee "${LOG_FILE}") 2>&1

echo "=================================================================="
echo "SEN-202 Frontend Performance Test Suite (Playwright)"
echo "Frontend URL: ${FRONTEND_URL:-http://localhost:8081}"
echo "Python:       ${PYTHON3}"
echo "Results dir:  ${SUM_DIR}"
echo "Log file    : ${LOG_FILE}"
echo "=================================================================="

# ── Pre-flight check ──────────────────────────────────────────────────────────
if ! "${PYTHON3}" -c "import playwright" &>/dev/null; then
  echo "ERROR: Playwright Python package not found." >&2
  echo "  Install with: ${PYTHON3} -m pip install playwright==1.58.0" >&2
  exit 1
fi

if ! curl -sf "${FRONTEND_URL:-http://localhost:8081}/" | grep -q 'html\|angular\|app' 2>/dev/null; then
  echo "WARNING: Frontend at ${FRONTEND_URL:-http://localhost:8081} may not be running."
  echo "         Continuing anyway — Playwright tests will fail clearly if it is down."
fi

# ── Helper: run one Python test ────────────────────────────────────────────────
FAILED_TESTS=()

run_playwright() {
  local label="$1"
  local py_path="$2"

  echo ""
  echo "── ${label} ────────────────────────────────────────────────────────────"
  echo "   $(date -Iseconds)"
  cd "${PERF_ROOT}"
  local exit_code=0
  "${PYTHON3}" "${py_path}" || exit_code=$?
  echo "   Exit code: ${exit_code}"
  if [[ ${exit_code} -ne 0 ]]; then
    FAILED_TESTS+=("${label}(exit=${exit_code})")
  fi
  echo "   Done: ${label}"
}

# ── Load test ─────────────────────────────────────────────────────────────────
run_playwright "t11_page_load_baseline" "playwright/tests/load/t11_page_load_baseline.py"

# ── Spike test ────────────────────────────────────────────────────────────────
if [[ "${SKIP_SPIKE}" != "1" ]]; then
  run_playwright "t13_spike" "playwright/tests/spike/t13_spike.py"
else
  echo "Skipping T13 spike test (SKIP_SPIKE=1)"
fi

# ── Stress test ───────────────────────────────────────────────────────────────
if [[ "${SKIP_STRESS}" != "1" ]]; then
  run_playwright "t12_rapid_navigation_stress" "playwright/tests/stress/t12_rapid_navigation_stress.py"
else
  echo "Skipping T12 stress test (SKIP_STRESS=1)"
fi

# ── Soak test (last — ~12 min) ────────────────────────────────────────────────
if [[ "${SKIP_SOAK}" != "1" ]]; then
  run_playwright "t10_sse_memory_leak" "playwright/tests/soak/t10_sse_memory_leak.py"
else
  echo "Skipping T10 soak test (SKIP_SOAK=1)"
fi

echo ""
echo "=================================================================="
echo "Frontend tests complete."
if [[ ${#FAILED_TESTS[@]} -gt 0 ]]; then
  echo "Tests with non-zero exit: ${FAILED_TESTS[*]}"
else
  echo "All tests exited cleanly."
fi
echo "Summaries:"
ls -1t "${SUM_DIR}"/*.json 2>/dev/null | head -20 || echo "(none)"

echo "Generating graphs for frontend summaries..."
"${PYTHON3}" "${SCRIPT_DIR}/generate_graphs.py" || true

echo "=================================================================="
