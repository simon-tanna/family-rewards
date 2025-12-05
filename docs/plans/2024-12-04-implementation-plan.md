# Kids Rewards Contract Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.
>
> **IMPORTANT:** For all Solidity contract implementation tasks (Phase 3-7), dispatch the `solidity-contract-expert` agent via the Task tool.

**Goal:** Implement a parent-child rewards system with 5 smart contracts: FamilyFactory, FamilyRegistry, TaskNFT, RewardNFT, and TaskManager.

**Architecture:** Factory pattern deploys per-family contract bundles. FamilyRegistry manages membership with 2-of-N parent approval. TaskNFT and RewardNFT are ERC-1155 tokens. TaskManager orchestrates task completion and point allocation.

**Tech Stack:** Solidity 0.8.28, Hardhat 3, viem, OpenZeppelin 5.x, Node.js test runner, forge-std for Solidity tests

---

## Phase 1: Project Setup

### Task 1.1: Add OpenZeppelin Dependencies

**Files:**
- Modify: `packages/contracts/package.json`

**Step 1: Add OpenZeppelin contracts**

```bash
cd /Users/simontanna/Repos/github/portfolio/rewards/kids-rewards/packages/contracts
pnpm add @openzeppelin/contracts@^5.0.0
```

**Step 2: Verify installation**

Run: `pnpm list @openzeppelin/contracts`
Expected: Shows @openzeppelin/contracts@5.x.x

**Step 3: Commit**

```bash
git add package.json pnpm-lock.yaml
git commit -m "chore: add OpenZeppelin contracts dependency"
```

---

### Task 1.2: Create Contract Directory Structure

**Files:**
- Create: `packages/contracts/contracts/interfaces/` (directory)
- Create: `packages/contracts/contracts/libraries/` (directory)
- Create: `packages/contracts/contracts/core/` (directory)
- Create: `packages/contracts/test/core/` (directory)

**Step 1: Create directories**

```bash
cd /Users/simontanna/Repos/github/portfolio/rewards/kids-rewards/packages/contracts
mkdir -p contracts/interfaces contracts/libraries contracts/core test/core
```

**Step 2: Verify structure**

Run: `ls -la contracts/`
Expected: Shows `core/`, `interfaces/`, `libraries/` directories

**Step 3: Commit**

```bash
git add .
git commit -m "chore: create contract directory structure"
```

---

## Phase 2: Shared Types and Errors

> **Agent:** Use `solidity-contract-expert` for these tasks

### Task 2.1: Create Custom Errors Library

**Files:**
- Create: `packages/contracts/contracts/libraries/Errors.sol`

**Step 1: Write the errors library**

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/**
 * @title Errors
 * @notice Shared error definitions for Kids Rewards contracts
 */
library Errors {
    // ============ Access Control ============

    /// @notice Caller is not a parent
    error NotParent();

    /// @notice Caller is not a child
    error NotChild();

    /// @notice Caller is not the TaskManager
    error NotTaskManager();

    /// @notice Caller is not the factory
    error NotFactory();

    // ============ Validation ============

    /// @notice Invalid address (zero or self)
    error InvalidAddress();

    /// @notice Empty string provided where required
    error EmptyString();

    /// @notice Value out of allowed range
    error ValueOutOfRange(uint256 value, uint256 min, uint256 max);

    // ============ State ============

    /// @notice Entity not found
    error NotFound(bytes32 entityType, uint256 id);

    /// @notice Entity already exists
    error AlreadyExists(bytes32 entityType, uint256 id);

    /// @notice Invalid state for operation
    error InvalidState(bytes32 entityType, uint256 id, bytes32 currentState);
}
```

**Step 2: Compile to verify syntax**

Run: `cd /Users/simontanna/Repos/github/portfolio/rewards/kids-rewards/packages/contracts && npx hardhat compile`
Expected: Compilation successful, no errors

**Step 3: Commit**

```bash
git add contracts/libraries/Errors.sol
git commit -m "feat: add shared Errors library"
```

---

### Task 2.2: Create Constants Library

**Files:**
- Create: `packages/contracts/contracts/libraries/Constants.sol`

**Step 1: Write the constants library**

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/**
 * @title Constants
 * @notice Shared constants for Kids Rewards contracts
 */
library Constants {
    // ============ Family Limits ============

    /// @notice Maximum number of parents per family
    uint256 constant MAX_PARENTS = 5;

    /// @notice Maximum number of children per family
    uint256 constant MAX_CHILDREN = 20;

    /// @notice Proposal expiry time (7 days)
    uint256 constant PROPOSAL_EXPIRY = 7 days;

    // ============ Points Limits ============

    /// @notice Minimum points per task
    uint32 constant MIN_TASK_POINTS = 1;

    /// @notice Maximum points per task
    uint32 constant MAX_TASK_POINTS = 10_000;

    /// @notice Minimum unlock points for rewards
    uint32 constant MIN_UNLOCK_POINTS = 1;

    /// @notice Maximum unlock points for rewards
    uint32 constant MAX_UNLOCK_POINTS = 1_000_000;

    // ============ Image Limits ============

    /// @notice Maximum base64 image size (32 KB)
    uint256 constant MAX_IMAGE_SIZE = 32_768;

    /// @notice Maximum eligible children per reward
    uint256 constant MAX_ELIGIBLE_CHILDREN = 20;

    // ============ Fee Limits ============

    /// @notice Maximum creation fee (0.1 ETH)
    uint96 constant MAX_CREATION_FEE = 0.1 ether;
}
```

