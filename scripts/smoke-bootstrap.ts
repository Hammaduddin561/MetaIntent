/**
 * End-to-end: bootstrap API → .metaintent pack + security.md
 */
import 'dotenv/config';
import fs from 'fs';

const BASE = process.env.SMOKE_BASE || 'http://127.0.0.1:8787';

async function main() {
  const healthRes = await fetch(`${BASE}/health`);
  if (!healthRes.ok) throw new Error(`health HTTP ${healthRes.status}`);
  const health: any = await healthRes.json();
  console.log('health ok:', health.backend, 'product:', health.product);

  const body = {
    action: 'bootstrap',
    mode: 'workspace',
    input: 'Build a study planner for college students during exam week',
    answers:
      'Web app for students, free/local preferred, usable in 2 weeks, success = student completes a weekly plan',
  };

  console.log('bootstrap…');
  const res = await fetch(`${BASE}/metaintent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data: any = await res.json();
  if (data.error) throw new Error(data.error);
  if (data.needsClarification) {
    throw new Error('expected lock+bootstrap with answers');
  }

  const files = data.artifacts?.files || {};
  const required = [
    'intentJson',
    'agentMd',
    'week1Md',
    'securityMd',
    'cursorRuleMd',
    'naiveVsLockedMd',
  ];
  for (const key of required) {
    if (!files[key]) throw new Error(`missing artifact key ${key}`);
    if (!fs.existsSync(files[key])) throw new Error(`file missing on disk: ${files[key]}`);
    console.log('✓', key, '→', files[key]);
  }

  if (data.artifacts?.mode !== 'workspace') {
    throw new Error(`expected workspace mode, got ${data.artifacts?.mode}`);
  }

  console.log('projectDir:', data.artifacts.projectDir);
  console.log('security:', data.artifacts.securityProfile || data.lockedIntent?.securityProfile);
  console.log('locked:', data.lockedIntent?.title, '|', data.lockedIntent?.successMetric);
  console.log('message:', data.message);
  console.log('smoke-bootstrap ok');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
