import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { network } from "hardhat";
import { getAddress, zeroAddress } from "viem";
import { deployImplementationAndClone } from "../helpers/cloneHelpers.js";

describe("TaskNFT", async function () {
  const { viem } = await network.connect();

  async function deployFixture() {
    const [parent, child, nonMember] = await viem.getWalletClients();

    // Deploy FamilyRegistry
    const registry = await viem.deployContract("FamilyRegistry", [
      "Test Family",
      parent.account.address,
    ]);

    // Deploy TaskNFT as clone (implementation has _initialized = true)
    const taskNFTAddress = await deployImplementationAndClone(viem, "TaskNFT");
    const taskNFT = await viem.getContractAt("TaskNFT", taskNFTAddress);
    await taskNFT.write.initialize([registry.address]);

    // Add child to family
    await registry.write.addChild([child.account.address], {
      account: parent.account,
    });

    return { registry, taskNFT, parent, child, nonMember };
  }

  describe("Template Creation", function () {
    it("should allow parent to create a template", async function () {
      const { taskNFT, parent } = await deployFixture();

      await taskNFT.write.createTemplate(
        ["Clean Room", "Clean your room thoroughly", "base64image", 100],
        { account: parent.account }
      );

      const template = await taskNFT.read.getTemplate([1n]);
      assert.equal(template.name, "Clean Room");
      assert.equal(template.points, 100);
      assert.equal(template.creator, getAddress(parent.account.address));
    });

    it("should emit TemplateCreated event", async function () {
      const { taskNFT, parent } = await deployFixture();

      await viem.assertions.emitWithArgs(
        taskNFT.write.createTemplate(
          ["Clean Room", "Clean your room", "img", 100],
          { account: parent.account }
        ),
        taskNFT,
        "TemplateCreated",
        [1n, "Clean Room", 100, getAddress(parent.account.address)]
      );
    });

    it("should reject non-parent creating template", async function () {
      const { taskNFT, nonMember } = await deployFixture();

      await assert.rejects(
        taskNFT.write.createTemplate(
          ["Clean Room", "Clean your room", "img", 100],
          { account: nonMember.account }
        ),
        /NotParent/
      );
    });

    it("should reject invalid points (0)", async function () {
      const { taskNFT, parent } = await deployFixture();

      await assert.rejects(
        taskNFT.write.createTemplate(
          ["Clean Room", "Clean your room", "img", 0],
          { account: parent.account }
        ),
        /InvalidPoints/
      );
    });

    it("should reject empty name", async function () {
      const { taskNFT, parent } = await deployFixture();

      await assert.rejects(
        taskNFT.write.createTemplate(["", "Clean your room", "img", 100], {
          account: parent.account,
        }),
        /EmptyString/
      );
    });
  });

  describe("Template Cancellation", function () {
    it("should allow parent to cancel template", async function () {
      const { taskNFT, parent } = await deployFixture();

      await taskNFT.write.createTemplate(
        ["Clean Room", "Clean your room", "img", 100],
        { account: parent.account }
      );
      await taskNFT.write.cancelTemplate([1n], { account: parent.account });

      const template = await taskNFT.read.getTemplate([1n]);
      assert.equal(template.cancelled, true);
    });

    it("should emit TemplateCancelled event", async function () {
      const { taskNFT, parent } = await deployFixture();

      await taskNFT.write.createTemplate(
        ["Clean Room", "Clean your room", "img", 100],
        { account: parent.account }
      );

      await viem.assertions.emitWithArgs(
        taskNFT.write.cancelTemplate([1n], { account: parent.account }),
        taskNFT,
        "TemplateCancelled",
        [1n, getAddress(parent.account.address)]
      );
    });
  });

  describe("Task Minting", function () {
    it("should allow parent to mint task to child", async function () {
      const { taskNFT, parent, child } = await deployFixture();

      await taskNFT.write.createTemplate(
        ["Clean Room", "Clean your room", "img", 100],
        { account: parent.account }
      );
      await taskNFT.write.mintTask([1n, child.account.address], {
        account: parent.account,
      });

      const instance = await taskNFT.read.getInstance([1n]);
      assert.equal(instance.templateId, 1n);
      assert.equal(instance.child, getAddress(child.account.address));
      assert.equal(instance.status, 0); // TaskStatus.Active
    });

    it("should emit TaskMinted event", async function () {
      const { taskNFT, parent, child } = await deployFixture();

      await taskNFT.write.createTemplate(
        ["Clean Room", "Clean your room", "img", 100],
        { account: parent.account }
      );

      await viem.assertions.emitWithArgs(
        taskNFT.write.mintTask([1n, child.account.address], {
          account: parent.account,
        }),
        taskNFT,
        "TaskMinted",
        [
          1n,
          1n,
          getAddress(child.account.address),
          getAddress(parent.account.address),
        ]
      );
    });

    it("should reject minting to non-family member", async function () {
      const { taskNFT, parent, nonMember } = await deployFixture();

      await taskNFT.write.createTemplate(
        ["Clean Room", "Clean your room", "img", 100],
        { account: parent.account }
      );

      await assert.rejects(
        taskNFT.write.mintTask([1n, nonMember.account.address], {
          account: parent.account,
        }),
        /NotChild/
      );
    });

    it("should reject minting from cancelled template", async function () {
      const { taskNFT, parent, child } = await deployFixture();

      await taskNFT.write.createTemplate(
        ["Clean Room", "Clean your room", "img", 100],
        { account: parent.account }
      );
      await taskNFT.write.cancelTemplate([1n], { account: parent.account });

      await assert.rejects(
        taskNFT.write.mintTask([1n, child.account.address], {
          account: parent.account,
        }),
        /TemplateCancelled/
      );
    });
  });

  describe("Child Signs Task Complete", function () {
    it("should allow assigned child to sign task complete", async function () {
      const { taskNFT, parent, child } = await deployFixture();

      await taskNFT.write.createTemplate(
        ["Clean Room", "Clean your room", "img", 100],
        { account: parent.account }
      );
      await taskNFT.write.mintTask([1n, child.account.address], {
        account: parent.account,
      });
      await taskNFT.write.signTaskComplete([1n], { account: child.account });

      const instance = await taskNFT.read.getInstance([1n]);
      assert.equal(instance.status, 1); // TaskStatus.ChildSigned
    });

    it("should emit TaskSignedByChild event", async function () {
      const { taskNFT, parent, child } = await deployFixture();

      await taskNFT.write.createTemplate(
        ["Clean Room", "Clean your room", "img", 100],
        { account: parent.account }
      );
      await taskNFT.write.mintTask([1n, child.account.address], {
        account: parent.account,
      });

      await viem.assertions.emitWithArgs(
        taskNFT.write.signTaskComplete([1n], { account: child.account }),
        taskNFT,
        "TaskSignedByChild",
        [1n, getAddress(child.account.address)]
      );
    });

    it("should reject non-assigned child signing", async function () {
      const { taskNFT, registry, parent, child } = await deployFixture();

      // Add another child
      const [, , , anotherChild] = await viem.getWalletClients();
      await registry.write.addChild([anotherChild.account.address], {
        account: parent.account,
      });

      await taskNFT.write.createTemplate(
        ["Clean Room", "Clean your room", "img", 100],
        { account: parent.account }
      );
      await taskNFT.write.mintTask([1n, child.account.address], {
        account: parent.account,
      });

      await assert.rejects(
        taskNFT.write.signTaskComplete([1n], { account: anotherChild.account }),
        /NotAssignedChild/
      );
    });
  });

  describe("Task Cancellation", function () {
    it("should allow parent to cancel active task", async function () {
      const { taskNFT, parent, child } = await deployFixture();

      await taskNFT.write.createTemplate(
        ["Clean Room", "Clean your room", "img", 100],
        { account: parent.account }
      );
      await taskNFT.write.mintTask([1n, child.account.address], {
        account: parent.account,
      });
      await taskNFT.write.cancelTask([1n], { account: parent.account });

      const instance = await taskNFT.read.getInstance([1n]);
      assert.equal(instance.status, 3); // TaskStatus.Cancelled
    });

    it("should emit TaskCancelled event", async function () {
      const { taskNFT, parent, child } = await deployFixture();

      await taskNFT.write.createTemplate(
        ["Clean Room", "Clean your room", "img", 100],
        { account: parent.account }
      );
      await taskNFT.write.mintTask([1n, child.account.address], {
        account: parent.account,
      });

      await viem.assertions.emitWithArgs(
        taskNFT.write.cancelTask([1n], { account: parent.account }),
        taskNFT,
        "TaskCancelled",
        [1n, getAddress(parent.account.address)]
      );
    });
  });

  describe("Task Completion (TaskManager)", function () {
    it("should reject completion from non-TaskManager", async function () {
      const { taskNFT, parent, child } = await deployFixture();

      await taskNFT.write.createTemplate(
        ["Clean Room", "Clean your room", "img", 100],
        { account: parent.account }
      );
      await taskNFT.write.mintTask([1n, child.account.address], {
        account: parent.account,
      });
      await taskNFT.write.signTaskComplete([1n], { account: child.account });

      await assert.rejects(
        taskNFT.write.completeTask([1n], { account: parent.account }),
        /NotTaskManager/
      );
    });

    it("should allow TaskManager to complete task", async function () {
      const { taskNFT, parent, child } = await deployFixture();
      const [, , , mockTaskManager] = await viem.getWalletClients();

      await taskNFT.write.setTaskManager([mockTaskManager.account.address], {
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

      await taskNFT.write.completeTask([1n], {
        account: mockTaskManager.account,
      });

      const instance = await taskNFT.read.getInstance([1n]);
      assert.equal(instance.status, 2); // TaskStatus.Completed
    });

    it("should mint NFT to child on completion", async function () {
      const { taskNFT, parent, child } = await deployFixture();
      const [, , , mockTaskManager] = await viem.getWalletClients();

      await taskNFT.write.setTaskManager([mockTaskManager.account.address], {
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
      await taskNFT.write.completeTask([1n], {
        account: mockTaskManager.account,
      });

      // Child should now have the task NFT as a trophy
      const balance = await taskNFT.read.balanceOf([
        child.account.address,
        1n,
      ]);
      assert.equal(balance, 1n);
    });
  });

  describe("View Functions", function () {
    it("should return child tasks", async function () {
      const { taskNFT, parent, child } = await deployFixture();

      await taskNFT.write.createTemplate(
        ["Clean Room", "Clean your room", "img", 100],
        { account: parent.account }
      );
      await taskNFT.write.mintTask([1n, child.account.address], {
        account: parent.account,
      });
      await taskNFT.write.mintTask([1n, child.account.address], {
        account: parent.account,
      });

      const tasks = await taskNFT.read.getChildTasks([child.account.address]);
      assert.equal(tasks.length, 2);
    });

    it("should return child active tasks only", async function () {
      const { taskNFT, parent, child } = await deployFixture();
      const [, , , mockTaskManager] = await viem.getWalletClients();

      await taskNFT.write.setTaskManager([mockTaskManager.account.address], {
        account: parent.account,
      });
      await taskNFT.write.createTemplate(
        ["Clean Room", "Clean your room", "img", 100],
        { account: parent.account }
      );

      // Mint 3 tasks
      await taskNFT.write.mintTask([1n, child.account.address], {
        account: parent.account,
      });
      await taskNFT.write.mintTask([1n, child.account.address], {
        account: parent.account,
      });
      await taskNFT.write.mintTask([1n, child.account.address], {
        account: parent.account,
      });

      // Complete one task
      await taskNFT.write.signTaskComplete([1n], { account: child.account });
      await taskNFT.write.completeTask([1n], {
        account: mockTaskManager.account,
      });

      // Cancel another
      await taskNFT.write.cancelTask([2n], { account: parent.account });

      const activeTasks = await taskNFT.read.getChildActiveTasks([
        child.account.address,
      ]);
      assert.equal(activeTasks.length, 1);
      assert.equal(activeTasks[0], 3n);
    });
  });

  describe("Edge Cases", function () {
    it("should revert createTemplate with MAX_TASK_POINTS + 1", async function () {
      const { taskNFT, parent } = await deployFixture();

      // MAX_TASK_POINTS is 10000, so 10001 should fail
      await assert.rejects(
        taskNFT.write.createTemplate(
          ["Clean Room", "Clean your room", "img", 10001],
          { account: parent.account }
        ),
        /InvalidPoints/
      );
    });

    it("should revert createTemplate with image larger than MAX_IMAGE_SIZE", async function () {
      const { taskNFT, parent } = await deployFixture();

      // MAX_IMAGE_SIZE is 32768 bytes, create a string larger than that
      const largeImage = "a".repeat(32769);

      await assert.rejects(
        taskNFT.write.createTemplate(
          ["Clean Room", "Clean your room", largeImage, 100],
          { account: parent.account }
        ),
        /ImageTooLarge/
      );
    });

    it("should return empty template for non-existent templateId", async function () {
      const { taskNFT } = await deployFixture();

      // Template 9999 doesn't exist - should return empty template
      const template = await taskNFT.read.getTemplate([9999n]);
      assert.equal(template.name, "");
      assert.equal(template.points, 0);
    });

    it("should revert signTaskComplete for already signed task", async function () {
      const { taskNFT, parent, child } = await deployFixture();

      await taskNFT.write.createTemplate(
        ["Clean Room", "Clean your room", "img", 100],
        { account: parent.account }
      );
      await taskNFT.write.mintTask([1n, child.account.address], {
        account: parent.account,
      });

      // Child signs first time
      await taskNFT.write.signTaskComplete([1n], { account: child.account });

      // Child tries to sign again - should fail (status is ChildSigned, not Active)
      await assert.rejects(
        taskNFT.write.signTaskComplete([1n], { account: child.account }),
        /InvalidTaskStatus/
      );
    });

    it("should allow cancelling an already signed task", async function () {
      const { taskNFT, parent, child } = await deployFixture();

      await taskNFT.write.createTemplate(
        ["Clean Room", "Clean your room", "img", 100],
        { account: parent.account }
      );
      await taskNFT.write.mintTask([1n, child.account.address], {
        account: parent.account,
      });

      // Child signs
      await taskNFT.write.signTaskComplete([1n], { account: child.account });

      // Parent can still cancel a signed task
      await taskNFT.write.cancelTask([1n], { account: parent.account });

      const instance = await taskNFT.read.getInstance([1n]);
      assert.equal(instance.status, 3); // TaskStatus.Cancelled
    });

    it("should revert setTaskManager when already set", async function () {
      const { taskNFT } = await deployFixture();
      const [, , , mockTaskManager1, mockTaskManager2] = await viem.getWalletClients();

      // Set TaskManager first time
      await taskNFT.write.setTaskManager([mockTaskManager1.account.address]);

      // Try to set again - should fail
      await assert.rejects(
        taskNFT.write.setTaskManager([mockTaskManager2.account.address]),
        /TaskManagerAlreadySet/
      );
    });

    it("should revert setTaskManager with zero address", async function () {
      const { taskNFT } = await deployFixture();

      await assert.rejects(
        taskNFT.write.setTaskManager([zeroAddress]),
        /InvalidAddress/
      );
    });

    it("should revert createTemplate with control characters in name", async function () {
      const { taskNFT, parent } = await deployFixture();

      // Name with newline character
      await assert.rejects(
        taskNFT.write.createTemplate(
          ["Clean\nRoom", "Clean your room", "img", 100],
          { account: parent.account }
        ),
        /InvalidCharacters/
      );
    });

    it("should revert mintTask for non-existent template", async function () {
      const { taskNFT, parent, child } = await deployFixture();

      // Template 9999 doesn't exist
      await assert.rejects(
        taskNFT.write.mintTask([9999n, child.account.address], {
          account: parent.account,
        }),
        /TemplateNotFound/
      );
    });

    it("should revert completeTask for task not in ChildSigned status", async function () {
      const { taskNFT, parent, child } = await deployFixture();
      const [, , , mockTaskManager] = await viem.getWalletClients();

      await taskNFT.write.setTaskManager([mockTaskManager.account.address], {
        account: parent.account,
      });

      await taskNFT.write.createTemplate(
        ["Clean Room", "Clean your room", "img", 100],
        { account: parent.account }
      );
      await taskNFT.write.mintTask([1n, child.account.address], {
        account: parent.account,
      });

      // Try to complete without child signing
      await assert.rejects(
        taskNFT.write.completeTask([1n], { account: mockTaskManager.account }),
        /InvalidTaskStatus/
      );
    });
  });

  describe("Initializable", function () {
    it("should initialize with registry address", async function () {
      const [parent] = await viem.getWalletClients();

      // Deploy registry first using constructor (for backward compatibility test)
      const registry = await viem.deployContract("FamilyRegistry", [
        "Smith Family",
        parent.account.address,
      ]);

      // Deploy TaskNFT as clone (implementation has _initialized = true)
      const taskNFTAddress = await deployImplementationAndClone(viem, "TaskNFT");
      const taskNFT = await viem.getContractAt("TaskNFT", taskNFTAddress);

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

      const registry = await viem.deployContract("FamilyRegistry", [
        "Smith Family",
        parent.account.address,
      ]);

      const taskNFTAddress = await deployImplementationAndClone(viem, "TaskNFT");
      const taskNFT = await viem.getContractAt("TaskNFT", taskNFTAddress);
      await taskNFT.write.initialize([registry.address]);

      await assert.rejects(
        taskNFT.write.initialize([registry.address]),
        /AlreadyInitialized/
      );
    });

    it("should revert initialize with zero address", async function () {
      const taskNFTAddress = await deployImplementationAndClone(viem, "TaskNFT");
      const taskNFT = await viem.getContractAt("TaskNFT", taskNFTAddress);

      await assert.rejects(
        taskNFT.write.initialize([zeroAddress]),
        /InvalidAddress/
      );
    });
  });
});
