#!/bin/bash
# Mutation Testing Script for V2 Contracts
# Runs tests against Gambit-generated mutants to verify test suite quality

set -e

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

MUTANTS_DIR="gambit_out/v2/mutants"
ORIGINAL_FILE="contracts/AbbababaScoreV2.sol"
BACKUP_FILE="contracts/AbbababaScoreV2.sol.bak"

KILLED=0
SURVIVED=0
TOTAL=0

# Backup original
cp "$ORIGINAL_FILE" "$BACKUP_FILE"

cleanup() {
    echo "Restoring original contract..."
    cp "$BACKUP_FILE" "$ORIGINAL_FILE"
    rm -f "$BACKUP_FILE"
}
trap cleanup EXIT

echo "Running mutation tests..."
echo ""

# Limit to first 10 mutants for quick test (remove limit for full test)
MAX_MUTANTS="${1:-10}"

for mutant_dir in $(ls -d "$MUTANTS_DIR"/*/ 2>/dev/null | head -n "$MAX_MUTANTS"); do
    mutant_file="$mutant_dir/contracts/AbbababaScoreV2.sol"

    if [ -f "$mutant_file" ]; then
        TOTAL=$((TOTAL + 1))
        mutant_id=$(basename "$mutant_dir")

        # Replace original with mutant
        cp "$mutant_file" "$ORIGINAL_FILE"

        # Run tests (suppress output, just check exit code)
        if npx hardhat test test/AbbababaScoreV2.test.js --no-compile 2>/dev/null >/dev/null; then
            # Tests passed = mutant SURVIVED (bad!)
            echo -e "${RED}✗ Mutant $mutant_id SURVIVED${NC}"
            SURVIVED=$((SURVIVED + 1))
        else
            # Tests failed = mutant KILLED (good!)
            echo -e "${GREEN}✓ Mutant $mutant_id KILLED${NC}"
            KILLED=$((KILLED + 1))
        fi

        # Restore original for next iteration
        cp "$BACKUP_FILE" "$ORIGINAL_FILE"
    fi
done

echo ""
echo "═══════════════════════════════════════"
echo "MUTATION TESTING RESULTS"
echo "═══════════════════════════════════════"
echo "Total mutants tested: $TOTAL"
echo -e "${GREEN}Killed: $KILLED${NC}"
echo -e "${RED}Survived: $SURVIVED${NC}"

if [ $TOTAL -gt 0 ]; then
    KILL_RATE=$((KILLED * 100 / TOTAL))
    echo "Kill rate: ${KILL_RATE}%"

    if [ $KILL_RATE -ge 80 ]; then
        echo -e "${GREEN}Target achieved (>= 80%)${NC}"
    else
        echo -e "${YELLOW}Target not met (< 80%)${NC}"
    fi
fi
