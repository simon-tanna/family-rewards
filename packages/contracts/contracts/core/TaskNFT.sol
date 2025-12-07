// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ERC1155} from "@openzeppelin/contracts/token/ERC1155/ERC1155.sol";
import {EnumerableSet} from "@openzeppelin/contracts/utils/structs/EnumerableSet.sol";
import {ITaskNFTInitializable} from "../interfaces/ITaskNFTInitializable.sol";
import {IFamilyRegistry} from "../interfaces/IFamilyRegistry.sol";
import {Constants} from "../libraries/Constants.sol";
import {MetadataBuilder} from "../libraries/MetadataBuilder.sol";

/**
 * @title TaskNFT
 * @notice ERC-1155 contract for task templates and task instance NFTs (trophies)
 * @dev Task templates define reusable task definitions. Task instances are assignments
 *      to children. Completed tasks mint an NFT trophy to the child.
 */
contract TaskNFT is ERC1155, ITaskNFTInitializable {
    using EnumerableSet for EnumerableSet.UintSet;

    // ============ State Variables ============

    /// @notice Whether the contract has been initialized
    bool private _initialized;

    /// @notice The family registry for access control
    IFamilyRegistry public registry;

    /// @notice The TaskManager contract authorized to complete tasks
    address public taskManager;

    /// @notice Mapping of template ID to template data
    mapping(uint256 => TaskTemplate) private _templates;

    /// @notice Mapping of instance ID to instance data
    mapping(uint256 => TaskInstance) private _instances;

    /// @notice Counter for template IDs (starts at 1)
    uint256 private _templateCounter;

    /// @notice Counter for instance IDs (starts at 1)
    uint256 private _instanceCounter;

    /// @notice Mapping of child address to their task instance IDs
    mapping(address => EnumerableSet.UintSet) private _childTasks;

    // ============ Modifiers ============

    /// @notice Ensures caller is a parent in the family
    modifier onlyParent() {
        if (!registry.isParent(msg.sender)) {
            revert NotParent();
        }
        _;
    }

    /// @notice Ensures caller is the TaskManager
    modifier onlyTaskManager() {
        if (msg.sender != taskManager) {
            revert NotTaskManager();
        }
        _;
    }

    // ============ Constructor ============

    /**
     * @notice Creates a new TaskNFT contract
     * @dev Pass zero address for proxy pattern, then call initialize()
     */
    constructor() ERC1155("") {
        // Prevent implementation contract from being initialized
        _initialized = true;
    }

    // ============ Initialization ============

    /// @inheritdoc ITaskNFTInitializable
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
     * @notice Returns the metadata URI for a token
     * @param tokenId The token ID (same as instance ID)
     * @return The data URI containing JSON metadata
     */
    function uri(uint256 tokenId) public view override returns (string memory) {
        TaskInstance storage instance = _instances[tokenId];
        if (instance.templateId == 0) {
            return "";
        }

        TaskTemplate storage template = _templates[instance.templateId];

        return MetadataBuilder.buildTokenURI(
            template.name,
            template.description,
            template.imageBase64
        );
    }

    /**
     * @notice Gets a task template by ID
     * @param templateId The template ID
     * @return The TaskTemplate struct
     */
    function getTemplate(uint256 templateId) external view override returns (TaskTemplate memory) {
        return _templates[templateId];
    }

    /**
     * @notice Gets a task instance by ID
     * @param instanceId The instance ID
     * @return The TaskInstance struct
     */
    function getInstance(uint256 instanceId) external view override returns (TaskInstance memory) {
        return _instances[instanceId];
    }

    /**
     * @notice Gets the total number of templates created
     * @return The template count
     */
    function getTemplateCount() external view override returns (uint256) {
        return _templateCounter;
    }

    /**
     * @notice Gets the total number of task instances created
     * @return The instance count
     */
    function getInstanceCount() external view override returns (uint256) {
        return _instanceCounter;
    }

    /**
     * @notice Gets all task instance IDs assigned to a child
     * @param child The child address
     * @return Array of instance IDs
     */
    function getChildTasks(address child) external view override returns (uint256[] memory) {
        return _childTasks[child].values();
    }

    /**
     * @notice Gets only active (Active or ChildSigned) task instance IDs for a child
     * @param child The child address
     * @return Array of active instance IDs
     */
    function getChildActiveTasks(address child) external view override returns (uint256[] memory) {
        uint256[] memory allTasks = _childTasks[child].values();
        uint256 activeCount = 0;

        // First pass: count active tasks
        for (uint256 i = 0; i < allTasks.length; i++) {
            TaskStatus status = _instances[allTasks[i]].status;
            if (status == TaskStatus.Active || status == TaskStatus.ChildSigned) {
                activeCount++;
            }
        }

        // Second pass: populate result array
        uint256[] memory activeTasks = new uint256[](activeCount);
        uint256 index = 0;
        for (uint256 i = 0; i < allTasks.length; i++) {
            TaskStatus status = _instances[allTasks[i]].status;
            if (status == TaskStatus.Active || status == TaskStatus.ChildSigned) {
                activeTasks[index] = allTasks[i];
                index++;
            }
        }

        return activeTasks;
    }

    // ============ Template Management ============

    /**
     * @notice Creates a new task template
     * @param name The task name (cannot be empty)
     * @param description The task description
     * @param imageBase64 Base64-encoded image data
     * @param points Points awarded for completing this task (1-10000)
     * @return templateId The ID of the created template
     */
    function createTemplate(
        string calldata name,
        string calldata description,
        string calldata imageBase64,
        uint32 points
    ) external override onlyParent returns (uint256 templateId) {
        // Validate name is not empty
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

        // Validate points are within range
        if (points < Constants.MIN_TASK_POINTS || points > Constants.MAX_TASK_POINTS) {
            revert InvalidPoints(points, Constants.MIN_TASK_POINTS, Constants.MAX_TASK_POINTS);
        }

        // Validate image size
        if (bytes(imageBase64).length > Constants.MAX_IMAGE_SIZE) {
            revert ImageTooLarge(bytes(imageBase64).length, Constants.MAX_IMAGE_SIZE);
        }

        // Increment counter (starts at 1)
        _templateCounter++;
        templateId = _templateCounter;

        // Store template
        _templates[templateId] = TaskTemplate({
            name: name,
            description: description,
            imageBase64: imageBase64,
            points: points,
            creator: msg.sender,
            cancelled: false
        });

        emit TemplateCreated(templateId, name, points, msg.sender);
    }

    /**
     * @notice Cancels a task template
     * @param templateId The template ID to cancel
     */
    function cancelTemplate(uint256 templateId) external override onlyParent {
        TaskTemplate storage template = _templates[templateId];

        // Validate template exists
        if (bytes(template.name).length == 0) {
            revert TemplateNotFound(templateId);
        }

        template.cancelled = true;

        emit TemplateCancelled(templateId, msg.sender);
    }

    // ============ Task Instance Management ============

    /**
     * @notice Mints a new task instance to a child
     * @param templateId The template to use
     * @param child The child to assign the task to
     * @return instanceId The ID of the created instance
     */
    function mintTask(uint256 templateId, address child) external override onlyParent returns (uint256 instanceId) {
        TaskTemplate storage template = _templates[templateId];

        // Validate template exists
        if (bytes(template.name).length == 0) {
            revert TemplateNotFound(templateId);
        }

        // Validate template is not cancelled
        if (template.cancelled) {
            revert TemplateCancelledError(templateId);
        }

        // Validate child is a family member (must be a child, not just any member)
        if (!registry.isChild(child)) {
            revert NotChild();
        }

        // Increment counter (starts at 1)
        _instanceCounter++;
        instanceId = _instanceCounter;

        // Store instance
        _instances[instanceId] = TaskInstance({
            templateId: templateId,
            child: child,
            status: TaskStatus.Active,
            createdAt: uint64(block.timestamp),
            completedAt: 0
        });

        // Track task for child
        _childTasks[child].add(instanceId);

        emit TaskMinted(instanceId, templateId, child, msg.sender);
    }

    /**
     * @notice Allows assigned child to sign a task as complete
     * @param instanceId The instance ID to sign
     */
    function signTaskComplete(uint256 instanceId) external override {
        TaskInstance storage instance = _instances[instanceId];

        // Validate instance exists
        if (instance.templateId == 0) {
            revert InstanceNotFound(instanceId);
        }

        // Validate caller is the assigned child
        if (instance.child != msg.sender) {
            revert NotAssignedChild(instanceId, msg.sender);
        }

        // Validate task is in Active status
        if (instance.status != TaskStatus.Active) {
            revert InvalidTaskStatus(instanceId, instance.status, TaskStatus.Active);
        }

        instance.status = TaskStatus.ChildSigned;

        emit TaskSignedByChild(instanceId, msg.sender);
    }

    /**
     * @notice Cancels a task instance
     * @param instanceId The instance ID to cancel
     */
    function cancelTask(uint256 instanceId) external override onlyParent {
        TaskInstance storage instance = _instances[instanceId];

        // Validate instance exists
        if (instance.templateId == 0) {
            revert InstanceNotFound(instanceId);
        }

        instance.status = TaskStatus.Cancelled;

        emit TaskCancelled(instanceId, msg.sender);
    }

    // ============ TaskManager Only ============

    /**
     * @notice Completes a task and mints the trophy NFT to the child
     * @param instanceId The instance ID to complete
     * @return points The points awarded
     * @return child The child who completed the task
     */
    function completeTask(uint256 instanceId) external override onlyTaskManager returns (uint32 points, address child) {
        TaskInstance storage instance = _instances[instanceId];

        // Validate instance exists
        if (instance.templateId == 0) {
            revert InstanceNotFound(instanceId);
        }

        // Validate task is in ChildSigned status
        if (instance.status != TaskStatus.ChildSigned) {
            revert InvalidTaskStatus(instanceId, instance.status, TaskStatus.ChildSigned);
        }

        // Get template for points
        TaskTemplate storage template = _templates[instance.templateId];
        points = template.points;
        child = instance.child;

        // Update instance status
        instance.status = TaskStatus.Completed;
        instance.completedAt = uint64(block.timestamp);

        // Mint NFT trophy to child (token ID = instance ID)
        _mint(child, instanceId, 1, "");

        emit TaskCompleted(instanceId, child, points);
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
}