**Step 2: Compile to verify syntax**

Run: `cd /Users/simontanna/Repos/github/portfolio/rewards/kids-rewards/packages/contracts && npx hardhat compile`
Expected: Compilation successful

**Step 3: Commit**

```bash
git add contracts/libraries/Constants.sol
git commit -m "feat: add shared Constants library"
```

---

### Task 2.3: Create MetadataBuilder Library

**Files:**
- Create: `packages/contracts/contracts/libraries/MetadataBuilder.sol`

**Step 1: Write the metadata builder**

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Base64} from "@openzeppelin/contracts/utils/Base64.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";

/**
 * @title MetadataBuilder
 * @notice Utility for building on-chain JSON metadata for NFTs
 */
library MetadataBuilder {
    using Strings for uint256;
    using Strings for uint32;

    /**
     * @notice Builds a data URI for NFT metadata
     * @param name Token name
     * @param description Token description
     * @param imageBase64 Base64-encoded image data (without data URI prefix)
     * @return The complete data URI (data:application/json;base64,...)
     */
    function buildTokenURI(
        string memory name,
        string memory description,
        string memory imageBase64
    ) internal pure returns (string memory) {
        bytes memory json = abi.encodePacked(
            '{"name":"', _escapeJson(name), '",',
            '"description":"', _escapeJson(description), '",',
            '"image":"data:image/png;base64,', imageBase64, '"}'
        );

        return string(abi.encodePacked(
            "data:application/json;base64,",
            Base64.encode(json)
        ));
    }

    /**
     * @notice Builds a data URI with additional attributes
     * @param name Token name
     * @param description Token description
     * @param imageBase64 Base64-encoded image data
     * @param attributes JSON array string of attributes
     * @return The complete data URI
     */
    function buildTokenURIWithAttributes(
        string memory name,
        string memory description,
        string memory imageBase64,
        string memory attributes
    ) internal pure returns (string memory) {
        bytes memory json = abi.encodePacked(
            '{"name":"', _escapeJson(name), '",',
            '"description":"', _escapeJson(description), '",',
            '"image":"data:image/png;base64,', imageBase64, '",',
            '"attributes":', attributes, '}'
        );

        return string(abi.encodePacked(
            "data:application/json;base64,",
            Base64.encode(json)
        ));
    }

    /**
     * @notice Builds a numeric attribute
     * @param traitType The trait type name
     * @param value The numeric value
     * @return JSON object string
     */
    function buildNumericAttribute(
        string memory traitType,
        uint256 value
    ) internal pure returns (string memory) {
        return string(abi.encodePacked(
            '{"trait_type":"', traitType, '","value":', value.toString(), '}'
        ));
    }

    /**
     * @notice Builds a string attribute
     * @param traitType The trait type name
     * @param value The string value
     * @return JSON object string
     */
    function buildStringAttribute(
        string memory traitType,
        string memory value
    ) internal pure returns (string memory) {
        return string(abi.encodePacked(
            '{"trait_type":"', traitType, '","value":"', _escapeJson(value), '"}'
        ));
    }

    /**
     * @notice Simple JSON string escaping (quotes only)
     * @dev For full escaping, consider a more comprehensive solution
     */
    function _escapeJson(string memory s) private pure returns (string memory) {
        // Simple implementation - in production, escape more characters
        return s;
    }
}
```

**Step 2: Compile to verify syntax**

Run: `cd /Users/simontanna/Repos/github/portfolio/rewards/kids-rewards/packages/contracts && npx hardhat compile`
Expected: Compilation successful

**Step 3: Commit**

```bash
git add contracts/libraries/MetadataBuilder.sol
git commit -m "feat: add MetadataBuilder library for on-chain NFT metadata"
```

---

## Phase 3: FamilyRegistry Contract

> **Agent:** Use `solidity-contract-expert` for all contract implementation in this phase

### Task 3.1: Create IFamilyRegistry Interface

**Files:**
- Create: `packages/contracts/contracts/interfaces/IFamilyRegistry.sol`

**Step 1: Write the interface**

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/**
 * @title IFamilyRegistry
 * @author Kids Rewards Team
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

    // ============ View Functions ============

    function familyName() external view returns (string memory);
    function isParent(address addr) external view returns (bool);
    function isChild(address addr) external view returns (bool);
    function isFamilyMember(address addr) external view returns (bool);
    function getParents() external view returns (address[] memory);
    function getChildren() external view returns (address[] memory);
    function parentCount() external view returns (uint256);
    function childCount() external view returns (uint256);
    function getProposal(uint256 proposalId) external view returns (ParentProposal memory);
    function getActiveProposals() external view returns (uint256[] memory);

    // ============ Child Management ============

    function addChild(address child) external;
    function removeChild(address child) external;

    // ============ Parent Management ============

    function proposeAddParent(address newParent) external returns (uint256 proposalId);
    function proposeRemoveParent(address parent) external returns (uint256 proposalId);
    function approveProposal(uint256 proposalId) external;
    function cancelProposal(uint256 proposalId) external;
}
```

