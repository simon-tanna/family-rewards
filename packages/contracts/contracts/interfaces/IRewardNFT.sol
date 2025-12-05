// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/**
 * @title IRewardNFT
 * @notice Interface for reward NFTs that unlock when children accumulate enough points
 */
interface IRewardNFT {
    // ============ Structs ============

    /// @notice A reward that can be unlocked by accumulating points
    struct Reward {
        string name;
        string description;
        string imageBase64;
        uint32 unlockPoints;
        uint32 currentPoints;
        address creator;
        bool unlocked;
        bool cancelled;
    }

    // ============ Events ============

    event RewardCreated(
        uint256 indexed rewardId,
        string name,
        uint32 unlockPoints,
        address indexed creator,
        address[] eligibleChildren
    );
    event RewardCancelled(uint256 indexed rewardId, address indexed cancelledBy);
    event PointsAdded(
        uint256 indexed rewardId,
        address indexed child,
        uint32 points,
        uint32 totalPoints
    );
    event RewardUnlocked(
        uint256 indexed rewardId,
        uint32 totalPoints,
        address[] recipients
    );
    event TaskManagerSet(address indexed taskManager);

    // ============ Errors ============

    error NotParent();
    error NotTaskManager();
    error InvalidAddress();
    error EmptyString();
    error InvalidCharacters();
    error InvalidUnlockPoints(uint32 points, uint32 min, uint32 max);
    error ImageTooLarge(uint256 size, uint256 max);
    error NoEligibleChildren();
    error TooManyEligibleChildren(uint256 count, uint256 max);
    error ChildNotFamilyMember(address child);
    error RewardNotFound(uint256 rewardId);
    error RewardAlreadyUnlocked(uint256 rewardId);
    error RewardCancelledError(uint256 rewardId);
    error ChildNotEligible(uint256 rewardId, address child);
    error TaskManagerAlreadySet();

    // ============ View Functions ============

    function getReward(uint256 rewardId) external view returns (Reward memory);
    function getRewardCount() external view returns (uint256);
    function getEligibleChildren(uint256 rewardId) external view returns (address[] memory);
    function isChildEligible(uint256 rewardId, address child) external view returns (bool);
    function getChildRewards(address child) external view returns (uint256[] memory);
    function getActiveRewards() external view returns (uint256[] memory);

    // ============ Reward Management ============

    function createReward(
        string calldata name,
        string calldata description,
        string calldata imageBase64,
        uint32 unlockPoints,
        address[] calldata eligibleChildren
    ) external returns (uint256 rewardId);

    function cancelReward(uint256 rewardId) external;

    // ============ TaskManager Only ============

    function addPoints(
        uint256 rewardId,
        address child,
        uint32 points
    ) external;

    // ============ Configuration ============

    function setTaskManager(address taskManager) external;
}
