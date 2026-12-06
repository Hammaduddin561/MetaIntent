/**
 * Research-inspired clarification policy
 *
 * - Intent-Sim (Clarify When Necessary) — entropy over intents — arXiv:2311.09469
 * - CICC — small prediction set else rephrase — NAACL Findings 2024
 * - Ask-before-Plan / CEP — clarify → plan — arXiv:2406.12639
 * - Active Task Disambiguation — questions that split solution space — arXiv:2502.04485
 * - UoT — uncertainty / info-gain question selection — arXiv:2402.03271
 * - ClarifyGPT — consistency check before codegen — FSE 2024
 * - CLAMBER — ambiguity taxonomy — ACL 2024
 * - HumanEvalComm / Ambig-SWE — incomplete / ambiguous / inconsistent requirements
 */

import { askLLM, extractJsonObject } from '../utils/llm';

export type AmbiguityKind = 'epistemic' | 'linguistic' | 'output' | 'underspecified' | 'none';
export type PolicyAction = 'proceed' | 'clarify' | 'rephrase';
export type RequirementDefect = 'ambiguous' | 'incomplete' | 'inconsistent';

export interface IntentHypothesis {
  id: string;
  label: string;
  description: string;
  confidence: number;
  missingSlots: string[];
}

/** Candidate MVP solutions (Active Task Disambiguation / UoT) */
export interface SolutionSketch {
  id: string;
  hypothesisId: string;
  mvp: string;
  stackHint: string;
  criticalSlots: string[];
}

export interface ClarificationSlot {
  slot: string;
  expectedInfoGain: number;
  /** How evenly this slot splits competing solutions (0–1, ~0.5 ideal) */
  splitUtility: number;
  question: string;
  coversHypotheses: string[];
}

export interface ConsistencyReport {
  consistent: boolean;
  agreement: number;
  naiveSketch: SolutionSketch | null;
  rivalSketch: SolutionSketch | null;
  note: string;
}

export interface ClarificationDecision {
  action: PolicyAction;
  entropy: number;
  maxConfidence: number;
  ambiguityKinds: AmbiguityKind[];
  requirementDefects: RequirementDefect[];
  hypotheses: IntentHypothesis[];
  solutionSketches: SolutionSketch[];
  consistency: ConsistencyReport;
  topSlots: ClarificationSlot[];
  reasoning: string;
  ambiguityScore: number;
  papersApplied: string[];
}

const MAX_CLARIFY_SET = 4; // CICC / Miller cognitive load

