// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ITaskManagerInitializable} from "../interfaces/ITaskManagerInitializable.sol";
import {ITaskManager} from "../interfaces/ITaskManager.sol";
import {ITaskNFT} from "../interfaces/ITaskNFT.sol";
import {IRewardNFT} from "../interfaces/IRewardNFT.sol";
import {IFamilyRegistry} from "../interfaces/IFamilyRegistry.sol";

/**
 * @title TaskManager
 * @notice Stateless orchestrator for task completion and point allocation
 * @dev Coordinates between TaskNFT and RewardNFT contracts when a parent approves a task
 */
contract TaskManager is ITaskManagerInitializable {
    // ============ State Variables ============

    /// @notice Whether the contract has been initialized
    bool private _initialized;

    /// @notice The family registry for access control
    IFamilyRegistry public registry;

    /// @notice The TaskNFT contract
    ITaskNFT public taskNFT;

    /// @notice The RewardNFT contract
    IRewardNFT public rewardNFT;

    // ============ Constructor ============

    /**
     * @notice Creates a new TaskManager contract
     * @dev For proxy pattern, call initialize() after deployment
     */
    constructor() {
        // Prevent implementation contract from being initialized
        _initialized = true;
    }

    // ============ Initialization ============

    /// @inheritdoc ITaskManagerInitializable
    function initialize(address _registry, address _taskNFT, address _rewardNFT) external override {
        if (_initialized) {
            revert AlreadyInitialized();
        }
        if (_registry == address(0) || _taskNFT == address(0) || _rewardNFT == address(0)) {
            revert InvalidAddress();
        }
        _initialized = true;
        registry = IFamilyRegistry(_registry);
        taskNFT = ITaskNFT(_taskNFT);
        rewardNFT = IRewardNFT(_rewardNFT);
    }

    // ============ Modifiers ============

    /// @notice Ensures caller is a parent in the family
    modifier onlyParent() {
        if (!registry.isParent(msg.sender)) {
            revert NotParent();
        }
        _;
    }

    // ============ External Functions ============

    /**
     * @inheritdoc ITaskManager
     * @dev Workflow:
     *   1. Validate caller is parent
     *   2. Validate task is in ChildSigned status
     *   3. Validate reward is active (not cancelled, not unlocked)
     *   4. Validate child is eligible for reward
     *   5. Call taskNFT.completeTask() to mark complete and get points
     *   6. Call rewardNFT.addPoints() to allocate points toward reward
     *   7. Emit event
     */
    function completeTask(uint256 instanceId, uint256 rewardId) external override onlyParent {
        // Get task instance to validate status
        ITaskNFT.TaskInstance memory instance = taskNFT.getInstance(instanceId);

        // Validate task is in ChildSigned status (ready for parent approval)
        if (instance.status != ITaskNFT.TaskStatus.ChildSigned) {
            revert TaskNotReady(instanceId);
        }

        // Get reward to validate it's active
        IRewardNFT.Reward memory reward = rewardNFT.getReward(rewardId);

        // Validate reward is not cancelled and not already unlocked
        if (reward.cancelled || reward.unlocked) {
            revert RewardNotActive(rewardId);
        }

        // Validate child is eligible for this reward
        address child = instance.child;
        if (!rewardNFT.isChildEligible(rewardId, child)) {
            revert ChildNotEligibleForReward(child, rewardId);
        }

        // Complete the task in TaskNFT - returns points and child address
        (uint32 points, ) = taskNFT.completeTask(instanceId);

        // Allocate points to the reward
        rewardNFT.addPoints(rewardId, child, points);

        // Emit event
        emit TaskCompletedAndAllocated(instanceId, rewardId, child, points);
    }

    /**
     * @inheritdoc ITaskManager
     */
    function getContracts() external view override returns (
        address _registry,
        address _taskNFT,
        address _rewardNFT
    ) {
        return (address(registry), address(taskNFT), address(rewardNFT));
    }
}
