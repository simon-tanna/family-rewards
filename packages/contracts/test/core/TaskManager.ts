import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { network } from "hardhat";
import { getAddress, zeroAddress } from "viem";
import { deployImplementationAndClone } from "../helpers/cloneHelpers.js";

describe("TaskManager", async function () {
  const { viem } = await network.connect();

  async function deployFixture() {
    const [parent, child, nonMember] = await viem.getWalletClients();

    // Deploy FamilyRegistry (still uses constructor for now)
    const registry = await viem.deployContract("FamilyRegistry", [
      "Test Family",
      parent.account.address,
    ]);

    // Deploy TaskNFT as clone and get typed contract instance
    const taskNFTAddress = await deployImplementationAndClone(viem, "TaskNFT");
    const taskNFT = await viem.getContractAt("TaskNFT", taskNFTAddress);
    await taskNFT.write.initialize([registry.address]);

    // Deploy RewardNFT as clone and get typed contract instance
    const rewardNFTAddress = await deployImplementationAndClone(viem, "RewardNFT");
    const rewardNFT = await viem.getContractAt("RewardNFT", rewardNFTAddress);
    await rewardNFT.write.initialize([registry.address]);

    // Deploy TaskManager as clone and get typed contract instance
    const taskManagerAddress = await deployImplementationAndClone(viem, "TaskManager");
    const taskManager = await viem.getContractAt("TaskManager", taskManagerAddress);

    await taskManager.write.initialize([registry.address, taskNFT.address, rewardNFT.address]);

    // Set TaskManager address on TaskNFT and RewardNFT
    await taskNFT.write.setTaskManager([taskManager.address], {
      account: parent.account,
    });
    await rewardNFT.write.setTaskManager([taskManager.address], {
      account: parent.account,
    });

    // Add child to family
    await registry.write.addChild([child.account.address], {
      account: parent.account,
    });

    return { registry, taskNFT, rewardNFT, taskManager, parent, child, nonMember };
  }

  /**
   * Helper to set up a complete task workflow:
   * - Create task template
   * - Mint task to child
   * - Child signs task complete
   * - Create reward with child as eligible
   */
  async function setupTaskAndReward(
    taskNFT: Awaited<ReturnType<typeof deployFixture>>["taskNFT"],
    rewardNFT: Awaited<ReturnType<typeof deployFixture>>["rewardNFT"],
    parent: Awaited<ReturnType<typeof deployFixture>>["parent"],
    child: Awaited<ReturnType<typeof deployFixture>>["child"],
    taskPoints: number = 100,
    rewardUnlockPoints: number = 100
  ) {
    // Create task template
    await taskNFT.write.createTemplate(
      ["Clean Room", "Clean your room thoroughly", "base64image", taskPoints],
      { account: parent.account }
    );

    // Mint task to child
    await taskNFT.write.mintTask([1n, child.account.address], {
      account: parent.account,
    });

    // Child signs task complete
    await taskNFT.write.signTaskComplete([1n], { account: child.account });

    // Create reward with child as eligible
    await rewardNFT.write.createReward(
      [
        "Pizza Night",
        "Family pizza night reward",
        "base64image",
        rewardUnlockPoints,
        [child.account.address],
      ],
      { account: parent.account }
    );
  }

  describe("Constructor", function () {
    it("should store contract addresses correctly", async function () {
      const { registry, taskNFT, rewardNFT, taskManager } = await deployFixture();

      const contracts = await taskManager.read.getContracts();
      assert.equal(contracts[0], getAddress(registry.address));
      assert.equal(contracts[1], getAddress(taskNFT.address));
      assert.equal(contracts[2], getAddress(rewardNFT.address));
    });
  });

  describe("completeTask - Access Control", function () {
    it("should revert if caller is not parent", async function () {
      const { taskNFT, rewardNFT, taskManager, parent, child, nonMember } = await deployFixture();

      await setupTaskAndReward(taskNFT, rewardNFT, parent, child);

      // Non-member tries to complete task
      await assert.rejects(
        taskManager.write.completeTask([1n, 1n], { account: nonMember.account }),
        /NotParent/
      );
    });

    it("should revert if child tries to complete their own task", async function () {
      const { taskNFT, rewardNFT, taskManager, parent, child } = await deployFixture();

      await setupTaskAndReward(taskNFT, rewardNFT, parent, child);

      // Child tries to complete their own task
      await assert.rejects(
        taskManager.write.completeTask([1n, 1n], { account: child.account }),
        /NotParent/
      );
    });
  });

  describe("completeTask - Task Status Validation", function () {
    it("should revert if task status is Active (not signed by child)", async function () {
      const { taskNFT, rewardNFT, taskManager, parent, child } = await deployFixture();

      // Create task template
      await taskNFT.write.createTemplate(
        ["Clean Room", "Clean your room", "img", 100],
        { account: parent.account }
      );

      // Mint task to child (but don't sign it)
      await taskNFT.write.mintTask([1n, child.account.address], {
        account: parent.account,
      });

      // Create reward
      await rewardNFT.write.createReward(
        ["Pizza Night", "Pizza reward", "img", 100, [child.account.address]],
        { account: parent.account }
      );

      // Try to complete task that hasn't been signed
      await assert.rejects(
        taskManager.write.completeTask([1n, 1n], { account: parent.account }),
        /TaskNotReady/
      );
    });

    it("should revert if task is already Completed", async function () {
      const { taskNFT, rewardNFT, taskManager, parent, child } = await deployFixture();

      await setupTaskAndReward(taskNFT, rewardNFT, parent, child);

      // Complete the task
      await taskManager.write.completeTask([1n, 1n], { account: parent.account });

      // Create another reward for a second attempt
      await rewardNFT.write.createReward(
        ["Movie Night", "Movie reward", "img", 100, [child.account.address]],
        { account: parent.account }
      );

      // Try to complete the same task again
      await assert.rejects(
        taskManager.write.completeTask([1n, 2n], { account: parent.account }),
        /TaskNotReady/
      );
    });

    it("should revert if task is Cancelled", async function () {
      const { taskNFT, rewardNFT, taskManager, parent, child } = await deployFixture();

      // Create task template
      await taskNFT.write.createTemplate(
        ["Clean Room", "Clean your room", "img", 100],
        { account: parent.account }
      );

      // Mint task to child
      await taskNFT.write.mintTask([1n, child.account.address], {
        account: parent.account,
      });

      // Child signs task
      await taskNFT.write.signTaskComplete([1n], { account: child.account });

      // Parent cancels task
      await taskNFT.write.cancelTask([1n], { account: parent.account });

      // Create reward
      await rewardNFT.write.createReward(
        ["Pizza Night", "Pizza reward", "img", 100, [child.account.address]],
        { account: parent.account }
      );

      // Try to complete cancelled task
      await assert.rejects(
        taskManager.write.completeTask([1n, 1n], { account: parent.account }),
        /TaskNotReady/
      );
    });
  });

  describe("completeTask - Reward Validation", function () {
    it("should revert if reward is cancelled", async function () {
      const { taskNFT, rewardNFT, taskManager, parent, child } = await deployFixture();

      await setupTaskAndReward(taskNFT, rewardNFT, parent, child);

      // Cancel the reward
      await rewardNFT.write.cancelReward([1n], { account: parent.account });

      // Try to complete task with cancelled reward
      await assert.rejects(
        taskManager.write.completeTask([1n, 1n], { account: parent.account }),
        /RewardNotActive/
      );
    });

    it("should revert if reward is already unlocked", async function () {
      const { taskNFT, rewardNFT, taskManager, parent, child } = await deployFixture();

      // Create task with 200 points
      await setupTaskAndReward(taskNFT, rewardNFT, parent, child, 200, 100);

      // Complete first task - this will unlock the reward (200 points >= 100 threshold)
      await taskManager.write.completeTask([1n, 1n], { account: parent.account });

      // Create another task
      await taskNFT.write.mintTask([1n, child.account.address], {
        account: parent.account,
      });
      await taskNFT.write.signTaskComplete([2n], { account: child.account });

      // Try to complete second task with already unlocked reward
      await assert.rejects(
        taskManager.write.completeTask([2n, 1n], { account: parent.account }),
        /RewardNotActive/
      );
    });

    it("should revert if child is not eligible for reward", async function () {
      const { registry, taskNFT, rewardNFT, taskManager, parent, child } = await deployFixture();

      // Add a second child
      const [, , , anotherChild] = await viem.getWalletClients();
      await registry.write.addChild([anotherChild.account.address], {
        account: parent.account,
      });

      // Create task and assign to first child
      await taskNFT.write.createTemplate(
        ["Clean Room", "Clean your room", "img", 100],
        { account: parent.account }
      );
      await taskNFT.write.mintTask([1n, child.account.address], {
        account: parent.account,
      });
      await taskNFT.write.signTaskComplete([1n], { account: child.account });

      // Create reward ONLY for the second child
      await rewardNFT.write.createReward(
        ["Pizza Night", "Pizza reward", "img", 100, [anotherChild.account.address]],
        { account: parent.account }
      );

      // Try to complete task with reward child is not eligible for
      await assert.rejects(
        taskManager.write.completeTask([1n, 1n], { account: parent.account }),
        /ChildNotEligibleForReward/
      );
    });
  });

  describe("completeTask - Success Cases", function () {
    it("should successfully complete task and add points", async function () {
      const { taskNFT, rewardNFT, taskManager, parent, child } = await deployFixture();

      // Task worth 50 points, reward needs 100
      await setupTaskAndReward(taskNFT, rewardNFT, parent, child, 50, 100);

      // Complete the task
      await taskManager.write.completeTask([1n, 1n], { account: parent.account });

      // Verify task is completed
      const instance = await taskNFT.read.getInstance([1n]);
      assert.equal(instance.status, 2); // TaskStatus.Completed

      // Verify points were added to reward
      const reward = await rewardNFT.read.getReward([1n]);
      assert.equal(reward.currentPoints, 50);
      assert.equal(reward.unlocked, false);
    });

    it("should emit TaskCompletedAndAllocated event", async function () {
      const { taskNFT, rewardNFT, taskManager, parent, child } = await deployFixture();

      await setupTaskAndReward(taskNFT, rewardNFT, parent, child, 100, 200);

      await viem.assertions.emitWithArgs(
        taskManager.write.completeTask([1n, 1n], { account: parent.account }),
        taskManager,
        "TaskCompletedAndAllocated",
        [1n, 1n, getAddress(child.account.address), 100]
      );
    });

    it("should correctly allocate points from task to reward", async function () {
      const { taskNFT, rewardNFT, taskManager, parent, child } = await deployFixture();

      // Create task template with 75 points
      await taskNFT.write.createTemplate(
        ["Clean Room", "Clean your room", "img", 75],
        { account: parent.account }
      );

      // Mint task to child and sign
      await taskNFT.write.mintTask([1n, child.account.address], {
        account: parent.account,
      });
      await taskNFT.write.signTaskComplete([1n], { account: child.account });

      // Create reward with 200 point threshold
      await rewardNFT.write.createReward(
        ["Pizza Night", "Pizza reward", "img", 200, [child.account.address]],
        { account: parent.account }
      );

      // Complete task
      await taskManager.write.completeTask([1n, 1n], { account: parent.account });

      // Verify exact points were added
      const reward = await rewardNFT.read.getReward([1n]);
      assert.equal(reward.currentPoints, 75);
    });

    it("should trigger reward unlock if points threshold reached", async function () {
      const { taskNFT, rewardNFT, taskManager, parent, child } = await deployFixture();

      // Task worth 100 points, reward needs 100
      await setupTaskAndReward(taskNFT, rewardNFT, parent, child, 100, 100);

      // Complete the task
      await taskManager.write.completeTask([1n, 1n], { account: parent.account });

      // Verify reward is unlocked
      const reward = await rewardNFT.read.getReward([1n]);
      assert.equal(reward.unlocked, true);
      assert.equal(reward.currentPoints, 100);

      // Verify child received reward NFT
      const childBalance = await rewardNFT.read.balanceOf([child.account.address, 1n]);
      assert.equal(childBalance, 1n);

      // Verify parent received reward NFT
      const parentBalance = await rewardNFT.read.balanceOf([parent.account.address, 1n]);
      assert.equal(parentBalance, 1n);
    });

    it("should trigger reward unlock if points exceed threshold", async function () {
      const { taskNFT, rewardNFT, taskManager, parent, child } = await deployFixture();

      // Task worth 150 points, reward needs 100
      await setupTaskAndReward(taskNFT, rewardNFT, parent, child, 150, 100);

      // Complete the task
      await taskManager.write.completeTask([1n, 1n], { account: parent.account });

      // Verify reward is unlocked
      const reward = await rewardNFT.read.getReward([1n]);
      assert.equal(reward.unlocked, true);
      assert.equal(reward.currentPoints, 150);
    });

    it("should mint task trophy NFT to child on completion", async function () {
      const { taskNFT, rewardNFT, taskManager, parent, child } = await deployFixture();

      await setupTaskAndReward(taskNFT, rewardNFT, parent, child);

      // Complete the task
      await taskManager.write.completeTask([1n, 1n], { account: parent.account });

      // Verify child received task trophy NFT
      const balance = await taskNFT.read.balanceOf([child.account.address, 1n]);
      assert.equal(balance, 1n);
    });
  });

  describe("completeTask - Multiple Tasks and Rewards", function () {
    it("should accumulate points across multiple tasks for same reward", async function () {
      const { taskNFT, rewardNFT, taskManager, parent, child } = await deployFixture();

      // Create task template with 50 points
      await taskNFT.write.createTemplate(
        ["Clean Room", "Clean your room", "img", 50],
        { account: parent.account }
      );

      // Create reward with 120 point threshold
      await rewardNFT.write.createReward(
        ["Pizza Night", "Pizza reward", "img", 120, [child.account.address]],
        { account: parent.account }
      );

      // Mint first task, sign, and complete
      await taskNFT.write.mintTask([1n, child.account.address], {
        account: parent.account,
      });
      await taskNFT.write.signTaskComplete([1n], { account: child.account });
      await taskManager.write.completeTask([1n, 1n], { account: parent.account });

      // Check points after first task
      let reward = await rewardNFT.read.getReward([1n]);
      assert.equal(reward.currentPoints, 50);
      assert.equal(reward.unlocked, false);

      // Mint second task, sign, and complete
      await taskNFT.write.mintTask([1n, child.account.address], {
        account: parent.account,
      });
      await taskNFT.write.signTaskComplete([2n], { account: child.account });
      await taskManager.write.completeTask([2n, 1n], { account: parent.account });

      // Check points after second task
      reward = await rewardNFT.read.getReward([1n]);
      assert.equal(reward.currentPoints, 100);
      assert.equal(reward.unlocked, false);

      // Mint third task, sign, and complete - this should unlock reward
      await taskNFT.write.mintTask([1n, child.account.address], {
        account: parent.account,
      });
      await taskNFT.write.signTaskComplete([3n], { account: child.account });
      await taskManager.write.completeTask([3n, 1n], { account: parent.account });

      // Check reward is now unlocked
      reward = await rewardNFT.read.getReward([1n]);
      assert.equal(reward.currentPoints, 150);
      assert.equal(reward.unlocked, true);
    });

    it("should allow allocating same task points to different rewards", async function () {
      const { registry, taskNFT, rewardNFT, taskManager, parent, child } = await deployFixture();

      // We need two children for this test, each with their own task
      const [, , , anotherChild] = await viem.getWalletClients();
      await registry.write.addChild([anotherChild.account.address], {
        account: parent.account,
      });

      // Create task template with 100 points
      await taskNFT.write.createTemplate(
        ["Clean Room", "Clean your room", "img", 100],
        { account: parent.account }
      );

      // Create two rewards - one for each child
      await rewardNFT.write.createReward(
        ["Pizza Night", "Pizza for child1", "img", 100, [child.account.address]],
        { account: parent.account }
      );
      await rewardNFT.write.createReward(
        ["Movie Night", "Movie for child2", "img", 100, [anotherChild.account.address]],
        { account: parent.account }
      );

      // Mint task to first child, sign, and complete (allocate to reward 1)
      await taskNFT.write.mintTask([1n, child.account.address], {
        account: parent.account,
      });
      await taskNFT.write.signTaskComplete([1n], { account: child.account });
      await taskManager.write.completeTask([1n, 1n], { account: parent.account });

      // Mint task to second child, sign, and complete (allocate to reward 2)
      await taskNFT.write.mintTask([1n, anotherChild.account.address], {
        account: parent.account,
      });
      await taskNFT.write.signTaskComplete([2n], { account: anotherChild.account });
      await taskManager.write.completeTask([2n, 2n], { account: parent.account });

      // Verify both rewards are unlocked
      const reward1 = await rewardNFT.read.getReward([1n]);
      const reward2 = await rewardNFT.read.getReward([2n]);
      assert.equal(reward1.unlocked, true);
      assert.equal(reward2.unlocked, true);
    });
  });

  describe("Edge Cases", function () {
    it("should revert completeTask for non-existent task instance", async function () {
      const { rewardNFT, taskManager, parent, child } = await deployFixture();

      // Create a reward
      await rewardNFT.write.createReward(
        ["Pizza Night", "Family pizza night", "img", 100, [child.account.address]],
        { account: parent.account }
      );

      // Try to complete task with non-existent instanceId 9999
      // This should fail because getInstance returns empty instance (templateId == 0)
      await assert.rejects(
        taskManager.write.completeTask([9999n, 1n], { account: parent.account }),
        /TaskNotReady/
      );
    });

    it("should revert completeTask for non-existent reward", async function () {
      const { taskNFT, taskManager, parent, child } = await deployFixture();

      // Create task and sign it
      await taskNFT.write.createTemplate(
        ["Clean Room", "Clean your room", "img", 100],
        { account: parent.account }
      );
      await taskNFT.write.mintTask([1n, child.account.address], {
        account: parent.account,
      });
      await taskNFT.write.signTaskComplete([1n], { account: child.account });

      // Try to complete task with non-existent rewardId 9999
      await assert.rejects(
        taskManager.write.completeTask([1n, 9999n], { account: parent.account }),
        /RewardNotFound/
      );
    });

    it("should verify getContracts returns correct addresses", async function () {
      const { registry, taskNFT, rewardNFT, taskManager } = await deployFixture();

      const contracts = await taskManager.read.getContracts();

      assert.equal(contracts[0], getAddress(registry.address));
      assert.equal(contracts[1], getAddress(taskNFT.address));
      assert.equal(contracts[2], getAddress(rewardNFT.address));
    });
  });

  describe("Initializable", function () {
    it("should initialize with contract addresses", async function () {
      const [parent, child] = await viem.getWalletClients();

      // Deploy registry (still uses constructor for now)
      const registry = await viem.deployContract("FamilyRegistry", [
        "Smith Family",
        parent.account.address,
      ]);
      await registry.write.addChild([child.account.address], { account: parent.account });

      // Deploy and initialize TaskNFT as clone
      const taskNFTAddress = await deployImplementationAndClone(viem, "TaskNFT");
      const taskNFT = await viem.getContractAt("TaskNFT", taskNFTAddress);
      await taskNFT.write.initialize([registry.address]);

      // Deploy and initialize RewardNFT as clone
      const rewardNFTAddress = await deployImplementationAndClone(viem, "RewardNFT");
      const rewardNFT = await viem.getContractAt("RewardNFT", rewardNFTAddress);
      await rewardNFT.write.initialize([registry.address]);

      // Deploy TaskManager as clone
      const taskManagerAddress = await deployImplementationAndClone(viem, "TaskManager");
      const taskManager = await viem.getContractAt("TaskManager", taskManagerAddress);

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

      const registry = await viem.deployContract("FamilyRegistry", [
        "Smith Family",
        parent.account.address,
      ]);

      const taskNFTAddress = await deployImplementationAndClone(viem, "TaskNFT");
      const taskNFT = await viem.getContractAt("TaskNFT", taskNFTAddress);
      await taskNFT.write.initialize([registry.address]);

      const rewardNFTAddress = await deployImplementationAndClone(viem, "RewardNFT");
      const rewardNFT = await viem.getContractAt("RewardNFT", rewardNFTAddress);
      await rewardNFT.write.initialize([registry.address]);

      const taskManagerAddress = await deployImplementationAndClone(viem, "TaskManager");
      const taskManager = await viem.getContractAt("TaskManager", taskManagerAddress);
      await taskManager.write.initialize([registry.address, taskNFT.address, rewardNFT.address]);

      await assert.rejects(
        taskManager.write.initialize([registry.address, taskNFT.address, rewardNFT.address]),
        /AlreadyInitialized/
      );
    });

    it("should revert initialize with zero address", async function () {
      const [parent] = await viem.getWalletClients();

      const registry = await viem.deployContract("FamilyRegistry", [
        "Smith Family",
        parent.account.address,
      ]);

      const taskNFTAddress = await deployImplementationAndClone(viem, "TaskNFT");
      const taskNFT = await viem.getContractAt("TaskNFT", taskNFTAddress);
      await taskNFT.write.initialize([registry.address]);

      const taskManagerAddress = await deployImplementationAndClone(viem, "TaskManager");
      const taskManager = await viem.getContractAt("TaskManager", taskManagerAddress);

      await assert.rejects(
        taskManager.write.initialize([registry.address, taskNFT.address, zeroAddress]),
        /InvalidAddress/
      );
    });
  });
});