export class ClarificationPolicy {
  async decide(
    userInput: string,
    conversationHistory: string[] = []
  ): Promise<ClarificationDecision> {
    const hypotheses = await this.sampleHypotheses(userInput, conversationHistory);
    const normalized = this.normalizeConfidences(hypotheses);
    const entropy = this.shannonEntropy(normalized.map((h) => h.confidence));
    const maxConfidence = Math.max(...normalized.map((h) => h.confidence), 0);
    const ambiguityKinds = this.inferAmbiguityKinds(userInput, normalized);
    const sketches = this.buildSolutionSketches(normalized, userInput);
    const consistency = this.consistencyGate(sketches, normalized);
    const topSlots = this.rankSlotsBySolutionSplit(normalized, sketches);
    const requirementDefects = this.detectRequirementDefects(
      userInput,
      normalized,
      consistency,
      entropy
    );

    let action: PolicyAction = 'clarify';
    let reasoning = '';
    const papersApplied: string[] = ['Intent-Sim', 'CICC', 'CEP', 'Active Task Disambiguation'];

    const activeSet = normalized.filter((h) => h.confidence >= 0.12);

    // If history already has a substantial user answer, prefer clarify/proceed over rephrase
    const historyBlob = conversationHistory.join('\n');
    const richContext =
      historyBlob.length > 120 ||
      /(audience|student|web|mobile|week|success|mvp|for )/i.test(userInput + '\n' + historyBlob);

    // CICC: prediction set too large → rephrase (skip when user already added rich detail)
    if (activeSet.length > MAX_CLARIFY_SET && entropy >= 1.4 && !richContext) {
      action = 'rephrase';
      reasoning =
        'CICC: prediction set too large for a useful clarification menu — ask for a sharper rephrase (goal, audience, constraint).';
      papersApplied.push('CICC-rephrase');
    } else if (richContext && maxConfidence >= 0.4 && topSlots.every((s) => s.expectedInfoGain < 0.35)) {
      action = 'proceed';
      reasoning =
        'User already provided rich constraints (audience/platform/timeline/success). Intent-Sim: proceed to lock.';
      papersApplied.push('rich-context-proceed');
    } else if (
      consistency.consistent &&
      maxConfidence >= 0.62 &&
      entropy <= 1.05 &&
      (topSlots.length === 0 || topSlots[0].expectedInfoGain < 0.22)
    ) {
      // ClarifyGPT-style: dual solution sketches agree → safe to proceed
      action = 'proceed';
      reasoning =
        `ClarifyGPT-style consistency gate: rival MVP sketches agree (${Math.round(consistency.agreement * 100)}%). Intent-Sim entropy=${entropy.toFixed(2)}. Proceed to plan.`;
      papersApplied.push('ClarifyGPT-consistency');
    } else if (maxConfidence >= 0.72 && entropy <= 0.85 && topSlots.length === 0) {
      action = 'proceed';
      reasoning =
        'Intent-Sim: low entropy + dominant hypothesis, no high-value slots left. Proceed (Ask-before-Plan).';
    } else if (
      maxConfidence >= 0.78 &&
      entropy <= 1.0 &&
      topSlots.every((s) => s.expectedInfoGain < 0.18)
    ) {
      action = 'proceed';
      reasoning =
        'UoT/VoI: remaining questions have low expected information gain — clarify would not change the plan much.';
      papersApplied.push('UoT');
    } else if (topSlots.length === 0) {
      action = entropy > 1.2 ? 'rephrase' : 'proceed';
      reasoning =
        action === 'rephrase'
          ? 'High uncertainty without discriminative slots — request a concrete outcome statement.'
          : 'No discriminative slots; lock best interpretation and plan.';
    } else if (!consistency.consistent && topSlots.length > 0) {
      action = 'clarify';
      reasoning =
        `Active Task Disambiguation: competing solutions diverge (${consistency.note}). Ask the question that best splits the solution space: “${topSlots[0].slot}”.`;
      papersApplied.push('ClarifyGPT-divergence');
    } else {
      action = 'clarify';
      reasoning =
        'Non-trivial intent entropy with solution-splitting slots. Ask ≤2 max info-gain questions (QuestBench: ask the right missing variable).';
      papersApplied.push('QuestBench');
    }

    // Incomplete requirements (Ambig-SWE / HumanEvalComm) always prefer clarify if critical slots open
    if (
      action === 'proceed' &&
      requirementDefects.includes('incomplete') &&
      topSlots.some((s) => s.expectedInfoGain >= 0.35)
    ) {
      action = 'clarify';
      reasoning =
        'Ambig-SWE/HumanEvalComm: requirements incomplete on a high-split slot — clarify before planning.';
      papersApplied.push('Ambig-SWE');
    }

    const ambiguityScore = this.entropyToAmbiguityScore(entropy, maxConfidence, action);

    return {
      action,
      entropy: Number(entropy.toFixed(3)),
      maxConfidence: Number(maxConfidence.toFixed(3)),
      ambiguityKinds,
      requirementDefects,
      hypotheses: normalized,
      solutionSketches: sketches,
      consistency,
      topSlots: topSlots.slice(0, 2),
      reasoning,
      ambiguityScore,
      papersApplied: [...new Set(papersApplied)],
    };
  }

