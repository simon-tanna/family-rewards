// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";
import {FamilyRegistry} from "../../contracts/core/FamilyRegistry.sol";
import {RewardNFT} from "../../contracts/core/RewardNFT.sol";
import {IRewardNFT} from "../../contracts/interfaces/IRewardNFT.sol";
import {Constants} from "../../contracts/libraries/Constants.sol";
import {Clones} from "@openzeppelin/contracts/proxy/Clones.sol";

contract RewardNFTFuzzTest is Test {
    FamilyRegistry public registry;
    RewardNFT public rewardNFT;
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
        RewardNFT implementation = new RewardNFT();
        rewardNFT = RewardNFT(Clones.clone(address(implementation)));
        rewardNFT.initialize(address(registry));

        registry.addChild(child1);
        registry.addChild(child2);

        rewardNFT.setTaskManager(taskManager);

        vm.stopPrank();
    }

    /// @notice Points should accumulate correctly and never decrease
    function testFuzz_pointsAccumulateCorrectly(uint32[] calldata pointsToAdd) public {
        vm.assume(pointsToAdd.length > 0 && pointsToAdd.length <= 20);

        // Create reward with high threshold so it doesn't auto-unlock
        address[] memory eligibleChildren = new address[](1);
        eligibleChildren[0] = child1;

        vm.prank(parent);
        rewardNFT.createReward("Test Reward", "Description", "img", 1_000_000, eligibleChildren);

        uint32 expectedTotal = 0;

        for (uint256 i = 0; i < pointsToAdd.length; i++) {
            uint32 points = uint32(bound(pointsToAdd[i], 1, 10_000));

            // Check for overflow
            if (uint256(expectedTotal) + uint256(points) > type(uint32).max) {
                break;
            }

            // Only add if reward not unlocked
            IRewardNFT.Reward memory reward = rewardNFT.getReward(1);
            if (reward.unlocked) break;

            expectedTotal += points;

            vm.prank(taskManager);
            rewardNFT.addPoints(1, child1, points);
        }

        IRewardNFT.Reward memory finalReward = rewardNFT.getReward(1);
        assertEq(finalReward.currentPoints, expectedTotal, "Points should accumulate correctly");
    }

    /// @notice Reward unlocks exactly when threshold is reached or exceeded
    function testFuzz_rewardUnlocksAtThreshold(uint32 unlockPoints, uint32 pointsToAdd) public {
        unlockPoints = uint32(bound(unlockPoints, 1, Constants.MAX_UNLOCK_POINTS));
        pointsToAdd = uint32(bound(pointsToAdd, 1, Constants.MAX_TASK_POINTS));

        address[] memory eligibleChildren = new address[](1);
        eligibleChildren[0] = child1;

        vm.prank(parent);
        rewardNFT.createReward("Test Reward", "Description", "img", unlockPoints, eligibleChildren);

        uint32 totalAdded = 0;
        bool shouldBeUnlocked = false;

        // Add points in chunks until we exceed threshold or hit limit
        while (totalAdded < unlockPoints && !shouldBeUnlocked) {
            uint32 toAdd = pointsToAdd;
            if (totalAdded + toAdd >= unlockPoints) {
                shouldBeUnlocked = true;
            }

            vm.prank(taskManager);
            rewardNFT.addPoints(1, child1, toAdd);
            totalAdded += toAdd;

            if (shouldBeUnlocked) break;
            if (totalAdded >= unlockPoints) {
                shouldBeUnlocked = true;
            }
        }

        IRewardNFT.Reward memory reward = rewardNFT.getReward(1);

        if (totalAdded >= unlockPoints) {
            assertTrue(reward.unlocked, "Reward should be unlocked when threshold reached");
        }
    }

    /// @notice Unlock points validation within bounds
    function testFuzz_unlockPointsValidation(uint32 unlockPoints) public {
        address[] memory eligibleChildren = new address[](1);
        eligibleChildren[0] = child1;

        if (unlockPoints < Constants.MIN_UNLOCK_POINTS || unlockPoints > Constants.MAX_UNLOCK_POINTS) {
            vm.expectRevert(
                abi.encodeWithSelector(
                    IRewardNFT.InvalidUnlockPoints.selector,
                    unlockPoints,
                    Constants.MIN_UNLOCK_POINTS,
                    Constants.MAX_UNLOCK_POINTS
                )
            );
            vm.prank(parent);
            rewardNFT.createReward("Test", "Desc", "img", unlockPoints, eligibleChildren);
        } else {
            vm.prank(parent);
            rewardNFT.createReward("Test", "Desc", "img", unlockPoints, eligibleChildren);

            IRewardNFT.Reward memory reward = rewardNFT.getReward(1);
            assertEq(reward.unlockPoints, unlockPoints, "Unlock points should be set correctly");
        }
    }

    /// @notice NFT minted to all eligible children on unlock
    function testFuzz_nftMintedToAllEligibleChildren(uint8 numChildren) public {
        numChildren = uint8(bound(numChildren, 1, 10));

        address[] memory children = new address[](numChildren);
        for (uint8 i = 0; i < numChildren; i++) {
            children[i] = makeAddr(string(abi.encodePacked("fuzzChild", i)));
            vm.prank(parent);
            registry.addChild(children[i]);
        }

        vm.prank(parent);
        rewardNFT.createReward("Test Reward", "Description", "img", 100, children);

        // Add enough points to unlock
        vm.prank(taskManager);
        rewardNFT.addPoints(1, children[0], 100);

        // Verify all children got the NFT
        for (uint8 i = 0; i < numChildren; i++) {
            uint256 balance = rewardNFT.balanceOf(children[i], 1);
            assertEq(balance, 1, "Each eligible child should have exactly 1 NFT");
        }

        // Parent (creator) should also have 1
        uint256 parentBalance = rewardNFT.balanceOf(parent, 1);
        assertEq(parentBalance, 1, "Parent should have exactly 1 NFT");
    }

    /// @notice Only eligible children can contribute points
    function testFuzz_onlyEligibleChildrenCanContribute(address contributor) public {
        vm.assume(contributor != address(0) && contributor != child1 && contributor != parent);

        address[] memory eligibleChildren = new address[](1);
        eligibleChildren[0] = child1;

        vm.prank(parent);
        rewardNFT.createReward("Test Reward", "Description", "img", 100, eligibleChildren);

        // Non-eligible child should fail
        vm.expectRevert(
            abi.encodeWithSelector(IRewardNFT.ChildNotEligible.selector, 1, contributor)
        );
        vm.prank(taskManager);
        rewardNFT.addPoints(1, contributor, 50);

        // Eligible child should succeed
        vm.prank(taskManager);
        rewardNFT.addPoints(1, child1, 50);

        IRewardNFT.Reward memory reward = rewardNFT.getReward(1);
        assertEq(reward.currentPoints, 50, "Points should be added for eligible child");
    }

    /// @notice Cannot add points after unlock
    function testFuzz_cannotAddPointsAfterUnlock(uint32 extraPoints) public {
        extraPoints = uint32(bound(extraPoints, 1, 10_000));

        address[] memory eligibleChildren = new address[](1);
        eligibleChildren[0] = child1;

        vm.prank(parent);
        rewardNFT.createReward("Test Reward", "Description", "img", 100, eligibleChildren);

        // Unlock the reward
        vm.prank(taskManager);
        rewardNFT.addPoints(1, child1, 100);

        IRewardNFT.Reward memory reward = rewardNFT.getReward(1);
        assertTrue(reward.unlocked, "Reward should be unlocked");

        // Try to add more points - should fail
        vm.expectRevert(abi.encodeWithSelector(IRewardNFT.RewardAlreadyUnlocked.selector, 1));
        vm.prank(taskManager);
        rewardNFT.addPoints(1, child1, extraPoints);
    }

    /// @notice Cannot cancel after unlock
    function test_cannotCancelAfterUnlock() public {
        address[] memory eligibleChildren = new address[](1);
        eligibleChildren[0] = child1;

        vm.prank(parent);
        rewardNFT.createReward("Test Reward", "Description", "img", 100, eligibleChildren);

        // Unlock the reward
        vm.prank(taskManager);
        rewardNFT.addPoints(1, child1, 100);

        // Try to cancel - should fail
        vm.expectRevert(abi.encodeWithSelector(IRewardNFT.RewardAlreadyUnlocked.selector, 1));
        vm.prank(parent);
        rewardNFT.cancelReward(1);
    }

    /// @notice getActiveRewards excludes cancelled and unlocked rewards
    function testFuzz_getActiveRewardsFiltersCorrectly(uint8 numRewards, uint8 cancelMask, uint8 unlockMask) public {
        numRewards = uint8(bound(numRewards, 1, 8));

        address[] memory eligibleChildren = new address[](1);
        eligibleChildren[0] = child1;

        uint256 expectedActive = 0;

        for (uint8 i = 0; i < numRewards; i++) {
            vm.prank(parent);
            rewardNFT.createReward(
                string(abi.encodePacked("Reward-", _uint8ToString(i))),
                "Desc",
                "img",
                100,
                eligibleChildren
            );

            uint256 rewardId = i + 1;
            bool shouldCancel = (cancelMask & (1 << i)) != 0;
            bool shouldUnlock = (unlockMask & (1 << i)) != 0;

            if (shouldCancel && !shouldUnlock) {
                vm.prank(parent);
                rewardNFT.cancelReward(rewardId);
            } else if (shouldUnlock && !shouldCancel) {
                vm.prank(taskManager);
                rewardNFT.addPoints(rewardId, child1, 100);
            } else {
                // Neither cancelled nor unlocked = active
                expectedActive++;
            }
        }

        uint256[] memory activeRewards = rewardNFT.getActiveRewards();
        assertEq(activeRewards.length, expectedActive, "Active rewards count mismatch");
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
}
