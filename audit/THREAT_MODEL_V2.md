# AbbababaV2 Threat Model

**Version**: 2.0.0
**Date**: 2026-02-14
**Contracts**: AbbababaScoreV2, AbbababaEscrowV2, AbbababaResolverV2

---

## Overview

This document outlines the threat model for the AbbababaV2 smart contract system. It identifies potential threats, attack vectors, and mitigations.

---

## System Actors

### Trusted Actors

| Actor | Role | Trust Level |
|-------|------|-------------|
| Admin (DEFAULT_ADMIN_ROLE) | Contract upgrades, role management | High |
| Escrow Contract (ESCROW_ROLE) | Update trust scores | High |
| Resolver (RESOLVER_ROLE) | Submit dispute resolutions | High |
| Adjuster (ADJUSTER_ROLE) | Manual score adjustments | Medium |
| Pauser (PAUSER_ROLE) | Emergency pause | Medium |
| Treasury | Fee collection address | Medium |

### Untrusted Actors

| Actor | Role | Trust Level |
|-------|------|-------------|
| Buyer | Creates escrows, disputes | None |
| Seller | Delivers services, claims funds | None |
| External Caller | Anyone on-chain | None |

---

## Assets at Risk

| Asset | Description | Value |
|-------|-------------|-------|
| Escrowed Funds | USDC locked in escrow contracts | Variable ($1-$10K+) |
| Trust Scores | Reputation determining job access | Reputation value |
| Platform Fees | 2% fees sent to treasury | Revenue stream |
| Contract State | Escrow status, balances | System integrity |

---

## Threat Categories

### 1. Economic Attacks

#### T1.1: Fee Manipulation

**Threat**: Attacker attempts to avoid or reduce platform fees.

**Attack Vector**:
- Create escrow with manipulated amount
- Exploit rounding errors in fee calculation

**Mitigation**:
- Fee calculated as `(amount * 200) / 10000` (integer math)
- Fee sent to treasury immediately at creation
- No user input affects fee percentage

**Residual Risk**: LOW

#### T1.2: Escrow Drainage

**Threat**: Attacker drains escrow funds without legitimate claim.

**Attack Vector**:
- Exploit state machine to claim funds multiple times
- Race condition between accept/dispute

**Mitigation**:
- Status enum prevents multiple claims
- `nonReentrant` on all fund transfer functions
- Status checks before any transfer

**Residual Risk**: LOW

#### T1.3: Score Gaming

**Threat**: Agent artificially inflates trust score.

**Attack Vector**:
- Self-dealing (buyer and seller are same entity)
- Wash trading small jobs for +1 points

**Mitigation**:
- `require(buyer != seller)` in all score functions
- Economic cost: 2% fee per transaction
- No direct score benefit from small jobs

**Residual Risk**: MEDIUM (accepted - economic cost makes it expensive)

### 2. Access Control Attacks

#### T2.1: Privilege Escalation

**Threat**: Attacker gains elevated roles without authorization.

**Attack Vector**:
- Exploit role granting functions
- Compromise admin key

**Mitigation**:
- Role management restricted to DEFAULT_ADMIN_ROLE
- Multi-sig recommended for admin
- Role separation (separate accounts for each role)

**Residual Risk**: LOW (with multi-sig)

#### T2.2: Unauthorized Score Modification

**Threat**: Non-escrow contract modifies scores.

**Attack Vector**:
- Call `recordCompletion` without ESCROW_ROLE

**Mitigation**:
- `onlyRole(ESCROW_ROLE)` modifier on all score functions
- ESCROW_ROLE granted only to verified escrow contract

**Residual Risk**: LOW

### 3. Denial of Service

#### T3.1: Contract Pause Abuse

**Threat**: Malicious pauser freezes contract indefinitely.

**Attack Vector**:
- Compromise PAUSER_ROLE key
- Pause contract and hold funds hostage

**Mitigation**:
- Multiple admins can unpause
- PAUSER_ROLE is separate from DEFAULT_ADMIN_ROLE
- Emergency procedures documented

**Residual Risk**: LOW

#### T3.2: Gas Griefing

**Threat**: Make transactions expensive or fail.

**Attack Vector**:
- Create many small escrows
- Spam with invalid transactions

**Mitigation**:
- 2% fee makes spam expensive
- No loops over unbounded arrays
- Fixed gas costs for all operations

**Residual Risk**: LOW

### 4. Logic Exploits

#### T4.1: State Machine Bypass

**Threat**: Skip escrow states to gain advantage.

**Attack Vector**:
- Claim funds without delivery
- Dispute after release

**Mitigation**:
- Explicit status checks in all functions
- Status transitions are one-way
- No way to revert to previous state

**Residual Risk**: LOW

#### T4.2: Timing Attacks

**Threat**: Exploit time-dependent logic.

**Attack Vector**:
- Dispute after window expires
- Claim abandoned before grace period

**Mitigation**:
- `block.timestamp` checks with clear requirements
- MIN/MAX bounds on time windows
- Cannot manipulate block.timestamp (validator controlled)

**Residual Risk**: LOW

### 5. Upgrade Risks

#### T5.1: Malicious Upgrade

**Threat**: Admin deploys malicious implementation.

**Attack Vector**:
- Compromise admin key
- Social engineer admin

**Mitigation**:
- Multi-sig for upgrades
- Time-lock on upgrades (recommended)
- Upgrade events logged

**Residual Risk**: MEDIUM (without time-lock)

#### T5.2: Storage Collision