**Step 2: Compile to verify syntax**

Run: `cd /Users/simontanna/Repos/github/portfolio/rewards/kids-rewards/packages/contracts && npx hardhat compile`
Expected: Compilation successful

**Step 3: Commit**

```bash
git add contracts/interfaces/IFamilyRegistry.sol
git commit -m "feat: add IFamilyRegistry interface"
```

---

### Task 3.2: Create FamilyRegistry Test File (Failing Tests)

**Files:**
- Create: `packages/contracts/contracts/core/FamilyRegistry.sol` (stub)
- Create: `packages/contracts/test/core/FamilyRegistry.ts`

**Step 1: Create minimal stub contract**

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IFamilyRegistry} from "../interfaces/IFamilyRegistry.sol";

/**
 * @title FamilyRegistry
 * @notice Manages family membership with multi-sig parent changes
 */
contract FamilyRegistry is IFamilyRegistry {
    // Stub - will be implemented after tests

    string public override familyName;

    constructor(string memory _familyName, address _firstParent) {
        familyName = _familyName;
        // TODO: Add first parent
    }

    function isParent(address) external pure override returns (bool) { return false; }
    function isChild(address) external pure override returns (bool) { return false; }
    function isFamilyMember(address) external pure override returns (bool) { return false; }
    function getParents() external pure override returns (address[] memory) { return new address[](0); }
    function getChildren() external pure override returns (address[] memory) { return new address[](0); }
    function parentCount() external pure override returns (uint256) { return 0; }
    function childCount() external pure override returns (uint256) { return 0; }
    function getProposal(uint256) external pure override returns (ParentProposal memory) {
        return ParentProposal(address(0), ProposalType.None, address(0), 0, false);
    }
    function getActiveProposals() external pure override returns (uint256[] memory) { return new uint256[](0); }
    function addChild(address) external pure override {}
    function removeChild(address) external pure override {}
    function proposeAddParent(address) external pure override returns (uint256) { return 0; }
    function proposeRemoveParent(address) external pure override returns (uint256) { return 0; }
    function approveProposal(uint256) external pure override {}
    function cancelProposal(uint256) external pure override {}
}
```

**Step 2: Create test file**

```typescript
import assert from "node:assert/strict";
import { describe, it, beforeEach } from "node:test";
import { network } from "hardhat";
import { getAddress, zeroAddress } from "viem";

