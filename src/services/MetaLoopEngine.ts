import { AmbiguityDetector, AmbiguityAnalysis } from './AmbiguityDetector';
import { SubAgentOrchestrator, SubAgent } from './SubAgentOrchestrator';
import { IntentSnapshotManager, IntentSnapshot, ExtractedIntent } from './IntentSnapshot';
import { GoalEchoGenerator, GoalEcho } from './GoalEchoGenerator';
import {
  ClarificationPolicy,
  ClarificationDecision,
  SolutionSketch,
} from './ClarificationPolicy';
import { LockedIntent, buildLockedIntent } from './LockedIntent';
import { inferSecurityProfile } from './SecurityGuardrail';
import { MAX_CLARIFY_ROUNDS } from '../models/constants';

export interface MetaLoopState {
  sessionId: string;
  iteration: number;
  /** How many clarify answers the user has given (budgeted) */
  clarifyRounds: number;
  currentAmbiguityScore: number;
  previousAmbiguityScore?: number;
  activeSubAgents: SubAgent[];
  conversationHistory: Array<{
    role: 'user' | 'assistant';
    content: string;
    timestamp: number;
  }>;
  intentSnapshots: IntentSnapshot[];
  currentGoalEcho?: GoalEcho;
  status: 'detecting' | 'clarifying' | 'synthesizing' | 'ready' | 'completed';
  lastDecision?: ClarificationDecision;
  /** Frozen contract once ready */
  lockedIntent?: LockedIntent;
  /** First-pass MVP guess before clarification (ClarifyGPT / product proof) */
  naiveSketch?: SolutionSketch | null;
}

/**
 * MetaLoop = Ask-before-Plan with a hard clarify budget.
 * At most MAX_CLARIFY_ROUNDS user answers, then lock intent → plan/bootstrap.
 */
export class MetaLoopEngine {
  private ambiguityDetector: AmbiguityDetector;
  private subAgentOrchestrator: SubAgentOrchestrator;
  private snapshotManager: IntentSnapshotManager;
  private echoGenerator: GoalEchoGenerator;
  private clarificationPolicy: ClarificationPolicy;
  private sessions: Map<string, MetaLoopState> = new Map();

  constructor() {
    this.ambiguityDetector = new AmbiguityDetector();
    this.subAgentOrchestrator = new SubAgentOrchestrator();
    this.snapshotManager = new IntentSnapshotManager();
    this.echoGenerator = new GoalEchoGenerator();
    this.clarificationPolicy = new ClarificationPolicy();
  }

  async startSession(
    sessionId: string,
    initialInput: string
  ): Promise<{
    state: MetaLoopState;
    response: string;
    needsClarification: boolean;
  }> {
    const history: string[] = [];
    const decision = await this.clarificationPolicy.decide(initialInput, history);
    const heuristic = await this.ambiguityDetector.analyze(initialInput, history);
    const ambiguityScore = Math.round(decision.ambiguityScore * 0.7 + heuristic.score * 0.3);

    const state: MetaLoopState = {
      sessionId,
      iteration: 0,
      clarifyRounds: 0,
      currentAmbiguityScore: ambiguityScore,
      activeSubAgents: [],
      conversationHistory: [
        { role: 'user', content: initialInput, timestamp: Date.now() },
      ],
      intentSnapshots: [],
      status: decision.action === 'proceed' ? 'ready' : 'clarifying',
      lastDecision: decision,
      naiveSketch: decision.consistency.naiveSketch,
    };

    this.sessions.set(sessionId, state);

    const intent = this.intentFromDecision(decision, initialInput, heuristic);
    const confidence =
      decision.action === 'proceed' ? Math.max(0.7, decision.maxConfidence) : 0.35;
    const snapshot = await this.snapshotManager.createSnapshot(
      sessionId,
      initialInput,
      ambiguityScore,
      intent,
      confidence
    );
    state.intentSnapshots.push(snapshot);

    if (decision.action === 'proceed') {
      return this.finalizeReady(state, intent, confidence, decision, {
        prefix: 'Intent clear enough — locking and ready to bootstrap the project pack.',
      });
    }

    state.activeSubAgents = [];
    const budgetNote = `\n\n_Clarify budget: up to ${MAX_CLARIFY_ROUNDS} answers, then we lock intent._`;
    const response = this.clarificationPolicy.formatDecisionForUser(decision) + budgetNote;
    state.conversationHistory.push({
      role: 'assistant',
      content: response,
      timestamp: Date.now(),
    });
    await this.saveSessionState(sessionId, state);
    return { state, response, needsClarification: true };
  }

