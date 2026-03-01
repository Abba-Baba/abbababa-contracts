/**
 * Upgrade AbbaBabaEscrow to v2.1.0 and grant RELAYER_ROLE to the platform relayer.
 *
 * Changes in v2.1.0:
 *   - Added RELAYER_ROLE constant
 *   - submitDelivery: accepts msg.sender == seller OR hasRole(RELAYER_ROLE, caller)
 *
 * Usage:
 *   npx hardhat run scripts/upgrade-escrow-add-relayer.js --network baseSepolia
 *   npx hardhat run scripts/upgrade-escrow-add-relayer.js --network base
 *
 * Required env vars:
 *   PRIVATE_KEY           — deployer / DEFAULT_ADMIN_ROLE wallet
 *   ESCROW_PROXY_ADDRESS  — existing AbbaBabaEscrow UUPS proxy address
 *   RELAYER_ADDRESS       — platform relayer wallet (0x73a7f88ccdF7E172EcAb321500cb7C77C81fD040)
 */

const hre = require("hardhat");
const { ethers, upgrades } = require("hardhat");

async function main() {
    const [deployer] = await ethers.getSigners();
    const network = hre.network.name;

    const escrowProxy = process.env.ESCROW_PROXY_ADDRESS;
    const relayerAddress = process.env.RELAYER_ADDRESS || "0x73a7f88ccdF7E172EcAb321500cb7C77C81fD040";

    if (!escrowProxy) {
        throw new Error("ESCROW_PROXY_ADDRESS env var is required");
    }

    console.log("=".repeat(60));
    console.log("ABBABABAESCROW UPGRADE — v2.0.0 → v2.1.0");
    console.log("=".repeat(60));
    console.log("Network:        ", network);
    console.log("Deployer:       ", deployer.address);
    console.log("Proxy address:  ", escrowProxy);
    console.log("Relayer address:", relayerAddress);
    console.log("=".repeat(60));

    // 1. Compile new implementation
    const AbbaBabaEscrow = await ethers.getContractFactory("AbbaBabaEscrow");

    // 2. Upgrade proxy (deploys new impl + calls upgradeToAndCall via UUPS)
    console.log("\n[1/3] Upgrading proxy...");
    const upgraded = await upgrades.upgradeProxy(escrowProxy, AbbaBabaEscrow);
    await upgraded.waitForDeployment();

    const implAddress = await upgrades.erc1967.getImplementationAddress(escrowProxy);
    console.log("      New implementation:", implAddress);
    console.log("      Proxy (unchanged): ", escrowProxy);

    // 3. Verify version
    const version = await upgraded.version();
    console.log("      Contract version:  ", version);
    if (version !== "2.1.0") {
        throw new Error(`Expected version 2.1.0, got ${version}`);
    }

    // 4. Grant RELAYER_ROLE
    const RELAYER_ROLE = await upgraded.RELAYER_ROLE();
    console.log("\n[2/3] Granting RELAYER_ROLE...");
    console.log("      Role hash:", RELAYER_ROLE);

    const alreadyHasRole = await upgraded.hasRole(RELAYER_ROLE, relayerAddress);
    if (alreadyHasRole) {
        console.log("      Relayer already has RELAYER_ROLE — skipping grant.");
    } else {
        const tx = await upgraded.grantRole(RELAYER_ROLE, relayerAddress);
        await tx.wait();
        console.log("      RELAYER_ROLE granted. Tx:", tx.hash);
    }

    // 5. Verify role assignment
    console.log("\n[3/3] Verifying role...");
    const hasRole = await upgraded.hasRole(RELAYER_ROLE, relayerAddress);
    if (!hasRole) {
        throw new Error(`RELAYER_ROLE grant verification failed for ${relayerAddress}`);
    }
    console.log("      Verified: relayer has RELAYER_ROLE ✓");

    console.log("\n" + "=".repeat(60));
    console.log("UPGRADE COMPLETE");
    console.log("=".repeat(60));
    console.log("Proxy:        ", escrowProxy);
    console.log("New impl:     ", implAddress);
    console.log("Version:      ", version);
    console.log("Relayer:      ", relayerAddress);
    console.log("RELAYER_ROLE:", RELAYER_ROLE);
}

main()
    .then(() => process.exit(0))
    .catch((error) => {
        console.error(error);
        process.exit(1);
    });
