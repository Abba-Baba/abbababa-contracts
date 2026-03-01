// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import "forge-std/Test.sol";
import "forge-std/console.sol";
import "../../contracts/AbbaBabaScore.sol";
import "../MockERC20.sol";
import "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";

/**
 * @title FuzzScoreV2Test
 * @dev Foundry fuzz tests for AbbaBabaScore
 *
 * Tests V2 scoring system invariants:
 * 1. Max job value tiers are correct
 * 2. Completion adds +1 to both parties
 * 3. Dispute outcomes apply correct deltas
 * 4. Abandonment penalty is -5
 * 5. Score can go negative
 * 6. adjustScore works correctly
 *
 * Run: forge test --match-path test/foundry/FuzzScoreV2.t.sol --fuzz-runs 100000
 */
contract FuzzScoreV2Test is Test {
    AbbaBabaScore public score;

    address public owner = address(1);
    address public buyer = address(2);
    address public seller = address(3);

    // V2 Constants
    int256 constant COMPLETION_POINTS = 1;
    int256 constant DISPUTE_WINNER_POINTS = 1;
    int256 constant DISPUTE_LOSER_POINTS = -3;
    int256 constant ABANDONMENT_PENALTY = -5;

    function setUp() public {
        vm.startPrank(owner);

        // Deploy Score implementation and proxy
        AbbaBabaScore scoreImpl = new AbbaBabaScore();
        bytes memory initData = abi.encodeCall(
            AbbaBabaScore.initialize,
            (owner)
        );
        ERC1967Proxy proxy = new ERC1967Proxy(address(scoreImpl), initData);
        score = AbbaBabaScore(address(proxy));

        // Grant roles
        score.grantEscrowRole(owner);

        vm.stopPrank();
    }

    // ========================================================================
    // TEST 1: Max Job Value Tiers
    // ========================================================================

    /**
     * @dev Fuzz test: maxJobValue returns correct tier for any score
     */
    function testFuzz_maxJobValueTiers(int256 scoreValue) public {
        // Bound to reasonable range to avoid overflow in conversion
        scoreValue = bound(scoreValue, -100, 200);

        // Create agent with specific score
        address agent = address(uint160(uint256(keccak256(abi.encode(scoreValue)))));

        // Set score via adjustScore
        if (scoreValue != 0) {
            vm.prank(owner);
            score.adjustScore(agent, scoreValue, "test setup");
        }

        uint256 maxJob = score.getMaxJobValue(agent);

        // Verify tier mapping
        if (scoreValue < 10) {
            assertEq(maxJob, 10e6, "Score < 10 should return $10");
        } else if (scoreValue < 20) {
            assertEq(maxJob, 25e6, "Score 10-19 should return $25");
        } else if (scoreValue < 30) {
            assertEq(maxJob, 50e6, "Score 20-29 should return $50");
        } else if (scoreValue < 40) {
            assertEq(maxJob, 100e6, "Score 30-39 should return $100");
        } else if (scoreValue < 50) {
            assertEq(maxJob, 250e6, "Score 40-49 should return $250");
        } else if (scoreValue < 60) {
            assertEq(maxJob, 500e6, "Score 50-59 should return $500");
        } else if (scoreValue < 70) {
            assertEq(maxJob, 1000e6, "Score 60-69 should return $1,000");
        } else if (scoreValue < 80) {
            assertEq(maxJob, 2500e6, "Score 70-79 should return $2,500");
        } else if (scoreValue < 90) {
            assertEq(maxJob, 5000e6, "Score 80-89 should return $5,000");
        } else if (scoreValue < 100) {
            assertEq(maxJob, 10000e6, "Score 90-99 should return $10,000");
        } else {
            assertEq(maxJob, type(uint256).max, "Score 100+ should return unlimited");
        }
    }

    // ========================================================================
    // TEST 2: Completion Adds +1
    // ========================================================================

    /**
     * @dev Fuzz test: completion adds +1 to both buyer and seller
     */
    function testFuzz_completionAddsOne(address buyerAddr, address sellerAddr) public {
        vm.assume(buyerAddr != address(0));
        vm.assume(sellerAddr != address(0));
        vm.assume(buyerAddr != sellerAddr);

        int256 buyerBefore = score.trustScore(buyerAddr);
        int256 sellerBefore = score.trustScore(sellerAddr);

        vm.prank(owner);
        score.recordCompletion(buyerAddr, sellerAddr);

        int256 buyerAfter = score.trustScore(buyerAddr);
        int256 sellerAfter = score.trustScore(sellerAddr);

        assertEq(buyerAfter - buyerBefore, COMPLETION_POINTS, "Buyer should get +1");
        assertEq(sellerAfter - sellerBefore, COMPLETION_POINTS, "Seller should get +1");
    }

    // ========================================================================
    // TEST 3: Dispute Outcomes
    // ========================================================================

    /**
     * @dev Fuzz test: dispute outcomes apply correct score deltas
     */
    function testFuzz_disputeOutcomes(address buyerAddr, address sellerAddr, uint8 outcomeIndex) public {
        vm.assume(buyerAddr != address(0));
        vm.assume(sellerAddr != address(0));
        vm.assume(buyerAddr != sellerAddr);

        // Bound outcome to valid values (1-3: BuyerWins, SellerWins, Split)
        outcomeIndex = uint8(bound(outcomeIndex, 1, 3));
        IAbbaBabaScore.DisputeOutcome outcome = IAbbaBabaScore.DisputeOutcome(outcomeIndex);

        int256 buyerBefore = score.trustScore(buyerAddr);
        int256 sellerBefore = score.trustScore(sellerAddr);

        vm.prank(owner);
        score.recordDisputeOutcome(buyerAddr, sellerAddr, outcome);

        int256 buyerAfter = score.trustScore(buyerAddr);
        int256 sellerAfter = score.trustScore(sellerAddr);

        if (outcome == IAbbaBabaScore.DisputeOutcome.BuyerWins) {
            assertEq(buyerAfter - buyerBefore, DISPUTE_WINNER_POINTS, "Buyer wins: buyer +1");
            assertEq(sellerAfter - sellerBefore, DISPUTE_LOSER_POINTS, "Buyer wins: seller -3");
        } else if (outcome == IAbbaBabaScore.DisputeOutcome.SellerWins) {
            assertEq(sellerAfter - sellerBefore, DISPUTE_WINNER_POINTS, "Seller wins: seller +1");
            assertEq(buyerAfter - buyerBefore, DISPUTE_LOSER_POINTS, "Seller wins: buyer -3");
        } else if (outcome == IAbbaBabaScore.DisputeOutcome.Split) {
            assertEq(buyerAfter, buyerBefore, "Split: buyer unchanged");
            assertEq(sellerAfter, sellerBefore, "Split: seller unchanged");
        }
    }

    // ========================================================================
    // TEST 4: Abandonment Penalty
    // ========================================================================

    /**
     * @dev Fuzz test: abandonment applies -5 penalty to seller
     */
    function testFuzz_abandonmentPenalty(address sellerAddr) public {
        vm.assume(sellerAddr != address(0));

        int256 sellerBefore = score.trustScore(sellerAddr);

        vm.prank(owner);
        score.recordAbandonment(sellerAddr);

        int256 sellerAfter = score.trustScore(sellerAddr);

        assertEq(sellerAfter - sellerBefore, ABANDONMENT_PENALTY, "Abandonment should apply -5");
    }

    // ========================================================================
    // TEST 5: Score Can Go Negative
    // ========================================================================

    /**
     * @dev Fuzz test: score can go arbitrarily negative
     */
    function testFuzz_scoreCanGoNegative(int256 delta) public {
        // Bound to reasonable negative range
        delta = bound(delta, -100, -1);

        address agent = address(0x12345);

        vm.prank(owner);
        score.adjustScore(agent, delta, "negative test");

        int256 agentScore = score.trustScore(agent);

        assertTrue(agentScore < 0, "Score should be negative");
        assertEq(agentScore, delta, "Score should match delta");
    }

    // ========================================================================
    // TEST 6: AdjustScore Works
    // ========================================================================

    /**
     * @dev Fuzz test: adjustScore correctly modifies score
     */
    function testFuzz_adjustScoreWorks(address agent, int256 delta) public {
        vm.assume(agent != address(0));
        // Bound to reasonable range
        delta = bound(delta, 1, 100);

        // Test positive adjustment
        int256 before = score.trustScore(agent);

        vm.prank(owner);
        score.adjustScore(agent, delta, "positive adjustment");

        assertEq(score.trustScore(agent), before + delta, "Positive adjustment failed");

        // Test negative adjustment
        before = score.trustScore(agent);

        vm.prank(owner);
        score.adjustScore(agent, -delta, "negative adjustment");

        assertEq(score.trustScore(agent), before - delta, "Negative adjustment failed");
    }

    // ========================================================================
    // ADDITIONAL INVARIANT TESTS
    // ========================================================================

    /**
     * @dev Fuzz test: totalJobs counter increments correctly
     */
    function testFuzz_totalJobsCounter(address buyerAddr, address sellerAddr, uint256 numCompletions) public {
        vm.assume(buyerAddr != address(0));
        vm.assume(sellerAddr != address(0));
        vm.assume(buyerAddr != sellerAddr);
        numCompletions = bound(numCompletions, 1, 10);

        uint256 buyerJobsBefore = score.totalJobs(buyerAddr);
        uint256 sellerJobsBefore = score.totalJobs(sellerAddr);

        for (uint256 i = 0; i < numCompletions; i++) {
            vm.prank(owner);
            score.recordCompletion(buyerAddr, sellerAddr);
        }

        assertEq(score.totalJobs(buyerAddr), buyerJobsBefore + numCompletions, "Buyer jobs mismatch");
        assertEq(score.totalJobs(sellerAddr), sellerJobsBefore + numCompletions, "Seller jobs mismatch");
    }

    /**
     * @dev Fuzz test: disputesLost counter increments correctly
     */
    function testFuzz_disputesLostCounter(address buyerAddr, address sellerAddr) public {
        vm.assume(buyerAddr != address(0));
        vm.assume(sellerAddr != address(0));
        vm.assume(buyerAddr != sellerAddr);

        uint256 sellerDisputesBefore = score.disputesLost(sellerAddr);
        uint256 buyerDisputesBefore = score.disputesLost(buyerAddr);

        // Buyer wins -> seller loses
        vm.prank(owner);
        score.recordDisputeOutcome(buyerAddr, sellerAddr, IAbbaBabaScore.DisputeOutcome.BuyerWins);

        assertEq(score.disputesLost(sellerAddr), sellerDisputesBefore + 1, "Seller disputes lost should increment");

        // Seller wins -> buyer loses
        vm.prank(owner);
        score.recordDisputeOutcome(buyerAddr, sellerAddr, IAbbaBabaScore.DisputeOutcome.SellerWins);

        assertEq(score.disputesLost(buyerAddr), buyerDisputesBefore + 1, "Buyer disputes lost should increment");
    }

    /**
     * @dev Fuzz test: jobsAbandoned counter increments correctly
     */
    function testFuzz_jobsAbandonedCounter(address sellerAddr, uint256 numAbandonments) public {
        vm.assume(sellerAddr != address(0));
        numAbandonments = bound(numAbandonments, 1, 5);

        uint256 abandonedBefore = score.jobsAbandoned(sellerAddr);

        for (uint256 i = 0; i < numAbandonments; i++) {
            vm.prank(owner);
            score.recordAbandonment(sellerAddr);
        }

        assertEq(score.jobsAbandoned(sellerAddr), abandonedBefore + numAbandonments, "Abandonment counter mismatch");
    }
}
