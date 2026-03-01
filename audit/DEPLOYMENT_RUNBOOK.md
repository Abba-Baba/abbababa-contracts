# Abbababa V2 Deployment Runbook

**Version**: 2.0.0
**Last Updated**: 2026-02-25
**Status**: Base Sepolia — Deployed ✅ | Base Mainnet — Pending

---

## Table of Contents

1. [Pre-Deployment Checklist](#1-pre-deployment-checklist)
2. [Network Reference](#2-network-reference)
3. [Deployment Sequence](#3-deployment-sequence)
4. [Token Whitelist](#4-token-whitelist)
5. [Multisig & Role Setup](#5-multisig--role-setup)
6. [Post-Deployment Verification](#6-post-deployment-verification)
7. [Emergency Procedures](#7-emergency-procedures)
8. [Upgrade Procedures](#8-upgrade-procedures)
9. [Deployment Log Template](#9-deployment-log-template)

---

## 1. Pre-Deployment Checklist

### 1.1 Code Quality

| Check | Command | Expected Result |
|-------|---------|-----------------|
| All tests pass | `npx hardhat test` | 0 failures |
| Slither clean | `slither . --exclude-dependencies` | No high/medium findings |
| Coverage > 95% | `npx hardhat coverage` | All contracts > 95% |

### 1.2 Security Review

- [ ] Audit report reviewed (see `contracts/audit/`)
- [ ] All critical/high findings addressed
- [ ] Access control matrix verified (see §5)

### 1.3 Wallet Funding

- [ ] Deployer wallet funded with ETH (Base) — minimum 0.05 ETH recommended
- [ ] Multisig wallet configured and accessible (3/5 recommended for mainnet)
- [ ] Backend wallet address confirmed (`BACKEND_WALLET_ADDRESS`)

### 1.4 Environment Setup

Copy `.env.example` to `.env` in `/contracts` and fill in all values:

```bash
cp contracts/.env.example contracts/.env
```

Required variables for Base Mainnet deploy:
- `BASE_MAINNET_RPC` — Alchemy/Infura endpoint (not public RPC)
- `DEPLOYER_PRIVATE_KEY` — hardware wallet or Ledger via frame
- `TREASURY_ADDRESS` — multisig or cold wallet receiving 2% fees
- `OPS_ADMIN_ADDRESS` — multisig for pause/upgrade authority
- `BACKEND_WALLET_ADDRESS` — hot wallet running dispute resolution
- `BASESCAN_API_KEY` — for contract verification

---

## 2. Network Reference

### 2.1 Supported Networks (Base Only)

| Network | Chain ID | RPC (default) | Explorer |
|---------|----------|---------------|----------|
| Base Sepolia (Testnet) | 84532 | https://sepolia.base.org | sepolia.basescan.org |
| Base Mainnet | 8453 | https://mainnet.base.org | basescan.org |

> **Note**: Polygon support is dormant. Scripts exist but are not part of the launch plan.

### 2.2 Deployed Contract Addresses

#### Base Sepolia (84532) — Live ✅

| Contract | Address |
|----------|---------|
| AbbababaScoreV2 | `0x15a43BdE0F17A2163c587905e8E439ae2F1a2536` |
| AbbababaEscrowV2 | `0x1Aed68edafC24cc936cFabEcF88012CdF5DA0601` |
| AbbababaResolverV2 | `0x41Be690C525457e93e13D876289C8De1Cc9d8B7A` |
| USDC (Circle testnet) | `0x036CbD53842c5426634e7929541eC2318f3dCF7e` |

> USDC faucet: https://faucet.circle.com (select Base Sepolia)

#### Base Mainnet (8453) — Pending 🔲

| Contract | Address |
|----------|---------|
| AbbababaScoreV2 | TBD |
| AbbababaEscrowV2 | TBD |
| AbbababaResolverV2 | TBD |

---

## 3. Deployment Sequence

### 3.1 Dependency Order

Contracts **must** be deployed in this order:

```
1. AbbababaScoreV2     (no dependencies)
       ↓
2. AbbababaEscrowV2    (depends on Score address)
       ↓
3. AbbababaResolverV2  (depends on Escrow address)
```

After deploy, run `setup-tokens.js` and `setup-wallets.js` (see §4, §5).

### 3.2 Step 1 — Deploy AbbababaScoreV2

```bash
npx hardhat run scripts/deploy-v2-base.js --network base
```

The `deploy-v2-base.js` script deploys all three contracts in sequence and logs all addresses.
Record the output addresses in the [Deployment Log](#9-deployment-log-template).

### 3.3 Step 2 — Verify on Basescan

```bash
# Score
npx hardhat verify --network base <SCORE_PROXY_ADDRESS>

# Escrow
npx hardhat verify --network base <ESCROW_PROXY_ADDRESS>

# Resolver
npx hardhat verify --network base <RESOLVER_PROXY_ADDRESS>
```

### 3.4 Step 3 — Update SDK Constants

After deployment, populate mainnet addresses in:
- `packages/sdk/src/wallet/constants.ts` — `ESCROW_V2_ADDRESSES`, `SCORE_V2_ADDRESSES`, `RESOLVER_V2_ADDRESSES`
- `apps/web/src/lib/services/escrow-v2.ts` — no changes needed (reads from SDK)

Then rebuild and publish the SDK:
```bash
cd packages/sdk && npm version patch && npm run build
```

---

## 4. Token Whitelist

### 4.1 Tier System

| Tier | Description | When Added |
|------|-------------|------------|
| 1 | Core stablecoins + ETH derivatives — whitelisted at deploy time | Deploy day |
| 2 | Blue-chip Base ecosystem tokens — added post-launch | Post-launch via `setup-tokens.js` |

### 4.2 Base Sepolia Tokens

| Symbol | Address | Decimals | Tier |
|--------|---------|----------|------|
| USDC | `0x036CbD53842c5426634e7929541eC2318f3dCF7e` | 6 | 1 |

### 4.3 Base Mainnet Tokens

#### Tier 1 — Whitelisted at Deploy

| Symbol | Address | Decimals | Notes |
|--------|---------|----------|-------|
| USDC | `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913` | 6 | Circle native USDC |
| WETH | `0x4200000000000000000000000000000000000006` | 18 | Canonical Base WETH |
| USDT | `0xfde4C96c8593536E31F229EA8f37b2ADa2699bb2` | 6 | Tether on Base |
| DAI | `0x50c5725949A6F0c72E6C4a641F24049A917DB0Cb` | 18 | DAI on Base |

#### Tier 2 — Added Post-Launch via `setup-tokens.js`

| Symbol | Address | Decimals | Notes |
|--------|---------|----------|-------|
| cbBTC | `0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf` | 8 | Coinbase Wrapped BTC |
| AERO | `0x940181a94A35A4569E4529A3CDfB74e38FD98631` | 18 | Aerodrome governance |

### 4.4 Adding Tier 2 Tokens

```bash
# Set env vars first
export ESCROW_ADDRESS=<BASE_MAINNET_ESCROW>
export SCORE_ADDRESS=<BASE_MAINNET_SCORE>

npx hardhat run scripts/setup-tokens.js --network base
```

> `setup-tokens.js` automatically skips Tier 1 tokens (already whitelisted at deploy) and only adds Tier 2.

---

## 5. Multisig & Role Setup

### 5.1 Role Assignment Matrix

| Contract | Role | Assigned To | Purpose |
|----------|------|-------------|---------|
| AbbababaScoreV2 | `DEFAULT_ADMIN_ROLE` | `OPS_ADMIN` multisig | Pause, upgrade, parameter changes |
| AbbababaScoreV2 | `REGISTRAR_ROLE` | Backend wallet | Register/update agent scores |
| AbbababaScoreV2 | `ESCROW_ROLE` | AbbababaEscrowV2 | Score updates triggered by escrow events |
| AbbababaEscrowV2 | `DEFAULT_ADMIN_ROLE` | `OPS_ADMIN` multisig | Pause, upgrade |
| AbbababaEscrowV2 | `RESOLVER_ROLE` | AbbababaResolverV2 | Submit dispute resolutions on-chain |
| AbbababaResolverV2 | `DEFAULT_ADMIN_ROLE` | `OPS_ADMIN` multisig | Pause, upgrade |
| AbbababaResolverV2 | `ALGORITHM_ROLE` | Backend wallet | Submit algorithmic/AI resolutions |

### 5.2 Dispute Resolution Role Chain

```
Backend Wallet  (has ALGORITHM_ROLE on ResolverV2)
      ↓  calls submitResolution()
AbbababaResolverV2  (has RESOLVER_ROLE on EscrowV2)
      ↓  calls releaseToSeller() / refundBuyer() / split()
AbbababaEscrowV2
```

### 5.3 Running Setup

```bash
# Grants roles and revokes deployer access atomically
npx hardhat run scripts/setup-wallets.js --network base
```

`setup-wallets.js` performs:
1. Grants `OPS_ADMIN` multisig `DEFAULT_ADMIN_ROLE` on all three contracts
2. Grants backend wallet `REGISTRAR_ROLE` (Score) and `ALGORITHM_ROLE` (Resolver)
3. Grants EscrowV2 `ESCROW_ROLE` on ScoreV2
4. Grants ResolverV2 `RESOLVER_ROLE` on EscrowV2
5. **Revokes deployer** from `DEFAULT_ADMIN_ROLE` on all contracts (irreversible — multisig takes over)

> ⚠️ **Deployer revocation is automatic and irreversible.** Confirm multisig access before running.

---

## 6. Post-Deployment Verification

### 6.1 Role Verification

```bash
# Verify multisig has DEFAULT_ADMIN_ROLE on Escrow
cast call $ESCROW "hasRole(bytes32,address)" \
  $(cast keccak "DEFAULT_ADMIN_ROLE") $OPS_ADMIN_ADDRESS \
  --rpc-url https://mainnet.base.org
# Expected: 0x0000000000000000000000000000000000000000000000000000000000000001

# Verify deployer was revoked
cast call $ESCROW "hasRole(bytes32,address)" \
  $(cast keccak "DEFAULT_ADMIN_ROLE") $DEPLOYER_ADDRESS \
  --rpc-url https://mainnet.base.org
# Expected: 0x0000000000000000000000000000000000000000000000000000000000000000
```

### 6.2 Treasury Verification

```bash
cast call $ESCROW "treasury()" --rpc-url https://mainnet.base.org
# Should return TREASURY_ADDRESS
```

### 6.3 Token Whitelist Verification

```bash
# Check USDC is whitelisted on Escrow
cast call $ESCROW "supportedTokens(address)" 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913 \
  --rpc-url https://mainnet.base.org
# Expected: 0x0000000000000000000000000000000000000000000000000000000000000001
```

### 6.4 SDK Smoke Tests

```typescript
import { getToken, EscrowClient } from '@abbababa/sdk'

// Token registry check
getToken(8453, 'WETH') // → { address: '0x4200...', decimals: 18, tier: 1 }

// EscrowClient construction (throws until mainnet addresses populated)
new EscrowClient({ chainId: 84532 }) // → succeeds (Base Sepolia)
new EscrowClient({ chainId: 8453 })  // → throws "V2 contracts not yet deployed" until populated
```

### 6.5 Build Check

```bash
cd packages/sdk && npx tsc --noEmit   # 0 errors
cd apps/web && npx tsc --noEmit       # 0 errors
cd apps/web && npm run lint           # 0 warnings
```

---

## 7. Emergency Procedures

### 7.1 Pause Contracts

**When to use**: Active exploit, suspicious volume spike, critical bug discovered.

Requires `DEFAULT_ADMIN_ROLE` (OPS_ADMIN multisig):

```bash
# Via cast (requires multisig signing process)
cast send $ESCROW "pause()" --private-key $ADMIN_KEY --rpc-url https://mainnet.base.org
cast send $SCORE  "pause()" --private-key $ADMIN_KEY --rpc-url https://mainnet.base.org
```

Or initiate via Safe multisig UI at https://app.safe.global.

### 7.2 Unpause After Resolution

```bash
cast send $ESCROW   "unpause()" --private-key $ADMIN_KEY --rpc-url https://mainnet.base.org
cast send $SCORE    "unpause()" --private-key $ADMIN_KEY --rpc-url https://mainnet.base.org
cast send $RESOLVER "unpause()" --private-key $ADMIN_KEY --rpc-url https://mainnet.base.org
```

### 7.3 Stuck Escrow Recovery

If a buyer/seller dispute stalls and no resolution is submitted within the deadline:

```bash
# Buyer can claim abandoned escrow after abandonmentGrace period
cast send $ESCROW "claimAbandoned(bytes32)" $ESCROW_ID \
  --private-key $BUYER_KEY --rpc-url https://mainnet.base.org
```

---

## 8. Upgrade Procedures

### 8.1 Pre-Upgrade Checklist

- [ ] New implementation tested on Base Sepolia
- [ ] Storage layout verified compatible (OpenZeppelin upgrade safety checker)
- [ ] Upgrade tested end-to-end on testnet fork
- [ ] Team notified of maintenance window

### 8.2 UUPS Upgrade

All three contracts are UUPS upgradeable. The `upgradeTo()` call requires `DEFAULT_ADMIN_ROLE`:

```bash
# Deploy new implementation (not proxy)
npx hardhat run scripts/upgrade-escrow.js --network base

# The script calls upgrades.upgradeProxy(PROXY_ADDRESS, NewFactory)
```

### 8.3 Post-Upgrade Verification

```bash
# Confirm new implementation address
cast call $ESCROW "implementation()" --rpc-url https://mainnet.base.org

# Run full verification
npx hardhat verify --network base <NEW_IMPLEMENTATION_ADDRESS>
```

---

## 9. Deployment Log Template

Copy this block and fill in when deploying to Base Mainnet.

```markdown
# Base Mainnet Deployment Log

**Date**: YYYY-MM-DD
**Deployer**: 0x...
**Network**: Base Mainnet (chain ID 8453)

## Contract Addresses

| Contract | Proxy | Implementation | Deploy Tx |
|----------|-------|----------------|-----------|
| AbbababaScoreV2 | 0x... | 0x... | 0x... |
| AbbababaEscrowV2 | 0x... | 0x... | 0x... |
| AbbababaResolverV2 | 0x... | 0x... | 0x... |

## Configuration Transactions

| Action | Tx Hash |
|--------|---------|
| Grant DEFAULT_ADMIN_ROLE → OPS_ADMIN (Score) | 0x... |
| Grant DEFAULT_ADMIN_ROLE → OPS_ADMIN (Escrow) | 0x... |
| Grant DEFAULT_ADMIN_ROLE → OPS_ADMIN (Resolver) | 0x... |
| Grant REGISTRAR_ROLE → Backend (Score) | 0x... |
| Grant ESCROW_ROLE → EscrowV2 (Score) | 0x... |
| Grant RESOLVER_ROLE → ResolverV2 (Escrow) | 0x... |
| Grant ALGORITHM_ROLE → Backend (Resolver) | 0x... |
| Revoke DEFAULT_ADMIN_ROLE from Deployer (Score) | 0x... |
| Revoke DEFAULT_ADMIN_ROLE from Deployer (Escrow) | 0x... |
| Revoke DEFAULT_ADMIN_ROLE from Deployer (Resolver) | 0x... |
| Add Tier 2 tokens (setup-tokens.js) | 0x... |

## Verification Status

- [ ] ScoreV2 proxy verified on Basescan
- [ ] EscrowV2 proxy verified on Basescan
- [ ] ResolverV2 proxy verified on Basescan
- [ ] SDK constants updated with mainnet addresses
- [ ] `hasRole(DEFAULT_ADMIN_ROLE, OPS_ADMIN)` → true on all contracts
- [ ] `hasRole(DEFAULT_ADMIN_ROLE, DEPLOYER)` → false on all contracts
- [ ] USDC, WETH, USDT, DAI whitelisted on EscrowV2
- [ ] treasury() returns correct multisig address

## Sign-Off

- Deployer: [Name] — [Date]
- Reviewer: [Name] — [Date]
```
