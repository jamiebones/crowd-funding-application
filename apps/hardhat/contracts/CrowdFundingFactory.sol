// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/proxy/Clones.sol";
import "@openzeppelin/contracts/access/Ownable.sol";
import "./CrowdFundingToken.sol";

/**
 * @title CrowdFundingFactory
 * @dev Factory contract for creating new crowdfunding campaigns
 */
contract CrowdFundingFactory is Ownable {
    event NewCrowdFundingContractCreated(
        address indexed owner,
        address indexed contractAddress,
        string contractDetailsId,
        string indexed title,
        uint8 category,
        uint256 duration,
        uint256 goal
    );
    event FundingFeeUpdated(uint256 oldFee, uint256 newFee);
    event FundsWithdrawn(address indexed owner, uint256 amount);
    event FundsReceived(address indexed from, uint256 amount);

    // Errors
    error FundingForNewContractTooSmall();
    error CreateFundingContractFailed();
    error WithdrawalFailed();
    error InvalidFee();
    error NoFundsToWithdraw();
    error InvalidCategory();
    error InvalidImplementationAddress();
    error InvalidTokenAddress();
    error EmptyContractDetailsId();
    error EmptyTitle();
    error InvalidGoal();
    error InvalidDuration();

    // State variables
    address private immutable CROWDFUNDING_IMPLEMENTATION;
    address[] private deployedCrowdFundingContracts;
    uint256 private fundingFee = 0.000000001 ether;
    CrowdFundingToken public donationToken;

    // Track campaigns by owner
    mapping(address => address[]) public ownerToCampaigns;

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

    constructor(
        address _implementation,
        address _donationTokenAddress
    ) Ownable(msg.sender) {
        if (_implementation == address(0))
            revert InvalidImplementationAddress();
        if (_donationTokenAddress == address(0)) revert InvalidTokenAddress();
        CROWDFUNDING_IMPLEMENTATION = _implementation;
        donationToken = CrowdFundingToken(_donationTokenAddress);
    }

    function createNewCrowdFundingContract(
        string memory _contractDetailsId,
        Category _category,
        string memory _title,
        uint256 _goal,
        uint256 _duration
    ) external payable returns (address) {
        if (bytes(_contractDetailsId).length == 0)
            revert EmptyContractDetailsId();
        if (bytes(_title).length == 0) revert EmptyTitle();
        if (_goal == 0) revert InvalidGoal();
        if (_duration == 0) revert InvalidDuration();

        // Validate category
        if (uint8(_category) > uint8(Category.OTHER)) {
            revert InvalidCategory();
        }

        if (msg.value < fundingFee) {
            revert FundingForNewContractTooSmall();
        }

        address clone = Clones.clone(CROWDFUNDING_IMPLEMENTATION);

        // Move initialization parameters to a separate variable for better readability
        bytes memory initData = abi.encodeWithSignature(
            "initialize(string,string,uint8,uint256,uint256,address,address,address)",
            _contractDetailsId,
            _title,
            uint8(_category),
            _goal,
            _duration,
            address(this),
            address(donationToken),
            msg.sender
        );

        (bool success, ) = clone.call(initData);
        if (!success) {
            revert CreateFundingContractFailed();
        }

        deployedCrowdFundingContracts.push(clone);
        ownerToCampaigns[msg.sender].push(clone);

        donationToken.addCrowdfundingContract(clone);

        emit NewCrowdFundingContractCreated(
            msg.sender,
            clone,
            _contractDetailsId,
            _title,
            uint8(_category),
            _duration,
            _goal
        );

        return clone;
    }

    function setFundingFee(uint256 _newFee) external onlyOwner {
        if (_newFee == 0 || _newFee > 1 ether) revert InvalidFee();
        uint256 oldFee = fundingFee;
        fundingFee = _newFee;
        emit FundingFeeUpdated(oldFee, _newFee);
    }

    function withdrawFunds() external onlyOwner {
        uint256 balance = address(this).balance;
        if (balance == 0) revert NoFundsToWithdraw();

        (bool success, ) = owner().call{value: balance}("");
        if (!success) {
            revert WithdrawalFailed();
        }

        emit FundsWithdrawn(owner(), balance);
    }

    // View functions
    function getDeployedCrowdFundingContracts()
        external
        view
        returns (address[] memory)
    {
        return deployedCrowdFundingContracts;
    }

    function getCampaignsPage(
        uint256 offset,
        uint256 limit
    ) external view returns (address[] memory) {
        uint256 total = deployedCrowdFundingContracts.length;
        if (offset >= total) return new address[](0);
        uint256 end = offset + limit > total ? total : offset + limit;
        uint256 size = end - offset;
        address[] memory result = new address[](size);
        for (uint256 i = 0; i < size; i++) {
            result[i] = deployedCrowdFundingContracts[offset + i];
        }
        return result;
    }

    function getCampaignCount() external view returns (uint256) {
        return deployedCrowdFundingContracts.length;
    }

    function getCampaignsByOwner(
        address _owner
    ) external view returns (address[] memory) {
        return ownerToCampaigns[_owner];
    }

    function getFundingFee() external view returns (uint256) {
        return fundingFee;
    }

    function getBalance() external view returns (uint256) {
        return address(this).balance;
    }

    receive() external payable {
        emit FundsReceived(msg.sender, msg.value);
    }
}
