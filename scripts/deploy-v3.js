const hre = require("hardhat");

async function main() {
    console.log("Starting deployment of ServiceEscrowV3 to", hre.network.name, "...\n");

    const [deployer] = await hre.ethers.getSigners();
    console.log("Deployer:", deployer.address);

    const balance = await hre.ethers.provider.getBalance(deployer.address);
    console.log("Balance:", hre.ethers.formatEther(balance), "POL\n");

    // Use the existing MockERC20 (mUSDC) from V2 deployment on Amoy.
    // This is the same token that ServiceEscrowV2 uses.
    const MUSDC_AMOY = "0x9DCE328784A6B24fbe84eC05e9Ea3C6Cce782529";

    // On mainnet, use real token addresses
    const USDC_MAINNET = "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359";
    const WPOL_MAINNET = "0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270";
    const USDT_MAINNET = "0xc2132D05D31c914a87C6611C10748AEb04B58e8F";
    const DAI_MAINNET  = "0x8f3Cf7ad23Cd3CaDbD9735AFf958023239c6A063";

    let initialTokens;

    if (hre.network.name === "polygonAmoy") {
        // Testnet: only mUSDC is deployed so far
        initialTokens = [MUSDC_AMOY];
        console.log("Initial tokens (Amoy):", initialTokens);
    } else if (hre.network.name === "polygon") {
        // Mainnet: Tier 1 tokens
        initialTokens = [USDC_MAINNET, WPOL_MAINNET, USDT_MAINNET, DAI_MAINNET];
        console.log("Initial tokens (Mainnet):", initialTokens);
    } else {
        console.log("Unknown network, deploying with no initial tokens");
        initialTokens = [];
    }

    const treasuryAddress = deployer.address;
    console.log("Treasury:", treasuryAddress, "\n");

    console.log("Deploying ServiceEscrowV3...");
    const ServiceEscrowV3 = await hre.ethers.getContractFactory("ServiceEscrowV3");
    const escrow = await ServiceEscrowV3.deploy(treasuryAddress, initialTokens);

    await escrow.waitForDeployment();
    const escrowAddress = await escrow.getAddress();

    console.log("\n=== Deployment Complete ===");
    console.log("ServiceEscrowV3:", escrowAddress);
    console.log("Treasury:", treasuryAddress);
    console.log("Initial tokens:", initialTokens.length);
    for (const token of initialTokens) {
        const supported = await escrow.isTokenSupported(token);
        console.log(`  ${token} -> supported: ${supported}`);
    }

    // Verify fee constants
    const buyerFee = await escrow.BUYER_FEE_BPS();
    const sellerFee = await escrow.SELLER_FEE_BPS();
    console.log(`\nFees: ${buyerFee} bps buyer / ${sellerFee} bps seller`);

    console.log("\n=== Next Steps ===");
    console.log("1. Update SDK: packages/sdk/src/wallet/constants.ts");
    console.log(`   ESCROW_ADDRESSES[80002] = '${escrowAddress}'`);
    console.log("2. Update web app: apps/web/src/lib/tokens.ts");
    console.log(`   ESCROW_V3_ADDRESS = '${escrowAddress}'`);
    console.log(`3. Verify: npx hardhat verify --network ${hre.network.name} ${escrowAddress} ${treasuryAddress} '["${initialTokens.join('","')}"]'`);
}

main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
