#!/bin/bash
# Overnight Fuzz Testing Suite
# Run all fuzzers with corpus persistence
#
# Usage: ./scripts/overnight-fuzz.sh
# Estimated time: 6-8 hours for full suite

set -e

echo "=========================================="
echo "OVERNIGHT FUZZ TESTING SUITE"
echo "Started: $(date)"
echo "=========================================="

# Create directories
mkdir -p corpus/echidna corpus/medusa logs

# ==========================================
# 1. ECHIDNA (1M iterations each, ~2 hours)
# ==========================================
echo ""
echo "[1/4] Running Echidna Fuzz Tests..."
echo "Corpus will be saved to: corpus/echidna/"

# Score Contract
echo "  - EchidnaScoreTest (1M iterations)..."
echidna . --contract EchidnaScoreTest \
  --config echidna.yaml \
  --test-limit 1000000 \
  2>&1 | tee logs/echidna-score.log || true

# Escrow Contract
echo "  - EchidnaEscrowTest (1M iterations)..."
echidna . --contract EchidnaEscrowTest \
  --config echidna.yaml \
  --test-limit 1000000 \
  2>&1 | tee logs/echidna-escrow.log || true

# Staking Contract
echo "  - EchidnaStakingTest (1M iterations)..."
echidna . --contract EchidnaStakingTest \
  --config echidna.yaml \
  --test-limit 1000000 \
  2>&1 | tee logs/echidna-staking.log || true

# ==========================================
# 2. FOUNDRY FUZZ (100K runs each, ~1 hour)
# ==========================================
echo ""
echo "[2/4] Running Foundry Fuzz Tests..."

forge test \
  --match-path "test/foundry/*" \
  --fuzz-runs 100000 \
  -vv \
  2>&1 | tee logs/foundry-fuzz.log || true

# ==========================================
# 3. DIFFERENTIAL FUZZ (100K runs, ~1 hour)
# ==========================================
echo ""
echo "[3/4] Running Differential Fuzz Tests..."

forge test \
  --match-path "test/differential/*" \
  --fuzz-runs 100000 \
  -vv \
  2>&1 | tee logs/differential-fuzz.log || true

# ==========================================
# 4. HALMOS SYMBOLIC (if installed, ~2 hours)
# ==========================================
echo ""
echo "[4/4] Running Halmos Symbolic Tests..."

if command -v halmos &> /dev/null; then
  halmos \
    --contract HalmosScoreTest \
    --solver-timeout-assertion 300 \
    2>&1 | tee logs/halmos.log || true
else
  echo "  Halmos not installed, skipping..."
  echo "  Install with: pip install halmos"
fi

# ==========================================
# SUMMARY
# ==========================================
echo ""
echo "=========================================="
echo "OVERNIGHT FUZZ COMPLETE"
echo "Finished: $(date)"
echo "=========================================="
echo ""
echo "Results:"
echo "  - Echidna logs: logs/echidna-*.log"
echo "  - Foundry logs: logs/foundry-fuzz.log"
echo "  - Differential: logs/differential-fuzz.log"
echo "  - Halmos logs:  logs/halmos.log"
echo ""
echo "Corpus saved to: corpus/"
echo "  (Feed back into next run for deeper coverage)"
echo ""

# Count failures
FAILURES=$(grep -l "FAILED\|VIOLATION\|Counterexample" logs/*.log 2>/dev/null | wc -l)
if [ "$FAILURES" -gt 0 ]; then
  echo "⚠️  FAILURES DETECTED - Check logs!"
  exit 1
else
  echo "✅ All tests passed!"
  exit 0
fi
