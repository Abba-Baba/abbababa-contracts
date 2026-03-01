const hre = require("hardhat");

async function main() {
    console.log("Starting deployment of ServiceEscrowV2 to Polygon Amoy...");

    // Get signers
    const [deployer] = await hre.ethers.getSigners();
    console.log("Deploying contracts with the account:", deployer.address);

    // Amoy Testnet USDC (Placeholder - usually we deploy a mock for testnet or use a known one)
    // For now, we'll deploy a MockERC20 if it's testnet and we don't have an address.
    let usdcAddress;

    if (hre.network.name === "polygonAmoy") {
        console.log("Deploying Mock USDC for Amoy testnet...");
        const MockUSDC = await hre.ethers.getContractFactory("MockERC20");
        const mockUsdc = await MockUSDC.deploy("Mock USDC", "mUSDC", 6);
        await mockUsdc.waitForDeployment();
        usdcAddress = await mockUsdc.getAddress();
        console.log("Mock USDC deployed to:", usdcAddress);
    } else {
        // Replace with real USDC address for mainnet
        usdcAddress = "0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174";
    }

    const treasuryAddress = deployer.address; // Default to deployer for initial setup

    console.log("Deploying ServiceEscrowV2...");
    const ServiceEscrowV2 = await hre.ethers.getContractFactory("ServiceEscrowV2");
    const escrow = await ServiceEscrowV2.deploy(usdcAddress, treasuryAddress);

    await escrow.waitForDeployment();
    const escrowAddress = await escrow.getAddress();

    console.log("ServiceEscrowV2 deployed to:", escrowAddress);
    console.log("USDC address used:", usdcAddress);
    console.log("Treasury address used:", treasuryAddress);

    // Optional: Grant ARBITRATOR_ROLE to other addresses
    // const ARBITRATOR_ROLE = await escrow.ARBITRATOR_ROLE();
    // await escrow.grantRole(ARBITRATOR_ROLE, "0x...");

    console.log("\nDeployment Summary:");
    console.log("-------------------");
    console.log(`Network: ${hre.network.name}`);
    console.log(`Contract: ServiceEscrowV2 at ${escrowAddress}`);
    console.log(`USDC: ${usdcAddress}`);
    console.log(`Treasury: ${treasuryAddress}`);

    console.log("\nNext steps:");
    console.log(`1. npx hardhat verify --network ${hre.network.name} ${escrowAddress} ${usdcAddress} ${treasuryAddress}`);
}

main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
