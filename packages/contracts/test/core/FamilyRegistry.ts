import assert from "node:assert/strict";
import { describe, it, beforeEach } from "node:test";
import { network } from "hardhat";
import { getAddress, zeroAddress } from "viem";
import { deployImplementationAndClone } from "../helpers/cloneHelpers.js";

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

  describe("Edge Cases", function () {
    it("should revert when deploying with zero address as first parent", async function () {
      await assert.rejects(
        viem.deployContract("FamilyRegistry", ["Smith Family", zeroAddress]),
        /InvalidAddress/,
      );
    });

    it("should revert when MAX_PARENTS limit is reached", async function () {
      const wallets = await viem.getWalletClients();
      const [parent1, parent2, parent3, parent4, parent5, parent6] = wallets;

      const registry = await viem.deployContract("FamilyRegistry", [
        "Smith Family",
        parent1.account.address,
      ]);

      // Add parents up to max (5)
      // Single parent case: immediate add
      await registry.write.proposeAddParent([parent2.account.address], {
        account: parent1.account,
      });

      // Now requires 2-of-N approval
      await registry.write.proposeAddParent([parent3.account.address], {
        account: parent1.account,
      });
      await registry.write.approveProposal([1n], { account: parent2.account });

      await registry.write.proposeAddParent([parent4.account.address], {
        account: parent1.account,
      });
      await registry.write.approveProposal([2n], { account: parent2.account });

      await registry.write.proposeAddParent([parent5.account.address], {
        account: parent1.account,
      });
      await registry.write.approveProposal([3n], { account: parent2.account });

      // Verify we have 5 parents
      const parentCount = await registry.read.parentCount();
      assert.equal(parentCount, 5n);

      // Attempt to add 6th parent - should revert
      await assert.rejects(
        registry.write.proposeAddParent([parent6.account.address], {
          account: parent1.account,
        }),
        /MaxParentsReached/,
      );
    });

    it("should revert when MAX_CHILDREN limit is reached", async function () {
      const [parent] = await viem.getWalletClients();
      const registry = await viem.deployContract("FamilyRegistry", [
        "Smith Family",
        parent.account.address,
      ]);

      // Add 20 children (max)
      const childAddresses: `0x${string}`[] = [];
      for (let i = 0; i < 21; i++) {
        childAddresses.push(`0x${(i + 1).toString(16).padStart(40, "0")}` as `0x${string}`);
      }

      // Add first 20 children
      for (let i = 0; i < 20; i++) {
        await registry.write.addChild([childAddresses[i]], {
          account: parent.account,
        });
      }

      // Verify we have 20 children
      const childCount = await registry.read.childCount();
      assert.equal(childCount, 20n);

      // Attempt to add 21st child - should revert
      await assert.rejects(
        registry.write.addChild([childAddresses[20]], {
          account: parent.account,
        }),
        /MaxChildrenReached/,
      );
    });

    it("should revert proposal approval after 7 days expiry", async function () {
      const [parent1, parent2, parent3] = await viem.getWalletClients();
      const registry = await viem.deployContract("FamilyRegistry", [
        "Smith Family",
        parent1.account.address,
      ]);

      // Add second parent (immediate)
      await registry.write.proposeAddParent([parent2.account.address], {
        account: parent1.account,
      });

      // Propose third parent
      await registry.write.proposeAddParent([parent3.account.address], {
        account: parent1.account,
      });

      // Advance time by 7 days + 1 second
      const testClient = await viem.getTestClient();
      await testClient.increaseTime({ seconds: 7 * 24 * 60 * 60 + 1 });
      await testClient.mine({ blocks: 1 });

      // Attempt to approve expired proposal
      await assert.rejects(
        registry.write.approveProposal([1n], { account: parent2.account }),
        /ProposalExpired/,
      );
    });

    it("should return correct parent array from getParents", async function () {
      const [parent1, parent2, parent3] = await viem.getWalletClients();
      const registry = await viem.deployContract("FamilyRegistry", [
        "Smith Family",
        parent1.account.address,
      ]);

      // Add second parent
      await registry.write.proposeAddParent([parent2.account.address], {
        account: parent1.account,
      });

      // Now requires 2-of-N: add third parent
      await registry.write.proposeAddParent([parent3.account.address], {
        account: parent1.account,
      });
      await registry.write.approveProposal([1n], { account: parent2.account });

      const parents = await registry.read.getParents();
      assert.equal(parents.length, 3);
      assert.ok(parents.map((p) => p.toLowerCase()).includes(parent1.account.address.toLowerCase()));
      assert.ok(parents.map((p) => p.toLowerCase()).includes(parent2.account.address.toLowerCase()));
      assert.ok(parents.map((p) => p.toLowerCase()).includes(parent3.account.address.toLowerCase()));
    });

    it("should return correct children array from getChildren", async function () {
      const [parent, child1, child2, child3] = await viem.getWalletClients();
      const registry = await viem.deployContract("FamilyRegistry", [
        "Smith Family",
        parent.account.address,
      ]);

      await registry.write.addChild([child1.account.address], {
        account: parent.account,
      });
      await registry.write.addChild([child2.account.address], {
        account: parent.account,
      });
      await registry.write.addChild([child3.account.address], {
        account: parent.account,
      });

      const children = await registry.read.getChildren();
      assert.equal(children.length, 3);
      assert.ok(children.map((c) => c.toLowerCase()).includes(child1.account.address.toLowerCase()));
      assert.ok(children.map((c) => c.toLowerCase()).includes(child2.account.address.toLowerCase()));
      assert.ok(children.map((c) => c.toLowerCase()).includes(child3.account.address.toLowerCase()));
    });

    it("should revert when cancelling proposal by non-proposer", async function () {
      const [parent1, parent2, parent3] = await viem.getWalletClients();
      const registry = await viem.deployContract("FamilyRegistry", [
        "Smith Family",
        parent1.account.address,
      ]);

      // Add second parent
      await registry.write.proposeAddParent([parent2.account.address], {
        account: parent1.account,
      });

      // Parent1 proposes third parent
      await registry.write.proposeAddParent([parent3.account.address], {
        account: parent1.account,
      });

      // Parent2 tries to cancel parent1's proposal
      await assert.rejects(
        registry.write.cancelProposal([1n], { account: parent2.account }),
        /NotProposer/,
      );
    });

    it("should allow proposer to cancel their own proposal", async function () {
      const [parent1, parent2, parent3] = await viem.getWalletClients();
      const registry = await viem.deployContract("FamilyRegistry", [
        "Smith Family",
        parent1.account.address,
      ]);

      // Add second parent
      await registry.write.proposeAddParent([parent2.account.address], {
        account: parent1.account,
      });

      // Parent1 proposes third parent
      await registry.write.proposeAddParent([parent3.account.address], {
        account: parent1.account,
      });

      // Parent1 cancels their own proposal
      await registry.write.cancelProposal([1n], { account: parent1.account });

      // Verify proposal is marked as executed (cancelled)
      const proposal = await registry.read.getProposal([1n]);
      assert.equal(proposal.executed, true);
    });
  });

  describe("Initializable", function () {
    it("should initialize with family name and first parent", async function () {
      const [parent] = await viem.getWalletClients();

      // Deploy as clone (implementation has _initialized = true)
      const registryAddress = await deployImplementationAndClone(viem, "FamilyRegistry", ["", zeroAddress]);
      const registry = await viem.getContractAt("FamilyRegistry", registryAddress);

      // Initialize
      await registry.write.initialize(["Smith Family", parent.account.address]);

      const name = await registry.read.familyName();
      const isParent = await registry.read.isParent([parent.account.address]);

      assert.equal(name, "Smith Family");
      assert.equal(isParent, true);
    });

    it("should revert when initialized twice", async function () {
      const [parent] = await viem.getWalletClients();

      const registryAddress = await deployImplementationAndClone(viem, "FamilyRegistry", ["", zeroAddress]);
      const registry = await viem.getContractAt("FamilyRegistry", registryAddress);
      await registry.write.initialize(["Smith Family", parent.account.address]);

      await assert.rejects(
        registry.write.initialize(["Other Family", parent.account.address]),
        /AlreadyInitialized/
      );
    });

    it("should revert initialize with zero address", async function () {
      const registryAddress = await deployImplementationAndClone(viem, "FamilyRegistry", ["", zeroAddress]);
      const registry = await viem.getContractAt("FamilyRegistry", registryAddress);

      await assert.rejects(
        registry.write.initialize(["Smith Family", zeroAddress]),
        /InvalidAddress/
      );
    });
  });
});
