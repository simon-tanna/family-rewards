// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/**
 * @title Constants
 * @notice Shared constants for Kids Rewards contracts
 */
library Constants {
    // ============ Family Limits ============

    /// @notice Maximum number of parents per family
    uint256 constant MAX_PARENTS = 5;

    /// @notice Maximum number of children per family
    uint256 constant MAX_CHILDREN = 20;

    /// @notice Proposal expiry time (7 days)
    uint256 constant PROPOSAL_EXPIRY = 7 days;

    // ============ Points Limits ============

    /// @notice Minimum points per task
    uint32 constant MIN_TASK_POINTS = 1;

    /// @notice Maximum points per task
    uint32 constant MAX_TASK_POINTS = 10_000;

    /// @notice Minimum unlock points for rewards
    uint32 constant MIN_UNLOCK_POINTS = 1;

    /// @notice Maximum unlock points for rewards
    uint32 constant MAX_UNLOCK_POINTS = 1_000_000;

    // ============ Image Limits ============

    /// @notice Maximum base64 image size (32 KB)
    uint256 constant MAX_IMAGE_SIZE = 32_768;

    /// @notice Maximum eligible children per reward
    uint256 constant MAX_ELIGIBLE_CHILDREN = 20;

    // ============ Fee Limits ============

    /// @notice Maximum creation fee (0.1 ETH)
    uint96 constant MAX_CREATION_FEE = 0.1 ether;
}