  private async sampleHypotheses(
    userInput: string,
    history: string[]
  ): Promise<IntentHypothesis[]> {
    const heuristic = this.heuristicHypotheses(userInput);

    try {
      const prompt = `You estimate competing user INTENTS (Intent-Sim) and missing variables (QuestBench-style).

User input: "${userInput}"
${history.length ? `History:\n${history.slice(-6).join('\n')}\n` : ''}

Return ONLY JSON:
{
  "hypotheses": [
    {
      "label": "short intent name",
      "description": "one sentence interpretation",
      "confidence": 0.0-1.0,
      "missingSlots": ["audience", "platform", "budget", "timeline", "success_metric", "mvp_scope"]
    }
  ]
}

Rules:
- 2 to 5 hypotheses a builder might mean
- missingSlots = unknowns that would CHANGE the MVP/solution if answered
- Prefer discriminative slots that split solutions`;

      const text = await askLLM(prompt, { maxTokens: 700, temperature: 0.35, role: 'fast' });
      const parsed = extractJsonObject(text);
      if (parsed?.hypotheses && Array.isArray(parsed.hypotheses) && parsed.hypotheses.length > 0) {
        return parsed.hypotheses.map((h: any, i: number) => ({
          id: `h${i + 1}`,
          label: String(h.label || `Intent ${i + 1}`),
          description: String(h.description || ''),
          confidence: Number(h.confidence) || 0.2,
          missingSlots: Array.isArray(h.missingSlots)
            ? h.missingSlots.map((s: any) => String(s))
            : [],
        }));
      }
    } catch (error) {
      console.error('Hypothesis sampling failed, using heuristics:', error);
    }

    return heuristic;
  }

  private heuristicHypotheses(input: string): IntentHypothesis[] {
    const lower = input.toLowerCase();
    const baseMissing = ['mvp_scope', 'success_metric', 'timeline'];
    const hyps: IntentHypothesis[] = [];

    if (/app|saas|website|platform|dashboard|tracker/.test(lower)) {
      hyps.push({
        id: 'h1',
        label: 'Build a product/MVP',
        description: 'User wants to design and ship a software product.',
        confidence: 0.55,
        missingSlots: ['audience', 'platform', 'mvp_scope', ...baseMissing],
      });
    }
    if (/automat|agent|bot|workflow/.test(lower)) {
      hyps.push({
        id: 'h2',
        label: 'Automate a workflow',
        description: 'User wants an agent/automation that performs a job end-to-end.',
        confidence: 0.45,
        missingSlots: ['trigger', 'tools', 'success_metric', 'constraints'],
      });
    }
    if (/learn|study|course|exam|research/.test(lower)) {
      hyps.push({
        id: 'h3',
        label: 'Learning / planning aid',
        description: 'User wants help planning learning or research progress.',
        confidence: 0.4,
        missingSlots: ['audience', 'timeline', 'success_metric'],
      });
    }
    if (hyps.length === 0) {
      hyps.push({
        id: 'h1',
        label: 'General goal assistance',
        description: input.slice(0, 160),
        confidence: 0.35,
        missingSlots: ['goal_clarity', 'audience', 'mvp_scope', 'success_metric'],
      });
      hyps.push({
        id: 'h2',
        label: 'Exploratory brainstorm',
        description: 'User may still be exploring options rather than committing to a build.',
        confidence: 0.3,
        missingSlots: ['desired_outcome', 'constraints'],
      });
    }

    if (/maybe|somehow|something|stuff|idk|not sure/.test(lower)) {
      hyps.forEach((h) => {
        h.confidence *= 0.75;
        if (!h.missingSlots.includes('goal_clarity')) h.missingSlots.push('goal_clarity');
      });
    }

    return hyps;
  }

