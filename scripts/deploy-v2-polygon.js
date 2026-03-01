/**
 * Deploy Abbababa V2 Contracts to Polygon Networks
 *
 * Deploys:
 *   1. AbbaBabaScore (UUPS Proxy)
 *   2. AbbaBabaEscrow (UUPS Proxy)
 *   3. AbbaBabaResolver (UUPS Proxy)
 *
 * Usage:
 *   npx hardhat run scripts/deploy-v2-polygon.js --network polygonAmoy
 *   npx hardhat run scripts/deploy-v2-polygon.js --network polygon
 *
 * Required env vars:
 *   PRIVATE_KEY    — deployer wallet
 *   AMOY_RPC_URL   — Polygon Amoy RPC
 *   POLYGON_RPC_URL — Polygon Mainnet RPC
 */

const hre = require("hardhat");
const { ethers, upgrades } = require("hardhat");

// Token addresses per chain — Tier 1 only at deploy time.
// Tier 2 tokens are added post-launch via setup-tokens.js.
const TOKEN_WHITELIST = {
    polygon: {
        USDC: "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359",
        WPOL: "0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270",
        USDT: "0xc2132D05D31c914a87C6611C10748AEb04B58e8F",
        DAI:  "0x8f3Cf7ad23Cd3CaDbD9735AFf958023239c6A063",
    },
    polygonAmoy: {
        USDC: "0x41E94Eb019C0762f9Bfcf9Fb1E58725BfB0e7582",
    },
};

