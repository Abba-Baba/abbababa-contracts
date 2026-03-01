const { ethers, upgrades } = require("hardhat");

/**
 * Phased deployment with explicit confirmations
 */
async function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

async function waitForConfirmations(tx, confirmations = 2) {
    console.log(`   Waiting for ${confirmations} confirmations...`);
    await tx.wait(confirmations);
    console.log("   ✓ Confirmed");
}

async function main() {
    console.log("=".repeat(60));
    console.log("Deploying AbbababaEscrow V1 Suite (UUPS Upgradeable)");
    console.log("=".repeat(60));

    const [deployer] = await ethers.getSigners();
    console.log("\nDeployer:", deployer.address);
    console.log("Network:", hre.network.name);

    const balance = await ethers.provider.getBalance(deployer.address);
    console.log("Balance:", ethers.formatEther(balance), "ETH\n");

    const treasury = deployer.address;
    const addresses = {};

    // =========================================================================
    // Deploy Mock USDC
    // =========================================================================
    console.log("0. Deploying Mock USDC...");
    const MockUSDC = await ethers.getContractFactory("MockERC20");
    const mockUsdc = await MockUSDC.deploy("Mock USDC", "mUSDC", 6);
    await mockUsdc.waitForDeployment();
    addresses.usdc = await mockUsdc.getAddress();
    console.log("   Mock USDC:", addresses.usdc);
    await sleep(3000);

    // =========================================================================
    // 1. Deploy AbbababaScoreV1
    // =========================================================================
    console.log("\n1. Deploying AbbababaScoreV1...");
    const AbbababaScoreV1 = await ethers.getContractFactory("AbbababaScoreV1");
    const score = await upgrades.deployProxy(
        AbbababaScoreV1,
        [deployer.address],
        { kind: "uups", txOverrides: { gasLimit: 3000000 } }
    );
    await score.waitForDeployment();
    addresses.score = await score.getAddress();
    console.log("   Proxy:", addresses.score);

    await sleep(5000); // Wait for RPC to sync

    try {
        addresses.scoreImpl = await upgrades.erc1967.getImplementationAddress(addresses.score);
        console.log("   Implementation:", addresses.scoreImpl);
    } catch (e) {
        console.log("   Implementation lookup pending (will retry later)");
    }

    // =========================================================================
    // 2. Deploy AbbababaEscrowV1
    // =========================================================================
    console.log("\n2. Deploying AbbababaEscrowV1...");
    const AbbababaEscrowV1 = await ethers.getContractFactory("AbbababaEscrowV1");
    const escrow = await upgrades.deployProxy(
        AbbababaEscrowV1,
        [treasury, addresses.score, [addresses.usdc]],
        { kind: "uups", txOverrides: { gasLimit: 5000000 } }
    );
    await escrow.waitForDeployment();
    addresses.escrow = await escrow.getAddress();
    console.log("   Proxy:", addresses.escrow);

    await sleep(5000);

    try {
        addresses.escrowImpl = await upgrades.erc1967.getImplementationAddress(addresses.escrow);
        console.log("   Implementation:", addresses.escrowImpl);
    } catch (e) {
        console.log("   Implementation lookup pending");
    }

    // =========================================================================
    // 3. Deploy AbbababaResolverV1
    // =========================================================================
    console.log("\n3. Deploying AbbababaResolverV1...");
    const AbbababaResolverV1 = await ethers.getContractFactory("AbbababaResolverV1");
    const resolver = await upgrades.deployProxy(
        AbbababaResolverV1,
        [addresses.escrow, deployer.address],
        { kind: "uups", txOverrides: { gasLimit: 4000000 } }
    );
    await resolver.waitForDeployment();
    addresses.resolver = await resolver.getAddress();
    console.log("   Proxy:", addresses.resolver);

    await sleep(5000);

    try {
        addresses.resolverImpl = await upgrades.erc1967.getImplementationAddress(addresses.resolver);
        console.log("   Implementation:", addresses.resolverImpl);
    } catch (e) {
        console.log("   Implementation lookup pending");
    }

    // =========================================================================
    // 4. Deploy ReviewerPaymentV1
    // =========================================================================
    console.log("\n4. Deploying ReviewerPaymentV1...");
    const ReviewerPaymentV1 = await ethers.getContractFactory("ReviewerPaymentV1");
    const reviewerPayment = await upgrades.deployProxy(
        ReviewerPaymentV1,
        [deployer.address],
        { kind: "uups", txOverrides: { gasLimit: 3000000 } }
    );
    await reviewerPayment.waitForDeployment();
    addresses.reviewerPayment = await reviewerPayment.getAddress();
    console.log("   Proxy:", addresses.reviewerPayment);

    await sleep(5000);

    try {
        addresses.reviewerPaymentImpl = await upgrades.erc1967.getImplementationAddress(addresses.reviewerPayment);
        console.log("   Implementation:", addresses.reviewerPaymentImpl);
    } catch (e) {
        console.log("   Implementation lookup pending");
    }

    // =========================================================================
    // 5. Configure Role Grants
    // =========================================================================
    console.log("\n5. Configuring Role Grants...");

    // Grant ESCROW_ROLE on Score → Escrow
    console.log("   Granting ESCROW_ROLE on Score to Escrow...");
    const grantEscrowTx = await score.grantEscrowRole(addresses.escrow);
    await grantEscrowTx.wait(2);
    console.log("   ✓ Done");

    // Grant RESOLVER_ROLE on Escrow → Resolver
    console.log("   Granting RESOLVER_ROLE on Escrow to Resolver...");
    const RESOLVER_ROLE = await escrow.RESOLVER_ROLE();
    const grantResolverTx = await escrow.grantRole(RESOLVER_ROLE, addresses.resolver);
    await grantResolverTx.wait(2);
    console.log("   ✓ Done");

    // Grant ESCROW_ROLE on ReviewerPayment → Resolver
    console.log("   Granting ESCROW_ROLE on ReviewerPayment to Resolver...");
    const grantReviewerTx = await reviewerPayment.grantEscrowRole(addresses.resolver);
    await grantReviewerTx.wait(2);
    console.log("   ✓ Done");

    // =========================================================================
    // 6. Verify Deployments
    // =========================================================================
    console.log("\n6. Verifying Contracts...");

    console.log("   Score version:", await score.version());
    console.log("   Escrow version:", await escrow.version());
    console.log("   Resolver version:", await resolver.version());
    console.log("   ReviewerPayment version:", await reviewerPayment.version());

    // =========================================================================
    // Summary
    // =========================================================================
    console.log("\n" + "=".repeat(60));
    console.log("DEPLOYMENT COMPLETE");
    console.log("=".repeat(60));
    console.log("\nProxy Addresses (use these in your app):");
    console.log(`MOCK_USDC_ADDRESS=${addresses.usdc}`);
    console.log(`ABBABABA_SCORE_ADDRESS=${addresses.score}`);
    console.log(`ABBABABA_ESCROW_ADDRESS=${addresses.escrow}`);
    console.log(`ABBABABA_RESOLVER_ADDRESS=${addresses.resolver}`);
    console.log(`REVIEWER_PAYMENT_ADDRESS=${addresses.reviewerPayment}`);
    console.log("=".repeat(60));

    return addresses;
}

main()
    .then(() => process.exit(0))
    .catch((error) => {
        console.error("\nDeployment failed:", error);
        process.exit(1);
    });
