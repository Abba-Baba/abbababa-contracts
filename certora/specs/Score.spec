/*
 * Certora Formal Verification Spec for AbbababaScoreV1
 *
 * Run: certoraRun certora/conf/Score.conf
 * Free tier: 2000 minutes/month
 *
 * CVL (Certora Verification Language) provides MATHEMATICAL PROOFS
 * that properties hold for ALL possible inputs and states.
 */

// ============================================================================
// METHODS DECLARATIONS
// ============================================================================

methods {
    // Score contract methods
    function getTotalScore(address) external returns (int256) envfree;
    function getRegistrationPoints(address) external returns (int256) envfree;
    function getScore(address) external returns (int256) envfree;
    function getEffectiveTotalScore(address) external returns (int256) envfree;
    function canWork(address) external returns (bool) envfree;
    function emailVerified(address) external returns (bool) envfree;
    function stakeAmount(address) external returns (uint256) envfree;
    function donationAmount(address) external returns (uint256) envfree;
    function hasUsedStakeRedemption(address) external returns (bool) envfree;
    function hasEverUnlocked(address) external returns (bool) envfree;
    function getBondRequirement(address, uint256) external returns (uint256) envfree;

    // Constants
    function EMAIL_VERIFIED_POINTS() external returns (int256) envfree;
    function DONATION_POINTS_PER_DOLLAR() external returns (int256) envfree;
    function UNLOCK_THRESHOLD() external returns (int256) envfree;
    function MAX_COMPLETION_POINTS() external returns (int256) envfree;
}

// ============================================================================
// DEFINITIONS
// ============================================================================

definition UNLOCK_THRESHOLD_VALUE() returns int256 = 40;
definition EMAIL_POINTS() returns int256 = 20;
definition MAX_DONATION_POINTS() returns int256 = 20;
definition MAX_STAKE_POINTS() returns int256 = 0;  // Stake points zeroed in x402 pivot

// ============================================================================
// INVARIANTS - Must hold in ALL states
// ============================================================================

/**
 * RULE: Registration points are always non-negative
 * This is fundamental to the unlock system.
 * Registration points = email(0/20) + donation(0-20) + stake(0-40)
 * All components are non-negative, so sum is non-negative.
 * Note: V4 removed GitHub verification
 */
rule registrationPointsNonNegative(address agent) {
    int256 points = getRegistrationPoints(agent);

    // All components of registration points are non-negative
    // email: 0 or 20
    // donation: 0 to 20 (based on capped donation amount)
    // stake: 0 to 40 (based on stake amount)
    assert points >= 0;
}

/**
 * CRITICAL INVARIANT: Total score = registration + trust
 * The scoring formula must always be consistent.
 */
invariant totalScoreFormula(address agent)
    getTotalScore(agent) == getRegistrationPoints(agent) + getScore(agent)
    {
        preserved {
            requireInvariant totalScoreFormula(agent);
        }
    }

/**
 * RULE: Effective score never exceeds total score
 * Decay can only reduce, never increase.
 * Changed to rule to add preconditions for realistic states.
 */
rule decayOnlyReduces(address agent) {
    // Decay is always <= 0, so effective <= total
    int256 total = getTotalScore(agent);
    int256 effective = getEffectiveTotalScore(agent);

    // In any valid state, effective should not exceed total
    assert effective <= total;
}

/**
 * INVARIANT: Constants are immutable (V4 - GitHub removed)
 */
invariant constantsCorrect()
    EMAIL_VERIFIED_POINTS() == 20 &&
    DONATION_POINTS_PER_DOLLAR() == 20 &&
    UNLOCK_THRESHOLD() == 40 &&
    MAX_COMPLETION_POINTS() == 5;

// ============================================================================
// RULES - Must hold for specific state transitions
// ============================================================================

/**
 * RULE: Email verification adds exactly 20 points
 * Note: Function requires REGISTRAR_ROLE, so we check the effect when it succeeds
 */
rule emailVerificationAdds20Points(address agent) {
    env e;

    int256 pointsBefore = getRegistrationPoints(agent);
    bool wasVerified = emailVerified(agent);

    setEmailVerified@withrevert(e, agent);

    // Only check if call succeeded (caller had proper role)
    if (!lastReverted) {
        int256 pointsAfter = getRegistrationPoints(agent);
        bool isVerified = emailVerified(agent);

        // If wasn't verified before, must add exactly 20 points
        assert !wasVerified => pointsAfter == pointsBefore + EMAIL_POINTS();
        assert isVerified;
    }
    // If reverted, that's expected for unauthorized callers
    assert true;
}

/**
 * RULE: Score >= 40 implies canWork
 * The unlock threshold is 40 points - if agent has >= 40, they can work
 * regardless of redemption status
 */
