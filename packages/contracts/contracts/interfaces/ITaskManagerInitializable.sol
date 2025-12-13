// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ITaskManager} from "./ITaskManager.sol";

/**
 * @title ITaskManagerInitializable
 * @notice Extension of ITaskManager with initialize function for proxy pattern
 */
interface ITaskManagerInitializable is ITaskManager {
    /// @notice Emitted when already initialized
    error AlreadyInitialized();

    /// @notice Initialize the TaskManager (replaces constructor)
    /// @param registry The FamilyRegistry contract address
    /// @param taskNFT The TaskNFT contract address
    /// @param rewardNFT The RewardNFT contract address
    function initialize(address registry, address taskNFT, address rewardNFT) external;
}
