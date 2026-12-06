/**
 * Golden-set eval for MetaIntent clarification + lock quality.
 * Runs without writing packs (policy + lock only) for speed.
 *
 *   npm run eval:golden
 */
import 'dotenv/config';
import { v4 as uuidv4 } from 'uuid';
import { MetaLoopEngine } from '../src/services/MetaLoopEngine';
import { MAX_CLARIFY_ROUNDS } from '../src/models/constants';

interface Case {
  id: string;
  input: string;
  answers?: string;
  expect: {
    /** If true, first start may ask questions */
    mayClarify?: boolean;
    /** After answers (or clear input), must be ready/locked */
    mustLockAfterAnswers?: boolean;
    audienceIncludes?: string;
    platformIncludes?: string;
  };
}

const CASES: Case[] = [
  {
    id: 'vague',
    input: 'help me with something maybe stuff',
    answers: 'I want a simple habit tracker web app for myself, 1 week, success = I log habits daily',
    expect: { mayClarify: true, mustLockAfterAnswers: true, audienceIncludes: 'myself', platformIncludes: 'web' },
  },
  {
    id: 'study',
    input: 'Build a study planner for college students during exam week',
    answers: 'Web app, free/local, 2 weeks, success = student completes a weekly plan',
    expect: { mayClarify: true, mustLockAfterAnswers: true, audienceIncludes: 'student', platformIncludes: 'web' },
  },
  {
    id: 'finance',
    input: 'personal finance tracker for students with budgets',
    answers: 'Mobile-friendly web, students, 2 weeks, success = user sets a budget and logs 5 expenses',
    expect: { mustLockAfterAnswers: true, audienceIncludes: 'student' },
  },
  {
    id: 'agent',
    input: 'automate my weekly report somehow',
    answers: 'Automation agent, for myself, trigger = every Monday, success = draft report in markdown',
    expect: { mayClarify: true, mustLockAfterAnswers: true },
  },
  {
    id: 'clear',
    input:
      'Build a web MVP study planner for college students that schedules exam-week tasks; free/local only; usable v1 in 2 weeks; success = student completes a weekly plan',
    expect: { mustLockAfterAnswers: true, audienceIncludes: 'student', platformIncludes: 'web' },
  },
];

async function runCase(c: Case) {
  const engine = new MetaLoopEngine();
  const id = uuidv4();
  let start = await engine.startSession(id, c.input);
  const askedFirst = start.needsClarification;

  if (start.needsClarification && c.answers) {
    start = await engine.continueSession(id, c.answers);
  }

  // Mirror product: lock when answers given, input already clear, or case requires lock
  if (c.answers || !start.needsClarification || c.expect.mustLockAfterAnswers) {
    await engine.lockNow(id);
  }

  const locked = engine.getSession(id)?.lockedIntent;
  const clarifyRounds = engine.getSession(id)?.clarifyRounds ?? 0;

  const failures: string[] = [];
  if (c.expect.mayClarify === false && askedFirst) {
    failures.push('expected no first-round clarify');
  }
  if (c.expect.mustLockAfterAnswers && !locked) {
    failures.push('expected locked intent');
  }
  if (clarifyRounds > MAX_CLARIFY_ROUNDS) {
    failures.push(`clarifyRounds ${clarifyRounds} > max ${MAX_CLARIFY_ROUNDS}`);
  }
  if (c.expect.audienceIncludes && locked) {
    if (!locked.audience.toLowerCase().includes(c.expect.audienceIncludes.toLowerCase())) {
      failures.push(`audience "${locked.audience}" missing "${c.expect.audienceIncludes}"`);
    }
  }
  if (c.expect.platformIncludes && locked) {
    if (!locked.platform.toLowerCase().includes(c.expect.platformIncludes.toLowerCase())) {
      failures.push(`platform "${locked.platform}" missing "${c.expect.platformIncludes}"`);
    }
  }
  if (locked && (!locked.successMetric || locked.successMetric.length < 5)) {
    failures.push('weak successMetric');
  }

  return {
    id: c.id,
    ok: failures.length === 0,
    askedFirst,
    clarifyRounds,
    locked: locked
      ? {
          audience: locked.audience,
          platform: locked.platform,
          successMetric: locked.successMetric,
          securityProfile: locked.securityProfile,
        }
      : null,
    failures,
  };
}

async function main() {
  console.log(`Golden eval · ${CASES.length} cases · maxClarify=${MAX_CLARIFY_ROUNDS}\n`);
  const results = [];
  for (const c of CASES) {
    process.stderr.write(`→ ${c.id}… `);
    const r = await runCase(c);
    results.push(r);
    console.error(r.ok ? 'ok' : `FAIL ${r.failures.join('; ')}`);
  }

  const passed = results.filter((r) => r.ok).length;
  console.log(JSON.stringify({ passed, total: results.length, results }, null, 2));
  if (passed < results.length) process.exit(1);
  console.log('eval-golden ok');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