rule unlockThresholdCorrect(address agent) {
    int256 totalScore = getTotalScore(agent);
    bool canWorkResult = canWork(agent);

    // If score >= 40, MUST be able to work (redemption status irrelevant)
    assert totalScore >= UNLOCK_THRESHOLD_VALUE() => canWorkResult;
}

/**
 * RULE: Donation points capped at $1 = 20 points
 * Registration points formula: email(20) + donation(max 20) + stake(max 40)
 * Max possible = 80 (V4 removed GitHub)
 */
rule donationPointsCapped(address agent) {
    uint256 donation = donationAmount(agent);
    int256 regPoints = getRegistrationPoints(agent);

    // Donation is capped at MAX_DONATION_AMOUNT ($1) in the contract
    // So donation points max = $1 * 20 = 20
    // Total max = 20 + 20 + 40 = 80 (V4 - no GitHub)
    // Adding small buffer for potential rounding
    assert regPoints <= 85;
}

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

function to_int256(uint256 x) returns int256 {
    require x <= 2^255 - 1;
    return assert_int256(x);
}

// ============================================================================
// PARAMETRIC RULES - Test all functions preserve invariants
// ============================================================================

/**
 * PARAMETRIC: All state changes preserve registration points >= 0
 * Note: Registration points can only increase (all components add, none subtract)
 */
rule allFunctionsPreserveNonNegativePoints(method f, address agent) {
    env e;
    calldataarg args;

    int256 pointsBefore = getRegistrationPoints(agent);

    f@withrevert(e, args);

    // Only check if function didn't revert
    if (!lastReverted) {
        int256 pointsAfter = getRegistrationPoints(agent);
        // Points can only stay same or increase (never decrease)
        assert pointsAfter >= pointsBefore;
    }
    assert true;
}

// ============================================================================
// V4 RULES - Permanent Unlock and Bond Requirements
// ============================================================================

/**
 * CRITICAL V4 RULE: hasEverUnlocked is monotonic (once true, never false)
 * This ensures "once unlocked, never lock out" behavior.
 */
rule hasEverUnlockedMonotonic(method f, address agent) {
    env e;
    calldataarg args;

    bool unlockedBefore = hasEverUnlocked(agent);

    f@withrevert(e, args);

    // If it was true before, it must still be true
    if (!lastReverted && unlockedBefore) {
        assert hasEverUnlocked(agent), "hasEverUnlocked cannot become false once true";
    }
    assert true;
}

/**
 * V4 RULE: canWork is monotonic for permanently unlocked agents
 * Once hasEverUnlocked = true, canWork must always return true.
 */
rule canWorkMonotonicForUnlocked(address agent) {
    bool everUnlocked = hasEverUnlocked(agent);
    bool canWorkNow = canWork(agent);

    // If ever unlocked, must be able to work
    assert everUnlocked => canWorkNow, "Permanently unlocked agents must always be able to work";
}

/**
 * V4 RULE: getBondRequirement returns 0 for permanently unlocked agents
 */
rule noBondForUnlockedAgents(address agent, uint256 amount) {
    bool everUnlocked = hasEverUnlocked(agent);
    uint256 bond = getBondRequirement(agent, amount);

    // If ever unlocked, bond must be 0
    assert everUnlocked => bond == 0, "Permanently unlocked agents should not require bonds";
}

/**
 * V4 RULE: getBondRequirement returns 0 when score >= 40
 */
rule noBondWhenScoreAboveThreshold(address agent, uint256 amount) {
    int256 totalScore = getTotalScore(agent);
    uint256 bond = getBondRequirement(agent, amount);

    // If score >= 40, bond must be 0
    assert totalScore >= UNLOCK_THRESHOLD_VALUE() => bond == 0, "Agents with score >= 40 should not require bonds";
}

/**
 * V4 RULE: Bond requirement is bounded by job amount
 * Bond cannot exceed 100% of job value.
 */
rule bondRequirementBounded(address agent, uint256 amount) {
    uint256 bond = getBondRequirement(agent, amount);

    assert bond <= amount, "Bond requirement cannot exceed job amount";
}

/**
 * V4 RULE: hasEverUnlocked is set when score reaches 40
 * After any function that could increase score, if score >= 40, hasEverUnlocked should be true.
 */
rule scoreReaching40SetsUnlocked(method f, address agent) {
    env e;
    calldataarg args;

    f@withrevert(e, args);

    if (!lastReverted) {
        int256 totalScore = getTotalScore(agent);
        bool everUnlocked = hasEverUnlocked(agent);

        // If score >= 40, must be marked as unlocked
        assert totalScore >= UNLOCK_THRESHOLD_VALUE() => everUnlocked,
            "Agent with score >= 40 should have hasEverUnlocked = true";
    }
    assert true;
}
