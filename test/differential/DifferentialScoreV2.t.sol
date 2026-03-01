// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import "forge-std/Test.sol";
import "./ScoreSpecV2.sol";
import "../../contracts/AbbaBabaScore.sol";
import "../../contracts/AbbaBabaEscrow.sol";
import "../MockERC20.sol";
import "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";

/**
 * @title DifferentialScoreV2Test
 * @dev Differential fuzzing tests for AbbaBabaScore and AbbaBabaEscrow
 *
 * CONCEPT:
 * Compare simplified spec (ScoreSpecV2) vs real contract
 * If results ever differ -> we found a bug
 *
 * Run: forge test --match-path test/differential/DifferentialScoreV2.t.sol --fuzz-runs 100000
 */
contract DifferentialScoreV2Test is Test {
    ScoreSpecV2 public spec;
    AbbaBabaScore public score;
    AbbaBabaEscrow public escrow;
    MockERC20 public usdc;

    address public owner = address(1);
    address public treasury = address(2);

    function setUp() public {
        vm.startPrank(owner);

        // Deploy spec (ground truth)
        spec = new ScoreSpecV2();

        // Deploy real contracts
        usdc = new MockERC20("Mock USDC", "mUSDC", 6);

        AbbaBabaScore scoreImpl = new AbbaBabaScore();
        bytes memory scoreInitData = abi.encodeCall(
            AbbaBabaScore.initialize,
            (owner)
        );
        ERC1967Proxy scoreProxy = new ERC1967Proxy(address(scoreImpl), scoreInitData);
        score = AbbaBabaScore(address(scoreProxy));

        address[] memory tokens = new address[](1);
        tokens[0] = address(usdc);
        AbbaBabaEscrow escrowImpl = new AbbaBabaEscrow();
        bytes memory escrowInitData = abi.encodeCall(
            AbbaBabaEscrow.initialize,
            (treasury, address(score), tokens)
        );
        ERC1967Proxy escrowProxy = new ERC1967Proxy(address(escrowImpl), escrowInitData);
        escrow = AbbaBabaEscrow(address(escrowProxy));

        vm.stopPrank();
    }

    // ========================================================================
    // DIFFERENTIAL TESTS: Score -> MaxJobValue
    // ========================================================================

    /**
     * @dev Differential test: spec.getMaxJobValueSpec vs score.getMaxJobValue
     * Must return identical values for all inputs
     */
    function testDiff_maxJobValue(int256 scoreValue) public {
        // Bound to reasonable range
        scoreValue = bound(scoreValue, -100, 200);

        // Create agent with specific score
        address agent = address(uint160(uint256(keccak256(abi.encode(scoreValue)))));

        if (scoreValue != 0) {
            vm.prank(owner);
            score.adjustScore(agent, scoreValue, "test");
        }

        uint256 specResult = spec.getMaxJobValueSpec(scoreValue);
        uint256 contractResult = score.getMaxJobValue(agent);

        assertEq(specResult, contractResult, "Spec and contract maxJobValue must match");
    }

    /**
     * @dev Differential test: negative scores
     */
    function testDiff_maxJobValueNegative(int256 negativeScore) public {
        negativeScore = bound(negativeScore, -100, -1);

        address agent = address(0x12345);

        vm.prank(owner);
        score.adjustScore(agent, negativeScore, "negative test");

        uint256 specResult = spec.getMaxJobValueSpec(negativeScore);
        uint256 contractResult = score.getMaxJobValue(agent);

        assertEq(specResult, contractResult, "Negative score maxJobValue must match");
        assertEq(specResult, spec.MAX_JOB_FLOOR(), "Negative score should return floor");
    }

    // ========================================================================
    // DIFFERENTIAL TESTS: Score Constants
    // ========================================================================

    /**
     * @dev Verify completion points constant matches
     */
    function testDiff_completionPointsConstant() public view {
        assertEq(spec.COMPLETION_POINTS(), score.COMPLETION_POINTS(), "COMPLETION_POINTS mismatch");
    }

    /**
     * @dev Verify dispute points constants match
     */
    function testDiff_disputePointsConstants() public view {
        assertEq(spec.DISPUTE_WINNER_POINTS(), score.DISPUTE_WINNER_POINTS(), "DISPUTE_WINNER_POINTS mismatch");
        assertEq(spec.DISPUTE_LOSER_POINTS(), score.DISPUTE_LOSER_POINTS(), "DISPUTE_LOSER_POINTS mismatch");
    }

    /**
     * @dev Verify abandonment penalty constant matches
     */
    function testDiff_abandonmentPenaltyConstant() public view {
        assertEq(spec.ABANDONMENT_PENALTY(), score.ABANDONMENT_PENALTY(), "ABANDONMENT_PENALTY mismatch");
    }

    /**
     * @dev Verify all tier constants match
     */
    function testDiff_tierConstants() public view {
        assertEq(spec.MAX_JOB_FLOOR(), score.MAX_JOB_FLOOR(), "MAX_JOB_FLOOR mismatch");
        assertEq(spec.MAX_JOB_SCORE_10(), score.MAX_JOB_SCORE_10(), "MAX_JOB_SCORE_10 mismatch");
        assertEq(spec.MAX_JOB_SCORE_20(), score.MAX_JOB_SCORE_20(), "MAX_JOB_SCORE_20 mismatch");
        assertEq(spec.MAX_JOB_SCORE_30(), score.MAX_JOB_SCORE_30(), "MAX_JOB_SCORE_30 mismatch");
        assertEq(spec.MAX_JOB_SCORE_40(), score.MAX_JOB_SCORE_40(), "MAX_JOB_SCORE_40 mismatch");
        assertEq(spec.MAX_JOB_SCORE_50(), score.MAX_JOB_SCORE_50(), "MAX_JOB_SCORE_50 mismatch");
        assertEq(spec.MAX_JOB_SCORE_60(), score.MAX_JOB_SCORE_60(), "MAX_JOB_SCORE_60 mismatch");
        assertEq(spec.MAX_JOB_SCORE_70(), score.MAX_JOB_SCORE_70(), "MAX_JOB_SCORE_70 mismatch");
        assertEq(spec.MAX_JOB_SCORE_80(), score.MAX_JOB_SCORE_80(), "MAX_JOB_SCORE_80 mismatch");
        assertEq(spec.MAX_JOB_SCORE_90(), score.MAX_JOB_SCORE_90(), "MAX_JOB_SCORE_90 mismatch");
        assertEq(spec.MAX_JOB_UNLIMITED(), score.MAX_JOB_UNLIMITED(), "MAX_JOB_UNLIMITED mismatch");
    }

    // ========================================================================
    // DIFFERENTIAL TESTS: Fee Calculation
    // ========================================================================

    /**
     * @dev Differential test: fee calculation
     */
    function testDiff_feeCalculation(uint256 amount) public view {
        amount = bound(amount, 1e4, 1_000_000e6);

        uint256 specFee = spec.specPlatformFee(amount);
        uint256 contractFee = escrow.calculatePlatformFee(amount);

        assertEq(specFee, contractFee, "Platform fee calculation mismatch");
    }

    /**
     * @dev Differential test: fee conservation
     */
    function testDiff_feeConservation(uint256 amount) public view {
        amount = bound(amount, 1e4, 1_000_000e6);

        uint256 fee = spec.specPlatformFee(amount);
        uint256 locked = spec.specLockedAmount(amount);

        assertTrue(spec.verifyFeeConservation(amount), "Fee conservation failed");
        assertEq(fee + locked, amount, "Fee + locked must equal original");
    }

    // ========================================================================
    // DIFFERENTIAL TESTS: Tier Boundaries
    // ========================================================================

    /**
     * @dev Test all tier boundary transitions
     */
    function testDiff_tierBoundaries() public view {
        // Verify exact boundary values
        assertEq(spec.getMaxJobValueSpec(9), spec.MAX_JOB_FLOOR(), "Score 9 should be floor");
        assertEq(spec.getMaxJobValueSpec(10), spec.MAX_JOB_SCORE_10(), "Score 10 should be tier 10");
        assertEq(spec.getMaxJobValueSpec(19), spec.MAX_JOB_SCORE_10(), "Score 19 should be tier 10");
        assertEq(spec.getMaxJobValueSpec(20), spec.MAX_JOB_SCORE_20(), "Score 20 should be tier 20");
        assertEq(spec.getMaxJobValueSpec(99), spec.MAX_JOB_SCORE_90(), "Score 99 should be tier 90");
        assertEq(spec.getMaxJobValueSpec(100), spec.MAX_JOB_UNLIMITED(), "Score 100 should be unlimited");
    }

    /**
     * @dev Fuzz test: tier monotonicity
     */
    function testDiff_tierMonotonicity(int256 score1, int256 score2) public view {
        score1 = bound(score1, -100, 200);
        score2 = bound(score2, -100, 200);

        assertTrue(spec.verifyMonotonicity(score1, score2), "Tier monotonicity violated");
    }

    // ========================================================================
    // DIFFERENTIAL TESTS: Score Deltas
    // ========================================================================

    /**
     * @dev Test completion deltas match
     */
    function testDiff_completionDeltas() public view {
        (int256 specBuyerDelta, int256 specSellerDelta) = spec.specCompletionDeltas();

        assertEq(specBuyerDelta, int256(score.COMPLETION_POINTS()), "Completion buyer delta mismatch");
        assertEq(specSellerDelta, int256(score.COMPLETION_POINTS()), "Completion seller delta mismatch");
    }

    /**
     * @dev Test dispute deltas match
     */
    function testDiff_disputeDeltas(uint8 outcome) public view {
        outcome = uint8(bound(outcome, 1, 3));

        (int256 specBuyerDelta, int256 specSellerDelta) = spec.specDisputeDeltas(outcome);

        if (outcome == 1) {
            // BuyerWins
            assertEq(specBuyerDelta, int256(score.DISPUTE_WINNER_POINTS()), "BuyerWins buyer delta mismatch");
            assertEq(specSellerDelta, int256(score.DISPUTE_LOSER_POINTS()), "BuyerWins seller delta mismatch");
        } else if (outcome == 2) {
            // SellerWins
            assertEq(specBuyerDelta, int256(score.DISPUTE_LOSER_POINTS()), "SellerWins buyer delta mismatch");
            assertEq(specSellerDelta, int256(score.DISPUTE_WINNER_POINTS()), "SellerWins seller delta mismatch");
        } else {
            // Split
            assertEq(specBuyerDelta, 0, "Split buyer delta should be 0");
            assertEq(specSellerDelta, 0, "Split seller delta should be 0");
        }
    }

    /**
     * @dev Test abandonment delta matches
     */
    function testDiff_abandonmentDelta() public view {
        int256 specDelta = spec.specAbandonmentDelta();
        assertEq(specDelta, int256(score.ABANDONMENT_PENALTY()), "Abandonment delta mismatch");
    }
}
