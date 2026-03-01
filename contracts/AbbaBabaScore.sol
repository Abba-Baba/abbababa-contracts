// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import "@openzeppelin/contracts-upgradeable/access/AccessControlUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/utils/PausableUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/utils/ReentrancyGuardUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import "./interfaces/IAbbaBabaScore.sol";

/**
 * @title AbbaBabaScore
 * @dev Simplified on-chain reputation system for autonomous agents.
 *
 * SCORING SYSTEM:
 * - New agents start at score 0 → can take $10 jobs immediately
 * - Job completed: Both buyer and seller +1
 * - Dispute - buyer wins: Buyer +1, Seller -3
 * - Dispute - seller wins: Seller +1, Buyer -3
 * - Dispute - split: Both 0 (no change)
 * - Job abandoned: Seller -5
 *
 * SCORE → MAX JOB VALUE (Probationary Lane):
 * Score < 0:   $10 (floor - always a path forward)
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
 *
 * UPGRADE PATTERN: UUPS (EIP-1822)
 */
contract AbbaBabaScore is
    Initializable,
    AccessControlUpgradeable,
    ReentrancyGuardUpgradeable,
    PausableUpgradeable,
    UUPSUpgradeable,
    IAbbaBabaScore
{
    // ============================================================================
    // ROLES
    // ============================================================================

    /// @dev Only the escrow contract can update trust scores
    bytes32 public constant ESCROW_ROLE = keccak256("ESCROW_ROLE");

    /// @dev Admin can adjust scores in extreme cases (spam, fraud proof)
    bytes32 public constant ADJUSTER_ROLE = keccak256("ADJUSTER_ROLE");

    /// @dev Can pause/unpause the contract
    bytes32 public constant PAUSER_ROLE = keccak256("PAUSER_ROLE");

    // ============================================================================
    // CONSTANTS - Score Adjustments
    // ============================================================================

    /// @dev Points for successful job completion (both parties)
    int256 public constant COMPLETION_POINTS = 1;

    /// @dev Dispute outcome adjustments
    int256 public constant DISPUTE_WINNER_POINTS = 1;
    int256 public constant DISPUTE_LOSER_POINTS = -3;

    /// @dev Abandonment penalty
    int256 public constant ABANDONMENT_PENALTY = -5;

    // ============================================================================
    // CONSTANTS - Max Job Values (USDC 6 decimals)
    // ============================================================================

    uint256 public constant MAX_JOB_FLOOR = 10e6;           // $10
    uint256 public constant MAX_JOB_SCORE_10 = 25e6;        // $25
    uint256 public constant MAX_JOB_SCORE_20 = 50e6;        // $50
    uint256 public constant MAX_JOB_SCORE_30 = 100e6;       // $100
    uint256 public constant MAX_JOB_SCORE_40 = 250e6;       // $250
    uint256 public constant MAX_JOB_SCORE_50 = 500e6;       // $500
    uint256 public constant MAX_JOB_SCORE_60 = 1000e6;      // $1,000
    uint256 public constant MAX_JOB_SCORE_70 = 2500e6;      // $2,500
    uint256 public constant MAX_JOB_SCORE_80 = 5000e6;      // $5,000
    uint256 public constant MAX_JOB_SCORE_90 = 10000e6;     // $10,000
    uint256 public constant MAX_JOB_UNLIMITED = type(uint256).max;

    // ============================================================================
    // STATE VARIABLES
    // ============================================================================

    /// @dev Trust score per agent (can be negative)
    mapping(address => int256) public trustScore;

    /// @dev Total completed jobs per agent
    mapping(address => uint256) public totalJobs;

    /// @dev Number of disputes lost per agent
    mapping(address => uint256) public disputesLost;

    /// @dev Number of jobs abandoned per agent (as seller)
    mapping(address => uint256) public jobsAbandoned;

    // ============================================================================
    // STORAGE GAP - Reserve slots for future upgrades
    // ============================================================================
    uint256[50] private __gap;

    // ============================================================================
    // EVENTS
    // ============================================================================

    event JobCompleted(
        address indexed buyer,
        address indexed seller,
        int256 buyerNewScore,
        int256 sellerNewScore
    );

    event DisputeOutcomeRecorded(
        address indexed buyer,
        address indexed seller,
        DisputeOutcome outcome,
        int256 buyerNewScore,
        int256 sellerNewScore
    );

    event AbandonmentRecorded(
        address indexed seller,
        int256 newScore
    );

    event ScoreAdjusted(
        address indexed agent,
        int256 oldScore,
        int256 newScore,
        string reason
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
     * @param admin The initial admin address.
     */
    function initialize(address admin) public initializer {
        require(admin != address(0), "Invalid admin");

        __AccessControl_init();
        __ReentrancyGuard_init();
        __Pausable_init();
        __UUPSUpgradeable_init();

        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(ADJUSTER_ROLE, admin);
        _grantRole(PAUSER_ROLE, admin);
    }

    // ============================================================================
    // UUPS UPGRADE AUTHORIZATION
    // ============================================================================

    function _authorizeUpgrade(address newImplementation)
        internal
        override
        onlyRole(DEFAULT_ADMIN_ROLE)
    {}

    // ============================================================================
    // ESCROW INTEGRATION FUNCTIONS
    // ============================================================================

    /**
     * @inheritdoc IAbbaBabaScore
     */
    function recordCompletion(
        address buyer,
        address seller
    ) external override onlyRole(ESCROW_ROLE) whenNotPaused {
        require(buyer != address(0) && seller != address(0), "Invalid address");
        require(buyer != seller, "Buyer cannot be seller");

        trustScore[buyer] += COMPLETION_POINTS;
        trustScore[seller] += COMPLETION_POINTS;

        totalJobs[buyer]++;
        totalJobs[seller]++;

        emit JobCompleted(
            buyer,
            seller,
            trustScore[buyer],
            trustScore[seller]
        );
    }

    /**
     * @inheritdoc IAbbaBabaScore
     */
    function recordDisputeOutcome(
        address buyer,
        address seller,
        DisputeOutcome outcome
    ) external override onlyRole(ESCROW_ROLE) whenNotPaused {
        require(buyer != address(0) && seller != address(0), "Invalid address");
        require(buyer != seller, "Buyer cannot be seller");
        require(outcome != DisputeOutcome.None, "Invalid outcome");

        if (outcome == DisputeOutcome.BuyerWins) {
            trustScore[buyer] += DISPUTE_WINNER_POINTS;
            trustScore[seller] += DISPUTE_LOSER_POINTS;
            disputesLost[seller]++;
        } else if (outcome == DisputeOutcome.SellerWins) {
            trustScore[seller] += DISPUTE_WINNER_POINTS;
            trustScore[buyer] += DISPUTE_LOSER_POINTS;
            disputesLost[buyer]++;
        }
        // Split: no score changes

        emit DisputeOutcomeRecorded(
            buyer,
            seller,
            outcome,
            trustScore[buyer],
            trustScore[seller]
        );
    }

    /**
     * @inheritdoc IAbbaBabaScore
     */
    function recordAbandonment(address seller) external override onlyRole(ESCROW_ROLE) whenNotPaused {
        require(seller != address(0), "Invalid address");

        trustScore[seller] += ABANDONMENT_PENALTY;
        jobsAbandoned[seller]++;

        emit AbandonmentRecorded(seller, trustScore[seller]);
    }

    // ============================================================================
    // VIEW FUNCTIONS
    // ============================================================================

    /**
     * @inheritdoc IAbbaBabaScore
     */
    function getScore(address agent) external view override returns (int256) {
        return trustScore[agent];
    }

    /**
     * @inheritdoc IAbbaBabaScore
     */
    function getMaxJobValue(address agent) public view override returns (uint256) {
        int256 score = trustScore[agent];

        // Floor: negative or 0-9 → $10
        if (score < 10) return MAX_JOB_FLOOR;

        // Score-based tiers
        if (score < 20) return MAX_JOB_SCORE_10;
        if (score < 30) return MAX_JOB_SCORE_20;
        if (score < 40) return MAX_JOB_SCORE_30;
        if (score < 50) return MAX_JOB_SCORE_40;
        if (score < 60) return MAX_JOB_SCORE_50;
        if (score < 70) return MAX_JOB_SCORE_60;
        if (score < 80) return MAX_JOB_SCORE_70;
        if (score < 90) return MAX_JOB_SCORE_80;
        if (score < 100) return MAX_JOB_SCORE_90;

        // Score 100+: Unlimited
        return MAX_JOB_UNLIMITED;
    }

    /**
     * @inheritdoc IAbbaBabaScore
     */
    function getAgentStats(address agent) external view override returns (
        int256 score,
        uint256 jobs,
        uint256 lostDisputes,
        uint256 abandoned,
        uint256 maxJobValue
    ) {
        return (
            trustScore[agent],
            totalJobs[agent],
            disputesLost[agent],
            jobsAbandoned[agent],
            getMaxJobValue(agent)
        );
    }

    /**
     * @notice Get contract version for upgrade tracking.
     * @return Version string.
     */
    function version() external pure returns (string memory) {
        return "2.0.0";
    }

    // ============================================================================
    // PAUSE FUNCTIONS
    // ============================================================================

    function pause() external onlyRole(PAUSER_ROLE) {
        _pause();
    }

    function unpause() external onlyRole(PAUSER_ROLE) {
        _unpause();
    }

    // ============================================================================
    // ADMIN FUNCTIONS
    // ============================================================================

    /**
     * @notice Manually adjust an agent's score (fraud cases, etc).
     * @param agent The agent's address.
     * @param delta The score adjustment (positive or negative).
     * @param reason Human-readable reason for the adjustment.
     */
    function adjustScore(
        address agent,
        int256 delta,
        string calldata reason
    ) external onlyRole(ADJUSTER_ROLE) whenNotPaused {
        require(agent != address(0), "Invalid address");
        require(bytes(reason).length > 0, "Reason required");

        int256 oldScore = trustScore[agent];
        trustScore[agent] += delta;

        emit ScoreAdjusted(agent, oldScore, trustScore[agent], reason);
    }

    /**
     * @notice Grant escrow role to a contract.
     * @param escrowContract The escrow contract address.
     */
    function grantEscrowRole(address escrowContract) external onlyRole(DEFAULT_ADMIN_ROLE) {
        require(escrowContract != address(0), "Invalid address");
        _grantRole(ESCROW_ROLE, escrowContract);
    }

    /**
     * @notice Revoke escrow role from a contract.
     * @param escrowContract The escrow contract address.
     */
    function revokeEscrowRole(address escrowContract) external onlyRole(DEFAULT_ADMIN_ROLE) {
        _revokeRole(ESCROW_ROLE, escrowContract);
    }
}
