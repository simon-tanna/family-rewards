# Clone/Proxy Factory Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Refactor FamilyFactory to use EIP-1167 minimal proxies (clones) to reduce contract size from 36KB to under 24KB.

**Architecture:** Deploy implementation contracts once, then use OpenZeppelin's `Clones` library to create minimal proxies. Each child contract (FamilyRegistry, TaskNFT, RewardNFT, TaskManager) becomes initializable with an `initialize()` function instead of constructor parameters. The factory stores implementation addresses and clones them on `createFamily()`.

**Tech Stack:** Solidity 0.8.28, OpenZeppelin Contracts 5.4.0 (Initializable, Clones), Hardhat 3, viem

---

## Phase 1: Make Child Contracts Initializable

### Task 1.1: Create IFamilyRegistryInitializable Interface Extension

**Files:**
- Create: `contracts/interfaces/IFamilyRegistryInitializable.sol`

**Step 1: Write the interface file**

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IFamilyRegistry} from "./IFamilyRegistry.sol";

/**
 * @title IFamilyRegistryInitializable
 * @notice Extension of IFamilyRegistry with initialize function for proxy pattern
 */
interface IFamilyRegistryInitializable is IFamilyRegistry {
    /// @notice Emitted when already initialized
    error AlreadyInitialized();

    /// @notice Initialize the registry (replaces constructor)
    /// @param familyName The name of the family
    /// @param firstParent The address of the first parent
    function initialize(string calldata familyName, address firstParent) external;
}
```

**Step 2: Verify file compiles**

Run: `npx hardhat compile`
Expected: Compilation successful

**Step 3: Commit**

```bash
git add contracts/interfaces/IFamilyRegistryInitializable.sol
git commit -m "feat: add IFamilyRegistryInitializable interface for proxy pattern"
```

---

### Task 1.2: Refactor FamilyRegistry to be Initializable

**Files:**
- Modify: `contracts/core/FamilyRegistry.sol`
- Test: `test/core/FamilyRegistry.ts`

**Step 1: Write failing test for initialize function**

Add to `test/core/FamilyRegistry.ts` in a new describe block at the end:

```typescript
describe("Initializable", function () {
  it("should initialize with family name and first parent", async function () {
    const [parent] = await viem.getWalletClients();

    // Deploy without constructor args (implementation contract)
    const registry = await viem.deployContract("FamilyRegistry");

    // Initialize
    await registry.write.initialize(["Smith Family", parent.account.address]);

    const name = await registry.read.familyName();
    const isParent = await registry.read.isParent([parent.account.address]);

    assert.equal(name, "Smith Family");
    assert.equal(isParent, true);
  });

  it("should revert when initialized twice", async function () {
    const [parent] = await viem.getWalletClients();

    const registry = await viem.deployContract("FamilyRegistry");
    await registry.write.initialize(["Smith Family", parent.account.address]);

    await assert.rejects(
      registry.write.initialize(["Other Family", parent.account.address]),
      /AlreadyInitialized/
    );
  });

  it("should revert initialize with zero address", async function () {
    const registry = await viem.deployContract("FamilyRegistry");

    await assert.rejects(
      registry.write.initialize(["Smith Family", zeroAddress]),
      /InvalidAddress/
    );
  });
});
```

**Step 2: Run test to verify it fails**

Run: `npx hardhat test test/core/FamilyRegistry.ts --network hardhatMainnet`
Expected: FAIL - FamilyRegistry constructor requires arguments

**Step 3: Modify FamilyRegistry.sol**

Replace the constructor and add initialize:

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IFamilyRegistryInitializable} from "../interfaces/IFamilyRegistryInitializable.sol";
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

    // ... rest of contract unchanged from line 62 onwards
```

Note: Keep all code from the original `// ============ View Functions ============` section onwards unchanged.

**Step 4: Run test to verify it passes**

Run: `npx hardhat test test/core/FamilyRegistry.ts --network hardhatMainnet`
Expected: PASS

**Step 5: Commit**

```bash
git add contracts/core/FamilyRegistry.sol contracts/interfaces/IFamilyRegistryInitializable.sol test/core/FamilyRegistry.ts
git commit -m "feat: make FamilyRegistry initializable for proxy pattern"
```

---

### Task 1.3: Create ITaskNFTInitializable Interface Extension

**Files:**
- Create: `contracts/interfaces/ITaskNFTInitializable.sol`

