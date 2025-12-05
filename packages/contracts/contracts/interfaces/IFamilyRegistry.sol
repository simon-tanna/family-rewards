// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/**
 * @title IFamilyRegistry
 * @notice Interface for managing family membership with multi-sig parent changes
 */
interface IFamilyRegistry {
    // ============ Enums ============

    /// @notice Type of pending parent operation
    enum ProposalType {
        None,
        AddParent,
        RemoveParent
    }

    // ============ Structs ============

    /// @notice A pending parent change proposal
    struct ParentProposal {
        address target;
        ProposalType proposalType;
        address proposer;
        uint64 proposedAt;
        bool executed;
    }

    // ============ Events ============

    event ChildAdded(address indexed child, address indexed addedBy);
    event ChildRemoved(address indexed child, address indexed removedBy);
    event ParentProposalCreated(
        uint256 indexed proposalId,
        address indexed target,
        ProposalType proposalType,
        address indexed proposer
    );
    event ParentProposalExecuted(
        uint256 indexed proposalId,
        address indexed target,
        ProposalType proposalType,
        address indexed approver
    );
    event ParentProposalCancelled(uint256 indexed proposalId);

    // ============ Errors ============

    error NotParent();
    error AlreadyParent(address addr);
    error AlreadyChild(address addr);
    error NotAParent(address addr);
    error NotAChild(address addr);
    error CannotRemoveLastParent();
    error MaxParentsReached(uint256 maximum);
    error MaxChildrenReached(uint256 maximum);
    error ProposalNotFound(uint256 proposalId);
    error ProposalAlreadyExecuted(uint256 proposalId);
    error ProposalExpired(uint256 proposalId);
    error CannotApproveOwnProposal();
    error CannotBeBothParentAndChild(address addr);
    error InvalidAddress();
    error NotProposer(uint256 proposalId);

    // ============ View Functions ============

    function familyName() external view returns (string memory);
    function isParent(address addr) external view returns (bool);
    function isChild(address addr) external view returns (bool);
    function isFamilyMember(address addr) external view returns (bool);
    function getParents() external view returns (address[] memory);
    function getChildren() external view returns (address[] memory);
    function parentCount() external view returns (uint256);
    function childCount() external view returns (uint256);
    function getProposal(
        uint256 proposalId
    ) external view returns (ParentProposal memory);
    function getActiveProposals() external view returns (uint256[] memory);

    // ============ Child Management ============

    function addChild(address child) external;
    function removeChild(address child) external;

    // ============ Parent Management ============

    function proposeAddParent(
        address newParent
    ) external returns (uint256 proposalId);
    function proposeRemoveParent(
        address parent
    ) external returns (uint256 proposalId);
    function approveProposal(uint256 proposalId) external;
    function cancelProposal(uint256 proposalId) external;
}