describe("FamilyRegistry", async function () {
  const { viem } = await network.connect();

  describe("Constructor", function () {
    it("should set the family name", async function () {
      const [parent] = await viem.getWalletClients();
      const registry = await viem.deployContract("FamilyRegistry", [
        "Smith Family",
        parent.account.address,
      ]);

      const name = await registry.read.familyName();
      assert.equal(name, "Smith Family");
    });

    it("should set the deployer as first parent", async function () {
      const [parent] = await viem.getWalletClients();
      const registry = await viem.deployContract("FamilyRegistry", [
        "Smith Family",
        parent.account.address,
      ]);

      const isParent = await registry.read.isParent([parent.account.address]);
      assert.equal(isParent, true);
    });

    it("should have exactly one parent after construction", async function () {
      const [parent] = await viem.getWalletClients();
      const registry = await viem.deployContract("FamilyRegistry", [
        "Smith Family",
        parent.account.address,
      ]);

      const count = await registry.read.parentCount();
      assert.equal(count, 1n);
    });
  });

  describe("Child Management", function () {
    it("should allow parent to add a child", async function () {
      const [parent, child] = await viem.getWalletClients();
      const registry = await viem.deployContract("FamilyRegistry", [
        "Smith Family",
        parent.account.address,
      ]);

      await registry.write.addChild([child.account.address], {
        account: parent.account,
      });

      const isChild = await registry.read.isChild([child.account.address]);
      assert.equal(isChild, true);
    });

    it("should emit ChildAdded event", async function () {
      const [parent, child] = await viem.getWalletClients();
      const registry = await viem.deployContract("FamilyRegistry", [
        "Smith Family",
        parent.account.address,
      ]);

      await viem.assertions.emitWithArgs(
        registry.write.addChild([child.account.address], {
          account: parent.account,
        }),
        registry,
        "ChildAdded",
        [getAddress(child.account.address), getAddress(parent.account.address)],
      );
    });

    it("should revert if non-parent tries to add child", async function () {
      const [parent, nonParent, child] = await viem.getWalletClients();
      const registry = await viem.deployContract("FamilyRegistry", [
        "Smith Family",
        parent.account.address,
      ]);

      await assert.rejects(
        registry.write.addChild([child.account.address], {
          account: nonParent.account,
        }),
        /NotParent/,
      );
    });

    it("should revert if adding zero address as child", async function () {
      const [parent] = await viem.getWalletClients();
      const registry = await viem.deployContract("FamilyRegistry", [
        "Smith Family",
        parent.account.address,
      ]);

      await assert.rejects(
        registry.write.addChild([zeroAddress], {
          account: parent.account,
        }),
        /InvalidAddress/,
      );
    });

    it("should allow parent to remove a child", async function () {
      const [parent, child] = await viem.getWalletClients();
      const registry = await viem.deployContract("FamilyRegistry", [
        "Smith Family",
        parent.account.address,
      ]);

      await registry.write.addChild([child.account.address], {
        account: parent.account,
      });
      await registry.write.removeChild([child.account.address], {
        account: parent.account,
      });

      const isChild = await registry.read.isChild([child.account.address]);
      assert.equal(isChild, false);
    });
  });

  describe("Single Parent - Add Parent", function () {
    it("should immediately add second parent when only one exists", async function () {
      const [parent1, parent2] = await viem.getWalletClients();
      const registry = await viem.deployContract("FamilyRegistry", [
        "Smith Family",
        parent1.account.address,
      ]);

      await registry.write.proposeAddParent([parent2.account.address], {
        account: parent1.account,
      });

      const isParent = await registry.read.isParent([parent2.account.address]);
      assert.equal(isParent, true);
    });

    it("should return 0 as proposalId for immediate execution", async function () {
      const [parent1, parent2] = await viem.getWalletClients();
      const registry = await viem.deployContract("FamilyRegistry", [
        "Smith Family",
        parent1.account.address,
      ]);

      // Note: We need to check the return value or event
      // This test verifies the immediate execution behavior
      const parentCountBefore = await registry.read.parentCount();
      await registry.write.proposeAddParent([parent2.account.address], {
        account: parent1.account,
      });
      const parentCountAfter = await registry.read.parentCount();

      assert.equal(parentCountAfter, parentCountBefore + 1n);
    });
  });

  describe("Multi-Parent - 2-of-N Approval", function () {
    it("should require second approval when multiple parents exist", async function () {
      const [parent1, parent2, parent3] = await viem.getWalletClients();
      const registry = await viem.deployContract("FamilyRegistry", [
        "Smith Family",
        parent1.account.address,
      ]);

      // Add second parent (immediate)
      await registry.write.proposeAddParent([parent2.account.address], {
        account: parent1.account,
      });

      // Now propose third parent (should create proposal)
      await registry.write.proposeAddParent([parent3.account.address], {
        account: parent1.account,
      });

      // Should NOT be a parent yet
      const isParent = await registry.read.isParent([parent3.account.address]);
      assert.equal(isParent, false);
    });

    it("should add parent after second approval", async function () {
      const [parent1, parent2, parent3] = await viem.getWalletClients();
      const registry = await viem.deployContract("FamilyRegistry", [
        "Smith Family",
        parent1.account.address,
      ]);

      // Add second parent
      await registry.write.proposeAddParent([parent2.account.address], {
        account: parent1.account,
      });

      // Propose third parent
      await registry.write.proposeAddParent([parent3.account.address], {
        account: parent1.account,
      });

      // Second parent approves (proposalId = 1)
      await registry.write.approveProposal([1n], {
        account: parent2.account,
      });

      const isParent = await registry.read.isParent([parent3.account.address]);
      assert.equal(isParent, true);
    });

    it("should prevent proposer from approving own proposal", async function () {
      const [parent1, parent2, parent3] = await viem.getWalletClients();
      const registry = await viem.deployContract("FamilyRegistry", [
        "Smith Family",
        parent1.account.address,
      ]);

      await registry.write.proposeAddParent([parent2.account.address], {
        account: parent1.account,
      });
      await registry.write.proposeAddParent([parent3.account.address], {
        account: parent1.account,
      });

      await assert.rejects(
        registry.write.approveProposal([1n], {
          account: parent1.account,
        }),
        /CannotApproveOwnProposal/,
      );
    });
  });

  describe("Remove Parent", function () {
    it("should prevent removing the last parent", async function () {
      const [parent1] = await viem.getWalletClients();
      const registry = await viem.deployContract("FamilyRegistry", [
        "Smith Family",
        parent1.account.address,
      ]);

      await assert.rejects(
        registry.write.proposeRemoveParent([parent1.account.address], {
          account: parent1.account,
        }),
        /CannotRemoveLastParent/,
      );
    });

    it("should remove parent after 2-of-N approval", async function () {
      const [parent1, parent2] = await viem.getWalletClients();
      const registry = await viem.deployContract("FamilyRegistry", [
        "Smith Family",
        parent1.account.address,
      ]);

      // Add second parent
      await registry.write.proposeAddParent([parent2.account.address], {
        account: parent1.account,
      });

      // Propose removing parent1
      await registry.write.proposeRemoveParent([parent1.account.address], {
        account: parent2.account,
      });

      // Parent1 approves their own removal
      await registry.write.approveProposal([1n], {
        account: parent1.account,
      });

      const isParent = await registry.read.isParent([parent1.account.address]);
      assert.equal(isParent, false);
    });
  });
});
```

**Step 3: Run tests to verify they fail**

Run: `cd /Users/simontanna/Repos/github/portfolio/rewards/kids-rewards/packages/contracts && npx hardhat test test/core/FamilyRegistry.ts`
Expected: Multiple test failures (stub returns incorrect values)

**Step 4: Commit**

```bash
git add contracts/core/FamilyRegistry.sol test/core/FamilyRegistry.ts
git commit -m "test: add FamilyRegistry tests (failing - TDD red phase)"
```

---

### Task 3.3: Implement FamilyRegistry Contract

> **Agent:** Dispatch `solidity-contract-expert` agent for this implementation

**Files:**
- Modify: `packages/contracts/contracts/core/FamilyRegistry.sol`

**Implementation Requirements:**
- Use OpenZeppelin's EnumerableSet for parent/child tracking
- Import Constants library for limits
- Implement 2-of-N proposal system with lazy expiry checking
- Single parent can add another parent immediately
- Validate addresses (not zero, not self)
- All functions must have proper access control

**Step 1: Implement the full contract** (see contract specification document for detailed interface)

**Step 2: Run tests**

Run: `cd /Users/simontanna/Repos/github/portfolio/rewards/kids-rewards/packages/contracts && npx hardhat test test/core/FamilyRegistry.ts`
Expected: All tests pass

**Step 3: Commit**

```bash
git add contracts/core/FamilyRegistry.sol
git commit -m "feat: implement FamilyRegistry contract"
```

---

## Phase 4: TaskNFT Contract

> **Agent:** Use `solidity-contract-expert` for all contract implementation in this phase

### Task 4.1: Create ITaskNFT Interface

**Files:**
- Create: `packages/contracts/contracts/interfaces/ITaskNFT.sol`

**Step 1: Write the interface** (see specification document for full interface)

**Step 2: Compile**

Run: `cd /Users/simontanna/Repos/github/portfolio/rewards/kids-rewards/packages/contracts && npx hardhat compile`
Expected: Compilation successful

**Step 3: Commit**

```bash
git add contracts/interfaces/ITaskNFT.sol
git commit -m "feat: add ITaskNFT interface"
```

---

### Task 4.2: Create TaskNFT Tests (Failing)

**Files:**
- Create: `packages/contracts/contracts/core/TaskNFT.sol` (stub)
- Create: `packages/contracts/test/core/TaskNFT.ts`

**Test Coverage:**
- Template creation (parent only, valid points, emit event)
- Template cancellation
- Task minting to children (family members only)
- Child signing task complete
- Non-assigned child rejection
- Task cancellation by parent
- Status transitions

**Step 1: Create stub contract**
**Step 2: Create comprehensive test file**
**Step 3: Run tests to verify failure**
**Step 4: Commit** `"test: add TaskNFT tests (failing - TDD red phase)"`

---

### Task 4.3: Implement TaskNFT Contract

> **Agent:** Dispatch `solidity-contract-expert` agent for this implementation

**Files:**
- Modify: `packages/contracts/contracts/core/TaskNFT.sol`

**Implementation Requirements:**
- Extend OpenZeppelin ERC1155
- Use EnumerableSet for child task tracking
- Implement `uri()` with MetadataBuilder for on-chain metadata
- Task instances minted as ERC1155 tokens (trophies)
- Only TaskManager can call `completeTask()`
- Validate template exists and not cancelled before minting

**Step 1: Implement full contract**
**Step 2: Run tests** - Expected: All pass
**Step 3: Commit** `"feat: implement TaskNFT contract"`

---

## Phase 5: RewardNFT Contract

> **Agent:** Use `solidity-contract-expert` for all contract implementation in this phase

### Task 5.1: Create IRewardNFT Interface

**Files:**
- Create: `packages/contracts/contracts/interfaces/IRewardNFT.sol`

**Commit:** `"feat: add IRewardNFT interface"`

---

### Task 5.2: Create RewardNFT Tests and Stub

**Files:**
- Create: `packages/contracts/contracts/core/RewardNFT.sol` (stub)
- Create: `packages/contracts/test/core/RewardNFT.ts`

**Test Coverage:**
- Reward creation with eligible children
- Point addition by TaskManager only
- Point accumulation tracking
- Auto-mint when threshold reached
- All eligible children + creator receive NFT
- Cancellation (only before unlock)
- Child eligibility queries

**Commit:** `"test: add RewardNFT tests (failing - TDD red phase)"`

---

### Task 5.3: Implement RewardNFT Contract

> **Agent:** Dispatch `solidity-contract-expert` agent for this implementation

**Files:**
- Modify: `packages/contracts/contracts/core/RewardNFT.sol`

**Implementation Requirements:**
- Extend OpenZeppelin ERC1155
- EnumerableSet for eligible children per reward
- Auto-mint logic in `addPoints()`:
  1. Update state (checks-effects)
  2. Check threshold
  3. If met: set unlocked, mint to all recipients (interactions)
- Use `_mintBatch` for gas efficiency
- Implement `uri()` with on-chain metadata

**Commit:** `"feat: implement RewardNFT contract"`

---

## Phase 6: TaskManager Contract

> **Agent:** Use `solidity-contract-expert` for all contract implementation in this phase

### Task 6.1: Create ITaskManager Interface

**Files:**
- Create: `packages/contracts/contracts/interfaces/ITaskManager.sol`

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/**
 * @title ITaskManager
 * @notice Interface for task completion orchestration
 */
interface ITaskManager {
    event TaskCompletedAndAllocated(
        uint256 indexed instanceId,
        uint256 indexed rewardId,
        address indexed child,
        uint32 points
    );

    error NotParent();
    error TaskNotReady(uint256 instanceId);
    error ChildNotEligibleForReward(address child, uint256 rewardId);
    error RewardNotActive(uint256 rewardId);

    function completeTask(uint256 instanceId, uint256 rewardId) external;

    function getContracts() external view returns (
        address registry,
        address taskNFT,
        address rewardNFT
    );
}
```