  /** Map intents → rival MVPs (Active Task Disambiguation solution space) */
  private buildSolutionSketches(
    hypotheses: IntentHypothesis[],
    userInput: string
  ): SolutionSketch[] {
    const lower = userInput.toLowerCase();
    return hypotheses.slice(0, 4).map((h, i) => {
      const label = h.label.toLowerCase();
      let stackHint = 'undecided-stack';
      let mvp = h.description.slice(0, 120);
      const critical = [...new Set(h.missingSlots)].slice(0, 5);

      if (/product|mvp|app|saas|tracker|dashboard/.test(label) || /app|saas|website/.test(lower)) {
        stackHint = /mobile|android|ios/.test(lower)
          ? 'mobile-client'
          : /api|automation/.test(lower)
            ? 'api-service'
            : 'web-mvp';
        mvp = `Ship a thin ${stackHint} that proves the core loop for: ${h.description.slice(0, 80)}`;
        if (!critical.includes('platform')) critical.unshift('platform');
        if (!critical.includes('mvp_scope')) critical.push('mvp_scope');
      } else if (/automat|agent|bot|workflow/.test(label)) {
        stackHint = 'automation-agent';
        mvp = `Single automated workflow with one trigger and one success check`;
        if (!critical.includes('trigger')) critical.unshift('trigger');
        if (!critical.includes('tools')) critical.push('tools');
      } else if (/learn|study|plan/.test(label)) {
        stackHint = 'planner-tool';
        mvp = `Personal planning aid with a weekly checklist`;
        if (!critical.includes('success_metric')) critical.push('success_metric');
      } else {
        stackHint = 'doc-or-plan';
        mvp = `Clarify outcome then produce a scoped plan/doc`;
      }

      return {
        id: `s${i + 1}`,
        hypothesisId: h.id,
        mvp,
        stackHint,
        criticalSlots: [...new Set(critical)],
      };
    });
  }

  /**
   * ClarifyGPT-inspired: if top rival solutions agree on stack + MVP shape,
   * clarification is less valuable (epistemic noise, not aleatoric intent split).
   */
  private consistencyGate(
    sketches: SolutionSketch[],
    hypotheses: IntentHypothesis[]
  ): ConsistencyReport {
    if (sketches.length < 2) {
      return {
        consistent: true,
        agreement: 1,
        naiveSketch: sketches[0] || null,
        rivalSketch: null,
        note: 'Single solution sketch',
      };
    }

    const ranked = [...sketches].sort((a, b) => {
      const ca = hypotheses.find((h) => h.id === a.hypothesisId)?.confidence || 0;
      const cb = hypotheses.find((h) => h.id === b.hypothesisId)?.confidence || 0;
      return cb - ca;
    });

    const a = ranked[0];
    const b = ranked[1];
    const sameStack = a.stackHint === b.stackHint;
    const overlap =
      a.criticalSlots.filter((s) => b.criticalSlots.includes(s)).length /
      Math.max(1, new Set([...a.criticalSlots, ...b.criticalSlots]).size);
    const agreement = (sameStack ? 0.55 : 0) + overlap * 0.45;

    return {
      consistent: agreement >= 0.62 && sameStack,
      agreement: Number(agreement.toFixed(3)),
      naiveSketch: a,
      rivalSketch: b,
      note: sameStack
        ? `Both lean ${a.stackHint}`
        : `Split: ${a.stackHint} vs ${b.stackHint}`,
    };
  }

  /**
   * Active Task Disambiguation: prefer slots that bisect solution mass (~equal partitions).
   */
  private rankSlotsBySolutionSplit(
    hypotheses: IntentHypothesis[],
    sketches: SolutionSketch[]
  ): ClarificationSlot[] {
    const hypMass = new Map(hypotheses.map((h) => [h.id, h.confidence]));
    const slotData = new Map<
      string,
      { mass: number; hyps: string[]; sketchMass: number; sketchCount: number }
    >();

    for (const h of hypotheses) {
      for (const slot of h.missingSlots || []) {
        const key = slot.trim().toLowerCase().replace(/\s+/g, '_');
        if (!key) continue;
        const prev = slotData.get(key) || { mass: 0, hyps: [], sketchMass: 0, sketchCount: 0 };
        prev.mass += h.confidence;
        prev.hyps.push(h.id);
        slotData.set(key, prev);
      }
    }

    for (const sk of sketches) {
      const mass = hypMass.get(sk.hypothesisId) || 0;
      for (const slot of sk.criticalSlots) {
        const key = slot.trim().toLowerCase().replace(/\s+/g, '_');
        const prev = slotData.get(key) || { mass: 0, hyps: [], sketchMass: 0, sketchCount: 0 };
        prev.sketchMass += mass;
        prev.sketchCount += 1;
        if (!prev.hyps.includes(sk.hypothesisId)) prev.hyps.push(sk.hypothesisId);
        slotData.set(key, prev);
      }
    }

    const totalMass = hypotheses.reduce((s, h) => s + h.confidence, 0) || 1;
    const slots: ClarificationSlot[] = [];

    for (const [slot, data] of slotData.entries()) {
      const p = Math.min(0.99, Math.max(0.01, data.sketchMass / totalMass || data.mass / totalMass));
      // Binary entropy of “this slot matters for this fraction of solutions” — peaks near 0.5 split
      const splitUtility = Number((-p * Math.log2(p) - (1 - p) * Math.log2(1 - p)).toFixed(3));
      const coverage = data.hyps.length / Math.max(1, hypotheses.length);
      const massGain = data.mass * (0.45 + 0.55 * (1 - Math.abs(0.5 - coverage)));
      const expectedInfoGain = Number((0.55 * massGain + 0.45 * splitUtility * data.mass).toFixed(3));

      slots.push({
        slot,
        expectedInfoGain,
        splitUtility,
        question: this.slotToQuestion(slot),
        coversHypotheses: data.hyps,
      });
    }

    return slots.sort((a, b) => b.expectedInfoGain - a.expectedInfoGain || b.splitUtility - a.splitUtility);
  }

