// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/**
 * @title IAbbaBabaScore
 * @dev Simplified interface for the Abba Baba scoring contract.
 *
 * V2 removes:
 * - Bonds
 * - Unlock threshold (anyone can work)
 * - Complex tiers
 * - Registration points (email, donation, staking)
 *
 * V2 adds:
 * - Simple score → max job value mapping
 * - Flat +1/-3/-5 scoring adjustments
 */
interface IAbbaBabaScore {
    // ============================================================================
    // ENUMS
    // ============================================================================

    /// @dev Dispute outcome types for score adjustments
    enum DisputeOutcome {
        None,
        BuyerWins,    // Buyer +1, Seller -3
        SellerWins,   // Seller +1, Buyer -3
        Split         // Both 0 (no change)
    }

    // ============================================================================
    // ESCROW INTEGRATION
    // ============================================================================

    /**
     * @notice Record a successful job completion.
     * @dev Both buyer and seller get +1 score.
     * @param buyer The buyer's address.
     * @param seller The seller's address.
     */
    function recordCompletion(address buyer, address seller) external;

    /**
     * @notice Record a dispute outcome.
     * @dev Score adjustments:
     *   - BuyerWins: buyer +1, seller -3
     *   - SellerWins: seller +1, buyer -3
     *   - Split: no change
     * @param buyer The buyer's address.
     * @param seller The seller's address.
     * @param outcome The dispute resolution outcome.
     */
    function recordDisputeOutcome(
        address buyer,
        address seller,
        DisputeOutcome outcome
    ) external;

    /**
     * @notice Record a job abandonment.
     * @dev Seller gets -5 score.
     * @param seller The seller who abandoned.
     */
    function recordAbandonment(address seller) external;

    // ============================================================================
    // VIEW FUNCTIONS
    // ============================================================================

    /**
     * @notice Get an agent's trust score.
     * @param agent The agent's address.
     * @return The trust score (can be negative).
     */
    function getScore(address agent) external view returns (int256);

    /**
     * @notice Get maximum job value an agent can accept.
     * @dev Probationary Lane:
     *   Score < 0:   $10 (floor)
     *   Score 0-9:   $10
     *   Score 10-19: $25
     *   Score 20-29: $50
     *   Score 30-39: $100
     *   Score 40-49: $250
     *   Score 50-59: $500
     *   Score 60-69: $1,000
     *   Score 70-79: $2,500
     *   Score 80-89: $5,000
     *   Score 90-99: $10,000
     *   Score 100+:  Unlimited
     * @param agent The agent's address.
     * @return Maximum job value in USDC (6 decimals).
     */
    function getMaxJobValue(address agent) external view returns (uint256);

    /**
     * @notice Get comprehensive stats for an agent.
     * @param agent The agent's address.
     * @return score The trust score.
     * @return jobs Total completed jobs.
     * @return disputesLost Number of disputes lost.
     * @return abandoned Number of jobs abandoned.
     * @return maxJobValue Maximum job value allowed.
     */
    function getAgentStats(address agent) external view returns (
        int256 score,
        uint256 jobs,
        uint256 disputesLost,
        uint256 abandoned,
        uint256 maxJobValue
    );
}