  async continueSession(
    sessionId: string,
    userResponse: string
  ): Promise<{
    state: MetaLoopState;
    response: string;
    needsClarification: boolean;
  }> {
    let state = this.sessions.get(sessionId);
    if (!state) {
      const loadedState = await this.loadSessionState(sessionId);
      if (!loadedState) {
        return await this.startSession(sessionId, userResponse);
      }
      state = loadedState;
      this.sessions.set(sessionId, state);
    }

    state.iteration++;
    state.clarifyRounds += 1;
    state.conversationHistory.push({
      role: 'user',
      content: userResponse,
      timestamp: Date.now(),
    });

    const lower = userResponse.toLowerCase().trim();
    const skipPhrases = [
      'skip',
      "i don't know",
      "don't know",
      'not sure',
      'no idea',
      'idk',
      'dunno',
    ];
    const wantsToSkip = skipPhrases.some(
      (phrase) => lower === phrase || lower.includes(phrase)
    );

    if (state.activeSubAgents.length > 0 && !wantsToSkip) {
      await Promise.all(
        state.activeSubAgents
          .filter((a) => a.status === 'active')
          .map((a) => this.subAgentOrchestrator.processResponse(a.agentId, userResponse))
      );
    } else if (wantsToSkip) {
      state.activeSubAgents.forEach((a) => {
        if (a.status === 'active') {
          a.status = 'completed';
          a.sandbox.findings.push('User skipped — locking with available information');
        }
      });
    }

    const history = state.conversationHistory.map((m) => m.content);
    const combinedGoal = history
      .filter((_, i) => state!.conversationHistory[i].role === 'user')
      .join('\n');

    const decision = await this.clarificationPolicy.decide(combinedGoal, history);
    state.previousAmbiguityScore = state.currentAmbiguityScore;
    state.currentAmbiguityScore = decision.ambiguityScore;
    state.lastDecision = decision;

    const budgetExhausted = state.clarifyRounds >= MAX_CLARIFY_ROUNDS;
    const shouldLock =
      wantsToSkip || decision.action === 'proceed' || budgetExhausted;

    if (shouldLock) {
      let extractedIntent: ExtractedIntent = this.intentFromDecision(
        decision,
        combinedGoal,
        await this.ambiguityDetector.analyze(userResponse, history)
      );

      if (state.activeSubAgents.length > 0) {
        const synthesis = await this.subAgentOrchestrator.synthesizeFindings(
          state.activeSubAgents
        );
        extractedIntent = {
          ...extractedIntent,
          ...synthesis.extractedIntent,
          goal: synthesis.extractedIntent?.goal || extractedIntent.goal,
        };
      }

      const confidence = Math.max(
        0.65,
        decision.maxConfidence || 0.65,
        budgetExhausted ? 0.7 : 0
      );

      const prev = state.intentSnapshots[state.intentSnapshots.length - 1];
      const snapshot = await this.snapshotManager.createSnapshot(
        sessionId,
        userResponse,
        decision.ambiguityScore,
        extractedIntent,
        confidence,
        prev?.snapshotId
      );
      state.intentSnapshots.push(snapshot);

      const lockReason = wantsToSkip
        ? 'User skipped — locking intent with best available interpretation.'
        : budgetExhausted && decision.action !== 'proceed'
          ? `Clarify budget hit (${MAX_CLARIFY_ROUNDS}) — locking intent and moving to plan.`
          : 'Intent clear enough — locking.';

      return this.finalizeReady(state, extractedIntent, confidence, decision, {
        prefix: lockReason,
      });
    }

    state.status = 'clarifying';
    const remaining = Math.max(0, MAX_CLARIFY_ROUNDS - state.clarifyRounds);
    const progress = this.echoGenerator.generateProgressUpdate(
      state.previousAmbiguityScore || 100,
      state.currentAmbiguityScore,
      state.iteration
    );
    const response =
      `${progress}\n\n` +
      `${this.clarificationPolicy.formatDecisionForUser(decision)}\n\n` +
      `_Clarify answers left: ${remaining}._`;

    state.conversationHistory.push({
      role: 'assistant',
      content: response,
      timestamp: Date.now(),
    });
    await this.saveSessionState(sessionId, state);
    return { state, response, needsClarification: true };
  }

  /** Force-lock current best intent (used by bootstrap / generate) */
  async lockNow(sessionId: string): Promise<LockedIntent | null> {
    const state = this.sessions.get(sessionId);
    if (!state) return null;
    if (state.lockedIntent) return state.lockedIntent;

    const latest = state.intentSnapshots[state.intentSnapshots.length - 1];
    const extracted =
      latest?.extractedIntent ||
      this.intentFromDecision(
        state.lastDecision || {
          action: 'proceed',
          entropy: 0,
          maxConfidence: 0.7,
          ambiguityKinds: [],
          requirementDefects: [],
          hypotheses: [],
          solutionSketches: [],
          consistency: {
            consistent: true,
            agreement: 1,
            naiveSketch: null,
            rivalSketch: null,
            note: 'force lock',
          },
          topSlots: [],
          reasoning: 'force lock',
          ambiguityScore: state.currentAmbiguityScore,
          papersApplied: [],
        },
        state.conversationHistory.find((m) => m.role === 'user')?.content || 'goal'
      );

    const locked = buildLockedIntent({
      sessionId,
      extracted,
      decision: state.lastDecision,
      userMessages: state.conversationHistory
        .filter((m) => m.role === 'user')
        .map((m) => m.content),
    });
    locked.securityProfile = inferSecurityProfile(locked);
    state.lockedIntent = locked;
    state.status = 'ready';
    return locked;
  }

