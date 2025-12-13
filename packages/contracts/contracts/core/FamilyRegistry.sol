// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IFamilyRegistryInitializable} from "../interfaces/IFamilyRegistryInitializable.sol";
import {IFamilyRegistry} from "../interfaces/IFamilyRegistry.sol";
import {Constants} from "../libraries/Constants.sol";
import {EnumerableSet} from "@openzeppelin/contracts/utils/structs/EnumerableSet.sol";

/**
 * @title FamilyRegistry
 * @notice Manages family membership with multi-sig parent changes
 * @dev Uses 2-of-N approval for parent changes when multiple parents exist
 */
contract FamilyRegistry is IFamilyRegistryInitializable {
    using EnumerableSet for EnumerableSet.AddressSet;
    using EnumerableSet for EnumerableSet.UintSet;

    // ============ State Variables ============

    /// @notice Whether the contract has been initialized
    bool private _initialized;

    /// @notice The name of this family
    string public override familyName;

    /// @notice Set of parent addresses
    EnumerableSet.AddressSet private _parents;

    /// @notice Set of child addresses
    EnumerableSet.AddressSet private _children;

    /// @notice Counter for proposal IDs (starts at 1)
    uint256 private _proposalCounter;

    /// @notice Mapping of proposal ID to proposal data
    mapping(uint256 => ParentProposal) private _proposals;

    /// @notice Set of active proposal IDs
    EnumerableSet.UintSet private _activeProposalIds;

    // ============ Modifiers ============

    /// @notice Restricts function access to parents only
    modifier onlyParent() {
        if (!_parents.contains(msg.sender)) {
            revert NotParent();
        }
        _;
    }

    // ============ Constructor ============

    /**
     * @notice Creates a new family registry
     * @param _familyName The name of the family (empty string for proxy pattern)
     * @param _firstParent The address of the first parent (zero address for proxy pattern)
     * @dev Pass empty string and zero address for proxy pattern, then call initialize()
     */
    constructor(string memory _familyName, address _firstParent) {
        // Support both direct deployment and proxy pattern
        if (bytes(_familyName).length > 0 || _firstParent != address(0)) {
            if (_firstParent == address(0)) {
                revert InvalidAddress();
            }
            familyName = _familyName;
            _parents.add(_firstParent);
        }
        // Always set _initialized to prevent implementation contract from being initialized
        _initialized = true;
    }

    // ============ Initialization ============

    /// @inheritdoc IFamilyRegistryInitializable
    function initialize(string calldata _familyName, address _firstParent) external override {
        if (_initialized) {
            revert AlreadyInitialized();
        }
        if (_firstParent == address(0)) {
            revert InvalidAddress();
        }
        _initialized = true;
        familyName = _familyName;
        _parents.add(_firstParent);
    }

    // ============ View Functions ============

    /// @inheritdoc IFamilyRegistry
    function isParent(address addr) external view override returns (bool) {
        return _parents.contains(addr);
    }

    /// @inheritdoc IFamilyRegistry
    function isChild(address addr) external view override returns (bool) {
        return _children.contains(addr);
    }

    /// @inheritdoc IFamilyRegistry
    function isFamilyMember(address addr) external view override returns (bool) {
        return _parents.contains(addr) || _children.contains(addr);
    }

    /// @inheritdoc IFamilyRegistry
    function getParents() external view override returns (address[] memory) {
        return _parents.values();
    }

    /// @inheritdoc IFamilyRegistry
    function getChildren() external view override returns (address[] memory) {
        return _children.values();
    }

    /// @inheritdoc IFamilyRegistry
    function parentCount() external view override returns (uint256) {
        return _parents.length();
    }

    /// @inheritdoc IFamilyRegistry
    function childCount() external view override returns (uint256) {
        return _children.length();
    }

    /// @inheritdoc IFamilyRegistry
    function getProposal(
        uint256 proposalId
    ) external view override returns (ParentProposal memory) {
        return _proposals[proposalId];
    }

    /// @inheritdoc IFamilyRegistry
    function getActiveProposals()
        external
        view
        override
        returns (uint256[] memory)
    {
        return _activeProposalIds.values();
    }

    // ============ Child Management ============

    /// @inheritdoc IFamilyRegistry
    function addChild(address child) external override onlyParent {
        if (child == address(0)) {
            revert InvalidAddress();
        }
        if (_children.contains(child)) {
            revert AlreadyChild(child);
        }
        if (_parents.contains(child)) {
            revert CannotBeBothParentAndChild(child);
        }
        if (_children.length() >= Constants.MAX_CHILDREN) {
            revert MaxChildrenReached(Constants.MAX_CHILDREN);
        }

        _children.add(child);
        emit ChildAdded(child, msg.sender);
    }

    /// @inheritdoc IFamilyRegistry
    function removeChild(address child) external override onlyParent {
        if (!_children.contains(child)) {
            revert NotAChild(child);
        }

        _children.remove(child);
        emit ChildRemoved(child, msg.sender);
    }

    // ============ Parent Management ============

    /// @inheritdoc IFamilyRegistry
    function proposeAddParent(
        address newParent
    ) external override onlyParent returns (uint256 proposalId) {
        if (newParent == address(0)) {
            revert InvalidAddress();
        }
        if (_parents.contains(newParent)) {
            revert AlreadyParent(newParent);
        }
        if (_children.contains(newParent)) {
            revert CannotBeBothParentAndChild(newParent);
        }
        if (_parents.length() >= Constants.MAX_PARENTS) {
            revert MaxParentsReached(Constants.MAX_PARENTS);
        }

        // Single parent case: immediately add
        if (_parents.length() == 1) {
            _parents.add(newParent);
            emit ParentProposalExecuted(0, newParent, ProposalType.AddParent, msg.sender);
            return 0;
        }

        // Multiple parents: create proposal requiring 2-of-N approval
        proposalId = _createProposal(newParent, ProposalType.AddParent);
    }

    /// @inheritdoc IFamilyRegistry
    function proposeRemoveParent(
        address parent
    ) external override onlyParent returns (uint256 proposalId) {
        if (!_parents.contains(parent)) {
            revert NotAParent(parent);
        }
        // Prevent removing if it would leave no parents
        if (_parents.length() <= 1) {
            revert CannotRemoveLastParent();
        }

        proposalId = _createProposal(parent, ProposalType.RemoveParent);
    }

    /// @inheritdoc IFamilyRegistry
    function approveProposal(uint256 proposalId) external override onlyParent {
        ParentProposal storage proposal = _proposals[proposalId];

        // Validate proposal exists
        if (proposal.proposalType == ProposalType.None) {
            revert ProposalNotFound(proposalId);
        }
        if (proposal.executed) {
            revert ProposalAlreadyExecuted(proposalId);
        }
        // Lazy expiry check
        if (block.timestamp > proposal.proposedAt + Constants.PROPOSAL_EXPIRY) {
            // Mark as expired and remove from active
            _activeProposalIds.remove(proposalId);
            revert ProposalExpired(proposalId);
        }
        // Proposer cannot approve their own proposal
        if (proposal.proposer == msg.sender) {
            revert CannotApproveOwnProposal();
        }

        // Execute the proposal
        proposal.executed = true;
        _activeProposalIds.remove(proposalId);

        if (proposal.proposalType == ProposalType.AddParent) {
            _parents.add(proposal.target);
        } else if (proposal.proposalType == ProposalType.RemoveParent) {
            // Double-check we're not removing the last parent
            if (_parents.length() <= 1) {
                revert CannotRemoveLastParent();
            }
            _parents.remove(proposal.target);
        }

        emit ParentProposalExecuted(
            proposalId,
            proposal.target,
            proposal.proposalType,
            msg.sender
        );
    }

    /// @inheritdoc IFamilyRegistry
    function cancelProposal(uint256 proposalId) external override onlyParent {
        ParentProposal storage proposal = _proposals[proposalId];

        if (proposal.proposalType == ProposalType.None) {
            revert ProposalNotFound(proposalId);
        }
        if (proposal.executed) {
            revert ProposalAlreadyExecuted(proposalId);
        }
        // Only the proposer can cancel
        if (proposal.proposer != msg.sender) {
            revert NotProposer(proposalId);
        }

        proposal.executed = true;
        _activeProposalIds.remove(proposalId);

        emit ParentProposalCancelled(proposalId);
    }

    // ============ Internal Functions ============

    /**
     * @notice Creates a new proposal
     * @param target The target address of the proposal
     * @param proposalType The type of proposal
     * @return proposalId The ID of the created proposal
     */
    function _createProposal(
        address target,
        ProposalType proposalType
    ) internal returns (uint256 proposalId) {
        proposalId = ++_proposalCounter;

        _proposals[proposalId] = ParentProposal({
            target: target,
            proposalType: proposalType,
            proposer: msg.sender,
            proposedAt: uint64(block.timestamp),
            executed: false
        });

        _activeProposalIds.add(proposalId);

        emit ParentProposalCreated(proposalId, target, proposalType, msg.sender);
    }
}
