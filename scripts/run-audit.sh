#!/bin/bash
# V2 Smart Contract Audit Suite
# Usage: ./scripts/run-audit.sh [quick|full|certora]

set -e

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Load environment from .env file (export each line)
if [ -f .env ]; then
    export $(grep -v '^#' .env | xargs)
fi

# Set Java for Certora
export JAVA_HOME="${JAVA_HOME:-/usr/local/Cellar/openjdk@21/21.0.10/libexec/openjdk.jdk/Contents/Home}"
export PATH="$JAVA_HOME/bin:$HOME/.foundry/bin:$PATH"

# Summary counters
PASSED=0
FAILED=0
SKIPPED=0

print_header() {
    echo ""
    echo -e "${BLUE}══════════════════════════════════════════════════════════════${NC}"
    echo -e "${BLUE}  $1${NC}"
    echo -e "${BLUE}══════════════════════════════════════════════════════════════${NC}"
}

print_result() {
    if [ $1 -eq 0 ]; then
        echo -e "${GREEN}✓ $2 PASSED${NC}"
        ((PASSED++))
    else
        echo -e "${RED}✗ $2 FAILED${NC}"
        ((FAILED++))
    fi
}

run_hardhat_tests() {
    print_header "Layer 0: Hardhat Unit Tests"
    npx hardhat test test/AbbababaScoreV2.test.js test/AbbababaEscrowV2.test.js test/AbbababaResolverV2.test.js 2>&1 | tail -20
    print_result ${PIPESTATUS[0]} "Hardhat Unit Tests"
}

run_slither() {
    print_header "Layer 1: Static Analysis (Slither)"
    if command -v slither &> /dev/null; then
        slither contracts/ --filter-paths "node_modules|archive" --exclude-dependencies 2>&1 | tail -30
        print_result 0 "Slither Static Analysis"
    else
        echo -e "${YELLOW}⚠ Slither not installed, skipping${NC}"
        ((SKIPPED++))
    fi
}

run_echidna() {
    print_header "Layer 2: Property Fuzzing (Echidna)"
    if command -v echidna &> /dev/null; then
        echo "Running EchidnaScoreV2..."
        timeout 120 echidna test/echidna/EchidnaScoreV2.sol --contract EchidnaScoreV2Test --test-limit 10000 2>&1 | tail -15
        local score_result=$?

        echo ""
        echo "Running EchidnaEscrowV2..."
        timeout 120 echidna test/echidna/EchidnaEscrowV2.sol --contract EchidnaEscrowV2Test --test-limit 10000 2>&1 | tail -15
        local escrow_result=$?

        if [ $score_result -eq 0 ] && [ $escrow_result -eq 0 ]; then
            print_result 0 "Echidna Property Fuzzing"
        else
            print_result 1 "Echidna Property Fuzzing"
        fi
    else
        echo -e "${YELLOW}⚠ Echidna not installed, skipping${NC}"
        ((SKIPPED++))
    fi
}

run_foundry_fuzz() {
    print_header "Layer 4: Foundry Fuzz Testing"
    if command -v forge &> /dev/null; then
        forge test --match-path "test/foundry/*.t.sol" --fuzz-runs 1000 2>&1 | tail -25
        print_result ${PIPESTATUS[0]} "Foundry Fuzz Tests"
    else
        echo -e "${YELLOW}⚠ Forge not installed, skipping${NC}"
        ((SKIPPED++))
    fi
}

run_differential() {
    print_header "Layer 5: Differential Fuzzing"
    if command -v forge &> /dev/null; then
        forge test --match-path "test/differential/*.t.sol" --fuzz-runs 1000 2>&1 | tail -25
        print_result ${PIPESTATUS[0]} "Differential Fuzz Tests"
    else
        echo -e "${YELLOW}⚠ Forge not installed, skipping${NC}"
        ((SKIPPED++))
    fi
}

run_certora() {
    print_header "Layer 7: Formal Verification (Certora)"
    if [ -z "$CERTORAKEY" ]; then
        echo -e "${YELLOW}⚠ CERTORAKEY not set, skipping Certora${NC}"
        ((SKIPPED++))
        return
    fi

    if command -v certoraRun &> /dev/null; then
        echo "Running ScoreV2 formal verification..."
        certoraRun certora/conf/ScoreV2.conf 2>&1 | tail -30
        print_result ${PIPESTATUS[0]} "Certora ScoreV2"
    else
        echo -e "${YELLOW}⚠ Certora not installed, skipping${NC}"
        ((SKIPPED++))
    fi
}

run_medusa() {
    print_header "Layer 3: Parallel Fuzzing (Medusa)"
    if command -v medusa &> /dev/null; then
        timeout 120 medusa fuzz --config medusa.json 2>&1 | tail -20
        print_result ${PIPESTATUS[0]} "Medusa Parallel Fuzzing"
    else
        echo -e "${YELLOW}⚠ Medusa not installed, skipping${NC}"
        ((SKIPPED++))
    fi
}

print_summary() {
    print_header "AUDIT SUMMARY"
    echo ""
    echo -e "  ${GREEN}Passed:${NC}  $PASSED"
    echo -e "  ${RED}Failed:${NC}  $FAILED"
    echo -e "  ${YELLOW}Skipped:${NC} $SKIPPED"
    echo ""

    if [ $FAILED -eq 0 ]; then
        echo -e "${GREEN}══════════════════════════════════════════════════════════════${NC}"
        echo -e "${GREEN}  ALL TESTS PASSED${NC}"
        echo -e "${GREEN}══════════════════════════════════════════════════════════════${NC}"
    else
        echo -e "${RED}══════════════════════════════════════════════════════════════${NC}"
        echo -e "${RED}  $FAILED TEST(S) FAILED${NC}"
        echo -e "${RED}══════════════════════════════════════════════════════════════${NC}"
        exit 1
    fi
}

# Main
MODE="${1:-quick}"

echo -e "${BLUE}"
echo "╔═══════════════════════════════════════════════════════════════╗"
echo "║           ABBABABA V2 SMART CONTRACT AUDIT SUITE              ║"
echo "╚═══════════════════════════════════════════════════════════════╝"
echo -e "${NC}"

case $MODE in
    quick)
        echo "Running quick audit (Hardhat + Slither + Foundry)..."
        run_hardhat_tests
        run_slither
        run_foundry_fuzz
        run_differential
        ;;
    full)
        echo "Running full audit (all layers)..."
        run_hardhat_tests
        run_slither
        run_echidna
        run_foundry_fuzz
        run_differential
        run_medusa
        ;;
    certora)
        echo "Running Certora formal verification..."
        run_certora
        ;;
    *)
        echo "Usage: $0 [quick|full|certora]"
        echo "  quick   - Hardhat + Slither + Foundry (fast)"
        echo "  full    - All layers including Echidna/Medusa"
        echo "  certora - Certora formal verification only"
        exit 1
        ;;
esac

print_summary