  private async finalizeReady(
    state: MetaLoopState,
    extractedIntent: ExtractedIntent,
    confidence: number,
    decision: ClarificationDecision,
    opts: { prefix: string }
  ): Promise<{
    state: MetaLoopState;
    response: string;
    needsClarification: boolean;
  }> {
    const goalEcho = this.echoGenerator.generateEcho(
      extractedIntent,
      confidence,
      state.currentAmbiguityScore
    );
    state.currentGoalEcho = goalEcho;
    state.status = 'ready';
    state.activeSubAgents = state.activeSubAgents.map((a) => ({
      ...a,
      status: 'completed' as const,
    }));

    const locked = buildLockedIntent({
      sessionId: state.sessionId,
      extracted: extractedIntent,
      decision,
      userMessages: state.conversationHistory
        .filter((m) => m.role === 'user')
        .map((m) => m.content),
    });
    locked.securityProfile = inferSecurityProfile(locked);
    state.lockedIntent = locked;

    const progress = this.echoGenerator.generateProgressUpdate(
      state.previousAmbiguityScore || 100,
      state.currentAmbiguityScore,
      state.iteration
    );

    const response =
      `${opts.prefix}\n\n` +
      `${progress}\n\n` +
      `${this.clarificationPolicy.formatDecisionForUser({ ...decision, action: 'proceed' })}\n\n` +
      `${goalEcho.formattedDisplay}\n\n` +
      `**Locked intent:** ${locked.title}\n` +
      `- Goal: ${locked.goal}\n` +
      `- Audience: ${locked.audience} · Platform: ${locked.platform}\n` +
      `- Success: ${locked.successMetric}\n\n` +
      `Next: generate blueprint / bootstrap project pack (\`intent.json\`, \`agent.md\`, \`week1.md\`).`;

    state.conversationHistory.push({
      role: 'assistant',
      content: response,
      timestamp: Date.now(),
    });
    await this.saveSessionState(state.sessionId, state);
    return { state, response, needsClarification: false };
  }

  private intentFromDecision(
    decision: ClarificationDecision,
    input: string,
    analysis?: AmbiguityAnalysis
  ): ExtractedIntent {
    const top = decision.hypotheses[0];
    const intent: ExtractedIntent = {
      goal: top?.description || input.slice(0, 220),
      scope: top?.label,
      constraints: decision.topSlots.map((s) => `Resolve: ${s.slot}`).slice(0, 3),
      successCriteria: ['MVP proves the stated success metric', 'Scope stays within locked intent'],
    };
    if (analysis?.signals.emotionalMarkers?.length) {
      intent.emotionalContext = analysis.signals.emotionalMarkers.map((e) => e.type).join(', ');
    }
    return intent;
  }

  getSession(sessionId: string): MetaLoopState | undefined {
    return this.sessions.get(sessionId);
  }

  async getIntentMap(sessionId: string): Promise<IntentSnapshot[]> {
    return this.snapshotManager.getSessionSnapshots(sessionId);
  }

  private async saveSessionState(sessionId: string, state: MetaLoopState): Promise<void> {
    console.error(
      `Saving session ${sessionId} · status=${state.status} · rounds=${state.clarifyRounds}`
    );
  }

  private async loadSessionState(sessionId: string): Promise<MetaLoopState | null> {
    try {
      const snapshots = await this.snapshotManager.getSessionSnapshots(sessionId);
      if (snapshots.length === 0) return null;
      const latestSnapshot = snapshots[snapshots.length - 1];
      return {
        sessionId,
        iteration: snapshots.length,
        clarifyRounds: Math.min(MAX_CLARIFY_ROUNDS, Math.max(0, snapshots.length - 1)),
        currentAmbiguityScore: latestSnapshot.ambiguityScore,
        previousAmbiguityScore:
          snapshots.length > 1 ? snapshots[snapshots.length - 2].ambiguityScore : undefined,
        activeSubAgents: [],
        conversationHistory: [],
        intentSnapshots: snapshots,
        status: latestSnapshot.ambiguityScore < 40 ? 'ready' : 'clarifying',
        naiveSketch: null,
        currentGoalEcho: this.echoGenerator.generateEcho(
          latestSnapshot.extractedIntent,
          latestSnapshot.confidence,
          latestSnapshot.ambiguityScore
        ),
      };
    } catch (error) {
      console.error('Failed to load session state:', error);
      return null;
    }
  }
}
