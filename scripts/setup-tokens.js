/**
 * Add Tier 2 Tokens to Deployed EscrowV2 Contracts
 *
 * Run after deployment is confirmed stable. Tier 1 tokens are whitelisted
 * at deploy time; Tier 2 tokens are added here post-launch.
 *
 * Usage:
 *   npx hardhat run scripts/setup-tokens.js --network base        # adds cbBTC, AERO
 *   npx hardhat run scripts/setup-tokens.js --network polygon     # adds AAVE, WETH, UNI, WBTC
 *
 * Required env vars (in contracts/.env):
 *   PRIVATE_KEY              — wallet with DEFAULT_ADMIN_ROLE (or OPS_ADMIN after setup-wallets.js)
 *   ABBABABA_ESCROW_ADDRESS  — EscrowV2 proxy address for the target network
 */

const hre = require("hardhat");
const { ethers } = require("hardhat");

// Tier 2 tokens per chain — added post-launch via addToken()
const TIER2_TOKENS = {
    base: [
        { symbol: "cbBTC", address: "0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf" },
        { symbol: "AERO",  address: "0x940181a94A35A4569E4529A3CDfB74e38FD98631" },
    ],
    polygon: [
        { symbol: "AAVE", address: "0xD6DF932A45C0f255f85145f286eA0b292B21C90B" },
        { symbol: "WETH", address: "0x7ceB23fD6bC0adD59E62ac25578270cFf1b9f619" },
        { symbol: "UNI",  address: "0xb33EaAd8d922B1083446DC23f610c2567fB5180f" },
        { symbol: "WBTC", address: "0x1BFD67037B42Cf73acF2047067bd4F2C47D9BfD6" },
    ],
};

async function main() {
    const [deployer] = await ethers.getSigners();
    const network = hre.network.name;

    const escrowAddress = process.env.ABBABABA_ESCROW_ADDRESS;
    if (!escrowAddress) {
        throw new Error(
            "Missing ABBABABA_ESCROW_ADDRESS in contracts/.env"
        );
    }

    const tier2Tokens = TIER2_TOKENS[network];
    if (!tier2Tokens || tier2Tokens.length === 0) {
        console.log(`No Tier 2 tokens configured for network: ${network}`);
        console.log("Supported networks: base, polygon");
        process.exit(0);
    }

    console.log("=".repeat(60));
    console.log("ABBABABA TIER 2 TOKEN SETUP");
    console.log("=".repeat(60));
    console.log(`Network:  ${network}`);
    console.log(`Deployer: ${deployer.address}`);
    console.log(`Escrow:   ${escrowAddress}`);
    console.log(`Tokens:   ${tier2Tokens.map(t => t.symbol).join(", ")}`);
    console.log("=".repeat(60));

    const escrow = await ethers.getContractAt("AbbaBabaEscrow", escrowAddress);

    for (const token of tier2Tokens) {
        // Check if already supported
        const alreadySupported = await escrow.isTokenSupported(token.address);
        if (alreadySupported) {
            console.log(`  ✓ ${token.symbol} (${token.address}) — already supported, skipping`);
            continue;
        }

        console.log(`  Adding ${token.symbol} (${token.address})...`);
        const tx = await escrow.addToken(token.address);
        await tx.wait();
        console.log(`  ✓ ${token.symbol} added`);
    }

    console.log("\n" + "=".repeat(60));
    console.log("TIER 2 TOKEN SETUP COMPLETE");
    console.log("=".repeat(60));
}

main()
    .then(() => process.exit(0))
    .catch((error) => {
        console.error(error);
        process.exit(1);
    });
