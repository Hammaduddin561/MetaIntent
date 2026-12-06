import { MetaLoopEngine } from './MetaLoopEngine';
import { AgentGenerator, AgentSpecification } from './AgentGenerator';
import { ProjectBootstrap, BootstrapArtifacts, BootstrapMode } from './ProjectBootstrap';
import { LockedIntent } from './LockedIntent';
import { inferSecurityProfile } from './SecurityGuardrail';

export interface BootstrapResult {
  sessionId: string;
  lockedIntent: LockedIntent;
  agentSpec: AgentSpecification;
  artifacts: BootstrapArtifacts;
  defaultTask: string;
  executePreview?: string;
  message: string;
}

/**
 * High-level path: ensure locked intent → generate blueprint → write project pack.
 */
export async function runBootstrap(args: {
  metaLoop: MetaLoopEngine;
  agentGenerator: AgentGenerator;
  sessionId: string;
  runExecutePreview?: boolean;
  workspaceRoot?: string;
  /** pack = metaintent-projects/<slug>; workspace = .metaintent/ in cwd */
  mode?: BootstrapMode;
  /** Also copy cursor-rule.md into .cursor/rules/ */
  installCursorRule?: boolean;
}): Promise<BootstrapResult> {
  const { metaLoop, agentGenerator, sessionId } = args;
  const mode: BootstrapMode = args.mode || 'pack';
  // Workspace mode should install Cursor rules by default
  const installCursorRule =
    args.installCursorRule !== undefined
      ? args.installCursorRule
      : mode === 'workspace';

  const state = metaLoop.getSession(sessionId);
  if (!state) {
    throw new Error(`Session not found: ${sessionId}`);
  }

  let locked =
    state.lockedIntent ||
    (await metaLoop.lockNow(sessionId)) ||
    (() => {
      throw new Error('Could not lock intent');
    })();

  locked = {
    ...locked,
    securityProfile: locked.securityProfile || inferSecurityProfile(locked),
  };
  state.lockedIntent = locked;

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

  let executePreview: string | undefined;
  const defaultTask =
    agentSpec.firstTasks?.[0] ||
    `Ship the thinnest demo that proves: ${locked.successMetric}`;

  if (args.runExecutePreview) {
    executePreview = await agentGenerator.executeAgent(agentSpec, defaultTask);
  }

  const writer = new ProjectBootstrap(args.workspaceRoot);
  const artifacts = await writer.writeProjectPack({
    locked,
    agent: agentSpec,
    executePreview,
    naiveSketch: state.naiveSketch,
    mode,
  });

  let message = `Project pack (${artifacts.mode}) → ${artifacts.projectDir} · security=${artifacts.securityProfile}`;
  if (installCursorRule) {
    const installed = writer.installCursorRule(artifacts.files.cursorRuleMd, agentSpec.name);
    if (installed) message += ` · Cursor rule → ${installed}`;
  }

  return {
    sessionId,
    lockedIntent: locked,
    agentSpec,
    artifacts,
    defaultTask,
    executePreview,
    message,
  };
}
