// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";
import {FamilyRegistry} from "../../contracts/core/FamilyRegistry.sol";
import {IFamilyRegistry} from "../../contracts/interfaces/IFamilyRegistry.sol";

contract FamilyRegistryFuzzTest is Test {
    FamilyRegistry public registry;
    address public parent1;
    address public parent2;

    function setUp() public {
        parent1 = makeAddr("parent1");
        parent2 = makeAddr("parent2");

        vm.prank(parent1);
        registry = new FamilyRegistry("Test Family", parent1);
    }

    /// @notice Invariant: Parent count should never be zero after construction
    function testFuzz_parentCountNeverZero(uint8 numParentsToAdd) public {
        // Bound to reasonable range (0-4 additional parents, since max is 5)
        numParentsToAdd = uint8(bound(numParentsToAdd, 0, 4));

        // Add second parent (immediate when only 1 exists)
        if (numParentsToAdd > 0) {
            vm.prank(parent1);
            registry.proposeAddParent(parent2);
        }

        // Add more parents if needed (requires 2-of-N approval)
        for (uint8 i = 1; i < numParentsToAdd && registry.parentCount() < 5; i++) {
            address newParent = makeAddr(string(abi.encodePacked("parent", i + 2)));

            // Skip if already a parent or child
            if (registry.isParent(newParent) || registry.isChild(newParent)) continue;

            vm.prank(parent1);
            registry.proposeAddParent(newParent);

            // Approve with parent2
            uint256[] memory activeProposals = registry.getActiveProposals();
            if (activeProposals.length > 0) {
                vm.prank(parent2);
                registry.approveProposal(activeProposals[0]);
            }
        }

        // Invariant: always at least 1 parent
        assertTrue(registry.parentCount() >= 1, "Parent count should never be zero");
    }

    /// @notice No address can be both parent and child
    function testFuzz_cannotBeBothParentAndChild(address addr) public {
        vm.assume(addr != address(0) && addr != parent1);

        // Add as child first
        vm.prank(parent1);
        registry.addChild(addr);

        assertTrue(registry.isChild(addr), "Should be a child");

        // Attempting to add as parent should fail
        vm.expectRevert(
            abi.encodeWithSelector(IFamilyRegistry.CannotBeBothParentAndChild.selector, addr)
        );
        vm.prank(parent1);
        registry.proposeAddParent(addr);
    }

    /// @notice Parent who is a child cannot be added
    function testFuzz_cannotAddChildAsParent(address childAddr) public {
        vm.assume(childAddr != address(0) && childAddr != parent1 && childAddr != parent2);

        // Add as child
        vm.prank(parent1);
        registry.addChild(childAddr);

        // Try to propose as parent - should fail
        vm.expectRevert(
            abi.encodeWithSelector(IFamilyRegistry.CannotBeBothParentAndChild.selector, childAddr)
        );
        vm.prank(parent1);
        registry.proposeAddParent(childAddr);
    }

    /// @notice Child who is a parent cannot be added
    function testFuzz_cannotAddParentAsChild(address newParent) public {
        vm.assume(newParent != address(0) && newParent != parent1);

        // Add as second parent (immediate when single parent)
        vm.prank(parent1);
        registry.proposeAddParent(newParent);

        assertTrue(registry.isParent(newParent), "Should be a parent");

        // Try to add as child - should fail
        vm.expectRevert(
            abi.encodeWithSelector(IFamilyRegistry.CannotBeBothParentAndChild.selector, newParent)
        );
        vm.prank(parent1);
        registry.addChild(newParent);
    }

    /// @notice Adding children should increment child count correctly
    function testFuzz_childCountIncrementsCorrectly(uint8 numChildren) public {
        // Bound to reasonable range (max 20 children)
        numChildren = uint8(bound(numChildren, 0, 20));

        for (uint8 i = 0; i < numChildren; i++) {
            address child = makeAddr(string(abi.encodePacked("child", i)));

            // Skip if already a parent
            if (registry.isParent(child)) continue;

            vm.prank(parent1);
            registry.addChild(child);
        }

        assertEq(registry.childCount(), numChildren, "Child count mismatch");
    }

    /// @notice Cannot add duplicate children
    function testFuzz_cannotAddDuplicateChild(address childAddr) public {
        vm.assume(childAddr != address(0) && childAddr != parent1);

        // Add child first time
        vm.prank(parent1);
        registry.addChild(childAddr);

        // Try to add same child again - should fail
        vm.expectRevert(abi.encodeWithSelector(IFamilyRegistry.AlreadyChild.selector, childAddr));
        vm.prank(parent1);
        registry.addChild(childAddr);
    }

    /// @notice Cannot add duplicate parents
    function testFuzz_cannotAddDuplicateParent(address newParent) public {
        vm.assume(newParent != address(0) && newParent != parent1);

        // Add as second parent
        vm.prank(parent1);
        registry.proposeAddParent(newParent);

        assertTrue(registry.isParent(newParent), "Should be a parent");

        // Try to add same parent again - should fail
        vm.expectRevert(abi.encodeWithSelector(IFamilyRegistry.AlreadyParent.selector, newParent));
        vm.prank(parent1);
        registry.proposeAddParent(newParent);
    }

    /// @notice Zero address validation for children
    function test_cannotAddZeroAddressAsChild() public {
        vm.expectRevert(IFamilyRegistry.InvalidAddress.selector);
        vm.prank(parent1);
        registry.addChild(address(0));
    }

    /// @notice Zero address validation for parents
    function test_cannotAddZeroAddressAsParent() public {
        vm.expectRevert(IFamilyRegistry.InvalidAddress.selector);
        vm.prank(parent1);
        registry.proposeAddParent(address(0));
    }

    /// @notice getParents returns correct addresses
    function testFuzz_getParentsReturnsCorrectAddresses(uint8 numParents) public {
        // Bound to valid range (already have 1, max is 5)
        numParents = uint8(bound(numParents, 1, 5));

        address[] memory expectedParents = new address[](numParents);
        expectedParents[0] = parent1;

        // Add additional parents
        for (uint8 i = 1; i < numParents; i++) {
            address newParent = makeAddr(string(abi.encodePacked("fuzzParent", i)));
            expectedParents[i] = newParent;

            vm.prank(parent1);
            registry.proposeAddParent(newParent);

            // For 3rd+ parent, need approval from existing parent
            if (i >= 2) {
                uint256[] memory activeProposals = registry.getActiveProposals();
                if (activeProposals.length > 0) {
                    vm.prank(expectedParents[1]); // parent2 approves
                    registry.approveProposal(activeProposals[0]);
                }
            }
        }

        address[] memory actualParents = registry.getParents();
        assertEq(actualParents.length, numParents, "Parent count mismatch");

        // Verify all expected parents are in the actual list
        for (uint8 i = 0; i < numParents; i++) {
            bool found = false;
            for (uint8 j = 0; j < actualParents.length; j++) {
                if (actualParents[j] == expectedParents[i]) {
                    found = true;
                    break;
                }
            }
            assertTrue(found, "Expected parent not found");
        }
    }
}
