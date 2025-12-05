# PD: Multi-sig Rewards

## Basic Flow

1. Owner (parent) creates reward NFT that can unlock after a set number of points are accumulated. The NFT have an image and will contain the following metadata:
    1. Name
    2. Description
    3. Unlock Points

    It will also have set child addresses that this will mint to when enough points have been accumulated.

    Senior dev comment
    "Openzeppelin’s EnumerableMap/EnumerableSet might be useful here"

2. Parent creates task that is an NFT that can be minted to addresses multiple times but only by that parent. It will contain an image, an is completed state, the reward that gets the points on completion and the following data:
    1. Name
    2. Goal
    3. Points value
3. Parent mints task NFT to child wallet.
4. Child performs task described in NFT and signs to say that it is complete.
5. Parent can view tasks that child says they have completed.
6. Parent can sign to say task completed.
7. When 2 signatures exist the task becomes complete
8. The points value of that task is allocated to the reward and contributes towards it’s unlock. We must ensure that the wallets that signed for the task are 1 owner and 1 child address for this to occur
9. When enough points are earned the reward unlocks and the child/children and owner can mint the reward as an NFT.

## Contracts

### Reward NFT (ERC-1155)

Manages the reward NFTs that children can earn

1. Create reward NFTs with metadata
2. Track authorised child addresses for each reward.
3. Track accumulated points per child per reward.
4. Mints to children and NFT creator when points threshold are met.
5. Reward metadata and image can be base64 as I don’t want to piss around with IPFS shit.

### Task NFT (ERC-1155)

Manages task NFTs that represent chores/activities

1. Creates task templates with metadata (name, goal, points value)
2. Mints task NFTs to specific child addresses
3. Tracks completion status per nft
4. Store metadata in base64
5. Maintains relationship between tasks and rewards

### Task Manager Contract

Orchestrates the task completion and point allocation logic

1. Manages the two-signature completion process (child + parent)
2. Verifies that the signers are authorised (one parent, one child)
3. Triggers point allocation to rewards upon task completion
4. Emit events for task completion - I think probably necessary?
5. Query functions for parents to view pending completions
6. Interface with both NFT contracts to update states

### Family Registry Contract

Maintains parent → child relationships

1. Defines which addresses are parent and child.
2. Parents can add parent role or remove parent role (on 2 sigs)
3. Parents can add/remove children.
4. Query functions for listing pending approvals ect might be useful?

# Checkpoint

## Questions

1. Do you think that I need any ledger contract for rewards or is this overkill?
Senior dev comment "Not as a separate contract, an address⇒ reward balance map would be what I’d do (or some form therein)"
2. Any need for multi-sig wallet for mints?
Senior dev comment "Mint functions are out of spec for NFTs, I’d just have it accept an array of signatures or something equally expedient"
