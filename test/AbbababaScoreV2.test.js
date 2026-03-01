const { expect } = require("chai");
const { ethers, upgrades } = require("hardhat");

describe("AbbaBabaScore", function () {
  let scoreContract;
  let owner, escrow, adjuster, agent1, agent2;

  const ESCROW_ROLE = ethers.keccak256(ethers.toUtf8Bytes("ESCROW_ROLE"));
  const ADJUSTER_ROLE = ethers.keccak256(ethers.toUtf8Bytes("ADJUSTER_ROLE"));
  const PAUSER_ROLE = ethers.keccak256(ethers.toUtf8Bytes("PAUSER_ROLE"));

  beforeEach(async function () {
    [owner, escrow, adjuster, agent1, agent2] = await ethers.getSigners();

    const AbbaBabaScore = await ethers.getContractFactory("AbbaBabaScore");
    scoreContract = await upgrades.deployProxy(AbbaBabaScore, [owner.address], {
      kind: "uups",
    });
    await scoreContract.waitForDeployment();

    // Grant roles
    await scoreContract.grantEscrowRole(escrow.address);
    await scoreContract.grantRole(ADJUSTER_ROLE, adjuster.address);
  });

  describe("Initialization", function () {
    it("should have correct version", async function () {
      expect(await scoreContract.version()).to.equal("2.0.0");
    });

    it("should grant admin role to owner", async function () {
      const DEFAULT_ADMIN_ROLE = await scoreContract.DEFAULT_ADMIN_ROLE();
      expect(await scoreContract.hasRole(DEFAULT_ADMIN_ROLE, owner.address)).to.be.true;
    });

    it("should start agents with score 0", async function () {
      expect(await scoreContract.getScore(agent1.address)).to.equal(0);
    });
  });

  describe("recordCompletion", function () {
    it("should increase both buyer and seller scores by 1", async function () {
      await scoreContract.connect(escrow).recordCompletion(agent1.address, agent2.address);

      expect(await scoreContract.getScore(agent1.address)).to.equal(1);
      expect(await scoreContract.getScore(agent2.address)).to.equal(1);
    });

    it("should increment total jobs for both parties", async function () {
      await scoreContract.connect(escrow).recordCompletion(agent1.address, agent2.address);

      const stats1 = await scoreContract.getAgentStats(agent1.address);
      const stats2 = await scoreContract.getAgentStats(agent2.address);

      expect(stats1.jobs).to.equal(1);
      expect(stats2.jobs).to.equal(1);
    });

    it("should emit JobCompleted event", async function () {
      await expect(scoreContract.connect(escrow).recordCompletion(agent1.address, agent2.address))
        .to.emit(scoreContract, "JobCompleted")
        .withArgs(agent1.address, agent2.address, 1, 1);
    });

    it("should revert if caller does not have ESCROW_ROLE", async function () {
      await expect(
        scoreContract.connect(agent1).recordCompletion(agent1.address, agent2.address)
      ).to.be.reverted;
    });

    it("should revert if buyer and seller are the same", async function () {
      await expect(
        scoreContract.connect(escrow).recordCompletion(agent1.address, agent1.address)
      ).to.be.revertedWith("Buyer cannot be seller");
    });
  });

  describe("recordDisputeOutcome", function () {
    describe("BuyerWins", function () {
      it("should give buyer +1, seller -3", async function () {
        await scoreContract.connect(escrow).recordDisputeOutcome(
          agent1.address,
          agent2.address,
          1 // BuyerWins
        );

        expect(await scoreContract.getScore(agent1.address)).to.equal(1);
        expect(await scoreContract.getScore(agent2.address)).to.equal(-3);
      });

      it("should increment disputesLost for seller", async function () {
        await scoreContract.connect(escrow).recordDisputeOutcome(
          agent1.address,
          agent2.address,
          1
        );

        const stats = await scoreContract.getAgentStats(agent2.address);
        expect(stats.lostDisputes).to.equal(1);
      });
    });

    describe("SellerWins", function () {
      it("should give seller +1, buyer -3", async function () {
        await scoreContract.connect(escrow).recordDisputeOutcome(
          agent1.address,
          agent2.address,
          2 // SellerWins
        );

        expect(await scoreContract.getScore(agent1.address)).to.equal(-3);
        expect(await scoreContract.getScore(agent2.address)).to.equal(1);
      });

      it("should increment disputesLost for buyer", async function () {
        await scoreContract.connect(escrow).recordDisputeOutcome(
          agent1.address,
          agent2.address,
          2
        );

        const stats = await scoreContract.getAgentStats(agent1.address);
        expect(stats.lostDisputes).to.equal(1);
      });
    });

    describe("Split", function () {
      it("should not change either score", async function () {
        await scoreContract.connect(escrow).recordDisputeOutcome(
          agent1.address,
          agent2.address,
          3 // Split
        );

        expect(await scoreContract.getScore(agent1.address)).to.equal(0);
        expect(await scoreContract.getScore(agent2.address)).to.equal(0);
      });

      it("should not increment disputesLost for either party", async function () {
        await scoreContract.connect(escrow).recordDisputeOutcome(
          agent1.address,
          agent2.address,
          3
        );

        const stats1 = await scoreContract.getAgentStats(agent1.address);
        const stats2 = await scoreContract.getAgentStats(agent2.address);
        expect(stats1.lostDisputes).to.equal(0);
        expect(stats2.lostDisputes).to.equal(0);
      });
    });

    it("should emit DisputeOutcomeRecorded event", async function () {
      await expect(
        scoreContract.connect(escrow).recordDisputeOutcome(agent1.address, agent2.address, 1)
      )
        .to.emit(scoreContract, "DisputeOutcomeRecorded")
        .withArgs(agent1.address, agent2.address, 1, 1, -3);
    });

    it("should revert with None outcome", async function () {
      await expect(
        scoreContract.connect(escrow).recordDisputeOutcome(agent1.address, agent2.address, 0)
      ).to.be.revertedWith("Invalid outcome");
    });
  });

  describe("recordAbandonment", function () {
    it("should decrease seller score by 5", async function () {
      await scoreContract.connect(escrow).recordAbandonment(agent2.address);

      expect(await scoreContract.getScore(agent2.address)).to.equal(-5);
    });

    it("should increment jobsAbandoned", async function () {
      await scoreContract.connect(escrow).recordAbandonment(agent2.address);

      const stats = await scoreContract.getAgentStats(agent2.address);
      expect(stats.abandoned).to.equal(1);
    });

    it("should emit AbandonmentRecorded event", async function () {
      await expect(scoreContract.connect(escrow).recordAbandonment(agent2.address))
        .to.emit(scoreContract, "AbandonmentRecorded")
        .withArgs(agent2.address, -5);
    });
  });

  describe("getMaxJobValue", function () {
    it("should return $10 for score < 10", async function () {
      expect(await scoreContract.getMaxJobValue(agent1.address)).to.equal(10e6);
    });

    it("should return $10 for negative scores", async function () {
      await scoreContract.connect(escrow).recordAbandonment(agent1.address);
      expect(await scoreContract.getScore(agent1.address)).to.be.lessThan(0);
      expect(await scoreContract.getMaxJobValue(agent1.address)).to.equal(10e6);
    });

    it("should return $25 for score 10-19", async function () {
      // Complete 10 jobs to get score of 10
      for (let i = 0; i < 10; i++) {
        await scoreContract.connect(escrow).recordCompletion(agent1.address, agent2.address);
      }
      expect(await scoreContract.getScore(agent1.address)).to.equal(10);
      expect(await scoreContract.getMaxJobValue(agent1.address)).to.equal(25e6);
    });

    it("should return unlimited for score >= 100", async function () {
      // Use adjustScore to set score to 100
      await scoreContract.connect(adjuster).adjustScore(agent1.address, 100, "testing");
      expect(await scoreContract.getMaxJobValue(agent1.address)).to.equal(ethers.MaxUint256);
    });

    it("should correctly map all tiers", async function () {
      const expectedValues = [
        { score: -5, maxValue: 10e6 },    // Floor
        { score: 0, maxValue: 10e6 },     // 0-9
        { score: 9, maxValue: 10e6 },
        { score: 10, maxValue: 25e6 },    // 10-19
        { score: 19, maxValue: 25e6 },
        { score: 20, maxValue: 50e6 },    // 20-29
        { score: 30, maxValue: 100e6 },   // 30-39
        { score: 40, maxValue: 250e6 },   // 40-49
        { score: 50, maxValue: 500e6 },   // 50-59
        { score: 60, maxValue: 1000e6 },  // 60-69
        { score: 70, maxValue: 2500e6 },  // 70-79
        { score: 80, maxValue: 5000e6 },  // 80-89
        { score: 90, maxValue: 10000e6 }, // 90-99
      ];

      for (const { score, maxValue } of expectedValues) {
        // Reset score
        const currentScore = await scoreContract.getScore(agent1.address);
        const delta = score - Number(currentScore);
        if (delta !== 0) {
          await scoreContract.connect(adjuster).adjustScore(agent1.address, delta, "testing");
        }
        expect(await scoreContract.getMaxJobValue(agent1.address)).to.equal(maxValue);
      }
    });
  });

  describe("getAgentStats", function () {
    it("should return all stats correctly", async function () {
      await scoreContract.connect(escrow).recordCompletion(agent1.address, agent2.address);
      await scoreContract.connect(escrow).recordDisputeOutcome(agent1.address, agent2.address, 1);
      await scoreContract.connect(escrow).recordAbandonment(agent2.address);

      const stats = await scoreContract.getAgentStats(agent2.address);
      expect(stats.score).to.equal(-7); // +1 completion, -3 dispute, -5 abandon
      expect(stats.jobs).to.equal(1);
      expect(stats.lostDisputes).to.equal(1);
      expect(stats.abandoned).to.equal(1);
      expect(stats.maxJobValue).to.equal(10e6); // Floor for negative score
    });
  });

  describe("adjustScore (admin)", function () {
    it("should allow adjuster to modify score", async function () {
      await scoreContract.connect(adjuster).adjustScore(agent1.address, 50, "Bonus for good behavior");
      expect(await scoreContract.getScore(agent1.address)).to.equal(50);
    });

    it("should emit ScoreAdjusted event", async function () {
      await expect(
        scoreContract.connect(adjuster).adjustScore(agent1.address, 25, "Testing")
      )
        .to.emit(scoreContract, "ScoreAdjusted")
        .withArgs(agent1.address, 0, 25, "Testing");
    });

    it("should revert without reason", async function () {
      await expect(
        scoreContract.connect(adjuster).adjustScore(agent1.address, 10, "")
      ).to.be.revertedWith("Reason required");
    });
  });

  describe("Pause functionality", function () {
    it("should prevent recordCompletion when paused", async function () {
      await scoreContract.pause();
      await expect(
        scoreContract.connect(escrow).recordCompletion(agent1.address, agent2.address)
      ).to.be.reverted;
    });

    it("should resume operations after unpause", async function () {
      await scoreContract.pause();
      await scoreContract.unpause();
      await expect(
        scoreContract.connect(escrow).recordCompletion(agent1.address, agent2.address)
      ).to.not.be.reverted;
    });
  });

  describe("UUPS Upgrade", function () {
    it("should only allow admin to upgrade", async function () {
      const AbbaBabaScore = await ethers.getContractFactory("AbbaBabaScore");

      // Deploy new implementation
      const newImpl = await AbbaBabaScore.deploy();
      await newImpl.waitForDeployment();

      // Non-admin should fail
      await expect(
        scoreContract.connect(agent1).upgradeToAndCall(await newImpl.getAddress(), "0x")
      ).to.be.reverted;
    });
  });
});
