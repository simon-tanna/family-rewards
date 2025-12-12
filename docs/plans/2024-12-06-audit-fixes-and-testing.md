# Kids Rewards Contract Audit Fixes and Enhanced Testing Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.
>
> **IMPORTANT:** For all Solidity contract implementation tasks, dispatch the `solidity-contract-expert` agent via the Task tool.

**Goal:** Address security vulnerabilities identified in audit, add missing test cases, and implement Solidity fuzz tests for comprehensive coverage.

**Architecture:** Follows the existing Kids Rewards contract architecture. This plan adds bug fixes, additional TypeScript tests, and Foundry-compatible Solidity fuzz tests using Hardhat 3's native Solidity test runner.

**Tech Stack:** Solidity 0.8.28, Hardhat 3, viem, OpenZeppelin 5.x, Node.js test runner, forge-std for Solidity fuzz tests

---

## Phase 0: Critical Bug Fixes

> **Agent:** Use `solidity-contract-expert` for all contract fixes in this phase

### Task 0.1: Fix MetadataBuilder JSON Escaping (Critical)

**Files:**
- Modify: `packages/contracts/contracts/libraries/MetadataBuilder.sol`

**Problem:** The `_escapeJson` function is a no-op that returns the input unchanged. Special characters like `"`, `\`, newlines will break JSON structure.

**Step 1: Implement proper JSON escaping**

```solidity
/**
 * @notice Escape special characters for JSON strings
 * @dev Escapes quotes, backslashes, and control characters
 */
function _escapeJson(string memory s) private pure returns (string memory) {
    bytes memory b = bytes(s);
    uint256 extraLength = 0;

    // First pass: count extra bytes needed
    for (uint256 i = 0; i < b.length; i++) {
        bytes1 char = b[i];
        if (char == '"' || char == '\\') {
            extraLength++;
        } else if (char < 0x20) {
            // Control characters need \uXXXX format (5 extra chars)
            extraLength += 5;
        }
    }

    if (extraLength == 0) {
        return s;
    }

    bytes memory escaped = new bytes(b.length + extraLength);
    uint256 j = 0;

    for (uint256 i = 0; i < b.length; i++) {
        bytes1 char = b[i];
        if (char == '"') {
            escaped[j++] = '\\';
            escaped[j++] = '"';
        } else if (char == '\\') {
            escaped[j++] = '\\';
            escaped[j++] = '\\';
        } else if (char == '\n') {
            escaped[j++] = '\\';
            escaped[j++] = 'n';
        } else if (char == '\r') {
            escaped[j++] = '\\';
            escaped[j++] = 'r';
        } else if (char == '\t') {
            escaped[j++] = '\\';
            escaped[j++] = 't';
        } else if (char < 0x20) {
            // Other control characters: skip or use \uXXXX
            // For simplicity, skip them
        } else {
            escaped[j++] = char;
        }
    }

    // Trim to actual length
    bytes memory result = new bytes(j);
    for (uint256 i = 0; i < j; i++) {
        result[i] = escaped[i];
    }
    return string(result);
}
```

**Step 2: Compile and verify**

Run: `cd /Users/simontanna/Repos/github/portfolio/rewards/kids-rewards/packages/contracts && npx hardhat compile`
Expected: Compilation successful

**Step 3: Commit**

```bash
git add contracts/libraries/MetadataBuilder.sol
git commit -m "fix: implement proper JSON escaping in MetadataBuilder"
```

---

### Task 0.2: Add Constructor Parameter Validation (Critical)

**Files:**
- Modify: `packages/contracts/contracts/core/TaskNFT.sol`
- Modify: `packages/contracts/contracts/core/RewardNFT.sol`
- Modify: `packages/contracts/contracts/core/TaskManager.sol`

**Problem:** Constructors do not validate that address parameters are non-zero.

**Step 1: Update TaskNFT constructor**

```solidity
constructor(address _registry) ERC1155("") {
    if (_registry == address(0)) {
        revert InvalidAddress();
    }
    registry = IFamilyRegistry(_registry);
}
```

**Step 2: Update RewardNFT constructor** (similar pattern)

**Step 3: Update TaskManager constructor**

```solidity
constructor(address _registry, address _taskNFT, address _rewardNFT) {
    if (_registry == address(0) || _taskNFT == address(0) || _rewardNFT == address(0)) {
        revert InvalidAddress();
    }
    registry = IFamilyRegistry(_registry);
    taskNFT = ITaskNFT(_taskNFT);
    rewardNFT = IRewardNFT(_rewardNFT);
}
```

**Step 4: Add custom error to TaskManager interface if not present**

**Step 5: Run all tests**

Run: `npx hardhat test`
Expected: All tests pass

**Step 6: Commit**

```bash
git add contracts/core/TaskNFT.sol contracts/core/RewardNFT.sol contracts/core/TaskManager.sol
git commit -m "fix: add constructor parameter validation for zero addresses"
```

---

### Task 0.3: Secure setTaskManager Function (High Priority)

**Files:**
- Modify: `packages/contracts/contracts/core/TaskNFT.sol`
- Modify: `packages/contracts/contracts/core/RewardNFT.sol`

**Problem:** Any parent can change taskManager at any time, bypassing the intended workflow.

**Option Chosen:** Only allow setTaskManager to be called when taskManager is address(0) (initialization only).

**Step 1: Update TaskNFT.setTaskManager**

```solidity
error TaskManagerAlreadySet();

