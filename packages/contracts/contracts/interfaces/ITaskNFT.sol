// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/**
 * @title ITaskNFT
 * @notice Interface for task templates and task instance NFTs (ERC-1155 trophies)
 */
interface ITaskNFT {
    // ============ Enums ============

    /// @notice Status of a task instance
    enum TaskStatus {
        Active, // Task assigned, waiting for child to sign
        ChildSigned, // Child marked as complete, awaiting parent approval
        Completed, // Parent approved and points allocated
        Cancelled // Task cancelled by parent
    }

    // ============ Structs ============

    /// @notice A task template that can be used to create task instances
    struct TaskTemplate {
        string name;
        string description;
        string imageBase64;
        uint32 points;
        address creator;
        bool cancelled;
    }

    /// @notice An instance of a task assigned to a child
    struct TaskInstance {
        uint256 templateId;
        address child;
        TaskStatus status;
        uint64 createdAt;
        uint64 completedAt;
    }

    // ============ Events ============

    event TemplateCreated(
        uint256 indexed templateId,
        string name,
        uint32 points,
        address indexed creator
    );
    event TemplateCancelled(uint256 indexed templateId, address indexed cancelledBy);
    event TaskMinted(
        uint256 indexed instanceId,
        uint256 indexed templateId,
        address indexed child,
        address mintedBy
    );
    event TaskSignedByChild(uint256 indexed instanceId, address indexed child);
    event TaskCompleted(
        uint256 indexed instanceId,
        address indexed child,
        uint32 points
    );
    event TaskCancelled(uint256 indexed instanceId, address indexed cancelledBy);
    event TaskManagerSet(address indexed taskManager);

    // ============ Errors ============

    error NotParent();
    error NotChild();
    error NotTaskManager();
    error NotFamilyMember();
    error InvalidAddress();
    error EmptyString();
    error InvalidCharacters();
    error InvalidPoints(uint32 points, uint32 min, uint32 max);
    error ImageTooLarge(uint256 size, uint256 max);
    error TemplateNotFound(uint256 templateId);
    error TemplateCancelledError(uint256 templateId);
    error InstanceNotFound(uint256 instanceId);
    error InvalidTaskStatus(uint256 instanceId, TaskStatus current, TaskStatus required);
    error NotAssignedChild(uint256 instanceId, address caller);
    error TaskManagerAlreadySet();

    // ============ View Functions ============

    function getTemplate(uint256 templateId) external view returns (TaskTemplate memory);
    function getInstance(uint256 instanceId) external view returns (TaskInstance memory);
    function getTemplateCount() external view returns (uint256);
    function getInstanceCount() external view returns (uint256);
    function getChildTasks(address child) external view returns (uint256[] memory);
    function getChildActiveTasks(address child) external view returns (uint256[] memory);

    // ============ Template Management ============

    function createTemplate(
        string calldata name,
        string calldata description,
        string calldata imageBase64,
        uint32 points
    ) external returns (uint256 templateId);

    function cancelTemplate(uint256 templateId) external;

    // ============ Task Instance Management ============

    function mintTask(uint256 templateId, address child) external returns (uint256 instanceId);
    function signTaskComplete(uint256 instanceId) external;
    function cancelTask(uint256 instanceId) external;

    // ============ TaskManager Only ============

    function completeTask(uint256 instanceId) external returns (uint32 points, address child);

    // ============ Configuration ============

    function setTaskManager(address taskManager) external;
}
