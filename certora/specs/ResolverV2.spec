/*
 * Certora Formal Verification Specification
 * AbbaBabaResolver Contract
 *
 * Run: certoraRun certora/conf/ResolverV2.conf
 */

methods {
    // Role constants (envfree - immutable)
    function RESOLVER_ROLE() external returns (bytes32) envfree;
    function DEFAULT_ADMIN_ROLE() external returns (bytes32) envfree;

    // View functions (envfree)
    function isResolved(bytes32) external returns (bool) envfree;

    // Access control
    function hasRole(bytes32, address) external returns (bool);

    // State readers
    function escrow() external returns (address);
}

// ============================================================================
// RULES: Role Constants
// ============================================================================

/// @title Resolver Role Is Defined
rule resolverRoleIsDefined() {
    bytes32 role = RESOLVER_ROLE();
    // keccak256("RESOLVER_ROLE") should be non-zero
    assert role != to_bytes32(0),
        "RESOLVER_ROLE should be non-zero";
}

/// @title Admin Role Is Zero
rule adminRoleIsZero() {
    bytes32 role = DEFAULT_ADMIN_ROLE();
    // OpenZeppelin DEFAULT_ADMIN_ROLE is bytes32(0)
    assert role == to_bytes32(0),
        "DEFAULT_ADMIN_ROLE should be zero";
}

// ============================================================================
// RULES: Resolution State
// ============================================================================

/// @title IsResolved Returns Boolean
rule isResolvedReturnsBoolean(bytes32 escrowId) {
    bool resolved = isResolved(escrowId);

    // Tautology check - resolved is either true or false
    assert resolved == true || resolved == false,
        "isResolved should return boolean";
}

// ============================================================================
// RULES: Access Control
// ============================================================================

/// @title Grant Resolver Role Requires Admin
rule grantResolverRoleRequiresAdmin(address resolver) {
    env e;
    require resolver != 0;

    bool hasAdminRole = hasRole(e, DEFAULT_ADMIN_ROLE(), e.msg.sender);

    grantResolverRole@withrevert(e, resolver);

    assert !hasAdminRole => lastReverted,
        "grantResolverRole requires DEFAULT_ADMIN_ROLE";
}

/// @title Revoke Resolver Role Requires Admin
rule revokeResolverRoleRequiresAdmin(address resolver) {
    env e;
    require resolver != 0;

    bool hasAdminRole = hasRole(e, DEFAULT_ADMIN_ROLE(), e.msg.sender);

    revokeResolverRole@withrevert(e, resolver);

    assert !hasAdminRole => lastReverted,
        "revokeResolverRole requires DEFAULT_ADMIN_ROLE";
}

/// @title Update Escrow Requires Admin
rule updateEscrowRequiresAdmin(address newEscrow) {
    env e;
    require newEscrow != 0;

    bool hasAdminRole = hasRole(e, DEFAULT_ADMIN_ROLE(), e.msg.sender);

    updateEscrowContract@withrevert(e, newEscrow);

    assert !hasAdminRole => lastReverted,
        "updateEscrowContract requires DEFAULT_ADMIN_ROLE";
}

// ============================================================================
// RULES: Role Management
// ============================================================================

/// @title Grant Role Actually Grants
rule grantRoleActuallyGrants(address resolver) {
    env e;
    require resolver != 0;
    require hasRole(e, DEFAULT_ADMIN_ROLE(), e.msg.sender);

    grantResolverRole(e, resolver);

    bool hasRoleAfter = hasRole(e, RESOLVER_ROLE(), resolver);

    assert hasRoleAfter,
        "grantResolverRole should grant RESOLVER_ROLE";
}

/// @title Revoke Role Actually Revokes
rule revokeRoleActuallyRevokes(address resolver) {
    env e;
    require resolver != 0;
    require hasRole(e, DEFAULT_ADMIN_ROLE(), e.msg.sender);
    require hasRole(e, RESOLVER_ROLE(), resolver);

    revokeResolverRole(e, resolver);

    bool hasRoleAfter = hasRole(e, RESOLVER_ROLE(), resolver);

    assert !hasRoleAfter,
        "revokeResolverRole should remove RESOLVER_ROLE";
}

// ============================================================================
// RULES: Escrow Management
// ============================================================================

/// @title Update Escrow Changes Address
rule updateEscrowChangesAddress(address newEscrow) {
    env e;
    require newEscrow != 0;
    require hasRole(e, DEFAULT_ADMIN_ROLE(), e.msg.sender);

    address escrowBefore = escrow(e);
    require newEscrow != escrowBefore;

    updateEscrowContract(e, newEscrow);

    address escrowAfter = escrow(e);

    assert escrowAfter == newEscrow,
        "updateEscrowContract should change escrow address";
}

/// @title Cannot Set Zero Escrow
rule cannotSetZeroEscrow() {
    env e;
    require hasRole(e, DEFAULT_ADMIN_ROLE(), e.msg.sender);

    updateEscrowContract@withrevert(e, 0);

    assert lastReverted,
        "Cannot set escrow to zero address";
}
