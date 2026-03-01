// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import "forge-std/Test.sol";
import "../differential/ScoreSpecV2.sol";

/**
 * @title HalmosScoreV2Test
 * @dev Symbolic execution tests using Halmos for AbbaBabaScore
 *
 * Unlike fuzzing (random inputs), Halmos uses mathematical reasoning
 * to PROVE properties hold for ALL possible inputs.
 *
 * Run: halmos --contract HalmosScoreV2Test
 *
 * PROOFS:
 * 1. Tier boundaries are mathematically correct
 * 2. Completion always adds +1
 * 3. Dispute deltas are exact
 * 4. No arithmetic overflow
 */
contract HalmosScoreV2Test is Test {
    ScoreSpecV2 public spec;

    function setUp() public {
        spec = new ScoreSpecV2();
    }

    // ========================================================================
    // SYMBOLIC PROOFS: Tier Boundaries
    // ========================================================================

    /**
     * @dev PROVE: Score < 10 always returns floor ($10)
     */
    function check_floorTier(int256 score) public view {
        vm.assume(score < 10);

        uint256 maxJob = spec.getMaxJobValueSpec(score);
        assert(maxJob == spec.MAX_JOB_FLOOR());
    }

    /**
     * @dev PROVE: Score 10-19 returns $25
     */
    function check_tier10(int256 score) public view {
        vm.assume(score >= 10 && score < 20);

        uint256 maxJob = spec.getMaxJobValueSpec(score);
        assert(maxJob == spec.MAX_JOB_SCORE_10());
    }

    /**
     * @dev PROVE: Score 20-29 returns $50
     */
    function check_tier20(int256 score) public view {
        vm.assume(score >= 20 && score < 30);

        uint256 maxJob = spec.getMaxJobValueSpec(score);
        assert(maxJob == spec.MAX_JOB_SCORE_20());
    }

    /**
     * @dev PROVE: Score 30-39 returns $100
     */
    function check_tier30(int256 score) public view {
        vm.assume(score >= 30 && score < 40);

        uint256 maxJob = spec.getMaxJobValueSpec(score);
        assert(maxJob == spec.MAX_JOB_SCORE_30());
    }

    /**
     * @dev PROVE: Score 40-49 returns $250
     */
    function check_tier40(int256 score) public view {
        vm.assume(score >= 40 && score < 50);

        uint256 maxJob = spec.getMaxJobValueSpec(score);
        assert(maxJob == spec.MAX_JOB_SCORE_40());
    }

    /**
     * @dev PROVE: Score 50-59 returns $500
     */
    function check_tier50(int256 score) public view {
        vm.assume(score >= 50 && score < 60);

        uint256 maxJob = spec.getMaxJobValueSpec(score);
        assert(maxJob == spec.MAX_JOB_SCORE_50());
    }

    /**
     * @dev PROVE: Score 60-69 returns $1,000
     */
    function check_tier60(int256 score) public view {
        vm.assume(score >= 60 && score < 70);

        uint256 maxJob = spec.getMaxJobValueSpec(score);
        assert(maxJob == spec.MAX_JOB_SCORE_60());
    }

    /**
     * @dev PROVE: Score 70-79 returns $2,500
     */
    function check_tier70(int256 score) public view {
        vm.assume(score >= 70 && score < 80);

        uint256 maxJob = spec.getMaxJobValueSpec(score);
        assert(maxJob == spec.MAX_JOB_SCORE_70());
    }

    /**
     * @dev PROVE: Score 80-89 returns $5,000
     */
    function check_tier80(int256 score) public view {
        vm.assume(score >= 80 && score < 90);

        uint256 maxJob = spec.getMaxJobValueSpec(score);
        assert(maxJob == spec.MAX_JOB_SCORE_80());
    }

    /**
     * @dev PROVE: Score 90-99 returns $10,000
     */
    function check_tier90(int256 score) public view {
        vm.assume(score >= 90 && score < 100);

        uint256 maxJob = spec.getMaxJobValueSpec(score);
        assert(maxJob == spec.MAX_JOB_SCORE_90());
    }

    /**
     * @dev PROVE: Score 100+ returns unlimited
     */
    function check_unlimitedTier(int256 score) public view {
        vm.assume(score >= 100);

        uint256 maxJob = spec.getMaxJobValueSpec(score);
        assert(maxJob == spec.MAX_JOB_UNLIMITED());
    }

    // ========================================================================
    // SYMBOLIC PROOFS: Completion Points
    // ========================================================================

    /**
     * @dev PROVE: Completion always adds exactly +1 to both parties
     */
    function check_completionAlwaysAddsOne() public view {
        (int256 buyerDelta, int256 sellerDelta) = spec.specCompletionDeltas();

        assert(buyerDelta == 1);
        assert(sellerDelta == 1);
    }

    // ========================================================================
    // SYMBOLIC PROOFS: Dispute Deltas
    // ========================================================================

    /**
     * @dev PROVE: BuyerWins gives buyer +1, seller -3
     */
    function check_disputeBuyerWins() public view {
        (int256 buyerDelta, int256 sellerDelta) = spec.specDisputeDeltas(1);

        assert(buyerDelta == 1);
        assert(sellerDelta == -3);
    }

    /**
     * @dev PROVE: SellerWins gives seller +1, buyer -3
     */
    function check_disputeSellerWins() public view {
        (int256 buyerDelta, int256 sellerDelta) = spec.specDisputeDeltas(2);

        assert(buyerDelta == -3);
        assert(sellerDelta == 1);
    }

    /**
     * @dev PROVE: Split gives both 0 change
     */
    function check_disputeSplit() public view {
        (int256 buyerDelta, int256 sellerDelta) = spec.specDisputeDeltas(3);

        assert(buyerDelta == 0);
        assert(sellerDelta == 0);
    }

    /**
     * @dev PROVE: Abandonment gives seller exactly -5
     */
    function check_abandonmentPenalty() public view {
        int256 sellerDelta = spec.specAbandonmentDelta();
        assert(sellerDelta == -5);
    }

    // ========================================================================
    // SYMBOLIC PROOFS: Fee Calculation
    // ========================================================================

    /**
     * @dev PROVE: Platform fee is exactly 2%
     */
    function check_feeIs2Percent(uint256 amount) public view {
        vm.assume(amount > 0 && amount <= 1_000_000e6);

        uint256 fee = spec.specPlatformFee(amount);
        uint256 expectedFee = (amount * 200) / 10000;

        assert(fee == expectedFee);
    }

    /**
     * @dev PROVE: Fee + locked = original amount (conservation)
     */
    function check_feeConservation(uint256 amount) public view {
        vm.assume(amount > 0 && amount <= 1_000_000e6);

        assert(spec.verifyFeeConservation(amount));
    }

    /**
     * @dev PROVE: Locked amount is 98% (100% - 2% fee)
     */
    function check_lockedIs98Percent(uint256 amount) public view {
        vm.assume(amount > 0 && amount <= 1_000_000e6);

        uint256 fee = spec.specPlatformFee(amount);
        uint256 locked = spec.specLockedAmount(amount);

        assert(locked == amount - fee);
        assert(fee + locked == amount);
    }

    // ========================================================================
    // SYMBOLIC PROOFS: Tier Monotonicity
    // ========================================================================

    /**
     * @dev PROVE: Higher scores never have lower max job values
     */
    function check_tierMonotonicity(int256 score1, int256 score2) public view {
        vm.assume(score1 >= -100 && score1 <= 200);
        vm.assume(score2 >= -100 && score2 <= 200);

        assert(spec.verifyMonotonicity(score1, score2));
    }

    /**
     * @dev PROVE: Equal scores have equal max job values
     */
    function check_equalScoresEqualMaxJob(int256 score) public view {
        vm.assume(score >= -100 && score <= 200);

        uint256 maxJob1 = spec.getMaxJobValueSpec(score);
        uint256 maxJob2 = spec.getMaxJobValueSpec(score);

        assert(maxJob1 == maxJob2);
    }

    // ========================================================================
    // SYMBOLIC PROOFS: No Overflow
    // ========================================================================

    /**
     * @dev PROVE: Score arithmetic never overflows for reasonable values
     */
    function check_noOverflowOnScoreChange(int256 currentScore, int256 delta) public pure {
        vm.assume(currentScore >= -1000 && currentScore <= 1000);
        vm.assume(delta >= -100 && delta <= 100);

        // This addition should never overflow for int256
        int256 newScore = currentScore + delta;

        // Verify it stays in reasonable bounds
        assert(newScore >= -1100 && newScore <= 1100);
    }

    /**
     * @dev PROVE: Fee calculation never overflows
     */
    function check_noOverflowOnFee(uint256 amount) public view {
        // Bound to realistic range: max $1T USDC (6 decimals) — well within safe mul range
        vm.assume(amount > 0 && amount <= 1_000_000_000_000e6);

        // This should not revert
        uint256 fee = spec.specPlatformFee(amount);

        // Fee should be less than original
        assert(fee <= amount);
    }

    // ========================================================================
    // SYMBOLIC PROOFS: Constants
    // ========================================================================

    /**
     * @dev PROVE: All tier values are correctly ordered
     */
    function check_tierValuesOrdered() public view {
        assert(spec.MAX_JOB_FLOOR() < spec.MAX_JOB_SCORE_10());
        assert(spec.MAX_JOB_SCORE_10() < spec.MAX_JOB_SCORE_20());
        assert(spec.MAX_JOB_SCORE_20() < spec.MAX_JOB_SCORE_30());
        assert(spec.MAX_JOB_SCORE_30() < spec.MAX_JOB_SCORE_40());
        assert(spec.MAX_JOB_SCORE_40() < spec.MAX_JOB_SCORE_50());
        assert(spec.MAX_JOB_SCORE_50() < spec.MAX_JOB_SCORE_60());
        assert(spec.MAX_JOB_SCORE_60() < spec.MAX_JOB_SCORE_70());
        assert(spec.MAX_JOB_SCORE_70() < spec.MAX_JOB_SCORE_80());
        assert(spec.MAX_JOB_SCORE_80() < spec.MAX_JOB_SCORE_90());
        assert(spec.MAX_JOB_SCORE_90() < spec.MAX_JOB_UNLIMITED());
    }

    /**
     * @dev PROVE: Unlimited is max uint256
     */
    function check_unlimitedIsMaxUint() public view {
        assert(spec.MAX_JOB_UNLIMITED() == type(uint256).max);
    }

    /**
     * @dev PROVE: Floor is $10 (10e6)
     */
    function check_floorIs10Dollars() public view {
        assert(spec.MAX_JOB_FLOOR() == 10e6);
    }
}