function setTaskManager(address _taskManager) external override {
    // Only allow initial setup
    if (taskManager != address(0)) {
        revert TaskManagerAlreadySet();
    }
    if (_taskManager == address(0)) {
        revert InvalidAddress();
    }
    taskManager = _taskManager;
}
```

**Step 2: Update RewardNFT.setTaskManager** (same pattern)

**Step 3: Update interfaces to include new error**

**Step 4: Run tests**

Run: `npx hardhat test`
Expected: All tests pass

**Step 5: Commit**

```bash
git add contracts/core/TaskNFT.sol contracts/core/RewardNFT.sol contracts/interfaces/ITaskNFT.sol contracts/interfaces/IRewardNFT.sol
git commit -m "fix: restrict setTaskManager to initialization only"
```

---

### Task 0.4: Add TaskManagerUpdated Event (Medium Priority)

**Files:**
- Modify: `packages/contracts/contracts/interfaces/ITaskNFT.sol`
- Modify: `packages/contracts/contracts/interfaces/IRewardNFT.sol`
- Modify: `packages/contracts/contracts/core/TaskNFT.sol`
- Modify: `packages/contracts/contracts/core/RewardNFT.sol`

**Step 1: Add event to interfaces**

```solidity
event TaskManagerSet(address indexed taskManager);
```

**Step 2: Emit event in setTaskManager functions**

```solidity
function setTaskManager(address _taskManager) external override {
    if (taskManager != address(0)) {
        revert TaskManagerAlreadySet();
    }
    if (_taskManager == address(0)) {
        revert InvalidAddress();
    }
    taskManager = _taskManager;
    emit TaskManagerSet(_taskManager);
}
```

**Step 3: Run tests and commit**

```bash
git add contracts/
git commit -m "feat: add TaskManagerSet event for monitoring"
```

---

### Task 0.5: Add Image Size Validation to TaskNFT (Medium Priority)

**Files:**
- Modify: `packages/contracts/contracts/core/TaskNFT.sol`

**Problem:** TaskNFT.createTemplate does not limit image size, unlike RewardNFT.

**Step 1: Add validation to createTemplate**

```solidity
function createTemplate(
    string calldata name,
    string calldata description,
    string calldata imageBase64,
    uint32 points
) external override onlyParent returns (uint256 templateId) {
    if (bytes(name).length == 0) {
        revert EmptyString();
    }
    if (points < Constants.MIN_TASK_POINTS || points > Constants.MAX_TASK_POINTS) {
        revert InvalidPoints(points, Constants.MIN_TASK_POINTS, Constants.MAX_TASK_POINTS);
    }
    // Add image size validation
    if (bytes(imageBase64).length > Constants.MAX_IMAGE_SIZE) {
        revert ImageTooLarge(bytes(imageBase64).length, Constants.MAX_IMAGE_SIZE);
    }
    // ... rest of function
}
```

**Step 2: Run tests and commit**

```bash
git add contracts/core/TaskNFT.sol
git commit -m "fix: add image size validation to TaskNFT.createTemplate"
```

---

### Task 0.6: Fix cancelProposal Error Message (Low Priority)

**Files:**
- Modify: `packages/contracts/contracts/interfaces/IFamilyRegistry.sol`
- Modify: `packages/contracts/contracts/core/FamilyRegistry.sol`

**Problem:** Uses `NotParent()` error when non-proposer tries to cancel, which is misleading.

**Step 1: Add new error to interface**

```solidity
error NotProposer(uint256 proposalId);
```

**Step 2: Update cancelProposal in FamilyRegistry**

```solidity
function cancelProposal(uint256 proposalId) external override {
    ParentProposal storage proposal = _proposals[proposalId];
    if (proposal.proposer == address(0)) {
        revert ProposalNotFound(proposalId);
    }
    if (proposal.executed) {
        revert ProposalAlreadyExecuted(proposalId);
    }
    if (proposal.proposer != msg.sender) {
        revert NotProposer(proposalId);
    }
    // ... rest of function
}
```

**Step 3: Run tests and commit**

```bash
git add contracts/
git commit -m "fix: use NotProposer error for clearer error messages"
```

---

## Phase 1: Missing TypeScript Test Cases

### Task 1.1: Add FamilyRegistry Edge Case Tests

**Files:**
- Modify: `packages/contracts/test/core/FamilyRegistry.ts`

**New test cases to add:**

```typescript
describe("Edge Cases", function () {
  it("should revert when deploying with zero address as first parent", async function () {
    await assert.rejects(
      viem.deployContract("FamilyRegistry", ["Smith Family", zeroAddress]),
      /InvalidAddress/
    );
  });

  it("should revert when MAX_PARENTS limit is reached", async function () {
    // Setup: Create registry with 5 parents (max)
    // Attempt to add 6th parent
    // Assert: Should revert with MaxParentsReached
  });

  it("should revert when MAX_CHILDREN limit is reached", async function () {
    // Setup: Add 20 children (max)
    // Attempt to add 21st child
    // Assert: Should revert with MaxChildrenReached
  });

  it("should revert proposal approval after 7 days expiry", async function () {
    // Setup: Create proposal, advance time 7+ days
    // Attempt to approve
    // Assert: Should revert with ProposalExpired
  });

  it("should return correct parent array from getParents", async function () {
    // Add multiple parents, verify getParents returns correct list
  });

  it("should return correct children array from getChildren", async function () {
    // Add multiple children, verify getChildren returns correct list
  });
});
```

**Step 1: Implement all new tests**
**Step 2: Run tests** - Expected: All pass
**Step 3: Commit** `"test: add FamilyRegistry edge case tests"`

---

### Task 1.2: Add TaskNFT Edge Case Tests

**Files:**
- Modify: `packages/contracts/test/core/TaskNFT.ts`

**New test cases:**

```typescript
describe("Edge Cases", function () {
  it("should revert createTemplate with MAX_TASK_POINTS + 1", async function () {
    // 10001 points should fail
  });

  it("should revert createTemplate with image larger than MAX_IMAGE_SIZE", async function () {
    // 32KB+ image should fail
  });

  it("should revert getTemplate for non-existent template", async function () {
    // templateId 9999 should fail
  });

  it("should revert signTaskComplete for already signed task", async function () {
    // Double-signing should fail
  });

  it("should revert cancelTask for already cancelled task", async function () {
    // Double-cancellation behavior
  });

  it("should revert setTaskManager when already set", async function () {
    // After initial setup, second call should fail
  });

  it("should revert setTaskManager with zero address", async function () {
    // Zero address should fail
  });
});
```

**Step 1: Implement tests**
**Step 2: Run tests**
**Step 3: Commit** `"test: add TaskNFT edge case tests"`

---

### Task 1.3: Add RewardNFT Edge Case Tests

**Files:**
- Modify: `packages/contracts/test/core/RewardNFT.ts`

**New test cases:**

```typescript
describe("Edge Cases", function () {
  it("should revert createReward with MAX_UNLOCK_POINTS + 1", async function () {
    // 1,000,001 points should fail
  });

  it("should revert createReward with more than MAX_ELIGIBLE_CHILDREN", async function () {
    // 21 children should fail
  });

  it("should revert createReward with image larger than MAX_IMAGE_SIZE", async function () {
    // 32KB+ image should fail
  });

  it("should revert cancelReward for already cancelled reward", async function () {
    // Double-cancellation
  });

  it("should handle duplicate eligible children gracefully", async function () {
    // Same child twice in array
  });

  it("should unlock reward when points exactly equal threshold", async function () {
    // Boundary condition: unlockPoints == currentPoints
  });

  it("should revert setTaskManager when already set", async function () {
    // After initial setup, second call should fail
  });
});
```

**Step 1: Implement tests**
**Step 2: Run tests**
**Step 3: Commit** `"test: add RewardNFT edge case tests"`

---

### Task 1.4: Add TaskManager Edge Case Tests

**Files:**
- Modify: `packages/contracts/test/core/TaskManager.ts`

**New test cases:**

```typescript
describe("Edge Cases", function () {
  it("should revert completeTask for non-existent task", async function () {
    // instanceId 9999 should fail
  });

  it("should revert completeTask for non-existent reward", async function () {
    // rewardId 9999 should fail
  });

  it("should verify getContracts returns correct addresses", async function () {
    // Already may exist, but ensure it's comprehensive
  });
});
```

**Step 1: Implement tests**
**Step 2: Run tests**
**Step 3: Commit** `"test: add TaskManager edge case tests"`

---

## Phase 2: Solidity Fuzz Tests (Hardhat 3 + Foundry-compatible)

> **Note:** Hardhat 3 supports running Foundry-compatible Solidity tests natively with `npx hardhat test solidity`

### Task 2.1: Setup forge-std Dependency

**Files:**
- Modify: `packages/contracts/package.json`

**Step 1: Install forge-std**

```bash
cd /Users/simontanna/Repos/github/portfolio/rewards/kids-rewards/packages/contracts
pnpm add -D forge-std
```

**Step 2: Create test directory**

```bash
mkdir -p test/solidity
```

**Step 3: Commit**

```bash
git add package.json pnpm-lock.yaml
git commit -m "chore: add forge-std for Solidity fuzz tests"
```

---

### Task 2.2: Create FamilyRegistry Fuzz Tests

**Files:**
- Create: `packages/contracts/test/solidity/FamilyRegistry.t.sol`

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";
import {FamilyRegistry} from "../../contracts/core/FamilyRegistry.sol";
import {IFamilyRegistry} from "../../contracts/interfaces/IFamilyRegistry.sol";

contract FamilyRegistryFuzzTest is Test {
    FamilyRegistry public registry;
    address public parent1;
    address public parent2;

    function setUp() public {
        parent1 = makeAddr("parent1");
        parent2 = makeAddr("parent2");

        vm.prank(parent1);
        registry = new FamilyRegistry("Test Family", parent1);
    }

    /// @notice Invariant: Parent count should never be zero
    function testFuzz_cannotRemoveLastParent(address[] calldata parentsToAdd) public {
        vm.assume(parentsToAdd.length > 0 && parentsToAdd.length <= 4);

        // Add parents (skip invalid addresses)
        for (uint i = 0; i < parentsToAdd.length; i++) {
            address p = parentsToAdd[i];
            if (p == address(0) || p == parent1 || registry.isParent(p) || registry.isChild(p)) continue;

            vm.prank(parent1);
            registry.proposeAddParent(p);
        }

        // Try to remove all parents - should always fail on last one
        address[] memory currentParents = registry.getParents();
        for (uint i = 0; i < currentParents.length; i++) {
            if (registry.parentCount() == 1) {
                // Should revert
                vm.expectRevert(IFamilyRegistry.CannotRemoveLastParent.selector);
                vm.prank(currentParents[i]);
                registry.proposeRemoveParent(currentParents[i]);
                break;
            }
        }

        // Invariant: always at least 1 parent
        assertTrue(registry.parentCount() >= 1);
    }

    /// @notice No address can be both parent and child
    function testFuzz_cannotBeBothParentAndChild(address addr) public {
        vm.assume(addr != address(0) && addr != parent1);

        // Add as child
        vm.prank(parent1);
        registry.addChild(addr);

        // Attempting to add as parent should fail
        vm.expectRevert(abi.encodeWithSelector(IFamilyRegistry.CannotBeBothParentAndChild.selector, addr));
        vm.prank(parent1);
        registry.proposeAddParent(addr);
    }
}
```

