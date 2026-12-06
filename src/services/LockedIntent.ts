import { ClarificationDecision } from './ClarificationPolicy';
import { ExtractedIntent } from './IntentSnapshot';

/** Frozen intent contract — the thing MetaIntent exists to produce */
export interface LockedIntent {
  version: 1;
  sessionId: string;
  lockedAt: string;
  title: string;
  goal: string;
  audience: string;
  platform: string;
  mvpScope: string[];
  outOfScope: string[];
  constraints: string[];
  successMetric: string;
  timeline: string;
  /** Practical security profile (not anti-RE / quantum claims) */
  securityProfile?: string;
  assumptions: string[];
  policy: {
    action: string;
    entropy: number;
    maxConfidence: number;
    ambiguityKinds: string[];
    requirementDefects?: string[];
    papersApplied?: string[];
    consistencyNote?: string;
    leadingHypothesis?: string;
  };
  raw?: ExtractedIntent;
}

export function buildLockedIntent(args: {
  sessionId: string;
  extracted: ExtractedIntent;
  decision?: ClarificationDecision;
  userMessages: string[];
}): LockedIntent {
  const { sessionId, extracted, decision, userMessages } = args;
  const top = decision?.hypotheses?.[0];
  const blob = userMessages.join('\n');
  const lower = blob.toLowerCase();

  const audience =
    pickFromText(lower, [
      [/students?/, 'students'],
      [/team|coworkers?|colleagues?/, 'team'],
      [/customers?|users?/, 'customers'],
      [/myself|personal|for me\b/, 'myself'],
    ]) || 'unspecified';

  const platform =
    pickFromText(lower, [
      [/mobile|android|ios/, 'mobile'],
      [/web|saas|browser/, 'web'],
      [/api|automation|bot|agent/, 'automation'],
      [/desktop/, 'desktop'],
    ]) || 'unspecified';

  const timeline =
    pickFromText(lower, [
      [/1 week|one week|7 days/, '1 week'],
      [/2 weeks|two weeks|14 days/, '2 weeks'],
      [/month|4 weeks/, '1 month'],
      [/hackathon|24h|weekend/, 'hackathon / weekend'],
    ]) || 'unspecified';

  const successFromText = extractSuccessMetric(blob);
  const successMetric =
    successFromText ||
    (extracted.successCriteria || []).find((s) => !/entropy|mvp proves|scope stays/i.test(s)) ||
    'Usable v1 demo that matches the stated goal';

  const constraints: string[] = [];
  if (/free|local|ollama|no cloud|privacy/.test(lower)) {
    constraints.push('Prefer free / local / privacy-friendly stack');
  }
  if (/budget/.test(lower)) constraints.push('Respect stated budget limits');
  for (const c of extracted.constraints || []) {
    if (!/^resolve:/i.test(c)) constraints.push(c);
  }
  const uniqueConstraints = [...new Set(constraints)].slice(0, 6);

  const mvpScope = [
    `Audience: ${audience}`,
    `Platform: ${platform}`,
    `Timeline: ${timeline}`,
    successMetric,
  ].slice(0, 5);

  const goal =
    extracted.goal && extracted.goal.length > 20
      ? extracted.goal
      : top?.description || userMessages[0] || 'Untitled goal';

  return {
    version: 1,
    sessionId,
    lockedAt: new Date().toISOString(),
    title: top?.label || extracted.scope || slugTitle(goal),
    goal,
    audience,
    platform,
    mvpScope,
    outOfScope: [
      'Polish / marketing site',
      'Full auth + payments unless required for v1',
      'Anything not needed to prove the success metric',
    ],
    constraints: uniqueConstraints.length
      ? uniqueConstraints
      : ['Prefer simple MVP; defer non-essential features'],
    successMetric,
    timeline,
    assumptions: [
      top
        ? `Leading interpretation: ${top.label} (${Math.round(top.confidence * 100)}%)`
        : 'Interpretation inferred from available answers',
      decision?.action === 'proceed'
        ? 'Intent entropy low enough to plan'
        : 'Locked for bootstrap (clarify budget / answers provided)',
      audience !== 'unspecified' ? `Audience inferred: ${audience}` : 'Audience still soft',
      platform !== 'unspecified' ? `Platform inferred: ${platform}` : 'Platform still soft',
    ],
    policy: {
      action: decision?.action || 'proceed',
      entropy: decision?.entropy ?? 0,
      maxConfidence: decision?.maxConfidence ?? 0,
      ambiguityKinds: decision?.ambiguityKinds || [],
      requirementDefects: decision?.requirementDefects || [],
      papersApplied: decision?.papersApplied || [],
      consistencyNote: decision?.consistency?.note,
      leadingHypothesis: top?.description,
    },
    raw: extracted,
  };
}

function extractSuccessMetric(text: string): string | null {
  const patterns = [
    /success\s*=\s*([^\n.;]+)/i,
    /success metric[:\s]+([^\n.;]+)/i,
    /done looks like[:\s]+([^\n.;]+)/i,
    /prove[sd]?\s+(?:it\s+)?(?:by|with|when)\s+([^\n.;]+)/i,
  ];
  for (const re of patterns) {
    const m = text.match(re);
    if (m?.[1]?.trim()) return m[1].trim();
  }
  return null;
}

function pickFromText(text: string, rules: Array<[RegExp, string]>): string | null {
  for (const [re, label] of rules) {
    if (re.test(text)) return label;
  }
  return null;
}

function slugTitle(goal: string): string {
  return (
    goal
      .split(/\s+/)
      .slice(0, 5)
      .join(' ')
      .replace(/[^\w\s-]/g, '')
      .trim() || 'Project'
  );
}