**Step 1: Write the interface file**

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ITaskNFT} from "./ITaskNFT.sol";

/**
 * @title ITaskNFTInitializable
 * @notice Extension of ITaskNFT with initialize function for proxy pattern
 */
interface ITaskNFTInitializable is ITaskNFT {
    /// @notice Emitted when already initialized
    error AlreadyInitialized();

    /// @notice Initialize the TaskNFT (replaces constructor)
    /// @param registry The FamilyRegistry contract address
    function initialize(address registry) external;
}
```

**Step 2: Verify file compiles**

Run: `npx hardhat compile`
Expected: Compilation successful

**Step 3: Commit**

```bash
git add contracts/interfaces/ITaskNFTInitializable.sol
git commit -m "feat: add ITaskNFTInitializable interface for proxy pattern"
```

---

### Task 1.4: Refactor TaskNFT to be Initializable

**Files:**
- Modify: `contracts/core/TaskNFT.sol`
- Test: `test/core/TaskNFT.ts`

**Step 1: Write failing test for initialize function**

Add to `test/core/TaskNFT.ts` in a new describe block at the end:

```typescript
describe("Initializable", function () {
  it("should initialize with registry address", async function () {
    const [parent] = await viem.getWalletClients();

    // Deploy registry first
    const registry = await viem.deployContract("FamilyRegistry");
    await registry.write.initialize(["Smith Family", parent.account.address]);

    // Deploy TaskNFT without constructor args
    const taskNFT = await viem.deployContract("TaskNFT");

    // Initialize
    await taskNFT.write.initialize([registry.address]);

    // Verify registry is set by trying to create template as parent
    await taskNFT.write.createTemplate(
      ["Test Task", "Description", "img", 100],
      { account: parent.account }
    );

    const templateCount = await taskNFT.read.getTemplateCount();
    assert.equal(templateCount, 1n);
  });

  it("should revert when initialized twice", async function () {
    const [parent] = await viem.getWalletClients();

    const registry = await viem.deployContract("FamilyRegistry");
    await registry.write.initialize(["Smith Family", parent.account.address]);

    const taskNFT = await viem.deployContract("TaskNFT");
    await taskNFT.write.initialize([registry.address]);

    await assert.rejects(
      taskNFT.write.initialize([registry.address]),
      /AlreadyInitialized/
    );
  });

  it("should revert initialize with zero address", async function () {
    const taskNFT = await viem.deployContract("TaskNFT");

    await assert.rejects(
      taskNFT.write.initialize([zeroAddress]),
      /InvalidAddress/
    );
  });
});
```

**Step 2: Run test to verify it fails**

Run: `npx hardhat test test/core/TaskNFT.ts --network hardhatMainnet`
Expected: FAIL - TaskNFT constructor requires arguments

**Step 3: Modify TaskNFT.sol**

Replace imports, state variables, and constructor with initializable pattern:

```solidity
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

    constructor() ERC1155("") {}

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

    // ... rest of contract unchanged from View Functions onwards
```

Note: Remove `immutable` from `registry` declaration. Keep all code from `// ============ View Functions ============` onwards unchanged.

**Step 4: Run test to verify it passes**

Run: `npx hardhat test test/core/TaskNFT.ts --network hardhatMainnet`
Expected: PASS

**Step 5: Commit**

```bash
git add contracts/core/TaskNFT.sol contracts/interfaces/ITaskNFTInitializable.sol test/core/TaskNFT.ts
git commit -m "feat: make TaskNFT initializable for proxy pattern"
```

---

### Task 1.5: Create IRewardNFTInitializable Interface Extension

**Files:**
- Create: `contracts/interfaces/IRewardNFTInitializable.sol`

**Step 1: Write the interface file**

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IRewardNFT} from "./IRewardNFT.sol";

/**
 * @title IRewardNFTInitializable
 * @notice Extension of IRewardNFT with initialize function for proxy pattern
 */
interface IRewardNFTInitializable is IRewardNFT {
    /// @notice Emitted when already initialized
    error AlreadyInitialized();

