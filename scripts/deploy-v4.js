/**
 * Deploy ServiceEscrowV4 + AgentTrustScore + DisputeResolver to Base Sepolia.
 *
 * Usage:
 *   npx hardhat run scripts/deploy-v4.js --network baseSepolia
 *   npx hardhat run scripts/deploy-v4.js --network base
 *
 * Required env vars:
 *   PRIVATE_KEY — wallet that deploys the contracts
 *   BASE_SEPOLIA_RPC_URL — Base Sepolia RPC endpoint
 *   BASESCAN_API_KEY — for contract verification (optional)
 */

const hre = require('hardhat')

// Token addresses per chain
const TOKEN_WHITELIST = {
    base: {
        USDC: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
    },
    baseSepolia: {
        USDC: '0x036CbD53842c5426634e7929541eC2318f3dCF7e',
    },
}

async function main() {
    const [deployer] = await hre.ethers.getSigners()
    const network = hre.network.name

    console.log('='.repeat(60))
    console.log(`Deploying ServiceEscrowV4 Suite to ${network}`)
    console.log('='.repeat(60))
    console.log(`Deployer: ${deployer.address}`)
    console.log(`Balance: ${hre.ethers.formatEther(await hre.ethers.provider.getBalance(deployer.address))} ETH`)
    console.log()

    // =========================================================================
    // Step 1: Deploy AbbababaScore
    // =========================================================================
    console.log('Step 1: Deploying AbbababaScore...')
    const AbbababaScore = await hre.ethers.getContractFactory('AbbababaScore')
    const trustScore = await AbbababaScore.deploy()
    await trustScore.waitForDeployment()
    const trustScoreAddress = await trustScore.getAddress()
    console.log(`  AbbababaScore deployed to: ${trustScoreAddress}`)

    // =========================================================================
    // Step 2: Deploy AbbababaEscrow
    // =========================================================================
    console.log('\nStep 2: Deploying AbbababaEscrow...')
    const AbbababaEscrow = await hre.ethers.getContractFactory('AbbababaEscrow')

    const tokens = TOKEN_WHITELIST[network] || TOKEN_WHITELIST.baseSepolia
    const initialTokenAddresses = Object.values(tokens)
    console.log(`  Initial tokens: ${Object.keys(tokens).join(', ')}`)

    // Constructor: (address _treasury, address _trustScore, address[] _initialTokens)
    const escrow = await AbbababaEscrow.deploy(
        deployer.address,      // Treasury (use deployer for now)
        trustScoreAddress,     // AgentTrustScore contract
        initialTokenAddresses  // Initial token whitelist
    )
    await escrow.waitForDeployment()
    const escrowAddress = await escrow.getAddress()
    console.log(`  AbbababaEscrow deployed to: ${escrowAddress}`)

    // =========================================================================
    // Step 3: Deploy AbbababaResolver
    // =========================================================================
    console.log('\nStep 3: Deploying AbbababaResolver...')
    const AbbababaResolver = await hre.ethers.getContractFactory('AbbababaResolver')
    const resolver = await AbbababaResolver.deploy(escrowAddress)
    await resolver.waitForDeployment()
    const resolverAddress = await resolver.getAddress()
    console.log(`  AbbababaResolver deployed to: ${resolverAddress}`)

    // =========================================================================
    // Step 4: Configure roles
    // =========================================================================
    console.log('\nStep 4: Configuring roles...')

    // Grant ESCROW_ROLE to AbbababaEscrow on AbbababaScore
    console.log('  Granting ESCROW_ROLE to AbbababaEscrow on AbbababaScore...')
    const grantEscrowTx = await trustScore.grantEscrowRole(escrowAddress)
    await grantEscrowTx.wait()
    console.log('  Done.')

    // Grant RESOLVER_ROLE to AbbababaResolver on AbbababaEscrow
    console.log('  Granting RESOLVER_ROLE to AbbababaResolver on AbbababaEscrow...')
    const RESOLVER_ROLE = await escrow.RESOLVER_ROLE()
    const grantResolverTx = await escrow.grantRole(RESOLVER_ROLE, resolverAddress)
    await grantResolverTx.wait()
    console.log('  Done.')

    // =========================================================================
    // Summary
    // =========================================================================
    console.log('\n' + '='.repeat(60))
    console.log('DEPLOYMENT SUMMARY')
    console.log('='.repeat(60))
    console.log(`Network:          ${network}`)
    console.log(`Chain ID:         ${hre.network.config.chainId}`)
    console.log()
    console.log('Contracts:')
    console.log(`  AbbababaScore:     ${trustScoreAddress}`)
    console.log(`  AbbababaEscrow:    ${escrowAddress}`)
    console.log(`  AbbababaResolver:  ${resolverAddress}`)
    console.log()
    console.log('Configuration:')
    console.log(`  Treasury:          ${deployer.address}`)
    console.log(`  Tokens:            ${Object.keys(tokens).join(', ')}`)
    console.log(`  Fee:               2% deducted from escrow (98% locked for seller)`)
    console.log(`  Dispute window:    24 hours`)
    console.log(`  Abandonment grace: 7 days`)
    console.log()

    // =========================================================================
    // Verification (if API key available)
    // =========================================================================
    if (process.env.BASESCAN_API_KEY) {
        console.log('Verifying contracts on BaseScan...')
        console.log()

        try {
            await hre.run('verify:verify', {
                address: trustScoreAddress,
                constructorArguments: [],
            })
            console.log('  AbbababaScore verified')
        } catch (err) {
            console.log(`  AbbababaScore verification: ${err.message}`)
        }

        try {
            await hre.run('verify:verify', {
                address: escrowAddress,
                constructorArguments: [deployer.address, trustScoreAddress, initialTokenAddresses],
            })
            console.log('  AbbababaEscrow verified')
        } catch (err) {
            console.log(`  AbbababaEscrow verification: ${err.message}`)
        }

        try {
            await hre.run('verify:verify', {
                address: resolverAddress,
                constructorArguments: [escrowAddress],
            })
            console.log('  AbbababaResolver verified')
        } catch (err) {
            console.log(`  AbbababaResolver verification: ${err.message}`)
        }
    }

    // =========================================================================
    // Output for .env
    // =========================================================================
    console.log('\n' + '='.repeat(60))
    console.log('ADD TO .env:')
    console.log('='.repeat(60))
    console.log(`ABBABABA_ESCROW_ADDRESS=${escrowAddress}`)
    console.log(`ABBABABA_SCORE_ADDRESS=${trustScoreAddress}`)
    console.log(`ABBABABA_RESOLVER_ADDRESS=${resolverAddress}`)
}

main()
    .then(() => process.exit(0))
    .catch(error => {
        console.error(error)
        process.exit(1)
    })
