// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IFamilyFactory} from "../interfaces/IFamilyFactory.sol";
import {IFamilyRegistryInitializable} from "../interfaces/IFamilyRegistryInitializable.sol";
import {ITaskNFTInitializable} from "../interfaces/ITaskNFTInitializable.sol";
import {IRewardNFTInitializable} from "../interfaces/IRewardNFTInitializable.sol";
import {ITaskManagerInitializable} from "../interfaces/ITaskManagerInitializable.sol";
import {FamilyRegistry} from "./FamilyRegistry.sol";
import {TaskNFT} from "./TaskNFT.sol";
import {RewardNFT} from "./RewardNFT.sol";
import {TaskManager} from "./TaskManager.sol";
import {Clones} from "@openzeppelin/contracts/proxy/Clones.sol";
import {EnumerableSet} from "@openzeppelin/contracts/utils/structs/EnumerableSet.sol";

/**
 * @title FamilyFactory
 * @notice Factory contract for deploying complete family contract suites using EIP-1167 minimal proxies
 * @dev Deploys implementation contracts once in constructor, then clones them for each family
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

    /// @notice Implementation contracts for cloning
    ImplementationContracts private _implementations;

    // ============ Constructor ============

    /**
     * @notice Deploy implementation contracts once for all families
     * @dev These implementations are cloned for each family to save gas and reduce contract size
     */
    constructor() {
        // Deploy implementation contracts
        // FamilyRegistry: pass empty string and zero address for proxy pattern
        _implementations.registry = address(new FamilyRegistry("", address(0)));
        _implementations.taskNFT = address(new TaskNFT());
        _implementations.rewardNFT = address(new RewardNFT());
        _implementations.taskManager = address(new TaskManager());
    }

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

    /// @inheritdoc IFamilyFactory
    function getImplementations() external view override returns (ImplementationContracts memory) {
        return _implementations;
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

        // Clone implementation contracts
        address registryClone = Clones.clone(_implementations.registry);
        address taskNFTClone = Clones.clone(_implementations.taskNFT);
        address rewardNFTClone = Clones.clone(_implementations.rewardNFT);
        address taskManagerClone = Clones.clone(_implementations.taskManager);

        // Initialize FamilyRegistry with caller as first parent
        IFamilyRegistryInitializable(registryClone).initialize(familyName, msg.sender);

        // Initialize TaskNFT linked to registry
        ITaskNFTInitializable(taskNFTClone).initialize(registryClone);

        // Initialize RewardNFT linked to registry
        IRewardNFTInitializable(rewardNFTClone).initialize(registryClone);

        // Initialize TaskManager with all contract addresses
        ITaskManagerInitializable(taskManagerClone).initialize(
            registryClone,
            taskNFTClone,
            rewardNFTClone
        );

        // Configure TaskManager on TaskNFT and RewardNFT
        ITaskNFTInitializable(taskNFTClone).setTaskManager(taskManagerClone);
        IRewardNFTInitializable(rewardNFTClone).setTaskManager(taskManagerClone);

        // Store contract addresses
        contracts = FamilyContracts({
            registry: registryClone,
            taskNFT: taskNFTClone,
            rewardNFT: rewardNFTClone,
            taskManager: taskManagerClone
        });

        _families[familyId] = contracts;
        _parentFamilies[msg.sender].add(familyId);

        emit FamilyCreated(
            familyId,
            familyName,
            msg.sender,
            registryClone,
            taskNFTClone,
            rewardNFTClone,
            taskManagerClone
        );
    }
}