  private detectRequirementDefects(
    input: string,
    hypotheses: IntentHypothesis[],
    consistency: ConsistencyReport,
    entropy: number
  ): RequirementDefect[] {
    const defects = new Set<RequirementDefect>();
    const lower = input.toLowerCase();
    const words = input.trim().split(/\s+/).length;

    if (entropy >= 1.0 || hypotheses.filter((h) => h.confidence >= 0.15).length >= 3) {
      defects.add('ambiguous');
    }
    if (
      words < 12 ||
      !/(for|students?|users?|week|mvp|web|mobile|success|metric|deadline)/.test(lower)
    ) {
      defects.add('incomplete');
    }
    if (!consistency.consistent && consistency.rivalSketch) {
      defects.add('inconsistent');
    }
    if (/maybe|or something|not sure|whatever|idk/.test(lower)) {
      defects.add('ambiguous');
    }

    return [...defects];
  }

  private normalizeConfidences(hypotheses: IntentHypothesis[]): IntentHypothesis[] {
    const clipped = hypotheses.map((h) => ({
      ...h,
      confidence: Math.max(0.01, Math.min(1, h.confidence || 0.01)),
    }));
    const sum = clipped.reduce((s, h) => s + h.confidence, 0) || 1;
    return clipped
      .map((h) => ({ ...h, confidence: h.confidence / sum }))
      .sort((a, b) => b.confidence - a.confidence);
  }

  private shannonEntropy(probs: number[]): number {
    return -probs.reduce((acc, p) => {
      if (p <= 0) return acc;
      return acc + p * Math.log2(p);
    }, 0);
  }

  private slotToQuestion(slot: string): string {
    const map: Record<string, string> = {
      audience: 'Who is the primary user (you, students, a team, customers)?',
      platform: 'Should this be web, mobile, desktop, or API/automation-only?',
      budget: 'Any hard budget or “must be free/local” constraint?',
      timeline: 'What is a realistic deadline for a usable v1 (days/weeks)?',
      success_metric: 'How will you know v1 worked — what metric or demo proves it?',
      mvp_scope: 'What must be in v1, and what can wait until later?',
      goal_clarity: 'Can you restate the outcome you want in one concrete sentence?',
      constraints: 'What tools, privacy rules, or limits must we respect?',
      trigger: 'What event should start the automation (schedule, webhook, manual)?',
      tools: 'Which apps/APIs should it connect to, if any?',
      desired_outcome: 'What finished artifact do you want by the end (app, plan, agent, doc)?',
    };
    return map[slot] || `What is your preference for “${slot.replace(/_/g, ' ')}”?`;
  }

