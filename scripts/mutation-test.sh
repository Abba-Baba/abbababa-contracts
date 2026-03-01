#!/bin/bash
# Gambit Mutation Testing Runner
# Runs test suite against all mutants to measure test effectiveness

set -e

MUTANTS_DIR="gambit_out/mutants"
CONTRACT="contracts/AbbababaScoreV1.sol"
BACKUP="contracts/AbbababaScoreV1.sol.backup"
RESULTS_FILE="gambit_out/mutation_results.txt"

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Stats
KILLED=0
SURVIVED=0
ERRORS=0
TOTAL=0

echo "=========================================="
echo "  GAMBIT MUTATION TESTING"
echo "=========================================="
echo ""

# Backup original contract
cp "$CONTRACT" "$BACKUP"
echo "Original contract backed up to $BACKUP"
echo ""

# Clear results file
echo "Mutation Testing Results - $(date)" > "$RESULTS_FILE"
echo "==========================================" >> "$RESULTS_FILE"
echo "" >> "$RESULTS_FILE"

# Count total mutants
TOTAL=$(ls -d ${MUTANTS_DIR}/*/ 2>/dev/null | wc -l | tr -d ' ')
echo "Found $TOTAL mutants to test"
echo ""

# Test each mutant
for mutant_dir in ${MUTANTS_DIR}/*/; do
    mutant_id=$(basename "$mutant_dir")
    mutant_file="${mutant_dir}${CONTRACT}"

    if [ ! -f "$mutant_file" ]; then
        echo -e "${YELLOW}[SKIP]${NC} Mutant $mutant_id - file not found"
        continue
    fi

    # Get mutation description from log
    mutation_desc=$(grep "^${mutant_id}," gambit_out/mutants.log 2>/dev/null | cut -d',' -f2-3 | head -1)

    echo -n "Testing mutant $mutant_id ($mutation_desc)... "

    # Apply mutant
    cp "$mutant_file" "$CONTRACT"

    # Run tests (suppress output, just check exit code)
    if npx hardhat test test/AbbababaScoreV1.test.js --no-compile 2>/dev/null >/dev/null; then
        # Tests passed = mutant SURVIVED (bad)
        echo -e "${RED}SURVIVED${NC}"
        echo "[$mutant_id] SURVIVED - $mutation_desc" >> "$RESULTS_FILE"
        ((SURVIVED++))
    else
        # Tests failed = mutant KILLED (good)
        echo -e "${GREEN}KILLED${NC}"
        echo "[$mutant_id] KILLED - $mutation_desc" >> "$RESULTS_FILE"
        ((KILLED++))
    fi
done

# Restore original
cp "$BACKUP" "$CONTRACT"
rm "$BACKUP"
echo ""
echo "Original contract restored"

# Calculate score
if [ $((KILLED + SURVIVED)) -gt 0 ]; then
    SCORE=$((KILLED * 100 / (KILLED + SURVIVED)))
else
    SCORE=0
fi

# Print summary
echo ""
echo "=========================================="
echo "  MUTATION TESTING RESULTS"
echo "=========================================="
echo ""
echo -e "  ${GREEN}KILLED:${NC}   $KILLED"
echo -e "  ${RED}SURVIVED:${NC} $SURVIVED"
echo ""
echo "  MUTATION SCORE: ${SCORE}%"
echo ""

if [ $SCORE -ge 80 ]; then
    echo -e "  ${GREEN}EXCELLENT${NC} - Tests are robust!"
elif [ $SCORE -ge 60 ]; then
    echo -e "  ${YELLOW}GOOD${NC} - Some test gaps to address"
else
    echo -e "  ${RED}NEEDS WORK${NC} - Significant test gaps"
fi

echo ""
echo "Full results saved to: $RESULTS_FILE"

# Append summary to results file
echo "" >> "$RESULTS_FILE"
echo "==========================================" >> "$RESULTS_FILE"
echo "SUMMARY" >> "$RESULTS_FILE"
echo "  Killed:   $KILLED" >> "$RESULTS_FILE"
echo "  Survived: $SURVIVED" >> "$RESULTS_FILE"
echo "  Score:    ${SCORE}%" >> "$RESULTS_FILE"