    /// @notice Initialize the RewardNFT (replaces constructor)
    /// @param registry The FamilyRegistry contract address
    function initialize(address registry) external;
}
```

**Step 2: Verify file compiles**

Run: `npx hardhat compile`
Expected: Compilation successful

**Step 3: Commit**

```bash
git add contracts/interfaces/IRewardNFTInitializable.sol
git commit -m "feat: add IRewardNFTInitializable interface for proxy pattern"
```

---

### Task 1.6: Refactor RewardNFT to be Initializable

**Files:**
- Modify: `contracts/core/RewardNFT.sol`
- Test: `test/core/RewardNFT.ts`

**Step 1: Write failing test for initialize function**

Add to `test/core/RewardNFT.ts` in a new describe block at the end:

```typescript
describe("Initializable", function () {
  it("should initialize with registry address", async function () {
    const [parent, child] = await viem.getWalletClients();

    // Deploy registry first
    const registry = await viem.deployContract("FamilyRegistry");
    await registry.write.initialize(["Smith Family", parent.account.address]);
    await registry.write.addChild([child.account.address], { account: parent.account });

    // Deploy RewardNFT without constructor args
    const rewardNFT = await viem.deployContract("RewardNFT");

    // Initialize
    await rewardNFT.write.initialize([registry.address]);

    // Verify registry is set by creating a reward
    await rewardNFT.write.createReward(
      ["Test Reward", "Description", "img", 100, [child.account.address]],
      { account: parent.account }
    );

    const rewardCount = await rewardNFT.read.getRewardCount();
    assert.equal(rewardCount, 1n);
  });

  it("should revert when initialized twice", async function () {
    const [parent] = await viem.getWalletClients();

    const registry = await viem.deployContract("FamilyRegistry");
    await registry.write.initialize(["Smith Family", parent.account.address]);

    const rewardNFT = await viem.deployContract("RewardNFT");
    await rewardNFT.write.initialize([registry.address]);

    await assert.rejects(
      rewardNFT.write.initialize([registry.address]),
      /AlreadyInitialized/
    );
  });

  it("should revert initialize with zero address", async function () {
    const rewardNFT = await viem.deployContract("RewardNFT");

    await assert.rejects(
      rewardNFT.write.initialize([zeroAddress]),
      /InvalidAddress/
    );
  });
});
```

**Step 2: Run test to verify it fails**

Run: `npx hardhat test test/core/RewardNFT.ts --network hardhatMainnet`
Expected: FAIL - RewardNFT constructor requires arguments

**Step 3: Modify RewardNFT.sol**

Replace imports, state variables, and constructor with initializable pattern:

```solidity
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

    constructor() ERC1155("") {}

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

    // ... rest of contract unchanged from View Functions onwards
```

Note: Remove `immutable` from `registry` declaration. Keep all code from `// ============ View Functions ============` onwards unchanged.

**Step 4: Run test to verify it passes**

Run: `npx hardhat test test/core/RewardNFT.ts --network hardhatMainnet`
Expected: PASS

**Step 5: Commit**

```bash
git add contracts/core/RewardNFT.sol contracts/interfaces/IRewardNFTInitializable.sol test/core/RewardNFT.ts
git commit -m "feat: make RewardNFT initializable for proxy pattern"
```

---

### Task 1.7: Create ITaskManagerInitializable Interface Extension

**Files:**
- Create: `contracts/interfaces/ITaskManagerInitializable.sol`

**Step 1: Write the interface file**

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ITaskManager} from "./ITaskManager.sol";

/**
 * @title ITaskManagerInitializable
 * @notice Extension of ITaskManager with initialize function for proxy pattern
 */
interface ITaskManagerInitializable is ITaskManager {
    /// @notice Emitted when already initialized
    error AlreadyInitialized();

