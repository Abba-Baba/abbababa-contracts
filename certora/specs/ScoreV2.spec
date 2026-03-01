/*
 * Certora Formal Verification Specification
 * AbbaBabaScore Contract
 *
 * Run: certoraRun certora/conf/ScoreV2.conf
 */

methods {
    // View functions
    function trustScore(address) external returns (int256) envfree;
    function totalJobs(address) external returns (uint256) envfree;
    function disputesLost(address) external returns (uint256) envfree;
    function jobsAbandoned(address) external returns (uint256) envfree;
    function getScore(address) external returns (int256) envfree;
    function getMaxJobValue(address) external returns (uint256) envfree;

    // Constants
    function COMPLETION_POINTS() external returns (int256) envfree;
    function DISPUTE_WINNER_POINTS() external returns (int256) envfree;
    function DISPUTE_LOSER_POINTS() external returns (int256) envfree;
    function ABANDONMENT_PENALTY() external returns (int256) envfree;

    // Max job value constants
    function MAX_JOB_FLOOR() external returns (uint256) envfree;
    function MAX_JOB_SCORE_10() external returns (uint256) envfree;
    function MAX_JOB_SCORE_20() external returns (uint256) envfree;
    function MAX_JOB_SCORE_30() external returns (uint256) envfree;
    function MAX_JOB_SCORE_40() external returns (uint256) envfree;
    function MAX_JOB_SCORE_50() external returns (uint256) envfree;
    function MAX_JOB_SCORE_60() external returns (uint256) envfree;
    function MAX_JOB_SCORE_70() external returns (uint256) envfree;
    function MAX_JOB_SCORE_80() external returns (uint256) envfree;
    function MAX_JOB_SCORE_90() external returns (uint256) envfree;
    function MAX_JOB_UNLIMITED() external returns (uint256) envfree;

    // State-changing functions
    function recordCompletion(address, address) external;
    function recordAbandonment(address) external;
}

// ============================================================================
// RULES: Constants
// ============================================================================

/// @title Constants Are Correct
rule constantsAreCorrect() {
    assert COMPLETION_POINTS() == 1,
        "COMPLETION_POINTS should be 1";
    assert DISPUTE_WINNER_POINTS() == 1,
        "DISPUTE_WINNER_POINTS should be 1";
    assert DISPUTE_LOSER_POINTS() == -3,
        "DISPUTE_LOSER_POINTS should be -3";
    assert ABANDONMENT_PENALTY() == -5,
        "ABANDONMENT_PENALTY should be -5";
}

/// @title Tier Constants Are Ordered
rule tierConstantsOrdered() {
    assert MAX_JOB_FLOOR() < MAX_JOB_SCORE_10(),
        "Floor < Score 10";
    assert MAX_JOB_SCORE_10() < MAX_JOB_SCORE_20(),
        "Score 10 < Score 20";
    assert MAX_JOB_SCORE_20() < MAX_JOB_SCORE_30(),
        "Score 20 < Score 30";
    assert MAX_JOB_SCORE_30() < MAX_JOB_SCORE_40(),
        "Score 30 < Score 40";
    assert MAX_JOB_SCORE_40() < MAX_JOB_SCORE_50(),
        "Score 40 < Score 50";
    assert MAX_JOB_SCORE_50() < MAX_JOB_SCORE_60(),
        "Score 50 < Score 60";
    assert MAX_JOB_SCORE_60() < MAX_JOB_SCORE_70(),
        "Score 60 < Score 70";
    assert MAX_JOB_SCORE_70() < MAX_JOB_SCORE_80(),
        "Score 70 < Score 80";
    assert MAX_JOB_SCORE_80() < MAX_JOB_SCORE_90(),
        "Score 80 < Score 90";
    assert MAX_JOB_SCORE_90() < MAX_JOB_UNLIMITED(),
        "Score 90 < Unlimited";
}

// ============================================================================
// RULES: Max Job Value Tier Mapping
// ============================================================================

/// @title Max Job Value Floor - Score < 10 returns $10 floor
rule maxJobValueFloorRule(address agent) {
    require agent != 0;

    int256 score = trustScore(agent);
    uint256 maxJob = getMaxJobValue(agent);

    assert score < 10 => maxJob == MAX_JOB_FLOOR(),
        "Score < 10 should return floor";
}

/// @title Score 100+ Returns Unlimited
rule maxJobValueUnlimitedRule(address agent) {
    require agent != 0;

    int256 score = trustScore(agent);
    uint256 maxJob = getMaxJobValue(agent);

    assert score >= 100 => maxJob == MAX_JOB_UNLIMITED(),
        "Score >= 100 should return unlimited";
}

// ============================================================================
// RULES: Completion
// ============================================================================

/// @title Completion Adds One To Each
rule completionAddsOneToEach(address buyer, address seller) {
    env e;
    require buyer != 0;
    require seller != 0;
    require buyer != seller;

    int256 buyerBefore = trustScore(buyer);
    int256 sellerBefore = trustScore(seller);

    recordCompletion(e, buyer, seller);

    int256 buyerAfter = trustScore(buyer);
    int256 sellerAfter = trustScore(seller);

    assert buyerAfter == buyerBefore + COMPLETION_POINTS(),
        "Buyer score should increase by COMPLETION_POINTS";
    assert sellerAfter == sellerBefore + COMPLETION_POINTS(),
        "Seller score should increase by COMPLETION_POINTS";
}

/// @title Completion Increments Total Jobs
rule completionIncrementsJobs(address buyer, address seller) {
    env e;
    require buyer != 0;
    require seller != 0;
    require buyer != seller;

    uint256 buyerJobsBefore = totalJobs(buyer);
    uint256 sellerJobsBefore = totalJobs(seller);

    recordCompletion(e, buyer, seller);

    assert totalJobs(buyer) == buyerJobsBefore + 1,
        "Buyer totalJobs should increment";
    assert totalJobs(seller) == sellerJobsBefore + 1,
        "Seller totalJobs should increment";
}

// ============================================================================
// RULES: Abandonment
// ============================================================================

/// @title Abandonment Penalty
rule abandonmentPenalty(address seller) {
    env e;
    require seller != 0;

    int256 sellerBefore = trustScore(seller);

    recordAbandonment(e, seller);

    assert trustScore(seller) == sellerBefore + ABANDONMENT_PENALTY(),
        "Seller should receive abandonment penalty";
}

/// @title Abandonment Increments Counter
rule abandonmentIncrementsCounter(address seller) {
    env e;
    require seller != 0;

    uint256 abandonedBefore = jobsAbandoned(seller);

    recordAbandonment(e, seller);

    assert jobsAbandoned(seller) == abandonedBefore + 1,
        "jobsAbandoned should increment";
}

// ============================================================================
// RULES: Tier Boundaries
// ============================================================================

/// @title Max Job Value Monotonicity
rule maxJobValueMonotonic(address agent1, address agent2) {
    require agent1 != 0;
    require agent2 != 0;

    int256 score1 = trustScore(agent1);
    int256 score2 = trustScore(agent2);

    // If score1 > score2, then maxJob1 >= maxJob2
    assert score1 > score2 => getMaxJobValue(agent1) >= getMaxJobValue(agent2),
        "Higher score should have >= max job value";
}
