# Kids Rewards Contract Design

## Overview

A parent-child rewards system using NFTs with multi-signature task completion. Parents create tasks and rewards, children complete tasks to earn points, and rewards auto-mint when point thresholds are reached.

## Core Design Decisions

| Decision | Choice | Rationale |
|----------|--------|-----------|
| Point allocation | Flexible - parent chooses reward at completion | Gives parents flexibility |
| Points per task | All-or-nothing to single reward | Simplicity |
| Signature mechanism | On-chain transactions | Transparency, simpler UX on L2 |
| Task templates | Reusable - mint same template multiple times | Recurring chores without recreation |
| Completed tasks | Keep as trophies in child's wallet | Proof of accomplishment |
| Family structure | Multi-parent, 2-of-N for parent changes | Supports two-parent households |
| Child membership | Single family per child | Simplicity, clear ownership |
| Rewards | Shared - multiple children contribute to pool | Family goals (e.g., "trip to zoo") |
| Reward minting | Auto-mint when threshold reached | Instant gratification |
| Family creation | Factory with optional fee | Spam prevention, control |
| Modifications | Cancel only (no edits) | Flexibility without complexity |

## Contract Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                        FamilyFactory                            │
│  - Creates new families (deploys contract bundle)               │
│  - Collects optional creation fee                               │
│  - Maintains registry of all families                           │
└─────────────────────────────────────────────────────────────────┘
                                │
                                │ deploys
                                ▼
┌─────────────────────────────────────────────────────────────────┐
│                      Per-Family Contracts                       │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│  ┌─────────────────┐    ┌─────────────────┐                    │
│  │ FamilyRegistry  │◄───│   TaskManager   │                    │
│  │                 │    │                 │                    │
│  │ - Parent list   │    │ - Completion    │                    │
│  │ - Child list    │    │   flow          │                    │
│  │ - 2-of-N parent │    │ - Signature     │                    │
│  │   changes       │    │   validation    │                    │
│  └─────────────────┘    │ - Point         │                    │
│          ▲              │   allocation    │                    │
│          │              └────────┬────────┘                    │
│          │                       │                             │
│          │              ┌────────┴────────┐                    │
│          │              ▼                 ▼                    │
│          │    ┌─────────────────┐ ┌─────────────────┐          │
│          │    │    TaskNFT      │ │   RewardNFT     │          │
│          │    │   (ERC-1155)    │ │   (ERC-1155)    │          │
│          └────┤                 │ │                 │          │
│               │ - Task templates│ │ - Reward defs   │          │
│               │ - Task instances│ │ - Point tracking│          │
│               │ - Completion    │ │ - Auto-mint     │          │
│               │   status        │ │   on threshold  │          │
│               └─────────────────┘ └─────────────────┘          │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
```

## Contracts

### 1. FamilyFactory

**Purpose:** Deploy and track family contract bundles.

**State:**
- `familyCount` - Total families created
- `families` - Mapping of family ID to FamilyRegistry address
- `creationFee` - Optional fee for family creation
- `owner` - Factory owner (can update fee)

**Functions:**
- `createFamily()` - Deploy new family bundle, returns family ID
- `getFamily(familyId)` - Get FamilyRegistry address
- `setCreationFee(fee)` - Owner can update fee
- `withdrawFees()` - Owner can withdraw collected fees

### 2. FamilyRegistry

**Purpose:** Manage parent/child relationships for a single family.

**State:**
- `parents` - EnumerableSet of parent addresses
- `children` - EnumerableSet of child addresses
- `pendingParentAdditions` - Proposals to add parents (need 2 sigs)
- `pendingParentRemovals` - Proposals to remove parents (need 2 sigs)

**Functions:**
- `addChild(address)` - Any parent can add a child
- `removeChild(address)` - Any parent can remove a child
- `proposeAddParent(address)` - Start 2-of-N process to add parent
- `approveAddParent(address)` - Second parent approves addition
- `proposeRemoveParent(address)` - Start 2-of-N process to remove parent
- `approveRemoveParent(address)` - Second parent approves removal
- `isParent(address)` - Check if address is parent
- `isChild(address)` - Check if address is child
- `getParents()` - List all parents
- `getChildren()` - List all children

**Access Control:**
- Only parents can modify family membership
- Parent changes require 2-of-N approval
- Child changes require 1-of-N approval

### 3. TaskNFT (ERC-1155)

**Purpose:** Manage task templates and instances.

**State:**
- `taskTemplates` - Mapping of template ID to TaskTemplate struct
- `taskInstances` - Mapping of instance ID to TaskInstance struct
- `templateCount` - Counter for template IDs
- `instanceCount` - Counter for instance IDs

**Structs:**
```solidity
struct TaskTemplate {
    string name;
    string goal;
    uint256 pointsValue;
    string imageBase64;
    address creator;      // Parent who created it
    bool cancelled;
}