  private inferAmbiguityKinds(input: string, hypotheses: IntentHypothesis[]): AmbiguityKind[] {
    const kinds = new Set<AmbiguityKind>();
    const lower = input.toLowerCase();
    if (/maybe|not sure|somehow|something|stuff|idk/.test(lower)) kinds.add('linguistic');
    if (hypotheses.length >= 3) kinds.add('epistemic');
    if (/best|optimal|perfect|nice ui|good design/.test(lower)) kinds.add('output');
    if (input.trim().split(/\s+/).length < 8) kinds.add('underspecified');
    if (kinds.size === 0) kinds.add('none');
    return [...kinds];
  }

  private entropyToAmbiguityScore(
    entropy: number,
    maxConfidence: number,
    action: PolicyAction
  ): number {
    let score = Math.min(100, Math.round(entropy * 42 + (1 - maxConfidence) * 35));
    if (action === 'rephrase') score = Math.max(score, 75);
    if (action === 'proceed') score = Math.min(score, 40);
    return score;
  }

  formatDecisionForUser(decision: ClarificationDecision): string {
    if (decision.action === 'proceed') {
      const top = decision.hypotheses[0];
      const sketch = decision.consistency.naiveSketch;
      return (
        `✅ **Intent looks clear enough to plan** (entropy ${decision.entropy}).\n\n` +
        `**Leading interpretation:** ${top?.label || 'Goal'} — ${top?.description || ''}\n` +
        (sketch ? `**Naive MVP sketch:** ${sketch.mvp} (${sketch.stackHint})\n` : '') +
        `\n${decision.reasoning}`
      );
    }

    if (decision.action === 'rephrase') {
      return (
        `🧩 **Too ambiguous for a useful plan yet.**\n\n` +
        `${decision.reasoning}\n\n` +
        `Please rephrase with:\n` +
        `1. Who it’s for\n2. What “done” looks like\n3. One hard constraint (time/budget/platform)`
      );
    }

    let msg = `🔍 **High-value clarifications** (solution-split / info-gain ranked).\n\n`;
    if (decision.requirementDefects.length) {
      msg += `**Requirement defects:** ${decision.requirementDefects.join(', ')}\n\n`;
    }
    if (decision.consistency.rivalSketch && !decision.consistency.consistent) {
      msg +=
        `**Competing solutions:**\n` +
        `- A: ${decision.consistency.naiveSketch?.mvp} [${decision.consistency.naiveSketch?.stackHint}]\n` +
        `- B: ${decision.consistency.rivalSketch.mvp} [${decision.consistency.rivalSketch.stackHint}]\n\n`;
    }
    if (decision.hypotheses.length) {
      msg += `**Possible intents:**\n`;
      decision.hypotheses.slice(0, 3).forEach((h, i) => {
        msg += `${i + 1}. ${h.label} (${Math.round(h.confidence * 100)}%) — ${h.description}\n`;
      });
      msg += '\n';
    }
    msg += `**Questions:**\n\n`;
    decision.topSlots.forEach((s, i) => {
      msg += `${i + 1}. ${s.question} _(split ${s.splitUtility})_\n`;
    });
    msg += `\n_${decision.reasoning}_`;
    return msg;
  }

  toClientPayload(decision: ClarificationDecision) {
    return {
      action: decision.action,
      entropy: decision.entropy,
      maxConfidence: decision.maxConfidence,
      ambiguityKinds: decision.ambiguityKinds,
      requirementDefects: decision.requirementDefects,
      reasoning: decision.reasoning,
      papersApplied: decision.papersApplied,
      consistency: {
        consistent: decision.consistency.consistent,
        agreement: decision.consistency.agreement,
        note: decision.consistency.note,
        naiveSketch: decision.consistency.naiveSketch,
        rivalSketch: decision.consistency.rivalSketch,
      },
      hypotheses: decision.hypotheses.map((h) => ({
        id: h.id,
        label: h.label,
        description: h.description,
        confidence: h.confidence,
        missingSlots: h.missingSlots,
      })),
      solutionSketches: decision.solutionSketches,
      topSlots: decision.topSlots.map((s) => ({
        slot: s.slot,
        expectedInfoGain: s.expectedInfoGain,
        splitUtility: s.splitUtility,
        question: s.question,
      })),
    };
  }
}
