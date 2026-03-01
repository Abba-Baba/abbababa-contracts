// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import "@openzeppelin/contracts-upgradeable/access/AccessControlUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/utils/ReentrancyGuardUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/utils/PausableUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "./interfaces/IAbbaBabaScore.sol";

/**
 * @title AbbaBabaEscrow
 * @dev Pure escrow contract with 2% platform fee.
 *
 * FEE MODEL:
 * - 2% platform fee (hardcoded)
 * - Deducted at escrow creation
 * - Example: $100 job → $2 to treasury, $98 locked → seller gets $98
 *
 * ESCROW FLOW:
 * 1. Buyer creates escrow ($100 → $2 to treasury, $98 locked)
 * 2. Seller delivers (proof hash)
 * 3a. Buyer accepts → Seller gets $98, both +1 score
 * 3b. Buyer disputes → AI resolves
 *     - BuyerRefund: Buyer gets $98, buyer +1, seller -3
 *     - SellerPaid: Seller gets $98, seller +1, buyer -3
 *     - Split: Money split per %, no score change
 * 3c. Timeout (no dispute) → Auto-release $98 to seller
 * 4. Abandoned (no delivery) → Buyer gets $98, seller -5 score
 *
 * STATE MACHINE:
 * None → Funded → Delivered → Released
 *                     ↓
 *                Disputed → Resolved
 *
 * Funded → Abandoned (deadline + grace) → Refunded
 *
 * UPGRADE PATTERN: UUPS (EIP-1822)
 */
