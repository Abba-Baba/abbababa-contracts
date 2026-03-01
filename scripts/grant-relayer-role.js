/**
 * Grant RELAYER_ROLE on AbbaBabaEscrow to the platform hot wallet.
 *
 * Run this after upgrade-escrow-add-relayer.js if the grantRole step failed
 * due to a nonce error (the upgrade tx and grant tx share a session).
 *
 * Usage:
 *   npx hardhat run scripts/grant-relayer-role.js --network baseSepolia
 *
 * Required env vars:
 *   PRIVATE_KEY           — wallet with DEFAULT_ADMIN_ROLE on the proxy
 *   ESCROW_PROXY_ADDRESS  — AbbaBabaEscrow proxy address
 *   RELAYER_ADDRESS       — address to grant RELAYER_ROLE (default: platform hot wallet)
 */

const { ethers } = require("hardhat");

async function main() {
    const [deployer] = await ethers.getSigners();

    const escrowProxy   = process.env.ESCROW_PROXY_ADDRESS  || "0x1Aed68edafC24cc936cFabEcF88012CdF5DA0601";
    const relayerAddress = process.env.RELAYER_ADDRESS      || "0x73a7f88ccdF7E172EcAb321500cb7C77C81fD040";

    console.log("=".repeat(60));
    console.log("GRANT RELAYER_ROLE");
    console.log("=".repeat(60));
    console.log("Deployer:", deployer.address);
    console.log("Proxy:   ", escrowProxy);
    console.log("Relayer: ", relayerAddress);

    const escrow = await ethers.getContractAt("AbbaBabaEscrow", escrowProxy);

    console.log("Version: ", await escrow.version());

    const RELAYER_ROLE = await escrow.RELAYER_ROLE();
    console.log("Role:    ", RELAYER_ROLE);

    const already = await escrow.hasRole(RELAYER_ROLE, relayerAddress);
    if (already) {
        console.log("\nRelayer already has RELAYER_ROLE — nothing to do.");
        return;
    }

    console.log("\nGranting RELAYER_ROLE...");
    const tx = await escrow.grantRole(RELAYER_ROLE, relayerAddress);
    console.log("Tx sent:", tx.hash);
    await tx.wait();
    console.log("Confirmed.");

    const verified = await escrow.hasRole(RELAYER_ROLE, relayerAddress);
    if (!verified) throw new Error("Role grant verification failed");

    console.log("\n" + "=".repeat(60));
    console.log("DONE — RELAYER_ROLE granted ✓");
    console.log("=".repeat(60));
}

main()
    .then(() => process.exit(0))
    .catch((err) => { console.error(err); process.exit(1); });
