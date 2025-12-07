/**
 * Helper functions for creating minimal proxy clones in tests
 * This is necessary because implementation contracts have _initialized = true
 * set in their constructors to prevent initialization attacks.
 */

import { type Address, encodeDeployData, keccak256 } from "viem";
import type { NetworkConnector } from "hardhat/types";

/**
 * Deploys a minimal proxy (EIP-1167 clone) of an implementation contract
 * @param viem The Hardhat viem instance
 * @param implementation The address of the implementation contract
 * @returns The address of the deployed clone
 */
export async function deployClone(
  viem: NetworkConnector["viem"],
  implementation: Address
): Promise<Address> {
  const publicClient = await viem.getPublicClient();
  const [deployer] = await viem.getWalletClients();

  // EIP-1167 minimal proxy bytecode
  // This is the standard minimal proxy pattern that OpenZeppelin's Clones library uses
  const cloneBytecode = `0x3d602d80600a3d3981f3363d3d373d3d3d363d73${implementation.slice(
    2
  )}5af43d82803e903d91602b57fd5bf3` as `0x${string}`;

  // Deploy the clone
  const hash = await deployer.sendTransaction({
    data: cloneBytecode,
    account: deployer.account,
  });

  const receipt = await publicClient.waitForTransactionReceipt({ hash });

  if (!receipt.contractAddress) {
    throw new Error("Clone deployment failed - no contract address");
  }

  return receipt.contractAddress;
}

/**
 * Deploys an implementation and returns a clone of it
 * @param viem The Hardhat viem instance
 * @param contractName The name of the contract to deploy
 * @param constructorArgs Arguments for the implementation constructor
 * @returns The clone contract instance
 */
export async function deployContractAsClone<T>(
  viem: NetworkConnector["viem"],
  contractName: string,
  constructorArgs: any[] = []
): Promise<T> {
  // Deploy the implementation
  const implementation = await viem.deployContract(contractName, constructorArgs);

  // Create a clone
  const cloneAddress = await deployClone(viem, implementation.address);

  // Get contract instance at clone address
  const clone = await viem.getContractAt(contractName, cloneAddress);

  return clone as T;
}
