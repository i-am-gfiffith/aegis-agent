# AegisAgent

**Autonomous Cross-Chain AI Commerce & Escrow Bridge**  
Built for **Build Your Bridge & Stellar Payments with Fystack and Gaian**

| Deliverable | Link / Identifier |
| --- | --- |
| **Deployed Soroban Contract ID** | `CD6DYPCWVMCKI6QX3E766P3V3FHB7IW4N4UHEFS7AYCCXYFLVXTN26I2` |
| **Stellar Lab / Explorer Link** | [Stellar Lab](https://lab.stellar.org/r/testnet/contract/CD6DYPCWVMCKI6QX3E766P3V3FHB7IW4N4UHEFS7AYCCXYFLVXTN26I2) / [Stellar Expert](https://stellar.expert/explorer/testnet/contract/CD6DYPCWVMCKI6QX3E766P3V3FHB7IW4N4UHEFS7AYCCXYFLVXTN26I2) |
| **Live App URL** | `TBD — frontend deployment URL` |
| **Demo Video Link** | `TBD — walkthrough video URL` |

---

## Overview

**AegisAgent** lets autonomous procurement and settlement AI agents pay real-world QR invoices without holding unrestricted signing authority. Every agent payment passes through a two-layer security boundary—**Fystack MPC** off-chain policy governance and an on-chain **Soroban** `AgentEscrowContract` on **Stellar Testnet**—before settling into local fiat (VND / INR) via **Gaian Network**.

- **Multi-Agent MPC Governance (`./backend/src/services/fystackService.ts`)**: Evaluates agent freeze status, per-transaction USD cap, daily velocity limit, balance, and merchant allowlist prior to 2-of-2 MPC cosigning, with support for `WalletType.MPC` wallet creation, idempotent withdrawals (`crypto.randomUUID()`), and automated treasury sweeps (`createSweepTask`).
- **On-Chain Deliverable Escrow (`./contracts/agent_escrow/src/lib.rs`)**: Locks USDC (SAC) in `AgentEscrowContract` (`lock_task_escrow`), enforces `amount <= max_policy_cap`, releases funds only upon matching `proof_hash` (`release_to_merchant`), and enables owner `clawback` once the deadline expires.
- **Local QR Fiat Off-Ramp (`./backend/src/services/gaianService.ts`)**: Executes Gaian's `parseQr` → `quote` → `placeOrder` → `verifyOrder` → `getOrderStatus` flow (with deterministic `1 USDC = 84.15 INR / 25,410 VND` sandbox fallback).
- **Operator Console (`./frontend`)**: React + TypeScript dashboard featuring live agent switching/freezing, task presets (including a `$5,000` prompt-injection stress test), execution feed, 4-stage bridge pipeline, Gaian QR settlement receipt, escrow ledger with clawback, and policy controls.

---

## Architecture

```mermaid
flowchart LR
    A["AI Agent Prompt"] --> B["Fystack MPC Policy Guard"]
    B -- "2/2 Cosign Approved" --> C["Soroban AgentEscrow Contract (Stellar Testnet)"]
    B -- "0/2 Rejected (Policy Breach)" --> X["Blocked & Logged"]
    C -- "lock_task_escrow + proof_hash verified" --> D["Gaian QR / Fiat Off-Ramp"]
    C -- "Deadline Expired" --> E["Owner Clawback"]
```

---

## Security: Stopping Prompt-Injection Treasury Drains

If a malicious invoice or prompt injection attempts to coerce an agent into wiring `$5,000.00` to an unapproved destination against a `$50.00` policy cap:

1. **Layer 1 — Fystack MPC Policy Guard**: `evaluatePolicyAndSign` inspects the requested transfer against the active `Policy` (`perTx`, `daily`, `merchants` allowlist, and agent `frozen` state). Any breach immediately aborts cosigning with `0/2 MPC Cosign Rejected` and returns a structured `PolicyViolation` before any blockchain transaction is constructed.
2. **Layer 2 — On-Chain Soroban `max_policy_cap`**: Even if an off-chain orchestrator were bypassed or compromised, `AgentEscrowContract::lock_task_escrow` requires `agent.require_auth()` and asserts `amount <= max_policy_cap`, panicking on-chain with `POLICY_VIOLATION: Exceeds agent spend cap`.
3. **Deliverable Lock & Clawback**: Funds that pass policy remain locked in the contract until `release_to_merchant` receives the exact 32-byte `proof_hash`, and `clawback` lets the `owner` reclaim locked tokens after `deadline`.

---

## Repository Structure

```text
.
├── contracts/agent_escrow/   # Soroban smart contract (soroban-sdk 22.0.0)
├── backend/                  # TypeScript + Express API (Fystack, Soroban, Gaian)
└── frontend/                 # React + Vite + Tailwind operator console
```

---

## Quickstart

### 1. Soroban Smart Contract (`./contracts/agent_escrow`)

Requires Rust, Cargo, `wasm32-unknown-unknown` (or `wasm32v1-none`), and the Stellar CLI (`stellar`).

```bash
cd contracts/agent_escrow
cargo test
stellar contract build
```

Deploy the compiled `.wasm` to Stellar Testnet and note the resulting contract ID for `SOROBAN_CONTRACT_ID`.

### 2. Backend API (`./backend`)

```bash
cd backend
cp .env.example .env
npm install
npm run build
npm run dev
```

- Runs on `http://localhost:3001` by default (`PORT=3001`).
- **Zero-config local mode**: Leaving `SOROBAN_CONTRACT_ID`, `DEPLOYER_SECRET_KEY`, `FYSTACK_API_KEY`, and `GAIAN_API_KEY` empty runs deterministic Testnet/MPC/FX simulations so every endpoint works out of the box.
- **Key endpoints**:
  - `GET /health`
  - `POST /api/tasks` & `POST /api/tasks/dispatch`
  - `GET /api/policies`, `PUT /api/policies`, `POST /api/policies`
  - `GET /api/agents`
  - `GET /api/escrows`
  - `POST /api/escrows/:id/clawback`

### 3. Frontend Console (`./frontend`)

```bash
cd frontend
cp .env.example .env
npm install
npm run build
npm run dev
```

- Set `VITE_API_URL=http://localhost:3001` in `frontend/.env` to connect to `./backend`, or leave `VITE_API_URL` blank to run in standalone browser simulation mode.
