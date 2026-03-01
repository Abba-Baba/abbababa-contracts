const { ethers, upgrades } = require("hardhat");

async function main() {
    const [deployer] = await ethers.getSigners();
    console.log("Deployer:", deployer.address);

    const balance = await ethers.provider.getBalance(deployer.address);
    console.log("Balance:", ethers.formatEther(balance), "ETH");

    // Deploy Score with explicit gas settings
    console.log("\nDeploying AbbababaScoreV1...");
    const AbbababaScoreV1 = await ethers.getContractFactory("AbbababaScoreV1");

    const score = await upgrades.deployProxy(
        AbbababaScoreV1,
        [deployer.address],
        {
            kind: "uups",
            txOverrides: {
                gasLimit: 3000000
            }
        }
    );

    console.log("Waiting for deployment...");
    await score.waitForDeployment();

    const scoreAddress = await score.getAddress();
    console.log("Score Proxy:", scoreAddress);

    const implAddress = await upgrades.erc1967.getImplementationAddress(scoreAddress);
    console.log("Score Implementation:", implAddress);

    console.log("\nScore deployed successfully!");
}

main()
    .then(() => process.exit(0))
    .catch((error) => {
        console.error("Error:", error);
        process.exit(1);
    });