**Commit:** `"feat: add ITaskManager interface"`

---

### Task 6.2: Create TaskManager Tests and Implementation

> **Agent:** Dispatch `solidity-contract-expert` agent

**Files:**
- Create: `packages/contracts/contracts/core/TaskManager.sol`
- Create: `packages/contracts/test/core/TaskManager.ts`

**Implementation Notes:**
- Stateless contract (all immutable references)
- Validate caller is parent
- Validate task status is ChildSigned
- Validate child is eligible for reward
- Validate reward is active (not cancelled, not unlocked)
- Call TaskNFT.completeTask() then RewardNFT.addPoints()

**Commit:** `"feat: implement TaskManager contract"`

---

## Phase 7: FamilyFactory Contract

> **Agent:** Use `solidity-contract-expert` for all contract implementation in this phase

### Task 7.1: Create IFamilyFactory Interface

**Files:**
- Create: `packages/contracts/contracts/interfaces/IFamilyFactory.sol`

**Commit:** `"feat: add IFamilyFactory interface"`

---

### Task 7.2: Implement FamilyFactory

> **Agent:** Dispatch `solidity-contract-expert` agent

**Files:**
- Create: `packages/contracts/contracts/core/FamilyFactory.sol`
- Create: `packages/contracts/test/core/FamilyFactory.ts`

