// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/**
 * @title Errors
 * @notice Shared error definitions for Kids Rewards contracts
 */
library Errors {
    // ============ Access Control ============

    /// @notice Caller is not a parent
    error NotParent();

    /// @notice Caller is not a child
    error NotChild();

    /// @notice Caller is not the TaskManager
    error NotTaskManager();

    /// @notice Caller is not the factory
    error NotFactory();

    // ============ Validation ============

    /// @notice Invalid address (zero or self)
    error InvalidAddress();

    /// @notice Empty string provided where required
    error EmptyString();

    /// @notice Value out of allowed range
    error ValueOutOfRange(uint256 value, uint256 min, uint256 max);

    // ============ State ============

    /// @notice Entity not found
    error NotFound(bytes32 entityType, uint256 id);

    /// @notice Entity already exists
    error AlreadyExists(bytes32 entityType, uint256 id);

    /// @notice Invalid state for operation
    error InvalidState(bytes32 entityType, uint256 id, bytes32 currentState);
}
