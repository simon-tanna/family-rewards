// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ERC1155} from "@openzeppelin/contracts/token/ERC1155/ERC1155.sol";
import {EnumerableSet} from "@openzeppelin/contracts/utils/structs/EnumerableSet.sol";
import {IRewardNFTInitializable} from "../interfaces/IRewardNFTInitializable.sol";
import {IFamilyRegistry} from "../interfaces/IFamilyRegistry.sol";
import {Constants} from "../libraries/Constants.sol";
import {MetadataBuilder} from "../libraries/MetadataBuilder.sol";

/**
 * @title RewardNFT
 * @notice ERC-1155 contract for rewards that unlock when points threshold is reached
 * @dev Rewards are created by parents and auto-mint to eligible children when unlocked
 */
contract RewardNFT is ERC1155, IRewardNFTInitializable {
    using EnumerableSet for EnumerableSet.AddressSet;
    using EnumerableSet for EnumerableSet.UintSet;

    // ============ State Variables ============

    /// @notice Whether the contract has been initialized
    bool private _initialized;

    /// @notice The family registry contract
    IFamilyRegistry public registry;

    /// @notice The task manager contract address (only this can add points)
    address public taskManager;

    /// @notice Counter for reward IDs (starts at 1)
    uint256 private _rewardCounter;

    /// @notice Mapping from reward ID to reward data
    mapping(uint256 => Reward) private _rewards;

    /// @notice Mapping from reward ID to set of eligible children
    mapping(uint256 => EnumerableSet.AddressSet) private _eligibleChildren;

    /// @notice Mapping from child address to set of reward IDs they are eligible for
    mapping(address => EnumerableSet.UintSet) private _childRewards;

    /// @notice Set of active reward IDs (not cancelled, not unlocked)
    EnumerableSet.UintSet private _activeRewards;

    // ============ Modifiers ============

    /// @notice Ensures caller is a parent in the family registry
    modifier onlyParent() {
        if (!registry.isParent(msg.sender)) {
            revert NotParent();
        }
        _;
    }

    /// @notice Ensures caller is the task manager
    modifier onlyTaskManager() {
        if (msg.sender != taskManager) {
            revert NotTaskManager();
        }
        _;
    }

    // ============ Constructor ============

    /**
     * @notice Creates a new RewardNFT contract
     * @dev Pass zero address for proxy pattern, then call initialize()
     */
    constructor() ERC1155("") {
        // Prevent implementation contract from being initialized
        _initialized = true;
    }

    // ============ Initialization ============

    /// @inheritdoc IRewardNFTInitializable
    function initialize(address _registry) external override {
        if (_initialized) {
            revert AlreadyInitialized();
        }
        if (_registry == address(0)) {
            revert InvalidAddress();
        }
        _initialized = true;
        registry = IFamilyRegistry(_registry);
    }

    // ============ View Functions ============

    /**
     * @notice Gets a reward by ID
     * @param rewardId The reward ID
     * @return The Reward struct
     */
    function getReward(
        uint256 rewardId
    ) external view override returns (Reward memory) {
        if (rewardId == 0 || rewardId > _rewardCounter) {
            revert RewardNotFound(rewardId);
        }
        return _rewards[rewardId];
    }

    /**
     * @notice Gets the total number of rewards created
     * @return The reward count
     */
    function getRewardCount() external view override returns (uint256) {
        return _rewardCounter;
    }

    /**
     * @notice Gets eligible children for a reward
     * @param rewardId The reward ID
     * @return Array of eligible child addresses
     */
    function getEligibleChildren(
        uint256 rewardId
    ) external view override returns (address[] memory) {
        if (rewardId == 0 || rewardId > _rewardCounter) {
            revert RewardNotFound(rewardId);
        }
        return _eligibleChildren[rewardId].values();
    }

    /**
     * @notice Checks if a child is eligible for a reward
     * @param rewardId The reward ID
     * @param child The child address
     * @return True if child is eligible
     */
    function isChildEligible(
        uint256 rewardId,
        address child
    ) external view override returns (bool) {
        if (rewardId == 0 || rewardId > _rewardCounter) {
            revert RewardNotFound(rewardId);
        }
        return _eligibleChildren[rewardId].contains(child);
    }

    /**
     * @notice Gets all reward IDs a child is eligible for
     * @param child The child address
     * @return Array of reward IDs
     */
    function getChildRewards(
        address child
    ) external view override returns (uint256[] memory) {
        return _childRewards[child].values();
    }

    /**
     * @notice Gets all active reward IDs (not cancelled, not unlocked)
     * @return Array of active reward IDs
     */
    function getActiveRewards()
        external
        view
        override
        returns (uint256[] memory)
    {
        return _activeRewards.values();
    }

    /**
     * @notice Returns the URI for a token
     * @param tokenId The token ID (same as reward ID)
     * @return The token URI as a data URI with JSON metadata
     */
    function uri(uint256 tokenId) public view override returns (string memory) {
        if (tokenId == 0 || tokenId > _rewardCounter) {
            revert RewardNotFound(tokenId);
        }
        Reward storage reward = _rewards[tokenId];
        return
            MetadataBuilder.buildTokenURI(
                reward.name,
                reward.description,
                reward.imageBase64
            );
    }

    // ============ Reward Management ============

    /**
     * @notice Creates a new reward
     * @param name The reward name
     * @param description The reward description
     * @param imageBase64 Base64-encoded image data
     * @param unlockPoints Points required to unlock
     * @param eligibleChildrenAddrs Array of eligible child addresses
     * @return rewardId The ID of the created reward
     */
    function createReward(
        string calldata name,
        string calldata description,
        string calldata imageBase64,
        uint32 unlockPoints,
        address[] calldata eligibleChildrenAddrs
    ) external override onlyParent returns (uint256 rewardId) {
        // Validate inputs
        if (bytes(name).length == 0) {
            revert EmptyString();
        }
        // Validate no control characters in user-provided strings
        if (
            !MetadataBuilder.hasNoControlCharacters(name) ||
            !MetadataBuilder.hasNoControlCharacters(description) ||
            !MetadataBuilder.hasNoControlCharacters(imageBase64)
        ) {
            revert InvalidCharacters();
        }
        if (
            unlockPoints < Constants.MIN_UNLOCK_POINTS ||
            unlockPoints > Constants.MAX_UNLOCK_POINTS
        ) {
            revert InvalidUnlockPoints(
                unlockPoints,
                Constants.MIN_UNLOCK_POINTS,
                Constants.MAX_UNLOCK_POINTS
            );
        }
        if (bytes(imageBase64).length > Constants.MAX_IMAGE_SIZE) {
            revert ImageTooLarge(
                bytes(imageBase64).length,
                Constants.MAX_IMAGE_SIZE
            );
        }
        if (eligibleChildrenAddrs.length == 0) {
            revert NoEligibleChildren();
        }
        if (eligibleChildrenAddrs.length > Constants.MAX_ELIGIBLE_CHILDREN) {
            revert TooManyEligibleChildren(
                eligibleChildrenAddrs.length,
                Constants.MAX_ELIGIBLE_CHILDREN
            );
        }

        // Validate all eligible children are family members
        for (uint256 i = 0; i < eligibleChildrenAddrs.length; i++) {
            if (!registry.isChild(eligibleChildrenAddrs[i])) {
                revert ChildNotFamilyMember(eligibleChildrenAddrs[i]);
            }
        }

        // Increment counter and create reward
        unchecked {
            rewardId = ++_rewardCounter;
        }

        // Store reward data
        _rewards[rewardId] = Reward({
            name: name,
            description: description,
            imageBase64: imageBase64,
            unlockPoints: unlockPoints,
            currentPoints: 0,
            creator: msg.sender,
            unlocked: false,
            cancelled: false
        });

        // Store eligible children
        for (uint256 i = 0; i < eligibleChildrenAddrs.length; i++) {
            _eligibleChildren[rewardId].add(eligibleChildrenAddrs[i]);
            _childRewards[eligibleChildrenAddrs[i]].add(rewardId);
        }

        // Add to active rewards
        _activeRewards.add(rewardId);

        emit RewardCreated(
            rewardId,
            name,
            unlockPoints,
            msg.sender,
            eligibleChildrenAddrs
        );
    }

    /**
     * @notice Cancels a reward
     * @param rewardId The reward ID to cancel
     */
    function cancelReward(uint256 rewardId) external override onlyParent {
        if (rewardId == 0 || rewardId > _rewardCounter) {
            revert RewardNotFound(rewardId);
        }

        Reward storage reward = _rewards[rewardId];

        if (reward.unlocked) {
            revert RewardAlreadyUnlocked(rewardId);
        }
        if (reward.cancelled) {
            revert RewardCancelledError(rewardId);
        }

        // Mark as cancelled
        reward.cancelled = true;

        // Remove from active rewards
        _activeRewards.remove(rewardId);

        emit RewardCancelled(rewardId, msg.sender);
    }

    // ============ TaskManager Only ============

    /**
     * @notice Adds points to a reward for a child (TaskManager only)
     * @param rewardId The reward ID
     * @param child The child address
     * @param points The points to add
     */
    function addPoints(
        uint256 rewardId,
        address child,
        uint32 points
    ) external override onlyTaskManager {
        if (rewardId == 0 || rewardId > _rewardCounter) {
            revert RewardNotFound(rewardId);
        }

        Reward storage reward = _rewards[rewardId];

        if (reward.unlocked) {
            revert RewardAlreadyUnlocked(rewardId);
        }
        if (reward.cancelled) {
            revert RewardCancelledError(rewardId);
        }
        if (!_eligibleChildren[rewardId].contains(child)) {
            revert ChildNotEligible(rewardId, child);
        }

        // Update points (checks-effects)
        reward.currentPoints += points;

        emit PointsAdded(rewardId, child, points, reward.currentPoints);

        // Check if threshold reached for auto-unlock
        if (reward.currentPoints >= reward.unlockPoints) {
            _unlockReward(rewardId, reward);
        }
    }

    // ============ Configuration ============

    /**
     * @notice Sets the TaskManager contract address (can only be called once during initialization)
     * @param _taskManager The TaskManager address
     */
    function setTaskManager(address _taskManager) external override {
        // Only allow initial setup (when not yet set)
        if (taskManager != address(0)) {
            revert TaskManagerAlreadySet();
        }
        if (_taskManager == address(0)) {
            revert InvalidAddress();
        }
        taskManager = _taskManager;
        emit TaskManagerSet(_taskManager);
    }

    // ============ Internal Functions ============

    /**
     * @notice Unlocks a reward and mints NFTs to all eligible children and creator
     * @param rewardId The reward ID
     * @param reward The reward storage reference
     */
    function _unlockReward(uint256 rewardId, Reward storage reward) internal {
        // Mark as unlocked
        reward.unlocked = true;

        // Remove from active rewards
        _activeRewards.remove(rewardId);

        // Build recipients array: all eligible children + creator
        address[] memory eligibleChildrenArr = _eligibleChildren[rewardId]
            .values();
        uint256 numChildren = eligibleChildrenArr.length;
        address[] memory recipients = new address[](numChildren + 1);

        for (uint256 i = 0; i < numChildren; i++) {
            recipients[i] = eligibleChildrenArr[i];
        }
        recipients[numChildren] = reward.creator;

        // Mint NFT to all recipients
        for (uint256 i = 0; i < recipients.length; i++) {
            _mint(recipients[i], rewardId, 1, "");
        }

        emit RewardUnlocked(rewardId, reward.currentPoints, recipients);
    }
}
