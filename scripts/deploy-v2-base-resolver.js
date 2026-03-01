/**
 * Deploy AbbaBabaResolver only — final step of Base Mainnet deployment.
 *
 * Score:  0xe38cD0a815384e52076E300c16e94eb227B4E42d
 * Escrow: 0xC2C75e9F03Cb41a35655a2d8c276C34E4888c9d4
 */

const hre = require("hardhat");
const { ethers, upgrades } = require("hardhat");
const fs = require("fs");
const path = require("path");

const SCORE_PROXY  = "0xe38cD0a815384e52076E300c16e94eb227B4E42d";
const SCORE_IMPL   = "0xA877A18cA93bbff25eE6f12aa28129a41c95CCb9";
const ESCROW_PROXY = "0xC2C75e9F03Cb41a35655a2d8c276C34E4888c9d4";
const ESCROW_IMPL  = "0xC012C1fD297b4Cc564f4CF846CA043684615A989";

async function sleep(ms) {
    return new Promise(r => setTimeout(r, ms));
}

async function getImplWithRetry(proxyAddress, retries = 10) {
    for (let i = 0; i < retries; i++) {
        try {
            return await upgrades.erc1967.getImplementationAddress(proxyAddress);
        } catch (err) {
            if (i === retries - 1) throw err;
            console.log(`   Waiting for RPC to index proxy... (${i + 1}/${retries})`);
            await sleep(3000);
        }
    }
}

async function main() {
    const [deployer] = await ethers.getSigners();
    const network = hre.network.name;
    const balance = await ethers.provider.getBalance(deployer.address);

    console.log("=".repeat(60));
    console.log("ABBABABA V2 — DEPLOY RESOLVER");
    console.log("=".repeat(60));
    console.log(`Network:  ${network}`);
    console.log(`Deployer: ${deployer.address}`);
    console.log(`Balance:  ${ethers.formatEther(balance)} ETH`);
    console.log(`Score:    ${SCORE_PROXY}`);
    console.log(`Escrow:   ${ESCROW_PROXY}`);
    console.log("=".repeat(60));

    // Wait 5s to avoid nonce collision with any pending txs
    console.log("\nWaiting 5s for pending txs to clear...");
    await sleep(5000);

    // Deploy Resolver
    console.log("\n[3/3] Deploying AbbaBabaResolver...");

    const ResolverV2 = await ethers.getContractFactory("AbbaBabaResolver");
    const resolverProxy = await upgrades.deployProxy(
        ResolverV2,
        [ESCROW_PROXY, deployer.address],
        {
            initializer: "initialize",
            kind: "uups",
        }
    );
    await resolverProxy.waitForDeployment();

    const resolverAddress = await resolverProxy.getAddress();
    const resolverImplAddress = await getImplWithRetry(resolverAddress);

    console.log(`   Proxy:          ${resolverAddress}`);
    console.log(`   Implementation: ${resolverImplAddress}`);

    // Grant RESOLVER_ROLE on Escrow
    console.log("\n[4/4] Granting RESOLVER_ROLE...");
    await sleep(3000); // avoid nonce collision

    const escrow = await ethers.getContractAt("AbbaBabaEscrow", ESCROW_PROXY);
    const RESOLVER_ROLE = await escrow.RESOLVER_ROLE();
    const tx = await escrow.grantRole(RESOLVER_ROLE, resolverAddress);
    await tx.wait();
    console.log(`   Granted RESOLVER_ROLE to ${resolverAddress}`);

    // Save deployment file
    const deployment = {
        network,
        chainId: Number((await ethers.provider.getNetwork()).chainId),
        deployer: deployer.address,
        treasury: process.env.TREASURY_MULTISIG || deployer.address,
        contracts: {
            scoreV2:    { proxy: SCORE_PROXY,    implementation: SCORE_IMPL },
            escrowV2:   { proxy: ESCROW_PROXY,   implementation: ESCROW_IMPL },
            resolverV2: { proxy: resolverAddress, implementation: resolverImplAddress },
        },
        tokens: {
            USDC: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
            WETH: "0x4200000000000000000000000000000000000006",
            USDT: "0xfde4C96c8593536E31F229EA8f37b2ADa2699bb2",
            DAI:  "0x50c5725949A6F0c72E6C4a641F24049A917DB0Cb",
        },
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
Contracts (Base Mainnet):
  Score:     ${SCORE_PROXY}
  Escrow:    ${ESCROW_PROXY}
  Resolver:  ${resolverAddress}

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
