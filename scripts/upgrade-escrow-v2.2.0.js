/**
 * Upgrade AbbaBabaEscrow to v2.2.0 — restore trustless seller delivery.
 *
 * Changes in v2.2.0:
 *   - Removed RELAYER_ROLE constant and role check
 *   - submitDelivery: reverted to seller-only (msg.sender == seller)
 *   - Agents sign their own delivery proofs; platform has no relay capability
 *
 * Usage:
 *   npx hardhat run scripts/upgrade-escrow-v2.2.0.js --network baseSepolia
 *   npx hardhat run scripts/upgrade-escrow-v2.2.0.js --network base
 *
 * Required env vars:
 *   PRIVATE_KEY           — deployer / DEFAULT_ADMIN_ROLE wallet
 *   ESCROW_PROXY_ADDRESS  — existing AbbaBabaEscrow UUPS proxy address
 */

const hre = require("hardhat");
const { ethers, upgrades } = require("hardhat");

async function main() {
    const [deployer] = await ethers.getSigners();
    const network = hre.network.name;

    const escrowProxy = process.env.ESCROW_PROXY_ADDRESS;

    if (!escrowProxy) {
        throw new Error("ESCROW_PROXY_ADDRESS env var is required");
    }

    console.log("=".repeat(60));
    console.log("ABBABABAESCROW UPGRADE — v2.1.0 → v2.2.0");
    console.log("=".repeat(60));
    console.log("Network:       ", network);
    console.log("Deployer:      ", deployer.address);
    console.log("Proxy address: ", escrowProxy);
    console.log("=".repeat(60));

    // 1. Compile new implementation
    const AbbaBabaEscrow = await ethers.getContractFactory("AbbaBabaEscrow");

    // 2. Upgrade proxy
    console.log("\n[1/2] Upgrading proxy...");
    const upgraded = await upgrades.upgradeProxy(escrowProxy, AbbaBabaEscrow);
    await upgraded.waitForDeployment();

    const implAddress = await upgrades.erc1967.getImplementationAddress(escrowProxy);
    console.log("      New implementation:", implAddress);
    console.log("      Proxy (unchanged): ", escrowProxy);

    // 3. Verify version
    const version = await upgraded.version();
    console.log("      Contract version:  ", version);
    if (version !== "2.2.0") {
        throw new Error(`Expected version 2.2.0, got ${version}`);
    }

    console.log("\n[2/2] Verifying RELAYER_ROLE is gone...");
    try {
        await upgraded.RELAYER_ROLE();
        throw new Error("RELAYER_ROLE still exists — upgrade may have failed");
    } catch (err) {
        if (err.message.includes("RELAYER_ROLE still exists")) throw err;
        console.log("      Confirmed: RELAYER_ROLE removed ✓");
    }

    console.log("\n" + "=".repeat(60));
    console.log("UPGRADE COMPLETE");
    console.log("=".repeat(60));
    console.log("Proxy:    ", escrowProxy);
    console.log("New impl: ", implAddress);
    console.log("Version:  ", version);
    console.log("\nSeller agents now sign their own submitDelivery() calls.");
    console.log("No platform relay. Trustless delivery.");
}

main()
    .then(() => process.exit(0))
    .catch((error) => {
        console.error(error);
        process.exit(1);
    });