    /// @notice Initialize the TaskManager (replaces constructor)
    /// @param registry The FamilyRegistry contract address
    /// @param taskNFT The TaskNFT contract address
    /// @param rewardNFT The RewardNFT contract address
    function initialize(address registry, address taskNFT, address rewardNFT) external;
}
```

**Step 2: Verify file compiles**

Run: `npx hardhat compile`
Expected: Compilation successful

**Step 3: Commit**

```bash
git add contracts/interfaces/ITaskManagerInitializable.sol
git commit -m "feat: add ITaskManagerInitializable interface for proxy pattern"
```

---

### Task 1.8: Refactor TaskManager to be Initializable

**Files:**
- Modify: `contracts/core/TaskManager.sol`
- Test: `test/core/TaskManager.ts`

**Step 1: Write failing test for initialize function**

Add to `test/core/TaskManager.ts` in a new describe block at the end:

```typescript
describe("Initializable", function () {
  it("should initialize with contract addresses", async function () {
    const [parent, child] = await viem.getWalletClients();

    // Deploy and initialize registry
    const registry = await viem.deployContract("FamilyRegistry");
    await registry.write.initialize(["Smith Family", parent.account.address]);
    await registry.write.addChild([child.account.address], { account: parent.account });

    // Deploy and initialize TaskNFT
    const taskNFT = await viem.deployContract("TaskNFT");
    await taskNFT.write.initialize([registry.address]);

    // Deploy and initialize RewardNFT
    const rewardNFT = await viem.deployContract("RewardNFT");
    await rewardNFT.write.initialize([registry.address]);

    // Deploy TaskManager without constructor args
    const taskManager = await viem.deployContract("TaskManager");

    // Initialize
    await taskManager.write.initialize([registry.address, taskNFT.address, rewardNFT.address]);

    // Verify contracts are set
    const contracts = await taskManager.read.getContracts();
    assert.equal(contracts[0].toLowerCase(), registry.address.toLowerCase());
    assert.equal(contracts[1].toLowerCase(), taskNFT.address.toLowerCase());
    assert.equal(contracts[2].toLowerCase(), rewardNFT.address.toLowerCase());
  });

  it("should revert when initialized twice", async function () {
    const [parent] = await viem.getWalletClients();

    const registry = await viem.deployContract("FamilyRegistry");
    await registry.write.initialize(["Smith Family", parent.account.address]);

    const taskNFT = await viem.deployContract("TaskNFT");
    await taskNFT.write.initialize([registry.address]);

    const rewardNFT = await viem.deployContract("RewardNFT");
    await rewardNFT.write.initialize([registry.address]);

    const taskManager = await viem.deployContract("TaskManager");
    await taskManager.write.initialize([registry.address, taskNFT.address, rewardNFT.address]);

    await assert.rejects(
      taskManager.write.initialize([registry.address, taskNFT.address, rewardNFT.address]),
      /AlreadyInitialized/
    );
  });

  it("should revert initialize with zero address", async function () {
    const [parent] = await viem.getWalletClients();

    const registry = await viem.deployContract("FamilyRegistry");
    await registry.write.initialize(["Smith Family", parent.account.address]);

    const taskNFT = await viem.deployContract("TaskNFT");
    await taskNFT.write.initialize([registry.address]);

    const taskManager = await viem.deployContract("TaskManager");

    await assert.rejects(
      taskManager.write.initialize([registry.address, taskNFT.address, zeroAddress]),
      /InvalidAddress/
    );
  });
});
```

**Step 2: Run test to verify it fails**

Run: `npx hardhat test test/core/TaskManager.ts --network hardhatMainnet`
Expected: FAIL - TaskManager constructor requires arguments

**Step 3: Modify TaskManager.sol**

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ITaskManagerInitializable} from "../interfaces/ITaskManagerInitializable.sol";
import {ITaskNFT} from "../interfaces/ITaskNFT.sol";
import {IRewardNFT} from "../interfaces/IRewardNFT.sol";
import {IFamilyRegistry} from "../interfaces/IFamilyRegistry.sol";

/**
 * @title TaskManager
 * @notice Stateless orchestrator for task completion and point allocation
 * @dev Coordinates between TaskNFT and RewardNFT contracts when a parent approves a task
 */
contract TaskManager is ITaskManagerInitializable {
    // ============ State Variables ============

    /// @notice Whether the contract has been initialized
    bool private _initialized;

    /// @notice The family registry for access control
    IFamilyRegistry public registry;

    /// @notice The TaskNFT contract
    ITaskNFT public taskNFT;

    /// @notice The RewardNFT contract
    IRewardNFT public rewardNFT;

    // ============ Modifiers ============

    /// @notice Ensures caller is a parent in the family
    modifier onlyParent() {
        if (!registry.isParent(msg.sender)) {
            revert NotParent();
        }
        _;
    }

    // ============ Initialization ============

    /// @inheritdoc ITaskManagerInitializable
    function initialize(address _registry, address _taskNFT, address _rewardNFT) external override {
        if (_initialized) {
            revert AlreadyInitialized();
        }
        if (_registry == address(0) || _taskNFT == address(0) || _rewardNFT == address(0)) {
            revert InvalidAddress();
        }
        _initialized = true;
        registry = IFamilyRegistry(_registry);
        taskNFT = ITaskNFT(_taskNFT);
        rewardNFT = IRewardNFT(_rewardNFT);
    }

    // ============ External Functions ============

    /**
     * @inheritdoc ITaskManager
     * @dev Workflow:
     *   1. Validate caller is parent
     *   2. Validate task is in ChildSigned status
     *   3. Validate reward is active (not cancelled, not unlocked)
     *   4. Validate child is eligible for reward
     *   5. Call taskNFT.completeTask() to mark complete and get points
     *   6. Call rewardNFT.addPoints() to allocate points toward reward
     *   7. Emit event
     */
    function completeTask(uint256 instanceId, uint256 rewardId) external override onlyParent {
        // Get task instance to validate status
        ITaskNFT.TaskInstance memory instance = taskNFT.getInstance(instanceId);

        // Validate task is in ChildSigned status (ready for parent approval)
        if (instance.status != ITaskNFT.TaskStatus.ChildSigned) {
            revert TaskNotReady(instanceId);
        }

        // Get reward to validate it's active
        IRewardNFT.Reward memory reward = rewardNFT.getReward(rewardId);

        // Validate reward is not cancelled and not already unlocked
        if (reward.cancelled || reward.unlocked) {
            revert RewardNotActive(rewardId);
        }

        // Validate child is eligible for this reward
        address child = instance.child;
        if (!rewardNFT.isChildEligible(rewardId, child)) {
            revert ChildNotEligibleForReward(child, rewardId);
        }

        // Complete the task in TaskNFT - returns points and child address
        (uint32 points, ) = taskNFT.completeTask(instanceId);

        // Allocate points to the reward
        rewardNFT.addPoints(rewardId, child, points);

        // Emit event
        emit TaskCompletedAndAllocated(instanceId, rewardId, child, points);
    }

    /**
     * @inheritdoc ITaskManager
     */
    function getContracts() external view override returns (
        address _registry,
        address _taskNFT,
        address _rewardNFT
    ) {
        return (address(registry), address(taskNFT), address(rewardNFT));
    }
}
```

