// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/**
 * @title ScoreSpecV2
 * @dev Simplified specification (ground truth) for AbbaBabaScore
 *
 * DIFFERENTIAL FUZZING:
 * This is a "ground truth" implementation of the V2 scoring logic.
 * We fuzz both this spec AND the real contract with the same inputs.
 * If results differ -> we found a bug.
 *
 * V2 simplifications from V1:
 * - No bonds, no registration points, no unlock threshold
 * - Flat +1/-3/-5 scoring adjustments
 * - Simple score -> maxJobValue mapping
 */
contract ScoreSpecV2 {
    // ========================================================================
    // CONSTANTS (must match AbbaBabaScore)
    // ========================================================================

    // Score adjustments
    int256 public constant COMPLETION_POINTS = 1;
    int256 public constant DISPUTE_WINNER_POINTS = 1;
    int256 public constant DISPUTE_LOSER_POINTS = -3;
    int256 public constant ABANDONMENT_PENALTY = -5;

    // Max job values (USDC 6 decimals)
    uint256 public constant MAX_JOB_FLOOR = 10e6;          // $10
    uint256 public constant MAX_JOB_SCORE_10 = 25e6;       // $25
    uint256 public constant MAX_JOB_SCORE_20 = 50e6;       // $50
    uint256 public constant MAX_JOB_SCORE_30 = 100e6;      // $100
    uint256 public constant MAX_JOB_SCORE_40 = 250e6;      // $250
    uint256 public constant MAX_JOB_SCORE_50 = 500e6;      // $500
    uint256 public constant MAX_JOB_SCORE_60 = 1000e6;     // $1,000
    uint256 public constant MAX_JOB_SCORE_70 = 2500e6;     // $2,500
    uint256 public constant MAX_JOB_SCORE_80 = 5000e6;     // $5,000
    uint256 public constant MAX_JOB_SCORE_90 = 10000e6;    // $10,000
    uint256 public constant MAX_JOB_UNLIMITED = type(uint256).max;

    // ========================================================================
    // SPECIFICATION FUNCTIONS
    // ========================================================================

    /**
     * @dev Spec: Get max job value for a given score
     * This is the "ground truth" tier mapping
     *
     * Score < 0:   $10 (floor)
     * Score 0-9:   $10
     * Score 10-19: $25
     * Score 20-29: $50
     * Score 30-39: $100
     * Score 40-49: $250
     * Score 50-59: $500
     * Score 60-69: $1,000
     * Score 70-79: $2,500
     * Score 80-89: $5,000
     * Score 90-99: $10,000
     * Score 100+:  Unlimited
     */
    function getMaxJobValueSpec(int256 score) public pure returns (uint256) {
        if (score < 10) return MAX_JOB_FLOOR;
        if (score < 20) return MAX_JOB_SCORE_10;
        if (score < 30) return MAX_JOB_SCORE_20;
        if (score < 40) return MAX_JOB_SCORE_30;
        if (score < 50) return MAX_JOB_SCORE_40;
        if (score < 60) return MAX_JOB_SCORE_50;
        if (score < 70) return MAX_JOB_SCORE_60;
        if (score < 80) return MAX_JOB_SCORE_70;
        if (score < 90) return MAX_JOB_SCORE_80;
        if (score < 100) return MAX_JOB_SCORE_90;
        return MAX_JOB_UNLIMITED;
    }

    /**
     * @dev Spec: Calculate completion score deltas
     * Both buyer and seller get +1
     */
    function specCompletionDeltas() public pure returns (int256 buyerDelta, int256 sellerDelta) {
        return (COMPLETION_POINTS, COMPLETION_POINTS);
    }

    /**
     * @dev Spec: Calculate dispute outcome deltas
     * @param outcome 1=BuyerWins, 2=SellerWins, 3=Split
     */
    function specDisputeDeltas(uint8 outcome) public pure returns (int256 buyerDelta, int256 sellerDelta) {
        if (outcome == 1) {
            // BuyerWins: buyer +1, seller -3
            return (DISPUTE_WINNER_POINTS, DISPUTE_LOSER_POINTS);
        } else if (outcome == 2) {
            // SellerWins: seller +1, buyer -3
            return (DISPUTE_LOSER_POINTS, DISPUTE_WINNER_POINTS);
        } else if (outcome == 3) {
            // Split: no change
            return (0, 0);
        }
        return (0, 0);
    }

    /**
     * @dev Spec: Calculate abandonment penalty
     * Seller gets -5
     */
    function specAbandonmentDelta() public pure returns (int256 sellerDelta) {
        return ABANDONMENT_PENALTY;
    }

    /**
     * @dev Spec: Verify tier boundary
     * Given a score, verify it maps to the expected tier value
     */
    function verifyTierBoundary(int256 score, uint256 expectedMaxJob) public pure returns (bool) {
        return getMaxJobValueSpec(score) == expectedMaxJob;
    }

    /**
     * @dev Spec: Verify tiers are monotonically increasing
     * For any score1 < score2, maxJob(score1) <= maxJob(score2)
     */
    function verifyMonotonicity(int256 score1, int256 score2) public pure returns (bool) {
        if (score1 < score2) {
            return getMaxJobValueSpec(score1) <= getMaxJobValueSpec(score2);
        } else if (score1 > score2) {
            return getMaxJobValueSpec(score1) >= getMaxJobValueSpec(score2);
        }
        return getMaxJobValueSpec(score1) == getMaxJobValueSpec(score2);
    }

    /**
     * @dev Spec: Calculate platform fee
     * 2% of amount
     */
    function specPlatformFee(uint256 amount) public pure returns (uint256) {
        return (amount * 200) / 10000; // 2%
    }

    /**
     * @dev Spec: Calculate locked amount after fee
     * 98% of amount (100% - 2% fee)
     */
    function specLockedAmount(uint256 amount) public pure returns (uint256) {
        return amount - specPlatformFee(amount);
    }

    /**
     * @dev Spec: Verify fee + locked = original
     * Conservation of funds
     */
    function verifyFeeConservation(uint256 amount) public pure returns (bool) {
        uint256 fee = specPlatformFee(amount);
        uint256 locked = specLockedAmount(amount);
        return fee + locked == amount;
    }
}
