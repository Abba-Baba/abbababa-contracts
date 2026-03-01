#!/bin/bash
# Mutation Testing Script for ResolverV2

set -e

RED='\033[0;31m'
GREEN='\033[0;32m'
NC='\033[0m'

MUTANTS_DIR="gambit_out/v2-resolver/mutants"
ORIGINAL_FILE="contracts/AbbababaResolverV2.sol"
BACKUP_FILE="contracts/AbbababaResolverV2.sol.bak"

KILLED=0
SURVIVED=0
TOTAL=0

cp "$ORIGINAL_FILE" "$BACKUP_FILE"

cleanup() {
    cp "$BACKUP_FILE" "$ORIGINAL_FILE"
    rm -f "$BACKUP_FILE"
}
trap cleanup EXIT

echo "Running ResolverV2 mutation tests..."
MAX_MUTANTS="${1:-50}"

for mutant_dir in $(ls -d "$MUTANTS_DIR"/*/ 2>/dev/null | head -n "$MAX_MUTANTS"); do
    mutant_file="$mutant_dir/contracts/AbbababaResolverV2.sol"

    if [ -f "$mutant_file" ]; then
        TOTAL=$((TOTAL + 1))
        mutant_id=$(basename "$mutant_dir")

        cp "$mutant_file" "$ORIGINAL_FILE"

        if npx hardhat test test/AbbababaResolverV2.test.js --no-compile 2>/dev/null >/dev/null; then
            echo -e "${RED}✗ Mutant $mutant_id SURVIVED${NC}"
            SURVIVED=$((SURVIVED + 1))
        else
            echo -e "${GREEN}✓ Mutant $mutant_id KILLED${NC}"
            KILLED=$((KILLED + 1))
        fi

        cp "$BACKUP_FILE" "$ORIGINAL_FILE"
    fi
done

echo ""
echo "═══════════════════════════════════════"
echo "RESOLVER MUTATION RESULTS"
echo "═══════════════════════════════════════"
echo "Total: $TOTAL | Killed: $KILLED | Survived: $SURVIVED"
[ $TOTAL -gt 0 ] && echo "Kill rate: $((KILLED * 100 / TOTAL))%"
