const { ethers, upgrades } = require("hardhat");

/**
 * Deploy AbbababaEscrow V1 Suite with UUPS Upgradeable Proxies
 *
 * Deployment Order:
 * 1. AbbababaScoreV1 - Reputation system
 * 2. AbbababaEscrowV1 - Main escrow (needs Score address)
 * 3. AbbababaResolverV1 - Dispute resolver (needs Escrow address)
 * 4. ReviewerPaymentV1 - Tier 2 reviewer payments
 *
 * Role Grants:
 * - ESCROW_ROLE on Score → Escrow
 * - RESOLVER_ROLE on Escrow → Resolver
 * - ESCROW_ROLE on ReviewerPayment → Resolver
 */
async function main() {
    console.log("=".repeat(60));
    console.log("Deploying AbbababaEscrow V1 Suite (UUPS Upgradeable)");
    console.log("=".repeat(60));

    const [deployer] = await ethers.getSigners();
    console.log("\nDeployer:", deployer.address);
    console.log("Network:", hre.network.name);

    const balance = await ethers.provider.getBalance(deployer.address);
    console.log("Balance:", ethers.formatEther(balance), "ETH\n");

    // =========================================================================
    // Deploy Mock USDC (testnet only)
    // =========================================================================
    let usdcAddress;

    if (hre.network.name === "baseSepolia" || hre.network.name === "polygonAmoy" || hre.network.name === "hardhat") {
        console.log("Deploying Mock USDC for testnet...");
        const MockUSDC = await ethers.getContractFactory("MockERC20");
        const mockUsdc = await MockUSDC.deploy("Mock USDC", "mUSDC", 6);
        await mockUsdc.waitForDeployment();
        usdcAddress = await mockUsdc.getAddress();
        console.log("Mock USDC deployed to:", usdcAddress);
    } else {
        // Mainnet USDC addresses
        if (hre.network.name === "base") {
            usdcAddress = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913"; // Base USDC
        } else if (hre.network.name === "polygon") {
            usdcAddress = "0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174"; // Polygon USDC
        } else {
            throw new Error(`Unknown network: ${hre.network.name}`);
        }
    }

    const treasury = deployer.address; // Use deployer as treasury for now

    // =========================================================================
    // 1. Deploy AbbababaScoreV1
    // =========================================================================
    console.log("\n1. Deploying AbbababaScoreV1...");
    const AbbababaScoreV1 = await ethers.getContractFactory("AbbababaScoreV1");
    const score = await upgrades.deployProxy(
        AbbababaScoreV1,
        [deployer.address], // admin
        { kind: "uups" }
    );
    await score.waitForDeployment();
    const scoreAddress = await score.getAddress();
    console.log("   AbbababaScoreV1 Proxy:", scoreAddress);

    const scoreImplAddress = await upgrades.erc1967.getImplementationAddress(scoreAddress);
    console.log("   AbbababaScoreV1 Implementation:", scoreImplAddress);

    // =========================================================================
    // 2. Deploy AbbababaEscrowV1
    // =========================================================================
    console.log("\n2. Deploying AbbababaEscrowV1...");
    const AbbababaEscrowV1 = await ethers.getContractFactory("AbbababaEscrowV1");
    const escrow = await upgrades.deployProxy(
        AbbababaEscrowV1,
        [treasury, scoreAddress, [usdcAddress]], // treasury, trustScore, initialTokens
        { kind: "uups" }
    );
    await escrow.waitForDeployment();
    const escrowAddress = await escrow.getAddress();
    console.log("   AbbababaEscrowV1 Proxy:", escrowAddress);

    const escrowImplAddress = await upgrades.erc1967.getImplementationAddress(escrowAddress);
    console.log("   AbbababaEscrowV1 Implementation:", escrowImplAddress);

    // =========================================================================
    // 3. Deploy AbbababaResolverV1
    // =========================================================================
    console.log("\n3. Deploying AbbababaResolverV1...");
    const AbbababaResolverV1 = await ethers.getContractFactory("AbbababaResolverV1");
    const resolver = await upgrades.deployProxy(
        AbbababaResolverV1,
        [escrowAddress, deployer.address], // escrow, admin
        { kind: "uups" }
    );
    await resolver.waitForDeployment();
    const resolverAddress = await resolver.getAddress();
    console.log("   AbbababaResolverV1 Proxy:", resolverAddress);

    const resolverImplAddress = await upgrades.erc1967.getImplementationAddress(resolverAddress);
    console.log("   AbbababaResolverV1 Implementation:", resolverImplAddress);

    // =========================================================================
    // 4. Deploy ReviewerPaymentV1
    // =========================================================================
    console.log("\n4. Deploying ReviewerPaymentV1...");
    const ReviewerPaymentV1 = await ethers.getContractFactory("ReviewerPaymentV1");
    const reviewerPayment = await upgrades.deployProxy(
        ReviewerPaymentV1,
        [deployer.address], // admin
        { kind: "uups" }
    );
    await reviewerPayment.waitForDeployment();
    const reviewerPaymentAddress = await reviewerPayment.getAddress();
    console.log("   ReviewerPaymentV1 Proxy:", reviewerPaymentAddress);

    const reviewerPaymentImplAddress = await upgrades.erc1967.getImplementationAddress(reviewerPaymentAddress);
    console.log("   ReviewerPaymentV1 Implementation:", reviewerPaymentImplAddress);

    // =========================================================================
    // 5. Configure Role Grants
    // =========================================================================
    console.log("\n5. Configuring Role Grants...");

    // Grant ESCROW_ROLE on Score → Escrow
    console.log("   Granting ESCROW_ROLE on Score to Escrow...");
    const grantEscrowTx = await score.grantEscrowRole(escrowAddress);
    await grantEscrowTx.wait();
    console.log("   ✓ ESCROW_ROLE granted");

    // Grant RESOLVER_ROLE on Escrow → Resolver
    console.log("   Granting RESOLVER_ROLE on Escrow to Resolver...");
    const RESOLVER_ROLE = await escrow.RESOLVER_ROLE();
    const grantResolverTx = await escrow.grantRole(RESOLVER_ROLE, resolverAddress);
    await grantResolverTx.wait();
    console.log("   ✓ RESOLVER_ROLE granted");

    // Grant ESCROW_ROLE on ReviewerPayment → Resolver
    console.log("   Granting ESCROW_ROLE on ReviewerPayment to Resolver...");
    const grantReviewerTx = await reviewerPayment.grantEscrowRole(resolverAddress);
    await grantReviewerTx.wait();
    console.log("   ✓ ESCROW_ROLE granted to Resolver on ReviewerPayment");

    // =========================================================================
    // 6. Verify Deployments
    // =========================================================================
    console.log("\n6. Verifying Deployments...");

    const scoreVersion = await score.version();
    console.log("   Score version:", scoreVersion);

    const escrowVersion = await escrow.version();
    console.log("   Escrow version:", escrowVersion);

    const resolverVersion = await resolver.version();
    console.log("   Resolver version:", resolverVersion);

    const reviewerVersion = await reviewerPayment.version();
    console.log("   ReviewerPayment version:", reviewerVersion);

    // =========================================================================
    // Deployment Summary
    // =========================================================================
    console.log("\n" + "=".repeat(60));
    console.log("DEPLOYMENT SUMMARY");
    console.log("=".repeat(60));
    console.log(`Network:              ${hre.network.name}`);
    console.log(`Deployer:             ${deployer.address}`);
    console.log(`Treasury:             ${treasury}`);
    console.log("");
    console.log("Contracts:");
    console.log(`  Mock USDC:          ${usdcAddress}`);
    console.log(`  AbbababaScoreV1:    ${scoreAddress}`);
    console.log(`  AbbababaEscrowV1:   ${escrowAddress}`);
    console.log(`  AbbababaResolverV1: ${resolverAddress}`);
    console.log(`  ReviewerPaymentV1:  ${reviewerPaymentAddress}`);
    console.log("");
    console.log("Implementation Addresses (for verification):");
    console.log(`  Score Impl:         ${scoreImplAddress}`);
    console.log(`  Escrow Impl:        ${escrowImplAddress}`);
    console.log(`  Resolver Impl:      ${resolverImplAddress}`);
    console.log(`  ReviewerPayment Impl: ${reviewerPaymentImplAddress}`);
    console.log("");
    console.log("Next Steps:");
    console.log("1. Save these addresses to your .env file");
    console.log("2. Update apps/web/src/lib/services/escrow.ts with new ABIs");
    console.log("3. Run verification:");
    console.log(`   npx hardhat verify --network ${hre.network.name} ${scoreImplAddress}`);
    console.log(`   npx hardhat verify --network ${hre.network.name} ${escrowImplAddress}`);
    console.log(`   npx hardhat verify --network ${hre.network.name} ${resolverImplAddress}`);
    console.log(`   npx hardhat verify --network ${hre.network.name} ${reviewerPaymentImplAddress}`);
    console.log("=".repeat(60));

    // Return addresses for testing/scripting
    return {
        usdc: usdcAddress,
        score: scoreAddress,
        scoreImpl: scoreImplAddress,
        escrow: escrowAddress,
        escrowImpl: escrowImplAddress,
        resolver: resolverAddress,
        resolverImpl: resolverImplAddress,
        reviewerPayment: reviewerPaymentAddress,
        reviewerPaymentImpl: reviewerPaymentImplAddress,
    };
}

main()
    .then((addresses) => {
        console.log("\nDeployment successful!");
        process.exit(0);
    })
    .catch((error) => {
        console.error("\nDeployment failed:", error);
        process.exit(1);
    });
