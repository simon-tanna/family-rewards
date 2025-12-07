// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";
import {FamilyRegistry} from "../../contracts/core/FamilyRegistry.sol";
import {TaskNFT} from "../../contracts/core/TaskNFT.sol";
import {ITaskNFT} from "../../contracts/interfaces/ITaskNFT.sol";
import {Constants} from "../../contracts/libraries/Constants.sol";
import {Clones} from "@openzeppelin/contracts/proxy/Clones.sol";

contract TaskNFTFuzzTest is Test {
    FamilyRegistry public registry;
    TaskNFT public taskNFT;
    address public parent;
    address public child1;
    address public child2;
    address public taskManager;

    function setUp() public {
        parent = makeAddr("parent");
        child1 = makeAddr("child1");
        child2 = makeAddr("child2");
        taskManager = makeAddr("taskManager");

        vm.startPrank(parent);

        registry = new FamilyRegistry("Test Family", parent);

        // Deploy implementation and clone it (to mimic factory pattern)
        TaskNFT implementation = new TaskNFT();
        taskNFT = TaskNFT(Clones.clone(address(implementation)));
        taskNFT.initialize(address(registry));

        registry.addChild(child1);
        registry.addChild(child2);

        taskNFT.setTaskManager(taskManager);

        vm.stopPrank();
    }

    /// @notice Points validation within bounds
    function testFuzz_pointsValidation(uint32 points) public {
        if (points < Constants.MIN_TASK_POINTS || points > Constants.MAX_TASK_POINTS) {
            vm.expectRevert(
                abi.encodeWithSelector(
                    ITaskNFT.InvalidPoints.selector,
                    points,
                    Constants.MIN_TASK_POINTS,
                    Constants.MAX_TASK_POINTS
                )
            );
            vm.prank(parent);
            taskNFT.createTemplate("Test", "Desc", "img", points);
        } else {
            vm.prank(parent);
            taskNFT.createTemplate("Test", "Desc", "img", points);

            ITaskNFT.TaskTemplate memory template = taskNFT.getTemplate(1);
            assertEq(template.points, points, "Points should be set correctly");
        }
    }

    /// @notice Template counter increments correctly
    function testFuzz_templateCounterIncrementsCorrectly(uint8 numTemplates) public {
        numTemplates = uint8(bound(numTemplates, 1, 50));

        for (uint8 i = 0; i < numTemplates; i++) {
            vm.prank(parent);
            taskNFT.createTemplate(
                string(abi.encodePacked("Task-", _uint8ToString(i))),
                "Description",
                "img",
                100
            );
        }

        assertEq(taskNFT.getTemplateCount(), numTemplates, "Template count should match");
    }

    /// @notice Helper to convert uint8 to string (avoids control characters)
    function _uint8ToString(uint8 value) internal pure returns (string memory) {
        if (value == 0) return "0";
        uint8 temp = value;
        uint8 digits;
        while (temp != 0) {
            digits++;
            temp /= 10;
        }
        bytes memory buffer = new bytes(digits);
        while (value != 0) {
            digits -= 1;
            buffer[digits] = bytes1(uint8(48 + uint8(value % 10)));
            value /= 10;
        }
        return string(buffer);
    }

    /// @notice Instance counter increments correctly
    function testFuzz_instanceCounterIncrementsCorrectly(uint8 numInstances) public {
        numInstances = uint8(bound(numInstances, 1, 50));

        // Create a template first
        vm.prank(parent);
        taskNFT.createTemplate("Test Task", "Description", "img", 100);

        for (uint8 i = 0; i < numInstances; i++) {
            vm.prank(parent);
            taskNFT.mintTask(1, child1);
        }

        assertEq(taskNFT.getInstanceCount(), numInstances, "Instance count should match");
    }

    /// @notice Task status transitions correctly through lifecycle
    function testFuzz_taskStatusLifecycle(bool shouldCancel, bool shouldComplete) public {
        // Create template and mint task
        vm.prank(parent);
        taskNFT.createTemplate("Test Task", "Description", "img", 100);

        vm.prank(parent);
        taskNFT.mintTask(1, child1);

        // Verify initial status is Active
        ITaskNFT.TaskInstance memory instance = taskNFT.getInstance(1);
        assertEq(uint8(instance.status), uint8(ITaskNFT.TaskStatus.Active), "Initial status should be Active");

        if (shouldCancel) {
            // Cancel the task
            vm.prank(parent);
            taskNFT.cancelTask(1);

            instance = taskNFT.getInstance(1);
            assertEq(uint8(instance.status), uint8(ITaskNFT.TaskStatus.Cancelled), "Status should be Cancelled");
        } else {
            // Child signs
            vm.prank(child1);
            taskNFT.signTaskComplete(1);

            instance = taskNFT.getInstance(1);
            assertEq(uint8(instance.status), uint8(ITaskNFT.TaskStatus.ChildSigned), "Status should be ChildSigned");

            if (shouldComplete) {
                // TaskManager completes
                vm.prank(taskManager);
                taskNFT.completeTask(1);

                instance = taskNFT.getInstance(1);
                assertEq(uint8(instance.status), uint8(ITaskNFT.TaskStatus.Completed), "Status should be Completed");

                // Child should have the NFT
                uint256 balance = taskNFT.balanceOf(child1, 1);
                assertEq(balance, 1, "Child should have 1 task NFT");
            }
        }
    }

    /// @notice Only assigned child can sign
    function testFuzz_onlyAssignedChildCanSign(address signer) public {
        vm.assume(signer != address(0) && signer != child1);

        // Create template and mint to child1
        vm.prank(parent);
        taskNFT.createTemplate("Test Task", "Description", "img", 100);

        vm.prank(parent);
        taskNFT.mintTask(1, child1);

        // Non-assigned address should fail
        vm.expectRevert(
            abi.encodeWithSelector(ITaskNFT.NotAssignedChild.selector, 1, signer)
        );
        vm.prank(signer);
        taskNFT.signTaskComplete(1);
    }

    /// @notice Cancelled template cannot mint new tasks
    function testFuzz_cancelledTemplateCannotMint(uint8 numMintsBefore) public {
        numMintsBefore = uint8(bound(numMintsBefore, 0, 10));

        vm.prank(parent);
        taskNFT.createTemplate("Test Task", "Description", "img", 100);

        // Mint some tasks before cancelling
        for (uint8 i = 0; i < numMintsBefore; i++) {
            vm.prank(parent);
            taskNFT.mintTask(1, child1);
        }

        // Cancel the template
        vm.prank(parent);
        taskNFT.cancelTemplate(1);

        // Try to mint after cancel - should fail
        vm.expectRevert(abi.encodeWithSelector(ITaskNFT.TemplateCancelledError.selector, 1));
        vm.prank(parent);
        taskNFT.mintTask(1, child1);

        // Verify existing tasks are unaffected
        assertEq(taskNFT.getInstanceCount(), numMintsBefore, "Existing tasks should remain");
    }

    /// @notice getChildTasks returns all tasks for a child
    function testFuzz_getChildTasksReturnsAll(uint8 numTasks) public {
        numTasks = uint8(bound(numTasks, 0, 20));

        vm.prank(parent);
        taskNFT.createTemplate("Test Task", "Description", "img", 100);

        for (uint8 i = 0; i < numTasks; i++) {
            vm.prank(parent);
            taskNFT.mintTask(1, child1);
        }

        uint256[] memory tasks = taskNFT.getChildTasks(child1);
        assertEq(tasks.length, numTasks, "Should return all child tasks");
    }

    /// @notice getChildActiveTasks only returns active/signed tasks
    function testFuzz_getChildActiveTasksFiltersCorrectly(
        uint8 numActive,
        uint8 numCancelled,
        uint8 numCompleted
    ) public {
        numActive = uint8(bound(numActive, 0, 10));
        numCancelled = uint8(bound(numCancelled, 0, 10));
        numCompleted = uint8(bound(numCompleted, 0, 10));

        vm.prank(parent);
        taskNFT.createTemplate("Test Task", "Description", "img", 100);

        uint256 taskId = 0;

        // Create active tasks
        for (uint8 i = 0; i < numActive; i++) {
            vm.prank(parent);
            taskNFT.mintTask(1, child1);
            taskId++;
        }

        // Create and cancel tasks
        for (uint8 i = 0; i < numCancelled; i++) {
            vm.prank(parent);
            taskNFT.mintTask(1, child1);
            taskId++;

            vm.prank(parent);
            taskNFT.cancelTask(taskId);
        }

        // Create, sign, and complete tasks
        for (uint8 i = 0; i < numCompleted; i++) {
            vm.prank(parent);
            taskNFT.mintTask(1, child1);
            taskId++;

            vm.prank(child1);
            taskNFT.signTaskComplete(taskId);

            vm.prank(taskManager);
            taskNFT.completeTask(taskId);
        }

        uint256[] memory activeTasks = taskNFT.getChildActiveTasks(child1);
        assertEq(activeTasks.length, numActive, "Should only return active tasks");
    }

    /// @notice Task cannot be signed twice
    function test_cannotSignTwice() public {
        vm.prank(parent);
        taskNFT.createTemplate("Test Task", "Description", "img", 100);

        vm.prank(parent);
        taskNFT.mintTask(1, child1);

        // First sign succeeds
        vm.prank(child1);
        taskNFT.signTaskComplete(1);

        // Second sign fails
        vm.expectRevert(
            abi.encodeWithSelector(
                ITaskNFT.InvalidTaskStatus.selector,
                1,
                ITaskNFT.TaskStatus.ChildSigned,
                ITaskNFT.TaskStatus.Active
            )
        );
        vm.prank(child1);
        taskNFT.signTaskComplete(1);
    }

    /// @notice Task completion requires ChildSigned status
    function test_completionRequiresChildSigned() public {
        vm.prank(parent);
        taskNFT.createTemplate("Test Task", "Description", "img", 100);

        vm.prank(parent);
        taskNFT.mintTask(1, child1);

        // Try to complete without signing - should fail
        vm.expectRevert(
            abi.encodeWithSelector(
                ITaskNFT.InvalidTaskStatus.selector,
                1,
                ITaskNFT.TaskStatus.Active,
                ITaskNFT.TaskStatus.ChildSigned
            )
        );
        vm.prank(taskManager);
        taskNFT.completeTask(1);
    }

    /// @notice Points returned correctly from completeTask
    function testFuzz_completeTaskReturnsCorrectPoints(uint32 points) public {
        points = uint32(bound(points, Constants.MIN_TASK_POINTS, Constants.MAX_TASK_POINTS));

        vm.prank(parent);
        taskNFT.createTemplate("Test Task", "Description", "img", points);

        vm.prank(parent);
        taskNFT.mintTask(1, child1);

        vm.prank(child1);
        taskNFT.signTaskComplete(1);

        vm.prank(taskManager);
        (uint32 returnedPoints, address returnedChild) = taskNFT.completeTask(1);

        assertEq(returnedPoints, points, "Returned points should match template");
        assertEq(returnedChild, child1, "Returned child should match instance");
    }
}
