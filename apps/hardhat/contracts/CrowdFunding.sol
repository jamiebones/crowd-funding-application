// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/proxy/utils/Initializable.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "./CrowdFundingToken.sol";

/**
 * @title CrowdFunding
 * @dev Main contract for crowdfunding campaigns
 */
contract CrowdFunding is Initializable, ReentrancyGuard {
    // Structs
    struct Milestone {
        string milestoneCID;
        bool approved;
        uint256 votingPeriod;
        MilestoneStatus status;
        uint256 supportVote;
        uint256 againstVote;
        mapping(address => bool) hasVoted;
        mapping(address => uint256) voterSnapshot; // Snapshot of voter's donation at time of voting
        mapping(address => bool) voteDirection; // true = support, false = against
    }

    // Errors
    error CamPaignEndedErrorNoLongerAcceptingDonations();
    error InsufficientFunds();
    error YouAreNotTheOwnerOfTheCampaign();
    error YouHaveAPendingMileStone();
    error TheMaximumMilestoneHaveBeenCreated();
    error YouDidNotDonateToThisCampaign();
    error CantWithdrawFundsCampaignEnded(address _donorAddress);
    error WithdrawalFailed(uint256 amount);
    error CanNotVoteOnMileStone(address _address);
    error YouHaveVotedForThisMilestoneAlready(address _address);
    error MileStoneVotingHasElapsed();
    error MileStoneVotingPeriodHasNotElapsed();
    error MilestoneHasEnded();
    error MaximumNumberofWithdrawalExceeded();
    error CampaignStillRunning();
    error NewDurationSmallerThanPreviousDuration();
    error CampaignHasEnded();
    error FundingGoalNotMet();
    error CampaignAlreadyEnded();
    error OnlyFactoryCanInitialize();
    error InvalidFactoryAddress();
    error InvalidTokenAddress();
    error InvalidOwnerAddress();
    error InvalidGoalAmount();
    error InvalidDuration();
    error EmptyMilestoneCID();
    error InsufficientContractBalance();
    error NoMilestoneExists();
    error InvalidMilestoneState();
    error CampaignMinimumPeriodNotMet();
    error OnlyOwnerCanEndEarly();
    error InvalidVotingPeriod();
    error VotingPeriodChangeNotAllowed();
    error ExceedsAbsoluteMaxDuration();
    error ArrayLengthMismatch();
    error BatchTooLarge();

    // Events
    event MilestoneCreated(
        address indexed owner,
        uint256 indexed dateCreated,
        uint256 period,
        string milestoneCID
    );

    event DonationReceived(
        address indexed donor,
        uint256 amount,
        address indexed project,
        uint256 indexed date
    );

    event MilestoneStatusUpdated(
        address indexed project,
        MilestoneStatus status,
        string milestoneCID,
        uint256 indexed date
    );

    event MilestoneWithdrawn(
        address indexed owner,
        uint256 amount,
        uint256 indexed date
    );

    event CampaignEnded(address indexed project, uint256 indexed date);

    event DonationWithdrawn(
        address indexed project,
        address indexed donor,
        uint256 amountReceived,
        uint256 amountDonated,
        uint256 indexed date
    );

    event VotedOnMilestone(
        address indexed voter,
        address indexed project,
        bool support,
        uint256 amount,
        uint256 indexed timestamp,
        string milestoneCID
    );

    event OffchainVotesSubmitted(
        uint256 indexed milestoneId,
        uint256 votesAccepted,
        uint256 votesRejected
    );

    // State variables
    bool public campaignEnded;
    address payable private campaignOwner;
    address private factoryContractAddress;
    Category private category;
    string private title;
    string private contractDetailsId;
    uint256 private targetAmount;
    uint256 private campaignDuration;
    uint256 private amountDonated;
    uint256 private numberOfDonors;
    uint256 private milestoneCounter;
    uint256 private approvedMilestone;
    uint256 private numberOfWithdrawal;
    uint256 private amountRecalledByDonor;
    uint256 constant baseNumber = 10 ** 18;
    uint256 constant withdrawalTaxRate = 10; // Fixed 10% tax on early donor withdrawals
    uint256 constant MINIMUM_RUN_TIME = 7 days; // minimum campaign lifetime before owner can end early
    uint256 constant MAX_MILESTONE_ATTEMPTS = 9; // cap total milestone creation attempts
    // EIP-712 typed-data hashes (computed at compile time from string literals)
    bytes32 private constant DOMAIN_TYPEHASH =
        keccak256(
            "EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"
        );
    bytes32 private constant VOTE_TYPEHASH =
        keccak256("Vote(uint256 milestoneId,bool support)");
    uint256 public votingPeriodDays; // Configurable voting period
    CrowdFundingToken public donationToken;

    mapping(address => uint256) public donors;
    mapping(uint256 => Milestone) public milestones;
    mapping(address => uint256) private donorTokensMinted; //exact tokens minted per donor
    uint256 private accountedBalance; // ETH balance accounted for in contract state
    uint256 private campaignStartTime; // timestamp when campaign was initialised
    uint256 private absoluteMaxDuration; // hard ceiling for campaign duration
    uint256 private milestoneAttempts; // total milestone creation count (including declined)
    bytes32 private _domainSeparator; // EIP-712 domain separator, computed once in initialize()

    enum MilestoneStatus {
        Default,
        Pending,
        Approved,
        Declined
    }

    enum Category {
        TECHNOLOGY,
        ARTS,
        COMMUNITY,
        EDUCATION,
        ENVIRONMENT,
        HEALTH,
        SOCIAL,
        CHARITY,
        OTHER
    }

    modifier onlycampaignOwner(address _address) {
        if (_address != campaignOwner) {
            revert YouAreNotTheOwnerOfTheCampaign();
        }
        _;
    }

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    //function to initilize the contract:
    function initialize(
        string calldata _contractDetailsId,
        string calldata _title,
        Category _category,
        uint256 _amount,
        uint256 _duration,
        address payable _factoryAddress,
        address _donationTokenAddress,
        address _owner
    ) external initializer {
        if (msg.sender != _factoryAddress) revert OnlyFactoryCanInitialize();
        if (_factoryAddress == address(0)) revert InvalidFactoryAddress();
        if (_donationTokenAddress == address(0)) revert InvalidTokenAddress();
        if (_owner == address(0)) revert InvalidOwnerAddress();
        if (_amount < 0.01 ether) revert InvalidGoalAmount();
        if (_duration < 1 days || _duration > 365 days)
            revert InvalidDuration();

        contractDetailsId = _contractDetailsId;
        title = _title;
        category = _category;
        campaignDuration = block.timestamp + _duration;
        targetAmount = _amount;
        factoryContractAddress = _factoryAddress;
        campaignOwner = payable(_owner);
        donationToken = CrowdFundingToken(_donationTokenAddress);

        // Set default configurable parameters
        votingPeriodDays = 14; // 14 days default
        campaignStartTime = block.timestamp;
        absoluteMaxDuration = block.timestamp + _duration + 180 days;

        // EIP-712 domain separator — bound to this clone's address and chainId
        _domainSeparator = keccak256(
            abi.encode(
                DOMAIN_TYPEHASH,
                keccak256("CrowdFunding"),
                keccak256("1"),
                block.chainid,
                address(this)
            )
        );
    }

    /// @notice Allows users to donate funds to the campaign
    /// @dev Emits DonationReceived event on successful donation
    function giveDonationToCause() external payable nonReentrant {
        // Check campaign state
        if (campaignEnded) {
            revert CamPaignEndedErrorNoLongerAcceptingDonations();
        }

        if (block.timestamp >= campaignDuration) {
            revert CamPaignEndedErrorNoLongerAcceptingDonations();
        }

        if (numberOfWithdrawal >= 3) {
            revert CamPaignEndedErrorNoLongerAcceptingDonations();
        }

        uint256 donationAmount = msg.value;
        if (donationAmount == 0) {
            revert InsufficientFunds();
        }

        // Update donor statistics
        if (donors[msg.sender] == 0) {
            numberOfDonors++;
        }

        donors[msg.sender] += donationAmount;
        amountDonated += donationAmount;
        accountedBalance += donationAmount;

        // Mint tokens 1:1 with donation amount
        donationToken.mint(msg.sender, donationAmount);
        donorTokensMinted[msg.sender] += donationAmount;
        
        emit DonationReceived(
            msg.sender,
            donationAmount,
            address(this),
            block.timestamp
        );
    }

    function createNewMilestone(
        string memory milestoneCID
    ) external onlycampaignOwner(msg.sender) nonReentrant {
        if (bytes(milestoneCID).length == 0) revert EmptyMilestoneCID();
        // Check milestone constraints
        if (milestones[milestoneCounter].status == MilestoneStatus.Pending) {
            revert YouHaveAPendingMileStone();
        }
        if (numberOfWithdrawal >= 3) {
            revert TheMaximumMilestoneHaveBeenCreated();
        }
        if (milestoneAttempts >= MAX_MILESTONE_ATTEMPTS) {
            //what does the contract do when the maximum number of milestones have been created? Does it just prevent new milestones or does it also end the campaign?
            revert TheMaximumMilestoneHaveBeenCreated();
        }
        milestoneAttempts++;
        // Create new milestone
        uint256 newMilestoneId = milestoneCounter + 1;
        Milestone storage newMilestone = milestones[newMilestoneId];
        // Set milestone properties
        newMilestone.status = MilestoneStatus.Pending;
        newMilestone.milestoneCID = milestoneCID;
        newMilestone.approved = false;
        newMilestone.votingPeriod =
            block.timestamp +
            (votingPeriodDays * 1 days);
        newMilestone.supportVote = 0;
        newMilestone.againstVote = 0;

        // Update counter
        milestoneCounter = newMilestoneId;

        emit MilestoneCreated(
            msg.sender,
            block.timestamp,
            newMilestone.votingPeriod,
            milestoneCID
        );
    }

    /// @notice Allows donors to withdraw their donations with a withdrawal fee
    /// @dev Implements withdrawal penalties based on milestone progress
    function retrieveDonatedAmount() external nonReentrant {
        // Cache state variables
        uint256 userDonation = donors[msg.sender];
        uint256 currentApprovedMilestones = approvedMilestone;
        uint256 contractBal = accountedBalance; // contract balance

        // Input validation
        if (userDonation == 0) {
            revert YouDidNotDonateToThisCampaign();
        }
        if (currentApprovedMilestones >= 3) {
            revert CantWithdrawFundsCampaignEnded(msg.sender);
        }

        // If there's a pending milestone and donor has voted, remove their vote from tallies
        if (milestoneCounter > 0) {
            Milestone storage currentMilestone = milestones[milestoneCounter];
            if (
                currentMilestone.status == MilestoneStatus.Pending &&
                currentMilestone.hasVoted[msg.sender]
            ) {
                uint256 voteWeight = currentMilestone.voterSnapshot[msg.sender];

                // Subtract their vote weight from the appropriate tally based on vote direction
                if (currentMilestone.voteDirection[msg.sender]) {
                    // They voted in support
                    currentMilestone.supportVote -= voteWeight;
                } else {
                    // They voted against
                    currentMilestone.againstVote -= voteWeight;
                }

                //Clear their vote status
                currentMilestone.hasVoted[msg.sender] = false;
                currentMilestone.voterSnapshot[msg.sender] = 0;
                delete currentMilestone.voteDirection[msg.sender];
            }
        }

        //calculate withdrawal amount based on milestone progress
        uint256 donationDivider;
        if (currentApprovedMilestones == 0) {
            donationDivider = baseNumber; //100% return
        } else if (currentApprovedMilestones == 1) {
            //66.67% return
            donationDivider = (2 * baseNumber) / 3;
        } else if (currentApprovedMilestones == 2) {
            // 33.33% return
            donationDivider = baseNumber / 3;
        } else {
            revert InvalidMilestoneState();
        }

        // Calculate amounts with tax
        uint256 withdrawalBase = (userDonation * donationDivider) / baseNumber;
        uint256 taxAmount = (withdrawalBase * withdrawalTaxRate) / 100;
        uint256 userAmount = withdrawalBase - taxAmount;

        //Verify contract has sufficient balance for both transfers

        if (contractBal < (userAmount + taxAmount)){
            revert InsufficientContractBalance();
        }
        donors[msg.sender] = 0;
        numberOfDonors--;
        amountRecalledByDonor += userDonation; // Track actual donation amount

        // Decrease total donations when donor withdraws
        // This prevents accounting issues and reflects actual available funds
        amountDonated -= userDonation;
        accountedBalance -= withdrawalBase; //keep accounted balance in sync

        // burn exact tokens minted
        uint256 tokensToBurn = donorTokensMinted[msg.sender];
        donationToken.burnTokens(tokensToBurn, msg.sender);

        // Clear donor's records
        donorTokensMinted[msg.sender] = 0;

        (bool successUser, ) = payable(msg.sender).call{value: userAmount}("");
        if (!successUser) {
            revert WithdrawalFailed(userAmount);
        }

        if (taxAmount > 0) {
            (bool successTax, ) = payable(factoryContractAddress).call{
                value: taxAmount
            }("");
            if (!successTax) {
                revert WithdrawalFailed(taxAmount);
            }
        }

        emit DonationWithdrawn(
            address(this),
            msg.sender,
            userAmount,
            userDonation,
            block.timestamp
        );
    }

    /// @notice Allows donors to vote on pending milestones
    /// @dev Votes are weighted by donation amount
    /// @param support True for supporting the milestone, false for opposing
    function voteOnMilestone(bool support) external nonReentrant {
        // Validate milestone exists
        if (milestoneCounter == 0) revert NoMilestoneExists();

        Milestone storage currentMilestone = milestones[milestoneCounter];

        // Validate milestone state
        if (currentMilestone.status != MilestoneStatus.Pending) {
            revert CanNotVoteOnMileStone(msg.sender);
        }

        // Check voting period
        if (block.timestamp > currentMilestone.votingPeriod) {
            revert MileStoneVotingHasElapsed();
        }

        uint256 weight = donors[msg.sender];
        if (weight == 0) {
            revert YouDidNotDonateToThisCampaign();
        }

        // Check for duplicate votes
        if (currentMilestone.hasVoted[msg.sender]) {
            revert YouHaveVotedForThisMilestoneAlready(msg.sender);
        }

        //Snapshot voter's balance at time of voting
        // This prevents vote weight from changing after voting
        currentMilestone.voterSnapshot[msg.sender] = weight;
        currentMilestone.voteDirection[msg.sender] = support; // Track vote direction

        // Record vote
        currentMilestone.hasVoted[msg.sender] = true;

        // Update vote tallies based on donation amount
        if (support) {
            currentMilestone.supportVote += weight;
        } else {
            currentMilestone.againstVote += weight;
        }

        emit VotedOnMilestone(
            msg.sender,
            address(this),
            support,
            weight,
            block.timestamp,
            currentMilestone.milestoneCID
        );
    }

    /// @notice Submit a batch of EIP-712 offchain-signed votes for a milestone
    /// @dev Any caller may submit. Entries with invalid signatures, non-donors, or
    ///      duplicate voters are silently skipped; the rest of the batch is processed.
    /// @param milestoneId  ID of the milestone being voted on
    /// @param voters       Claimed signer addresses; must match ecrecover output
    /// @param voteSupports Vote direction per voter (true = support, false = against)
    /// @param vs           Signature v components
    /// @param rs           Signature r components
    /// @param ss           Signature s components
    function submitVoteBatch(
        uint256 milestoneId,
        address[] calldata voters,
        bool[] calldata voteSupports,
        uint8[] calldata vs,
        bytes32[] calldata rs,
        bytes32[] calldata ss
    ) external nonReentrant {
        uint256 len = voters.length;
        if (
            len != voteSupports.length ||
            len != vs.length ||
            len != rs.length ||
            len != ss.length
        ) revert ArrayLengthMismatch();
        if (len > 200) revert BatchTooLarge();
        if (milestoneId == 0 || milestoneId > milestoneCounter)
            revert NoMilestoneExists();

        Milestone storage milestone = milestones[milestoneId];

        if (milestone.status != MilestoneStatus.Pending)
            revert CanNotVoteOnMileStone(msg.sender);
        if (block.timestamp > milestone.votingPeriod)
            revert MileStoneVotingHasElapsed();

        bytes32 domainSep = _domainSeparator;
        uint256 accepted;
        uint256 rejected;

        for (uint256 i = 0; i < len;) {
            address voter = voters[i];
            bool support = voteSupports[i];

            // Reconstruct the EIP-712 digest the signer would have signed
            bytes32 structHash = keccak256(
                abi.encode(VOTE_TYPEHASH, milestoneId, support)
            );
            bytes32 digest = keccak256(
                abi.encodePacked("\x19\x01", domainSep, structHash)
            );
            address recovered = ecrecover(digest, vs[i], rs[i], ss[i]);

            // Signature does not match claimed voter — skip
            if (recovered == address(0) || recovered != voter) {
                unchecked {
                    ++i;
                    ++rejected;
                }
                continue;
            }
            // Signer is not a donor — skip
            if (donors[voter] == 0) {
                unchecked {
                    ++i;
                    ++rejected;
                }
                continue;
            }
            // Already voted (onchain or earlier in this batch) — skip
            if (milestone.hasVoted[voter]) {
                unchecked {
                    ++i;
                    ++rejected;
                }
                continue;
            }

            uint256 weight = donors[voter];
            milestone.hasVoted[voter] = true;
            milestone.voterSnapshot[voter] = weight;
            milestone.voteDirection[voter] = support;

            if (support) {
                milestone.supportVote += weight;
            } else {
                milestone.againstVote += weight;
            }

            emit VotedOnMilestone(
                voter,
                address(this),
                support,
                weight,
                block.timestamp,
                milestone.milestoneCID
            );

            unchecked {
                ++i;
                ++accepted;
            }
        }

        emit OffchainVotesSubmitted(milestoneId, accepted, rejected);
    }

    function withdrawMilestone()
        external
        nonReentrant
        onlycampaignOwner(msg.sender)
    {
        uint256 currentWithdrawals = numberOfWithdrawal;
        uint256 currentBalance = accountedBalance;
        uint256 currentMilestoneCount = milestoneCounter;
        Milestone storage milestone = milestones[currentMilestoneCount];
        if (currentWithdrawals >= 3) {
            revert MaximumNumberofWithdrawalExceeded();
        }

        if (amountDonated == 0) {
            revert FundingGoalNotMet();
        }

        // Allow withdrawal if campaign has ended (either by duration or owner ending early)
        if (!campaignEnded) {
            revert CampaignStillRunning();
        }

        // Enforce minimum campaign run time before any milestone withdrawal
        if (block.timestamp < campaignStartTime + MINIMUM_RUN_TIME)
            revert CampaignMinimumPeriodNotMet();

        // Handle first milestone withdrawal (special case)
        if (currentWithdrawals == 0 && currentMilestoneCount == 1) {
            milestone.approved = true;
            milestone.status = MilestoneStatus.Approved;

            unchecked {
                approvedMilestone++;
                numberOfWithdrawal = 1;
            }

            // Calculate first withdrawal amount (1/3 of balance)
            uint256 amountToWithdraw = currentBalance / 3;
            accountedBalance -= amountToWithdraw; // keep accounted balance in sync

            emit MilestoneStatusUpdated(
                address(this),
                milestone.status,
                milestone.milestoneCID,
                block.timestamp
            );

            processWithdrawal(amountToWithdraw, false);
            return;
        }

        // Handle subsequent milestone withdrawals

        // Validate milestone voting period and status
        if (block.timestamp < milestone.votingPeriod) {
            revert MileStoneVotingPeriodHasNotElapsed();
        }
        if (milestone.status != MilestoneStatus.Pending) {
            revert MilestoneHasEnded();
        }

        // Calculate total votes and determine outcome
        uint256 supportVotes = milestone.supportVote;
        uint256 againstVotes = milestone.againstVote;
        uint256 totalVotes = supportVotes + againstVotes;

        // No votes after the voting period → milestone passes automatically.
        // If votes were cast, support must reach a 2/3 supermajority.
        bool isApproved;
        if (totalVotes == 0) {
            // Nobody voted (covers the all-donors-withdrawn case too) — milestone passes
            isApproved = true;
        } else {
            // Supermajority: support votes must be >= 2/3 of total votes
            isApproved = (supportVotes * 3) >= (totalVotes * 2);
        }

        if (!isApproved) {
            milestone.status = MilestoneStatus.Declined;
            milestone.approved = false;
            emit MilestoneStatusUpdated(
                address(this),
                milestone.status,
                milestone.milestoneCID,
                block.timestamp
            );
            return;
        }

        // Update milestone state
        milestone.status = MilestoneStatus.Approved;
        milestone.approved = true;
        unchecked {
            approvedMilestone++;
            numberOfWithdrawal++;
        }

        emit MilestoneStatusUpdated(
            address(this),
            milestone.status,
            milestone.milestoneCID,
            block.timestamp
        );

        // Calculate withdrawal amounts
        uint256 withdrawalAmount;
        uint256 taxAmount;

        if (currentWithdrawals == 1) {
            // Reserve amountDonated/3 as a floor so every remaining donor can still
            // claim their proportional 1/3 refund. Owner takes everything above that.
            uint256 donorReserve = amountDonated / 3;
            withdrawalAmount = currentBalance > donorReserve
                ? currentBalance - donorReserve
                : 0;
            accountedBalance -= withdrawalAmount; // keep accounted balance in sync
        } else {
            // Final withdrawal: Calculate tax on net donations
            // amountDonated already reflects withdrawals, so don't subtract amountRecalledByDonor again
            // (amountRecalledByDonor is only tracked for analytics/events)
            uint256 netDonations = amountDonated;
            taxAmount = netDonations / 100; // 1% tax on net donations
            withdrawalAmount = currentBalance - taxAmount;
            accountedBalance = 0; // entire balance drained
            campaignEnded = true;
            emit CampaignEnded(address(this), block.timestamp);

            if (taxAmount > 0) {
                processWithdrawal(taxAmount, true);
            }
        }

        if (withdrawalAmount > 0) {
            processWithdrawal(withdrawalAmount, false);
        }
    }

    function processWithdrawal(uint256 amount, bool isTaxPayment) internal {
        address recipient = isTaxPayment ? factoryContractAddress : msg.sender;
        (bool success, ) = payable(recipient).call{value: amount}("");
        if (!success) {
            revert WithdrawalFailed(amount);
        }
        if (recipient == msg.sender) {
            emit MilestoneWithdrawn(msg.sender, amount, block.timestamp);
        }
    }

    /// @notice Ends the campaign when duration expires or owner ends early
    /// @dev Can be called by anyone after duration ends, or by owner at any time
    function endCampaign() external {
        if (campaignEnded) {
            revert CampaignAlreadyEnded();
        }

        // Allow anyone to end after duration expires
        if (block.timestamp >= campaignDuration) {
            campaignEnded = true;
            emit CampaignEnded(address(this), block.timestamp);
            return;
        }

        // Allow owner to end early after minimum run time
        if (msg.sender != campaignOwner) revert OnlyOwnerCanEndEarly();
        if (block.timestamp < campaignStartTime + MINIMUM_RUN_TIME)
            revert CampaignMinimumPeriodNotMet();

        campaignEnded = true;
        emit CampaignEnded(address(this), block.timestamp);
    }

    /// @notice Updates voting period (owner only, before campaign ends)
    /// @param newDays New voting period in days
    function setVotingPeriod(
        uint256 newDays
    ) external onlycampaignOwner(msg.sender) {
        if (newDays <= 13 || newDays > 90) revert InvalidVotingPeriod();
        if (campaignEnded) revert VotingPeriodChangeNotAllowed();
        votingPeriodDays = newDays;
    }

    function increaseCampaignPeriod(
        uint256 newPeriod
    ) public onlycampaignOwner(msg.sender) {
        if (newPeriod <= campaignDuration) {
            revert NewDurationSmallerThanPreviousDuration();
        }
        if (newPeriod > absoluteMaxDuration)
            revert ExceedsAbsoluteMaxDuration();
        campaignDuration = newPeriod;
    }

    // View functions
    function contractBalance() public view returns (uint256) {
        return address(this).balance;
    }

    function getFundingDetails()
        public
        view
        returns (address, uint256, uint256)
    {
        return (campaignOwner, campaignDuration, targetAmount);
    }

    function hasVotedOnMilestone(
        address _donorAddress
    ) public view returns (bool) {
        Milestone storage milestone = milestones[milestoneCounter];
        return milestone.hasVoted[_donorAddress];
    }

    function totalVotesOnMilestone() public view returns (uint256, uint256) {
        Milestone storage milestone = milestones[milestoneCounter];
        return (milestone.supportVote, milestone.againstVote);
    }

    function getCampaignStats()
        public
        view
        returns (
            uint256 _amountDonated,
            uint256 _targetAmount,
            uint256 _numberOfDonors,
            uint256 _approvedMilestones,
            bool _ended
        )
    {
        return (
            amountDonated,
            targetAmount,
            numberOfDonors,
            approvedMilestone,
            campaignEnded
        );
    }

    function getWithdrawalTaxRate() public pure returns (uint256) {
        return withdrawalTaxRate;
    }

    function getAccountedBalance() public view returns (uint256) {
        return accountedBalance;
    }

    function getDonorTokensMinted(address donor) public view returns (uint256) {
        return donorTokensMinted[donor];
    }

    /// @notice Returns the EIP-712 domain separator for this campaign clone
    function getDomainSeparator() external view returns (bytes32) {
        return _domainSeparator;
    }

    /// @notice Sweeps ETH sent directly to this contract (not via giveDonationToCause)
    /// to the factory. Such ETH is not tracked in accountedBalance and would
    /// otherwise be permanently stranded.
    function recoverExcessETH() external {
        uint256 excess = address(this).balance - accountedBalance;
        if (excess == 0) return;
        (bool ok, ) = payable(factoryContractAddress).call{value: excess}("");
        if (!ok) revert WithdrawalFailed(excess);
    }

    receive() external payable {}
}

//1::1 =>
