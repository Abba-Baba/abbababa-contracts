/**
 * Setup Multisig Wallets & Roles on Deployed V2 Contracts
 *
 * Wallet Map:
 *   Treasury  (Abba Baba Base Treasury)  0xa386881e9C8838D9839856d09cF269E210ce9B49
 *   Ops Admin (Abba Baba Base Admin)     0xd31432c9c2bBdCDF6ECfEc90BAb1C8599dD1A15b
 *   Resolver  (Abba Baba Base Resolver)  0x16944175D56c235E1070726F79E4564558A1206A
 *
 * What this script does:
 *   EscrowV2:
 *     - updateTreasury(TREASURY)             → 2% fees go to Treasury multisig
 *     - grantRole(DEFAULT_ADMIN_ROLE, OPS)   → Ops multisig can upgrade + manage
 *     - grantRole(TREASURY_ROLE, OPS)        → Ops multisig can update treasury address
 *     - grantRole(PAUSER_ROLE, OPS)          → Ops multisig can pause/unpause
 *     - grantRole(RESOLVER_ROLE, RESOLVER)   → Backend hot wallet submits resolutions
 *
 *   ResolverV2:
 *     - grantRole(DEFAULT_ADMIN_ROLE, OPS)   → Ops multisig can upgrade
 *     - grantRole(RESOLVER_ROLE, RESOLVER)   → Backend hot wallet submits via Resolver
 *
 *   ScoreV2:
 *     - grantRole(DEFAULT_ADMIN_ROLE, OPS)   → Ops multisig can upgrade
 *
 * After granting all roles this script also revokes the deployer EOA from all roles
 * so that the multisigs become the sole admins. Run setup-wallets.js once per network.
 *
 * Usage:
 *   npx hardhat run scripts/setup-wallets.js --network baseSepolia
 *
 * Required env vars (in contracts/.env):
 *   PRIVATE_KEY               — deployer key (current DEFAULT_ADMIN_ROLE holder)
 *   BASE_SEPOLIA_RPC_URL      — RPC endpoint
 *   ABBABABA_ESCROW_ADDRESS   — EscrowV2 proxy address
 *   ABBABABA_SCORE_ADDRESS    — ScoreV2 proxy address
 *   ABBABABA_RESOLVER_ADDRESS — ResolverV2 proxy address
 */

const { ethers } = require("hardhat");

// ─── Wallet Addresses ────────────────────────────────────────────────────────
const TREASURY  = "0xa386881e9C8838D9839856d09cF269E210ce9B49"; // Abba Baba Base Treasury
const OPS_ADMIN = "0xd31432c9c2bBdCDF6ECfEc90BAb1C8599dD1A15b"; // Abba Baba Base Admin
const RESOLVER  = "0x16944175D56c235E1070726F79E4564558A1206A"; // Abba Baba Base Resolver

