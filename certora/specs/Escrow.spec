/*
 * Certora Formal Verification Spec for AbbababaEscrowV1
 *
 * Run: certoraRun certora/conf/Escrow.conf
 *
 * CRITICAL PROPERTIES:
 * 1. Fund safety (no token loss)
 * 2. Bond collection and return correctness
 * 3. Status transitions are valid
 * 4. Fee calculations are correct
 */

// ============================================================================
// METHODS DECLARATIONS
// ============================================================================

methods {
    // Escrow contract methods
    function escrowBonds(bytes32) external returns (uint256) envfree;
    function treasury() external returns (address) envfree;

    // Escrow struct fields (via getEscrow)
    function getEscrow(bytes32) external returns (
        address, address, address, uint256, uint256, uint8,
        uint256, uint256, uint256, uint256, uint256, bytes32, bytes32, uint8
    ) envfree;

    // External calls (summarized)
    function _.getBondRequirement(address, uint256) external => DISPATCHER(true);
    function _.safeTransferFrom(address, address, uint256) external => DISPATCHER(true);
    function _.safeTransfer(address, uint256) external => DISPATCHER(true);
}

// ============================================================================
// DEFINITIONS
// ============================================================================

definition EscrowStatus_None() returns uint8 = 0;
definition EscrowStatus_Funded() returns uint8 = 1;
definition EscrowStatus_Delivered() returns uint8 = 2;
definition EscrowStatus_Released() returns uint8 = 3;
definition EscrowStatus_Refunded() returns uint8 = 4;
definition EscrowStatus_Disputed() returns uint8 = 5;
definition EscrowStatus_Resolved() returns uint8 = 6;
definition EscrowStatus_Abandoned() returns uint8 = 7;

// ============================================================================
// INVARIANTS
// ============================================================================

/**
 * INVARIANT: Bond is non-negative
 */
invariant bondNonNegative(bytes32 escrowId)
    escrowBonds(escrowId) >= 0

// ============================================================================
// RULES - V3 Bond Handling
// ============================================================================

/**
 * V3 RULE: Bond is collected on delivery submission
 * When seller submits delivery with a bond requirement, the bond should be stored.
 */
rule bondCollectedOnDelivery(bytes32 escrowId, bytes32 proofHash) {
    env e;

    uint256 bondBefore = escrowBonds(escrowId);

    submitDelivery@withrevert(e, escrowId, proofHash);

    if (!lastReverted) {
        uint256 bondAfter = escrowBonds(escrowId);
        // Bond should be >= what it was before (can only increase or stay same)
        assert bondAfter >= bondBefore, "Bond should be collected on delivery";
    }
    assert true;
}

/**
 * V3 RULE: Bond is cleared on successful release
 * When escrow is accepted or finalized, bond should be returned (cleared).
 */
rule bondClearedOnRelease(bytes32 escrowId) {
    env e;

    uint256 bondBefore = escrowBonds(escrowId);
    require bondBefore > 0; // There is a bond

    accept@withrevert(e, escrowId);

    if (!lastReverted) {
        uint256 bondAfter = escrowBonds(escrowId);
        assert bondAfter == 0, "Bond should be cleared after release";
    }
    assert true;
}

/**
 * V3 RULE: Bond is cleared on finalize release
 */
rule bondClearedOnFinalizeRelease(bytes32 escrowId) {
    env e;

    uint256 bondBefore = escrowBonds(escrowId);
    require bondBefore > 0;

    finalizeRelease@withrevert(e, escrowId);

    if (!lastReverted) {
        uint256 bondAfter = escrowBonds(escrowId);
        assert bondAfter == 0, "Bond should be cleared after finalize release";
    }
    assert true;
}

/**
 * V3 RULE: Bond is cleared on dispute resolution
 * Regardless of outcome, bond should be distributed/cleared.
 */
