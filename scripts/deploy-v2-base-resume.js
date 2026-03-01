/**
 * Resume V2 deployment on Base Mainnet
 *
 * Score proxy already deployed at 0xe38cD0a815384e52076E300c16e94eb227B4E42d
 * This script deploys Escrow + Resolver and configures roles.
 */

const hre = require("hardhat");
const { ethers, upgrades } = require("hardhat");
const fs = require("fs");
const path = require("path");

const SCORE_PROXY = "0xe38cD0a815384e52076E300c16e94eb227B4E42d";
const SCORE_IMPL = "0xA877A18cA93bbff25eE6f12aa28129a41c95CCb9";

const TOKEN_WHITELIST = {
    base: {
        USDC: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
        WETH: "0x4200000000000000000000000000000000000006",
        USDT: "0xfde4C96c8593536E31F229EA8f37b2ADa2699bb2",
        DAI:  "0x50c5725949A6F0c72E6C4a641F24049A917DB0Cb",
    },
};

/**
 * Wait for ERC-1967 implementation slot to be readable.
 * Retries up to 10 times with 3s delay — avoids the "doesn't look like a proxy" error
 * when the RPC hasn't indexed the new contract yet.
 */
async function getImplAddressWithRetry(proxyAddress, retries = 10) {
    for (let i = 0; i < retries; i++) {
        try {
            return await upgrades.erc1967.getImplementationAddress(proxyAddress);
        } catch (err) {
            if (i === retries - 1) throw err;
            console.log(`   Waiting for RPC to index proxy... (attempt ${i + 1}/${retries})`);
            await new Promise(r => setTimeout(r, 3000));
        }
    }
}

async function main() {
    const [deployer] = await ethers.getSigners();
    const network = hre.network.name;

    const balance = await ethers.provider.getBalance(deployer.address);
    console.log("=".repeat(60));
    console.log("ABBABABA V2 DEPLOYMENT — RESUME");
    console.log("=".repeat(60));
    console.log(`Network:  ${network}`);
    console.log(`Deployer: ${deployer.address}`);
    console.log(`Balance:  ${ethers.formatEther(balance)} ETH`);
    console.log(`Score:    ${SCORE_PROXY} (already deployed)`);
    console.log("=".repeat(60));

    const tokens = TOKEN_WHITELIST[network] || TOKEN_WHITELIST.base;
    const initialTokens = Object.values(tokens);
    const treasury = process.env.TREASURY_MULTISIG || deployer.address;
    console.log(`Treasury: ${treasury}`);
    console.log(`Tokens:   ${Object.keys(tokens).join(", ")}`);

    // ========================================================================
    // 2. Deploy AbbaBabaEscrow
    // ========================================================================
    console.log("\n[2/3] Deploying AbbaBabaEscrow...");

    const EscrowV2 = await ethers.getContractFactory("AbbaBabaEscrow");
    const escrowProxy = await upgrades.deployProxy(
        EscrowV2,
        [treasury, SCORE_PROXY, initialTokens],
        {
            initializer: "initialize",
            kind: "uups",
        }
    );
    await escrowProxy.waitForDeployment();

    const escrowAddress = await escrowProxy.getAddress();
    const escrowImplAddress = getImplAddressWithRetry(escrowAddress);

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
    const resolverImplAddress = getImplAddressWithRetry(resolverAddress);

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
    // Summary + save deployment file
    // ========================================================================
    const deployment = {
        network,
        chainId: Number((await ethers.provider.getNetwork()).chainId),
        deployer: deployer.address,
        treasury,
        contracts: {
            scoreV2: { proxy: SCORE_PROXY, implementation: SCORE_IMPL },
            escrowV2: { proxy: escrowAddress, implementation: escrowImplAddress },
            resolverV2: { proxy: resolverAddress, implementation: resolverImplAddress },
        },
        tokens,
        timestamp: new Date().toISOString(),
    };

    const deployDir = path.join(__dirname, "..", "deployments");
    if (!fs.existsSync(deployDir)) fs.mkdirSync(deployDir);
    const deployFile = path.join(deployDir, `base-v2-${Date.now()}.json`);
    fs.writeFileSync(deployFile, JSON.stringify(deployment, null, 2));

    console.log("\n" + "=".repeat(60));
    console.log("DEPLOYMENT COMPLETE");
    console.log("=".repeat(60));
    console.log(`
Network:     ${network}
Chain ID:    ${deployment.chainId}

Contracts:
  Score:     ${SCORE_PROXY}
  Escrow:    ${escrowAddress}
  Resolver:  ${resolverAddress}

Implementation Addresses:
  Score:     ${SCORE_IMPL}
  Escrow:    ${escrowImplAddress}
  Resolver:  ${resolverImplAddress}

Configuration:
  Treasury:  ${treasury}
  Tokens:    ${Object.keys(tokens).join(", ")}
  Fee:       2% (200 BPS)

Roles Granted:
  RESOLVER_ROLE → ResolverV2

Saved to: ${deployFile}
`);
    console.log("=".repeat(60));
}

main()
    .then(() => process.exit(0))
    .catch((error) => {
        console.error(error);
        process.exit(1);
    });
