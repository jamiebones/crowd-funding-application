// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/token/ERC20/extensions/ERC20Burnable.sol";
import "@openzeppelin/contracts/access/Ownable.sol";

contract CrowdFundingToken is ERC20, ERC20Burnable, Ownable {
    mapping(address => bool) public crowdfundingContracts;
    bool private factorySet;

    event CrowdfundingContractAdded(address indexed contractAddress);
    event CrowdfundingContractRemoved(address indexed contractAddress);

    // Errors
    error FactoryAlreadySet();
    error InvalidFactoryAddress();
    error InvalidContractAddress();
    error OnlyCrowdfundingContractsCanMint();
    error OnlyCrowdfundingContractsCanBurn();
    error AmountMustBeGreaterThanZero();

    constructor() ERC20("MWG Donation Token", "MWG-DT") Ownable(msg.sender) {}

    // Initially owned by deployer

    function setFactoryAndTransferOwnership(
        address _factoryAddress
    ) external onlyOwner {
        if (factorySet) revert FactoryAlreadySet();
        if (_factoryAddress == address(0)) revert InvalidFactoryAddress();
        factorySet = true;
        crowdfundingContracts[_factoryAddress] = true;
        emit CrowdfundingContractAdded(_factoryAddress);
        _transferOwnership(_factoryAddress);
    }

    function addCrowdfundingContract(address _contract) external onlyOwner {
        if (_contract == address(0)) revert InvalidContractAddress();
        crowdfundingContracts[_contract] = true;
        emit CrowdfundingContractAdded(_contract);
    }

    function removeCrowdfundingContract(address _contract) external onlyOwner {
        crowdfundingContracts[_contract] = false;
        emit CrowdfundingContractRemoved(_contract);
    }

    function mint(address to, uint256 amount) external {
        if (!crowdfundingContracts[msg.sender])
            revert OnlyCrowdfundingContractsCanMint();
        if (amount == 0) revert AmountMustBeGreaterThanZero();
        _mint(to, amount);
    }

    function burnTokens(uint256 amount, address from) external {
        if (!crowdfundingContracts[msg.sender])
            revert OnlyCrowdfundingContractsCanBurn();
        if (amount == 0) revert AmountMustBeGreaterThanZero();
        _burn(from, amount);
    }
}
