/**
 * Upgrade AbbababaScoreV1 on Base Sepolia to add registration system
 *
 * This script upgrades the existing Score proxy to include:
 * - Email/GitHub verification (setEmailVerified, setGithubConnected)
 * - Registration points system
 * - canWork() check (>= 40 points to unlock)
 * - Pausable functionality
 *
 * Run: npx hardhat run scripts/upgrade-score-v1.js --network baseSepolia
 */

const { ethers, upgrades } = require("hardhat");

// Existing Score proxy address on Base Sepolia
const SCORE_PROXY = "0xF586a7A69a893C7eF760eA537DAa4864FEA97168";

// Required addresses for reinitializeV2
const USDC_ADDRESS = "0x036CbD53842c5426634e7929541eC2318f3dCF7e"; // Circle USDC on Base Sepolia
// Treasury will be set to deployer address if not specified
let TREASURY_ADDRESS = process.env.TREASURY_ADDRESS || null;

async function main() {
    const [deployer] = await ethers.getSigners();
    console.log("Upgrading contracts with account:", deployer.address);
    console.log("Account balance:", (await ethers.provider.getBalance(deployer.address)).toString());

    // Get the contract factory for the new implementation
    const AbbababaScoreV1 = await ethers.getContractFactory("AbbababaScoreV1");

    console.log("\n--- Pre-Upgrade Check ---");
    console.log("Proxy address:", SCORE_PROXY);

    // Check current version
    const currentScore = AbbababaScoreV1.attach(SCORE_PROXY);
    try {
        const currentVersion = await currentScore.version();
        console.log("Current version:", currentVersion);
    } catch (e) {
        console.log("Could not read current version (may be pre-version contract)");
    }

    // Use deployer as treasury if not specified
    if (!TREASURY_ADDRESS) {
        TREASURY_ADDRESS = deployer.address;
    }

    console.log("\n--- Upgrading Score Contract ---");
    console.log("USDC address:", USDC_ADDRESS);
    console.log("Treasury address:", TREASURY_ADDRESS);

    // Check if already initialized (usdc is set)
    let needsReinit = false;
    try {
        const usdcAddr = await currentScore.usdc();
        needsReinit = usdcAddr === '0x0000000000000000000000000000000000000000';
        console.log("Already initialized:", !needsReinit);
    } catch (e) {
        needsReinit = true;
        console.log("Needs reinitialization");
    }

    // Perform the upgrade using OpenZeppelin's upgradeProxy
    // Only call reinitializeV2 if not already initialized
    const upgradeOpts = needsReinit
        ? { call: { fn: 'reinitializeV2', args: [USDC_ADDRESS, TREASURY_ADDRESS] } }
        : {};

    const upgradedScore = await upgrades.upgradeProxy(SCORE_PROXY, AbbababaScoreV1, upgradeOpts);

    await upgradedScore.waitForDeployment();

    const newVersion = await upgradedScore.version();
    console.log("Upgraded! New version:", newVersion);

    // Verify new functions are available
    console.log("\n--- Verification ---");

    const unlockThreshold = await upgradedScore.UNLOCK_THRESHOLD();
    console.log("UNLOCK_THRESHOLD:", unlockThreshold.toString());

    const emailPoints = await upgradedScore.EMAIL_VERIFIED_POINTS();
    console.log("EMAIL_VERIFIED_POINTS:", emailPoints.toString());

    const githubPoints = await upgradedScore.GITHUB_CONNECTED_POINTS();
    console.log("GITHUB_CONNECTED_POINTS:", githubPoints.toString());

    // Check if deployer has REGISTRAR_ROLE
    const REGISTRAR_ROLE = await upgradedScore.REGISTRAR_ROLE();
    const hasRegistrar = await upgradedScore.hasRole(REGISTRAR_ROLE, deployer.address);
    console.log("Deployer has REGISTRAR_ROLE:", hasRegistrar);

    // Check if deployer has PAUSER_ROLE
    const PAUSER_ROLE = await upgradedScore.PAUSER_ROLE();
    const hasPauser = await upgradedScore.hasRole(PAUSER_ROLE, deployer.address);
    console.log("Deployer has PAUSER_ROLE:", hasPauser);

    console.log("\n✅ Upgrade complete!");
    console.log("Score proxy:", SCORE_PROXY);

    // Next steps
    console.log("\n--- Next Steps ---");
    console.log("1. Run grant-registrar-role.ts to grant REGISTRAR_ROLE to backend wallet");
    console.log("2. Verify on BaseScan if needed:");
    console.log(`   npx hardhat verify ${SCORE_PROXY} --network baseSepolia`);
}

main()
    .then(() => process.exit(0))
    .catch((error) => {
        console.error(error);
        process.exit(1);
    });