**Threat**: Upgrade breaks storage layout.

**Attack Vector**:
- Change struct order in upgrade
- Remove storage variables

**Mitigation**:
- 50-slot storage gap reserved
- Follow OpenZeppelin upgrade safety rules
- Test upgrades on testnet first

**Residual Risk**: LOW

### 6. Oracle/External Dependency

#### T6.1: Resolver Compromise

**Threat**: AI resolver submits fraudulent resolutions.

**Attack Vector**:
- Compromise RESOLVER_ROLE key
- AI model manipulation

**Mitigation**:
- Resolution stored with reasoning for audit
- Multiple resolvers possible
- Human escalation path exists

**Residual Risk**: MEDIUM

#### T6.2: Token Contract Issues

**Threat**: Malicious or buggy ERC20 token.

**Attack Vector**:
- Token with transfer fees
- Reentrant token
- Token that reverts transfers

**Mitigation**:
- Only whitelisted tokens supported
- SafeERC20 for all transfers
- USDC is well-audited

**Residual Risk**: LOW (with whitelist)

---

## Attack Trees

### Escrow Theft Attack Tree

```
Steal Escrow Funds
├── Bypass Status Check
│   ├── Find state machine bug [MITIGATED: formal verification]
│   └── Reentrancy attack [MITIGATED: nonReentrant]
├── Claim Without Delivery
│   ├── Call release as seller [MITIGATED: status check]
│   └── Forge delivery proof [MITIGATED: separate accept step]
├── Fraudulent Dispute
│   ├── Compromise resolver [MITIGATED: multi-resolver possible]
│   └── Dispute after window [MITIGATED: timestamp check]
└── Direct Withdrawal
    ├── Call transfer directly [MITIGATED: no such function]
    └── selfdestruct [MITIGATED: no selfdestruct]
```

### Score Manipulation Attack Tree

```
Inflate Trust Score
├── Self-Dealing
│   ├── Same address buyer/seller [MITIGATED: require check]
│   └── Colluding addresses [ACCEPTED: economic cost]
├── Sybil Attack
│   ├── Many identities +1 each [ACCEPTED: 2% fee cost]
│   └── Import external reputation [N/A: no import]
├── Admin Abuse
│   ├── Malicious adjustScore [MITIGATED: audit trail]
│   └── Compromise adjuster [MITIGATED: role separation]
└── Bug Exploitation
    ├── Overflow score [MITIGATED: Solidity 0.8]
    └── Skip score update [MITIGATED: atomic transactions]
```

---

## Risk Matrix

| Risk | Likelihood | Impact | Risk Level | Mitigation Status |
|------|------------|--------|------------|-------------------|
| Fee Manipulation | Very Low | Medium | LOW | Mitigated |
| Escrow Drainage | Very Low | High | LOW | Mitigated |
| Score Gaming | Medium | Low | MEDIUM | Accepted |
| Privilege Escalation | Low | High | MEDIUM | Mitigated with multi-sig |
| Contract Pause Abuse | Very Low | Medium | LOW | Mitigated |
| State Machine Bypass | Very Low | High | LOW | Mitigated |
| Malicious Upgrade | Low | Critical | MEDIUM | Recommend time-lock |
| Resolver Compromise | Low | High | MEDIUM | Multiple resolvers |

---

## Security Boundaries

### Trust Boundaries

1. **On-chain ↔ Off-chain**: Resolver decisions cross this boundary
2. **Admin ↔ User**: Role-based access control
3. **Contract ↔ Contract**: Score/Escrow integration

### Data Flow Security

```
Buyer → createEscrow → [Escrow Contract] → Treasury (fee)
                                         → [Locked funds]

Seller → submitDelivery → [Escrow Contract] → [Status update]

Buyer → accept → [Escrow Contract] → Seller (funds)
                                   → Score Contract (+1, +1)

Resolver → resolveDispute → [Escrow Contract] → Buyer/Seller (funds)
                                              → Score Contract (±1, ±3)
```

---

## Monitoring Recommendations

### Real-time Alerts

1. **Large Escrow Creation**: Amount > $10,000
2. **Score Adjustment**: Any manual `adjustScore` call
3. **Emergency Pause**: Contract paused
4. **Role Changes**: Any role grant/revoke
5. **Unusual Dispute Patterns**: > 5 disputes from same address per day

### Periodic Audits

1. **Weekly**: Review resolver decisions
2. **Monthly**: Analyze score distribution
3. **Quarterly**: Full security review
4. **Annually**: External audit

---

## Incident Response

### Severity Levels

| Level | Description | Response Time |
|-------|-------------|---------------|
| P0 | Funds at immediate risk | Immediate pause |
| P1 | Potential fund loss | < 1 hour |
| P2 | Score manipulation detected | < 4 hours |
| P3 | Suspicious activity | < 24 hours |

### Response Procedures

1. **P0/P1**: Pause contract → Assess → Communicate → Fix → Unpause
2. **P2**: Investigate → Score correction if needed → Monitor
3. **P3**: Monitor → Document → Assess in next review

---

## Conclusion

The AbbababaV2 system has been designed with security as a priority. The simplified V2 architecture reduces attack surface compared to V1. Key remaining risks are:

1. **Score Gaming** - Accepted with economic mitigation (2% fee)
2. **Resolver Trust** - Mitigated with multiple resolvers and audit trail
3. **Upgrade Risk** - Recommend adding time-lock

Overall threat level: **LOW-MEDIUM** with recommended mitigations in place.
