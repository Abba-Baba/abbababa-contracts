const { expect } = require("chai");
const { ethers, upgrades } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-network-helpers");

describe("AbbaBabaEscrow", function () {
  let escrowContract, scoreContract, mockUSDC;
  let owner, treasury, resolver, buyer, seller, other;

  const RESOLVER_ROLE = ethers.keccak256(ethers.toUtf8Bytes("RESOLVER_ROLE"));
  const ESCROW_ROLE = ethers.keccak256(ethers.toUtf8Bytes("ESCROW_ROLE"));

  const ONE_HOUR = 3600;
  const ONE_DAY = 86400;
  const TWO_DAYS = 2 * ONE_DAY;

  // Escrow status enum
  const EscrowStatus = {
    None: 0,
    Funded: 1,
    Delivered: 2,
    Released: 3,
    Refunded: 4,
    Disputed: 5,
    Resolved: 6,
    Abandoned: 7,
  };

  // Dispute outcome enum
  const DisputeOutcome = {
    None: 0,
    BuyerRefund: 1,
    SellerPaid: 2,
    Split: 3,
  };

  beforeEach(async function () {
    [owner, treasury, resolver, buyer, seller, other] = await ethers.getSigners();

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

    // Grant ESCROW_ROLE to escrow contract in score contract
    await scoreContract.grantEscrowRole(await escrowContract.getAddress());

    // Grant RESOLVER_ROLE to resolver
    await escrowContract.grantRole(RESOLVER_ROLE, resolver.address);

    // Mint USDC to buyer
    await mockUSDC.mint(buyer.address, ethers.parseUnits("10000", 6));
    await mockUSDC.connect(buyer).approve(await escrowContract.getAddress(), ethers.MaxUint256);
  });

  describe("Initialization", function () {
    it("should have correct version", async function () {
      expect(await escrowContract.version()).to.equal("2.2.0");
    });

    it("should set treasury correctly", async function () {
      expect(await escrowContract.treasury()).to.equal(treasury.address);
    });

    it("should support the initial token", async function () {
      expect(await escrowContract.isTokenSupported(await mockUSDC.getAddress())).to.be.true;
    });
  });

  describe("createEscrow", function () {
    it("should create escrow with 2% fee deducted", async function () {
      const amount = ethers.parseUnits("10", 6); // $10 (max for score 0)
      const escrowId = ethers.keccak256(ethers.toUtf8Bytes("escrow-1"));
      const deadline = (await time.latest()) + ONE_DAY;

      const treasuryBefore = await mockUSDC.balanceOf(treasury.address);

      await escrowContract.connect(buyer).createEscrow(
        escrowId,
        seller.address,
        amount,
        await mockUSDC.getAddress(),
        deadline,
        0, // default dispute window
        0, // default abandonment grace
        ethers.ZeroHash
      );

      const treasuryAfter = await mockUSDC.balanceOf(treasury.address);
      const expectedFee = amount * 200n / 10000n; // 2%
      expect(treasuryAfter - treasuryBefore).to.equal(expectedFee);

      const escrow = await escrowContract.getEscrow(escrowId);
      expect(escrow.lockedAmount).to.equal(amount - expectedFee);
      expect(escrow.platformFee).to.equal(expectedFee);
    });

    it("should emit EscrowCreated event", async function () {
      const amount = ethers.parseUnits("10", 6); // $10 (max for score 0)
      const escrowId = ethers.keccak256(ethers.toUtf8Bytes("escrow-2"));
      const deadline = (await time.latest()) + ONE_DAY;
      const fee = amount * 200n / 10000n;

      await expect(
        escrowContract.connect(buyer).createEscrow(
          escrowId,
          seller.address,
          amount,
          await mockUSDC.getAddress(),
          deadline,
          0,
          0,
          ethers.ZeroHash
        )
      )
        .to.emit(escrowContract, "EscrowCreated")
        .withArgs(
          escrowId,
          buyer.address,
          seller.address,
          await mockUSDC.getAddress(),
          amount - fee,
          fee,
          deadline,
          ONE_HOUR, // default dispute window
          TWO_DAYS, // default abandonment grace
          ethers.ZeroHash
        );
    });

    it("should enforce seller max job value", async function () {
      // Seller starts with score 0, max job value is $10
      const amount = ethers.parseUnits("15", 6); // $15 > $10 limit
      const escrowId = ethers.keccak256(ethers.toUtf8Bytes("escrow-3"));
      const deadline = (await time.latest()) + ONE_DAY;

      await expect(
        escrowContract.connect(buyer).createEscrow(
          escrowId,
          seller.address,
          amount,
          await mockUSDC.getAddress(),
          deadline,
          0,
          0,
          ethers.ZeroHash
        )
      ).to.be.revertedWith("Exceeds seller max job value");
    });

    it("should allow job within seller max value", async function () {
      const amount = ethers.parseUnits("10", 6); // $10 == limit
      const escrowId = ethers.keccak256(ethers.toUtf8Bytes("escrow-4"));
      const deadline = (await time.latest()) + ONE_DAY;

      await expect(
        escrowContract.connect(buyer).createEscrow(
          escrowId,
          seller.address,
          amount,
          await mockUSDC.getAddress(),
          deadline,
          0,
          0,
          ethers.ZeroHash
        )
      ).to.not.be.reverted;
    });

    it("should reject unsupported tokens", async function () {
      const escrowId = ethers.keccak256(ethers.toUtf8Bytes("escrow-5"));
      const deadline = (await time.latest()) + ONE_DAY;

      await expect(
        escrowContract.connect(buyer).createEscrow(
          escrowId,
          seller.address,
          ethers.parseUnits("100", 6),
          ethers.ZeroAddress,
          deadline,
          0,
          0,
          ethers.ZeroHash
        )
      ).to.be.revertedWith("Token not supported");
    });

    it("should reject self-escrow", async function () {
      const escrowId = ethers.keccak256(ethers.toUtf8Bytes("escrow-6"));
      const deadline = (await time.latest()) + ONE_DAY;

      await expect(
        escrowContract.connect(buyer).createEscrow(
          escrowId,
          buyer.address,
          ethers.parseUnits("10", 6),
          await mockUSDC.getAddress(),
          deadline,
          0,
          0,
          ethers.ZeroHash
        )
      ).to.be.revertedWith("Cannot escrow to self");
    });
  });

  describe("submitDelivery", function () {
    let escrowId, deadline;

    beforeEach(async function () {
      escrowId = ethers.keccak256(ethers.toUtf8Bytes("delivery-test"));
      deadline = (await time.latest()) + ONE_DAY;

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
    });

    it("should allow seller to submit delivery", async function () {
      const proofHash = ethers.keccak256(ethers.toUtf8Bytes("proof-1"));

      await escrowContract.connect(seller).submitDelivery(escrowId, proofHash);

      const escrow = await escrowContract.getEscrow(escrowId);
      expect(escrow.status).to.equal(EscrowStatus.Delivered);
      expect(escrow.proofHash).to.equal(proofHash);
    });

    it("should emit DeliverySubmitted event", async function () {
      const proofHash = ethers.keccak256(ethers.toUtf8Bytes("proof-2"));

      await expect(escrowContract.connect(seller).submitDelivery(escrowId, proofHash))
        .to.emit(escrowContract, "DeliverySubmitted");
    });

    it("should reject delivery from non-seller", async function () {
      const proofHash = ethers.keccak256(ethers.toUtf8Bytes("proof-3"));

      await expect(
        escrowContract.connect(buyer).submitDelivery(escrowId, proofHash)
      ).to.be.revertedWith("Only seller");
    });

    it("should reject empty proof hash", async function () {
      await expect(
        escrowContract.connect(seller).submitDelivery(escrowId, ethers.ZeroHash)
      ).to.be.revertedWith("Invalid proof");
    });
  });

  describe("accept", function () {
    let escrowId;

    beforeEach(async function () {
      escrowId = ethers.keccak256(ethers.toUtf8Bytes("accept-test"));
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
    });

    it("should release funds to seller", async function () {
      const escrow = await escrowContract.getEscrow(escrowId);
      const sellerBefore = await mockUSDC.balanceOf(seller.address);

      await escrowContract.connect(buyer).accept(escrowId);

      const sellerAfter = await mockUSDC.balanceOf(seller.address);
      expect(sellerAfter - sellerBefore).to.equal(escrow.lockedAmount);
    });

    it("should update scores for both parties", async function () {
      await escrowContract.connect(buyer).accept(escrowId);

      expect(await scoreContract.getScore(buyer.address)).to.equal(1);
      expect(await scoreContract.getScore(seller.address)).to.equal(1);
    });

    it("should emit EscrowAccepted event", async function () {
      const escrow = await escrowContract.getEscrow(escrowId);

      await expect(escrowContract.connect(buyer).accept(escrowId))
        .to.emit(escrowContract, "EscrowAccepted")
        .withArgs(escrowId, buyer.address, escrow.lockedAmount);
    });

    it("should reject acceptance from non-buyer", async function () {
      await expect(
        escrowContract.connect(other).accept(escrowId)
      ).to.be.revertedWith("Only buyer");
    });
  });

  describe("finalizeRelease", function () {
    let escrowId;

    beforeEach(async function () {
      escrowId = ethers.keccak256(ethers.toUtf8Bytes("finalize-test"));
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
    });

    it("should reject finalization during dispute window", async function () {
      await expect(
        escrowContract.connect(other).finalizeRelease(escrowId)
      ).to.be.revertedWith("Dispute window active");
    });

    it("should allow finalization after dispute window", async function () {
      await time.increase(ONE_HOUR + 1);

      const escrow = await escrowContract.getEscrow(escrowId);
      const sellerBefore = await mockUSDC.balanceOf(seller.address);

      await escrowContract.connect(other).finalizeRelease(escrowId);

      const sellerAfter = await mockUSDC.balanceOf(seller.address);
      expect(sellerAfter - sellerBefore).to.equal(escrow.lockedAmount);
    });

    it("should emit EscrowFinalized event", async function () {
      await time.increase(ONE_HOUR + 1);

      await expect(escrowContract.connect(other).finalizeRelease(escrowId))
        .to.emit(escrowContract, "EscrowFinalized");
    });
  });

  describe("dispute", function () {
    let escrowId;

    beforeEach(async function () {
      escrowId = ethers.keccak256(ethers.toUtf8Bytes("dispute-test"));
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
    });

    it("should allow buyer to open dispute", async function () {
      await escrowContract.connect(buyer).dispute(escrowId);

      const escrow = await escrowContract.getEscrow(escrowId);
      expect(escrow.status).to.equal(EscrowStatus.Disputed);
    });

    it("should emit DisputeOpened event", async function () {
      await expect(escrowContract.connect(buyer).dispute(escrowId))
        .to.emit(escrowContract, "DisputeOpened")
        .withArgs(escrowId, buyer.address);
    });

    it("should reject dispute from non-buyer", async function () {
      await expect(
        escrowContract.connect(seller).dispute(escrowId)
      ).to.be.revertedWith("Only buyer");
    });

    it("should reject dispute after window expires", async function () {
      await time.increase(ONE_HOUR + 1);

      await expect(
        escrowContract.connect(buyer).dispute(escrowId)
      ).to.be.revertedWith("Dispute window expired");
    });
  });

  describe("resolveDispute", function () {
    let escrowId, lockedAmount;

    beforeEach(async function () {
      escrowId = ethers.keccak256(ethers.toUtf8Bytes("resolve-test"));
      const deadline = (await time.latest()) + ONE_DAY;
      const amount = ethers.parseUnits("10", 6);

      await escrowContract.connect(buyer).createEscrow(
        escrowId,
        seller.address,
        amount,
        await mockUSDC.getAddress(),
        deadline,
        0,
        0,
        ethers.ZeroHash
      );

      const proofHash = ethers.keccak256(ethers.toUtf8Bytes("proof"));
      await escrowContract.connect(seller).submitDelivery(escrowId, proofHash);
      await escrowContract.connect(buyer).dispute(escrowId);

      const escrow = await escrowContract.getEscrow(escrowId);
      lockedAmount = escrow.lockedAmount;
    });

    describe("BuyerRefund", function () {
      it("should refund buyer fully", async function () {
        const buyerBefore = await mockUSDC.balanceOf(buyer.address);

        await escrowContract.connect(resolver).resolveDispute(
          escrowId,
          DisputeOutcome.BuyerRefund,
          0,
          0
        );

        const buyerAfter = await mockUSDC.balanceOf(buyer.address);
        expect(buyerAfter - buyerBefore).to.equal(lockedAmount);
      });

      it("should update scores: buyer +1, seller -3", async function () {
        await escrowContract.connect(resolver).resolveDispute(
          escrowId,
          DisputeOutcome.BuyerRefund,
          0,
          0
        );

        expect(await scoreContract.getScore(buyer.address)).to.equal(1);
        expect(await scoreContract.getScore(seller.address)).to.equal(-3);
      });
    });

    describe("SellerPaid", function () {
      it("should pay seller fully", async function () {
        const sellerBefore = await mockUSDC.balanceOf(seller.address);

        await escrowContract.connect(resolver).resolveDispute(
          escrowId,
          DisputeOutcome.SellerPaid,
          0,
          0
        );

        const sellerAfter = await mockUSDC.balanceOf(seller.address);
        expect(sellerAfter - sellerBefore).to.equal(lockedAmount);
      });

      it("should update scores: seller +1, buyer -3", async function () {
        await escrowContract.connect(resolver).resolveDispute(
          escrowId,
          DisputeOutcome.SellerPaid,
          0,
          0
        );

        expect(await scoreContract.getScore(buyer.address)).to.equal(-3);
        expect(await scoreContract.getScore(seller.address)).to.equal(1);
      });
    });

    describe("Split", function () {
      it("should split funds according to percentages", async function () {
        const buyerBefore = await mockUSDC.balanceOf(buyer.address);
        const sellerBefore = await mockUSDC.balanceOf(seller.address);

        await escrowContract.connect(resolver).resolveDispute(
          escrowId,
          DisputeOutcome.Split,
          70, // 70% to buyer
          30  // 30% to seller
        );

        const buyerAfter = await mockUSDC.balanceOf(buyer.address);
        const sellerAfter = await mockUSDC.balanceOf(seller.address);

        const expectedBuyer = lockedAmount * 70n / 100n;
        const expectedSeller = lockedAmount - expectedBuyer;

        expect(buyerAfter - buyerBefore).to.equal(expectedBuyer);
        expect(sellerAfter - sellerBefore).to.equal(expectedSeller);
      });

      it("should not change scores", async function () {
        await escrowContract.connect(resolver).resolveDispute(
          escrowId,
          DisputeOutcome.Split,
          50,
          50
        );

        expect(await scoreContract.getScore(buyer.address)).to.equal(0);
        expect(await scoreContract.getScore(seller.address)).to.equal(0);
      });

      it("should require percentages sum to 100", async function () {
        await expect(
          escrowContract.connect(resolver).resolveDispute(
            escrowId,
            DisputeOutcome.Split,
            60,
            30
          )
        ).to.be.revertedWith("Must sum to 100");
      });
    });

    it("should emit DisputeResolved event", async function () {
      await expect(
        escrowContract.connect(resolver).resolveDispute(
          escrowId,
          DisputeOutcome.BuyerRefund,
          0,
          0
        )
      )
        .to.emit(escrowContract, "DisputeResolved")
        .withArgs(escrowId, DisputeOutcome.BuyerRefund, lockedAmount, 0);
    });

    it("should reject resolution from non-resolver", async function () {
      await expect(
        escrowContract.connect(other).resolveDispute(
          escrowId,
          DisputeOutcome.BuyerRefund,
          0,
          0
        )
      ).to.be.reverted;
    });
  });

  describe("claimAbandoned", function () {
    let escrowId;

    beforeEach(async function () {
      escrowId = ethers.keccak256(ethers.toUtf8Bytes("abandon-test"));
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
    });

    it("should reject claim before grace period", async function () {
      await time.increase(ONE_DAY); // Past deadline but within grace

      await expect(
        escrowContract.connect(other).claimAbandoned(escrowId)
      ).to.be.revertedWith("Grace period not over");
    });

    it("should allow claim after deadline + grace", async function () {
      await time.increase(ONE_DAY + TWO_DAYS + 1);

      const escrow = await escrowContract.getEscrow(escrowId);
      const buyerBefore = await mockUSDC.balanceOf(buyer.address);

      await escrowContract.connect(other).claimAbandoned(escrowId);

      const buyerAfter = await mockUSDC.balanceOf(buyer.address);
      expect(buyerAfter - buyerBefore).to.equal(escrow.lockedAmount);
    });

    it("should penalize seller score by 5", async function () {
      await time.increase(ONE_DAY + TWO_DAYS + 1);

      await escrowContract.connect(other).claimAbandoned(escrowId);

      expect(await scoreContract.getScore(seller.address)).to.equal(-5);
    });

    it("should emit AbandonedClaimed event", async function () {
      await time.increase(ONE_DAY + TWO_DAYS + 1);

      const escrow = await escrowContract.getEscrow(escrowId);

      await expect(escrowContract.connect(other).claimAbandoned(escrowId))
        .to.emit(escrowContract, "AbandonedClaimed")
        .withArgs(escrowId, buyer.address, escrow.lockedAmount);
    });
  });

  describe("calculatePlatformFee", function () {
    it("should calculate 2% fee correctly", async function () {
      const amount = ethers.parseUnits("100", 6);
      const fee = await escrowContract.calculatePlatformFee(amount);
      expect(fee).to.equal(ethers.parseUnits("2", 6));
    });

    it("should handle small amounts", async function () {
      const amount = ethers.parseUnits("1", 6); // $1
      const fee = await escrowContract.calculatePlatformFee(amount);
      expect(fee).to.equal(ethers.parseUnits("0.02", 6)); // $0.02
    });
  });

  describe("View functions", function () {
    let escrowId;

    beforeEach(async function () {
      escrowId = ethers.keccak256(ethers.toUtf8Bytes("view-test"));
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
    });

    it("isDisputeWindowActive should return false before delivery", async function () {
      expect(await escrowContract.isDisputeWindowActive(escrowId)).to.be.false;
    });

    it("isDisputeWindowActive should return true after delivery", async function () {
      const proofHash = ethers.keccak256(ethers.toUtf8Bytes("proof"));
      await escrowContract.connect(seller).submitDelivery(escrowId, proofHash);

      expect(await escrowContract.isDisputeWindowActive(escrowId)).to.be.true;
    });

    it("canFinalize should return false during dispute window", async function () {
      const proofHash = ethers.keccak256(ethers.toUtf8Bytes("proof"));
      await escrowContract.connect(seller).submitDelivery(escrowId, proofHash);

      expect(await escrowContract.canFinalize(escrowId)).to.be.false;
    });

    it("canClaimAbandoned should return true after grace period", async function () {
      await time.increase(ONE_DAY + TWO_DAYS + 1);

      expect(await escrowContract.canClaimAbandoned(escrowId)).to.be.true;
    });
  });

  describe("Pause functionality", function () {
    it("should prevent createEscrow when paused", async function () {
      await escrowContract.pause();

      const escrowId = ethers.keccak256(ethers.toUtf8Bytes("paused-test"));
      const deadline = (await time.latest()) + ONE_DAY;

      await expect(
        escrowContract.connect(buyer).createEscrow(
          escrowId,
          seller.address,
          ethers.parseUnits("10", 6),
          await mockUSDC.getAddress(),
          deadline,
          0,
          0,
          ethers.ZeroHash
        )
      ).to.be.reverted;
    });
  });
});
