#!/usr/bin/env bash
# scripts/run_backend_tests.sh
# Run all k6 backend performance tests (T1–T9) in the recommended order.
# Must be run from the performance-tests/ directory.
#
# Usage:
#   cd /home/mozart/SEN-202-project/performance-tests
#   bash scripts/run_backend_tests.sh
#
# Optional env vars:
#   CLIENT_SECRET    — defaults to demo-client-secret-2024
#   SKIP_SOAK=1      — skip T8 (15 min soak test)
#   SKIP_STRESS=1    — skip T7 and T9a-T9e stress tests
#   SKIP_SPIKE=1     — skip T4 spike test

set -euo pipefail

# ── Defaults ─────────────────────────────────────────────────────────────────
CLIENT_SECRET="${CLIENT_SECRET:-demo-client-secret-2024}"
SKIP_SOAK="${SKIP_SOAK:-0}"
SKIP_STRESS="${SKIP_STRESS:-0}"
SKIP_SPIKE="${SKIP_SPIKE:-0}"

# ── Directories ───────────────────────────────────────────────────────────────
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PERF_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
RAW_DIR="${PERF_ROOT}/results/raw"
SUM_DIR="${PERF_ROOT}/results/summaries"
LOG_DIR="${PERF_ROOT}/results/logs"
CPU_DIR="${PERF_ROOT}/results/cpu"

# k6 handleSummary in test files writes to a relative path like
# results/summaries/*.json. Force cwd to PERF_ROOT so these writes succeed
# even when this script is launched from another directory.
cd "${PERF_ROOT}"

mkdir -p "${RAW_DIR}" "${SUM_DIR}" "${LOG_DIR}" "${CPU_DIR}"

# ── Logging (tee to file + terminal) ─────────────────────────────────────────
RUN_TS="$(date +%Y%m%d_%H%M%S)"
LOG_FILE="${LOG_DIR}/backend_${RUN_TS}.log"
exec > >(tee "${LOG_FILE}") 2>&1

echo "=================================================================="
echo "SEN-202 Backend Performance Test Suite (k6)"
echo "API base URL : ${BASE_URL:-http://localhost:8080}"
echo "Results raw  : ${RAW_DIR}"
echo "Results sums : ${SUM_DIR}"
echo "Results CPU  : ${CPU_DIR}"
echo "Log file     : ${LOG_FILE}"
echo "=================================================================="

# ── Pre-flight check ──────────────────────────────────────────────────────────
if ! command -v k6 &>/dev/null; then
  echo "ERROR: k6 not found. Install with: sudo apt install k6" >&2
  exit 1
fi

if ! curl -sf "${BASE_URL:-http://localhost:8080}/healthz" | grep -q '"status":"ok"'; then
  echo "ERROR: API healthcheck failed. Is Docker running?" >&2
  echo "  Try: cd /home/mozart/SEN-202-project && docker compose up -d" >&2
  exit 1
fi
echo "API health OK."

# ── Helper: run one k6 test ───────────────────────────────────────────────────
# k6 exits 99 when a threshold is crossed — that is a valid test result, not
# a script error. We capture the exit code, report it, and continue.
FAILED_TESTS=()