async function main() {
    const [deployer] = await ethers.getSigners();
    const network = hre.network.name;

    console.log("=".repeat(60));
    console.log("ABBABABA V2 DEPLOYMENT — POLYGON");
    console.log("=".repeat(60));
    console.log(`Network: ${network}`);
    console.log(`Deployer: ${deployer.address}`);

    const balance = await ethers.provider.getBalance(deployer.address);
    console.log(`Balance: ${ethers.formatEther(balance)} MATIC`);
    console.log("=".repeat(60));

    // Get token addresses
    const tokens = TOKEN_WHITELIST[network] || TOKEN_WHITELIST.polygonAmoy;
    const initialTokens = Object.values(tokens);
    console.log(`\nTokens to whitelist: ${Object.keys(tokens).join(", ")}`);

    // Treasury is deployer for now — multisig configured in setup-wallets.js
    const treasury = deployer.address;
    console.log(`Treasury: ${treasury}`);

    // ========================================================================
    // 1. Deploy AbbaBabaScore
    // ========================================================================
    console.log("\n[1/3] Deploying AbbaBabaScore...");

    const ScoreV2 = await ethers.getContractFactory("AbbaBabaScore");
    const scoreProxy = await upgrades.deployProxy(ScoreV2, [deployer.address], {
        initializer: "initialize",
        kind: "uups",
    });
    await scoreProxy.waitForDeployment();

    const scoreAddress = await scoreProxy.getAddress();
    const scoreImplAddress = await upgrades.erc1967.getImplementationAddress(scoreAddress);

    console.log(`   Proxy:          ${scoreAddress}`);
    console.log(`   Implementation: ${scoreImplAddress}`);

    // ========================================================================
    // 2. Deploy AbbaBabaEscrow
    // ========================================================================
    console.log("\n[2/3] Deploying AbbaBabaEscrow...");

    const EscrowV2 = await ethers.getContractFactory("AbbaBabaEscrow");
    const escrowProxy = await upgrades.deployProxy(
        EscrowV2,
        [treasury, scoreAddress, initialTokens],
        {
            initializer: "initialize",
            kind: "uups",
        }
    );
    await escrowProxy.waitForDeployment();

    const escrowAddress = await escrowProxy.getAddress();
    const escrowImplAddress = await upgrades.erc1967.getImplementationAddress(escrowAddress);

    console.log(`   Proxy:          ${escrowAddress}`);
    console.log(`   Implementation: ${escrowImplAddress}`);

    // ========================================================================
    // 3. Deploy AbbaBabaResolver
    // ========================================================================
    console.log("\n[3/3] Deploying AbbaBabaResolver...");

    const ResolverV2 = await ethers.getContractFactory("AbbaBabaResolver");
    const resolverProxy = await upgrades.deployProxy(
        ResolverV2,
        [escrowAddress, deployer.address],
        {
            initializer: "initialize",
            kind: "uups",
        }
    );
    await resolverProxy.waitForDeployment();

    const resolverAddress = await resolverProxy.getAddress();
    const resolverImplAddress = await upgrades.erc1967.getImplementationAddress(resolverAddress);

    console.log(`   Proxy:          ${resolverAddress}`);
    console.log(`   Implementation: ${resolverImplAddress}`);

    // ========================================================================
    // 4. Grant RESOLVER_ROLE to ResolverV2 on EscrowV2
    // ========================================================================
    console.log("\n[4/4] Configuring roles...");

    const escrow = await ethers.getContractAt("AbbaBabaEscrow", escrowAddress);
    const RESOLVER_ROLE = await escrow.RESOLVER_ROLE();

    const tx = await escrow.grantRole(RESOLVER_ROLE, resolverAddress);
    await tx.wait();
    console.log(`   Granted RESOLVER_ROLE to ResolverV2`);

    // ========================================================================
    // Summary
    // ========================================================================
    console.log("\n" + "=".repeat(60));
    console.log("DEPLOYMENT COMPLETE");
    console.log("=".repeat(60));
    console.log(`
Network:     ${network}
Chain ID:    ${(await ethers.provider.getNetwork()).chainId}

Contracts:
  ScoreV2:    ${scoreAddress}
  EscrowV2:   ${escrowAddress}
  ResolverV2: ${resolverAddress}

Implementation Addresses:
  ScoreV2:    ${scoreImplAddress}
  EscrowV2:   ${escrowImplAddress}
  ResolverV2: ${resolverImplAddress}

Configuration:
  Treasury:   ${treasury}
  Tokens:     ${Object.keys(tokens).join(", ")}
  Fee:        2% (200 BPS)

Roles Granted:
  RESOLVER_ROLE → ResolverV2

Next Steps:
  1. Copy addresses above to contracts/.env
  2. Run: npx hardhat run scripts/setup-wallets.js --network ${network}
  3. For mainnet: npx hardhat run scripts/setup-tokens.js --network ${network}
`);
    console.log("=".repeat(60));

    // ========================================================================
    // Verify on Polygonscan (optional)
    // ========================================================================
    if (process.env.POLYGONSCAN_API_KEY) {
        console.log("\nVerifying contracts on Polygonscan...");

        try {
            await hre.run("verify:verify", {
                address: scoreImplAddress,
                constructorArguments: [],
            });
            console.log("   ✓ ScoreV2 implementation verified");
        } catch (e) {
            console.log(`   ⚠ ScoreV2: ${e.message}`);
        }

        try {
            await hre.run("verify:verify", {
                address: escrowImplAddress,
                constructorArguments: [],
            });
            console.log("   ✓ EscrowV2 implementation verified");
        } catch (e) {
            console.log(`   ⚠ EscrowV2: ${e.message}`);
        }

        try {
            await hre.run("verify:verify", {
                address: resolverImplAddress,
                constructorArguments: [],
            });
            console.log("   ✓ ResolverV2 implementation verified");
        } catch (e) {
            console.log(`   ⚠ ResolverV2: ${e.message}`);
        }
    }

    // Output JSON for easy parsing
    const deployment = {
        network,
        chainId: Number((await ethers.provider.getNetwork()).chainId),
        deployer: deployer.address,
        treasury,
        contracts: {
            scoreV2: {
                proxy: scoreAddress,
                implementation: scoreImplAddress,
            },
            escrowV2: {
                proxy: escrowAddress,
                implementation: escrowImplAddress,
            },
            resolverV2: {
                proxy: resolverAddress,
                implementation: resolverImplAddress,
            },
        },
        tokens,
        timestamp: new Date().toISOString(),
    };

    // Save deployment info
    const fs = require("fs");
    const deploymentPath = `./deployments/${network}-v2-${Date.now()}.json`;
    fs.mkdirSync("./deployments", { recursive: true });
    fs.writeFileSync(deploymentPath, JSON.stringify(deployment, null, 2));
    console.log(`\nDeployment saved to: ${deploymentPath}`);
}

main()
    .then(() => process.exit(0))
    .catch((error) => {
        console.error(error);
        process.exit(1);
    });
