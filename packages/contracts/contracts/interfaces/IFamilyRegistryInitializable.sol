// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IFamilyRegistry} from "./IFamilyRegistry.sol";

/**
 * @title IFamilyRegistryInitializable
 * @notice Extension of IFamilyRegistry with initialize function for proxy pattern
 */
interface IFamilyRegistryInitializable is IFamilyRegistry {
    /// @notice Emitted when already initialized
    error AlreadyInitialized();

    /// @notice Initialize the registry (replaces constructor)
    /// @param familyName The name of the family
    /// @param firstParent The address of the first parent
    function initialize(string calldata familyName, address firstParent) external;
}
