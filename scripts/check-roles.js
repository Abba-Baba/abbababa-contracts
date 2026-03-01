const { ethers } = require("hardhat");
async function main() {
  const escrow = await ethers.getContractAt("AbbaBabaEscrow", "0x1Aed68edafC24cc936cFabEcF88012CdF5DA0601");
  const RELAYER_ROLE = await escrow.RELAYER_ROLE();
  const hasRole = await escrow.hasRole(RELAYER_ROLE, "0x73a7f88ccdF7E172EcAb321500cb7C77C81fD040");
  console.log("Version:                    ", await escrow.version());
  console.log("RELAYER_ROLE hash:          ", RELAYER_ROLE);
  console.log("Hot wallet has RELAYER_ROLE:", hasRole);
}
main().catch(console.error);