run_k6() {
  local label="$1"
  local js_path="$2"
  local ts
  ts="$(date +%Y%m%d_%H%M%S)"
  local raw_file="${RAW_DIR}/${label}_${ts}.ndjson"
  local cpu_file="${CPU_DIR}/${label}_${ts}_cpu.csv"
  local cpu_sampler_pid=""
  local host_cpu_threads
  host_cpu_threads="$(nproc 2>/dev/null || echo 1)"

  echo ""
  echo "── ${label} ────────────────────────────────────────────────────────────"
  echo "   $(date -Iseconds)"

  # Capture docker CPU usage during stress tests to correlate latency vs load.
  if [[ "${label}" == t7_* || "${label}" == t9* ]]; then
    echo "epoch_s,container,cpu_pct_raw,cpu_pct_all_threads,host_cpu_threads" > "${cpu_file}"
    (
      while true; do
        docker stats --no-stream --format '{{.Name}},{{.CPUPerc}}' 2>/dev/null \
          | while IFS=',' read -r cname cpu; do
              [[ -z "${cname}" ]] && continue
              cpu_clean="${cpu%%%}"
              cpu_all_threads="$(awk -v c="${cpu_clean}" -v n="${host_cpu_threads}" 'BEGIN { if (n <= 0) n = 1; printf "%.4f", c / n }')"
              echo "$(date +%s),${cname},${cpu_clean},${cpu_all_threads},${host_cpu_threads}" >> "${cpu_file}"
            done
        sleep 1
      done
    ) &
    cpu_sampler_pid=$!
    echo "   CPU sampling → ${cpu_file}"
  fi

  local exit_code=0
  k6 run \
    --env CLIENT_SECRET="${CLIENT_SECRET}" \
    --summary-trend-stats 'avg,min,med,max,p(90),p(95),p(99)' \
    --out "json=${raw_file}" \
    "${PERF_ROOT}/${js_path}" || exit_code=$?

  if [[ -n "${cpu_sampler_pid}" ]]; then
    kill "${cpu_sampler_pid}" >/dev/null 2>&1 || true
    wait "${cpu_sampler_pid}" 2>/dev/null || true
  fi

  echo "   Raw output → ${raw_file}"
  echo "   Exit code  : ${exit_code}$([ ${exit_code} -eq 99 ] && echo ' (threshold crossed)' || true)"
  if [[ -f "${cpu_file}" ]]; then
    python3 "${SCRIPT_DIR}/summarise.py" "${raw_file}" --cpu-file "${cpu_file}" || true
  else
    python3 "${SCRIPT_DIR}/summarise.py" "${raw_file}" || true
  fi
  if [[ ${exit_code} -ne 0 ]]; then
    FAILED_TESTS+=("${label}(exit=${exit_code})")
  fi
}

# ── Load tests (safe, run first) ──────────────────────────────────────────────
run_k6 "t1_health_baseline"  "k6/tests/load/t1_health_baseline.js"
run_k6 "t2_ttt_browse_load"  "k6/tests/load/t2_ttt_browse_load.js"
run_k6 "t3_gwr_game_load"    "k6/tests/load/t3_gwr_game_load.js"
run_k6 "t5_mixed_workload"   "k6/tests/load/t5_mixed_workload.js"
run_k6 "t6_sse_connections"  "k6/tests/load/t6_sse_connections.js"

# ── Spike test ────────────────────────────────────────────────────────────────
if [[ "${SKIP_SPIKE}" != "1" ]]; then
  run_k6 "t4_simultaneous_spike" "k6/tests/spike/t4_simultaneous_spike.js"
else
  echo "Skipping T4 spike test (SKIP_SPIKE=1)"
fi

# ── Stress tests (higher load) ────────────────────────────────────────────────
if [[ "${SKIP_STRESS}" != "1" ]]; then
  run_k6 "t7_write_stress"       "k6/tests/stress/t7_write_stress.js"
  run_k6 "t9a_ttt_list_stress"   "k6/tests/stress/t9a_ttt_list_stress.js"
  run_k6 "t9b_ttt_detail_stress" "k6/tests/stress/t9b_ttt_detail_stress.js"
  run_k6 "t9c_gwr_session_stress" "k6/tests/stress/t9c_gwr_session_stress.js"
  run_k6 "t9d_leaderboard_stress" "k6/tests/stress/t9d_leaderboard_stress.js"
  run_k6 "t9e_gwr_submit_stress"  "k6/tests/stress/t9e_gwr_submit_stress.js"
else
  echo "Skipping T7 + T9a-T9e stress tests (SKIP_STRESS=1)"
fi

# ── Soak test (last — 15 min) ─────────────────────────────────────────────────
if [[ "${SKIP_SOAK}" != "1" ]]; then
  run_k6 "t8_soak" "k6/tests/soak/t8_soak.js"
else
  echo "Skipping T8 soak test (SKIP_SOAK=1)"
fi

echo ""
echo "=================================================================="
echo "Backend tests complete."
if [[ ${#FAILED_TESTS[@]} -gt 0 ]]; then
  echo "Tests with non-zero exit: ${FAILED_TESTS[*]}"
else
  echo "All tests exited cleanly."
fi
echo "Summaries:"
ls -1t "${SUM_DIR}"/*.json 2>/dev/null | head -20 || echo "(none)"

echo "Generating graphs for backend summaries..."
python3 "${SCRIPT_DIR}/generate_graphs.py" || true

echo "=================================================================="
