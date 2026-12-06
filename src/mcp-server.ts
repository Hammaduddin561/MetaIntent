/**
 * MetaIntent MCP — Intent → Project Bootstrap
 *
 * Hero tool: metaintent_bootstrap
 * Flow tools: health → start → clarify → generate → execute → session
 *
 * stdout is JSON-RPC only.
 */

import 'dotenv/config';

console.log = (...args: unknown[]) => console.error(...args);

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { MetaLoopEngine } from './services/MetaLoopEngine';
import { AgentGenerator, AgentSpecification } from './services/AgentGenerator';
import { ClarificationPolicy } from './services/ClarificationPolicy';
import { getBackendHealth } from './utils/backendHealth';
import { runBootstrap } from './services/runBootstrap';
import { ENV, MAX_CLARIFY_ROUNDS } from './models/constants';

const metaLoop = new MetaLoopEngine();
const agentGenerator = new AgentGenerator();
const clarificationPolicy = new ClarificationPolicy();
const generatedAgents = new Map<string, AgentSpecification>();

const server = new McpServer({
  name: 'metaintent',
  version: '3.0.0',
});

function textResult(payload: unknown) {
  return {
    content: [
      {
        type: 'text' as const,
        text: typeof payload === 'string' ? payload : JSON.stringify(payload, null, 2),
      },
    ],
  };
}

function log(...args: unknown[]) {
  console.error('[metaintent-mcp]', ...args);
}

function policyPayload(state: {
  lastDecision?: Parameters<ClarificationPolicy['toClientPayload']>[0];
}) {
  return state.lastDecision ? clarificationPolicy.toClientPayload(state.lastDecision) : null;
}

server.registerTool(
  'metaintent_health',
  {
    title: 'MetaIntent Health',
    description: 'Check backends (Ollama / NVIDIA NIM) and MetaIntent readiness.',
  },
  async () => {
    const health = await getBackendHealth();
    return textResult({
      ...health,
      product: 'Intent → Project Bootstrap',
      maxClarifyRounds: MAX_CLARIFY_ROUNDS,
      workspaceRoot: ENV.WORKSPACE_ROOT,
      tools: [
        'metaintent_bootstrap',
        'metaintent_health',
        'metaintent_start',
        'metaintent_clarify',
        'metaintent_generate',
        'metaintent_execute',
        'metaintent_session',
      ],
      tip: 'Prefer metaintent_bootstrap for a full project pack (intent.json + agent.md + week1.md).',
    });
  }
);

server.registerTool(
  'metaintent_bootstrap',
  {
    title: 'Bootstrap Project Pack',
    description:
      'HIGH-LEVEL entrypoint. Vague idea → (optional clarify) → locked intent → agent blueprint → writes metaintent-projects/<slug>/{intent.json,agent.md,week1.md,cursor-rule.md}. Pass answers to skip interactive clarify when you already know audience/platform/success.',
    inputSchema: {
      input: z
        .string()
        .min(3)
        .describe('Vague or detailed idea / goal'),
      answers: z
        .string()
        .optional()
        .describe(
          'Optional extra details (audience, platform, timeline, success metric) to lock faster'
        ),
      sessionId: z.string().optional().describe('Reuse an existing session id'),
      executePreview: z
        .boolean()
        .optional()
        .describe('If true, also run first task and embed preview in week1.md (slower)'),
      mode: z
        .enum(['workspace', 'pack'])
        .optional()
        .describe('workspace = .metaintent/ in project (default); pack = metaintent-projects/<slug>/'),
      installCursorRule: z
        .boolean()
        .optional()
        .describe('Install .cursor/rules rule (default true for workspace mode)'),
      workspaceRoot: z
        .string()
        .optional()
        .describe('Override output root (default: METAINTENT_WORKSPACE or cwd)'),
    },
  },
  async ({ input, answers, sessionId, executePreview, mode, installCursorRule, workspaceRoot }) => {
    const id = sessionId || uuidv4();
    log('bootstrap', id);

    let start = await metaLoop.startSession(id, input);
    if (start.needsClarification && answers?.trim()) {
      start = await metaLoop.continueSession(id, answers.trim());
    }
    // Without answers, return questions. With answers, lock and write the pack.
    if (start.needsClarification && !answers?.trim()) {
      return textResult({
        sessionId: id,
        status: start.state.status,
        needsClarification: true,
        response: start.response,
        policy: policyPayload(start.state),
        next: 'Ask the user at most 2 questions, then call metaintent_bootstrap again with answers=... or metaintent_clarify',
        maxClarifyRounds: MAX_CLARIFY_ROUNDS,
      });
    }

    await metaLoop.lockNow(id);

    const result = await runBootstrap({
      metaLoop,
      agentGenerator,
      sessionId: id,
      runExecutePreview: Boolean(executePreview),
      mode: mode || 'workspace',
      installCursorRule,
      workspaceRoot: workspaceRoot || ENV.WORKSPACE_ROOT,
    });
    generatedAgents.set(id, result.agentSpec);

    return textResult({
      sessionId: id,
      status: 'ready',
      needsClarification: false,
      lockedIntent: result.lockedIntent,
      agentSpec: result.agentSpec,
      artifacts: result.artifacts,
      defaultTask: result.defaultTask,
      executePreview: result.executePreview,
      message: result.message,
      next: 'Follow .metaintent/intent.json + security.md. Cursor rule should be installed. Call metaintent_execute for another task if needed.',
    });
  }
);