Note: Remove `immutable` from all contract reference declarations. Remove the constructor entirely.

**Step 4: Run test to verify it passes**

Run: `npx hardhat test test/core/TaskManager.ts --network hardhatMainnet`
Expected: PASS

**Step 5: Commit**

```bash
git add contracts/core/TaskManager.sol contracts/interfaces/ITaskManagerInitializable.sol test/core/TaskManager.ts
git commit -m "feat: make TaskManager initializable for proxy pattern"
```

---

## Phase 2: Refactor FamilyFactory to Use Clones

### Task 2.1: Update IFamilyFactory Interface

**Files:**
- Modify: `contracts/interfaces/IFamilyFactory.sol`

**Step 1: Update the interface**

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/**
 * @title IFamilyFactory
 * @notice Interface for deploying complete family contract suites using minimal proxies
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

    /// @notice Addresses of implementation contracts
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
```

**Step 2: Verify file compiles**

Run: `npx hardhat compile`
Expected: Compilation successful

**Step 3: Commit**

```bash
git add contracts/interfaces/IFamilyFactory.sol
git commit -m "feat: update IFamilyFactory interface with implementation getters"
```

---

### Task 2.2: Refactor FamilyFactory to Use Clones

**Files:**
- Modify: `contracts/core/FamilyFactory.sol`
- Test: `test/core/FamilyFactory.ts`

**Step 1: Write failing test for clone-based deployment**

Add a new test at the beginning of the FamilyFactory.ts file:

```typescript
it("should use implementation contracts for cloning", async function () {
  const [parent] = await viem.getWalletClients();
  const factory = await viem.deployContract("FamilyFactory");

  const implementations = await factory.read.getImplementations();

  // All implementation addresses should be non-zero
  assert.notEqual(implementations.registry, zeroAddress);
  assert.notEqual(implementations.taskNFT, zeroAddress);
  assert.notEqual(implementations.rewardNFT, zeroAddress);
  assert.notEqual(implementations.taskManager, zeroAddress);
});
```

**Step 2: Run test to verify it fails**

Run: `npx hardhat test test/core/FamilyFactory.ts --network hardhatMainnet`
Expected: FAIL - getImplementations not found

**Step 3: Rewrite FamilyFactory.sol**

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Clones} from "@openzeppelin/contracts/proxy/Clones.sol";
import {IFamilyFactory} from "../interfaces/IFamilyFactory.sol";
import {IFamilyRegistryInitializable} from "../interfaces/IFamilyRegistryInitializable.sol";
import {ITaskNFTInitializable} from "../interfaces/ITaskNFTInitializable.sol";
import {IRewardNFTInitializable} from "../interfaces/IRewardNFTInitializable.sol";
import {ITaskManagerInitializable} from "../interfaces/ITaskManagerInitializable.sol";
import {FamilyRegistry} from "./FamilyRegistry.sol";
import {TaskNFT} from "./TaskNFT.sol";
import {RewardNFT} from "./RewardNFT.sol";
import {TaskManager} from "./TaskManager.sol";
import {EnumerableSet} from "@openzeppelin/contracts/utils/structs/EnumerableSet.sol";

/**
 * @title FamilyFactory
 * @notice Factory contract for deploying complete family contract suites using minimal proxies
 * @dev Uses EIP-1167 clones for gas-efficient deployment
 */