**Step 1: Create test file**
**Step 2: Run Solidity tests**

Run: `npx hardhat test solidity`
Expected: All fuzz tests pass

**Step 3: Commit**

```bash
git add test/solidity/FamilyRegistry.t.sol
git commit -m "test: add FamilyRegistry Solidity fuzz tests"
```

---

### Task 2.3: Create RewardNFT Fuzz Tests

**Files:**
- Create: `packages/contracts/test/solidity/RewardNFT.t.sol`

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";
import {FamilyRegistry} from "../../contracts/core/FamilyRegistry.sol";
import {RewardNFT} from "../../contracts/core/RewardNFT.sol";
import {IRewardNFT} from "../../contracts/interfaces/IRewardNFT.sol";

contract RewardNFTFuzzTest is Test {
    FamilyRegistry public registry;
    RewardNFT public rewardNFT;
    address public parent;
    address public child;
    address public taskManager;

    function setUp() public {
        parent = makeAddr("parent");
        child = makeAddr("child");
        taskManager = makeAddr("taskManager");

        registry = new FamilyRegistry("Test Family", parent);
        rewardNFT = new RewardNFT(address(registry));

        vm.prank(parent);
        registry.addChild(child);

        rewardNFT.setTaskManager(taskManager);
    }

    /// @notice Points should only increase, never overflow in practical use
    function testFuzz_pointsNeverOverflow(uint32[] calldata pointsToAdd) public {
        vm.assume(pointsToAdd.length > 0 && pointsToAdd.length <= 100);

        // Create a reward with high threshold
        address[] memory eligibleChildren = new address[](1);
        eligibleChildren[0] = child;

        vm.prank(parent);
        uint256 rewardId = rewardNFT.createReward(
            "Test Reward",
            "Test",
            "",
            type(uint32).max, // Max threshold
            eligibleChildren
        );

        uint32 totalPoints = 0;
        for (uint i = 0; i < pointsToAdd.length; i++) {
            uint32 points = pointsToAdd[i];
            if (points == 0) continue;

            // Check for overflow
            if (uint256(totalPoints) + uint256(points) > type(uint32).max) {
                // Should revert on overflow
                vm.expectRevert();
            }

            vm.prank(taskManager);
            try rewardNFT.addPoints(rewardId, child, points) {
                totalPoints += points;
            } catch {}
        }

        IRewardNFT.Reward memory reward = rewardNFT.getReward(rewardId);
        assertEq(reward.currentPoints, totalPoints);
    }

    /// @notice Reward only unlocks when threshold is reached
    function testFuzz_unlockOnlyWhenThresholdReached(
        uint32 threshold,
        uint32 points1,
        uint32 points2
    ) public {
        vm.assume(threshold > 0 && threshold <= 1_000_000);
        vm.assume(points1 > 0 && points1 <= 10_000);
        vm.assume(points2 > 0 && points2 <= 10_000);

        address[] memory eligibleChildren = new address[](1);
        eligibleChildren[0] = child;

        vm.prank(parent);
        uint256 rewardId = rewardNFT.createReward(
            "Test Reward",
            "Test",
            "",
            threshold,
            eligibleChildren
        );

        vm.prank(taskManager);
        rewardNFT.addPoints(rewardId, child, points1);

        IRewardNFT.Reward memory reward = rewardNFT.getReward(rewardId);

        if (points1 >= threshold) {
            assertTrue(reward.unlocked);
        } else {
            assertFalse(reward.unlocked);

            // Add more points if not unlocked
            if (points1 + points2 >= threshold) {
                vm.prank(taskManager);
                rewardNFT.addPoints(rewardId, child, points2);
                reward = rewardNFT.getReward(rewardId);
                assertTrue(reward.unlocked);
            }
        }
    }
}
```

**Step 1: Create test file**
**Step 2: Run Solidity tests**

Run: `npx hardhat test solidity`
Expected: All fuzz tests pass

**Step 3: Commit**

```bash
git add test/solidity/RewardNFT.t.sol
git commit -m "test: add RewardNFT Solidity fuzz tests"
```

---

### Task 2.4: Create TaskNFT Fuzz Tests

**Files:**
- Create: `packages/contracts/test/solidity/TaskNFT.t.sol`

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";
import {FamilyRegistry} from "../../contracts/core/FamilyRegistry.sol";
import {TaskNFT} from "../../contracts/core/TaskNFT.sol";
import {ITaskNFT} from "../../contracts/interfaces/ITaskNFT.sol";

contract TaskNFTFuzzTest is Test {
    FamilyRegistry public registry;
    TaskNFT public taskNFT;
    address public parent;
    address public child;
    address public taskManager;

    function setUp() public {
        parent = makeAddr("parent");
        child = makeAddr("child");
        taskManager = makeAddr("taskManager");

        registry = new FamilyRegistry("Test Family", parent);
        taskNFT = new TaskNFT(address(registry));

        vm.prank(parent);
        registry.addChild(child);

        taskNFT.setTaskManager(taskManager);
    }

    /// @notice Task status transitions are valid
    function testFuzz_validStatusTransitions(uint8 action) public {
        action = uint8(bound(action, 0, 3));

        // Create template
        vm.prank(parent);
        uint256 templateId = taskNFT.createTemplate("Task", "Desc", "", 100);

        // Mint task
        vm.prank(parent);
        uint256 instanceId = taskNFT.mintTask(templateId, child);

        // Initial status is Active
        ITaskNFT.TaskInstance memory instance = taskNFT.getInstance(instanceId);
        assertEq(uint8(instance.status), uint8(ITaskNFT.TaskStatus.Active));

        if (action == 0) {
            // Child signs -> ChildSigned
            vm.prank(child);
            taskNFT.signTaskComplete(instanceId);
            instance = taskNFT.getInstance(instanceId);
            assertEq(uint8(instance.status), uint8(ITaskNFT.TaskStatus.ChildSigned));
        } else if (action == 1) {
            // Parent cancels -> Cancelled
            vm.prank(parent);
            taskNFT.cancelTask(instanceId);
            instance = taskNFT.getInstance(instanceId);
            assertEq(uint8(instance.status), uint8(ITaskNFT.TaskStatus.Cancelled));
        } else if (action == 2) {
            // Child signs, then TaskManager completes -> Completed
            vm.prank(child);
            taskNFT.signTaskComplete(instanceId);
            vm.prank(taskManager);
            taskNFT.completeTask(instanceId);
            instance = taskNFT.getInstance(instanceId);
            assertEq(uint8(instance.status), uint8(ITaskNFT.TaskStatus.Completed));
        }
    }

    /// @notice Points are within valid range
    function testFuzz_pointsInValidRange(uint32 points) public {
        if (points < 1 || points > 10_000) {
            vm.expectRevert();
        }

        vm.prank(parent);
        try taskNFT.createTemplate("Task", "Desc", "", points) returns (uint256 templateId) {
            ITaskNFT.TaskTemplate memory template = taskNFT.getTemplate(templateId);
            assertGe(template.points, 1);
            assertLe(template.points, 10_000);
        } catch {}
    }
}
```

