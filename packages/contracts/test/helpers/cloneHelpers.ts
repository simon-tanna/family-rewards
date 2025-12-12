/**
 * Helper functions for creating minimal proxy clones in tests.
 *
 * This is necessary because implementation contracts have _initialized = true
 * set in their constructors to prevent initialization attacks.
 *
 * Usage pattern for type-safe clone deployment:
 * ```typescript
 * // Deploy implementation and get clone address
 * const taskNFTAddress = await deployImplementationAndClone(viem, "TaskNFT");
 *
 * // Get typed contract instance using Hardhat-viem's getContractAt
 * const taskNFT = await viem.getContractAt("TaskNFT", taskNFTAddress);
 *
 * // Initialize the clone
 * await taskNFT.write.initialize([registryAddress]);
 * ```
 *
 * This pattern preserves Hardhat-viem's type inference because
 * `getContractAt` receives the contract name as a string literal.
 */

import type { Address, PublicClient, Account, Chain, Transport } from "viem";

/**
 * Minimal wallet client interface for deploying clones.
 * Using a simple interface that matches what we need from Hardhat-viem's wallet clients.
 */
interface MinimalWalletClient {
  account: Account;
  sendTransaction(args: { data: `0x${string}` }): Promise<`0x${string}`>;
}

/**
 * Hardhat-viem instance type.
 * Using a minimal interface that matches what we need for clone deployment.
 */
interface HardhatViem {
  getPublicClient(): Promise<PublicClient<Transport, Chain>>;
  getWalletClients(): Promise<MinimalWalletClient[]>;
  deployContract(
    contractName: string,
    constructorArgs?: unknown[]
  ): Promise<{ address: Address }>;
}

/**
 * Deploys a minimal proxy (EIP-1167 clone) pointing to an implementation contract
 * @param viem The Hardhat viem instance
 * @param implementation The address of the implementation contract
 * @returns The address of the deployed clone
 */
export async function deployClone(
  viem: HardhatViem,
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
  });

  const receipt = await publicClient.waitForTransactionReceipt({ hash });

  if (!receipt.contractAddress) {
    throw new Error("Clone deployment failed - no contract address");
  }

  return receipt.contractAddress;
}

/**
 * Deploys an implementation contract and creates a minimal proxy clone of it.
 * Returns the clone address - use `viem.getContractAt()` to get a typed contract instance.
 *
 * @param viem The Hardhat viem instance
 * @param contractName The name of the contract to deploy as implementation
 * @param constructorArgs Arguments for the implementation constructor (optional)
 * @returns The address of the deployed clone
 *
 * @example
 * ```typescript
 * const cloneAddress = await deployImplementationAndClone(viem, "TaskNFT");
 * const taskNFT = await viem.getContractAt("TaskNFT", cloneAddress);
 * ```
 */
export async function deployImplementationAndClone(
  viem: HardhatViem,
  contractName: string,
  constructorArgs: unknown[] = []
): Promise<Address> {
  // Deploy the implementation
  const implementation = await viem.deployContract(contractName, constructorArgs);

  // Create and return a clone
  return deployClone(viem, implementation.address);
}
