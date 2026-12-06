<h1 align="center">
  <img src="https://raw.githubusercontent.com/Hammaduddin561/MetaIntent/main/docs/icon.png?v=4" alt="MetaIntent" width="72" height="72" style="background:transparent" />
  <br/>
  MetaIntent
</h1>

<p align="center">
  <strong>Vague idea, locked intent, project pack on disk</strong><br />
  Clarify ≤2. Lock <code>intent.json</code>, bootstrap Cursor-ready files (Ollama / NVIDIA NIM)
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/metaintent"><img src="https://img.shields.io/npm/v/metaintent.svg?style=flat-square" alt="npm" /></a>
  <a href="https://ollama.com"><img src="https://img.shields.io/badge/LLM-Ollama-111111?style=flat-square" alt="Ollama" /></a>
  <a href="https://build.nvidia.com"><img src="https://img.shields.io/badge/LLM-NVIDIA%20NIM-76B900?style=flat-square" alt="NVIDIA NIM" /></a>
  <a href="https://modelcontextprotocol.io"><img src="https://img.shields.io/badge/Cursor-MCP-111111?style=flat-square" alt="MCP" /></a>
  <a href="https://www.typescriptlang.org/"><img src="https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-2ea44f?style=flat-square" alt="MIT License" /></a>
</p>

<p align="center">
  <a href="#overview"><img src="https://img.shields.io/badge/Overview-111111?style=for-the-badge" alt="Overview" /></a>
  <a href="#screenshots"><img src="https://img.shields.io/badge/Screenshots-212121?style=for-the-badge" alt="Screenshots" /></a>
  <a href="#quick-start"><img src="https://img.shields.io/badge/Quick%20start-111111?style=for-the-badge" alt="Quick start" /></a>
  <a href="#product-loop"><img src="https://img.shields.io/badge/Product%20loop-212121?style=for-the-badge" alt="Product loop" /></a>
  <a href="#architecture"><img src="https://img.shields.io/badge/Architecture-111111?style=for-the-badge" alt="Architecture" /></a>
  <a href="#backends"><img src="https://img.shields.io/badge/Backends-212121?style=for-the-badge" alt="Backends" /></a>
  <a href="#license"><img src="https://img.shields.io/badge/License-2ea44f?style=for-the-badge" alt="License" /></a>
</p>

## Overview

MetaIntent is a **local-first** Intent to Project Bootstrap. Drop a vague idea, answer at most two high-value questions, **lock** an intent contract, then write a real project pack agents can follow. Not another chat wrapper.

| Capability | What you get |
|---|---|
| **Clarify ≤2** | Research-inspired Ask-before-Plan loop, then hard lock |
| **Locked pack** | `intent.json`, `agent.md`, `week1.md`, `security.md`, `naive-vs-locked.md` |
| **Cursor rule** | `cursor-rule.md` installed into `.cursor/rules/` |
| **Surfaces** | npm CLI, Cursor MCP, and web demo (`localhost:8787`) |
| **LLMs** | Ollama (default) or NVIDIA NIM + optional fallback |

Default output: **`.metaintent/`** in the workspace (`mode=workspace`).  
Demo packs: `metaintent-projects/<slug>/` (`mode=pack`).

### Why lock intent

- Vague goals make agents **guess**; MetaIntent forces a short clarify then lock cycle.
- The pack is the product: files on disk Cursor / agents can obey.
- Local-first by default (Ollama). NIM is optional for stronger blueprints / demos.

## Screenshots

<table>
  <tr>
    <td width="100%" valign="top">
      <img src="https://raw.githubusercontent.com/Hammaduddin561/MetaIntent/main/docs/screenshots/home.png" alt="Home page" />
      <p align="center"><sub>Home: lock the intent, ship the pack</sub></p>
    </td>
  </tr>
  <tr>
    <td width="100%" valign="top">
      <img src="https://raw.githubusercontent.com/Hammaduddin561/MetaIntent/main/docs/screenshots/chat.png" alt="Demo chat" />
      <p align="center"><sub>Demo chat: ≤2 questions, then bootstrap</sub></p>
    </td>
  </tr>
