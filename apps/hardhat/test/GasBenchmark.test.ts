/**
 * Gas Benchmark — submitVoteBatch
 *
 * Measures the on-chain gas cost of submitting a fully-valid batch of 200
 * EIP-712 signed votes.  Each of the 200 voters is a unique wallet that has
 * made a real donation to the campaign, so every entry is accepted and
 * recorded — giving the worst-case (most expensive) gas figure.
 *
 * Run with:
 *   npx hardhat test test/GasBenchmark.test.ts
 */

import { expect } from "chai";
import { ethers } from "hardhat";
import { time } from "@nomicfoundation/hardhat-network-helpers";
import { CrowdFunding, CrowdFundingFactory, CrowdFundingToken } from "../typechain-types";

// ─── constants ────────────────────────────────────────────────────────────────

const BATCH_SIZE = 200;
const DONATION_PER_VOTER = ethers.parseEther("0.05"); // 0.05 ETH each
const FUND_PER_VOTER = ethers.parseEther("0.2");      // covers gas + donation
const CAMPAIGN_DURATION = 30 * 24 * 60 * 60;          // 30 days

enum Category {
    TECHNOLOGY = 0,
}

const voteTypes = {
    Vote: [
        { name: "milestoneId", type: "uint256" },
        { name: "support", type: "bool" },
    ],
};

// ─── helpers ──────────────────────────────────────────────────────────────────

async function deployCampaign() {
    const [owner, campaignOwner] = await ethers.getSigners();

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

    const fundingFee = await factory.getFundingFee();
    const tx = await factory
        .connect(campaignOwner)
        .createNewCrowdFundingContract(
            "QmBenchmarkCID",
            Category.TECHNOLOGY,
            "Gas Benchmark Campaign",
            ethers.parseEther("10"),
            CAMPAIGN_DURATION,
            { value: fundingFee }
        );
    const receipt = await tx.wait();

    const event = receipt?.logs.find((log: any) => {
        try {
            return factory.interface.parseLog(log as any)?.name === "NewCrowdFundingContractCreated";
        } catch {
            return false;
        }
    });
    const campaignAddress = factory.interface.parseLog(event as any)?.args[1];
    const campaign = CrowdFundingImpl.attach(campaignAddress) as CrowdFunding;

    return { campaign, factory, token, owner, campaignOwner };
}

async function buildDomain(campaign: CrowdFunding) {
    return {
        name: "CrowdFunding",
        version: "1",
        chainId: (await ethers.provider.getNetwork()).chainId,
        verifyingContract: await campaign.getAddress(),
    };
}

async function signVote(
    signer: any,
    campaign: CrowdFunding,
    milestoneId: bigint,
    support: boolean
) {
    const domain = await buildDomain(campaign);
    const raw = await signer.signTypedData(domain, voteTypes, { milestoneId, support });
    return ethers.Signature.from(raw);
}

// ─── benchmark suite ──────────────────────────────────────────────────────────

