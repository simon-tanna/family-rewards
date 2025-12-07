// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IRewardNFT} from "./IRewardNFT.sol";

/**
 * @title IRewardNFTInitializable
 * @notice Extension of IRewardNFT with initialize function for proxy pattern
 */
interface IRewardNFTInitializable is IRewardNFT {
    /// @notice Emitted when already initialized
    error AlreadyInitialized();

    /// @notice Initialize the RewardNFT (replaces constructor)
    /// @param registry The FamilyRegistry contract address
    function initialize(address registry) external;
}