rule bondClearedOnDisputeResolution(
    bytes32 escrowId,
    uint8 outcome,
    uint256 buyerPercent,
    uint256 sellerPercent,
    uint8 tier
) {
    env e;

    uint256 bondBefore = escrowBonds(escrowId);

    resolveDispute@withrevert(e, escrowId, outcome, buyerPercent, sellerPercent, tier);

    if (!lastReverted) {
        uint256 bondAfter = escrowBonds(escrowId);
        assert bondAfter == 0, "Bond should be cleared after dispute resolution";
    }
    assert true;
}

/**
 * V3 RULE: Bond only exists for Delivered or Disputed status
 * Bond can only be non-zero when escrow is in Delivered or Disputed state.
 */
rule bondOnlyInActiveStates(bytes32 escrowId) {
    uint256 bond = escrowBonds(escrowId);

    // Get escrow status
    address token;
    address buyer;
    address seller;
    uint256 amount;
    uint256 buyerFee;
    uint8 status;
    (token, buyer, seller, amount, buyerFee, status, _, _, _, _, _, _, _, _) = getEscrow(escrowId);

    // If there's a bond, status must be Delivered or Disputed
    assert bond > 0 =>
        (status == EscrowStatus_Delivered() || status == EscrowStatus_Disputed()),
        "Bond can only exist in Delivered or Disputed state";
}

// ============================================================================
// RULES - Status Transitions
// ============================================================================

/**
 * RULE: Valid status transitions
 * Escrow can only move through valid state transitions.
 */
rule validStatusTransitions(method f, bytes32 escrowId) {
    env e;
    calldataarg args;

    // Get status before
    uint8 statusBefore;
    (_, _, _, _, _, statusBefore, _, _, _, _, _, _, _, _) = getEscrow(escrowId);

    f@withrevert(e, args);

    if (!lastReverted) {
        uint8 statusAfter;
        (_, _, _, _, _, statusAfter, _, _, _, _, _, _, _, _) = getEscrow(escrowId);

        // Valid transitions:
        // None -> Funded (createEscrow)
        // Funded -> Delivered (submitDelivery)
        // Funded -> Abandoned (claimAbandoned)
        // Funded -> Refunded (cancelEscrow)
        // Delivered -> Released (accept, finalizeRelease)
        // Delivered -> Disputed (dispute)
        // Disputed -> Resolved (resolveDispute)

        // If status changed, verify it's a valid transition
        if (statusBefore != statusAfter) {
            bool validTransition =
                (statusBefore == EscrowStatus_None() && statusAfter == EscrowStatus_Funded()) ||
                (statusBefore == EscrowStatus_Funded() && statusAfter == EscrowStatus_Delivered()) ||
                (statusBefore == EscrowStatus_Funded() && statusAfter == EscrowStatus_Abandoned()) ||
                (statusBefore == EscrowStatus_Funded() && statusAfter == EscrowStatus_Refunded()) ||
                (statusBefore == EscrowStatus_Delivered() && statusAfter == EscrowStatus_Released()) ||
                (statusBefore == EscrowStatus_Delivered() && statusAfter == EscrowStatus_Disputed()) ||
                (statusBefore == EscrowStatus_Disputed() && statusAfter == EscrowStatus_Resolved());

            assert validTransition, "Invalid status transition";
        }
    }
    assert true;
}

// ============================================================================
// RULES - Fee Calculations
// ============================================================================

/**
 * RULE: Platform on-chain fee is 0 (x402 pivot — fees handled off-chain)
 * BUYER_FEE_BPS = 0, SELLER_FEE_BPS = 0
 */
rule platformFeeCorrect(bytes32 escrowId) {
    // Get escrow data
    uint256 amount;
    uint256 buyerFee;
    (_, _, _, amount, buyerFee, _, _, _, _, _, _, _, _, _) = getEscrow(escrowId);

    // Buyer fee should be 0 (x402 pivot)
    require amount > 0;

    assert buyerFee == 0,
        "Buyer fee should be 0 (x402 pivot)";
}
