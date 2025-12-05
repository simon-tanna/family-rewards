// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/**
 * @title ITaskManager
 * @notice Interface for task completion orchestration
 */
interface ITaskManager {
    event TaskCompletedAndAllocated(
        uint256 indexed instanceId,
        uint256 indexed rewardId,
        address indexed child,
        uint32 points
    );

    error NotParent();
    error InvalidAddress();
    error TaskNotReady(uint256 instanceId);
    error ChildNotEligibleForReward(address child, uint256 rewardId);
    error RewardNotActive(uint256 rewardId);

    function completeTask(uint256 instanceId, uint256 rewardId) external;

    function getContracts() external view returns (
        address registry,
        address taskNFT,
        address rewardNFT
    );
}
