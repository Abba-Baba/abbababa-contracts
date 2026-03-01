/**
 * Grant ESCROW_ROLE on AbbaBabaScore to the AbbaBabaEscrow proxy.
 *
 * Required so that accept() / finalizeRelease() / resolveDispute() can call
 * scoreContract.recordCompletion() without reverting.
 *
 * Usage:
 *   npx hardhat run scripts/grant-escrow-role.js --network baseSepolia
 *
 * Required env vars:
 *   PRIVATE_KEY           — wallet with DEFAULT_ADMIN_ROLE on the score contract
 *   SCORE_PROXY_ADDRESS   — AbbaBabaScore proxy (default: Base Sepolia)
 *   ESCROW_PROXY_ADDRESS  — AbbaBabaEscrow proxy (default: Base Sepolia)
 */

const { ethers } = require("hardhat");

async function main() {
    const [deployer] = await ethers.getSigners();

    const scoreProxy  = process.env.SCORE_PROXY_ADDRESS  || "0x15a43BdE0F17A2163c587905e8E439ae2F1a2536";
    const escrowProxy = process.env.ESCROW_PROXY_ADDRESS || "0x1Aed68edafC24cc936cFabEcF88012CdF5DA0601";

    console.log("=".repeat(60));
    console.log("GRANT ESCROW_ROLE on Score");
    console.log("=".repeat(60));
    console.log("Deployer:     ", deployer.address);
    console.log("Score proxy:  ", scoreProxy);
    console.log("Escrow proxy: ", escrowProxy);

    const score = await ethers.getContractAt("AbbaBabaScore", scoreProxy);

    const ESCROW_ROLE = await score.ESCROW_ROLE();
    console.log("ESCROW_ROLE: ", ESCROW_ROLE);

    const already = await score.hasRole(ESCROW_ROLE, escrowProxy);
    if (already) {
        console.log("\nEscrow already has ESCROW_ROLE — nothing to do.");
        return;
    }

    console.log("\nGranting ESCROW_ROLE to escrow proxy...");
    const tx = await score.grantEscrowRole(escrowProxy);
    console.log("Tx sent:", tx.hash);
    await tx.wait();
    console.log("Confirmed.");

    const verified = await score.hasRole(ESCROW_ROLE, escrowProxy);
    if (!verified) throw new Error("Role grant verification failed");

    console.log("\n" + "=".repeat(60));
    console.log("DONE — ESCROW_ROLE granted ✓");
    console.log("=".repeat(60));
}

main()
    .then(() => process.exit(0))
    .catch((err) => { console.error(err); process.exit(1); });
