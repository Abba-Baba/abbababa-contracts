#!/bin/bash
# Gambit Mutation Testing - ALL CONTRACTS

set -e

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

TOTAL_KILLED=0
TOTAL_SURVIVED=0

run_mutation_test() {
    local contract_name=$1
    local contract_file=$2
    local test_file=$3
    local mutants_dir=$4

    echo ""
    echo -e "${BLUE}===========================================${NC}"
    echo -e "${BLUE}  Testing: $contract_name${NC}"
    echo -e "${BLUE}===========================================${NC}"

    if [ ! -d "$mutants_dir" ]; then
        echo -e "${YELLOW}[SKIP]${NC} No mutants found in $mutants_dir"
        return
    fi

    local backup="${contract_file}.backup"
    cp "$contract_file" "$backup"

    local killed=0
    local survived=0
    local mutant_count=$(ls -d ${mutants_dir}/mutants/*/ 2>/dev/null | wc -l | tr -d ' ')

    echo "Found $mutant_count mutants"
    echo ""

    for mutant_dir in ${mutants_dir}/mutants/*/; do
        local mutant_id=$(basename "$mutant_dir")
        local mutant_file="${mutant_dir}${contract_file}"

        if [ ! -f "$mutant_file" ]; then
            continue
        fi

        echo -n "  Mutant $mutant_id... "
        cp "$mutant_file" "$contract_file"

        if npx hardhat test "$test_file" 2>/dev/null >/dev/null; then
            echo -e "${RED}SURVIVED${NC}"
            ((survived++))
        else
            echo -e "${GREEN}KILLED${NC}"
            ((killed++))
        fi
    done

    cp "$backup" "$contract_file"
    rm "$backup"

    local total=$((killed + survived))
    local score=0
    if [ $total -gt 0 ]; then
        score=$((killed * 100 / total))
    fi

    echo ""
    echo -e "  Results: ${GREEN}$killed killed${NC} / ${RED}$survived survived${NC} = ${score}%"

    TOTAL_KILLED=$((TOTAL_KILLED + killed))
    TOTAL_SURVIVED=$((TOTAL_SURVIVED + survived))
}

echo "=========================================="
echo "  MUTATION TESTING - ALL CONTRACTS"
echo "=========================================="

# Score
run_mutation_test "AbbababaScoreV1" \
    "contracts/AbbababaScoreV1.sol" \
    "test/AbbababaScoreV1.test.js" \
    "gambit_out/score"

# Escrow
run_mutation_test "AbbababaEscrowV1" \
    "contracts/AbbababaEscrowV1.sol" \
    "test/AbbababaEscrowV1.test.js" \
    "gambit_out/escrow"

# Resolver
run_mutation_test "AbbababaResolverV1" \
    "contracts/AbbababaResolverV1.sol" \
    "test/AbbababaResolverV1.test.js" \
    "gambit_out/resolver"

# Reviewer
run_mutation_test "ReviewerPaymentV1" \
    "contracts/ReviewerPaymentV1.sol" \
    "test/ReviewerPaymentV1.test.js" \
    "gambit_out/reviewer"

# Final Summary
echo ""
echo "=========================================="
echo "  OVERALL MUTATION SCORE"
echo "=========================================="
GRAND_TOTAL=$((TOTAL_KILLED + TOTAL_SURVIVED))
if [ $GRAND_TOTAL -gt 0 ]; then
    OVERALL_SCORE=$((TOTAL_KILLED * 100 / GRAND_TOTAL))
else
    OVERALL_SCORE=0
fi

echo ""
echo -e "  ${GREEN}KILLED:${NC}   $TOTAL_KILLED"
echo -e "  ${RED}SURVIVED:${NC} $TOTAL_SURVIVED"
echo ""
echo "  OVERALL SCORE: ${OVERALL_SCORE}%"
echo ""
