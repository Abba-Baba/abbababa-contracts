/**
 * Deploy ServiceEscrow to Base chain (mainnet or testnet).
 *
 * Usage:
 *   npx hardhat run scripts/deploy-base.js --network base
 *   npx hardhat run scripts/deploy-base.js --network baseSepolia
 *
 * Required env vars:
 *   DEPLOYER_PRIVATE_KEY — wallet that deploys the contract
 *   BASE_RPC_URL — Base RPC endpoint (or BASE_SEPOLIA_RPC_URL for testnet)
 */

const hre = require('hardhat')

// Token addresses per chain
const TOKEN_WHITELIST = {
  // Base Mainnet
  base: {
    USDC: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
    // MOLT: '<MOLT_BASE_MAINNET_ADDRESS>', // Uncomment when MOLT is deployed
  },
  // Base Sepolia (testnet)
  baseSepolia: {
    USDC: '0x036CbD53842c5426634e7929541eC2318f3dCF7e',
  },
}

async function main() {
  const [deployer] = await hre.ethers.getSigners()
  const network = hre.network.name

  console.log(`Deploying ServiceEscrow to ${network}`)
  console.log(`Deployer: ${deployer.address}`)
  console.log(`Balance: ${hre.ethers.formatEther(await hre.ethers.provider.getBalance(deployer.address))} ETH`)

  // Deploy ServiceEscrowV3
  const ServiceEscrow = await hre.ethers.getContractFactory('ServiceEscrowV3')

  // Get initial token addresses for whitelist
  const tokens = TOKEN_WHITELIST[network] || TOKEN_WHITELIST.baseSepolia
  const initialTokenAddresses = Object.values(tokens)

  console.log(`Initial tokens: ${Object.keys(tokens).join(', ')}`)

  // Constructor args: (address _treasury, address[] memory _initialTokens)
  const escrow = await ServiceEscrow.deploy(deployer.address, initialTokenAddresses)
  await escrow.waitForDeployment()

  const escrowAddress = await escrow.getAddress()
  console.log(`ServiceEscrowV3 deployed to: ${escrowAddress}`)

  console.log('\n--- Deployment Summary ---')
  console.log(`Network: ${network}`)
  console.log(`Escrow: ${escrowAddress}`)
  console.log(`Tokens: ${Object.keys(tokens).join(', ')}`)
  console.log(`Fee: 2% deducted from escrow (98% locked for seller)`)

  // Verify on explorer (if API key available)
  if (process.env.BASESCAN_API_KEY) {
    console.log('\nVerifying on BaseScan...')
    try {
      await hre.run('verify:verify', {
        address: escrowAddress,
        constructorArguments: [deployer.address, initialTokenAddresses],
      })
      console.log('✓ Verified on BaseScan')
    } catch (err) {
      console.log('Verification failed (may already be verified):', err.message)
    }
  }
}

main()
  .then(() => process.exit(0))
  .catch(error => {
    console.error(error)
    process.exit(1)
  })
