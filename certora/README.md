# Certora Formal Verification

Mathematical proofs that properties hold for ALL possible inputs.

## Free Tier

- **2000 minutes/month** - More than enough for our contracts
- Sign up: https://www.certora.com/

## Setup

```bash
# Install Certora CLI
pip install certora-cli

# Login (get key from Certora dashboard)
export CERTORAKEY=your_api_key_here

# Or add to ~/.bashrc
echo 'export CERTORAKEY=your_api_key_here' >> ~/.bashrc
```

## Run Verification

```bash
# Score Contract (~10-20 minutes)
certoraRun certora/conf/Score.conf

# Staking Contract (~15-30 minutes)
certoraRun certora/conf/Staking.conf
```

## What Gets Proven

### Score Contract (Score.spec)

| Property | Type | Description |
|----------|------|-------------|
| `registrationPointsNonNegative` | Invariant | Points >= 0 for ALL states |
| `totalScoreFormula` | Invariant | total = registration + trust |
| `decayOnlyReduces` | Invariant | effective <= total |
| `constantsCorrect` | Invariant | Constants never change |
| `emailVerificationAdds20Points` | Rule | Email adds exactly 20 |
| `githubConnectionAdds20Points` | Rule | GitHub adds exactly 20 |
| `unlockThresholdCorrect` | Rule | Score >= 40 implies canWork |
| `stakeRedemptionWorks` | Rule | $100 stake = second chance |
| `donationPointsCapped` | Rule | Max 20 from donations |
| `stakePointsLinear` | Rule | Linear formula verified |

### Staking Contract (Staking.spec)

| Property | Type | Description |
|----------|------|-------------|
| `noFundLoss` | Invariant | value >= 95% of staked |
| `reserveRatioBounded` | Invariant | 5-30% tolerance |
| `transactionLimitCorrect` | Invariant | limit = stake × 10 |
| `feePoolNonNegative` | Invariant | No negative fees |
| `stakingIncreasesTotalStaked` | Rule | Stake adds to total |
| `redemptionStakeLocked` | Rule | 30-day lock enforced |
| `cannotWithdrawLockedStake` | Rule | Lock is respected |
| `largeWithdrawalTriggersRebalance` | Rule | Auto-rebalance works |

## Interpreting Results

```
✅ VERIFIED - Mathematical proof found
❌ VIOLATED - Counterexample found (BUG!)
⚠️ TIMEOUT - Needs more time or simplification
```

## Cost Estimation

| Contract | Estimated Time | Monthly Runs |
|----------|----------------|--------------|
| Score | 15 min | 130+ |
| Staking | 25 min | 80+ |
| **Total** | 40 min | 50+ full runs |

With 2000 min/month, you can run ~50 full verifications.

## CVL Quick Reference

```cvl
// Invariant: Must hold in ALL states
invariant myInvariant()
    someCondition()

// Rule: Must hold for specific transitions
rule myRule(args) {
    env e;
    uint256 before = getValue();
    doSomething(e, args);
    uint256 after = getValue();
    assert after >= before;
}

// Parametric: Test ALL functions
rule allFunctionsPreserve(method f) {
    env e;
    calldataarg args;
    require precondition();
    f(e, args);
    assert postcondition();
}
```

## Tips

1. **Start simple** - Verify one property at a time
2. **Use `preserved`** - Help prover with invariant dependencies
3. **Check sanity** - Use `rule_sanity: basic` to catch vacuous proofs
4. **Bound loops** - Use `loop_iter` for bounded verification
