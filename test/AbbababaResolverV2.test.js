const { expect } = require("chai");
const { ethers, upgrades } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-network-helpers");

describe("AbbaBabaResolver", function () {
  let resolverContract, escrowContract, scoreContract, mockUSDC;
  let owner, treasury, aiResolver, buyer, seller;

  const RESOLVER_ROLE = ethers.keccak256(ethers.toUtf8Bytes("RESOLVER_ROLE"));
  const ESCROW_ROLE = ethers.keccak256(ethers.toUtf8Bytes("ESCROW_ROLE"));

  const ONE_HOUR = 3600;
  const ONE_DAY = 86400;

  // Dispute outcome enum
  const DisputeOutcome = {
    None: 0,
    BuyerRefund: 1,
    SellerPaid: 2,
    Split: 3,
  };

  beforeEach(async function () {
    [owner, treasury, aiResolver, buyer, seller] = await ethers.getSigners();

    // Deploy MockERC20 (USDC)
    const MockERC20 = await ethers.getContractFactory("MockERC20");
    mockUSDC = await MockERC20.deploy("Mock USDC", "USDC", 6);
    await mockUSDC.waitForDeployment();

    // Deploy AbbaBabaScore
    const AbbaBabaScore = await ethers.getContractFactory("AbbaBabaScore");
    scoreContract = await upgrades.deployProxy(AbbaBabaScore, [owner.address], {
      kind: "uups",
    });
    await scoreContract.waitForDeployment();

    // Deploy AbbaBabaEscrow
    const AbbaBabaEscrow = await ethers.getContractFactory("AbbaBabaEscrow");
    escrowContract = await upgrades.deployProxy(
      AbbaBabaEscrow,
      [treasury.address, await scoreContract.getAddress(), [await mockUSDC.getAddress()]],
      { kind: "uups" }
    );
    await escrowContract.waitForDeployment();

    // Deploy AbbaBabaResolver
    const AbbaBabaResolver = await ethers.getContractFactory("AbbaBabaResolver");
    resolverContract = await upgrades.deployProxy(
      AbbaBabaResolver,
      [await escrowContract.getAddress(), owner.address],
      { kind: "uups" }
    );
    await resolverContract.waitForDeployment();

    // Grant ESCROW_ROLE to escrow contract in score contract
    await scoreContract.grantEscrowRole(await escrowContract.getAddress());

    // Grant RESOLVER_ROLE to the resolver contract in escrow
    await escrowContract.grantRole(RESOLVER_ROLE, await resolverContract.getAddress());

    // Grant RESOLVER_ROLE to AI resolver in resolver contract
    await resolverContract.grantResolverRole(aiResolver.address);

    // Mint USDC to buyer
    await mockUSDC.mint(buyer.address, ethers.parseUnits("10000", 6));
    await mockUSDC.connect(buyer).approve(await escrowContract.getAddress(), ethers.MaxUint256);
  });

  describe("Initialization", function () {
    it("should have correct version", async function () {
      expect(await resolverContract.version()).to.equal("2.0.0");
    });

    it("should set escrow contract correctly", async function () {
      expect(await resolverContract.escrow()).to.equal(await escrowContract.getAddress());
    });

    it("should grant resolver role to admin", async function () {
      expect(await resolverContract.hasRole(RESOLVER_ROLE, owner.address)).to.be.true;
    });
  });

  describe("submitResolution", function () {
    let escrowId;

    beforeEach(async function () {
      escrowId = ethers.keccak256(ethers.toUtf8Bytes("resolver-test"));
      const deadline = (await time.latest()) + ONE_DAY;

      await escrowContract.connect(buyer).createEscrow(
        escrowId,
        seller.address,
        ethers.parseUnits("10", 6),
        await mockUSDC.getAddress(),
        deadline,
        0,
        0,
        ethers.ZeroHash
      );

      const proofHash = ethers.keccak256(ethers.toUtf8Bytes("proof"));
      await escrowContract.connect(seller).submitDelivery(escrowId, proofHash);
      await escrowContract.connect(buyer).dispute(escrowId);
    });

    it("should resolve dispute with BuyerRefund", async function () {
      const reasoning = "Seller failed to deliver quality work";

      await resolverContract.connect(aiResolver).submitResolution(
        escrowId,
        DisputeOutcome.BuyerRefund,
        0,
        0,
        reasoning
      );

      const resolution = await resolverContract.getResolution(escrowId);
      expect(resolution.resolver).to.equal(aiResolver.address);
      expect(resolution.outcome).to.equal(DisputeOutcome.BuyerRefund);
      expect(resolution.reasoning).to.equal(reasoning);
      expect(resolution.resolvedAt).to.be.gt(0);
    });

    it("should resolve dispute with SellerPaid", async function () {
      const reasoning = "Buyer attempted to defraud seller";

      await resolverContract.connect(aiResolver).submitResolution(
        escrowId,
        DisputeOutcome.SellerPaid,
        0,
        0,
        reasoning
      );

      const resolution = await resolverContract.getResolution(escrowId);
      expect(resolution.outcome).to.equal(DisputeOutcome.SellerPaid);
    });

    it("should resolve dispute with Split", async function () {
      const reasoning = "Partial delivery, splitting 60/40";

      await resolverContract.connect(aiResolver).submitResolution(
        escrowId,
        DisputeOutcome.Split,
        60,
        40,
        reasoning
      );

      const resolution = await resolverContract.getResolution(escrowId);
      expect(resolution.outcome).to.equal(DisputeOutcome.Split);
      expect(resolution.buyerPercent).to.equal(60);
      expect(resolution.sellerPercent).to.equal(40);
    });

    it("should emit ResolutionSubmitted event", async function () {
      const reasoning = "Test reasoning";

      await expect(
        resolverContract.connect(aiResolver).submitResolution(
          escrowId,
          DisputeOutcome.BuyerRefund,
          0,
          0,
          reasoning
        )
      )
        .to.emit(resolverContract, "ResolutionSubmitted")
        .withArgs(
          escrowId,
          aiResolver.address,
          DisputeOutcome.BuyerRefund,
          0,
          0,
          reasoning
        );
    });

    it("should reject duplicate resolution", async function () {
      await resolverContract.connect(aiResolver).submitResolution(
        escrowId,
        DisputeOutcome.BuyerRefund,
        0,
        0,
        "First resolution"
      );

      await expect(
        resolverContract.connect(aiResolver).submitResolution(
          escrowId,
          DisputeOutcome.SellerPaid,
          0,
          0,
          "Second attempt"
        )
      ).to.be.revertedWith("Already resolved");
    });

    it("should reject None outcome", async function () {
      await expect(
        resolverContract.connect(aiResolver).submitResolution(
          escrowId,
          DisputeOutcome.None,
          0,
          0,
          "Invalid"
        )
      ).to.be.revertedWith("Invalid outcome");
    });

    it("should reject Split with wrong percentages", async function () {
      await expect(
        resolverContract.connect(aiResolver).submitResolution(
          escrowId,
          DisputeOutcome.Split,
          60,
          50, // Sum is 110
          "Invalid split"
        )
      ).to.be.revertedWith("Must sum to 100");
    });

    it("should reject resolution from non-resolver", async function () {
      await expect(
        resolverContract.connect(buyer).submitResolution(
          escrowId,
          DisputeOutcome.BuyerRefund,
          0,
          0,
          "Unauthorized"
        )
      ).to.be.reverted;
    });

    it("should update escrow status to Resolved", async function () {
      await resolverContract.connect(aiResolver).submitResolution(
        escrowId,
        DisputeOutcome.BuyerRefund,
        0,
        0,
        "Resolved"
      );

      const escrow = await escrowContract.getEscrow(escrowId);
      expect(escrow.status).to.equal(6); // Resolved
    });
  });

  describe("isResolved", function () {
    let escrowId;

    beforeEach(async function () {
      escrowId = ethers.keccak256(ethers.toUtf8Bytes("is-resolved-test"));
      const deadline = (await time.latest()) + ONE_DAY;

      await escrowContract.connect(buyer).createEscrow(
        escrowId,
        seller.address,
        ethers.parseUnits("10", 6),
        await mockUSDC.getAddress(),
        deadline,
        0,
        0,
        ethers.ZeroHash
      );

      const proofHash = ethers.keccak256(ethers.toUtf8Bytes("proof"));
      await escrowContract.connect(seller).submitDelivery(escrowId, proofHash);
      await escrowContract.connect(buyer).dispute(escrowId);
    });

    it("should return false before resolution", async function () {
      expect(await resolverContract.isResolved(escrowId)).to.be.false;
    });

    it("should return true after resolution", async function () {
      await resolverContract.connect(aiResolver).submitResolution(
        escrowId,
        DisputeOutcome.BuyerRefund,
        0,
        0,
        "Resolved"
      );

      expect(await resolverContract.isResolved(escrowId)).to.be.true;
    });
  });

  describe("Admin functions", function () {
    it("should allow admin to update escrow contract", async function () {
      const newEscrow = ethers.Wallet.createRandom().address;

      await resolverContract.updateEscrowContract(newEscrow);

      expect(await resolverContract.escrow()).to.equal(newEscrow);
    });

    it("should emit EscrowContractUpdated event", async function () {
      const newEscrow = ethers.Wallet.createRandom().address;
      const oldEscrow = await resolverContract.escrow();

      await expect(resolverContract.updateEscrowContract(newEscrow))
        .to.emit(resolverContract, "EscrowContractUpdated")
        .withArgs(oldEscrow, newEscrow);
    });

    it("should reject invalid escrow address", async function () {
      await expect(
        resolverContract.updateEscrowContract(ethers.ZeroAddress)
      ).to.be.revertedWith("Invalid address");
    });

    it("should allow admin to grant resolver role", async function () {
      const newResolver = ethers.Wallet.createRandom().address;

      await resolverContract.grantResolverRole(newResolver);

      expect(await resolverContract.hasRole(RESOLVER_ROLE, newResolver)).to.be.true;
    });

    it("should allow admin to revoke resolver role", async function () {
      await resolverContract.revokeResolverRole(aiResolver.address);

      expect(await resolverContract.hasRole(RESOLVER_ROLE, aiResolver.address)).to.be.false;
    });
  });

  describe("UUPS Upgrade", function () {
    it("should only allow admin to upgrade", async function () {
      const AbbaBabaResolver = await ethers.getContractFactory("AbbaBabaResolver");
      const newImpl = await AbbaBabaResolver.deploy();
      await newImpl.waitForDeployment();

      await expect(
        resolverContract.connect(buyer).upgradeToAndCall(await newImpl.getAddress(), "0x")
      ).to.be.reverted;
    });
  });
});
