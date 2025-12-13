import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { network } from "hardhat";
import { getAddress } from "viem";

describe("End-to-End Integration", async function () {
  const { viem } = await network.connect();

  /**
   * Full workflow fixture using FamilyFactory
   */
  async function deployFullStackFixture() {
    const [parent, child1, child2, parent2, nonMember] =
      await viem.getWalletClients();

    // Deploy FamilyFactory
    const factory = await viem.deployContract("FamilyFactory");

    // Create family
    await factory.write.createFamily(["Smith Family"], {
      account: parent.account,
    });

    const familyContracts = await factory.read.getFamily([1n]);

    // Get contract instances
    const registry = await viem.getContractAt(
      "FamilyRegistry",
      familyContracts.registry
    );
    const taskNFT = await viem.getContractAt("TaskNFT", familyContracts.taskNFT);
    const rewardNFT = await viem.getContractAt(
      "RewardNFT",
      familyContracts.rewardNFT
    );
    const taskManager = await viem.getContractAt(
      "TaskManager",
      familyContracts.taskManager
    );

    // Add children
    await registry.write.addChild([child1.account.address], {
      account: parent.account,
    });
    await registry.write.addChild([child2.account.address], {
      account: parent.account,
    });

    return {
      factory,
      registry,
      taskNFT,
      rewardNFT,
      taskManager,
      parent,
      child1,
      child2,
      parent2,
      nonMember,
    };
  }

  describe("Complete Family Lifecycle", function () {
    it("should create family, tasks, rewards, and complete full workflow", async function () {
      const { taskNFT, rewardNFT, taskManager, parent, child1 } =
        await deployFullStackFixture();

      // 1. Parent creates task templates
      await taskNFT.write.createTemplate(
        ["Clean Room", "Clean your room thoroughly", "img", 50],
        { account: parent.account }
      );
      await taskNFT.write.createTemplate(
        ["Do Homework", "Complete all homework", "img", 75],
        { account: parent.account }
      );

      // 2. Parent creates reward
      await rewardNFT.write.createReward(
        [
          "Pizza Night",
          "Family pizza night reward",
          "img",
          100,
          [child1.account.address],
        ],
        { account: parent.account }
      );

      // 3. Parent assigns task to child
      await taskNFT.write.mintTask([1n, child1.account.address], {
        account: parent.account,
      });

      // 4. Child completes task and signs
      await taskNFT.write.signTaskComplete([1n], { account: child1.account });

      // 5. Parent approves and allocates points
      await taskManager.write.completeTask([1n, 1n], {
        account: parent.account,
      });

      // 6. Verify task completed
      const task = await taskNFT.read.getInstance([1n]);
      assert.equal(task.status, 2); // Completed

      // 7. Verify points added
      const reward = await rewardNFT.read.getReward([1n]);
      assert.equal(reward.currentPoints, 50);
      assert.equal(reward.unlocked, false);

      // 8. Assign another task
      await taskNFT.write.mintTask([2n, child1.account.address], {
        account: parent.account,
      });
      await taskNFT.write.signTaskComplete([2n], { account: child1.account });
      await taskManager.write.completeTask([2n, 1n], {
        account: parent.account,
      });

      // 9. Verify reward unlocked (50 + 75 >= 100)
      const finalReward = await rewardNFT.read.getReward([1n]);
      assert.equal(finalReward.currentPoints, 125);
      assert.equal(finalReward.unlocked, true);

      // 10. Verify NFTs minted
      const childRewardBalance = await rewardNFT.read.balanceOf([
        child1.account.address,
        1n,
      ]);
      const parentRewardBalance = await rewardNFT.read.balanceOf([
        parent.account.address,
        1n,
      ]);
      assert.equal(childRewardBalance, 1n);
      assert.equal(parentRewardBalance, 1n);

      // 11. Verify task trophy NFTs
      const childTask1Balance = await taskNFT.read.balanceOf([
        child1.account.address,
        1n,
      ]);
      const childTask2Balance = await taskNFT.read.balanceOf([
        child1.account.address,
        2n,
      ]);
      assert.equal(childTask1Balance, 1n);
      assert.equal(childTask2Balance, 1n);
    });
  });

  describe("Multi-Child Workflow", function () {
    it("should handle multiple children with separate rewards", async function () {
      const { taskNFT, rewardNFT, taskManager, parent, child1, child2 } =
        await deployFullStackFixture();

      // Create task template
      await taskNFT.write.createTemplate(
        ["Chores", "Do your chores", "img", 100],
        { account: parent.account }
      );

      // Create separate rewards for each child
      await rewardNFT.write.createReward(
        ["Child1 Reward", "Reward for child 1", "img", 100, [child1.account.address]],
        { account: parent.account }
      );
      await rewardNFT.write.createReward(
        ["Child2 Reward", "Reward for child 2", "img", 100, [child2.account.address]],
        { account: parent.account }
      );

      // Assign tasks to both children
      await taskNFT.write.mintTask([1n, child1.account.address], {
        account: parent.account,
      });
      await taskNFT.write.mintTask([1n, child2.account.address], {
        account: parent.account,
      });

      // Both children complete their tasks
      await taskNFT.write.signTaskComplete([1n], { account: child1.account });
      await taskNFT.write.signTaskComplete([2n], { account: child2.account });

      // Parent approves both, allocating to respective rewards
      await taskManager.write.completeTask([1n, 1n], {
        account: parent.account,
      });
      await taskManager.write.completeTask([2n, 2n], {
        account: parent.account,
      });

      // Verify both rewards unlocked independently
      const reward1 = await rewardNFT.read.getReward([1n]);
      const reward2 = await rewardNFT.read.getReward([2n]);
      assert.equal(reward1.unlocked, true);
      assert.equal(reward2.unlocked, true);

      // Verify each child got their own reward NFT
      const child1Balance = await rewardNFT.read.balanceOf([
        child1.account.address,
        1n,
      ]);
      const child2Balance = await rewardNFT.read.balanceOf([
        child2.account.address,
        2n,
      ]);
      assert.equal(child1Balance, 1n);
      assert.equal(child2Balance, 1n);

      // Verify cross-reward isolation (child1 shouldn't have reward 2)
      const child1Reward2Balance = await rewardNFT.read.balanceOf([
        child1.account.address,
        2n,
      ]);
      const child2Reward1Balance = await rewardNFT.read.balanceOf([
        child2.account.address,
        1n,
      ]);
      assert.equal(child1Reward2Balance, 0n);
      assert.equal(child2Reward1Balance, 0n);
    });

    it("should handle shared reward among siblings", async function () {
      const { taskNFT, rewardNFT, taskManager, parent, child1, child2 } =
        await deployFullStackFixture();

      // Create task template
      await taskNFT.write.createTemplate(
        ["Team Effort", "Work together", "img", 60],
        { account: parent.account }
      );

      // Create shared reward for both children
      await rewardNFT.write.createReward(
        [
          "Family Trip",
          "We all go on a trip!",
          "img",
          100,
          [child1.account.address, child2.account.address],
        ],
        { account: parent.account }
      );

      // Child1 does first task
      await taskNFT.write.mintTask([1n, child1.account.address], {
        account: parent.account,
      });
      await taskNFT.write.signTaskComplete([1n], { account: child1.account });
      await taskManager.write.completeTask([1n, 1n], {
        account: parent.account,
      });

      // Verify not yet unlocked
      let reward = await rewardNFT.read.getReward([1n]);
      assert.equal(reward.currentPoints, 60);
      assert.equal(reward.unlocked, false);

      // Child2 does second task - this should unlock
      await taskNFT.write.mintTask([1n, child2.account.address], {
        account: parent.account,
      });
      await taskNFT.write.signTaskComplete([2n], { account: child2.account });
      await taskManager.write.completeTask([2n, 1n], {
        account: parent.account,
      });

      // Verify unlocked
      reward = await rewardNFT.read.getReward([1n]);
      assert.equal(reward.currentPoints, 120);
      assert.equal(reward.unlocked, true);

      // BOTH children should receive the reward NFT
      const child1Balance = await rewardNFT.read.balanceOf([
        child1.account.address,
        1n,
      ]);
      const child2Balance = await rewardNFT.read.balanceOf([
        child2.account.address,
        1n,
      ]);
      assert.equal(child1Balance, 1n);
      assert.equal(child2Balance, 1n);
    });
  });

  describe("Multi-Parent Workflow", function () {
    it("should allow second parent to manage tasks after 2-of-N approval", async function () {
      const { registry, taskNFT, rewardNFT, taskManager, parent, child1, parent2 } =
        await deployFullStackFixture();

      // Add second parent (immediate when only 1 parent exists)
      await registry.write.proposeAddParent([parent2.account.address], {
        account: parent.account,
      });

      // Verify parent2 is now a parent
      const isParent2 = await registry.read.isParent([parent2.account.address]);
      assert.equal(isParent2, true);

      // Parent2 creates a task template
      await taskNFT.write.createTemplate(
        ["Parent2 Task", "Task from second parent", "img", 100],
        { account: parent2.account }
      );

      // Verify template created
      const template = await taskNFT.read.getTemplate([1n]);
      assert.equal(template.name, "Parent2 Task");
      assert.equal(template.creator, getAddress(parent2.account.address));

      // Parent2 creates a reward
      await rewardNFT.write.createReward(
        ["Parent2 Reward", "Reward from second parent", "img", 100, [child1.account.address]],
        { account: parent2.account }
      );

      // Parent2 assigns task and approves completion
      await taskNFT.write.mintTask([1n, child1.account.address], {
        account: parent2.account,
      });
      await taskNFT.write.signTaskComplete([1n], { account: child1.account });
      await taskManager.write.completeTask([1n, 1n], {
        account: parent2.account,
      });

      // Verify completion
      const task = await taskNFT.read.getInstance([1n]);
      assert.equal(task.status, 2); // Completed
    });
  });

  describe("Task Cancellation Workflow", function () {
    it("should allow parent to cancel task and assign new one", async function () {
      const { taskNFT, rewardNFT, taskManager, parent, child1 } =
        await deployFullStackFixture();

      // Create template and reward
      await taskNFT.write.createTemplate(
        ["Test Task", "Test", "img", 100],
        { account: parent.account }
      );
      await rewardNFT.write.createReward(
        ["Test Reward", "Test", "img", 100, [child1.account.address]],
        { account: parent.account }
      );

      // Assign and sign task
      await taskNFT.write.mintTask([1n, child1.account.address], {
        account: parent.account,
      });
      await taskNFT.write.signTaskComplete([1n], { account: child1.account });

      // Parent decides to cancel
      await taskNFT.write.cancelTask([1n], { account: parent.account });

      // Verify cancelled
      const cancelledTask = await taskNFT.read.getInstance([1n]);
      assert.equal(cancelledTask.status, 3); // Cancelled

      // Assign new task
      await taskNFT.write.mintTask([1n, child1.account.address], {
        account: parent.account,
      });
      await taskNFT.write.signTaskComplete([2n], { account: child1.account });
      await taskManager.write.completeTask([2n, 1n], {
        account: parent.account,
      });

      // Verify new task completed
      const newTask = await taskNFT.read.getInstance([2n]);
      assert.equal(newTask.status, 2); // Completed
    });
  });

  describe("Factory Multi-Family Isolation", function () {
    it("should maintain complete isolation between families", async function () {
      const [parent1, parent2, child1, child2] = await viem.getWalletClients();

      const factory = await viem.deployContract("FamilyFactory");

      // Create two separate families
      await factory.write.createFamily(["Family 1"], {
        account: parent1.account,
      });
      await factory.write.createFamily(["Family 2"], {
        account: parent2.account,
      });

      const family1 = await factory.read.getFamily([1n]);
      const family2 = await factory.read.getFamily([2n]);

      const registry1 = await viem.getContractAt("FamilyRegistry", family1.registry);
      const registry2 = await viem.getContractAt("FamilyRegistry", family2.registry);
      const taskNFT1 = await viem.getContractAt("TaskNFT", family1.taskNFT);
      const taskNFT2 = await viem.getContractAt("TaskNFT", family2.taskNFT);

      // Add children to their respective families
      await registry1.write.addChild([child1.account.address], {
        account: parent1.account,
      });
      await registry2.write.addChild([child2.account.address], {
        account: parent2.account,
      });

      // Verify children are in correct families
      assert.equal(await registry1.read.isChild([child1.account.address]), true);
      assert.equal(await registry1.read.isChild([child2.account.address]), false);
      assert.equal(await registry2.read.isChild([child2.account.address]), true);
      assert.equal(await registry2.read.isChild([child1.account.address]), false);

      // Parent1 cannot manage Family 2
      await assert.rejects(
        taskNFT2.write.createTemplate(
          ["Cross Family", "Should fail", "img", 100],
          { account: parent1.account }
        ),
        /NotParent/
      );

      // Parent2 cannot manage Family 1
      await assert.rejects(
        taskNFT1.write.createTemplate(
          ["Cross Family", "Should fail", "img", 100],
          { account: parent2.account }
        ),
        /NotParent/
      );
    });
  });

  describe("View Function Integration", function () {
    it("should correctly track active tasks and rewards", async function () {
      const { taskNFT, rewardNFT, taskManager, parent, child1 } =
        await deployFullStackFixture();

      // Create template and rewards
      await taskNFT.write.createTemplate(
        ["Test Task", "Test", "img", 100],
        { account: parent.account }
      );
      await rewardNFT.write.createReward(
        ["Reward 1", "Test", "img", 100, [child1.account.address]],
        { account: parent.account }
      );
      await rewardNFT.write.createReward(
        ["Reward 2", "Test", "img", 200, [child1.account.address]],
        { account: parent.account }
      );
      await rewardNFT.write.createReward(
        ["Reward 3", "Test", "img", 300, [child1.account.address]],
        { account: parent.account }
      );

      // Mint multiple tasks
      await taskNFT.write.mintTask([1n, child1.account.address], { account: parent.account });
      await taskNFT.write.mintTask([1n, child1.account.address], { account: parent.account });
      await taskNFT.write.mintTask([1n, child1.account.address], { account: parent.account });

      // Check initial active tasks
      let activeTasks = await taskNFT.read.getChildActiveTasks([child1.account.address]);
      assert.equal(activeTasks.length, 3);

      // Complete one task (unlocks reward 1)
      await taskNFT.write.signTaskComplete([1n], { account: child1.account });
      await taskManager.write.completeTask([1n, 1n], { account: parent.account });

      activeTasks = await taskNFT.read.getChildActiveTasks([child1.account.address]);
      assert.equal(activeTasks.length, 2);

      // Cancel one task
      await taskNFT.write.cancelTask([2n], { account: parent.account });

      activeTasks = await taskNFT.read.getChildActiveTasks([child1.account.address]);
      assert.equal(activeTasks.length, 1);

      // Check active rewards (reward 1 is unlocked, so only 2 and 3 should be active)
      const activeRewards = await rewardNFT.read.getActiveRewards();
      assert.equal(activeRewards.length, 2);
      assert.ok(activeRewards.includes(2n));
      assert.ok(activeRewards.includes(3n));
    });
  });
});
