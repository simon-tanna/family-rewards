import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { network } from "hardhat";
import { getAddress, zeroAddress } from "viem";
import { deployImplementationAndClone } from "../helpers/cloneHelpers.js";

describe("RewardNFT", async function () {
  const { viem } = await network.connect();

  async function deployFixture() {
    const [parent, child1, child2, nonMember] = await viem.getWalletClients();

    // Deploy FamilyRegistry
    const registry = await viem.deployContract("FamilyRegistry", [
      "Test Family",
      parent.account.address,
    ]);

    // Deploy RewardNFT as clone (implementation has _initialized = true)
    const rewardNFTAddress = await deployImplementationAndClone(viem, "RewardNFT");
    const rewardNFT = await viem.getContractAt("RewardNFT", rewardNFTAddress);
    await rewardNFT.write.initialize([registry.address]);

    // Add children to family
    await registry.write.addChild([child1.account.address], {
      account: parent.account,
    });
    await registry.write.addChild([child2.account.address], {
      account: parent.account,
    });

    return { registry, rewardNFT, parent, child1, child2, nonMember };
  }

  describe("Reward Creation", function () {
    it("should allow parent to create a reward", async function () {
      const { rewardNFT, parent, child1 } = await deployFixture();

      await rewardNFT.write.createReward(
        [
          "Pizza Night",
          "Family pizza night reward",
          "base64image",
          300,
          [child1.account.address],
        ],
        { account: parent.account }
      );

      const reward = await rewardNFT.read.getReward([1n]);
      assert.equal(reward.name, "Pizza Night");
      assert.equal(reward.unlockPoints, 300);
      assert.equal(reward.currentPoints, 0);
      assert.equal(reward.creator, getAddress(parent.account.address));
      assert.equal(reward.unlocked, false);
    });

    it("should emit RewardCreated event", async function () {
      const { rewardNFT, parent, child1, child2 } = await deployFixture();

      await viem.assertions.emitWithArgs(
        rewardNFT.write.createReward(
          [
            "Pizza Night",
            "Family pizza night",
            "img",
            300,
            [child1.account.address, child2.account.address],
          ],
          { account: parent.account }
        ),
        rewardNFT,
        "RewardCreated",
        [
          1n,
          "Pizza Night",
          300,
          getAddress(parent.account.address),
          [
            getAddress(child1.account.address),
            getAddress(child2.account.address),
          ],
        ]
      );
    });

    it("should reject non-parent creating reward", async function () {
      const { rewardNFT, child1, nonMember } = await deployFixture();

      await assert.rejects(
        rewardNFT.write.createReward(
          ["Pizza Night", "Family pizza night", "img", 300, [child1.account.address]],
          { account: nonMember.account }
        ),
        /NotParent/
      );
    });

    it("should reject empty eligible children array", async function () {
      const { rewardNFT, parent } = await deployFixture();

      await assert.rejects(
        rewardNFT.write.createReward(
          ["Pizza Night", "Family pizza night", "img", 300, []],
          { account: parent.account }
        ),
        /NoEligibleChildren/
      );
    });

    it("should reject non-family-member as eligible child", async function () {
      const { rewardNFT, parent, nonMember } = await deployFixture();

      await assert.rejects(
        rewardNFT.write.createReward(
          [
            "Pizza Night",
            "Family pizza night",
            "img",
            300,
            [nonMember.account.address],
          ],
          { account: parent.account }
        ),
        /ChildNotFamilyMember/
      );
    });

    it("should reject invalid unlock points (0)", async function () {
      const { rewardNFT, parent, child1 } = await deployFixture();

      await assert.rejects(
        rewardNFT.write.createReward(
          ["Pizza Night", "Family pizza night", "img", 0, [child1.account.address]],
          { account: parent.account }
        ),
        /InvalidUnlockPoints/
      );
    });
  });

  describe("Reward Cancellation", function () {
    it("should allow parent to cancel reward before unlock", async function () {
      const { rewardNFT, parent, child1 } = await deployFixture();

      await rewardNFT.write.createReward(
        ["Pizza Night", "Family pizza night", "img", 300, [child1.account.address]],
        { account: parent.account }
      );
      await rewardNFT.write.cancelReward([1n], { account: parent.account });

      const reward = await rewardNFT.read.getReward([1n]);
      assert.equal(reward.cancelled, true);
    });

    it("should emit RewardCancelled event", async function () {
      const { rewardNFT, parent, child1 } = await deployFixture();

      await rewardNFT.write.createReward(
        ["Pizza Night", "Family pizza night", "img", 300, [child1.account.address]],
        { account: parent.account }
      );

      await viem.assertions.emitWithArgs(
        rewardNFT.write.cancelReward([1n], { account: parent.account }),
        rewardNFT,
        "RewardCancelled",
        [1n, getAddress(parent.account.address)]
      );
    });

    it("should reject cancelling already unlocked reward", async function () {
      const { rewardNFT, parent, child1 } = await deployFixture();
      const [, , , , mockTaskManager] = await viem.getWalletClients();

      await rewardNFT.write.setTaskManager([mockTaskManager.account.address], {
        account: parent.account,
      });
      await rewardNFT.write.createReward(
        ["Pizza Night", "Family pizza night", "img", 100, [child1.account.address]],
        { account: parent.account }
      );

      // Add enough points to unlock
      await rewardNFT.write.addPoints([1n, child1.account.address, 100], {
        account: mockTaskManager.account,
      });

      await assert.rejects(
        rewardNFT.write.cancelReward([1n], { account: parent.account }),
        /RewardAlreadyUnlocked/
      );
    });
  });

  describe("Point Addition", function () {
    it("should reject points from non-TaskManager", async function () {
      const { rewardNFT, parent, child1 } = await deployFixture();

      await rewardNFT.write.createReward(
        ["Pizza Night", "Family pizza night", "img", 300, [child1.account.address]],
        { account: parent.account }
      );

      await assert.rejects(
        rewardNFT.write.addPoints([1n, child1.account.address, 100], {
          account: parent.account,
        }),
        /NotTaskManager/
      );
    });

    it("should allow TaskManager to add points", async function () {
      const { rewardNFT, parent, child1 } = await deployFixture();
      const [, , , , mockTaskManager] = await viem.getWalletClients();

      await rewardNFT.write.setTaskManager([mockTaskManager.account.address], {
        account: parent.account,
      });
      await rewardNFT.write.createReward(
        ["Pizza Night", "Family pizza night", "img", 300, [child1.account.address]],
        { account: parent.account }
      );

      await rewardNFT.write.addPoints([1n, child1.account.address, 100], {
        account: mockTaskManager.account,
      });

      const reward = await rewardNFT.read.getReward([1n]);
      assert.equal(reward.currentPoints, 100);
    });

    it("should emit PointsAdded event", async function () {
      const { rewardNFT, parent, child1 } = await deployFixture();
      const [, , , , mockTaskManager] = await viem.getWalletClients();

      await rewardNFT.write.setTaskManager([mockTaskManager.account.address], {
        account: parent.account,
      });
      await rewardNFT.write.createReward(
        ["Pizza Night", "Family pizza night", "img", 300, [child1.account.address]],
        { account: parent.account }
      );

      await viem.assertions.emitWithArgs(
        rewardNFT.write.addPoints([1n, child1.account.address, 100], {
          account: mockTaskManager.account,
        }),
        rewardNFT,
        "PointsAdded",
        [1n, getAddress(child1.account.address), 100, 100]
      );
    });

    it("should accumulate points from multiple additions", async function () {
      const { rewardNFT, parent, child1 } = await deployFixture();
      const [, , , , mockTaskManager] = await viem.getWalletClients();

      await rewardNFT.write.setTaskManager([mockTaskManager.account.address], {
        account: parent.account,
      });
      await rewardNFT.write.createReward(
        ["Pizza Night", "Family pizza night", "img", 300, [child1.account.address]],
        { account: parent.account }
      );

      await rewardNFT.write.addPoints([1n, child1.account.address, 100], {
        account: mockTaskManager.account,
      });
      await rewardNFT.write.addPoints([1n, child1.account.address, 50], {
        account: mockTaskManager.account,
      });

      const reward = await rewardNFT.read.getReward([1n]);
      assert.equal(reward.currentPoints, 150);
    });

    it("should reject adding points for non-eligible child", async function () {
      const { rewardNFT, parent, child1, child2 } = await deployFixture();
      const [, , , , mockTaskManager] = await viem.getWalletClients();

      await rewardNFT.write.setTaskManager([mockTaskManager.account.address], {
        account: parent.account,
      });
      // Only child1 is eligible
      await rewardNFT.write.createReward(
        ["Pizza Night", "Family pizza night", "img", 300, [child1.account.address]],
        { account: parent.account }
      );

      await assert.rejects(
        rewardNFT.write.addPoints([1n, child2.account.address, 100], {
          account: mockTaskManager.account,
        }),
        /ChildNotEligible/
      );
    });
  });

  describe("Auto-Unlock", function () {
    it("should auto-unlock when threshold is reached", async function () {
      const { rewardNFT, parent, child1 } = await deployFixture();
      const [, , , , mockTaskManager] = await viem.getWalletClients();

      await rewardNFT.write.setTaskManager([mockTaskManager.account.address], {
        account: parent.account,
      });
      await rewardNFT.write.createReward(
        ["Pizza Night", "Family pizza night", "img", 100, [child1.account.address]],
        { account: parent.account }
      );

      await rewardNFT.write.addPoints([1n, child1.account.address, 100], {
        account: mockTaskManager.account,
      });

      const reward = await rewardNFT.read.getReward([1n]);
      assert.equal(reward.unlocked, true);
    });

    it("should emit RewardUnlocked event when threshold reached", async function () {
      const { rewardNFT, parent, child1 } = await deployFixture();
      const [, , , , mockTaskManager] = await viem.getWalletClients();

      await rewardNFT.write.setTaskManager([mockTaskManager.account.address], {
        account: parent.account,
      });
      await rewardNFT.write.createReward(
        ["Pizza Night", "Family pizza night", "img", 100, [child1.account.address]],
        { account: parent.account }
      );

      await viem.assertions.emitWithArgs(
        rewardNFT.write.addPoints([1n, child1.account.address, 100], {
          account: mockTaskManager.account,
        }),
        rewardNFT,
        "RewardUnlocked",
        [
          1n,
          100,
          [
            getAddress(child1.account.address),
            getAddress(parent.account.address),
          ],
        ]
      );
    });

    it("should mint NFT to all eligible children on unlock", async function () {
      const { rewardNFT, parent, child1, child2 } = await deployFixture();
      const [, , , , mockTaskManager] = await viem.getWalletClients();

      await rewardNFT.write.setTaskManager([mockTaskManager.account.address], {
        account: parent.account,
      });
      await rewardNFT.write.createReward(
        [
          "Pizza Night",
          "Family pizza night",
          "img",
          100,
          [child1.account.address, child2.account.address],
        ],
        { account: parent.account }
      );

      await rewardNFT.write.addPoints([1n, child1.account.address, 100], {
        account: mockTaskManager.account,
      });

      // Both children should have the NFT
      const balance1 = await rewardNFT.read.balanceOf([
        child1.account.address,
        1n,
      ]);
      const balance2 = await rewardNFT.read.balanceOf([
        child2.account.address,
        1n,
      ]);
      assert.equal(balance1, 1n);
      assert.equal(balance2, 1n);
    });

    it("should mint NFT to creator (parent) on unlock", async function () {
      const { rewardNFT, parent, child1 } = await deployFixture();
      const [, , , , mockTaskManager] = await viem.getWalletClients();

      await rewardNFT.write.setTaskManager([mockTaskManager.account.address], {
        account: parent.account,
      });
      await rewardNFT.write.createReward(
        ["Pizza Night", "Family pizza night", "img", 100, [child1.account.address]],
        { account: parent.account }
      );

      await rewardNFT.write.addPoints([1n, child1.account.address, 100], {
        account: mockTaskManager.account,
      });

      const parentBalance = await rewardNFT.read.balanceOf([
        parent.account.address,
        1n,
      ]);
      assert.equal(parentBalance, 1n);
    });

    it("should reject adding points to already unlocked reward", async function () {
      const { rewardNFT, parent, child1 } = await deployFixture();
      const [, , , , mockTaskManager] = await viem.getWalletClients();

      await rewardNFT.write.setTaskManager([mockTaskManager.account.address], {
        account: parent.account,
      });
      await rewardNFT.write.createReward(
        ["Pizza Night", "Family pizza night", "img", 100, [child1.account.address]],
        { account: parent.account }
      );

      await rewardNFT.write.addPoints([1n, child1.account.address, 100], {
        account: mockTaskManager.account,
      });

      await assert.rejects(
        rewardNFT.write.addPoints([1n, child1.account.address, 50], {
          account: mockTaskManager.account,
        }),
        /RewardAlreadyUnlocked/
      );
    });
  });

  describe("View Functions", function () {
    it("should return eligible children for a reward", async function () {
      const { rewardNFT, parent, child1, child2 } = await deployFixture();

      await rewardNFT.write.createReward(
        [
          "Pizza Night",
          "Family pizza night",
          "img",
          300,
          [child1.account.address, child2.account.address],
        ],
        { account: parent.account }
      );

      const eligible = await rewardNFT.read.getEligibleChildren([1n]);
      assert.equal(eligible.length, 2);
    });

    it("should check if child is eligible", async function () {
      const { rewardNFT, parent, child1, child2 } = await deployFixture();

      await rewardNFT.write.createReward(
        ["Pizza Night", "Family pizza night", "img", 300, [child1.account.address]],
        { account: parent.account }
      );

      const isEligible1 = await rewardNFT.read.isChildEligible([
        1n,
        child1.account.address,
      ]);
      const isEligible2 = await rewardNFT.read.isChildEligible([
        1n,
        child2.account.address,
      ]);

      assert.equal(isEligible1, true);
      assert.equal(isEligible2, false);
    });

    it("should return rewards a child is eligible for", async function () {
      const { rewardNFT, parent, child1, child2 } = await deployFixture();

      // Reward 1: child1 eligible
      await rewardNFT.write.createReward(
        ["Pizza Night", "Pizza", "img", 300, [child1.account.address]],
        { account: parent.account }
      );
      // Reward 2: both children eligible
      await rewardNFT.write.createReward(
        [
          "Movie Night",
          "Movie",
          "img",
          500,
          [child1.account.address, child2.account.address],
        ],
        { account: parent.account }
      );

      const child1Rewards = await rewardNFT.read.getChildRewards([
        child1.account.address,
      ]);
      const child2Rewards = await rewardNFT.read.getChildRewards([
        child2.account.address,
      ]);

      assert.equal(child1Rewards.length, 2);
      assert.equal(child2Rewards.length, 1);
    });

    it("should return only active (not cancelled, not unlocked) rewards", async function () {
      const { rewardNFT, parent, child1 } = await deployFixture();
      const [, , , , mockTaskManager] = await viem.getWalletClients();

      await rewardNFT.write.setTaskManager([mockTaskManager.account.address], {
        account: parent.account,
      });

      // Create 3 rewards
      await rewardNFT.write.createReward(
        ["Pizza", "Pizza", "img", 100, [child1.account.address]],
        { account: parent.account }
      );
      await rewardNFT.write.createReward(
        ["Movie", "Movie", "img", 200, [child1.account.address]],
        { account: parent.account }
      );
      await rewardNFT.write.createReward(
        ["Game", "Game", "img", 300, [child1.account.address]],
        { account: parent.account }
      );

      // Unlock reward 1
      await rewardNFT.write.addPoints([1n, child1.account.address, 100], {
        account: mockTaskManager.account,
      });

      // Cancel reward 2
      await rewardNFT.write.cancelReward([2n], { account: parent.account });

      const activeRewards = await rewardNFT.read.getActiveRewards();
      assert.equal(activeRewards.length, 1);
      assert.equal(activeRewards[0], 3n);
    });
  });

  describe("Edge Cases", function () {
    it("should revert createReward with MAX_UNLOCK_POINTS + 1", async function () {
      const { rewardNFT, parent, child1 } = await deployFixture();

      // MAX_UNLOCK_POINTS is 1,000,000, so 1,000,001 should fail
      await assert.rejects(
        rewardNFT.write.createReward(
          ["Pizza Night", "Family pizza night", "img", 1000001, [child1.account.address]],
          { account: parent.account }
        ),
        /InvalidUnlockPoints/
      );
    });

    it("should revert createReward with more than MAX_ELIGIBLE_CHILDREN", async function () {
      const { rewardNFT, parent } = await deployFixture();

      // MAX_ELIGIBLE_CHILDREN is 20
      // To test this, we need to pass an array with 21 addresses
      // The check happens before validating if children are family members
      // So we just need 21 addresses in the array
      const childAddresses: `0x${string}`[] = [];
      for (let i = 0; i < 21; i++) {
        childAddresses.push(`0x${(i + 100).toString(16).padStart(40, "0")}` as `0x${string}`);
      }

      // Should fail with TooManyEligibleChildren (checked before ChildNotFamilyMember)
      await assert.rejects(
        rewardNFT.write.createReward(
          ["Pizza Night", "Family pizza night", "img", 100, childAddresses],
          { account: parent.account }
        ),
        /TooManyEligibleChildren/
      );
    });

    it("should revert createReward with image larger than MAX_IMAGE_SIZE", async function () {
      const { rewardNFT, parent, child1 } = await deployFixture();

      // MAX_IMAGE_SIZE is 32768 bytes
      const largeImage = "a".repeat(32769);

      await assert.rejects(
        rewardNFT.write.createReward(
          ["Pizza Night", "Family pizza night", largeImage, 100, [child1.account.address]],
          { account: parent.account }
        ),
        /ImageTooLarge/
      );
    });

    it("should revert cancelReward for already cancelled reward", async function () {
      const { rewardNFT, parent, child1 } = await deployFixture();

      await rewardNFT.write.createReward(
        ["Pizza Night", "Family pizza night", "img", 300, [child1.account.address]],
        { account: parent.account }
      );

      // Cancel first time
      await rewardNFT.write.cancelReward([1n], { account: parent.account });

      // Try to cancel again - should fail
      await assert.rejects(
        rewardNFT.write.cancelReward([1n], { account: parent.account }),
        /RewardCancelledError/
      );
    });

    it("should handle duplicate eligible children gracefully", async function () {
      const { rewardNFT, parent, child1 } = await deployFixture();

      // Pass the same child twice - EnumerableSet.add handles this gracefully
      await rewardNFT.write.createReward(
        ["Pizza Night", "Family pizza night", "img", 100, [child1.account.address, child1.account.address]],
        { account: parent.account }
      );

      // Should only count as one eligible child due to EnumerableSet
      const eligibleChildren = await rewardNFT.read.getEligibleChildren([1n]);
      assert.equal(eligibleChildren.length, 1);
    });

    it("should unlock reward when points exactly equal threshold", async function () {
      const { rewardNFT, parent, child1 } = await deployFixture();
      const [, , , , mockTaskManager] = await viem.getWalletClients();

      await rewardNFT.write.setTaskManager([mockTaskManager.account.address], {
        account: parent.account,
      });

      await rewardNFT.write.createReward(
        ["Pizza Night", "Family pizza night", "img", 100, [child1.account.address]],
        { account: parent.account }
      );

      // Add exactly 100 points (threshold is 100)
      await rewardNFT.write.addPoints([1n, child1.account.address, 100], {
        account: mockTaskManager.account,
      });

      const reward = await rewardNFT.read.getReward([1n]);
      assert.equal(reward.unlocked, true);
      assert.equal(reward.currentPoints, 100);
    });

    it("should revert setTaskManager when already set", async function () {
      const { rewardNFT } = await deployFixture();
      const [, , , , mockTaskManager1] = await viem.getWalletClients();
      const [, , , , , mockTaskManager2] = await viem.getWalletClients();

      // Set TaskManager first time
      await rewardNFT.write.setTaskManager([mockTaskManager1.account.address]);

      // Try to set again - should fail
      await assert.rejects(
        rewardNFT.write.setTaskManager([mockTaskManager2.account.address]),
        /TaskManagerAlreadySet/
      );
    });

    it("should revert setTaskManager with zero address", async function () {
      const { rewardNFT } = await deployFixture();

      await assert.rejects(
        rewardNFT.write.setTaskManager([zeroAddress]),
        /InvalidAddress/
      );
    });

    it("should revert getReward for non-existent rewardId", async function () {
      const { rewardNFT } = await deployFixture();

      await assert.rejects(
        rewardNFT.read.getReward([9999n]),
        /RewardNotFound/
      );
    });

    it("should revert addPoints for cancelled reward", async function () {
      const { rewardNFT, parent, child1 } = await deployFixture();
      const [, , , , mockTaskManager] = await viem.getWalletClients();

      await rewardNFT.write.setTaskManager([mockTaskManager.account.address], {
        account: parent.account,
      });

      await rewardNFT.write.createReward(
        ["Pizza Night", "Family pizza night", "img", 100, [child1.account.address]],
        { account: parent.account }
      );

      // Cancel the reward
      await rewardNFT.write.cancelReward([1n], { account: parent.account });

      // Try to add points to cancelled reward
      await assert.rejects(
        rewardNFT.write.addPoints([1n, child1.account.address, 50], {
          account: mockTaskManager.account,
        }),
        /RewardCancelledError/
      );
    });

    it("should revert createReward with control characters in name", async function () {
      const { rewardNFT, parent, child1 } = await deployFixture();

      await assert.rejects(
        rewardNFT.write.createReward(
          ["Pizza\nNight", "Family pizza night", "img", 100, [child1.account.address]],
          { account: parent.account }
        ),
        /InvalidCharacters/
      );
    });
  });

  describe("Initializable", function () {
    it("should initialize with registry address", async function () {
      const [parent, child] = await viem.getWalletClients();

      // Deploy registry first using constructor (for backward compatibility test)
      const registry = await viem.deployContract("FamilyRegistry", [
        "Smith Family",
        parent.account.address,
      ]);
      await registry.write.addChild([child.account.address], { account: parent.account });

      // Deploy RewardNFT as clone
      const rewardNFTAddress = await deployImplementationAndClone(viem, "RewardNFT");
      const rewardNFT = await viem.getContractAt("RewardNFT", rewardNFTAddress);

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

      const registry = await viem.deployContract("FamilyRegistry", [
        "Smith Family",
        parent.account.address,
      ]);

      const rewardNFTAddress = await deployImplementationAndClone(viem, "RewardNFT");
      const rewardNFT = await viem.getContractAt("RewardNFT", rewardNFTAddress);
      await rewardNFT.write.initialize([registry.address]);

      await assert.rejects(
        rewardNFT.write.initialize([registry.address]),
        /AlreadyInitialized/
      );
    });

    it("should revert initialize with zero address", async function () {
      const rewardNFTAddress = await deployImplementationAndClone(viem, "RewardNFT");
      const rewardNFT = await viem.getContractAt("RewardNFT", rewardNFTAddress);

      await assert.rejects(
        rewardNFT.write.initialize([zeroAddress]),
        /InvalidAddress/
      );
    });
  });
});
