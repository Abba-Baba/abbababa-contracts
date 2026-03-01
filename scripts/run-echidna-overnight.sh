#!/bin/bash

# Echidna Overnight Fuzzing Script for Abbababa V1 Contracts
# Run this script before going to bed for deep property-based testing
#
# Usage: ./scripts/run-echidna-overnight.sh
#
# Output will be saved to echidna-results/ directory

set -e

CONTRACTS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$CONTRACTS_DIR"

# Create results directory
TIMESTAMP=$(date +%Y%m%d_%H%M%S)
RESULTS_DIR="echidna-results/$TIMESTAMP"
mkdir -p "$RESULTS_DIR"

echo "=========================================="
echo "Echidna Overnight Fuzzing"
echo "Started: $(date)"
echo "Results: $RESULTS_DIR"
echo "=========================================="

# Function to run echidna on a contract
run_echidna() {
    local CONTRACT=$1
    local TEST_CONTRACT=$2
    local OUTPUT_FILE="$RESULTS_DIR/${TEST_CONTRACT}.log"

    echo ""
    echo ">>> Testing $TEST_CONTRACT..."
    echo "    Output: $OUTPUT_FILE"

    # Run echidna with timeout (8 hours per contract = 28800 seconds)
    timeout 28800 echidna "$CONTRACT" \
        --contract "$TEST_CONTRACT" \
        --config echidna.yaml \
        --corpus-dir "$RESULTS_DIR/corpus-$TEST_CONTRACT" \
        2>&1 | tee "$OUTPUT_FILE" || true

    echo "    Completed: $(date)"
}

# Compile contracts first
echo ""
echo ">>> Compiling contracts..."
npx hardhat compile

# Run Echidna on each test contract
# Each contract gets up to 8 hours

echo ""
echo "=========================================="
echo "Starting Echidna Tests (8 hours each)"
echo "=========================================="

run_echidna "test/echidna/EchidnaEscrow.sol" "EchidnaEscrowTest"
run_echidna "test/echidna/EchidnaScore.sol" "EchidnaScoreTest"
run_echidna "test/echidna/EchidnaStaking.sol" "EchidnaStakingTest"

# Generate summary report
echo ""
echo "=========================================="
echo "Generating Summary Report"
echo "=========================================="

SUMMARY_FILE="$RESULTS_DIR/SUMMARY.md"

cat > "$SUMMARY_FILE" << EOF
# Echidna Overnight Fuzzing Results

**Date**: $(date)
**Duration**: Overnight (~24 hours total)

## Test Results

### EchidnaEscrowTest
\`\`\`
$(tail -50 "$RESULTS_DIR/EchidnaEscrowTest.log" 2>/dev/null || echo "No results")
\`\`\`

### EchidnaScoreTest
\`\`\`
$(tail -50 "$RESULTS_DIR/EchidnaScoreTest.log" 2>/dev/null || echo "No results")
\`\`\`

### EchidnaStakingTest
\`\`\`
$(tail -50 "$RESULTS_DIR/EchidnaStakingTest.log" 2>/dev/null || echo "No results")
\`\`\`

## Invariants Tested

### Escrow Invariants
- Contract balance >= sum of active escrows
- Buyer fee is exactly 1%
- Seller fee is exactly 1%
- Platform fee is 2%
- Split percentages sum to 100
- Tier fees are ordered (Tier 3 >= Tier 2 >= Tier 1)

### Score Invariants
- Registration points are non-negative
- canWork == (totalScore >= 40)
- Decay only decreases effective score
- Completion points bounded [0, 5]
- Total score = registration + trust score

### Staking Invariants
- Reserve ratio within 15-25%
- Transaction limit = stake x 10
- No fund loss (total value >= 95% of staked)
- Stake sync between contracts
- Pending yield non-negative

## Corpus

Saved to: \`$RESULTS_DIR/corpus-*/\`

Use corpus for regression testing:
\`\`\`bash
echidna test/echidna/EchidnaEscrow.sol --contract EchidnaEscrowTest --corpus-dir $RESULTS_DIR/corpus-EchidnaEscrowTest
\`\`\`
EOF

echo ""
echo "=========================================="
echo "Echidna Overnight Fuzzing Complete"
echo "Finished: $(date)"
echo "Results: $RESULTS_DIR"
echo "Summary: $SUMMARY_FILE"
echo "=========================================="
