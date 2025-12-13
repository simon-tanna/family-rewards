// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/**
 * @title IFamilyFactory
 * @notice Interface for deploying complete family contract suites
 */
interface IFamilyFactory {
    // ============ Structs ============

    /// @notice Addresses of all contracts deployed for a family
    struct FamilyContracts {
        address registry;
        address taskNFT;
        address rewardNFT;
        address taskManager;
    }

    /// @notice Addresses of implementation contracts used for cloning
    struct ImplementationContracts {
        address registry;
        address taskNFT;
        address rewardNFT;
        address taskManager;
    }

    // ============ Events ============

    /// @notice Emitted when a new family suite is created
    event FamilyCreated(
        uint256 indexed familyId,
        string familyName,
        address indexed parent,
        address registry,
        address taskNFT,
        address rewardNFT,
        address taskManager
    );

    // ============ Errors ============

    error EmptyFamilyName();
    error InvalidAddress();
    error FamilyNotFound(uint256 familyId);

    // ============ View Functions ============

    /// @notice Get the total number of families created
    function getFamilyCount() external view returns (uint256);

    /// @notice Get the contract addresses for a specific family
    /// @param familyId The ID of the family (1-indexed)
    function getFamily(uint256 familyId) external view returns (FamilyContracts memory);

    /// @notice Get all families created by a specific parent
    /// @param parent The address of the parent
    function getFamiliesByParent(address parent) external view returns (uint256[] memory);

    /// @notice Get the implementation contract addresses
    function getImplementations() external view returns (ImplementationContracts memory);

    // ============ Family Creation ============

    /// @notice Create a new family with all associated contracts
    /// @param familyName The name of the family
    /// @return familyId The ID of the created family
    /// @return contracts The addresses of all deployed contracts
    function createFamily(
        string calldata familyName
    ) external returns (uint256 familyId, FamilyContracts memory contracts);
}
