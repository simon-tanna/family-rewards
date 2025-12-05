# Kids Rewards Contract Specifications

## Table of Contents

1. [Architectural Decisions](#architectural-decisions)
2. [FamilyFactory Specification](#1-familyfactory-specification)
3. [FamilyRegistry Specification](#2-familyregistry-specification)
4. [TaskNFT Specification](#3-tasknft-specification)
5. [RewardNFT Specification](#4-rewardnft-specification)
6. [TaskManager Specification](#5-taskmanager-specification)
7. [Shared Types and Libraries](#6-shared-types-and-libraries)
8. [Deployment Strategy](#7-deployment-strategy)

---

## Architectural Decisions

### Open Questions Resolved

**1. Should TaskManager be a separate contract or merged into TaskNFT?**

**Decision: Keep TaskManager separate.**

Rationale:

- **Separation of concerns**: TaskNFT handles NFT lifecycle (templates, minting, metadata), TaskManager handles business logic (completion flow, point allocation)
- **Upgradability**: If the completion flow needs changes, only TaskManager needs redeployment; TaskNFT (holding user assets) remains stable
- **Access control clarity**: TaskManager is the single authorized caller for cross-contract operations, simplifying security audits
- **Gas optimization**: TaskManager can be a thin orchestration layer with minimal storage, keeping critical paths efficient

**2. Maximum number of parents/children per family?**

**Decision:**

- **Parents**: Maximum 5 (supports blended families, grandparents as co-managers)
- **Children**: Maximum 20 (supports large families, allows room for growth)
- **Minimum parents**: 1 (single-parent households)
- **2-of-N threshold**: Applies when parents >= 2; single-parent households have direct control

Rationale: These limits prevent gas-intensive loops from becoming prohibitive while supporting realistic family configurations.

**3. Should there be limits on points per task or per reward?**

**Decision:**

- **Points per task**: 1 to 10,000 (uint16 max is 65,535, but keeping reasonable bounds)
- **Points per reward (unlockPoints)**: 1 to 1,000,000 (allows long-term family goals)
- **No theoretical maximum on accumulated points** to a reward (but capped by unlockPoints in practice)

Rationale: Using `uint32` for points provides ample headroom while enabling struct packing. The limits are validation guards, not overflow protection.

**4. Event indexing strategy?**

**Decision:**

- **Always index**: `familyId`, `templateId`, `instanceId`, `rewardId`, `child address`, `parent address`
- **Never index**: String fields (name, description), points values
- **Index up to 3 parameters** per event (EVM limit for indexed topics)

Rationale: Indexed parameters enable efficient event filtering by frontends. Focus on identifiers that will be queried.

---

## 1. FamilyFactory Specification

### Purpose

Deploys and tracks family contract bundles. Acts as the entry point to the system and maintains a registry of all families for discoverability.

### Interface

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IFamilyRegistry} from "./IFamilyRegistry.sol";

/**
 * @title IFamilyFactory
 * @author Kids Rewards Team
 * @notice Factory contract for deploying family contract bundles
 * @dev Deploys FamilyRegistry + TaskNFT + RewardNFT + TaskManager as a bundle
 */
interface IFamilyFactory {
    // ============ Structs ============

    /// @notice Complete addresses for a family's contract bundle
    struct FamilyBundle {
        address registry;
        address taskNFT;
        address rewardNFT;
        address taskManager;
        uint64 createdAt;
        bool exists;
    }

    // ============ Events ============

    /// @notice Emitted when a new family is created
    /// @param familyId Unique identifier for the family
    /// @param creator Address that created the family (first parent)
    /// @param registry Address of the deployed FamilyRegistry
    /// @param taskNFT Address of the deployed TaskNFT
    /// @param rewardNFT Address of the deployed RewardNFT
    /// @param taskManager Address of the deployed TaskManager
    event FamilyCreated(
        uint256 indexed familyId,
        address indexed creator,
        address registry,
        address taskNFT,
        address rewardNFT,
        address taskManager
    );

    /// @notice Emitted when the creation fee is updated
    /// @param oldFee Previous fee amount
    /// @param newFee New fee amount
    event CreationFeeUpdated(uint256 oldFee, uint256 newFee);

    /// @notice Emitted when fees are withdrawn
    /// @param recipient Address receiving the fees
    /// @param amount Amount withdrawn
    event FeesWithdrawn(address indexed recipient, uint256 amount);

    // ============ Errors ============

    /// @notice Thrown when insufficient fee is provided
    error InsufficientFee(uint256 required, uint256 provided);

    /// @notice Thrown when family ID does not exist
    error FamilyNotFound(uint256 familyId);

    /// @notice Thrown when caller is not the owner
    error NotOwner();

    /// @notice Thrown when fee withdrawal fails
    error WithdrawalFailed();

    /// @notice Thrown when trying to set fee above maximum
    error FeeTooHigh(uint256 maximum);

    // ============ External Functions ============

    /**
     * @notice Creates a new family bundle
     * @dev Deploys all 4 contracts and registers them. Caller becomes first parent.
     * @param familyName Human-readable name for the family (stored in registry)
     * @return familyId The unique identifier for this family
     * @return bundle The deployed contract addresses
     */
    function createFamily(string calldata familyName)
        external
        payable
        returns (uint256 familyId, FamilyBundle memory bundle);

    /**
     * @notice Gets the contract bundle for a family
     * @param familyId The family identifier
     * @return bundle The contract addresses for this family
     */
    function getFamily(uint256 familyId)
        external
        view
        returns (FamilyBundle memory bundle);

    /**
     * @notice Gets all families created by a specific address
     * @param creator The creator address to query
     * @return familyIds Array of family IDs created by this address
     */
    function getFamiliesByCreator(address creator)
        external
        view
        returns (uint256[] memory familyIds);

    /**
     * @notice Gets the current creation fee
     * @return fee The fee in wei
     */
    function creationFee() external view returns (uint256 fee);

    /**
     * @notice Gets the total number of families created
     * @return count Total family count
     */
    function familyCount() external view returns (uint256 count);

    // ============ Owner Functions ============

    /**
     * @notice Updates the family creation fee
     * @dev Only callable by owner. Fee capped at 0.1 ETH to prevent abuse.
     * @param newFee The new fee in wei
     */
    function setCreationFee(uint256 newFee) external;

    /**
     * @notice Withdraws accumulated fees to owner
     */
    function withdrawFees() external;

    /**
     * @notice Transfers ownership to a new address
     * @param newOwner The new owner address
     */
    function transferOwnership(address newOwner) external;
}
```

### Storage Layout

```solidity
// Slot 0: Owner and fee (packed)
address owner;                    // 20 bytes
uint96 _creationFee;              // 12 bytes (max ~79 ETH, more than enough)

// Slot 1: Family counter
uint256 _familyCount;             // 32 bytes

// Slot 2+: Mappings (each takes 1 slot for pointer)
mapping(uint256 => FamilyBundle) families;        // familyId => bundle
mapping(address => uint256[]) creatorFamilies;    // creator => familyIds
```

### Security Considerations

| Risk | Mitigation |
|------|------------|
| Fee manipulation | Cap fee at reasonable maximum (0.1 ETH); emit event on changes |
| Deployment griefing | Fee prevents spam; no unbounded loops in creation |
| Front-running createFamily | No MEV opportunity (deterministic deployment) |
| Owner rug pull | Only controls fees, not user funds; consider timelock for fee changes |
| Reentrancy on withdrawal | Use checks-effects-interactions; send ETH last |

### Gas Optimization Opportunities

1. **Use CREATE2 for deterministic addresses**: Allows pre-computing family addresses
2. **Minimal proxy pattern (EIP-1167)**: Deploy clones instead of full contracts (~10x cheaper)
3. **Batch deployment**: Single transaction deploys all 4 contracts
4. **Avoid storing creator mapping**: Can be reconstructed from events (trade-off: on-chain query vs. off-chain indexing)

### Implementation Notes

1. **Deployment order matters**: FamilyRegistry first (standalone), then TaskNFT and RewardNFT (need registry), finally TaskManager (needs all three)
2. **Initialization**: Each child contract needs immutable references set in constructor
3. **Fee handling**: Accept overpayment, no refunds (simplicity)
4. **Family ID**: Sequential counter starting from 1 (0 is reserved for "no family")
5. **Creator mapping**: Keep on-chain `creatorFamilies` mapping for direct queries (no indexer required)
6. **Deployment strategy**: Full contract deployment for V1 (not clones) - simpler, can optimize later

---

## 2. FamilyRegistry Specification

### Purpose

Manages parent/child membership for a single family. Implements 2-of-N multi-signature for parent changes while allowing single-parent child management.

### Interface

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/**
 * @title IFamilyRegistry
 * @author Kids Rewards Team
 * @notice Manages family membership with multi-sig parent changes
 * @dev Uses EnumerableSet for O(1) lookups and enumeration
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
        address target;           // Address to add/remove
        ProposalType proposalType;
        address proposer;         // First parent who proposed
        uint64 proposedAt;        // Timestamp of proposal
        bool executed;            // Whether already executed
    }

    // ============ Events ============

    /// @notice Emitted when a child is added to the family
    event ChildAdded(address indexed child, address indexed addedBy);

    /// @notice Emitted when a child is removed from the family
    event ChildRemoved(address indexed child, address indexed removedBy);

    /// @notice Emitted when a parent change is proposed
    event ParentProposalCreated(
        uint256 indexed proposalId,
        address indexed target,
        ProposalType proposalType,
        address indexed proposer
    );

    /// @notice Emitted when a parent proposal is approved and executed
    event ParentProposalExecuted(
        uint256 indexed proposalId,
        address indexed target,
        ProposalType proposalType,
        address indexed approver
    );

    /// @notice Emitted when a parent proposal is cancelled
    event ParentProposalCancelled(uint256 indexed proposalId);

    // ============ Errors ============

    /// @notice Caller is not a parent
    error NotParent();

    /// @notice Caller is not a child
    error NotChild();

    /// @notice Address is already a parent
    error AlreadyParent(address addr);

    /// @notice Address is already a child
    error AlreadyChild(address addr);

    /// @notice Address is not a parent
    error NotAParent(address addr);

    /// @notice Address is not a child
    error NotAChild(address addr);

    /// @notice Cannot remove the last parent
    error CannotRemoveLastParent();

    /// @notice Maximum parents reached
    error MaxParentsReached(uint256 maximum);

    /// @notice Maximum children reached
    error MaxChildrenReached(uint256 maximum);

    /// @notice Proposal does not exist
    error ProposalNotFound(uint256 proposalId);

    /// @notice Proposal already executed
    error ProposalAlreadyExecuted(uint256 proposalId);

    /// @notice Proposal expired
    error ProposalExpired(uint256 proposalId);

    /// @notice Cannot approve own proposal
    error CannotApproveOwnProposal();

    /// @notice Cannot be both parent and child
    error CannotBeBothParentAndChild(address addr);

    /// @notice Child belongs to another family
    error ChildInAnotherFamily(address child);

    /// @notice Invalid address (zero address)
    error InvalidAddress();

    // ============ Constants ============

    /// @notice Maximum number of parents allowed
    function MAX_PARENTS() external pure returns (uint256);

    /// @notice Maximum number of children allowed
    function MAX_CHILDREN() external pure returns (uint256);

    /// @notice Proposal expiry time (e.g., 7 days)
    function PROPOSAL_EXPIRY() external pure returns (uint256);

    // ============ View Functions ============

    /**
     * @notice Returns the family name
     */
    function familyName() external view returns (string memory);

    /**
     * @notice Checks if an address is a parent
     * @param addr The address to check
     * @return isParent True if address is a parent
     */
    function isParent(address addr) external view returns (bool);

    /**
     * @notice Checks if an address is a child
     * @param addr The address to check
     * @return isChild True if address is a child
     */
    function isChild(address addr) external view returns (bool);

    /**
     * @notice Checks if an address is a family member (parent or child)
     * @param addr The address to check
     * @return isMember True if address is a member
     */
    function isFamilyMember(address addr) external view returns (bool);

    /**
     * @notice Gets all parent addresses
     * @return parents Array of parent addresses
     */
    function getParents() external view returns (address[] memory);

    /**
     * @notice Gets all child addresses
     * @return children Array of child addresses
     */
    function getChildren() external view returns (address[] memory);

    /**
     * @notice Gets the count of parents
     * @return count Number of parents
     */
    function parentCount() external view returns (uint256);

    /**
     * @notice Gets the count of children
     * @return count Number of children
     */
    function childCount() external view returns (uint256);

    /**
     * @notice Gets a pending proposal by ID
     * @param proposalId The proposal identifier
     * @return proposal The proposal details
     */
    function getProposal(uint256 proposalId)
        external
        view
        returns (ParentProposal memory);

    /**
     * @notice Gets all active (non-executed, non-expired) proposals
     * @return proposalIds Array of active proposal IDs
     */
    function getActiveProposals()
        external
        view
        returns (uint256[] memory proposalIds);

    // ============ Child Management (1-of-N) ============

    /**
     * @notice Adds a child to the family
     * @dev Any parent can add a child. Child must not be in another family.
     * @param child The child address to add
     */
    function addChild(address child) external;

    /**
     * @notice Removes a child from the family
     * @dev Any parent can remove a child.
     * @param child The child address to remove
     */
    function removeChild(address child) external;

    // ============ Parent Management (2-of-N) ============

    /**
     * @notice Proposes adding a new parent
     * @dev Requires second parent approval if more than 1 parent exists.
     *      If single parent, executes immediately.
     * @param newParent The address to add as parent
     * @return proposalId The proposal ID (0 if executed immediately)
     */
    function proposeAddParent(address newParent)
        external
        returns (uint256 proposalId);

    /**
     * @notice Proposes removing an existing parent
     * @dev Requires second parent approval. Cannot remove last parent.
     * @param parent The parent address to remove
     * @return proposalId The proposal ID
     */
    function proposeRemoveParent(address parent)
        external
        returns (uint256 proposalId);

    /**
     * @notice Approves and executes a pending proposal
     * @dev Caller must be a different parent than the proposer.
     * @param proposalId The proposal to approve
     */
    function approveProposal(uint256 proposalId) external;

    /**
     * @notice Cancels a pending proposal
     * @dev Only the proposer can cancel. Cannot cancel executed proposals.
     * @param proposalId The proposal to cancel
     */
    function cancelProposal(uint256 proposalId) external;

    // ============ Integration Functions ============

    /**
     * @notice Returns linked contract addresses
     * @return taskNFT The TaskNFT contract address
     * @return rewardNFT The RewardNFT contract address
     * @return taskManager The TaskManager contract address
     */
    function getContracts()
        external
        view
        returns (address taskNFT, address rewardNFT, address taskManager);
}
```

### Storage Layout

```solidity
// Immutable (set in constructor, stored in bytecode)
address public immutable factory;
address public immutable taskNFT;
address public immutable rewardNFT;
address public immutable taskManager;

// Slot 0: Family name (dynamic string - pointer only, data in separate slots)
string public familyName;

// Slot 1: Proposal counter
uint256 private _proposalCount;

// Slot 2+: EnumerableSets (internal storage managed by library)
EnumerableSet.AddressSet private _parents;   // Uses multiple slots internally
EnumerableSet.AddressSet private _children;  // Uses multiple slots internally

// Slot N: Proposals mapping
mapping(uint256 => ParentProposal) private _proposals;
```

### Security Considerations

| Risk | Mitigation |
|------|------------|
| Parent takeover | 2-of-N requirement for parent changes |
| Last parent removal | Explicit check prevents leaving family orphaned |
| Proposal replay | Unique proposal IDs; executed flag prevents reuse |
| Stale proposals | Expiry time (7 days) auto-invalidates old proposals |
| Self-approval | Explicit check prevents proposer from approving own proposal |
| Child in multiple families | Check against global registry (single-family constraint) |
| Reentrancy | No external calls in state-changing functions; pure access control |

### Implementation Notes

1. **Initialization**: First parent set in constructor by factory
2. **EnumerableSet**: Import from `@openzeppelin/contracts/utils/structs/EnumerableSet.sol`
3. **Proposal ID scheme**: Sequential counter starting from 1
4. **Single parent edge case**: When only one parent exists, `proposeAddParent` executes immediately
5. **Proposal cleanup**: Lazy - check expiry on access, don't actively clean up
6. **Contract references**: Don't store TaskNFT/RewardNFT/TaskManager references - Registry only answers membership queries
7. **Address validation**: Block `address(0)` and `address(this)` for all membership operations

---

## 3. TaskNFT Specification

### Purpose

ERC-1155 contract managing task templates and instances. Templates are reusable blueprints; instances are specific assignments to children that track completion status.

### Interface

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IERC1155} from "@openzeppelin/contracts/token/ERC1155/IERC1155.sol";

/**
 * @title ITaskNFT
 * @author Kids Rewards Team
 * @notice ERC-1155 contract for task templates and instances
 * @dev Templates use high token IDs, instances use low token IDs for packing
 */
interface ITaskNFT is IERC1155 {
    // ============ Enums ============

    /// @notice Task instance status
    enum TaskStatus {
        Active,         // Assigned but not started
        ChildSigned,    // Child marked as complete
        Completed,      // Parent approved, points allocated
        Cancelled       // Cancelled by parent
    }

    // ============ Structs ============

    /// @notice Reusable task template
    struct TaskTemplate {
        string name;           // Task name (e.g., "Clean Room")
        string goal;           // What child needs to do
        uint32 pointsValue;    // Points awarded on completion
        address creator;       // Parent who created template
        uint64 createdAt;      // Creation timestamp
        bool cancelled;        // Whether template is cancelled
        // imageBase64 stored separately to avoid struct bloat
    }

    /// @notice Specific task assignment
    struct TaskInstance {
        uint256 templateId;    // Reference to template
        address assignedTo;    // Child address
        TaskStatus status;     // Current status
        uint256 rewardId;      // Target reward (set on completion, 0 = unset)
        uint64 mintedAt;       // When assigned
        uint64 completedAt;    // When fully completed (0 = not completed)
    }

    // ============ Events ============

    /// @notice Emitted when a new template is created
    event TemplateCreated(
        uint256 indexed templateId,
        address indexed creator,
        string name,
        uint32 pointsValue
    );

    /// @notice Emitted when a template is cancelled
    event TemplateCancelled(uint256 indexed templateId, address indexed cancelledBy);

    /// @notice Emitted when a task is minted to a child
    event TaskMinted(
        uint256 indexed instanceId,
        uint256 indexed templateId,
        address indexed child,
        address mintedBy
    );

    /// @notice Emitted when a child signs a task as complete
    event TaskChildSigned(uint256 indexed instanceId, address indexed child);

    /// @notice Emitted when a task is fully completed
    event TaskCompleted(
        uint256 indexed instanceId,
        uint256 indexed rewardId,
        address indexed child,
        uint32 pointsAwarded
    );

    /// @notice Emitted when a task instance is cancelled
    event TaskInstanceCancelled(uint256 indexed instanceId, address indexed cancelledBy);

    // ============ Errors ============

    /// @notice Caller is not a parent
    error NotParent();

    /// @notice Caller is not the assigned child
    error NotAssignedChild(uint256 instanceId, address caller);

    /// @notice Caller is not the TaskManager
    error NotTaskManager();

    /// @notice Template does not exist
    error TemplateNotFound(uint256 templateId);

    /// @notice Template is cancelled
    error TemplateCancelled(uint256 templateId);

    /// @notice Instance does not exist
    error InstanceNotFound(uint256 instanceId);

    /// @notice Instance is in wrong status for this operation
    error InvalidTaskStatus(uint256 instanceId, TaskStatus current, TaskStatus required);

    /// @notice Points value is invalid
    error InvalidPointsValue(uint32 points);

    /// @notice Child is not in the family
    error ChildNotInFamily(address child);

    /// @notice Empty name provided
    error EmptyName();

    /// @notice Image data too large
    error ImageTooLarge(uint256 size, uint256 maximum);

    // ============ Constants ============

    /// @notice Maximum image size in bytes
    function MAX_IMAGE_SIZE() external pure returns (uint256);

    /// @notice Minimum points per task
    function MIN_POINTS() external pure returns (uint32);

    /// @notice Maximum points per task
    function MAX_POINTS() external pure returns (uint32);

    // ============ Template Functions ============

    /**
     * @notice Creates a new task template
     * @dev Only parents can create templates
     * @param name Task name (required)
     * @param goal Task description/goal (optional)
     * @param pointsValue Points awarded on completion
     * @param imageBase64 Base64-encoded image (optional)
     * @return templateId The new template ID
     */
    function createTemplate(
        string calldata name,
        string calldata goal,
        uint32 pointsValue,
        string calldata imageBase64
    ) external returns (uint256 templateId);

    /**
     * @notice Cancels a template
     * @dev Only the creator or any parent can cancel. Does not affect existing instances.
     * @param templateId The template to cancel
     */
    function cancelTemplate(uint256 templateId) external;

    /**
     * @notice Gets template details
     * @param templateId The template ID
     * @return template The template data
     */
    function getTemplate(uint256 templateId)
        external
        view
        returns (TaskTemplate memory template);

    /**
     * @notice Gets template image
     * @dev Stored separately due to size
     * @param templateId The template ID
     * @return imageBase64 The base64-encoded image
     */
    function getTemplateImage(uint256 templateId)
        external
        view
        returns (string memory imageBase64);

    /**
     * @notice Gets all active templates
     * @return templateIds Array of non-cancelled template IDs
     */
    function getActiveTemplates()
        external
        view
        returns (uint256[] memory templateIds);

    // ============ Instance Functions ============

    /**
     * @notice Mints a task instance to a child
     * @dev Only parents can mint. Child must be in family.
     * @param templateId The template to use
     * @param child The child to assign to
     * @return instanceId The new instance ID
     */
    function mintTask(uint256 templateId, address child)
        external
        returns (uint256 instanceId);

    /**
     * @notice Mints multiple tasks in a batch
     * @dev More gas efficient for multiple assignments
     * @param templateIds Array of template IDs
     * @param children Array of child addresses (parallel arrays)
     * @return instanceIds Array of new instance IDs
     */
    function mintTaskBatch(
        uint256[] calldata templateIds,
        address[] calldata children
    ) external returns (uint256[] memory instanceIds);

    /**
     * @notice Child marks task as complete (awaiting parent approval)
     * @dev Only the assigned child can call
     * @param instanceId The task instance
     */
    function markChildComplete(uint256 instanceId) external;

    /**
     * @notice Completes a task and allocates points to a reward
     * @dev Only callable by TaskManager
     * @param instanceId The task instance
     * @param rewardId The reward to allocate points to
     * @return child The child address
     * @return points The points value
     */
    function completeTask(uint256 instanceId, uint256 rewardId)
        external
        returns (address child, uint32 points);

    /**
     * @notice Cancels a task instance
     * @dev Only parents can cancel. Cannot cancel completed tasks.
     * @param instanceId The instance to cancel
     */
    function cancelInstance(uint256 instanceId) external;

    /**
     * @notice Gets instance details
     * @param instanceId The instance ID
     * @return instance The instance data
     */
    function getInstance(uint256 instanceId)
        external
        view
        returns (TaskInstance memory instance);

    /**
     * @notice Gets all tasks for a child
     * @param child The child address
     * @return instanceIds Array of instance IDs
     */
    function getTasksByChild(address child)
        external
        view
        returns (uint256[] memory instanceIds);

    /**
     * @notice Gets all tasks pending parent approval
     * @return instanceIds Array of ChildSigned instance IDs
     */
    function getPendingApprovals()
        external
        view
        returns (uint256[] memory instanceIds);

    /**
     * @notice Gets tasks by status
     * @param status The status to filter by
     * @return instanceIds Array of matching instance IDs
     */
    function getTasksByStatus(TaskStatus status)
        external
        view
        returns (uint256[] memory instanceIds);

    // ============ ERC-1155 Metadata ============

    /**
     * @notice Returns the URI for a token
     * @dev Returns on-chain JSON with base64 image
     * @param tokenId The token ID (template or instance)
     * @return uri The metadata URI (data:application/json;base64,...)
     */
    function uri(uint256 tokenId) external view override returns (string memory);

    // ============ View Functions ============

    /**
     * @notice Gets the total number of templates
     */
    function templateCount() external view returns (uint256);

    /**
     * @notice Gets the total number of instances
     */
    function instanceCount() external view returns (uint256);
}
```

### Storage Layout

```solidity
// Immutable references
address public immutable registry;
address public immutable taskManager;

// Slot 0: Counters (packed)
uint128 private _templateCount;    // 16 bytes
uint128 private _instanceCount;    // 16 bytes

// Slot 1+: Mappings
mapping(uint256 => TaskTemplate) private _templates;
mapping(uint256 => TaskInstance) private _instances;
mapping(uint256 => string) private _templateImages;  // Separate for gas

// Child task tracking
mapping(address => EnumerableSet.UintSet) private _childTasks;

// Pending approvals set
EnumerableSet.UintSet private _pendingApprovals;
```

### Security Considerations

| Risk | Mitigation |
|------|------------|
| Unauthorized task completion | Only TaskManager can call completeTask() |
| Child signs for other children | Check msg.sender == assignedTo |
| Cancel after completion | Status check prevents cancelling completed tasks |
| Template spam | Rely on gas cost as natural limit |
| Large image attacks | MAX_IMAGE_SIZE limit (e.g., 32KB) |
| Reentrancy on mint | No callbacks to untrusted addresses; ERC1155 safe mint checks receiver |

### Implementation Notes

1. **ERC1155 inheritance**: Extend OpenZeppelin's ERC1155 base
2. **Metadata URI**: Return `data:application/json;base64,<encoded>` format
3. **Base64 encoding**: Use OpenZeppelin's Base64 library
4. **Status transitions**: Active -> ChildSigned -> Completed (or Cancelled from Active/ChildSigned)
5. **Token ownership**: Instance tokens have balance 1 for assigned child (trophy)
6. **Transfer restrictions**: Consider soulbound for instances (non-transferable)

---

## 4. RewardNFT Specification

### Purpose

ERC-1155 contract managing rewards with pooled point tracking and automatic minting when thresholds are reached.

### Interface

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IERC1155} from "@openzeppelin/contracts/token/ERC1155/IERC1155.sol";

/**
 * @title IRewardNFT
 * @author Kids Rewards Team
 * @notice ERC-1155 contract for family rewards with auto-mint on threshold
 * @dev Supports shared rewards where multiple children contribute points
 */
interface IRewardNFT is IERC1155 {
    // ============ Structs ============

    /// @notice Reward definition
    struct Reward {
        string name;              // Reward name (e.g., "Trip to Zoo")
        string description;       // Reward description
        uint32 unlockPoints;      // Points required to unlock
        uint32 currentPoints;     // Points accumulated so far
        address creator;          // Parent who created reward
        uint64 createdAt;         // Creation timestamp
        bool unlocked;            // Whether reward has been unlocked
        bool cancelled;           // Whether reward was cancelled
        // eligibleChildren stored separately
        // imageBase64 stored separately
    }

    /// @notice Point contribution record
    struct Contribution {
        uint256 taskInstanceId;   // Which task contributed
        address child;            // Which child contributed
        uint32 points;            // How many points
        uint64 contributedAt;     // When contributed
    }

    // ============ Events ============

    /// @notice Emitted when a new reward is created
    event RewardCreated(
        uint256 indexed rewardId,
        address indexed creator,
        string name,
        uint32 unlockPoints,
        address[] eligibleChildren
    );

    /// @notice Emitted when points are added to a reward
    event PointsAdded(
        uint256 indexed rewardId,
        address indexed child,
        uint256 indexed taskInstanceId,
        uint32 points,
        uint32 newTotal
    );

    /// @notice Emitted when a reward is unlocked and minted
    event RewardUnlocked(
        uint256 indexed rewardId,
        uint32 finalPoints,
        address[] recipients
    );

    /// @notice Emitted when a reward is cancelled
    event RewardCancelled(uint256 indexed rewardId, address indexed cancelledBy);

    /// @notice Emitted when a child is added to reward eligibility
    event ChildAddedToReward(uint256 indexed rewardId, address indexed child);

    /// @notice Emitted when a child is removed from reward eligibility
    event ChildRemovedFromReward(uint256 indexed rewardId, address indexed child);

    // ============ Errors ============

    /// @notice Caller is not a parent
    error NotParent();

    /// @notice Caller is not the TaskManager
    error NotTaskManager();

    /// @notice Reward does not exist
    error RewardNotFound(uint256 rewardId);

    /// @notice Reward is already unlocked
    error RewardAlreadyUnlocked(uint256 rewardId);

    /// @notice Reward is cancelled
    error RewardCancelled(uint256 rewardId);

    /// @notice Child is not eligible for this reward
    error ChildNotEligible(uint256 rewardId, address child);

    /// @notice Invalid unlock points value
    error InvalidUnlockPoints(uint32 points);

    /// @notice No eligible children provided
    error NoEligibleChildren();

    /// @notice Empty name provided
    error EmptyName();

    /// @notice Image data too large
    error ImageTooLarge(uint256 size, uint256 maximum);

    /// @notice Cannot cancel unlocked reward
    error CannotCancelUnlockedReward(uint256 rewardId);

    /// @notice Child already eligible
    error ChildAlreadyEligible(uint256 rewardId, address child);

    /// @notice Cannot remove last eligible child
    error CannotRemoveLastChild(uint256 rewardId);

    // ============ Constants ============

    /// @notice Maximum image size in bytes
    function MAX_IMAGE_SIZE() external pure returns (uint256);

    /// @notice Minimum unlock points
    function MIN_UNLOCK_POINTS() external pure returns (uint32);

    /// @notice Maximum unlock points
    function MAX_UNLOCK_POINTS() external pure returns (uint32);

    /// @notice Maximum eligible children per reward
    function MAX_ELIGIBLE_CHILDREN() external pure returns (uint256);

    // ============ Reward Management ============

    /**
     * @notice Creates a new reward
     * @dev Only parents can create rewards
     * @param name Reward name (required)
     * @param description Reward description (optional)
     * @param unlockPoints Points required to unlock
     * @param eligibleChildren Array of children who can contribute/receive
     * @param imageBase64 Base64-encoded image (optional)
     * @return rewardId The new reward ID
     */
    function createReward(
        string calldata name,
        string calldata description,
        uint32 unlockPoints,
        address[] calldata eligibleChildren,
        string calldata imageBase64
    ) external returns (uint256 rewardId);

    /**
     * @notice Adds points to a reward from a completed task
     * @dev Only callable by TaskManager. Auto-mints if threshold reached.
     * @param rewardId The reward to add points to
     * @param child The child who contributed
     * @param points The points to add
     * @param taskInstanceId The task instance that generated these points
     */
    function addPoints(
        uint256 rewardId,
        address child,
        uint32 points,
        uint256 taskInstanceId
    ) external;

    /**
     * @notice Cancels a reward
     * @dev Only parents can cancel. Cannot cancel unlocked rewards.
     * @param rewardId The reward to cancel
     */
    function cancelReward(uint256 rewardId) external;

    /**
     * @notice Adds a child to reward eligibility
     * @dev Only parents can modify eligibility
     * @param rewardId The reward ID
     * @param child The child to add
     */
    function addEligibleChild(uint256 rewardId, address child) external;

    /**
     * @notice Removes a child from reward eligibility
     * @dev Only parents can modify. Cannot remove last child.
     * @param rewardId The reward ID
     * @param child The child to remove
     */
    function removeEligibleChild(uint256 rewardId, address child) external;

    // ============ View Functions ============

    /**
     * @notice Gets reward details
     * @param rewardId The reward ID
     * @return reward The reward data
     */
    function getReward(uint256 rewardId)
        external
        view
        returns (Reward memory reward);

    /**
     * @notice Gets reward image
     * @param rewardId The reward ID
     * @return imageBase64 The base64-encoded image
     */
    function getRewardImage(uint256 rewardId)
        external
        view
        returns (string memory imageBase64);

    /**
     * @notice Gets eligible children for a reward
     * @param rewardId The reward ID
     * @return children Array of eligible child addresses
     */
    function getEligibleChildren(uint256 rewardId)
        external
        view
        returns (address[] memory children);

    /**
     * @notice Checks if a child is eligible for a reward
     * @param rewardId The reward ID
     * @param child The child address
     * @return eligible True if child is eligible
     */
    function isChildEligible(uint256 rewardId, address child)
        external
        view
        returns (bool eligible);

    /**
     * @notice Gets points contributed by a specific child to a reward
     * @param rewardId The reward ID
     * @param child The child address
     * @return points The points contributed by this child
     */
    function getChildContribution(uint256 rewardId, address child)
        external
        view
        returns (uint32 points);

    /**
     * @notice Gets all contribution records for a reward
     * @param rewardId The reward ID
     * @return contributions Array of contribution records
     */
    function getContributions(uint256 rewardId)
        external
        view
        returns (Contribution[] memory contributions);

    /**
     * @notice Gets reward progress
     * @param rewardId The reward ID
     * @return currentPoints Current accumulated points
     * @return unlockPoints Required points to unlock
     * @return isUnlocked Whether reward is unlocked
     */
    function getRewardProgress(uint256 rewardId)
        external
        view
        returns (uint32 currentPoints, uint32 unlockPoints, bool isUnlocked);

    /**
     * @notice Gets all rewards a child is eligible for
     * @param child The child address
     * @return rewardIds Array of reward IDs
     */
    function getRewardsByChild(address child)
        external
        view
        returns (uint256[] memory rewardIds);

    /**
     * @notice Gets all active (non-cancelled, non-unlocked) rewards
     * @return rewardIds Array of active reward IDs
     */
    function getActiveRewards()
        external
        view
        returns (uint256[] memory rewardIds);

    /**
     * @notice Gets the total number of rewards
     */
    function rewardCount() external view returns (uint256);

    // ============ ERC-1155 Metadata ============

    /**
     * @notice Returns the URI for a token
     * @dev Returns on-chain JSON with base64 image
     * @param tokenId The token ID (same as rewardId)
     * @return uri The metadata URI (data:application/json;base64,...)
     */
    function uri(uint256 tokenId) external view override returns (string memory);
}
```

### Storage Layout

```solidity
// Immutable references
address public immutable registry;
address public immutable taskManager;

// Slot 0: Reward counter
uint256 private _rewardCount;

// Slot 1+: Mappings
mapping(uint256 => Reward) private _rewards;
mapping(uint256 => string) private _rewardImages;                    // Separate for gas
mapping(uint256 => EnumerableSet.AddressSet) private _eligibleChildren;
mapping(uint256 => mapping(address => uint32)) private _childContributions;
mapping(uint256 => Contribution[]) private _contributions;           // History
mapping(address => EnumerableSet.UintSet) private _childRewards;     // Reverse lookup
```

### Auto-mint Flow

```solidity
function addPoints(...) external {
    // 1. Validate (checks)
    require(msg.sender == taskManager);
    require(!reward.unlocked);
    require(!reward.cancelled);
    require(isEligible(rewardId, child));

    // 2. Update state (effects)
    _childContributions[rewardId][child] += points;
    reward.currentPoints += points;

    // 3. Check threshold and mint (interactions)
    if (reward.currentPoints >= reward.unlockPoints) {
        reward.unlocked = true;
        _mintToRecipients(rewardId);
    }

    emit PointsAdded(rewardId, child, taskInstanceId, points, reward.currentPoints);
}
```

### Security Considerations

| Risk | Mitigation |
|------|------------|
| Unauthorized point addition | Only TaskManager can call addPoints() |
| Double-counting points | TaskManager tracks task completion status |
| Reentrancy on auto-mint | Checks-effects-interactions: update state before minting |
| Cancel after unlock | Explicit check prevents post-unlock cancellation |
| Point overflow | uint32 capped at ~4 billion; unlockPoints validation |
| Eligible child manipulation | Only parents can modify; events provide audit trail |

---

## 5. TaskManager Specification

### Purpose

Thin orchestration layer that coordinates task completion across TaskNFT and RewardNFT. Validates permissions and ensures atomic point allocation.

### Interface

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/**
 * @title ITaskManager
 * @author Kids Rewards Team
 * @notice Orchestrates task completion and point allocation
 * @dev Stateless coordinator between TaskNFT and RewardNFT
 */
interface ITaskManager {
    // ============ Events ============

    /// @notice Emitted when a task is completed and points allocated
    event TaskCompletedAndAllocated(
        uint256 indexed instanceId,
        uint256 indexed rewardId,
        address indexed child,
        uint32 points
    );

    // ============ Errors ============

    /// @notice Caller is not a parent
    error NotParent();

    /// @notice Task not ready for completion (child hasn't signed)
    error TaskNotReady(uint256 instanceId);

    /// @notice Child not eligible for specified reward
    error ChildNotEligibleForReward(address child, uint256 rewardId);

    /// @notice Reward is not active (cancelled or unlocked)
    error RewardNotActive(uint256 rewardId);

    /// @notice Zero address provided
    error InvalidAddress();

    // ============ Core Functions ============

    /**
     * @notice Completes a task and allocates points to a reward
     * @dev Validates all preconditions, then atomically:
     *      1. Marks task as completed in TaskNFT
     *      2. Adds points to reward in RewardNFT
     *      3. Emits completion event
     * @param instanceId The task instance to complete
     * @param rewardId The reward to allocate points to
     */
    function completeTask(uint256 instanceId, uint256 rewardId) external;

    /**
     * @notice Batch completes multiple tasks
     * @dev All tasks must be for the same child and same reward
     * @param instanceIds Array of task instance IDs
     * @param rewardId The reward to allocate all points to
     */
    function completeTaskBatch(
        uint256[] calldata instanceIds,
        uint256 rewardId
    ) external;

    // ============ View Functions ============

    /**
     * @notice Gets the linked contract addresses
     * @return registry The FamilyRegistry address
     * @return taskNFT The TaskNFT address
     * @return rewardNFT The RewardNFT address
     */
    function getContracts()
        external
        view
        returns (address registry, address taskNFT, address rewardNFT);

    /**
     * @notice Checks if a task can be completed
     * @param instanceId The task instance ID
     * @param rewardId The intended reward ID
     * @return canComplete True if task can be completed
     * @return reason Error message if cannot complete
     */
    function canCompleteTask(uint256 instanceId, uint256 rewardId)
        external
        view
        returns (bool canComplete, string memory reason);
}
```

### Storage Layout

```solidity
// Immutable references only - no mutable state
address public immutable registry;
address public immutable taskNFT;
address public immutable rewardNFT;

// Total storage: 0 slots (all immutable, stored in bytecode)
// This makes TaskManager extremely gas-efficient for deployment and calls
```

### Completion Flow

```solidity
function completeTask(uint256 instanceId, uint256 rewardId) external {
    // 1. Check caller is parent
    if (!IFamilyRegistry(registry).isParent(msg.sender)) {
        revert NotParent();
    }

    // 2. Get task details and validate status
    ITaskNFT.TaskInstance memory task = ITaskNFT(taskNFT).getInstance(instanceId);
    if (task.status != ITaskNFT.TaskStatus.ChildSigned) {
        revert TaskNotReady(instanceId);
    }

    // 3. Validate child is eligible for reward
    if (!IRewardNFT(rewardNFT).isChildEligible(rewardId, task.assignedTo)) {
        revert ChildNotEligibleForReward(task.assignedTo, rewardId);
    }

    // 4. Check reward is active
    (,, bool isUnlocked) = IRewardNFT(rewardNFT).getRewardProgress(rewardId);
    if (isUnlocked) {
        revert RewardNotActive(rewardId);
    }

    // 5. Complete task (updates status, returns child and points)
    (address child, uint32 points) = ITaskNFT(taskNFT).completeTask(instanceId, rewardId);

    // 6. Add points to reward (may trigger auto-mint)
    IRewardNFT(rewardNFT).addPoints(rewardId, child, points, instanceId);

    // 7. Emit event
    emit TaskCompletedAndAllocated(instanceId, rewardId, child, points);
}
```

---

## 6. Shared Types and Libraries

### MetadataBuilder Library

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Base64} from "@openzeppelin/contracts/utils/Base64.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";

/**
 * @title MetadataBuilder
 * @notice Utility for building on-chain JSON metadata
 */
library MetadataBuilder {
    using Strings for uint256;

    /**
     * @notice Builds a data URI for NFT metadata
     * @param name Token name
     * @param description Token description
     * @param imageBase64 Base64-encoded image data
     * @param attributes JSON array of attributes (optional)
     * @return uri The complete data URI
     */
    function buildTokenURI(
        string memory name,
        string memory description,
        string memory imageBase64,
        string memory attributes
    ) internal pure returns (string memory) {
        bytes memory json = abi.encodePacked(
            '{"name":"', name, '",',
            '"description":"', description, '",',
            '"image":"data:image/png;base64,', imageBase64, '"'
        );

        if (bytes(attributes).length > 0) {
            json = abi.encodePacked(json, ',"attributes":', attributes);
        }

        json = abi.encodePacked(json, '}');

        return string(abi.encodePacked(
            "data:application/json;base64,",
            Base64.encode(json)
        ));
    }

    /**
     * @notice Builds a numeric attribute object
     */
    function buildNumericAttribute(
        string memory traitType,
        uint256 value
    ) internal pure returns (string memory) {
        return string(abi.encodePacked(
            '{"trait_type":"', traitType, '","value":', value.toString(), '}'
        ));
    }
}
```

---

## 7. Deployment Strategy

### Deployment Order

```text
1. Deploy FamilyFactory (standalone)
   - Set initial creation fee
   - Set owner

2. For each createFamily() call, FamilyFactory deploys:
   a. FamilyRegistry(factory, familyName, firstParent)
   b. TaskNFT(registry)
   c. RewardNFT(registry)
   d. TaskManager(registry, taskNFT, rewardNFT)

   Then links them:
   e. FamilyRegistry.setContracts(taskNFT, rewardNFT, taskManager)
```

### Minimal Proxy Deployment (Gas Optimization)

For production, use EIP-1167 clones:

```solidity
// Deploy implementation contracts once
address immutable registryImpl;
address immutable taskNFTImpl;
address immutable rewardNFTImpl;
address immutable taskManagerImpl;

function createFamily(...) external {
    // Clone implementations
    address registry = Clones.clone(registryImpl);
    address taskNFT = Clones.clone(taskNFTImpl);
    // ...

    // Initialize each clone
    FamilyRegistry(registry).initialize(factory, name, creator);
    // ...
}
```

### Contract Sizes

| Contract | Estimated Size | Notes |
|----------|---------------|-------|
| FamilyFactory | ~4 KB | Minimal logic |
| FamilyRegistry | ~6 KB | EnumerableSet adds bulk |
| TaskNFT | ~12 KB | ERC1155 + metadata |
| RewardNFT | ~10 KB | ERC1155 + auto-mint |
| TaskManager | ~3 KB | Thin orchestration |

### Dependencies

```json
{
  "@openzeppelin/contracts": "^5.0.0"
}
```

Specific imports needed:

- `ERC1155` - Base NFT implementation
- `EnumerableSet` - Parent/child tracking
- `Base64` - Metadata encoding
- `Strings` - Number to string conversion
- `Clones` - Minimal proxy deployment (optional)

---

## Summary

### Contract Responsibilities

| Contract | State | Access Control | Key Invariants |
|----------|-------|----------------|----------------|
| FamilyFactory | Minimal (counter, mappings) | Owner for fees | Families are immutable once created |
| FamilyRegistry | Parents, children, proposals | Parents only | 2-of-N for parent changes; always >= 1 parent |
| TaskNFT | Templates, instances, images | Parents + TaskManager | Status transitions are one-way (except cancel) |
| RewardNFT | Rewards, contributions, images | Parents + TaskManager | Points only increase; unlocked is permanent |
| TaskManager | None (stateless) | Parents only | Atomic completion + allocation |

### Security Checklist (All Contracts)

- [ ] Use custom errors (gas efficient)
- [ ] Emit events for all state changes
- [ ] Check-effects-interactions pattern
- [ ] Validate all external inputs
- [ ] No unbounded loops with user data
- [ ] Access control on all mutating functions
- [ ] Immutable references where possible
- [ ] Consider reentrancy even when unlikely