async function main() {
    const [deployer] = await ethers.getSigners();

    const escrowAddress   = process.env.ABBABABA_ESCROW_ADDRESS;
    const scoreAddress    = process.env.ABBABABA_SCORE_ADDRESS;
    const resolverAddress = process.env.ABBABABA_RESOLVER_ADDRESS;

    if (!escrowAddress || !scoreAddress || !resolverAddress) {
        throw new Error(
            "Missing contract addresses. Set ABBABABA_ESCROW_ADDRESS, " +
            "ABBABABA_SCORE_ADDRESS, ABBABABA_RESOLVER_ADDRESS in contracts/.env"
        );
    }

    console.log("=".repeat(60));
    console.log("ABBABABA WALLET SETUP");
    console.log("=".repeat(60));
    console.log(`Deployer:  ${deployer.address}`);
    console.log(`Treasury:  ${TREASURY}`);
    console.log(`Ops Admin: ${OPS_ADMIN}`);
    console.log(`Resolver:  ${RESOLVER}`);
    console.log(`Escrow:    ${escrowAddress}`);
    console.log(`Score:     ${scoreAddress}`);
    console.log(`Resolver contract: ${resolverAddress}`);
    console.log("=".repeat(60));

    // ─── Connect to contracts ─────────────────────────────────────────────────
    const escrow   = await ethers.getContractAt("AbbaBabaEscrow",   escrowAddress);
    const score    = await ethers.getContractAt("AbbaBabaScore",    scoreAddress);
    const resolver = await ethers.getContractAt("AbbaBabaResolver", resolverAddress);

    // ─── Read role identifiers ────────────────────────────────────────────────
    const DEFAULT_ADMIN_ROLE = ethers.ZeroHash; // 0x00
    const RESOLVER_ROLE      = await escrow.RESOLVER_ROLE();
    const TREASURY_ROLE      = await escrow.TREASURY_ROLE();
    const PAUSER_ROLE        = await escrow.PAUSER_ROLE();

    // ─── 1. EscrowV2 ─────────────────────────────────────────────────────────
    console.log("\n[EscrowV2] Configuring roles and treasury...");

    console.log("  updateTreasury → Treasury multisig");
    await (await escrow.updateTreasury(TREASURY)).wait();

    console.log("  grantRole(DEFAULT_ADMIN_ROLE → OPS_ADMIN)");
    await (await escrow.grantRole(DEFAULT_ADMIN_ROLE, OPS_ADMIN)).wait();

    console.log("  grantRole(TREASURY_ROLE → OPS_ADMIN)");
    await (await escrow.grantRole(TREASURY_ROLE, OPS_ADMIN)).wait();

    console.log("  grantRole(PAUSER_ROLE → OPS_ADMIN)");
    await (await escrow.grantRole(PAUSER_ROLE, OPS_ADMIN)).wait();

    console.log("  grantRole(RESOLVER_ROLE → RESOLVER hot wallet)");
    await (await escrow.grantRole(RESOLVER_ROLE, RESOLVER)).wait();

    // ─── 2. ResolverV2 ───────────────────────────────────────────────────────
    console.log("\n[ResolverV2] Configuring roles...");

    const resolverDefaultAdmin = ethers.ZeroHash;
    const resolverResolverRole = await resolver.RESOLVER_ROLE();

    console.log("  grantRole(DEFAULT_ADMIN_ROLE → OPS_ADMIN)");
    await (await resolver.grantRole(resolverDefaultAdmin, OPS_ADMIN)).wait();

    console.log("  grantRole(RESOLVER_ROLE → RESOLVER hot wallet)");
    await (await resolver.grantRole(resolverResolverRole, RESOLVER)).wait();

    // ─── 3. ScoreV2 ──────────────────────────────────────────────────────────
    console.log("\n[ScoreV2] Configuring roles...");

    console.log("  grantRole(DEFAULT_ADMIN_ROLE → OPS_ADMIN)");
    await (await score.grantRole(DEFAULT_ADMIN_ROLE, OPS_ADMIN)).wait();

    // ─── 4. Revoke deployer from all roles ───────────────────────────────────
    // Deployer never had RESOLVER_ROLE directly — only the Resolver contract proxy
    // and the RESOLVER hot wallet get it. Revoke the rest.
    console.log("\n[Revoke Deployer] Removing deployer EOA from all roles...");

    console.log("  revokeRole(DEFAULT_ADMIN_ROLE on EscrowV2 → deployer)");
    await (await escrow.revokeRole(DEFAULT_ADMIN_ROLE, deployer.address)).wait();

    console.log("  revokeRole(TREASURY_ROLE on EscrowV2 → deployer)");
    await (await escrow.revokeRole(TREASURY_ROLE, deployer.address)).wait();

    console.log("  revokeRole(PAUSER_ROLE on EscrowV2 → deployer)");
    await (await escrow.revokeRole(PAUSER_ROLE, deployer.address)).wait();

    console.log("  revokeRole(DEFAULT_ADMIN_ROLE on ResolverV2 → deployer)");
    await (await resolver.revokeRole(resolverDefaultAdmin, deployer.address)).wait();

    console.log("  revokeRole(RESOLVER_ROLE on ResolverV2 → deployer)");
    await (await resolver.revokeRole(resolverResolverRole, deployer.address)).wait();

    console.log("  revokeRole(DEFAULT_ADMIN_ROLE on ScoreV2 → deployer)");
    await (await score.revokeRole(DEFAULT_ADMIN_ROLE, deployer.address)).wait();

    // ─── Summary ─────────────────────────────────────────────────────────────
    console.log("\n" + "=".repeat(60));
    console.log("SETUP COMPLETE");
    console.log("=".repeat(60));
    console.log(`
Roles configured and deployer EOA fully revoked.

EscrowV2 (${escrowAddress}):
  treasury           → ${TREASURY}
  DEFAULT_ADMIN_ROLE → OPS_ADMIN only
  TREASURY_ROLE      → OPS_ADMIN only
  PAUSER_ROLE        → OPS_ADMIN only
  RESOLVER_ROLE      → resolver contract + RESOLVER hot wallet

ResolverV2 (${resolverAddress}):
  DEFAULT_ADMIN_ROLE → OPS_ADMIN only
  RESOLVER_ROLE      → RESOLVER hot wallet only

ScoreV2 (${scoreAddress}):
  DEFAULT_ADMIN_ROLE → OPS_ADMIN only

Deployer EOA (${deployer.address}) has NO remaining roles.
Multisigs are now sole admins.
`);
    console.log("=".repeat(60));
}

main()
    .then(() => process.exit(0))
    .catch((error) => {
        console.error(error);
        process.exit(1);
    });