contract FamilyFactory is IFamilyFactory {
    using EnumerableSet for EnumerableSet.UintSet;

    // ============ State Variables ============

    /// @notice Implementation contract addresses
    ImplementationContracts private _implementations;

    /// @notice Counter for family IDs (starts at 1)
    uint256 private _familyCounter;

    /// @notice Mapping of family ID to deployed contracts
    mapping(uint256 => FamilyContracts) private _families;

    /// @notice Mapping of parent address to their family IDs
    mapping(address => EnumerableSet.UintSet) private _parentFamilies;

    // ============ Constructor ============

    constructor() {
        // Deploy implementation contracts once
        _implementations = ImplementationContracts({
            registry: address(new FamilyRegistry()),
            taskNFT: address(new TaskNFT()),
            rewardNFT: address(new RewardNFT()),
            taskManager: address(new TaskManager())
        });
    }

    // ============ View Functions ============

    /// @inheritdoc IFamilyFactory
    function getFamilyCount() external view override returns (uint256) {
        return _familyCounter;
    }

    /// @inheritdoc IFamilyFactory
    function getFamily(uint256 familyId) external view override returns (FamilyContracts memory) {
        if (familyId == 0 || familyId > _familyCounter) {
            revert FamilyNotFound(familyId);
        }
        return _families[familyId];
    }

    /// @inheritdoc IFamilyFactory
    function getFamiliesByParent(address parent) external view override returns (uint256[] memory) {
        return _parentFamilies[parent].values();
    }

    /// @inheritdoc IFamilyFactory
    function getImplementations() external view override returns (ImplementationContracts memory) {
        return _implementations;
    }

    // ============ Family Creation ============

    /// @inheritdoc IFamilyFactory
    function createFamily(
        string calldata familyName
    ) external override returns (uint256 familyId, FamilyContracts memory contracts) {
        // Validate input
        if (bytes(familyName).length == 0) {
            revert EmptyFamilyName();
        }

        // Increment family counter
        familyId = ++_familyCounter;

        // Clone and initialize FamilyRegistry
        address registryClone = Clones.clone(_implementations.registry);
        IFamilyRegistryInitializable(registryClone).initialize(familyName, msg.sender);

        // Clone and initialize TaskNFT
        address taskNFTClone = Clones.clone(_implementations.taskNFT);
        ITaskNFTInitializable(taskNFTClone).initialize(registryClone);

        // Clone and initialize RewardNFT
        address rewardNFTClone = Clones.clone(_implementations.rewardNFT);
        IRewardNFTInitializable(rewardNFTClone).initialize(registryClone);

        // Clone and initialize TaskManager
        address taskManagerClone = Clones.clone(_implementations.taskManager);
        ITaskManagerInitializable(taskManagerClone).initialize(registryClone, taskNFTClone, rewardNFTClone);

        // Configure TaskManager on TaskNFT and RewardNFT
        ITaskNFTInitializable(taskNFTClone).setTaskManager(taskManagerClone);
        IRewardNFTInitializable(rewardNFTClone).setTaskManager(taskManagerClone);

        // Store contract addresses
        contracts = FamilyContracts({
            registry: registryClone,
            taskNFT: taskNFTClone,
            rewardNFT: rewardNFTClone,
            taskManager: taskManagerClone
        });

        _families[familyId] = contracts;
        _parentFamilies[msg.sender].add(familyId);

        emit FamilyCreated(
            familyId,
            familyName,
            msg.sender,
            registryClone,
            taskNFTClone,
            rewardNFTClone,
            taskManagerClone
        );
    }
}
```

**Step 4: Run test to verify it passes**

Run: `npx hardhat test test/core/FamilyFactory.ts --network hardhatMainnet`
Expected: PASS

**Step 5: Verify contract size is under limit**

Run: `npx hardhat compile`
Check output for contract sizes - FamilyFactory should now be under 24KB

**Step 6: Commit**

```bash
git add contracts/core/FamilyFactory.sol
git commit -m "feat: refactor FamilyFactory to use EIP-1167 clones"
```

---

## Phase 3: Update Tests and Verify

### Task 3.1: Run All Core Contract Tests

**Files:**
- Test: `test/core/*.ts`

**Step 1: Run all core tests**

Run: `npx hardhat test test/core --network hardhatMainnet`
Expected: All tests PASS

**Step 2: Commit if any test file fixes were needed**

```bash
git add test/core/*.ts
git commit -m "test: update core tests for initializable contracts"
```

---

### Task 3.2: Run Integration Tests

**Files:**
- Test: `test/integration/EndToEnd.ts`

**Step 1: Run integration tests**

Run: `npx hardhat test test/integration --network hardhatMainnet`
Expected: All tests PASS

**Step 2: Commit if any test file fixes were needed**

```bash
git add test/integration/*.ts
git commit -m "test: update integration tests for clone-based factory"
```

---

### Task 3.3: Run Solidity Fuzz Tests

**Files:**
- Test: `test/solidity/*.t.sol`

**Step 1: Update fuzz test setup to use initialize**

The Solidity fuzz tests need to be updated to call `initialize()` instead of using constructor args.

In `test/solidity/FamilyRegistry.t.sol`, update setUp():

```solidity
function setUp() public {
    parent1 = address(0x1);
    parent2 = address(0x2);
    child1 = address(0x3);

    registry = new FamilyRegistry();
    vm.prank(address(this));
    registry.initialize("Test Family", parent1);
}
```

In `test/solidity/TaskNFT.t.sol`, update setUp():

```solidity
function setUp() public {
    parent = address(0x1);
    child = address(0x2);

    registry = new FamilyRegistry();
    registry.initialize("Test Family", parent);

    vm.prank(parent);
    registry.addChild(child);

    taskNFT = new TaskNFT();
    taskNFT.initialize(address(registry));
}
```

In `test/solidity/RewardNFT.t.sol`, update setUp():

```solidity
function setUp() public {
    parent = address(0x1);
    child = address(0x2);

    registry = new FamilyRegistry();
    registry.initialize("Test Family", parent);

    vm.prank(parent);
    registry.addChild(child);

    rewardNFT = new RewardNFT();
    rewardNFT.initialize(address(registry));
}
```

**Step 2: Run Solidity fuzz tests**

Run: `npx hardhat test solidity --network hardhatMainnet`
Expected: All tests PASS

**Step 3: Commit**

```bash
git add test/solidity/*.t.sol
git commit -m "test: update Solidity fuzz tests for initializable contracts"
```

---

### Task 3.4: Run Full Test Suite Without Network Flag

**Files:**
- All test files

**Step 1: Run full test suite**

Run: `npx hardhat test`
Expected: All tests PASS (contract size now under 24KB limit)

**Step 2: Verify by checking contract artifact sizes**

Run: `ls -la artifacts/contracts/core/*.sol/*.json | head -20`
Verify FamilyFactory.json is significantly smaller

**Step 3: Final commit**

```bash
git add -A
git commit -m "chore: verify all tests pass with clone-based factory"
```

---

## Summary

This plan converts FamilyFactory from directly deploying child contracts (36KB) to using EIP-1167 minimal proxies (~5KB factory + 4 implementation contracts). Each family creation now clones the implementations and initializes them, dramatically reducing gas costs for family creation while maintaining full functionality.

Key changes:
1. All child contracts (FamilyRegistry, TaskNFT, RewardNFT, TaskManager) become initializable
2. FamilyFactory deploys implementations once in constructor
3. `createFamily()` clones and initializes each contract
4. Contract interfaces extended with `*Initializable` variants

---

Plan complete and saved to `docs/plans/2024-12-07-clone-proxy-factory.md`. Two execution options:

**1. Subagent-Driven (this session)** - I dispatch fresh subagent per task, review between tasks, fast iteration

**2. Parallel Session (separate)** - Open new session with executing-plans, batch execution with checkpoints

Which approach?
