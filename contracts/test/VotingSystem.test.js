const { expect } = require("chai");
const { ethers } = require("hardhat");
const { loadFixture, time } = require("@nomicfoundation/hardhat-network-helpers");

const HOUR = 3600;

describe("VotingSystem", function () {
  async function deployFixture() {
    const [owner, admin, alice, bob, carol, outsider] = await ethers.getSigners();
    const voting = await ethers.deployContract("VotingSystem");
    return { voting, owner, admin, alice, bob, carol, outsider };
  }

  // One election that opens in an hour and runs for a day; alice and bob are registered.
  async function electionFixture() {
    const ctx = await deployFixture();
    const { voting, alice, bob } = ctx;
    const now = await time.latest();
    const start = now + HOUR;
    const end = start + 24 * HOUR;
    await voting.createElection("President", "Pick one", start, end, ["Ann", "Ben", "Cy"]);
    await voting.registerVoters([alice.address, bob.address]);
    return { ...ctx, start, end };
  }

  describe("roles", function () {
    it("makes the deployer owner and admin", async function () {
      const { voting, owner } = await loadFixture(deployFixture);
      expect(await voting.owner()).to.equal(owner.address);
      expect(await voting.admins(owner.address)).to.equal(true);
    });

    it("lets only the owner grant and revoke admins", async function () {
      const { voting, admin, outsider } = await loadFixture(deployFixture);
      await expect(voting.connect(outsider).setAdmin(admin.address, true))
        .to.be.revertedWithCustomError(voting, "NotOwner");

      await expect(voting.setAdmin(admin.address, true))
        .to.emit(voting, "AdminUpdated").withArgs(admin.address, true);
      expect(await voting.admins(admin.address)).to.equal(true);

      await voting.setAdmin(admin.address, false);
      expect(await voting.admins(admin.address)).to.equal(false);
    });

    it("transfers ownership", async function () {
      const { voting, owner, alice } = await loadFixture(deployFixture);
      await expect(voting.transferOwnership(ethers.ZeroAddress))
        .to.be.revertedWithCustomError(voting, "ZeroAddress");
      await voting.transferOwnership(alice.address);
      expect(await voting.owner()).to.equal(alice.address);
      await expect(voting.connect(owner).setAdmin(owner.address, false))
        .to.be.revertedWithCustomError(voting, "NotOwner");
    });
  });

  describe("voter registry", function () {
    it("registers voters and counts each once", async function () {
      const { voting, alice, bob } = await loadFixture(deployFixture);
      await expect(voting.registerVoter(alice.address))
        .to.emit(voting, "VoterRegistered").withArgs(alice.address);
      await voting.registerVoters([alice.address, bob.address]); // alice is a duplicate
      expect(await voting.voterCount()).to.equal(2n);
      expect(await voting.isRegisteredVoter(bob.address)).to.equal(true);
    });

    it("revokes voters", async function () {
      const { voting, alice } = await loadFixture(deployFixture);
      await voting.registerVoter(alice.address);
      await expect(voting.revokeVoter(alice.address))
        .to.emit(voting, "VoterRevoked").withArgs(alice.address);
      expect(await voting.isRegisteredVoter(alice.address)).to.equal(false);
      expect(await voting.voterCount()).to.equal(0n);
      await voting.revokeVoter(alice.address); // no-op, must not underflow
      expect(await voting.voterCount()).to.equal(0n);
    });

    it("rejects non-admins and the zero address", async function () {
      const { voting, alice, outsider } = await loadFixture(deployFixture);
      await expect(voting.connect(outsider).registerVoter(alice.address))
        .to.be.revertedWithCustomError(voting, "NotAdmin");
      await expect(voting.registerVoter(ethers.ZeroAddress))
        .to.be.revertedWithCustomError(voting, "ZeroAddress");
    });

    it("lets a delegated admin register voters", async function () {
      const { voting, admin, alice } = await loadFixture(deployFixture);
      await voting.setAdmin(admin.address, true);
      await voting.connect(admin).registerVoter(alice.address);
      expect(await voting.isRegisteredVoter(alice.address)).to.equal(true);
    });
  });

  describe("createElection", function () {
    it("stores the election and its candidates", async function () {
      const { voting, start, end } = await loadFixture(electionFixture);
      expect(await voting.electionCount()).to.equal(1n);

      const e = await voting.getElection(0);
      expect(e.title).to.equal("President");
      expect(e.description).to.equal("Pick one");
      expect(e.startTime).to.equal(BigInt(start));
      expect(e.endTime).to.equal(BigInt(end));
      expect(e.totalVotes).to.equal(0n);
      expect(e.candidateCount).to.equal(3n);

      const candidates = await voting.getCandidates(0);
      expect(candidates.map((c) => c.name)).to.deep.equal(["Ann", "Ben", "Cy"]);
    });

    it("emits ElectionCreated with incrementing ids", async function () {
      const { voting, start, end } = await loadFixture(electionFixture);
      await expect(voting.createElection("Second", "", start, end, ["A", "B"]))
        .to.emit(voting, "ElectionCreated").withArgs(1n, "Second", start, end);
    });

    it("rejects bad input", async function () {
      const { voting, outsider } = await loadFixture(deployFixture);
      const now = await time.latest();
      const start = now + HOUR;
      const end = start + HOUR;

      await expect(voting.connect(outsider).createElection("T", "", start, end, ["A", "B"]))
        .to.be.revertedWithCustomError(voting, "NotAdmin");
      await expect(voting.createElection("", "", start, end, ["A", "B"]))
        .to.be.revertedWithCustomError(voting, "EmptyName");
      await expect(voting.createElection("T", "", end, start, ["A", "B"]))
        .to.be.revertedWithCustomError(voting, "InvalidTimeRange");
      await expect(voting.createElection("T", "", now - 2 * HOUR, now - HOUR, ["A", "B"]))
        .to.be.revertedWithCustomError(voting, "InvalidTimeRange");
      await expect(voting.createElection("T", "", start, end, ["A"]))
        .to.be.revertedWithCustomError(voting, "InvalidCandidateCount");
      await expect(voting.createElection("T", "", start, end, Array(51).fill("X")))
        .to.be.revertedWithCustomError(voting, "InvalidCandidateCount");
      await expect(voting.createElection("T", "", start, end, ["A", ""]))
        .to.be.revertedWithCustomError(voting, "EmptyName");
    });
  });

  describe("vote", function () {
    it("records a vote and emits VoteCast", async function () {
      const { voting, alice, start } = await loadFixture(electionFixture);
      await time.increaseTo(start);

      await expect(voting.connect(alice).vote(0, 1))
        .to.emit(voting, "VoteCast").withArgs(0n, alice.address, 1n);

      const candidates = await voting.getCandidates(0);
      expect(candidates[1].voteCount).to.equal(1n);
      expect((await voting.getElection(0)).totalVotes).to.equal(1n);
      expect(await voting.hasVoted(0, alice.address)).to.equal(true);
    });

    it("rejects a second vote from the same wallet", async function () {
      const { voting, alice, start } = await loadFixture(electionFixture);
      await time.increaseTo(start);
      await voting.connect(alice).vote(0, 0);
      await expect(voting.connect(alice).vote(0, 1))
        .to.be.revertedWithCustomError(voting, "AlreadyVoted");
    });

    it("rejects unregistered and revoked wallets", async function () {
      const { voting, alice, outsider, start } = await loadFixture(electionFixture);
      await time.increaseTo(start);
      await expect(voting.connect(outsider).vote(0, 0))
        .to.be.revertedWithCustomError(voting, "NotRegisteredVoter");
      await voting.revokeVoter(alice.address);
      await expect(voting.connect(alice).vote(0, 0))
        .to.be.revertedWithCustomError(voting, "NotRegisteredVoter");
    });

    it("enforces the voting window", async function () {
      const { voting, alice, bob, start, end } = await loadFixture(electionFixture);
      await expect(voting.connect(alice).vote(0, 0))
        .to.be.revertedWithCustomError(voting, "ElectionNotStarted");

      await time.increaseTo(end - 2);
      await voting.connect(alice).vote(0, 0); // last second inside the window

      await time.increaseTo(end);
      await expect(voting.connect(bob).vote(0, 0))
        .to.be.revertedWithCustomError(voting, "ElectionEnded");
    });

    it("rejects unknown elections and candidates", async function () {
      const { voting, alice, start } = await loadFixture(electionFixture);
      await time.increaseTo(start);
      await expect(voting.connect(alice).vote(7, 0))
        .to.be.revertedWithCustomError(voting, "ElectionNotFound");
      await expect(voting.connect(alice).vote(0, 3))
        .to.be.revertedWithCustomError(voting, "InvalidCandidate");
    });

    it("keeps separate ballots per election", async function () {
      const { voting, alice, start, end } = await loadFixture(electionFixture);
      await voting.createElection("Second", "", start, end, ["A", "B"]);
      await time.increaseTo(start);
      await voting.connect(alice).vote(0, 0);
      await voting.connect(alice).vote(1, 1);
      expect(await voting.hasVoted(1, alice.address)).to.equal(true);
      expect((await voting.getCandidates(1))[1].voteCount).to.equal(1n);
    });
  });

  describe("getLeaders", function () {
    it("is empty before any vote", async function () {
      const { voting } = await loadFixture(electionFixture);
      expect(await voting.getLeaders(0)).to.deep.equal([]);
    });

    it("returns the single leader", async function () {
      const { voting, alice, bob, carol, start } = await loadFixture(electionFixture);
      await voting.registerVoter(carol.address);
      await time.increaseTo(start);
      await voting.connect(alice).vote(0, 2);
      await voting.connect(bob).vote(0, 2);
      await voting.connect(carol).vote(0, 0);
      expect(await voting.getLeaders(0)).to.deep.equal([2n]);
    });

    it("returns every tied candidate", async function () {
      const { voting, alice, bob, start } = await loadFixture(electionFixture);
      await time.increaseTo(start);
      await voting.connect(alice).vote(0, 0);
      await voting.connect(bob).vote(0, 2);
      expect(await voting.getLeaders(0)).to.deep.equal([0n, 2n]);
    });

    it("reverts for an unknown election", async function () {
      const { voting } = await loadFixture(electionFixture);
      await expect(voting.getLeaders(9)).to.be.revertedWithCustomError(voting, "ElectionNotFound");
    });
  });
});
