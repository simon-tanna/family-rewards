// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IFamilyFactory} from "../interfaces/IFamilyFactory.sol";
import {FamilyRegistry} from "./FamilyRegistry.sol";
import {TaskNFT} from "./TaskNFT.sol";
import {RewardNFT} from "./RewardNFT.sol";
import {TaskManager} from "./TaskManager.sol";
import {EnumerableSet} from "@openzeppelin/contracts/utils/structs/EnumerableSet.sol";

/**
 * @title FamilyFactory
 * @notice Factory contract for deploying complete family contract suites
 * @dev Deploys FamilyRegistry, TaskNFT, RewardNFT, and TaskManager in a single transaction
 */
contract FamilyFactory is IFamilyFactory {
    using EnumerableSet for EnumerableSet.UintSet;

    // ============ State Variables ============

    /// @notice Counter for family IDs (starts at 1)
    uint256 private _familyCounter;

    /// @notice Mapping of family ID to deployed contracts
    mapping(uint256 => FamilyContracts) private _families;

    /// @notice Mapping of parent address to their family IDs
    mapping(address => EnumerableSet.UintSet) private _parentFamilies;

    // ============ View Functions ============

    /// @inheritdoc IFamilyFactory
    function getFamilyCount() external view override returns (uint256) {
        return _familyCounter;
    }

    /// @inheritdoc IFamilyFactory
    function getFamily(uint256 familyId) external view override returns (FamilyContracts memory) {
        if (familyId == 0 || familyId > _familyCounter) {
            revert FamilyNotFound(familyId);
        }
        return _families[familyId];
    }

    /// @inheritdoc IFamilyFactory
    function getFamiliesByParent(address parent) external view override returns (uint256[] memory) {
        return _parentFamilies[parent].values();
    }

    // ============ Family Creation ============

    /// @inheritdoc IFamilyFactory
    function createFamily(
        string calldata familyName
    ) external override returns (uint256 familyId, FamilyContracts memory contracts) {
        // Validate input
        if (bytes(familyName).length == 0) {
            revert EmptyFamilyName();
        }

        // Increment family counter
        familyId = ++_familyCounter;

        // Deploy FamilyRegistry with caller as first parent
        FamilyRegistry registry = new FamilyRegistry(familyName, msg.sender);

        // Deploy TaskNFT linked to registry
        TaskNFT taskNFT = new TaskNFT();
        taskNFT.initialize(address(registry));

        // Deploy RewardNFT linked to registry
        RewardNFT rewardNFT = new RewardNFT();
        rewardNFT.initialize(address(registry));

        // Deploy TaskManager linking all contracts
        TaskManager taskManager = new TaskManager(
            address(registry),
            address(taskNFT),
            address(rewardNFT)
        );

        // Configure TaskManager on TaskNFT and RewardNFT
        taskNFT.setTaskManager(address(taskManager));
        rewardNFT.setTaskManager(address(taskManager));

        // Store contract addresses
        contracts = FamilyContracts({
            registry: address(registry),
            taskNFT: address(taskNFT),
            rewardNFT: address(rewardNFT),
            taskManager: address(taskManager)
        });

        _families[familyId] = contracts;
        _parentFamilies[msg.sender].add(familyId);

        emit FamilyCreated(
            familyId,
            familyName,
            msg.sender,
            address(registry),
            address(taskNFT),
            address(rewardNFT),
            address(taskManager)
        );
    }
}