**Step 1: Create test file**
**Step 2: Run Solidity tests**
**Step 3: Commit**

```bash
git add test/solidity/TaskNFT.t.sol
git commit -m "test: add TaskNFT Solidity fuzz tests"
```

---

## Phase 3: FamilyFactory Implementation (Updated)

> **Agent:** Use `solidity-contract-expert` for implementation

### Task 3.1: Implement FamilyFactory Contract

**Files:**
- Create: `packages/contracts/contracts/core/FamilyFactory.sol`
- Create: `packages/contracts/test/core/FamilyFactory.ts`

**Implementation Notes (from original plan + audit findings):**
- Full deployment (not clones) for V1
- Keep creator mapping on-chain
- Accept overpayment (no refunds)
- Deploy order: Registry -> TaskNFT -> RewardNFT -> TaskManager
- Wire contracts together using setTaskManager (first-call allowed)
- Emit FamilyCreated event with all addresses
- Add constructor parameter validation
- Use OpenZeppelin Ownable for admin functions

**Step 1: Create FamilyFactory.sol**

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {IFamilyFactory} from "../interfaces/IFamilyFactory.sol";
import {FamilyRegistry} from "./FamilyRegistry.sol";
import {TaskNFT} from "./TaskNFT.sol";
import {RewardNFT} from "./RewardNFT.sol";
import {TaskManager} from "./TaskManager.sol";

