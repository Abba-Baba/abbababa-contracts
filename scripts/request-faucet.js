require("dotenv").config();
const { CdpClient } = require("@coinbase/cdp-sdk");

/**
 * Request Base Sepolia testnet ETH from Coinbase faucet.
 *
 * Required environment variables:
 * - CDP_API_KEY_ID: Your CDP API key ID
 * - CDP_API_KEY_SECRET: Your CDP API key secret
 *
 * Usage:
 *   node scripts/request-faucet.js [address]
 *
 * If no address provided, uses PRIVATE_KEY from .env to derive address.
 */
async function main() {
    // Get target address
    let address = process.argv[2];

    if (!address) {
        // Derive from private key if not provided
        const { ethers } = require("ethers");
        const privateKey = process.env.PRIVATE_KEY;
        if (!privateKey) {
            console.error("Error: Provide address as argument or set PRIVATE_KEY in .env");
            process.exit(1);
        }
        const wallet = new ethers.Wallet(privateKey);
        address = wallet.address;
    }

    console.log("Requesting faucet for address:", address);

    // Check for CDP credentials
    if (!process.env.CDP_API_KEY_ID || !process.env.CDP_API_KEY_SECRET) {
        console.error("\nError: CDP credentials not found.");
        console.error("Please set in .env:");
        console.error("  CDP_API_KEY_ID=your-key-id");
        console.error("  CDP_API_KEY_SECRET=your-key-secret");
        console.error("\nGet credentials at: https://portal.cdp.coinbase.com/");
        process.exit(1);
    }

    try {
        const cdp = new CdpClient();

        console.log("Requesting ETH from Base Sepolia faucet...");

        const faucetResponse = await cdp.evm.requestFaucet({
            address: address,
            network: "base-sepolia",
            token: "eth"
        });

        console.log("\nFaucet request successful!");
        console.log("Transaction hash:", faucetResponse.transactionHash);
        console.log("View on explorer: https://sepolia.basescan.org/tx/" + faucetResponse.transactionHash);
        console.log("\nNote: Faucet provides 0.0001 ETH per request (max 1000/day)");
        console.log("Run this script multiple times if you need more.");

    } catch (error) {
        console.error("\nFaucet request failed:", error.message);

        if (error.message.includes("rate limit")) {
            console.error("You've hit the rate limit. Try again later.");
        }

        process.exit(1);
    }
}

main();