</table>

## Quick start

**Requirements**

| Tool | Notes |
|---|---|
| [Node.js 20+](https://nodejs.org/) | CLI, MCP, local server |
| [Ollama](https://ollama.com) **or** NVIDIA NIM | Local LLM default, or cloud NIM key |
| Git | Clone / contribute |
| Cursor (optional) | MCP product path |

### Models (Ollama)

Pull any local model you want, then point MetaIntent at it in `.env`:

```bash
ollama pull <your-model>
```

```env
OLLAMA_MODEL=<your-model>
OLLAMA_MODEL_FAST=<your-fast-model>
OLLAMA_MODEL_QUALITY=<your-quality-model>
```

Works with any Ollama-compatible chat model. Not tied to one vendor.

### Install from npm

```bash
npx metaintent bootstrap "study planner for exam week" --workspace
# or
npm install -g metaintent
metaintent bootstrap "your idea" --workspace
```

### Install from source

```bash
git clone https://github.com/Hammaduddin561/MetaIntent.git
cd MetaIntent
npm install
copy .env.example .env
```

### Cursor MCP (main product)

Repo ships `.cursor/mcp.json`. Reload MCP in Cursor, then:

1. Call **`metaintent_bootstrap`** with your idea (`mode` defaults to `workspace`)
2. If it returns questions, answer once (or twice) via `answers`
3. Open **`.metaintent/`** and follow `intent.json` + `security.md`

Other tools: `health`, `start`, `clarify`, `generate`, `execute`, `session`

```bash
npm run mcp             # manual stdio server
npm run smoke:mcp       # tool list + health smoke
npm run smoke:bootstrap # e2e .metaintent pack on disk
npm run eval:golden     # clarification/lock quality suite
```

### CLI (source)

```bash
npm run cli -- bootstrap "study planner for exam week" --workspace --answers "web, students, 2 weeks, success=weekly plan done"
```

After `npm run build`, bin is `metaintent` (`package.json` maps to `dist/cli.js`).

### Web demo

```bash
npm run local
```

| Service | URL |
|---|---|
| Demo UI + API | http://127.0.0.1:8787/ |

Open the install section for copy-paste commands. Serious workflow = MCP / CLI bootstrap.  
Publish notes: [`docs/PUBLISH.md`](docs/PUBLISH.md)

## Product loop

```text
idea, clarify (≤2), lock intent, bootstrap files, then optional execute first task
```

Hero MCP tool: **`metaintent_bootstrap`**

```mermaid
flowchart LR
  A[Vague idea] --> B{ClarificationPolicy}
  B -->|clear enough| C[Lock intent.json]
  B -->|≤2 questions| D[User answers]
  D --> B
  B -->|rephrase / budget| C
  C --> E[ProjectBootstrap]
  E --> F[.metaintent pack]
  F --> G[Cursor rule + security.md]
  G --> H[Optional execute first task]
```

### Bootstrap pack

| File | Purpose |
|---|---|
| `intent.json` | Frozen goal, audience, platform, success metric, constraints |
| `agent.md` | Blueprint (stack, roadmap, system prompt) |
| `week1.md` | Checklist for v1 |
| `security.md` | Practical threat-model guardrails |
| `naive-vs-locked.md` | Proof: naive guess vs locked intent |
| `cursor-rule.md` | Installed into `.cursor/rules/` to enforce scope |

```mermaid
flowchart TB
  LOCK[Locked intent] --> WRITE[ProjectBootstrap]
  WRITE --> I[intent.json]
  WRITE --> A[agent.md]
  WRITE --> W[week1.md]
  WRITE --> S[security.md]
  WRITE --> N[naive-vs-locked.md]
  WRITE --> R[cursor-rule.md]
  R --> CR[.cursor/rules/*.mdc]
```

## Clarification policy

Full citations: [`docs/RESEARCH.md`](docs/RESEARCH.md)

| Idea | Paper | Use in MetaIntent |
|---|---|---|
| Intent entropy | [Intent-Sim](https://arxiv.org/abs/2311.09469) | Proceed only when a hypothesis dominates |
| Small set / rephrase | [CICC](https://aclanthology.org/2024.findings-naacl.156/) | ≤2 questions; else rephrase |
| Ask-before-Plan | [CEP](https://arxiv.org/abs/2406.12639) | Clarify, lock, bootstrap, then execute |
| Split solution space | [Active Task Disambiguation](https://arxiv.org/abs/2502.04485) | Rank slots by solution-split utility |
| Consistency before code | [ClarifyGPT](https://dl.acm.org/doi/10.1145/3660810) | Dual MVP sketches agree, then proceed |
| Missing variable Qs | [QuestBench](https://arxiv.org/abs/2503.22674) | Prefer the question that unlocks planning |
| Req defects | [HumanEvalComm](https://dl.acm.org/doi/10.1145/3715109) / [Ambig-SWE](https://arxiv.org/html/2502.13069v2) | Tag incomplete / ambiguous / inconsistent |

Hard product rule: **`MAX_CLARIFY_ROUNDS=2`** then lock.

```mermaid
stateDiagram-v2
  [*] --> Vague
  Vague --> Policy: start / bootstrap
  Policy --> Ask: entropy high / split needed
  Ask --> Policy: answers (round ≤ 2)
  Policy --> Lock: proceed OR max rounds
  Policy --> Rephrase: too diffuse
  Rephrase --> Vague
  Lock --> Pack: write .metaintent
  Pack --> [*]
```

## Architecture

MetaIntent is a **local-first** Node/TypeScript stack: web demo, npm CLI, and Cursor MCP all hit the same MetaLoop, lock, and bootstrap core.

### High-level system

```mermaid
flowchart TB
  subgraph Surfaces
    WEB[Web demo<br/>frontend + local-server]
    CLI[npm CLI<br/>metaintent bootstrap]
    MCP[Cursor MCP<br/>mcp-server.ts]
  end

  subgraph Core
    MLB[MetaLoopEngine]
    CP[ClarificationPolicy]
    LI[LockedIntent]
    PB[ProjectBootstrap]
    SG[SecurityGuardrail]
    AG[AgentGenerator]
  end

  subgraph LLMs
    FAC[LLMAdapterFactory]
    OLL[OllamaAdapter]
    NIM[NIMAdapter]
  end

  WEB --> MLB
  CLI --> MLB
  MCP --> MLB
  MLB --> CP
  MLB --> LI
  LI --> PB
  PB --> SG
  PB --> AG
  MLB --> FAC
  AG --> FAC
  FAC --> OLL
  FAC --> NIM
```

### Runtime surfaces

```mermaid
flowchart LR
  U[User] --> W[Browser :8787]
  U --> C[npx metaintent]
  U --> K[Cursor IDE]

  W --> S[local-server.ts]
  C --> CLI[cli.ts]
  K --> M[mcp-server.ts stdio]

  S --> CORE[MetaLoop + Bootstrap]
  CLI --> CORE
  M --> CORE
  CORE --> DISK[(.metaintent / metaintent-projects)]
```

### Layer responsibilities

| Layer | Role |
|---|---|
| **Frontend (`frontend/`)** | Install-first landing + optional demo chat |
| **local-server** | HTTP API for demo + health |
| **cli.ts** | `metaintent bootstrap` entry |
| **mcp-server.ts** | Cursor MCP tools (bootstrap-first) |
| **ClarificationPolicy** | ≤2 questions / rephrase / proceed |
| **ProjectBootstrap** | Writes the `.metaintent` pack + Cursor rule |
| **SecurityGuardrail** | Practical security notes in the pack |
| **Adapters** | Ollama + NIM via `LLMAdapterFactory` |

## Backends

| Mode | When | Config |
|---|---|---|
| **Ollama** (default) | Local / private | `PRIMARY_LLM_BACKEND=ollama` |
| **NVIDIA NIM** | Web demo / stronger blueprints | `PRIMARY_LLM_BACKEND=nim` + `NVIDIA_API_KEY` |

NIM key: [build.nvidia.com/settings](https://build.nvidia.com/settings)

Optional fallback: `FALLBACK_LLM_BACKEND=ollama` if NIM fails.

```mermaid
flowchart LR
  REQ[LLM request] --> F[LLMAdapterFactory]
  F -->|PRIMARY=ollama| O[Ollama]
  F -->|PRIMARY=nim| N[NVIDIA NIM]
  O -->|fail + FALLBACK| N2[Fallback backend]
  N -->|fail + FALLBACK| O2[Fallback backend]
```

## API

```bash
curl http://127.0.0.1:8787/health

curl -X POST http://127.0.0.1:8787/metaintent ^
  -H "Content-Type: application/json" ^
  -d "{\"action\":\"bootstrap\",\"input\":\"Study planner for exam week\",\"answers\":\"Web app for students, 2 weeks, success = weekly plan done\"}"
```

Actions: `bootstrap`, `start`, `clarify`, `generate`, `execute`, `replay`, `intent-map`

```mermaid
sequenceDiagram
  participant U as Client
  participant S as local-server
  participant M as MetaLoopEngine
  participant P as ProjectBootstrap
  U->>S: POST /metaintent action=bootstrap
  S->>M: clarify / lock
  M-->>S: locked intent OR questions
  alt questions
    S-->>U: clarify (≤2)
    U->>S: answers
    S->>M: continue
  end
  S->>P: write pack
  P-->>S: .metaintent paths
  S-->>U: artifacts + lockedIntent
```

## Project layout

```text
MetaIntent/
├── frontend/                 # Demo UI (install-first + bootstrap chat)
├── src/
│   ├── cli.ts                # metaintent bootstrap CLI
│   ├── mcp-server.ts         # Cursor MCP (bootstrap-first)
│   ├── local-server.ts       # Web + API
│   ├── adapters/             # Ollama + NIM
│   └── services/
│       ├── ClarificationPolicy.ts
│       ├── MetaLoopEngine.ts
│       ├── LockedIntent.ts
│       ├── SecurityGuardrail.ts
│       ├── ProjectBootstrap.ts
│       ├── runBootstrap.ts
│       └── AgentGenerator.ts
├── docs/
│   ├── icon.png              # Brand mark (README)
│   ├── RESEARCH.md
│   ├── PUBLISH.md
│   └── screenshots/          # README gallery
├── .metaintent/              # Workspace pack (gitignored)
├── metaintent-projects/      # Demo packs (gitignored)
├── .cursor/mcp.json
├── vercel.json
├── LICENSE
└── .env.example
```

## Stack

| Layer | Tech |
|---|---|
| Runtime | Node 20+ and TypeScript |
| Surfaces | Express local-server, npm CLI, and MCP SDK |
| LLMs | Ollama and NVIDIA NIM |
| Frontend | Vanilla HTML/CSS/JS (`frontend/`) |
| Package | [`metaintent` on npm](https://www.npmjs.com/package/metaintent) |

## Troubleshooting

| Symptom | Likely fix |
|---|---|
| `:8787` connection refused | `npm run local` |
| Ollama unreachable | `ollama serve` + pull a chat model, set `OLLAMA_MODEL` |
| NIM errors | Set `NVIDIA_API_KEY`; check `PRIMARY_LLM_BACKEND=nim` |
| MCP tools missing | Reload Cursor MCP; confirm `.cursor/mcp.json` |
| Empty `.metaintent/` | Run `npm run smoke:bootstrap` or CLI with `--workspace` |

## Contributing

1. Fork + branch from `main`
2. `npm install` then `npm run smoke:bootstrap`
3. Keep scope inside locked intent when working under `.metaintent/`
4. Open a PR with what changed and how you tested

## License

This project is licensed under the [MIT License](LICENSE).

```
MIT License

Copyright (c) 2025 Md Hammaduddin

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction..

Full terms: see the LICENSE file in this repository.
```
