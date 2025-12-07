// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ITaskNFT} from "./ITaskNFT.sol";

/**
 * @title ITaskNFTInitializable
 * @notice Extension of ITaskNFT with initialize function for proxy pattern
 */
interface ITaskNFTInitializable is ITaskNFT {
    /// @notice Emitted when already initialized
    error AlreadyInitialized();

    /// @notice Initialize the TaskNFT (replaces constructor)
    /// @param registry The FamilyRegistry contract address
    function initialize(address registry) external;
}