contract FamilyFactory is IFamilyFactory, Ownable {
    mapping(uint256 => FamilyBundle) private _families;
    mapping(address => uint256[]) private _creatorFamilies;
    uint256 private _familyCount;
    uint256 public override creationFee;

    constructor() Ownable(msg.sender) {}

    function createFamily(string calldata familyName) external payable override returns (uint256 familyId) {
        if (bytes(familyName).length == 0) {
            revert EmptyFamilyName();
        }
        if (msg.value < creationFee) {
            revert InsufficientPayment(creationFee, msg.value);
        }

        // Deploy all contracts
        FamilyRegistry registry = new FamilyRegistry(familyName, msg.sender);
        TaskNFT taskNFT = new TaskNFT(address(registry));
        RewardNFT rewardNFT = new RewardNFT(address(registry));
        TaskManager taskManager = new TaskManager(
            address(registry),
            address(taskNFT),
            address(rewardNFT)
        );

        // Wire TaskManager to NFT contracts
        taskNFT.setTaskManager(address(taskManager));
        rewardNFT.setTaskManager(address(taskManager));

        // Store bundle
        familyId = ++_familyCount;
        _families[familyId] = FamilyBundle({
            registry: address(registry),
            taskNFT: address(taskNFT),
            rewardNFT: address(rewardNFT),
            taskManager: address(taskManager)
        });
        _creatorFamilies[msg.sender].push(familyId);

        emit FamilyCreated(
            familyId,
            msg.sender,
            familyName,
            address(registry),
            address(taskNFT),
            address(rewardNFT),
            address(taskManager)
        );
    }

    function getFamily(uint256 familyId) external view override returns (FamilyBundle memory) {
        if (familyId == 0 || familyId > _familyCount) {
            revert FamilyNotFound(familyId);
        }
        return _families[familyId];
    }

    function getFamilyCount() external view override returns (uint256) {
        return _familyCount;
    }

    function getCreatorFamilies(address creator) external view override returns (uint256[] memory) {
        return _creatorFamilies[creator];
    }

    function setCreationFee(uint256 newFee) external override onlyOwner {
        uint256 oldFee = creationFee;
        creationFee = newFee;
        emit CreationFeeUpdated(oldFee, newFee);
    }

    function withdraw() external override onlyOwner {
        uint256 balance = address(this).balance;
        payable(owner()).transfer(balance);
    }
}
```

**Step 2: Create comprehensive tests**
**Step 3: Run tests**
**Step 4: Commit**

```bash
git add contracts/core/FamilyFactory.sol test/core/FamilyFactory.ts
git commit -m "feat: implement FamilyFactory contract"
```

---

## Phase 4: Integration Tests (Updated)

### Task 4.1: End-to-End Integration Test

**Files:**
- Create: `packages/contracts/test/integration/EndToEnd.ts`

**Test Flow:**
1. Create family via factory
2. Verify creator is registered as parent
3. Add child to family
4. Create task template (100 points)
5. Create reward (300 points unlock, child eligible)
6. Mint 3 tasks to child
7. Child signs all 3 tasks complete
8. Parent completes tasks via TaskManager, allocating to reward
9. Verify reward unlocks after 3rd task
10. Verify child and parent both have reward NFT
11. Verify task NFTs (trophies) remain with child

**Additional Integration Tests:**
- Multiple families isolation test
- Parent removal during active tasks
- Child removal with active tasks
- Multiple rewards with overlapping eligible children

**Step 1: Create integration test file**
**Step 2: Run all tests**
**Step 3: Commit**

```bash
git add test/integration/EndToEnd.ts
git commit -m "test: add end-to-end integration tests"
```

---

## Summary

| Phase | Tasks | Priority |
|-------|-------|----------|
| 0. Bug Fixes | 6 | Critical/High |
| 1. Missing Tests | 4 | Medium |
| 2. Solidity Fuzz Tests | 4 | Medium |
| 3. FamilyFactory | 1 | High |
| 4. Integration | 1 | Medium |
| **Total** | **16** | |

**Run Order:**
1. Phase 0 first (security fixes)
2. Phases 1-2 can run in parallel
3. Phase 3 depends on Phase 0.3 (setTaskManager fix)
4. Phase 4 depends on Phase 3

---

## Test Commands

```bash
# Run all tests
npx hardhat test

# Run TypeScript tests only
npx hardhat test nodejs

# Run Solidity fuzz tests only
npx hardhat test solidity

# Run specific test file
npx hardhat test test/core/FamilyRegistry.ts
```
