#!/usr/bin/env node
/**
 * MetaIntent CLI — Intent → Project Bootstrap
 *
 *   npx tsx src/cli.ts bootstrap "my idea" --answers "..."
 *   npm run cli -- bootstrap "my idea" --workspace
 */

import 'dotenv/config';
import { v4 as uuidv4 } from 'uuid';
import { MetaLoopEngine } from './services/MetaLoopEngine';
import { AgentGenerator } from './services/AgentGenerator';
import { runBootstrap } from './services/runBootstrap';
import { BootstrapMode } from './services/ProjectBootstrap';
import { ENV, MAX_CLARIFY_ROUNDS } from './models/constants';

function usage(): never {
  console.log(`MetaIntent CLI — vague idea → locked pack

Usage:
  metaintent bootstrap <idea> [options]
  metaintent help

Options:
  --answers <text>       Clarification answers (audience/platform/timeline/success)
  --workspace            Write to .metaintent/ in cwd (default for real projects)
  --pack                 Write to metaintent-projects/<slug>/
  --cwd <path>           Workspace root (default: cwd)
  --execute-preview      Also run first task into week1.md
  --no-cursor-rule       Do not install .cursor/rules rule
  --cursor-rule          Force install Cursor rule

Examples:
  npm run cli -- bootstrap "study planner for exams" --workspace --answers "web, students, 2 weeks, success=weekly plan done"
  npm run cli -- bootstrap "expense tracker" --pack
`);
  process.exit(1);
}

function argValue(args: string[], name: string): string | undefined {
  const i = args.indexOf(name);
  if (i === -1) return undefined;
  return args[i + 1];
}

function hasFlag(args: string[], name: string): boolean {
  return args.includes(name);
}

async function bootstrapCmd(rawArgs: string[]) {
  const ideaParts: string[] = [];
  for (let i = 0; i < rawArgs.length; i++) {
    const a = rawArgs[i];
    if (a.startsWith('--')) {
      if (
        a === '--answers' ||
        a === '--cwd'
      ) {
        i++; // skip value
      }
      continue;
    }
    ideaParts.push(a);
  }
  const input = ideaParts.join(' ').trim();
  if (!input) usage();

  const answers = argValue(rawArgs, '--answers');
  const cwd = argValue(rawArgs, '--cwd') || process.cwd();
  const mode: BootstrapMode = hasFlag(rawArgs, '--pack')
    ? 'pack'
    : hasFlag(rawArgs, '--workspace')
      ? 'workspace'
      : 'workspace';

  let installCursorRule: boolean | undefined;
  if (hasFlag(rawArgs, '--no-cursor-rule')) installCursorRule = false;
  if (hasFlag(rawArgs, '--cursor-rule')) installCursorRule = true;

  const metaLoop = new MetaLoopEngine();
  const agentGenerator = new AgentGenerator();
  const sessionId = uuidv4();

  console.error(`MetaIntent bootstrap · mode=${mode} · backend=${ENV.PRIMARY_LLM_BACKEND}`);
  console.error(`clarify budget ≤ ${MAX_CLARIFY_ROUNDS}`);

  let start = await metaLoop.startSession(sessionId, input);
  if (start.needsClarification && answers?.trim()) {
    start = await metaLoop.continueSession(sessionId, answers.trim());
  }

  if (start.needsClarification && !answers?.trim()) {
    console.log(
      JSON.stringify(
        {
          needsClarification: true,
          sessionId,
          response: start.response,
          hint: 'Re-run with --answers "audience, platform, timeline, success=..."',
        },
        null,
        2
      )
    );
    process.exit(2);
  }

  await metaLoop.lockNow(sessionId);
  const result = await runBootstrap({
    metaLoop,
    agentGenerator,
    sessionId,
    workspaceRoot: cwd,
    mode,
    installCursorRule,
    runExecutePreview: hasFlag(rawArgs, '--execute-preview'),
  });

  console.log(
    JSON.stringify(
      {
        ok: true,
        sessionId,
        mode: result.artifacts.mode,
        projectDir: result.artifacts.projectDir,
        securityProfile: result.artifacts.securityProfile,
        files: result.artifacts.files,
        lockedIntent: {
          title: result.lockedIntent.title,
          goal: result.lockedIntent.goal,
          audience: result.lockedIntent.audience,
          platform: result.lockedIntent.platform,
          successMetric: result.lockedIntent.successMetric,
          securityProfile: result.lockedIntent.securityProfile,
        },
        agent: result.agentSpec.name,
        message: result.message,
      },
      null,
      2
    )
  );
}

async function main() {
  const argv = process.argv.slice(2);
  const cmd = argv[0];
  if (!cmd || cmd === 'help' || cmd === '--help' || cmd === '-h') usage();

  if (cmd === 'bootstrap') {
    await bootstrapCmd(argv.slice(1));
    return;
  }

  console.error(`Unknown command: ${cmd}`);
  usage();
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
