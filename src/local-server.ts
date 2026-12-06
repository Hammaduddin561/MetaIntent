/**
 * Local MetaIntent API — Intent → Project Bootstrap
 * Serves frontend/ and POST /metaintent
 */

import 'dotenv/config';
import express, { Request, Response } from 'express';
import cors from 'cors';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { MetaLoopEngine } from './services/MetaLoopEngine';
import { AgentGenerator, AgentSpecification } from './services/AgentGenerator';
import { ClarificationPolicy } from './services/ClarificationPolicy';
import { ENV, MAX_CLARIFY_ROUNDS } from './models/constants';
import { getBackendHealth } from './utils/backendHealth';
import { runBootstrap } from './services/runBootstrap';

const app = express();
const metaLoop = new MetaLoopEngine();
const agentGenerator = new AgentGenerator();
const clarificationPolicy = new ClarificationPolicy();
/** Keep last generated agent per session for execute */
const generatedAgents = new Map<string, AgentSpecification>();

app.use(cors());
app.use(express.json({ limit: '2mb' }));

// Serve Figma frontend from /frontend
const frontendDir = path.resolve(__dirname, '..', 'frontend');
app.use(express.static(frontendDir));

interface MetaIntentRequest {
  sessionId?: string;
  action:
    | 'start'
    | 'clarify'
    | 'generate'
    | 'execute'
    | 'bootstrap'
    | 'replay'
    | 'intent-map';
  input?: string;
  answers?: string;
  confirmed?: boolean;
  task?: string;
  executePreview?: boolean;
  installCursorRule?: boolean;
  /** workspace = .metaintent/; pack = metaintent-projects/<slug>/ */
  mode?: 'workspace' | 'pack';
}

app.get('/health', async (_req, res) => {
  const health = await getBackendHealth();
  // Keep legacy `models` shape for the UI badge
  const models =
    health.backend === 'nim'
      ? {
          default: health.nim.models.default,
          fast: health.nim.models.fast,
          quality: health.nim.models.quality,
          embed: null,
          installed: [],
        }
      : {
          default: ENV.OLLAMA_MODEL,
          fast: health.ollama.models.fast,
          quality: health.ollama.models.quality,
          embed: health.ollama.models.embed,
          installed: health.ollama.models.installed,
        };

  res.json({
    ...health,
    models,
    product: 'Intent → Project Bootstrap',
    maxClarifyRounds: MAX_CLARIFY_ROUNDS,
    workspaceRoot: ENV.WORKSPACE_ROOT,
  });
});

app.options('/metaintent', (_req, res) => {
  res.sendStatus(204);
});