struct TaskInstance {
    uint256 templateId;
    address assignedTo;   // Child address
    bool childSigned;
    bool parentSigned;
    bool completed;
    bool cancelled;
    uint256 rewardId;     // Set when points allocated (0 = unallocated)
}
```

**Functions:**
- `createTemplate(name, goal, points, image)` - Parent creates reusable template
- `mintTask(templateId, childAddress)` - Parent mints task instance to child
- `markChildComplete(instanceId)` - Child signs task as done
- `markParentComplete(instanceId, rewardId)` - Parent approves and allocates points
- `cancelTemplate(templateId)` - Parent cancels template
- `cancelInstance(instanceId)` - Parent cancels specific instance
- `getTasksByChild(address)` - List tasks for a child
- `getPendingApprovals()` - List tasks awaiting parent approval

**Events:**
- `TemplateCreated(templateId, creator, name, points)`
- `TaskMinted(instanceId, templateId, child)`
- `TaskChildSigned(instanceId, child)`
- `TaskCompleted(instanceId, rewardId, points)`
- `TaskCancelled(instanceId)`

### 4. RewardNFT (ERC-1155)

**Purpose:** Manage rewards and auto-mint on threshold.

**State:**
- `rewards` - Mapping of reward ID to Reward struct
- `rewardCount` - Counter for reward IDs
- `childPoints` - Mapping of reward ID => child address => points contributed

**Structs:**
```solidity
struct Reward {
    string name;
    string description;
    string imageBase64;
    uint256 unlockPoints;
    uint256 currentPoints;
    address creator;
    address[] eligibleChildren;
    bool unlocked;
    bool cancelled;
}
```

**Functions:**
- `createReward(name, desc, image, unlockPoints, children[])` - Parent creates reward
- `addPoints(rewardId, childAddress, points)` - Called by TaskManager on completion
- `cancelReward(rewardId)` - Parent cancels (only if not unlocked)
- `getRewardsByChild(address)` - List rewards child is eligible for
- `getRewardProgress(rewardId)` - Get current vs required points

**Auto-mint Logic:**
When `addPoints()` pushes `currentPoints >= unlockPoints`:
1. Set `unlocked = true`
2. Mint reward NFT to each eligible child
3. Mint reward NFT to creator (parent)
4. Emit `RewardUnlocked` event

**Events:**
- `RewardCreated(rewardId, creator, name, unlockPoints)`
- `PointsAdded(rewardId, child, points, newTotal)`
- `RewardUnlocked(rewardId, recipients[])`
- `RewardCancelled(rewardId)`

### 5. TaskManager

**Purpose:** Orchestrate task completion and point allocation.

**State:**
- `registry` - Reference to FamilyRegistry
- `taskNFT` - Reference to TaskNFT
- `rewardNFT` - Reference to RewardNFT

**Functions:**
- `completeTask(instanceId, rewardId)` - Parent completes task and allocates points

**Completion Flow:**
1. Verify caller is a parent (via registry)
2. Verify task instance exists and child has signed
3. Verify child is eligible for the specified reward
4. Verify reward is not cancelled or already unlocked
5. Mark task as completed in TaskNFT
6. Call RewardNFT.addPoints() to allocate points
7. Emit completion event

**Events:**
- `TaskCompletedAndAllocated(instanceId, rewardId, child, points)`

## Data Flow

### Task Completion Flow

```
1. Parent creates task template
   └─► TaskNFT.createTemplate()

2. Parent mints task to child
   └─► TaskNFT.mintTask()
   └─► Child receives ERC-1155 token

3. Child completes task IRL, signs on-chain
   └─► TaskNFT.markChildComplete()
   └─► Task status: childSigned = true

4. Parent reviews and approves
   └─► TaskManager.completeTask(instanceId, rewardId)
   └─► Validates signatures and eligibility
   └─► TaskNFT updates: completed = true
   └─► RewardNFT.addPoints()
   └─► If threshold met: auto-mint to all eligible
```

### Reward Unlock Flow

```
1. Parent creates reward with children list
   └─► RewardNFT.createReward()

2. Points accumulate from completed tasks
   └─► RewardNFT.addPoints() called by TaskManager

3. When currentPoints >= unlockPoints
   └─► unlocked = true
   └─► Mint to each eligible child
   └─► Mint to creator
   └─► Emit RewardUnlocked event
```

## Security Considerations

1. **Access Control**: All state-changing functions check caller is parent/child via FamilyRegistry
2. **Reentrancy**: Use checks-effects-interactions pattern, especially in auto-mint
3. **Integer Overflow**: Solidity 0.8+ handles this, but validate point values
4. **Parent Collusion**: 2-of-N for parent changes prevents single-parent takeover
5. **Child Impersonation**: Tasks are minted to specific addresses, only that address can sign

## Gas Optimization Notes

1. Use ERC-1155 for batch operations
2. Store metadata as base64 on-chain (no IPFS dependency)
3. Use EnumerableSet for parent/child lists (per senior dev recommendation)
4. Consider storage packing for structs
5. Custom errors instead of revert strings

## Open Questions for Implementation

1. Should TaskManager be a separate contract or merged into TaskNFT?
2. Maximum number of parents/children per family?
3. Should there be a limit on points per task or per reward?
4. Event indexing strategy for frontend queries?
