// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import "forge-std/Test.sol";
import "forge-std/console.sol";
import "../../contracts/AbbaBabaEscrow.sol";
import "../../contracts/AbbaBabaScore.sol";
import "../MockERC20.sol";
import "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";

/**
 * @title FuzzEscrowV2Test
 * @dev Foundry fuzz tests for AbbaBabaEscrow
 *
 * Tests V2 escrow invariants:
 * 1. Fee calculation (2% always correct)
 * 2. Escrow creation flow
 * 3. Max job enforcement
 * 4. Dispute resolution outcomes
 * 5. Abandonment refund
 *
 * Run: forge test --match-path test/foundry/FuzzEscrowV2.t.sol --fuzz-runs 100000
 */
contract FuzzEscrowV2Test is Test {
    AbbaBabaEscrow public escrow;
    AbbaBabaScore public scoreContract;
    MockERC20 public usdc;

    address public owner = address(1);
    address public treasury = address(2);
    address public buyer = address(3);
    address public seller = address(4);
    address public resolver = address(5);

    uint256 constant PLATFORM_FEE_BPS = 200; // 2%
    uint256 constant BASIS_POINTS = 10000;

    function setUp() public {
        vm.startPrank(owner);

        // Deploy USDC
        usdc = new MockERC20("Mock USDC", "mUSDC", 6);

        // Deploy Score
        AbbaBabaScore scoreImpl = new AbbaBabaScore();
        bytes memory scoreInitData = abi.encodeCall(
            AbbaBabaScore.initialize,
            (owner)
        );
        ERC1967Proxy scoreProxy = new ERC1967Proxy(address(scoreImpl), scoreInitData);
        scoreContract = AbbaBabaScore(address(scoreProxy));

        // Deploy Escrow
        address[] memory tokens = new address[](1);
        tokens[0] = address(usdc);
        AbbaBabaEscrow escrowImpl = new AbbaBabaEscrow();
        bytes memory escrowInitData = abi.encodeCall(
            AbbaBabaEscrow.initialize,
            (treasury, address(scoreContract), tokens)
        );
        ERC1967Proxy escrowProxy = new ERC1967Proxy(address(escrowImpl), escrowInitData);
        escrow = AbbaBabaEscrow(address(escrowProxy));

        // Setup roles
        scoreContract.grantEscrowRole(address(escrow));
        escrow.grantRole(escrow.RESOLVER_ROLE(), resolver);

        // Fund buyer
        usdc.mint(buyer, 1_000_000e6);

        vm.stopPrank();
    }

    // ========================================================================
    // TEST 1: Fee Calculation
    // ========================================================================

    /**
     * @dev Fuzz test: 2% fee calculation is always correct
     */
    function testFuzz_feeCalculation(uint256 amount) public view {
        // Bound to reasonable amounts ($0.01 to $1M)
        amount = bound(amount, 1e4, 1_000_000e6);

        uint256 calculatedFee = escrow.calculatePlatformFee(amount);
        uint256 expectedFee = (amount * PLATFORM_FEE_BPS) / BASIS_POINTS;

        assertEq(calculatedFee, expectedFee, "Fee calculation mismatch");

        // Fee should always be less than amount
        assertLt(calculatedFee, amount, "Fee must be less than amount");

        // Fee + remaining should equal original (no funds lost)
        assertEq(calculatedFee + (amount - calculatedFee), amount, "Conservation check");
    }

    // ========================================================================
    // TEST 2: Escrow Creation
    // ========================================================================

    /**
     * @dev Fuzz test: escrow creation with valid parameters
     */
    function testFuzz_escrowCreation(uint256 amount, uint256 deadline) public {
        // Bound amount to seller's max job value ($10 for score 0)
        amount = bound(amount, 1e6, 10e6);
        deadline = bound(deadline, block.timestamp + 1 hours, block.timestamp + 365 days);

        bytes32 escrowId = keccak256(abi.encode(amount, deadline, block.timestamp));

        vm.startPrank(buyer);
        usdc.approve(address(escrow), amount);

        escrow.createEscrow(
            escrowId,
            seller,
            amount,
            address(usdc),
            deadline,
            0, // default dispute window
            0, // default abandonment grace
            keccak256("test criteria")
        );
        vm.stopPrank();

        // Verify escrow state
        (
            address token,
            address escrowBuyer,
            address escrowSeller,
            uint256 lockedAmount,
            uint256 platformFee,
            AbbaBabaEscrow.EscrowStatus status,
            , , , , , ,
        ) = escrow.getEscrow(escrowId);

        uint256 expectedFee = (amount * PLATFORM_FEE_BPS) / BASIS_POINTS;
        uint256 expectedLocked = amount - expectedFee;

        assertEq(token, address(usdc), "Token mismatch");
        assertEq(escrowBuyer, buyer, "Buyer mismatch");
        assertEq(escrowSeller, seller, "Seller mismatch");
        assertEq(lockedAmount, expectedLocked, "Locked amount mismatch");
        assertEq(platformFee, expectedFee, "Platform fee mismatch");
        assertEq(uint8(status), uint8(AbbaBabaEscrow.EscrowStatus.Funded), "Status should be Funded");

        // Verify treasury received fee
        assertEq(usdc.balanceOf(treasury), expectedFee, "Treasury should have fee");
    }

    // ========================================================================
    // TEST 3: Max Job Enforcement
    // ========================================================================

    /**
     * @dev Fuzz test: escrow rejects amounts exceeding seller's max job value
     */
    function testFuzz_maxJobEnforcement(uint256 amount) public {
        // Amount above seller's max ($10 for score 0)
        amount = bound(amount, 11e6, 1000e6);

        bytes32 escrowId = keccak256(abi.encode(amount, block.timestamp));

        vm.startPrank(buyer);
        usdc.approve(address(escrow), amount);

        vm.expectRevert("Exceeds seller max job value");
        escrow.createEscrow(
            escrowId,
            seller,
            amount,
            address(usdc),
            block.timestamp + 7 days,
            0,
            0,
            keccak256("test")
        );
        vm.stopPrank();
    }

    // ========================================================================
    // TEST 4: Dispute Resolution
    // ========================================================================

    /**
     * @dev Fuzz test: dispute resolution distributes funds correctly
     */
    function testFuzz_disputeResolution(uint8 outcomeIndex, uint256 buyerPct) public {
        // Bound outcome to valid values (1-3)
        outcomeIndex = uint8(bound(outcomeIndex, 1, 3));
        AbbaBabaEscrow.DisputeOutcome outcome = AbbaBabaEscrow.DisputeOutcome(outcomeIndex);

        // For Split, bound percentages
        buyerPct = bound(buyerPct, 0, 100);
        uint256 sellerPct = 100 - buyerPct;

        // Create and fund escrow
        uint256 amount = 10e6; // $10
        bytes32 escrowId = keccak256(abi.encode(amount, outcomeIndex, buyerPct));

        vm.startPrank(buyer);
        usdc.approve(address(escrow), amount);
        escrow.createEscrow(
            escrowId,
            seller,
            amount,
            address(usdc),
            block.timestamp + 7 days,
            0,
            0,
            keccak256("test")
        );
        vm.stopPrank();

        // Seller delivers
        vm.prank(seller);
        escrow.submitDelivery(escrowId, keccak256("proof"));

        // Buyer disputes
        vm.prank(buyer);
        escrow.dispute(escrowId);

        // Get locked amount for calculations
        (, , , uint256 lockedAmount, , , , , , , , , ) = escrow.getEscrow(escrowId);

        uint256 buyerBalanceBefore = usdc.balanceOf(buyer);
        uint256 sellerBalanceBefore = usdc.balanceOf(seller);

        // Resolve dispute
        vm.prank(resolver);
        if (outcome == AbbaBabaEscrow.DisputeOutcome.Split) {
            escrow.resolveDispute(escrowId, outcome, buyerPct, sellerPct);
        } else {
            escrow.resolveDispute(escrowId, outcome, 0, 0);
        }

        uint256 buyerBalanceAfter = usdc.balanceOf(buyer);
        uint256 sellerBalanceAfter = usdc.balanceOf(seller);

        if (outcome == AbbaBabaEscrow.DisputeOutcome.BuyerRefund) {
            assertEq(buyerBalanceAfter - buyerBalanceBefore, lockedAmount, "Buyer should get full refund");
            assertEq(sellerBalanceAfter, sellerBalanceBefore, "Seller should get nothing");
        } else if (outcome == AbbaBabaEscrow.DisputeOutcome.SellerPaid) {
            assertEq(sellerBalanceAfter - sellerBalanceBefore, lockedAmount, "Seller should get full payment");
            assertEq(buyerBalanceAfter, buyerBalanceBefore, "Buyer should get nothing");
        } else if (outcome == AbbaBabaEscrow.DisputeOutcome.Split) {
            uint256 expectedBuyerRefund = (lockedAmount * buyerPct) / 100;
            uint256 expectedSellerPayout = lockedAmount - expectedBuyerRefund;

            assertEq(buyerBalanceAfter - buyerBalanceBefore, expectedBuyerRefund, "Buyer split mismatch");
            assertEq(sellerBalanceAfter - sellerBalanceBefore, expectedSellerPayout, "Seller split mismatch");
        }
    }

    // ========================================================================
    // TEST 5: Abandonment Refund
    // ========================================================================

    /**
     * @dev Fuzz test: abandonment refunds buyer correctly
     */
    function testFuzz_abandonmentRefund(uint256 amount) public {
        // Bound amount to valid range
        amount = bound(amount, 1e6, 10e6);

        bytes32 escrowId = keccak256(abi.encode(amount, "abandonment"));
        uint256 deadline = block.timestamp + 1 days;

        // Create escrow
        vm.startPrank(buyer);
        usdc.approve(address(escrow), amount);
        escrow.createEscrow(
            escrowId,
            seller,
            amount,
            address(usdc),
            deadline,
            0,
            0, // use default abandonment grace (2 days)
            keccak256("test")
        );
        vm.stopPrank();

        // Get locked amount
        (, , , uint256 lockedAmount, , , , , , uint256 abandonmentGrace, , , ) = escrow.getEscrow(escrowId);

        uint256 buyerBalanceBefore = usdc.balanceOf(buyer);

        // Warp past deadline + grace period
        vm.warp(deadline + abandonmentGrace + 1);

        // Claim abandoned
        escrow.claimAbandoned(escrowId);

        uint256 buyerBalanceAfter = usdc.balanceOf(buyer);

        assertEq(buyerBalanceAfter - buyerBalanceBefore, lockedAmount, "Buyer should get full refund");

        // Verify status
        (, , , , , AbbaBabaEscrow.EscrowStatus status, , , , , , , ) = escrow.getEscrow(escrowId);
        assertEq(uint8(status), uint8(AbbaBabaEscrow.EscrowStatus.Abandoned), "Status should be Abandoned");
    }

    // ========================================================================
    // ADDITIONAL TESTS
    // ========================================================================

    /**
     * @dev Fuzz test: accept releases funds to seller
     */
    function testFuzz_acceptReleasesFunds(uint256 amount) public {
        amount = bound(amount, 1e6, 10e6);

        bytes32 escrowId = keccak256(abi.encode(amount, "accept"));

        // Create escrow
        vm.startPrank(buyer);
        usdc.approve(address(escrow), amount);
        escrow.createEscrow(
            escrowId,
            seller,
            amount,
            address(usdc),
            block.timestamp + 7 days,
            0,
            0,
            keccak256("test")
        );
        vm.stopPrank();

        // Seller delivers
        vm.prank(seller);
        escrow.submitDelivery(escrowId, keccak256("proof"));

        // Get locked amount
        (, , , uint256 lockedAmount, , , , , , , , , ) = escrow.getEscrow(escrowId);
        uint256 sellerBalanceBefore = usdc.balanceOf(seller);

        // Buyer accepts
        vm.prank(buyer);
        escrow.accept(escrowId);

        uint256 sellerBalanceAfter = usdc.balanceOf(seller);

        assertEq(sellerBalanceAfter - sellerBalanceBefore, lockedAmount, "Seller should receive locked amount");
    }

    /**
     * @dev Fuzz test: finalize releases after dispute window
     */
    function testFuzz_finalizeAfterDisputeWindow(uint256 amount) public {
        amount = bound(amount, 1e6, 10e6);

        bytes32 escrowId = keccak256(abi.encode(amount, "finalize"));

        // Create escrow
        vm.startPrank(buyer);
        usdc.approve(address(escrow), amount);
        escrow.createEscrow(
            escrowId,
            seller,
            amount,
            address(usdc),
            block.timestamp + 7 days,
            0, // default 1 hour dispute window
            0,
            keccak256("test")
        );
        vm.stopPrank();

        // Seller delivers
        vm.prank(seller);
        escrow.submitDelivery(escrowId, keccak256("proof"));

        // Get locked amount and dispute window
        (, , , uint256 lockedAmount, , , , , uint256 disputeWindow, , , , ) = escrow.getEscrow(escrowId);
        uint256 sellerBalanceBefore = usdc.balanceOf(seller);

        // Warp past dispute window
        vm.warp(block.timestamp + disputeWindow + 1);

        // Anyone can finalize
        escrow.finalizeRelease(escrowId);

        uint256 sellerBalanceAfter = usdc.balanceOf(seller);

        assertEq(sellerBalanceAfter - sellerBalanceBefore, lockedAmount, "Seller should receive locked amount");
    }
}
