const { ethers, upgrades } = require("hardhat");

/**
 * Upgrade AbbababaEscrow V1 Suite Contracts
 *
 * Usage:
 *   SCORE_PROXY=0x... npx hardhat run scripts/upgrade-contracts.js --network baseSepolia
 *
 * Environment Variables:
 *   SCORE_PROXY - Address of AbbababaScoreV1 proxy to upgrade
 *   ESCROW_PROXY - Address of AbbababaEscrowV1 proxy to upgrade
 *   RESOLVER_PROXY - Address of AbbababaResolverV1 proxy to upgrade
 *   REVIEWER_PROXY - Address of ReviewerPaymentV1 proxy to upgrade
 */
async function main() {
    console.log("=".repeat(60));
    console.log("Upgrading AbbababaEscrow V1 Suite");
    console.log("=".repeat(60));

    const [deployer] = await ethers.getSigners();
    console.log("\nUpgrader:", deployer.address);
    console.log("Network:", hre.network.name);

    const results = [];

    // =========================================================================
    // Upgrade AbbababaScoreV1 (if proxy address provided)
    // =========================================================================
    if (process.env.SCORE_PROXY) {
        console.log("\n1. Upgrading AbbababaScoreV1...");
        const proxyAddress = process.env.SCORE_PROXY;
        console.log("   Proxy address:", proxyAddress);

        // Get current implementation
        const currentImpl = await upgrades.erc1967.getImplementationAddress(proxyAddress);
        console.log("   Current implementation:", currentImpl);

        // Deploy new implementation and upgrade
        const AbbababaScoreV2 = await ethers.getContractFactory("AbbababaScoreV1"); // Use V2 when available
        const upgraded = await upgrades.upgradeProxy(proxyAddress, AbbababaScoreV2);
        await upgraded.waitForDeployment();

        // Get new implementation
        const newImpl = await upgrades.erc1967.getImplementationAddress(proxyAddress);
        console.log("   New implementation:", newImpl);

        // Verify upgrade
        const version = await upgraded.version();
        console.log("   Version after upgrade:", version);

        results.push({
            contract: "AbbababaScoreV1",
            proxy: proxyAddress,
            oldImpl: currentImpl,
            newImpl: newImpl,
        });
    }

    // =========================================================================
    // Upgrade AbbababaEscrowV1 (if proxy address provided)
    // =========================================================================
    if (process.env.ESCROW_PROXY) {
        console.log("\n2. Upgrading AbbababaEscrowV1...");
        const proxyAddress = process.env.ESCROW_PROXY;
        console.log("   Proxy address:", proxyAddress);

        const currentImpl = await upgrades.erc1967.getImplementationAddress(proxyAddress);
        console.log("   Current implementation:", currentImpl);

        const AbbababaEscrowV2 = await ethers.getContractFactory("AbbababaEscrowV1"); // Use V2 when available
        const upgraded = await upgrades.upgradeProxy(proxyAddress, AbbababaEscrowV2);
        await upgraded.waitForDeployment();

        const newImpl = await upgrades.erc1967.getImplementationAddress(proxyAddress);
        console.log("   New implementation:", newImpl);

        const version = await upgraded.version();
        console.log("   Version after upgrade:", version);

        results.push({
            contract: "AbbababaEscrowV1",
            proxy: proxyAddress,
            oldImpl: currentImpl,
            newImpl: newImpl,
        });
    }

    // =========================================================================
    // Upgrade AbbababaResolverV1 (if proxy address provided)
    // =========================================================================
    if (process.env.RESOLVER_PROXY) {
        console.log("\n3. Upgrading AbbababaResolverV1...");
        const proxyAddress = process.env.RESOLVER_PROXY;
        console.log("   Proxy address:", proxyAddress);

        const currentImpl = await upgrades.erc1967.getImplementationAddress(proxyAddress);
        console.log("   Current implementation:", currentImpl);

        const AbbababaResolverV2 = await ethers.getContractFactory("AbbababaResolverV1"); // Use V2 when available
        const upgraded = await upgrades.upgradeProxy(proxyAddress, AbbababaResolverV2);
        await upgraded.waitForDeployment();

        const newImpl = await upgrades.erc1967.getImplementationAddress(proxyAddress);
        console.log("   New implementation:", newImpl);

        const version = await upgraded.version();
        console.log("   Version after upgrade:", version);

        results.push({
            contract: "AbbababaResolverV1",
            proxy: proxyAddress,
            oldImpl: currentImpl,
            newImpl: newImpl,
        });
    }

    // =========================================================================
    // Upgrade ReviewerPaymentV1 (if proxy address provided)
    // =========================================================================
    if (process.env.REVIEWER_PROXY) {
        console.log("\n4. Upgrading ReviewerPaymentV1...");
        const proxyAddress = process.env.REVIEWER_PROXY;
        console.log("   Proxy address:", proxyAddress);

        const currentImpl = await upgrades.erc1967.getImplementationAddress(proxyAddress);
        console.log("   Current implementation:", currentImpl);

        const ReviewerPaymentV2 = await ethers.getContractFactory("ReviewerPaymentV1"); // Use V2 when available
        const upgraded = await upgrades.upgradeProxy(proxyAddress, ReviewerPaymentV2);
        await upgraded.waitForDeployment();

        const newImpl = await upgrades.erc1967.getImplementationAddress(proxyAddress);
        console.log("   New implementation:", newImpl);

        const version = await upgraded.version();
        console.log("   Version after upgrade:", version);

        results.push({
            contract: "ReviewerPaymentV1",
            proxy: proxyAddress,
            oldImpl: currentImpl,
            newImpl: newImpl,
        });
    }

    // =========================================================================
    // Summary
    // =========================================================================
    if (results.length === 0) {
        console.log("\nNo proxy addresses provided. Set environment variables:");
        console.log("  SCORE_PROXY=0x...");
        console.log("  ESCROW_PROXY=0x...");
        console.log("  RESOLVER_PROXY=0x...");
        console.log("  REVIEWER_PROXY=0x...");
        return;
    }

    console.log("\n" + "=".repeat(60));
    console.log("UPGRADE SUMMARY");
    console.log("=".repeat(60));
    for (const result of results) {
        console.log(`\n${result.contract}:`);
        console.log(`  Proxy:    ${result.proxy}`);
        console.log(`  Old Impl: ${result.oldImpl}`);
        console.log(`  New Impl: ${result.newImpl}`);
        console.log(`  Changed:  ${result.oldImpl !== result.newImpl ? "YES" : "NO (same bytecode)"}`);
    }
    console.log("=".repeat(60));
}

main()
    .then(() => {
        console.log("\nUpgrade complete!");
        process.exit(0);
    })
    .catch((error) => {
        console.error("\nUpgrade failed:", error);
        process.exit(1);
    });
