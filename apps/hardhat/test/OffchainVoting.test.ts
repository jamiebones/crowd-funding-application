import { expect } from "chai";
import { ethers } from "hardhat";
import { CrowdFundingFactory, CrowdFundingToken, CrowdFunding } from "../typechain-types";
import { loadFixture, time } from "@nomicfoundation/hardhat-network-helpers";

describe("Offchain Voting — EIP-712 submitVoteBatch", () => {
    enum Category {
        TECHNOLOGY = 0,
    }

    // ─── fixture ─────────────────────────────────────────────────────────────

    async function deployCampaignFixture() {
        const [owner, campaignOwner, donor1, donor2, donor3, stranger] =
            await ethers.getSigners();

        const TokenFactory = await ethers.getContractFactory("CrowdFundingToken");
        const token = (await TokenFactory.deploy()) as CrowdFundingToken;
        await token.waitForDeployment();

        const CrowdFundingImpl = await ethers.getContractFactory("CrowdFunding");
        const implementation = await CrowdFundingImpl.deploy();
        await implementation.waitForDeployment();

        const FactoryContract = await ethers.getContractFactory("CrowdFundingFactory");
        const factory = (await FactoryContract.deploy(
            await implementation.getAddress(),
            await token.getAddress()
        )) as CrowdFundingFactory;
        await factory.waitForDeployment();

        await token.setFactoryAndTransferOwnership(await factory.getAddress());

        const targetAmount = ethers.parseEther("10");
        const duration = 30 * 24 * 60 * 60; // 30 days
        const fundingFee = await factory.getFundingFee();

        const tx = await factory
            .connect(campaignOwner)
            .createNewCrowdFundingContract(
                "QmOffchainCID",
                Category.TECHNOLOGY,
                "Offchain Voting Test Campaign",
                targetAmount,
                duration,
                { value: fundingFee }
            );
        const receipt = await tx.wait();

        const event = receipt?.logs.find((log: any) => {
            try {
                return (
                    factory.interface.parseLog(log as any)?.name ===
                    "NewCrowdFundingContractCreated"
                );
            } catch {
                return false;
            }
        });
        const campaignAddress =
            factory.interface.parseLog(event as any)?.args[1];

        const campaign = CrowdFundingImpl.attach(campaignAddress) as CrowdFunding;

        return {
            campaign,
            factory,
            token,
            owner,
            campaignOwner,
            donor1,
            donor2,
            donor3,
            stranger,
            targetAmount,
            duration,
        };
    }

    // ─── EIP-712 helpers ──────────────────────────────────────────────────────

    async function buildDomain(campaign: CrowdFunding) {
        return {
            name: "CrowdFunding",
            version: "1",
            chainId: (await ethers.provider.getNetwork()).chainId,
            verifyingContract: await campaign.getAddress(),
        };
    }

    const voteTypes = {
        Vote: [
            { name: "milestoneId", type: "uint256" },
            { name: "support", type: "bool" },
        ],
    };

    async function signVote(
        signer: any,
        campaign: CrowdFunding,
        milestoneId: bigint,
        support: boolean
    ) {
        const domain = await buildDomain(campaign);
        const raw = await signer.signTypedData(domain, voteTypes, {
            milestoneId,
            support,
        });
        return ethers.Signature.from(raw);
    }

    // Helper: donate, end campaign, get to milestone under test
    // Returns milestoneId=1 in Pending state (with 14-day voting window open).
    async function setupActiveMilestone() {
        const fixture = await loadFixture(deployCampaignFixture);
        const { campaign, campaignOwner, donor1, donor2, donor3, duration } = fixture;

        // Three donors each contribute
        await campaign
            .connect(donor1)
            .giveDonationToCause({ value: ethers.parseEther("4") });
        await campaign
            .connect(donor2)
            .giveDonationToCause({ value: ethers.parseEther("4") });
        await campaign
            .connect(donor3)
            .giveDonationToCause({ value: ethers.parseEther("2") });

        // Advance past campaign duration and end it
        await time.increase(duration + 1);
        await campaign.connect(campaignOwner).endCampaign();

        // Create milestone 1 — voting period opens (14 days)
        await campaign.connect(campaignOwner).createNewMilestone("QmMS1");

        return { ...fixture, milestoneId: 1n };
    }

    // Helper: advance past milestone 1 (auto-approve), create milestone 2,
    // and return milestoneId=2 in Pending state.
    async function setupSecondMilestone() {
        const fixture = await setupActiveMilestone();
        const { campaign, campaignOwner } = fixture;

        // Advance past voting period so withdrawMilestone auto-approves #1
        await time.increase(14 * 24 * 60 * 60 + 1);
        await campaign.connect(campaignOwner).withdrawMilestone();

        // Create milestone 2 — fresh 14-day voting window
        await campaign.connect(campaignOwner).createNewMilestone("QmMS2");
        return { ...fixture, milestoneId: 2n };
    }

    // ─── Tests ────────────────────────────────────────────────────────────────

    describe("getDomainSeparator", () => {
        it("returns a non-zero value bound to the clone address and chainId", async () => {
            const { campaign } = await loadFixture(deployCampaignFixture);
            const sep = await campaign.getDomainSeparator();
            expect(sep).to.not.equal(ethers.ZeroHash);
        });

        it("matches a locally-computed EIP-712 domain separator", async () => {
            const { campaign } = await loadFixture(deployCampaignFixture);
            const domain = await buildDomain(campaign);

            const DOMAIN_TYPEHASH = ethers.keccak256(
                ethers.toUtf8Bytes(
                    "EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"
                )
            );
            const expected = ethers.keccak256(
                ethers.AbiCoder.defaultAbiCoder().encode(
                    ["bytes32", "bytes32", "bytes32", "uint256", "address"],
                    [
                        DOMAIN_TYPEHASH,
                        ethers.keccak256(ethers.toUtf8Bytes("CrowdFunding")),
                        ethers.keccak256(ethers.toUtf8Bytes("1")),
                        domain.chainId,
                        domain.verifyingContract,
                    ]
                )
            );

            expect(await campaign.getDomainSeparator()).to.equal(expected);
        });
    });

    describe("submitVoteBatch — input validation", () => {
        it("reverts with ArrayLengthMismatch when array lengths differ", async () => {
            const fixture = await setupActiveMilestone();
            const { campaign, donor1 } = fixture;
            const sig = await signVote(donor1, campaign, 1n, true);

            await expect(
                campaign.submitVoteBatch(
                    1n,
                    [donor1.address, donor1.address], // 2 voters
                    [true],                            // 1 support — mismatch
                    [sig.v],
                    [sig.r],
                    [sig.s]
                )
            ).to.be.revertedWithCustomError(campaign, "ArrayLengthMismatch");
        });

        it("reverts with BatchTooLarge when > 200 entries", async () => {
            const fixture = await setupActiveMilestone();
            const { campaign, donor1 } = fixture;

            const n = 201;
            await expect(
                campaign.submitVoteBatch(
                    1n,
                    Array(n).fill(donor1.address),
                    Array(n).fill(true),
                    Array(n).fill(28),
                    Array(n).fill(ethers.ZeroHash),
                    Array(n).fill(ethers.ZeroHash)
                )
            ).to.be.revertedWithCustomError(campaign, "BatchTooLarge");
        });

        it("reverts with NoMilestoneExists for milestoneId = 0", async () => {
            const { campaign, donor1 } = await setupActiveMilestone();
            const sig = await signVote(donor1, campaign, 0n, true);
            await expect(
                campaign.submitVoteBatch(0n, [donor1.address], [true], [sig.v], [sig.r], [sig.s])
            ).to.be.revertedWithCustomError(campaign, "NoMilestoneExists");
        });

        it("reverts with NoMilestoneExists for milestoneId beyond counter", async () => {
            const { campaign, donor1 } = await setupActiveMilestone();
            const sig = await signVote(donor1, campaign, 99n, true);
            await expect(
                campaign.submitVoteBatch(99n, [donor1.address], [true], [sig.v], [sig.r], [sig.s])
            ).to.be.revertedWithCustomError(campaign, "NoMilestoneExists");
        });

        it("reverts with MileStoneVotingHasElapsed after voting period", async () => {
            const { campaign, donor1 } = await setupActiveMilestone();
            const sig = await signVote(donor1, campaign, 1n, true);

            await time.increase(14 * 24 * 60 * 60 + 1);

            await expect(
                campaign.submitVoteBatch(1n, [donor1.address], [true], [sig.v], [sig.r], [sig.s])
            ).to.be.revertedWithCustomError(campaign, "MileStoneVotingHasElapsed");
        });

        it("reverts with CanNotVoteOnMileStone on a non-Pending milestone", async () => {
            const fixture = await setupActiveMilestone();
            const { campaign, campaignOwner, donor1 } = fixture;

            // Advance time so voting period lapses; withdrawMilestone transitions to Approved
            await time.increase(14 * 24 * 60 * 60 + 1);
            await campaign.connect(campaignOwner).withdrawMilestone();

            const sig = await signVote(donor1, campaign, 1n, true);
            await expect(
                campaign.submitVoteBatch(1n, [donor1.address], [true], [sig.v], [sig.r], [sig.s])
            ).to.be.revertedWithCustomError(campaign, "CanNotVoteOnMileStone");
        });
    });

    describe("submitVoteBatch — single-entry edge cases", () => {
        it("skips an entry with an invalid signature (zero address recovered)", async () => {
            const { campaign, donor1 } = await setupActiveMilestone();

            const tx = await campaign.submitVoteBatch(
                1n,
                [donor1.address],
                [true],
                [28],
                [ethers.ZeroHash],
                [ethers.ZeroHash]
            );
            await expect(tx)
                .to.emit(campaign, "OffchainVotesSubmitted")
                .withArgs(1n, 0n, 1n); // 0 accepted, 1 rejected
        });

        it("skips an entry whose recovered address doesn't match the claimed voter", async () => {
            const { campaign, donor1, donor2 } = await setupActiveMilestone();

            // donor2 signs but we claim donor1 is the voter
            const sig = await signVote(donor2, campaign, 1n, true);
            const tx = await campaign.submitVoteBatch(
                1n,
                [donor1.address], // <-- wrong
                [true],
                [sig.v],
                [sig.r],
                [sig.s]
            );
            await expect(tx)
                .to.emit(campaign, "OffchainVotesSubmitted")
                .withArgs(1n, 0n, 1n);
        });

        it("skips an entry whose signer has no donation (non-donor)", async () => {
            const { campaign, stranger } = await setupActiveMilestone();

            const sig = await signVote(stranger, campaign, 1n, true);
            const tx = await campaign.submitVoteBatch(
                1n,
                [stranger.address],
                [true],
                [sig.v],
                [sig.r],
                [sig.s]
            );
            await expect(tx)
                .to.emit(campaign, "OffchainVotesSubmitted")
                .withArgs(1n, 0n, 1n);
        });

        it("skips a donor who already voted onchain", async () => {
            const { campaign, donor1 } = await setupActiveMilestone();

            // Vote onchain first
            await campaign.connect(donor1).voteOnMilestone(true);

            // Now try offchain vote for the same donor
            const sig = await signVote(donor1, campaign, 1n, true);
            const tx = await campaign.submitVoteBatch(
                1n,
                [donor1.address],
                [true],
                [sig.v],
                [sig.r],
                [sig.s]
            );
            await expect(tx)
                .to.emit(campaign, "OffchainVotesSubmitted")
                .withArgs(1n, 0n, 1n);
        });

        it("skips a donor who already voted via an earlier batch", async () => {
            const { campaign, donor1 } = await setupActiveMilestone();

            // First batch — should succeed
            const sig1 = await signVote(donor1, campaign, 1n, true);
            await campaign.submitVoteBatch(
                1n,
                [donor1.address],
                [true],
                [sig1.v],
                [sig1.r],
                [sig1.s]
            );

            // Second batch — same voter, should be rejected
            const sig2 = await signVote(donor1, campaign, 1n, true);
            const tx = await campaign.submitVoteBatch(
                1n,
                [donor1.address],
                [true],
                [sig2.v],
                [sig2.r],
                [sig2.s]
            );
            await expect(tx)
                .to.emit(campaign, "OffchainVotesSubmitted")
                .withArgs(1n, 0n, 1n);
        });

        it("skips a donor who signed then fully withdrew (weight = 0)", async () => {
            // Donor signs offchain before withdrawing; by submission time weight is 0
            const { campaign, campaignOwner, donor1 } = await setupActiveMilestone();

            // donor1 signs a vote
            const sig = await signVote(donor1, campaign, 1n, true);

            // donor1 withdraws their donation (donors[donor1] → 0)
            await campaign.connect(donor1).retrieveDonatedAmount();

            // Submit the stale signature — should be silently skipped
            const tx = await campaign.submitVoteBatch(
                1n,
                [donor1.address],
                [true],
                [sig.v],
                [sig.r],
                [sig.s]
            );
            await expect(tx)
                .to.emit(campaign, "OffchainVotesSubmitted")
                .withArgs(1n, 0n, 1n);
        });
    });

    describe("submitVoteBatch — batch processing", () => {
        it("records votes and tallies for a valid multi-voter batch (all support)", async () => {
            const { campaign, donor1, donor2, donor3 } = await setupActiveMilestone();

            const [s1, s2, s3] = await Promise.all([
                signVote(donor1, campaign, 1n, true),
                signVote(donor2, campaign, 1n, true),
                signVote(donor3, campaign, 1n, true),
            ]);

            const tx = await campaign.submitVoteBatch(
                1n,
                [donor1.address, donor2.address, donor3.address],
                [true, true, true],
                [s1.v, s2.v, s3.v],
                [s1.r, s2.r, s3.r],
                [s1.s, s2.s, s3.s]
            );

            await expect(tx)
                .to.emit(campaign, "OffchainVotesSubmitted")
                .withArgs(1n, 3n, 0n);

            // milestones(id) returns [milestoneCID, approved, votingPeriod, status, supportVote, againstVote]
            const [, , , , supportVotes] = await campaign.milestones(1n);
            expect(supportVotes).to.equal(
                ethers.parseEther("4") + ethers.parseEther("4") + ethers.parseEther("2")
            );
        });

        it("records mixed support/against votes and tallies both sides", async () => {
            const { campaign, donor1, donor2, donor3 } = await setupActiveMilestone();

            const [s1, s2, s3] = await Promise.all([
                signVote(donor1, campaign, 1n, true),
                signVote(donor2, campaign, 1n, false),
                signVote(donor3, campaign, 1n, true),
            ]);

            await campaign.submitVoteBatch(
                1n,
                [donor1.address, donor2.address, donor3.address],
                [true, false, true],
                [s1.v, s2.v, s3.v],
                [s1.r, s2.r, s3.r],
                [s1.s, s2.s, s3.s]
            );

            const [, , , , supportVotes, againstVotes] = await campaign.milestones(1n);
            expect(supportVotes).to.equal(
                ethers.parseEther("4") + ethers.parseEther("2") // donor1 + donor3
            );
            expect(againstVotes).to.equal(ethers.parseEther("4")); // donor2
        });

        it("processes valid entries and skips invalid ones in the same batch", async () => {
            const { campaign, donor1, donor2, donor3, stranger } =
                await setupActiveMilestone();

            const [s1, s3] = await Promise.all([
                signVote(donor1, campaign, 1n, true),
                signVote(donor3, campaign, 1n, true),
            ]);
            const badSig = await signVote(stranger, campaign, 1n, true);

            // Batch: valid, invalid-signer-mismatch, non-donor, valid
            const tx = await campaign.submitVoteBatch(
                1n,
                [donor1.address, donor2.address, stranger.address, donor3.address],
                [true, true, true, true],
                [s1.v, badSig.v, badSig.v, s3.v],
                [s1.r, badSig.r, badSig.r, s3.r],
                [s1.s, badSig.s, badSig.s, s3.s]
            );

            // 2 valid (donor1, donor3), 2 invalid (donor2 sig mismatch, stranger non-donor)
            await expect(tx)
                .to.emit(campaign, "OffchainVotesSubmitted")
                .withArgs(1n, 2n, 2n);
        });

        it("counts a duplicate voter within a batch as one accepted, one rejected", async () => {
            const { campaign, donor1 } = await setupActiveMilestone();

            const sig = await signVote(donor1, campaign, 1n, true);

            const tx = await campaign.submitVoteBatch(
                1n,
                [donor1.address, donor1.address], // same voter twice
                [true, true],
                [sig.v, sig.v],
                [sig.r, sig.r],
                [sig.s, sig.s]
            );

            await expect(tx)
                .to.emit(campaign, "OffchainVotesSubmitted")
                .withArgs(1n, 1n, 1n); // first accepted, second rejected
        });

        it("emits VotedOnMilestone for each accepted vote with correct weight", async () => {
            const { campaign, donor1 } = await setupActiveMilestone();

            const sig = await signVote(donor1, campaign, 1n, true);

            await expect(
                campaign.submitVoteBatch(
                    1n,
                    [donor1.address],
                    [true],
                    [sig.v],
                    [sig.r],
                    [sig.s]
                )
            )
                .to.emit(campaign, "VotedOnMilestone")
                .withArgs(
                    donor1.address,
                    await campaign.getAddress(),
                    true,
                    ethers.parseEther("4"),
                    (t: bigint) => t > 0n,
                    "QmMS1"
                );
        });

        it("does not count the same voter when mixing onchain and offchain votes", async () => {
            const { campaign, donor1 } = await setupActiveMilestone();

            // Onchain vote first
            await campaign.connect(donor1).voteOnMilestone(true);
            const [, , , , supportBefore] = await campaign.milestones(1n);

            // Offchain attempt — should be skipped
            const sig = await signVote(donor1, campaign, 1n, true);
            await campaign.submitVoteBatch(
                1n, [donor1.address], [true], [sig.v], [sig.r], [sig.s]
            );

            const [, , , , supportAfter] = await campaign.milestones(1n);
            expect(supportAfter).to.equal(supportBefore);
        });
    });

    describe("submitVoteBatch — milestone approval flow", () => {
        it("approves a milestone when batch votes reach the required threshold", async () => {
            const fixture = await setupSecondMilestone();
            const { campaign, campaignOwner, donor1, donor2, donor3 } = fixture;

            // All three donors vote support for milestone 2
            const [s1, s2, s3] = await Promise.all([
                signVote(donor1, campaign, 2n, true),
                signVote(donor2, campaign, 2n, true),
                signVote(donor3, campaign, 2n, true),
            ]);

            await campaign.submitVoteBatch(
                2n,
                [donor1.address, donor2.address, donor3.address],
                [true, true, true],
                [s1.v, s2.v, s3.v],
                [s1.r, s2.r, s3.r],
                [s1.s, s2.s, s3.s]
            );

            // Advance past voting period
            await time.increase(14 * 24 * 60 * 60 + 1);

            // withdrawMilestone should succeed and approve milestone 2
            await expect(
                campaign.connect(campaignOwner).withdrawMilestone()
            ).to.emit(campaign, "MilestoneWithdrawn");
        });

        it("declines a milestone when against votes exceed support threshold", async () => {
            const fixture = await setupSecondMilestone();
            const { campaign, campaignOwner, donor1, donor2, donor3 } = fixture;

            // All three donors vote against
            const [s1, s2, s3] = await Promise.all([
                signVote(donor1, campaign, 2n, false),
                signVote(donor2, campaign, 2n, false),
                signVote(donor3, campaign, 2n, false),
            ]);

            await campaign.submitVoteBatch(
                2n,
                [donor1.address, donor2.address, donor3.address],
                [false, false, false],
                [s1.v, s2.v, s3.v],
                [s1.r, s2.r, s3.r],
                [s1.s, s2.s, s3.s]
            );

            await time.increase(14 * 24 * 60 * 60 + 1);

            // withdrawMilestone does NOT revert on declining — it emits MilestoneStatusUpdated
            // and returns early without paying out
            await expect(
                campaign.connect(campaignOwner).withdrawMilestone()
            ).to.emit(campaign, "MilestoneStatusUpdated");

            // Verify the milestone ended up Declined (status = 3)
            const [, , , status] = await campaign.milestones(2n);
            expect(status).to.equal(3n); // MilestoneStatus.Declined
        });

        it("works when batch votes are split across multiple calls", async () => {
            const fixture = await setupSecondMilestone();
            const { campaign, campaignOwner, donor1, donor2, donor3 } = fixture;

            // First call: donor1
            const s1 = await signVote(donor1, campaign, 2n, true);
            await campaign.submitVoteBatch(
                2n, [donor1.address], [true], [s1.v], [s1.r], [s1.s]
            );

            // Second call: donor2 + donor3
            const [s2, s3] = await Promise.all([
                signVote(donor2, campaign, 2n, true),
                signVote(donor3, campaign, 2n, true),
            ]);
            await campaign.submitVoteBatch(
                2n,
                [donor2.address, donor3.address],
                [true, true],
                [s2.v, s3.v],
                [s2.r, s3.r],
                [s2.s, s3.s]
            );

            await time.increase(14 * 24 * 60 * 60 + 1);

            await expect(
                campaign.connect(campaignOwner).withdrawMilestone()
            ).to.emit(campaign, "MilestoneWithdrawn");
        });

        it("correctly accumulates votes from mixed onchain and offchain voters", async () => {
            const fixture = await setupSecondMilestone();
            const { campaign, campaignOwner, donor1, donor2, donor3 } = fixture;

            // donor1 votes onchain
            await campaign.connect(donor1).voteOnMilestone(true);

            // donor2 and donor3 vote offchain
            const [s2, s3] = await Promise.all([
                signVote(donor2, campaign, 2n, true),
                signVote(donor3, campaign, 2n, true),
            ]);
            await campaign.submitVoteBatch(
                2n,
                [donor2.address, donor3.address],
                [true, true],
                [s2.v, s3.v],
                [s2.r, s3.r],
                [s2.s, s3.s]
            );

            await time.increase(14 * 24 * 60 * 60 + 1);

            await expect(
                campaign.connect(campaignOwner).withdrawMilestone()
            ).to.emit(campaign, "MilestoneWithdrawn");
        });
    });
});
