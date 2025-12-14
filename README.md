# Kids Rewards

A blockchain-based family task and rewards system. Parents create tasks for children, who earn points toward rewards upon completion.

## Architecture

This is a Turborepo monorepo using pnpm workspaces.

### Apps

- `apps/web` - Next.js 16 frontend (React 19)
- `apps/docs` - Documentation site

### Packages

- `packages/contracts` - Solidity smart contracts (Hardhat 3 + viem)
- `packages/ui` - Shared React component library
- `packages/eslint-config` - Shared ESLint configurations
- `packages/typescript-config` - Shared TypeScript configurations

## Smart Contracts

The contract system uses a factory pattern with EIP-1167 minimal proxies for gas-efficient family deployment.

### Core Contracts

| Contract | Description |
|----------|-------------|
| `FamilyFactory` | Deploys family contract suites using minimal proxies |
| `FamilyRegistry` | Manages family members (parents/children) and permissions |
| `TaskNFT` | ERC-721 tokens representing tasks assigned to children |
| `RewardNFT` | ERC-721 tokens representing rewards children can earn |
| `TaskManager` | Orchestrates task completion and point allocation |

### Flow

1. Parent calls `FamilyFactory.createFamily()` to deploy a new family suite
2. Parent adds children to the `FamilyRegistry`
3. Parent creates tasks via `TaskNFT` and rewards via `RewardNFT`
4. Parent assigns task instances to children
5. When a child completes a task, parent calls `TaskManager.completeTask()` to allocate points toward a reward

## Development

```bash
# Install dependencies
pnpm install

# Start all apps
pnpm dev

# Build all packages
pnpm build

# Lint
pnpm lint

# Type check
pnpm check-types
```

### Contracts

```bash
cd packages/contracts

# Compile
npx hardhat compile

# Run tests
npx hardhat test

# Test on OP L2 simulated network
npx hardhat test --network hardhatOp
```

## Tech Stack

- **Frontend**: Next.js 16, React 19, TypeScript
- **Contracts**: Solidity 0.8.28, Hardhat 3, viem
- **Build**: Turborepo, pnpm
- **Testing**: Node.js native test runner, Hardhat