server.registerTool(
  'metaintent_start',
  {
    title: 'Start Intent Session',
    description: 'Start clarification. Prefer metaintent_bootstrap unless you need step-by-step control.',
    inputSchema: {
      input: z.string().min(3).describe('User idea / goal'),
      sessionId: z.string().optional(),
    },
  },
  async ({ input, sessionId }) => {
    const id = sessionId || uuidv4();
    log('start', id);
    const result = await metaLoop.startSession(id, input);
    return textResult({
      sessionId: id,
      status: result.state.status,
      ambiguityScore: result.state.currentAmbiguityScore,
      needsClarification: result.needsClarification,
      response: result.response,
      policy: policyPayload(result.state),
      lockedIntent: result.state.lockedIntent || null,
      clarifyRounds: result.state.clarifyRounds,
      maxClarifyRounds: MAX_CLARIFY_ROUNDS,
      next: result.needsClarification
        ? 'Call metaintent_clarify (max 2 answers) or metaintent_bootstrap with answers='
        : 'Call metaintent_bootstrap or metaintent_generate',
    });
  }
);

server.registerTool(
  'metaintent_clarify',
  {
    title: 'Clarify Intent',
    description: `Continue clarification (budget ${MAX_CLARIFY_ROUNDS} answers), then lock intent.`,
    inputSchema: {
      sessionId: z.string(),
      input: z.string().min(1).describe('User answer'),
    },
  },
  async ({ sessionId, input }) => {
    log('clarify', sessionId);
    const result = await metaLoop.continueSession(sessionId, input);
    return textResult({
      sessionId,
      status: result.state.status,
      ambiguityScore: result.state.currentAmbiguityScore,
      needsClarification: result.needsClarification,
      response: result.response,
      policy: policyPayload(result.state),
      lockedIntent: result.state.lockedIntent || null,
      clarifyRounds: result.state.clarifyRounds,
      maxClarifyRounds: MAX_CLARIFY_ROUNDS,
      next: result.needsClarification
        ? 'Ask remaining questions, then metaintent_clarify again'
        : 'Call metaintent_bootstrap or metaintent_generate',
    });
  }
);

server.registerTool(
  'metaintent_generate',
  {
    title: 'Generate Agent Blueprint',
    description: 'Generate blueprint JSON only (no files). Prefer metaintent_bootstrap to write the project pack.',
    inputSchema: {
      sessionId: z.string(),
      force: z.boolean().optional(),
    },
  },
  async ({ sessionId, force }) => {
    const state = metaLoop.getSession(sessionId);
    if (!state) return textResult({ error: 'Session not found', sessionId });

    if (state.status !== 'ready' && force === false) {
      return textResult({
        error: 'Session not ready',
        currentStatus: state.status,
        hint: 'Clarify first or pass force:true / use metaintent_bootstrap',
      });
    }

    await metaLoop.lockNow(sessionId);
    const locked = state.lockedIntent!;
    const agentSpec = await agentGenerator.generateAgent(
      locked.raw || { goal: locked.goal },
      state.conversationHistory.map((m) => m.content)
    );
    generatedAgents.set(sessionId, agentSpec);
    state.status = 'ready';

    return textResult({
      sessionId,
      lockedIntent: locked,
      agentSpec,
      formattedDisplay: agentGenerator.formatSpecificationForDisplay(agentSpec),
      next: 'Call metaintent_bootstrap to write files, or metaintent_execute',
    });
  }
);

server.registerTool(
  'metaintent_execute',
  {
    title: 'Execute Agent Task',
    description: 'Run a task with the generated agent.',
    inputSchema: {
      sessionId: z.string(),
      task: z.string().optional(),
    },
  },
  async ({ sessionId, task }) => {
    const state = metaLoop.getSession(sessionId);
    if (!state) return textResult({ error: 'Session not found', sessionId });

    let agentSpec = generatedAgents.get(sessionId);
    if (!agentSpec) {
      await metaLoop.lockNow(sessionId);
      const locked = state.lockedIntent!;
      agentSpec = await agentGenerator.generateAgent(
        locked.raw || { goal: task || locked.goal },
        state.conversationHistory.map((m) => m.content)
      );
      generatedAgents.set(sessionId, agentSpec);
    }

    const runTask =
      task ||
      agentSpec.firstTasks?.[0] ||
      `Build a concrete MVP plan for: ${agentSpec.purpose}`;

    log('execute', sessionId, runTask.slice(0, 80));
    const result = await agentGenerator.executeAgent(agentSpec, runTask);
    return textResult({
      sessionId,
      agentId: agentSpec.agentId,
      agentName: agentSpec.name,
      task: runTask,
      result,
    });
  }
);

server.registerTool(
  'metaintent_session',
  {
    title: 'Inspect Session',
    description: 'Session status, locked intent, clarify budget.',
    inputSchema: { sessionId: z.string() },
  },
  async ({ sessionId }) => {
    const state = metaLoop.getSession(sessionId);
    if (!state) return textResult({ error: 'Session not found', sessionId });
    return textResult({
      sessionId,
      status: state.status,
      iteration: state.iteration,
      clarifyRounds: state.clarifyRounds,
      maxClarifyRounds: MAX_CLARIFY_ROUNDS,
      ambiguityScore: state.currentAmbiguityScore,
      policy: policyPayload(state),
      lockedIntent: state.lockedIntent || null,
      hasAgent: generatedAgents.has(sessionId),
    });
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  const health = await getBackendHealth();
  log(
    `ready · bootstrap-first · backend=${health.backend} · clarify≤${MAX_CLARIFY_ROUNDS} · out=${ENV.WORKSPACE_ROOT}`
  );
}

main().catch((error) => {
  console.error('MetaIntent MCP failed:', error);
  process.exit(1);
});