contract AbbaBabaEscrow is
    Initializable,
    AccessControlUpgradeable,
    ReentrancyGuardUpgradeable,
    PausableUpgradeable,
    UUPSUpgradeable
{
    using SafeERC20 for IERC20;

    // ============================================================================
    // ROLES
    // ============================================================================

    bytes32 public constant RESOLVER_ROLE = keccak256("RESOLVER_ROLE");
    bytes32 public constant TREASURY_ROLE = keccak256("TREASURY_ROLE");
    bytes32 public constant PAUSER_ROLE = keccak256("PAUSER_ROLE");

    // ============================================================================
    // CONSTANTS
    // ============================================================================

    /// @dev Platform fee: 2% (200 basis points)
    uint256 public constant PLATFORM_FEE_BPS = 200;
    uint256 public constant BASIS_POINTS = 10000;

    /// @dev Timing configuration
    uint256 public constant MIN_DISPUTE_WINDOW = 5 minutes;
    uint256 public constant MAX_DISPUTE_WINDOW = 24 hours;
    uint256 public constant DEFAULT_DISPUTE_WINDOW = 1 hours;
    uint256 public constant MIN_ABANDONMENT_GRACE = 1 hours;
    uint256 public constant MAX_ABANDONMENT_GRACE = 30 days;
    uint256 public constant DEFAULT_ABANDONMENT_GRACE = 2 days;

    // ============================================================================
    // ENUMS & STRUCTS
    // ============================================================================

    enum EscrowStatus { None, Funded, Delivered, Released, Refunded, Disputed, Resolved, Abandoned }

    enum DisputeOutcome { None, BuyerRefund, SellerPaid, Split }

    struct EscrowTransaction {
        IERC20 token;
        address buyer;
        address seller;
        uint256 lockedAmount;     // Amount locked in escrow (after fee deduction)
        uint256 platformFee;      // Fee sent to treasury at creation
        EscrowStatus status;
        uint256 createdAt;
        uint256 deadline;
        uint256 disputeWindow;
        uint256 abandonmentGrace;
        uint256 deliveredAt;
        bytes32 proofHash;
        bytes32 criteriaHash;
    }

    // ============================================================================
    // STATE VARIABLES
    // ============================================================================

    address public treasury;
    IAbbaBabaScore public scoreContract;
    mapping(address => bool) public supportedTokens;
    mapping(bytes32 => EscrowTransaction) public escrows;

    // ============================================================================
    // STORAGE GAP
    // ============================================================================
    uint256[50] private __gap;

    // ============================================================================
    // EVENTS
    // ============================================================================

    event EscrowCreated(
        bytes32 indexed escrowId,
        address indexed buyer,
        address indexed seller,
        address token,
        uint256 lockedAmount,
        uint256 platformFee,
        uint256 deadline,
        uint256 disputeWindow,
        uint256 abandonmentGrace,
        bytes32 criteriaHash
    );

    event DeliverySubmitted(
        bytes32 indexed escrowId,
        address indexed seller,
        bytes32 proofHash,
        uint256 disputeWindowEnds
    );

    event EscrowAccepted(
        bytes32 indexed escrowId,
        address indexed buyer,
        uint256 sellerPayout
    );

    event EscrowFinalized(
        bytes32 indexed escrowId,
        address indexed caller,
        uint256 sellerPayout
    );

    event DisputeOpened(
        bytes32 indexed escrowId,
        address indexed buyer
    );

    event DisputeResolved(
        bytes32 indexed escrowId,
        DisputeOutcome outcome,
        uint256 buyerRefund,
        uint256 sellerPayout
    );

    event AbandonedClaimed(
        bytes32 indexed escrowId,
        address indexed buyer,
        uint256 refundAmount
    );

    event TreasuryUpdated(address indexed oldTreasury, address indexed newTreasury);
    event ScoreContractUpdated(address indexed oldScore, address indexed newScore);
    event TokenAdded(address indexed token);
    event TokenRemoved(address indexed token);

    // ============================================================================
    // INITIALIZER
    // ============================================================================

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    /**
     * @notice Initialize the contract.
     * @param _treasury Treasury address for fee collection.
     * @param _scoreContract AbbaBabaScore contract address.
     * @param _initialTokens Array of initially supported token addresses.
     */
    function initialize(
        address _treasury,
        address _scoreContract,
        address[] calldata _initialTokens
    ) public initializer {
        require(_treasury != address(0), "Invalid treasury");

        __AccessControl_init();
        __ReentrancyGuard_init();
        __Pausable_init();
        __UUPSUpgradeable_init();

        treasury = _treasury;
        scoreContract = IAbbaBabaScore(_scoreContract);

        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
        _grantRole(TREASURY_ROLE, msg.sender);
        _grantRole(PAUSER_ROLE, msg.sender);
        _grantRole(RESOLVER_ROLE, msg.sender);

        for (uint256 i = 0; i < _initialTokens.length; i++) {
            require(_initialTokens[i] != address(0), "Invalid token");
            supportedTokens[_initialTokens[i]] = true;
            emit TokenAdded(_initialTokens[i]);
        }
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
        return "2.2.0";
    }

    // ============================================================================
    // TOKEN MANAGEMENT
    // ============================================================================

    function addToken(address token) external onlyRole(DEFAULT_ADMIN_ROLE) {
        require(token != address(0), "Invalid token");
        require(!supportedTokens[token], "Already supported");
        supportedTokens[token] = true;
        emit TokenAdded(token);
    }

    function removeToken(address token) external onlyRole(DEFAULT_ADMIN_ROLE) {
        require(supportedTokens[token], "Not supported");
        supportedTokens[token] = false;
        emit TokenRemoved(token);
    }

    // ============================================================================
    // CORE ESCROW FUNCTIONS
    // ============================================================================

    /**
     * @notice Buyer creates and funds an escrow.
     * @dev 2% platform fee is deducted at creation and sent to treasury.
     * @param escrowId Unique transaction ID (generated off-chain).
     * @param seller The service provider address.
     * @param amount The total job price (fee will be deducted).
     * @param token The ERC-20 token address (must be whitelisted).
     * @param deadline Unix timestamp by which seller must deliver.
     * @param disputeWindow Time (seconds) buyer has to dispute after delivery. Pass 0 for default.
     * @param abandonmentGrace Time (seconds) after deadline before buyer can claim abandoned. Pass 0 for default.
     * @param criteriaHash keccak256 hash of the success_criteria JSON.
     */
    function createEscrow(
        bytes32 escrowId,
        address seller,
        uint256 amount,
        address token,
        uint256 deadline,
        uint256 disputeWindow,
        uint256 abandonmentGrace,
        bytes32 criteriaHash
    ) external nonReentrant whenNotPaused {
        require(escrows[escrowId].status == EscrowStatus.None, "Escrow exists");
        require(seller != address(0), "Invalid seller");
        require(seller != msg.sender, "Cannot escrow to self");
        require(amount > 0, "Amount must be > 0");
        require(supportedTokens[token], "Token not supported");
        require(deadline > block.timestamp, "Deadline must be future");

        // Apply defaults if 0, otherwise validate bounds
        uint256 resolvedDisputeWindow = disputeWindow == 0 ? DEFAULT_DISPUTE_WINDOW : disputeWindow;
        require(resolvedDisputeWindow >= MIN_DISPUTE_WINDOW, "Dispute window too short");
        require(resolvedDisputeWindow <= MAX_DISPUTE_WINDOW, "Dispute window too long");

        uint256 resolvedAbandonmentGrace = abandonmentGrace == 0 ? DEFAULT_ABANDONMENT_GRACE : abandonmentGrace;
        require(resolvedAbandonmentGrace >= MIN_ABANDONMENT_GRACE, "Abandonment grace too short");
        require(resolvedAbandonmentGrace <= MAX_ABANDONMENT_GRACE, "Abandonment grace too long");

        // Enforce max job value from score contract
        if (address(scoreContract) != address(0)) {
            uint256 maxJobValue = scoreContract.getMaxJobValue(seller);
            require(amount <= maxJobValue, "Exceeds seller max job value");
        }

        // Calculate 2% platform fee
        uint256 platformFee = (amount * PLATFORM_FEE_BPS) / BASIS_POINTS;
        uint256 lockedAmount = amount - platformFee;

        // Transfer total amount from buyer
        IERC20(token).safeTransferFrom(msg.sender, address(this), amount);

        // Send platform fee to treasury immediately
        IERC20(token).safeTransfer(treasury, platformFee);

        escrows[escrowId] = EscrowTransaction({
            token: IERC20(token),
            buyer: msg.sender,
            seller: seller,
            lockedAmount: lockedAmount,
            platformFee: platformFee,
            status: EscrowStatus.Funded,
            createdAt: block.timestamp,
            deadline: deadline,
            disputeWindow: resolvedDisputeWindow,
            abandonmentGrace: resolvedAbandonmentGrace,
            deliveredAt: 0,
            proofHash: bytes32(0),
            criteriaHash: criteriaHash
        });

        emit EscrowCreated(
            escrowId,
            msg.sender,
            seller,
            token,
            lockedAmount,
            platformFee,
            deadline,
            resolvedDisputeWindow,
            resolvedAbandonmentGrace,
            criteriaHash
        );
    }

    /**
     * @notice Seller submits delivery proof. Starts dispute window.
     * @param escrowId The transaction ID.
     * @param proofHash Hash of delivery proof (IPFS, transaction ID, etc).
     */
    function submitDelivery(
        bytes32 escrowId,
        bytes32 proofHash
    ) external nonReentrant whenNotPaused {
        EscrowTransaction storage txn = escrows[escrowId];
        require(txn.status == EscrowStatus.Funded, "Not funded");
        require(msg.sender == txn.seller, "Only seller");
        require(proofHash != bytes32(0), "Invalid proof");

        txn.status = EscrowStatus.Delivered;
        txn.deliveredAt = block.timestamp;
        txn.proofHash = proofHash;

        uint256 disputeWindowEnds = block.timestamp + txn.disputeWindow;

        emit DeliverySubmitted(escrowId, msg.sender, proofHash, disputeWindowEnds);
    }

    /**
     * @notice Buyer accepts delivery immediately. Releases funds to seller.
     * @param escrowId The transaction ID.
     */
    function accept(bytes32 escrowId) external nonReentrant whenNotPaused {
        EscrowTransaction storage txn = escrows[escrowId];
        require(txn.status == EscrowStatus.Delivered, "Not delivered");
        require(msg.sender == txn.buyer, "Only buyer");

        _releaseFunds(escrowId, true);
    }

    /**
     * @notice Anyone can finalize after dispute window expires.
     * @param escrowId The transaction ID.
     */
    function finalizeRelease(bytes32 escrowId) external nonReentrant whenNotPaused {
        EscrowTransaction storage txn = escrows[escrowId];
        require(txn.status == EscrowStatus.Delivered, "Not delivered");
        require(
            block.timestamp >= txn.deliveredAt + txn.disputeWindow,
            "Dispute window active"
        );

        _releaseFunds(escrowId, false);
    }

    /**
     * @dev Internal function to release funds to seller.
     */
    function _releaseFunds(bytes32 escrowId, bool isAcceptance) internal {
        EscrowTransaction storage txn = escrows[escrowId];
        txn.status = EscrowStatus.Released;

        uint256 sellerPayout = txn.lockedAmount;

        txn.token.safeTransfer(txn.seller, sellerPayout);

        // Update trust scores
        if (address(scoreContract) != address(0)) {
            scoreContract.recordCompletion(txn.buyer, txn.seller);
        }

        if (isAcceptance) {
            emit EscrowAccepted(escrowId, txn.buyer, sellerPayout);
        } else {
            emit EscrowFinalized(escrowId, msg.sender, sellerPayout);
        }
    }

    // ============================================================================
    // DISPUTE FUNCTIONS
    // ============================================================================

    /**
     * @notice Buyer disputes delivery within dispute window.
     * @param escrowId The transaction ID.
     */
    function dispute(bytes32 escrowId) external whenNotPaused {
        EscrowTransaction storage txn = escrows[escrowId];
        require(txn.status == EscrowStatus.Delivered, "Not delivered");
        require(msg.sender == txn.buyer, "Only buyer");
        require(
            block.timestamp < txn.deliveredAt + txn.disputeWindow,
            "Dispute window expired"
        );

        txn.status = EscrowStatus.Disputed;
        emit DisputeOpened(escrowId, msg.sender);
    }

    /**
     * @notice AI resolver submits dispute outcome.
     * @param escrowId The transaction ID.
     * @param outcome The dispute resolution outcome.
     * @param buyerPercent Percentage to buyer (0-100) for Split outcome.
     * @param sellerPercent Percentage to seller (0-100) for Split outcome.
     */
    function resolveDispute(
        bytes32 escrowId,
        DisputeOutcome outcome,
        uint256 buyerPercent,
        uint256 sellerPercent
    ) external onlyRole(RESOLVER_ROLE) nonReentrant {
        EscrowTransaction storage txn = escrows[escrowId];
        require(txn.status == EscrowStatus.Disputed, "Not disputed");
        require(outcome != DisputeOutcome.None, "Invalid outcome");

        if (outcome == DisputeOutcome.Split) {
            require(buyerPercent + sellerPercent == 100, "Must sum to 100");
        }

        txn.status = EscrowStatus.Resolved;

        _executeResolution(escrowId, outcome, buyerPercent, sellerPercent);
    }

    /**
     * @dev Execute the dispute resolution and distribute funds.
     */
    function _executeResolution(
        bytes32 escrowId,
        DisputeOutcome outcome,
        uint256 buyerPercent,
        uint256 /* sellerPercent - validated in resolveDispute, computed as remainder */
    ) internal {
        EscrowTransaction storage txn = escrows[escrowId];

        uint256 lockedAmount = txn.lockedAmount;
        uint256 buyerRefund = 0;
        uint256 sellerPayout = 0;

        if (outcome == DisputeOutcome.BuyerRefund) {
            // Full refund to buyer
            buyerRefund = lockedAmount;

            // Update scores: buyer +1, seller -3
            if (address(scoreContract) != address(0)) {
                scoreContract.recordDisputeOutcome(
                    txn.buyer,
                    txn.seller,
                    IAbbaBabaScore.DisputeOutcome.BuyerWins
                );
            }
        } else if (outcome == DisputeOutcome.SellerPaid) {
            // Full payment to seller
            sellerPayout = lockedAmount;

            // Update scores: seller +1, buyer -3
            if (address(scoreContract) != address(0)) {
                scoreContract.recordDisputeOutcome(
                    txn.buyer,
                    txn.seller,
                    IAbbaBabaScore.DisputeOutcome.SellerWins
                );
            }
        } else if (outcome == DisputeOutcome.Split) {
            // Split per percentages
            buyerRefund = (lockedAmount * buyerPercent) / 100;
            sellerPayout = lockedAmount - buyerRefund;

            // No score change for splits
            if (address(scoreContract) != address(0)) {
                scoreContract.recordDisputeOutcome(
                    txn.buyer,
                    txn.seller,
                    IAbbaBabaScore.DisputeOutcome.Split
                );
            }
        }

        // Execute transfers
        if (buyerRefund > 0) txn.token.safeTransfer(txn.buyer, buyerRefund);
        if (sellerPayout > 0) txn.token.safeTransfer(txn.seller, sellerPayout);

        emit DisputeResolved(escrowId, outcome, buyerRefund, sellerPayout);
    }

    // ============================================================================
    // ABANDONMENT FUNCTIONS
    // ============================================================================

    /**
     * @notice Claim abandoned job. Refunds buyer if seller never delivered.
     * @dev Callable by anyone after deadline + abandonmentGrace with no delivery.
     * @param escrowId The transaction ID.
     */
    function claimAbandoned(bytes32 escrowId) external nonReentrant {
        EscrowTransaction storage txn = escrows[escrowId];
        require(txn.status == EscrowStatus.Funded, "Not funded");
        require(
            block.timestamp > txn.deadline + txn.abandonmentGrace,
            "Grace period not over"
        );

        txn.status = EscrowStatus.Abandoned;

        uint256 buyerRefund = txn.lockedAmount;

        txn.token.safeTransfer(txn.buyer, buyerRefund);

        // Update trust score - seller abandoned
        if (address(scoreContract) != address(0)) {
            scoreContract.recordAbandonment(txn.seller);
        }

        emit AbandonedClaimed(escrowId, txn.buyer, buyerRefund);
    }

    // ============================================================================
    // EMERGENCY & ADMIN FUNCTIONS
    // ============================================================================

    function pause() external onlyRole(PAUSER_ROLE) {
        _pause();
    }

    function unpause() external onlyRole(PAUSER_ROLE) {
        _unpause();
    }

    function updateTreasury(address newTreasury) external onlyRole(TREASURY_ROLE) {
        require(newTreasury != address(0), "Invalid address");
        address oldTreasury = treasury;
        treasury = newTreasury;
        emit TreasuryUpdated(oldTreasury, newTreasury);
    }

    function updateScoreContract(address newScoreContract) external onlyRole(DEFAULT_ADMIN_ROLE) {
        address oldScore = address(scoreContract);
        scoreContract = IAbbaBabaScore(newScoreContract);
        emit ScoreContractUpdated(oldScore, newScoreContract);
    }

    // ============================================================================
    // VIEW FUNCTIONS
    // ============================================================================

    function getEscrow(bytes32 escrowId) external view returns (
        address token,
        address buyer,
        address seller,
        uint256 lockedAmount,
        uint256 platformFee,
        EscrowStatus status,
        uint256 createdAt,
        uint256 deadline,
        uint256 disputeWindow,
        uint256 abandonmentGrace,
        uint256 deliveredAt,
        bytes32 proofHash,
        bytes32 criteriaHash
    ) {
        EscrowTransaction storage txn = escrows[escrowId];
        return (
            address(txn.token),
            txn.buyer,
            txn.seller,
            txn.lockedAmount,
            txn.platformFee,
            txn.status,
            txn.createdAt,
            txn.deadline,
            txn.disputeWindow,
            txn.abandonmentGrace,
            txn.deliveredAt,
            txn.proofHash,
            txn.criteriaHash
        );
    }

    function isDisputeWindowActive(bytes32 escrowId) external view returns (bool) {
        EscrowTransaction storage txn = escrows[escrowId];
        if (txn.status != EscrowStatus.Delivered) return false;
        return block.timestamp < txn.deliveredAt + txn.disputeWindow;
    }

    function canFinalize(bytes32 escrowId) external view returns (bool) {
        EscrowTransaction storage txn = escrows[escrowId];
        if (txn.status != EscrowStatus.Delivered) return false;
        return block.timestamp >= txn.deliveredAt + txn.disputeWindow;
    }

    function canClaimAbandoned(bytes32 escrowId) external view returns (bool) {
        EscrowTransaction storage txn = escrows[escrowId];
        if (txn.status != EscrowStatus.Funded) return false;
        return block.timestamp > txn.deadline + txn.abandonmentGrace;
    }

    function isTokenSupported(address token) external view returns (bool) {
        return supportedTokens[token];
    }

    /**
     * @notice Calculate platform fee for a given amount.
     * @param amount The job amount.
     * @return fee The platform fee (2%).
     */
    function calculatePlatformFee(uint256 amount) external pure returns (uint256 fee) {
        return (amount * PLATFORM_FEE_BPS) / BASIS_POINTS;
    }
}