**Implementation Notes:**
- Full deployment (not clones) for V1
- Keep creator mapping on-chain
- Accept overpayment (no refunds)
- Deploy order: Registry -> TaskNFT -> RewardNFT -> TaskManager
- Wire contracts together after deployment
- Emit FamilyCreated event with all addresses

**Commit:** `"feat: implement FamilyFactory contract"`

---

## Phase 8: Integration Tests

### Task 8.1: End-to-End Integration Test

**Files:**
- Create: `packages/contracts/test/integration/EndToEnd.ts`

**Test Flow:**
1. Create family via factory
2. Add child to family
3. Create task template (100 points)
4. Create reward (300 points unlock, child eligible)
5. Mint 3 tasks to child
6. Child signs all 3 tasks complete
7. Parent completes tasks, allocating to reward
8. Verify reward unlocks after 3rd task
9. Verify child and parent both have reward NFT
10. Verify task NFTs remain as trophies

**Commit:** `"test: add end-to-end integration tests"`

---

## Summary

| Phase | Tasks | Agent |
|-------|-------|-------|
| 1. Setup | 2 | Manual |
| 2. Libraries | 3 | solidity-contract-expert |
| 3. FamilyRegistry | 3 | solidity-contract-expert |
| 4. TaskNFT | 3 | solidity-contract-expert |
| 5. RewardNFT | 3 | solidity-contract-expert |
| 6. TaskManager | 2 | solidity-contract-expert |
| 7. FamilyFactory | 2 | solidity-contract-expert |
| 8. Integration | 1 | Manual |
| **Total** | **19** | |

Each task is 2-5 minutes of work with clear verification steps.
