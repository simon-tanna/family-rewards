import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { network } from "hardhat";
import { getAddress, zeroAddress } from "viem";

describe("FamilyFactory", async function () {
  const { viem } = await network.connect();

  describe("getImplementations", function () {
    it("should return non-zero implementation addresses", async function () {
      const factory = await viem.deployContract("FamilyFactory");

      const implementations = await factory.read.getImplementations();

      // Verify all implementation addresses are non-zero
      assert.notEqual(implementations.registry, zeroAddress);
      assert.notEqual(implementations.taskNFT, zeroAddress);
      assert.notEqual(implementations.rewardNFT, zeroAddress);
      assert.notEqual(implementations.taskManager, zeroAddress);

      // Verify implementation addresses have code
      const publicClient = await viem.getPublicClient();

      const registryCode = await publicClient.getCode({
        address: implementations.registry,
      });
      const taskNFTCode = await publicClient.getCode({
        address: implementations.taskNFT,
      });
      const rewardNFTCode = await publicClient.getCode({
        address: implementations.rewardNFT,
      });
      const taskManagerCode = await publicClient.getCode({
        address: implementations.taskManager,
      });

      assert.ok(registryCode && registryCode.length > 2);
      assert.ok(taskNFTCode && taskNFTCode.length > 2);
      assert.ok(rewardNFTCode && rewardNFTCode.length > 2);
      assert.ok(taskManagerCode && taskManagerCode.length > 2);
    });

    it("should prevent initialization of implementation contracts", async function () {
      const [parent] = await viem.getWalletClients();
      const factory = await viem.deployContract("FamilyFactory");
      const impls = await factory.read.getImplementations();

      // Test FamilyRegistry implementation
      const registryImpl = await viem.getContractAt(
        "FamilyRegistry",
        impls.registry
      );
      await assert.rejects(
        registryImpl.write.initialize(["Attack Family", parent.account.address]),
        /AlreadyInitialized/
      );

      // Test TaskNFT implementation
      const taskNFTImpl = await viem.getContractAt("TaskNFT", impls.taskNFT);
      await assert.rejects(
        taskNFTImpl.write.initialize([parent.account.address]),
        /AlreadyInitialized/
      );

      // Test RewardNFT implementation
      const rewardNFTImpl = await viem.getContractAt(
        "RewardNFT",
        impls.rewardNFT
      );
      await assert.rejects(
        rewardNFTImpl.write.initialize([parent.account.address]),
        /AlreadyInitialized/
      );

      // Test TaskManager implementation
      const taskManagerImpl = await viem.getContractAt(
        "TaskManager",
        impls.taskManager
      );
      await assert.rejects(
        taskManagerImpl.write.initialize([
          parent.account.address,
          parent.account.address,
          parent.account.address,
        ]),
        /AlreadyInitialized/
      );
    });
  });

  describe("createFamily", function () {
    it("should deploy all four contracts", async function () {
      const [parent] = await viem.getWalletClients();
      const factory = await viem.deployContract("FamilyFactory");

      const result = await factory.write.createFamily(["Smith Family"], {
        account: parent.account,
      });

      const familyContracts = await factory.read.getFamily([1n]);

      // Verify all addresses are non-zero
      assert.notEqual(familyContracts.registry, zeroAddress);
      assert.notEqual(familyContracts.taskNFT, zeroAddress);
      assert.notEqual(familyContracts.rewardNFT, zeroAddress);
      assert.notEqual(familyContracts.taskManager, zeroAddress);
    });

    it("should emit FamilyCreated event with correct parameters", async function () {
      const [parent] = await viem.getWalletClients();
      const factory = await viem.deployContract("FamilyFactory");

      await viem.assertions.emit(
        factory.write.createFamily(["Smith Family"], {
          account: parent.account,
        }),
        factory,
        "FamilyCreated"
      );
    });

    it("should set caller as parent in FamilyRegistry", async function () {
      const [parent] = await viem.getWalletClients();
      const factory = await viem.deployContract("FamilyFactory");

      await factory.write.createFamily(["Smith Family"], {
        account: parent.account,
      });

      const familyContracts = await factory.read.getFamily([1n]);

      // Get the registry contract
      const registry = await viem.getContractAt(
        "FamilyRegistry",
        familyContracts.registry
      );

      const isParent = await registry.read.isParent([parent.account.address]);
      assert.equal(isParent, true);
    });

    it("should configure TaskManager on TaskNFT and RewardNFT", async function () {
      const [parent] = await viem.getWalletClients();
      const factory = await viem.deployContract("FamilyFactory");

      await factory.write.createFamily(["Smith Family"], {
        account: parent.account,
      });

      const familyContracts = await factory.read.getFamily([1n]);

      // Verify TaskManager is set on TaskNFT
      const taskNFT = await viem.getContractAt(
        "TaskNFT",
        familyContracts.taskNFT
      );

      // Create a template, mint task, sign it, then complete via TaskManager
      const registry = await viem.getContractAt(
        "FamilyRegistry",
        familyContracts.registry
      );

      const [, child] = await viem.getWalletClients();
      await registry.write.addChild([child.account.address], {
        account: parent.account,
      });

      await taskNFT.write.createTemplate(
        ["Clean Room", "Clean your room", "img", 100],
        { account: parent.account }
      );
      await taskNFT.write.mintTask([1n, child.account.address], {
        account: parent.account,
      });
      await taskNFT.write.signTaskComplete([1n], { account: child.account });

      // TaskManager should be able to complete the task
      const taskManager = await viem.getContractAt(
        "TaskManager",
        familyContracts.taskManager
      );

      // Create a reward first
      const rewardNFT = await viem.getContractAt(
        "RewardNFT",
        familyContracts.rewardNFT
      );
      await rewardNFT.write.createReward(
        ["Pizza Night", "Reward", "img", 100, [child.account.address]],
        { account: parent.account }
      );

      // Complete task via TaskManager
      await taskManager.write.completeTask([1n, 1n], {
        account: parent.account,
      });

      const instance = await taskNFT.read.getInstance([1n]);
      assert.equal(instance.status, 2); // TaskStatus.Completed
    });

    it("should revert with empty family name", async function () {
      const [parent] = await viem.getWalletClients();
      const factory = await viem.deployContract("FamilyFactory");

      await assert.rejects(
        factory.write.createFamily([""], { account: parent.account }),
        /EmptyFamilyName/
      );
    });

    it("should increment family counter correctly", async function () {
      const [parent] = await viem.getWalletClients();
      const factory = await viem.deployContract("FamilyFactory");

      // Create first family
      await factory.write.createFamily(["Family 1"], {
        account: parent.account,
      });
      let count = await factory.read.getFamilyCount();
      assert.equal(count, 1n);

      // Create second family
      await factory.write.createFamily(["Family 2"], {
        account: parent.account,
      });
      count = await factory.read.getFamilyCount();
      assert.equal(count, 2n);

      // Create third family
      await factory.write.createFamily(["Family 3"], {
        account: parent.account,
      });
      count = await factory.read.getFamilyCount();
      assert.equal(count, 3n);
    });
  });

  describe("getFamily", function () {
    it("should return correct contract addresses", async function () {
      const [parent] = await viem.getWalletClients();
      const factory = await viem.deployContract("FamilyFactory");

      await factory.write.createFamily(["Smith Family"], {
        account: parent.account,
      });

      const familyContracts = await factory.read.getFamily([1n]);

      // Verify addresses are valid contracts by checking code exists
      const publicClient = await viem.getPublicClient();

      const registryCode = await publicClient.getCode({
        address: familyContracts.registry,
      });
      const taskNFTCode = await publicClient.getCode({
        address: familyContracts.taskNFT,
      });
      const rewardNFTCode = await publicClient.getCode({
        address: familyContracts.rewardNFT,
      });
      const taskManagerCode = await publicClient.getCode({
        address: familyContracts.taskManager,
      });

      assert.ok(registryCode && registryCode.length > 2);
      assert.ok(taskNFTCode && taskNFTCode.length > 2);
      assert.ok(rewardNFTCode && rewardNFTCode.length > 2);
      assert.ok(taskManagerCode && taskManagerCode.length > 2);
    });

    it("should revert for non-existent family ID", async function () {
      const factory = await viem.deployContract("FamilyFactory");

      await assert.rejects(factory.read.getFamily([9999n]), /FamilyNotFound/);
    });

    it("should revert for family ID 0", async function () {
      const factory = await viem.deployContract("FamilyFactory");

      await assert.rejects(factory.read.getFamily([0n]), /FamilyNotFound/);
    });
  });

  describe("getFamiliesByParent", function () {
    it("should return all families created by parent", async function () {
      const [parent1, parent2] = await viem.getWalletClients();
      const factory = await viem.deployContract("FamilyFactory");

      // Parent1 creates 2 families
      await factory.write.createFamily(["Family 1"], {
        account: parent1.account,
      });
      await factory.write.createFamily(["Family 2"], {
        account: parent1.account,
      });

      // Parent2 creates 1 family
      await factory.write.createFamily(["Family 3"], {
        account: parent2.account,
      });

      const parent1Families = await factory.read.getFamiliesByParent([
        parent1.account.address,
      ]);
      const parent2Families = await factory.read.getFamiliesByParent([
        parent2.account.address,
      ]);

      assert.equal(parent1Families.length, 2);
      assert.ok(parent1Families.includes(1n));
      assert.ok(parent1Families.includes(2n));

      assert.equal(parent2Families.length, 1);
      assert.ok(parent2Families.includes(3n));
    });

    it("should return empty array for parent with no families", async function () {
      const [, nonParent] = await viem.getWalletClients();
      const factory = await viem.deployContract("FamilyFactory");

      const families = await factory.read.getFamiliesByParent([
        nonParent.account.address,
      ]);
      assert.equal(families.length, 0);
    });
  });

  describe("Multiple families", function () {
    it("should deploy independent contract sets for each family", async function () {
      const [parent] = await viem.getWalletClients();
      const factory = await viem.deployContract("FamilyFactory");

      await factory.write.createFamily(["Family 1"], {
        account: parent.account,
      });
      await factory.write.createFamily(["Family 2"], {
        account: parent.account,
      });

      const family1 = await factory.read.getFamily([1n]);
      const family2 = await factory.read.getFamily([2n]);

      // All addresses should be different
      assert.notEqual(family1.registry, family2.registry);
      assert.notEqual(family1.taskNFT, family2.taskNFT);
      assert.notEqual(family1.rewardNFT, family2.rewardNFT);
      assert.notEqual(family1.taskManager, family2.taskManager);
    });

    it("should maintain correct family names in registries", async function () {
      const [parent] = await viem.getWalletClients();
      const factory = await viem.deployContract("FamilyFactory");

      await factory.write.createFamily(["Smith Family"], {
        account: parent.account,
      });
      await factory.write.createFamily(["Jones Family"], {
        account: parent.account,
      });

      const family1 = await factory.read.getFamily([1n]);
      const family2 = await factory.read.getFamily([2n]);

      const registry1 = await viem.getContractAt(
        "FamilyRegistry",
        family1.registry
      );
      const registry2 = await viem.getContractAt(
        "FamilyRegistry",
        family2.registry
      );

      const name1 = await registry1.read.familyName();
      const name2 = await registry2.read.familyName();

      assert.equal(name1, "Smith Family");
      assert.equal(name2, "Jones Family");
    });
  });
});
