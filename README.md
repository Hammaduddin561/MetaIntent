<div align="center">

![MetaIntent Banner](docs/screenshots/banner.png)

# MetaIntent

**Vague idea → locked intent → project pack on disk**

Local-first **Intent → Project Bootstrap** for Cursor (MCP), npm CLI, and a web demo.  
Not another chat wrapper — clarify ≤2, lock a contract, write files agents can follow.

[![npm](https://img.shields.io/npm/v/metaintent.svg)](https://www.npmjs.com/package/metaintent)
[![Ollama](https://img.shields.io/badge/LLM-Ollama-black)](https://ollama.com)
[![NIM](https://img.shields.io/badge/LLM-NVIDIA%20NIM-76B900)](https://build.nvidia.com)
[![MCP](https://img.shields.io/badge/Cursor-MCP-blue)](https://modelcontextprotocol.io)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6)](https://www.typescriptlang.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

[npm package](https://www.npmjs.com/package/metaintent) · [GitHub](https://github.com/Hammaduddin561/MetaIntent)

</div>

---

## Why this exists

Advanced models still **guess** when the goal is vague. MetaIntent forces a short Ask-before-Plan loop (≤2 answers), **locks** an intent contract, then writes a real project pack + security guardrails:

| File | Purpose |
|------|---------|
| `intent.json` | Frozen goal, audience, platform, success metric, constraints |
| `agent.md` | Blueprint (stack, roadmap, system prompt) |
| `week1.md` | Checklist for v1 |
| `security.md` | Threat-model guardrails (practical — not “quantum / unbreakable RE”) |
| `naive-vs-locked.md` | Proof: naive guess vs locked intent |
| `cursor-rule.md` | Installed into `.cursor/rules/` to enforce scope |

Default output (project use): **`.metaintent/`** in the workspace (`mode=workspace`).  
Demo packs: `metaintent-projects/<slug>/` (`mode=pack`).

---

## Product loop

```text
idea → clarify (≤2) → lock intent → bootstrap files → (optional) execute first task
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

---

## Architecture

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

---

## Clarification policy (research-inspired)

Full citations: [`docs/RESEARCH.md`](docs/RESEARCH.md)

| Idea | Paper | Use in MetaIntent |
|------|-------|-------------------|
| Intent entropy | [Intent-Sim](https://arxiv.org/abs/2311.09469) | Proceed only when a hypothesis dominates |
| Small set / rephrase | [CICC](https://aclanthology.org/2024.findings-naacl.156/) | ≤2 questions; else rephrase |
| Ask-before-Plan | [CEP](https://arxiv.org/abs/2406.12639) | Clarify → lock → bootstrap → execute |
| Split solution space | [Active Task Disambiguation](https://arxiv.org/abs/2502.04485) | Rank slots by solution-split utility |
| Consistency before code | [ClarifyGPT](https://dl.acm.org/doi/10.1145/3660810) | Dual MVP sketches agree → proceed |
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

---

## Bootstrap pack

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

---

## Quick start

### Requirements

- Node.js 20+
- [Ollama](https://ollama.com) **or** NVIDIA NIM API key

```bash
ollama pull qwen2.5-coder:3b
ollama pull qwen2.5-coder:7b
```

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

`.cursor/mcp.json` is already set. Reload MCP in Cursor, then call:

1. `metaintent_bootstrap` with your idea (`mode` defaults to `workspace`)  
2. If it returns questions → answer once (or twice) via `answers`  
3. Open **`.metaintent/`** and follow `intent.json` + `security.md`

Other tools: `health` · `start` · `clarify` · `generate` · `execute` · `session`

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

After `npm run build`, bin is `metaintent` (`package.json` → `dist/cli.js`).

### Web demo

```bash
npm run local
```

Open **http://127.0.0.1:8787/** — demo UI + **Install** section. Serious workflow = MCP / CLI bootstrap.

Publish / deploy steps: [`docs/PUBLISH.md`](docs/PUBLISH.md)

---

## Backends

| Mode | When | Config |
|------|------|--------|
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

---

## API

```bash
curl http://127.0.0.1:8787/health

curl -X POST http://127.0.0.1:8787/metaintent ^
  -H "Content-Type: application/json" ^
  -d "{\"action\":\"bootstrap\",\"input\":\"Study planner for exam week\",\"answers\":\"Web app for students, 2 weeks, success = weekly plan done\"}"
```

Actions: `bootstrap` · `start` · `clarify` · `generate` · `execute` · `replay` · `intent-map`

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

---

## Layout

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
│   ├── RESEARCH.md
│   ├── PUBLISH.md
│   └── screenshots/
├── .metaintent/              # Workspace pack (gitignored)
├── metaintent-projects/      # Demo packs (gitignored)
├── .cursor/mcp.json
├── vercel.json
└── .env.example
```

---

## Screenshots

| Home | Chat |
|------|------|
| ![Home](docs/screenshots/home.png) | ![Chat](docs/screenshots/chat.png) |

---

## Contributing

1. Fork + branch from `main`
2. `npm install` · `npm run smoke:bootstrap`
3. Keep scope inside locked intent when working under `.metaintent/`
4. Open a PR with what changed and how you tested

---

## License

MIT © Md Hammaduddin