app.post('/metaintent', async (req: Request, res: Response) => {
  try {
    const body = req.body as MetaIntentRequest;
    console.log('MetaIntent request:', body.action, body.sessionId || '(new)');

    switch (body.action) {
      case 'start':
        return res.json(await handleStart(body));
      case 'clarify':
        return res.json(await handleClarify(body));
      case 'generate':
        return res.json(await handleGenerate(body));
      case 'execute':
        return res.json(await handleExecute(body));
      case 'bootstrap':
        return res.json(await handleBootstrap(body));
      case 'replay':
        return res.json(await handleReplay(body));
      case 'intent-map':
        return res.json(await handleIntentMap(body));
      default:
        return res.status(400).json({ error: 'Invalid action' });
    }
  } catch (error) {
    console.error('Error:', error);
    return res.status(500).json({
      error: 'Internal server error',
      message: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

async function handleStart(body: MetaIntentRequest) {
  if (!body.input) {
    return { error: 'Input is required' };
  }

  const sessionId = body.sessionId || uuidv4();
  const result = await metaLoop.startSession(sessionId, body.input);

  const policy = result.state.lastDecision
    ? clarificationPolicy.toClientPayload(result.state.lastDecision)
    : null;

  return {
    sessionId,
    status: result.state.status,
    ambiguityScore: result.state.currentAmbiguityScore,
    response: result.response,
    needsClarification: result.needsClarification,
    policy,
    lockedIntent: result.state.lockedIntent || null,
    clarifyRounds: result.state.clarifyRounds,
    maxClarifyRounds: MAX_CLARIFY_ROUNDS,
    activeAgents: result.state.activeSubAgents.map((a) => ({
      type: a.type,
      status: a.status,
      questionsAsked: a.questionsAsked,
    })),
    iteration: result.state.iteration,
  };
}

async function handleClarify(body: MetaIntentRequest) {
  if (!body.sessionId || !body.input) {
    return { error: 'SessionId and input are required' };
  }

  const result = await metaLoop.continueSession(body.sessionId, body.input);
  const policy = result.state.lastDecision
    ? clarificationPolicy.toClientPayload(result.state.lastDecision)
    : null;

  return {
    sessionId: body.sessionId,
    status: result.state.status,
    ambiguityScore: result.state.currentAmbiguityScore,
    response: result.response,
    needsClarification: result.needsClarification,
    policy,
    lockedIntent: result.state.lockedIntent || null,
    clarifyRounds: result.state.clarifyRounds,
    maxClarifyRounds: MAX_CLARIFY_ROUNDS,
    goalEcho: result.state.currentGoalEcho,
    activeAgents: result.state.activeSubAgents.map((a) => ({
      type: a.type,
      status: a.status,
      questionsAsked: a.questionsAsked,
      findings: a.sandbox.findings,
    })),
    iteration: result.state.iteration,
    progress: {
      previousScore: result.state.previousAmbiguityScore,
      currentScore: result.state.currentAmbiguityScore,
      improvement: result.state.previousAmbiguityScore
        ? result.state.previousAmbiguityScore - result.state.currentAmbiguityScore
        : 0,
    },
  };
}

async function handleBootstrap(body: MetaIntentRequest) {
  if (!body.input && !body.sessionId) {
    return { error: 'input or sessionId is required' };
  }

  const sessionId = body.sessionId || uuidv4();

  if (body.input) {
    let start = await metaLoop.startSession(sessionId, body.input);
    if (start.needsClarification && body.answers?.trim()) {
      start = await metaLoop.continueSession(sessionId, body.answers.trim());
    }
    // Hero path: if caller already supplied answers, lock and ship the pack
    // (policy may still want rephrase — bootstrap opts for a locked MVP contract).
    if (start.needsClarification && !body.answers?.trim()) {
      return {
        sessionId,
        status: start.state.status,
        needsClarification: true,
        response: start.response,
        policy: start.state.lastDecision
          ? clarificationPolicy.toClientPayload(start.state.lastDecision)
          : null,
        clarifyRounds: start.state.clarifyRounds,
        maxClarifyRounds: MAX_CLARIFY_ROUNDS,
        hint: 'Answer ≤2 questions, then call bootstrap again with answers, or clarify action.',
      };
    }
  }

  await metaLoop.lockNow(sessionId);
  const result = await runBootstrap({
    metaLoop,
    agentGenerator,
    sessionId,
    runExecutePreview: Boolean(body.executePreview),
    mode: body.mode || 'workspace',
    installCursorRule: body.installCursorRule,
  });
  generatedAgents.set(sessionId, result.agentSpec);

  return {
    sessionId,
    status: 'ready',
    needsClarification: false,
    lockedIntent: result.lockedIntent,
    agentSpec: result.agentSpec,
    artifacts: result.artifacts,
    defaultTask: result.defaultTask,
    executePreview: result.executePreview,
    message: result.message,
  };
}

async function handleGenerate(body: MetaIntentRequest) {
  if (!body.sessionId) {
    return { error: 'SessionId is required' };
  }

  const state = metaLoop.getSession(body.sessionId);
  if (!state) {
    return { error: 'Session not found' };
  }

  if (state.status !== 'ready' && !body.confirmed) {
    return {
      error: 'Session not ready for agent generation',
      currentStatus: state.status,
      hint: 'Answer clarifying questions, send confirmed:true, or use action:bootstrap.',
    };
  }

  const locked = (await metaLoop.lockNow(body.sessionId))!;
  const intent = locked.raw || {
    goal: locked.goal,
    scope: locked.title,
    constraints: locked.constraints,
    successCriteria: [locked.successMetric],
  };

  const agentSpec = await agentGenerator.generateAgent(
    intent,
    state.conversationHistory.map((m) => m.content)
  );

  state.status = 'ready';
  generatedAgents.set(body.sessionId, agentSpec);

  const defaultTask =
    agentSpec.firstTasks?.[0] ||
    `Create a practical 7-day execution plan and MVP checklist for: ${agentSpec.purpose}`;

  return {
    sessionId: body.sessionId,
    lockedIntent: locked,
    agentSpec,
    formattedDisplay: agentGenerator.formatSpecificationForDisplay(agentSpec),
    defaultTask,
    message:
      'Blueprint ready. Prefer action:bootstrap to write intent.json + agent.md + week1.md to disk.',
  };
}

async function handleExecute(body: MetaIntentRequest) {
  if (!body.sessionId) {
    return { error: 'SessionId is required' };
  }

  const state = metaLoop.getSession(body.sessionId);
  if (!state) {
    return { error: 'Session not found' };
  }

  let agentSpec = generatedAgents.get(body.sessionId);
  if (!agentSpec) {
    const latestSnapshot = state.intentSnapshots[state.intentSnapshots.length - 1];
    agentSpec = await agentGenerator.generateAgent(
      latestSnapshot?.extractedIntent || { goal: body.task || 'User goal' },
      state.conversationHistory.map((m) => m.content)
    );
    generatedAgents.set(body.sessionId, agentSpec);
  }

  const task =
    body.task ||
    agentSpec.firstTasks?.[0] ||
    `Build a concrete MVP plan, architecture outline, and first-week task list for: ${agentSpec.purpose}`;

  const result = await agentGenerator.executeAgent(agentSpec, task);

  return {
    sessionId: body.sessionId,
    agentId: agentSpec.agentId,
    agentName: agentSpec.name,
    task,
    result,
    message: 'Task executed with your generated agent.',
  };
}

async function handleReplay(body: MetaIntentRequest) {
  if (!body.sessionId) {
    return { error: 'SessionId is required' };
  }

  const state = metaLoop.getSession(body.sessionId);
  if (!state) {
    return { error: 'Session not found' };
  }

  return {
    sessionId: body.sessionId,
    totalIterations: state.iteration,
    conversationHistory: state.conversationHistory,
    ambiguityProgression: state.intentSnapshots.map((s) => ({
      timestamp: s.timestamp,
      score: s.ambiguityScore,
      confidence: s.confidence,
    })),
    intentEvolution: state.intentSnapshots.map((s) => ({
      timestamp: s.timestamp,
      intent: s.extractedIntent,
      driftVector: s.driftVector,
    })),
  };
}

async function handleIntentMap(body: MetaIntentRequest) {
  if (!body.sessionId) {
    return { error: 'SessionId is required' };
  }

  const snapshots = await metaLoop.getIntentMap(body.sessionId);
  return {
    sessionId: body.sessionId,
    snapshots,
    driftVectors: snapshots.filter((s) => s.driftVector).map((s) => s.driftVector),
  };
}

const port = ENV.PORT;
app.listen(port, () => {
  console.log(`\n🚀 MetaIntent local server running`);
  console.log(`   UI:       http://127.0.0.1:${port}/`);
  console.log(`   API:      http://127.0.0.1:${port}/metaintent`);
  console.log(`   Health:   http://127.0.0.1:${port}/health`);
  console.log(`   Backend:  ${ENV.PRIMARY_LLM_BACKEND} (fallback: ${ENV.FALLBACK_LLM_BACKEND})`);
  if (ENV.PRIMARY_LLM_BACKEND === 'nim') {
    console.log(`   NIM:      ${ENV.NIM_BASE_URL}`);
    console.log(`   Fast:     ${ENV.NIM_MODEL_FAST}`);
    console.log(`   Quality:  ${ENV.NIM_MODEL_QUALITY}`);
    console.log(`   API key:  ${ENV.NVIDIA_API_KEY ? 'set' : 'MISSING'}`);
  } else {
    console.log(`   Ollama:   ${ENV.OLLAMA_BASE_URL}`);
    console.log(`   Fast:     ${ENV.OLLAMA_MODEL_FAST}`);
    console.log(`   Quality:  ${ENV.OLLAMA_MODEL_QUALITY}`);
  }
  console.log('');
});
