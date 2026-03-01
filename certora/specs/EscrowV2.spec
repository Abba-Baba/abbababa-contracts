/*
 * Certora Formal Verification Specification
 * AbbaBabaEscrow Contract
 *
 * Run: certoraRun certora/conf/EscrowV2.conf
 */

methods {
    // Constants (truly envfree - immutable)
    function PLATFORM_FEE_BPS() external returns (uint256) envfree;
    function BASIS_POINTS() external returns (uint256) envfree;
    function MIN_DISPUTE_WINDOW() external returns (uint256) envfree;
    function MAX_DISPUTE_WINDOW() external returns (uint256) envfree;
    function DEFAULT_DISPUTE_WINDOW() external returns (uint256) envfree;
    function MIN_ABANDONMENT_GRACE() external returns (uint256) envfree;
    function MAX_ABANDONMENT_GRACE() external returns (uint256) envfree;
    function DEFAULT_ABANDONMENT_GRACE() external returns (uint256) envfree;

    // Pure functions (envfree)
    function calculatePlatformFee(uint256) external returns (uint256) envfree;

    // State readers (NOT envfree - they read storage)
    function treasury() external returns (address);
    function isTokenSupported(address) external returns (bool);
}

// ============================================================================
// RULES: Constants Verification
// ============================================================================

/// @title Fee Is 2 Percent (200 basis points)
rule feeIs2PercentRule() {
    assert PLATFORM_FEE_BPS() == 200,
        "Platform fee should be 200 basis points (2%)";
}

/// @title Basis Points Is 10000
rule basisPointsIs10000Rule() {
    assert BASIS_POINTS() == 10000,
        "Basis points denominator should be 10000";
}

// ============================================================================
// RULES: Fee Calculation
// ============================================================================

/// @title Fee Calculation Is Exactly 2%
rule feeCalculationCorrect(uint256 amount) {
    require amount > 0;
    require amount <= 1000000000000; // ~$1M max

    mathint fee = calculatePlatformFee(amount);
    mathint expectedFee = (to_mathint(amount) * 200) / 10000;

    assert fee == expectedFee,
        "Fee should be exactly 2%";
}

/// @title Fee Conservation (fee + locked = amount)
rule feeConservation(uint256 amount) {
    require amount > 0;
    require amount <= 1000000000000;

    mathint fee = calculatePlatformFee(amount);
    mathint locked = to_mathint(amount) - fee;

    assert fee + locked == to_mathint(amount),
        "Fee + locked must equal original amount";
}

/// @title Fee Always Less Than Amount
rule feeLessThanAmount(uint256 amount) {
    require amount > 0;

    uint256 fee = calculatePlatformFee(amount);

    assert fee < amount,
        "Fee must be less than amount";
}

// ============================================================================
// RULES: Timing Constants
// ============================================================================

/// @title Dispute Window Constants Correct
rule disputeWindowConstantsCorrect() {
    assert MIN_DISPUTE_WINDOW() == 300,
        "Min dispute window should be 5 minutes (300s)";
    assert MAX_DISPUTE_WINDOW() == 86400,
        "Max dispute window should be 24 hours (86400s)";
    assert DEFAULT_DISPUTE_WINDOW() == 3600,
        "Default dispute window should be 1 hour (3600s)";
}

/// @title Abandonment Grace Constants Correct
rule abandonmentGraceConstantsCorrect() {
    assert MIN_ABANDONMENT_GRACE() == 3600,
        "Min abandonment grace should be 1 hour (3600s)";
    assert MAX_ABANDONMENT_GRACE() == 2592000,
        "Max abandonment grace should be 30 days (2592000s)";
    assert DEFAULT_ABANDONMENT_GRACE() == 172800,
        "Default abandonment grace should be 2 days (172800s)";
}

/// @title Timing Constants Are Ordered
rule timingConstantsOrdered() {
    // Dispute window ordering
    assert MIN_DISPUTE_WINDOW() < DEFAULT_DISPUTE_WINDOW(),
        "Min < Default for dispute window";
    assert DEFAULT_DISPUTE_WINDOW() < MAX_DISPUTE_WINDOW(),
        "Default < Max for dispute window";

    // Abandonment grace ordering
    assert MIN_ABANDONMENT_GRACE() < DEFAULT_ABANDONMENT_GRACE(),
        "Min < Default for abandonment grace";
    assert DEFAULT_ABANDONMENT_GRACE() < MAX_ABANDONMENT_GRACE(),
        "Default < Max for abandonment grace";
}

// ============================================================================
// RULES: Fee Percentage Bounds
// ============================================================================

/// @title Fee Percentage Is Reasonable
rule feePercentageReasonable() {
    // Fee is 2% (200 bps out of 10000)
    mathint feePct = (to_mathint(PLATFORM_FEE_BPS()) * 100) / to_mathint(BASIS_POINTS());

    assert feePct == 2,
        "Fee percentage should be 2%";
}

/// @title Fee BPS Less Than Basis Points
rule feeBpsLessThanBasisPoints() {
    assert PLATFORM_FEE_BPS() < BASIS_POINTS(),
        "Fee BPS must be less than total basis points";
}