describe("Gas Benchmark — submitVoteBatch", () => {
    it(`measures gas for a full ${BATCH_SIZE}-voter batch (all votes accepted)`, async function () {
        // 200 wallets × (fund tx + donate tx) can take a while on slow CI machines.
        this.timeout(600_000);

        // ── 1. Deploy ──────────────────────────────────────────────────────────
        const { campaign, campaignOwner, owner } = await deployCampaign();

        // ── 2. Create 200 random voter wallets ────────────────────────────────
        console.log(`\n  [benchmark] Creating ${BATCH_SIZE} random wallets…`);
        const voters = Array.from({ length: BATCH_SIZE }, () =>
            ethers.Wallet.createRandom().connect(ethers.provider)
        );

        // ── 3. Fund each wallet (owner covers gas + donation amount) ──────────
        console.log(`  [benchmark] Funding ${BATCH_SIZE} wallets…`);
        for (const voter of voters) {
            await owner.sendTransaction({
                to: voter.address,
                value: FUND_PER_VOTER,
            });
        }

        // ── 4. Every wallet donates ───────────────────────────────────────────
        console.log(`  [benchmark] Submitting ${BATCH_SIZE} donations…`);
        for (const voter of voters) {
            await campaign.connect(voter).giveDonationToCause({ value: DONATION_PER_VOTER });
        }

        // ── 5. Advance time past campaign duration and end the campaign ───────
        await time.increase(CAMPAIGN_DURATION + 1);
        await campaign.connect(campaignOwner).endCampaign();

        // ── 6. Create milestone 1 (opens the 14-day voting window) ───────────
        await campaign.connect(campaignOwner).createNewMilestone("QmBenchmarkMilestone1");
        const milestoneId = 1n;

        // ── 7. Sign 200 EIP-712 votes offchain ────────────────────────────────
        console.log(`  [benchmark] Signing ${BATCH_SIZE} EIP-712 votes offchain…`);
        const sigs = await Promise.all(
            voters.map((v) => signVote(v, campaign, milestoneId, true))
        );

        // ── 8. Assemble batch arrays ───────────────────────────────────────────
        const voterAddresses = voters.map((v) => v.address);
        const supports = voters.map(() => true);
        const vs = sigs.map((s) => s.v);
        const rs = sigs.map((s) => s.r);
        const ss = sigs.map((s) => s.s);

        // ── 9. Submit and measure gas ──────────────────────────────────────────
        console.log(`  [benchmark] Submitting batch of ${BATCH_SIZE}…`);
        const tx = await campaign.submitVoteBatch(
            milestoneId,
            voterAddresses,
            supports,
            vs,
            rs,
            ss,
            { gasLimit: 40_000_000 }
        );
        const receipt = await tx.wait();

        const gasUsed = receipt!.gasUsed;
        const gasPrice = receipt!.gasPrice ?? 1n;
        const costWei = gasUsed * gasPrice;
        const costBNB = ethers.formatEther(costWei);

        // ── 10. Print results ──────────────────────────────────────────────────
        console.log("\n  ┌─────────────────────────────────────────────────┐");
        console.log(`  │  submitVoteBatch — ${BATCH_SIZE} voters (all accepted)   │`);
        console.log("  ├─────────────────────────────────────────────────┤");
        console.log(`  │  Gas used          : ${gasUsed.toLocaleString().padStart(12)} gas         │`);
        console.log(`  │  Gas per vote      : ${(gasUsed / BigInt(BATCH_SIZE)).toLocaleString().padStart(12)} gas         │`);
        console.log(`  │  Gas price         : ${gasPrice.toString().padStart(12)} wei/gas      │`);
        console.log(`  │  Total cost        : ${costBNB.padStart(12)} BNB         │`);
        console.log("  └─────────────────────────────────────────────────┘\n");

        // ── 11. Verify all 200 votes were accepted ─────────────────────────────
        await expect(tx)
            .to.emit(campaign, "OffchainVotesSubmitted")
            .withArgs(milestoneId, BigInt(BATCH_SIZE), 0n);

        const [support, against] = await campaign.totalVotesOnMilestone();
        expect(support).to.equal(DONATION_PER_VOTER * BigInt(BATCH_SIZE));
        expect(against).to.equal(0n);

        // Sanity-check: gas used should be under the 50M Hardhat block gas limit
        expect(gasUsed).to.be.lessThan(50_000_000n);
    });

    // The contract caps successful milestone withdrawals at 3, so this test
    // covers 50 / 100 / 150 voters (one batch per milestone).
    // The 200-voter worst-case figure comes from the first test above.
    it("compares gas cost: 50 / 100 / 150 voters (scaling profile)", async function () {
        this.timeout(600_000);

        const { campaign, campaignOwner, owner } = await deployCampaign();
        // 3 sizes — one per milestone slot the contract allows
        const SIZES = [50, 100, 150];

        // Each batch uses non-overlapping voter slices so no voter votes twice
        // across milestones (though per-milestone hasVoted is independent anyway).
        const totalVotersNeeded = SIZES.reduce((a, b) => a + b, 0); // 300
        const allVoters = Array.from({ length: totalVotersNeeded }, () =>
            ethers.Wallet.createRandom().connect(ethers.provider)
        );

        console.log(`\n  [scaling] Funding + donating for ${totalVotersNeeded} wallets…`);
        for (const voter of allVoters) {
            await owner.sendTransaction({ to: voter.address, value: FUND_PER_VOTER });
        }
        for (const voter of allVoters) {
            await campaign.connect(voter).giveDonationToCause({ value: DONATION_PER_VOTER });
        }

        await time.increase(CAMPAIGN_DURATION + 1);
        await campaign.connect(campaignOwner).endCampaign();

        console.log("\n  ┌────────────┬──────────────┬─────────────────┐");
        console.log("  │  Batch size │   Gas used   │  Gas per vote   │");
        console.log("  ├────────────┼──────────────┼─────────────────┤");

        let milestoneId = 0n;
        let voterOffset = 0;

        for (let i = 0; i < SIZES.length; i++) {
            const size = SIZES[i];
            milestoneId++;

            await campaign.connect(campaignOwner).createNewMilestone(`QmScalingMilestone_${size}`);

            // Non-overlapping slice so each voter is fresh for this milestone
            const subset = allVoters.slice(voterOffset, voterOffset + size);
            voterOffset += size;

            const sigs = await Promise.all(
                subset.map((v) => signVote(v, campaign, milestoneId, true))
            );

            const tx = await campaign.submitVoteBatch(
                milestoneId,
                subset.map((v) => v.address),
                subset.map(() => true),
                sigs.map((s) => s.v),
                sigs.map((s) => s.r),
                sigs.map((s) => s.s),
                { gasLimit: 40_000_000 }
            );
            const receipt = await tx.wait();
            const gasUsed = receipt!.gasUsed;

            console.log(
                `  │     ${String(size).padEnd(6)}  │  ${gasUsed.toLocaleString().padStart(10)}  │  ${(gasUsed / BigInt(size)).toLocaleString().padStart(13)}  │`
            );

            // Advance past voting period and withdraw to unlock the next milestone slot
            await time.increase(14 * 24 * 60 * 60 + 1);
            await campaign.connect(campaignOwner).withdrawMilestone();
        }

        console.log("  └────────────┴──────────────┴─────────────────┘\n");
    });
});
