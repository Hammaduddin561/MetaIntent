# Research foundations

MetaIntent is **not** a paper reproduction. It is an engineering system that borrows mechanisms from recent clarification / planning papers and turns them into a product loop: **ask ≤2 → lock intent → write project pack**.

## Core papers

| Paper | Venue / ID | Idea we use |
|-------|------------|-------------|
| [Clarify When Necessary](https://arxiv.org/abs/2311.09469) (Intent-Sim) | NAACL Findings 2025 / arXiv 2023 | Entropy over competing **intents**; clarify only when useful |
| [CICC](https://aclanthology.org/2024.findings-naacl.156/) | NAACL Findings 2024 | Small clarification set; if set too large → **rephrase** |
| [Ask-before-Plan / CEP](https://arxiv.org/abs/2406.12639) | EMNLP Findings 2024 | Clarify → (tools) → **plan** pipeline |
| [Active Task Disambiguation](https://arxiv.org/abs/2502.04485) | arXiv 2025 | Questions that **split the solution space** (Bayesian experimental design / info gain) |
| [Uncertainty of Thoughts (UoT)](https://arxiv.org/abs/2402.03271) | arXiv 2024 | Uncertainty-aware info seeking; prefer high expected information gain |
| [QuestBench](https://arxiv.org/abs/2503.22674) | arXiv 2025 | Underspecified tasks as missing variables; ask the **right** missing question |
| [ClarifyGPT](https://dl.acm.org/doi/10.1145/3660810) | FSE / PACMSE 2024 | Detect ambiguity via **consistency** of generated solutions before coding |
| [CLAMBER](https://aclanthology.org/2024.acl-long.578/) | ACL 2024 | Ambiguity taxonomy (epistemic / linguistic / …) |
| [HumanEvalComm](https://dl.acm.org/doi/10.1145/3715109) | TOSEM 2025 | Incomplete / ambiguous / inconsistent **requirements** before codegen |
| [Ambig-SWE](https://arxiv.org/html/2502.13069v2) | arXiv 2025 | Underspecified software tasks; interaction recovers large performance gaps |

## How it maps into code

| Mechanism | File |
|-----------|------|
| Intent hypotheses + Shannon entropy | `ClarificationPolicy.sampleHypotheses` / `shannonEntropy` |
| CICC proceed / clarify / rephrase | `ClarificationPolicy.decide` |
| Solution sketches + split utility | `buildSolutionSketches` / `rankSlotsBySolutionSplit` |
| Consistency gate (agree → proceed) | `consistencyGate` |
| Requirement defects | `detectRequirementDefects` |
| Clarify budget ≤2 then lock | `MetaLoopEngine` + `MAX_CLARIFY_ROUNDS` |
| Locked contract + disk artifacts | `LockedIntent` / `ProjectBootstrap` |
| Naive vs locked proof | `naive-vs-locked.md` in project pack |
| CEP-style stages | MCP: clarify → bootstrap (plan files) → execute |

## What we deliberately do **not** claim

- We do not reproduce conformal prediction calibration sets (full CICC).
- We do not train trajectory-tuned CEP agents.
- We do not run full Bayesian experimental design with large solution samples (Active Disambiguation); we use a **lightweight** solution-sketch split proxy suitable for local 3B–8B models.
- `naive-vs-locked.md` is a product artifact, not an academic evaluation harness.

## Suggested citation blurb (README / thesis)

> MetaIntent implements an Ask-before-Plan bootstrap loop: Intent-Sim–style entropy over intent hypotheses, CICC-style rephrase when the prediction set is too large, Active Task Disambiguation–inspired ranking of clarification slots by solution-space split, and a ClarifyGPT-inspired consistency gate before writing a locked project pack (`intent.json`, `agent.md`, `week1.md`).
