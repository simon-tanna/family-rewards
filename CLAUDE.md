# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
# Development
pnpm dev                          # Start all apps in dev mode
pnpm dev --filter=web             # Start only web app (port 3000)
pnpm dev --filter=docs            # Start only docs app (port 3001)

# Build & Quality
pnpm build                        # Build all packages/apps
pnpm lint                         # Lint all packages
pnpm check-types                  # Type check all packages
pnpm format                       # Format with Prettier

# Contracts (run from packages/contracts)
npx hardhat test                  # Run contract tests
npx hardhat compile               # Compile Solidity contracts
npx hardhat test --network hardhatOp  # Test on OP L2 simulated network
```

## Architecture

This is a Turborepo monorepo with pnpm workspaces.

### Apps

- `apps/web` - Next.js 16 app (React 19) on port 3000
- `apps/docs` - Next.js 16 docs app on port 3001

### Packages

- `packages/ui` (`@repo/ui`) - Shared React component library. Components exported via `@repo/ui/button`, `@repo/ui/card`, etc.
- `packages/contracts` (`@repo/contracts`) - Solidity smart contracts using Hardhat 3 with viem. Supports L1 and OP L2 chains.
- `packages/eslint-config` (`@repo/eslint-config`) - Shared ESLint configs (`base.js`, `next.js`, `react-internal.js`)
- `packages/typescript-config` (`@repo/typescript-config`) - Shared tsconfig bases

### Key Patterns

- UI components use `"use client"` directive for client-side interactivity
- Contract tests use Node.js native `node:test` runner with viem for Ethereum interactions
- Hardhat configured with both L1 mainnet and OP L2 simulated networks
