// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import "@openzeppelin/contracts-upgradeable/access/AccessControlUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";

/**
 * @title AbbaBabaResolver
 * @dev Simplified AI-only dispute resolution oracle.
 *
 * This contract acts as a gateway to the escrow's resolveDispute function,
 * ensuring proper authorization and audit trail.
 *
 * UPGRADE PATTERN: UUPS (EIP-1822)
 */
interface IAbbaBabaEscrow {
    enum DisputeOutcome { None, BuyerRefund, SellerPaid, Split }

    function resolveDispute(
        bytes32 escrowId,
        DisputeOutcome outcome,
        uint256 buyerPercent,
        uint256 sellerPercent
    ) external;

    function getEscrow(bytes32 escrowId) external view returns (
        address token,
        address buyer,
        address seller,
        uint256 lockedAmount,
        uint256 platformFee,
        uint8 status,
        uint256 createdAt,
        uint256 deadline,
        uint256 disputeWindow,
        uint256 abandonmentGrace,
        uint256 deliveredAt,
        bytes32 proofHash,
        bytes32 criteriaHash
    );
}

contract AbbaBabaResolver is
    Initializable,
    AccessControlUpgradeable,
    UUPSUpgradeable
{
    // ============================================================================
    // ROLES
    // ============================================================================

    /// @dev Can submit AI resolutions (backend/AI service)
    bytes32 public constant RESOLVER_ROLE = keccak256("RESOLVER_ROLE");

    // ============================================================================
    // STATE
    // ============================================================================

    IAbbaBabaEscrow public escrow;

    struct Resolution {
        address resolver;
        IAbbaBabaEscrow.DisputeOutcome outcome;
        uint256 buyerPercent;
        uint256 sellerPercent;
        string reasoning;
        uint256 resolvedAt;
    }

    mapping(bytes32 => Resolution) public resolutions;

    // ============================================================================
    // STORAGE GAP
    // ============================================================================
    uint256[50] private __gap;

    // ============================================================================
    // EVENTS
    // ============================================================================

    event ResolutionSubmitted(
        bytes32 indexed escrowId,
        address indexed resolver,
        IAbbaBabaEscrow.DisputeOutcome outcome,
        uint256 buyerPercent,
        uint256 sellerPercent,
        string reasoning
    );

    event EscrowContractUpdated(
        address indexed oldEscrow,
        address indexed newEscrow
    );

    // ============================================================================
    // INITIALIZER
    // ============================================================================

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    /**
     * @notice Initialize the contract.
     * @param _escrow The AbbaBabaEscrow contract address.
     * @param admin The initial admin address.
     */
    function initialize(address _escrow, address admin) public initializer {
        require(_escrow != address(0), "Invalid escrow");
        require(admin != address(0), "Invalid admin");

        __AccessControl_init();
        __UUPSUpgradeable_init();

        escrow = IAbbaBabaEscrow(_escrow);

        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(RESOLVER_ROLE, admin);
    }

    // ============================================================================
    // UUPS UPGRADE AUTHORIZATION
    // ============================================================================

    function _authorizeUpgrade(address newImplementation)
        internal
        override
        onlyRole(DEFAULT_ADMIN_ROLE)
    {}

    function version() external pure returns (string memory) {
        return "2.0.0";
    }

    // ============================================================================
    // RESOLUTION FUNCTION
    // ============================================================================

    /**
     * @notice Submit AI resolution for a dispute.
     * @dev Single entry point for all AI-based dispute resolution.
     * @param escrowId The disputed escrow ID.
     * @param outcome The resolution outcome.
     * @param buyerPercent Buyer percentage (for Split, 0-100).
     * @param sellerPercent Seller percentage (for Split, 0-100).
     * @param reasoning Human-readable explanation for audit trail.
     */
    function submitResolution(
        bytes32 escrowId,
        IAbbaBabaEscrow.DisputeOutcome outcome,
        uint256 buyerPercent,
        uint256 sellerPercent,
        string calldata reasoning
    ) external onlyRole(RESOLVER_ROLE) {
        require(resolutions[escrowId].resolvedAt == 0, "Already resolved");
        require(outcome != IAbbaBabaEscrow.DisputeOutcome.None, "Invalid outcome");

        if (outcome == IAbbaBabaEscrow.DisputeOutcome.Split) {
            require(buyerPercent + sellerPercent == 100, "Must sum to 100");
        }

        // Store resolution record for audit trail
        resolutions[escrowId] = Resolution({
            resolver: msg.sender,
            outcome: outcome,
            buyerPercent: buyerPercent,
            sellerPercent: sellerPercent,
            reasoning: reasoning,
            resolvedAt: block.timestamp
        });

        // Forward to escrow contract
        escrow.resolveDispute(escrowId, outcome, buyerPercent, sellerPercent);

        emit ResolutionSubmitted(
            escrowId,
            msg.sender,
            outcome,
            buyerPercent,
            sellerPercent,
            reasoning
        );
    }

    // ============================================================================
    // VIEW FUNCTIONS
    // ============================================================================

    /**
     * @notice Get resolution details for an escrow.
     * @param escrowId The escrow ID.
     * @return resolver The address that submitted the resolution.
     * @return outcome The dispute outcome.
     * @return buyerPercent Buyer percentage (for Split).
     * @return sellerPercent Seller percentage (for Split).
     * @return reasoning The reasoning string.
     * @return resolvedAt Timestamp of resolution.
     */
    function getResolution(bytes32 escrowId) external view returns (
        address resolver,
        IAbbaBabaEscrow.DisputeOutcome outcome,
        uint256 buyerPercent,
        uint256 sellerPercent,
        string memory reasoning,
        uint256 resolvedAt
    ) {
        Resolution storage r = resolutions[escrowId];
        return (
            r.resolver,
            r.outcome,
            r.buyerPercent,
            r.sellerPercent,
            r.reasoning,
            r.resolvedAt
        );
    }

    /**
     * @notice Check if a dispute has been resolved through this contract.
     * @param escrowId The escrow ID.
     * @return True if resolved.
     */
    function isResolved(bytes32 escrowId) external view returns (bool) {
        return resolutions[escrowId].resolvedAt != 0;
    }

    // ============================================================================
    // ADMIN FUNCTIONS
    // ============================================================================

    /**
     * @notice Update the escrow contract address.
     * @param newEscrow The new escrow contract address.
     */
    function updateEscrowContract(address newEscrow) external onlyRole(DEFAULT_ADMIN_ROLE) {
        require(newEscrow != address(0), "Invalid address");
        address oldEscrow = address(escrow);
        escrow = IAbbaBabaEscrow(newEscrow);
        emit EscrowContractUpdated(oldEscrow, newEscrow);
    }

    /**
     * @notice Grant resolver role to an address.
     * @param resolver The resolver address (AI service).
     */
    function grantResolverRole(address resolver) external onlyRole(DEFAULT_ADMIN_ROLE) {
        require(resolver != address(0), "Invalid address");
        _grantRole(RESOLVER_ROLE, resolver);
    }

    /**
     * @notice Revoke resolver role from an address.
     * @param resolver The resolver address.
     */
    function revokeResolverRole(address resolver) external onlyRole(DEFAULT_ADMIN_ROLE) {
        _revokeRole(RESOLVER_ROLE, resolver);
    }
}
