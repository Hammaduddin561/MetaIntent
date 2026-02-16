/**
 * 🔴 NVIDIA NIM Live Integration Test (NO MOCKS)
 *
 * Hits the REAL NIM SageMaker endpoint and Bedrock LLM.
 * Requires:
 *   - Valid AWS credentials (AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY or IAM role)
 *   - A deployed NIM SageMaker endpoint (env: NIM_ENDPOINT_NAME)
 *   - Bedrock model access (env: BEDROCK_MODEL_ID)
 *
 * Set env vars before running:
 *   export NIM_ENDPOINT_NAME=metaintent-nim
 *   export AWS_REGION=us-east-1
 *   export BEDROCK_MODEL_ID=meta.llama3-8b-instruct-v1:0
 *
 * Run:  npx ts-node tests/nvidia-nim-live-test.ts
 */

import { NIMAdapter } from '../src/adapters/NIMAdapter';
import { BedrockAdapter } from '../src/adapters/BedrockAdapter';
import { LLMConfig, LLMResponse } from '../src/models/types';
import { ENV } from '../src/models/constants';

// ─── Colors ──────────────────────────────────────────────────────────
const C = {
  reset: '\x1b[0m', bold: '\x1b[1m', dim: '\x1b[2m',
  cyan: '\x1b[36m', green: '\x1b[32m', yellow: '\x1b[33m',
  red: '\x1b[31m', magenta: '\x1b[35m', blue: '\x1b[34m',
  bgRed: '\x1b[41m', bgGreen: '\x1b[42m', bgCyan: '\x1b[46m',
  white: '\x1b[37m',
};

// ─── Helpers ─────────────────────────────────────────────────────────
let passed = 0;
let failed = 0;
let skipped = 0;
const results: { name: string; status: 'PASS' | 'FAIL' | 'SKIP'; detail: string; ms: number }[] = [];

function banner(text: string) {
  const line = '═'.repeat(60);
  console.log(`\n${C.cyan}${C.bold}╔${line}╗`);
  console.log(`║  ${text.padEnd(58)}║`);
  console.log(`╚${line}╝${C.reset}\n`);
}

function logPass(name: string, detail: string, ms: number) {
  passed++;
  results.push({ name, status: 'PASS', detail, ms });
  console.log(`  ${C.green}✅ PASS${C.reset} ${name} ${C.dim}(${ms}ms)${C.reset}`);
  if (detail) console.log(`         ${C.dim}${detail}${C.reset}`);
}

function logFail(name: string, detail: string, ms: number) {
  failed++;
  results.push({ name, status: 'FAIL', detail, ms });
  console.log(`  ${C.red}❌ FAIL${C.reset} ${name} ${C.dim}(${ms}ms)${C.reset}`);
  console.log(`         ${C.red}${detail}${C.reset}`);
}

function logSkip(name: string, reason: string) {
  skipped++;
  results.push({ name, status: 'SKIP', detail: reason, ms: 0 });
  console.log(`  ${C.yellow}⏭️  SKIP${C.reset} ${name} — ${reason}`);
}

function elapsed(start: number): number {
  return Date.now() - start;
}

// ─── Default config ──────────────────────────────────────────────────
const defaultConfig: LLMConfig = {
  maxTokens: 256,
  temperature: 0.7,
};

// ─── Check AWS credentials ──────────────────────────────────────────
function hasAWSCredentials(): boolean {
  return !!(
    process.env.AWS_ACCESS_KEY_ID ||
    process.env.AWS_SESSION_TOKEN ||
    process.env.AWS_PROFILE ||
    process.env.AWS_ROLE_ARN ||
    process.env.AWS_CONTAINER_CREDENTIALS_RELATIVE_URI ||
    process.env.AWS_LAMBDA_FUNCTION_NAME
  );
}

// ═════════════════════════════════════════════════════════════════════
//  TEST 1: NIM Adapter — Basic Invoke (real SageMaker endpoint)
// ═════════════════════════════════════════════════════════════════════
async function testNIMBasicInvoke() {
  const name = 'NIM Basic Invoke (real endpoint)';
  const endpointName = ENV.NIM_ENDPOINT_NAME;
  const region = ENV.AWS_REGION;

  if (!hasAWSCredentials()) {
    logSkip(name, 'No AWS credentials found');
    return null;
  }

  const adapter = new NIMAdapter(endpointName, region);
  const prompt = 'What is 2 + 2? Reply with just the number.';
  const t = Date.now();

  try {
    const response = await adapter.invoke(prompt, defaultConfig);
    const ms = elapsed(t);

    if (!response.content || response.content.trim().length === 0) {
      logFail(name, 'Empty response content', ms);
      return null;
    }

    logPass(name, `Response: "${response.content.slice(0, 120)}…" | tokens: in=${response.usage.inputTokens} out=${response.usage.outputTokens}`, ms);
    return response;
  } catch (err: any) {
    const ms = elapsed(t);
    logFail(name, `${err.name || 'Error'}: ${err.message}`, ms);
    return null;
  }
}

// ═════════════════════════════════════════════════════════════════════
//  TEST 2: NIM Adapter — Longer generation
// ═════════════════════════════════════════════════════════════════════
async function testNIMLongerGeneration() {
  const name = 'NIM Longer Generation';

  if (!hasAWSCredentials()) {
    logSkip(name, 'No AWS credentials found');
    return;
  }

  const adapter = new NIMAdapter(ENV.NIM_ENDPOINT_NAME, ENV.AWS_REGION);
  const prompt = 'Explain in 3 sentences how GPU-accelerated inference works for large language models.';
  const config: LLMConfig = { maxTokens: 512, temperature: 0.5 };
  const t = Date.now();

  try {
    const response = await adapter.invoke(prompt, config);
    const ms = elapsed(t);

    if (response.content.length < 20) {
      logFail(name, `Response too short (${response.content.length} chars)`, ms);
      return;
    }

    logPass(name, `${response.content.length} chars | tokens: in=${response.usage.inputTokens} out=${response.usage.outputTokens}`, ms);
  } catch (err: any) {
    logFail(name, `${err.name}: ${err.message}`, elapsed(t));
  }
}

// ═════════════════════════════════════════════════════════════════════
//  TEST 3: NIM Adapter — System prompt support
// ═════════════════════════════════════════════════════════════════════
async function testNIMSystemPrompt() {
  const name = 'NIM System Prompt';

  if (!hasAWSCredentials()) {
    logSkip(name, 'No AWS credentials found');
    return;
  }

  const adapter = new NIMAdapter(ENV.NIM_ENDPOINT_NAME, ENV.AWS_REGION);
  const config: LLMConfig = {
    maxTokens: 128,
    temperature: 0.3,
    systemPrompt: 'You are a helpful assistant that always responds in JSON format.',
  };
  const prompt = 'What is the capital of France? Respond as {"answer": "..."}';
  const t = Date.now();

  try {
    const response = await adapter.invoke(prompt, config);
    const ms = elapsed(t);
    const hasJson = response.content.includes('{') && response.content.includes('}');
    if (hasJson) {
      logPass(name, `JSON response detected: ${response.content.slice(0, 100)}`, ms);
    } else {
      logFail(name, `Expected JSON but got: ${response.content.slice(0, 100)}`, ms);
    }
  } catch (err: any) {
    logFail(name, `${err.name}: ${err.message}`, elapsed(t));
  }
}

// ═════════════════════════════════════════════════════════════════════
//  TEST 4: NIM Adapter — Retry with real endpoint
// ═════════════════════════════════════════════════════════════════════
async function testNIMRetry() {
  const name = 'NIM invokeWithRetry (real)';

  if (!hasAWSCredentials()) {
    logSkip(name, 'No AWS credentials found');
    return;
  }

  const adapter = new NIMAdapter(ENV.NIM_ENDPOINT_NAME, ENV.AWS_REGION);
  const prompt = 'Say hello in one word.';
  const t = Date.now();

  try {
    const response = await adapter.invokeWithRetry(prompt, defaultConfig, 3);
    const ms = elapsed(t);
    logPass(name, `Got response after retry logic: "${response.content.slice(0, 80)}"`, ms);
  } catch (err: any) {
    logFail(name, `${err.name}: ${err.message}`, elapsed(t));
  }
}

// ═════════════════════════════════════════════════════════════════════
//  TEST 5: NIM Cost Estimation (no network call needed)
// ═════════════════════════════════════════════════════════════════════
async function testNIMCostEstimation() {
  const name = 'NIM Cost Estimation';
  const adapter = new NIMAdapter(ENV.NIM_ENDPOINT_NAME, ENV.AWS_REGION);
  const t = Date.now();

  const shortCost = adapter.estimateCost('Hello', { maxTokens: 100, temperature: 0.7 });
  const longCost = adapter.estimateCost('A'.repeat(4000), { maxTokens: 1024, temperature: 0.7 });

  const ms = elapsed(t);
  if (shortCost > 0 && longCost > shortCost) {
    logPass(name, `Short=$${shortCost.toFixed(6)} Long=$${longCost.toFixed(6)} (long > short ✓)`, ms);
  } else {
    logFail(name, `Unexpected costs: short=${shortCost} long=${longCost}`, ms);
  }
}

// ═════════════════════════════════════════════════════════════════════
//  TEST 6: Bedrock Adapter — Basic Invoke (real)
// ═════════════════════════════════════════════════════════════════════
async function testBedrockBasicInvoke() {
  const name = 'Bedrock Basic Invoke (real endpoint)';

  if (!hasAWSCredentials()) {
    logSkip(name, 'No AWS credentials found');
    return null;
  }

  const adapter = new BedrockAdapter(ENV.BEDROCK_MODEL_ID, ENV.AWS_REGION);
  const prompt = 'What is the largest planet in our solar system? Reply in one word.';
  const t = Date.now();

  try {
    const response = await adapter.invoke(prompt, defaultConfig);
    const ms = elapsed(t);

    if (!response.content || response.content.trim().length === 0) {
      logFail(name, 'Empty response', ms);
      return null;
    }

    logPass(name, `Response: "${response.content.slice(0, 120)}" | model=${response.metadata?.modelId || 'unknown'}`, ms);
    return response;
  } catch (err: any) {
    logFail(name, `${err.name}: ${err.message}`, elapsed(t));
    return null;
  }
}

// ═════════════════════════════════════════════════════════════════════
//  TEST 7: Bedrock — Longer generation
// ═════════════════════════════════════════════════════════════════════
async function testBedrockLongerGeneration() {
  const name = 'Bedrock Longer Generation';

  if (!hasAWSCredentials()) {
    logSkip(name, 'No AWS credentials found');
    return;
  }

  const adapter = new BedrockAdapter(ENV.BEDROCK_MODEL_ID, ENV.AWS_REGION);
  const prompt = 'Write a brief comparison of GPU vs CPU for machine learning inference in 3-4 sentences.';
  const config: LLMConfig = { maxTokens: 512, temperature: 0.5 };
  const t = Date.now();

  try {
    const response = await adapter.invoke(prompt, config);
    const ms = elapsed(t);

    if (response.content.length < 30) {
      logFail(name, `Response too short (${response.content.length} chars)`, ms);
      return;
    }

    logPass(name, `${response.content.length} chars | tokens: in=${response.usage.inputTokens} out=${response.usage.outputTokens}`, ms);
  } catch (err: any) {
    logFail(name, `${err.name}: ${err.message}`, elapsed(t));
  }
}

// ═════════════════════════════════════════════════════════════════════
//  TEST 8: NIM → Bedrock Fallback (real)
// ═════════════════════════════════════════════════════════════════════
async function testNIMToBedrockFallback() {
  const name = 'NIM → Bedrock Fallback (real)';

  if (!hasAWSCredentials()) {
    logSkip(name, 'No AWS credentials found');
    return;
  }

  const nimAdapter = new NIMAdapter(ENV.NIM_ENDPOINT_NAME, ENV.AWS_REGION);
  const bedrockAdapter = new BedrockAdapter(ENV.BEDROCK_MODEL_ID, ENV.AWS_REGION);
  const prompt = 'What color is the sky on a clear day? One word.';
  const t = Date.now();

  let response: LLMResponse | null = null;
  let usedFallback = false;

  try {
    response = await nimAdapter.invoke(prompt, defaultConfig);
  } catch {
    usedFallback = true;
    try {
      response = await bedrockAdapter.invoke(prompt, defaultConfig);
    } catch (err2: any) {
      logFail(name, `Both NIM and Bedrock failed. Bedrock error: ${err2.message}`, elapsed(t));
      return;
    }
  }

  const ms = elapsed(t);
  if (response && response.content.trim().length > 0) {
    logPass(name, `${usedFallback ? 'Used Bedrock fallback' : 'NIM responded directly'}: "${response.content.slice(0, 80)}"`, ms);
  } else {
    logFail(name, 'No valid response from either adapter', ms);
  }
}

// ═════════════════════════════════════════════════════════════════════
//  TEST 9: Latency benchmark — sequential calls
// ═════════════════════════════════════════════════════════════════════
async function testLatencyBenchmark() {
  const name = 'Latency Benchmark (3 sequential calls)';

  if (!hasAWSCredentials()) {
    logSkip(name, 'No AWS credentials found');
    return;
  }

  const nimAdapter = new NIMAdapter(ENV.NIM_ENDPOINT_NAME, ENV.AWS_REGION);
  const bedrockAdapter = new BedrockAdapter(ENV.BEDROCK_MODEL_ID, ENV.AWS_REGION);

  const prompts = [
    'What is 1+1? Just the number.',
    'Name one color. Just the word.',
    'Is water wet? Yes or no.',
  ];

  const latencies: number[] = [];
  let adapter: any = nimAdapter;
  let adapterName = 'NIM';

  for (let i = 0; i < prompts.length; i++) {
    const t = Date.now();
    try {
      await adapter.invoke(prompts[i], { maxTokens: 32, temperature: 0.3 });
      latencies.push(elapsed(t));
    } catch {
      if (i === 0 && adapterName === 'NIM') {
        adapter = bedrockAdapter;
        adapterName = 'Bedrock';
        const t2 = Date.now();
        try {
          await adapter.invoke(prompts[i], { maxTokens: 32, temperature: 0.3 });
          latencies.push(elapsed(t2));
        } catch (err: any) {
          logFail(name, `Both adapters failed: ${err.message}`, elapsed(t));
          return;
        }
      } else {
        latencies.push(elapsed(t));
      }
    }
  }

  const avg = Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length);
  const min = Math.min(...latencies);
  const max = Math.max(...latencies);

  logPass(name, `[${adapterName}] avg=${avg}ms min=${min}ms max=${max}ms | ${latencies.map(l => `${l}ms`).join(', ')}`, max);
}

// ═════════════════════════════════════════════════════════════════════
//  TEST 10: Concurrent burst (2 parallel calls)
// ═════════════════════════════════════════════════════════════════════
async function testConcurrentBurst() {
  const name = 'Concurrent Burst (2 parallel calls)';

  if (!hasAWSCredentials()) {
    logSkip(name, 'No AWS credentials found');
    return;
  }

  const nimAdapter = new NIMAdapter(ENV.NIM_ENDPOINT_NAME, ENV.AWS_REGION);
  const bedrockAdapter = new BedrockAdapter(ENV.BEDROCK_MODEL_ID, ENV.AWS_REGION);

  const config: LLMConfig = { maxTokens: 64, temperature: 0.5 };
  const prompts = [
    'Name a fruit. One word.',
    'Name a country. One word.',
  ];

  const t = Date.now();

  let adapterName = 'NIM';
  let adapter: any = nimAdapter;

  try {
    await adapter.invoke('test', { maxTokens: 8, temperature: 0.1 });
  } catch {
    adapter = bedrockAdapter;
    adapterName = 'Bedrock';
  }

  try {
    const responses = await Promise.all(
      prompts.map(p => adapter.invoke(p, config))
    );
    const ms = elapsed(t);

    const allValid = responses.every((r: LLMResponse) => r.content.trim().length > 0);
    if (allValid) {
      logPass(name, `[${adapterName}] Both responded: "${responses.map((r: LLMResponse) => r.content.trim().slice(0, 30)).join('", "')}"`, ms);
    } else {
      logFail(name, 'One or more empty responses', ms);
    }
  } catch (err: any) {
    logFail(name, `${err.name}: ${err.message}`, elapsed(t));
  }
}

// ═════════════════════════════════════════════════════════════════════
//  TEST 11: Full MetaIntent Pipeline (real LLM, no DynamoDB)
// ═════════════════════════════════════════════════════════════════════
async function testFullPipelineReal() {
  const name = 'Full Pipeline — Real LLM (no DynamoDB)';

  if (!hasAWSCredentials()) {
    logSkip(name, 'No AWS credentials found');
    return;
  }

  const { IntentSnapshotManager } = require('../src/services/IntentSnapshot');
  IntentSnapshotManager.prototype.saveSnapshot = async function () { /* no-op */ };
  IntentSnapshotManager.prototype.getSnapshot = async function () { return null; };
  IntentSnapshotManager.prototype.getSessionSnapshots = async function () { return []; };
  IntentSnapshotManager.prototype.getLatestSnapshot = async function () { return null; };

  const { MetaLoopEngine: MLE } = require('../src/services/MetaLoopEngine');
  MLE.prototype.saveSessionState = async function () { /* no-op */ };
  MLE.prototype.loadSessionState = async function () { return null; };

  const { LLMAdapterFactory } = require('../src/adapters/LLMAdapterFactory');

  const nimAdapter = new NIMAdapter(ENV.NIM_ENDPOINT_NAME, ENV.AWS_REGION);
  const bedrockAdapter = new BedrockAdapter(ENV.BEDROCK_MODEL_ID, ENV.AWS_REGION);
  let liveAdapter: any;
  let adapterName: string;

  try {
    await nimAdapter.invoke('test', { maxTokens: 8, temperature: 0.1 });
    liveAdapter = nimAdapter;
    adapterName = 'NIM';
  } catch {
    try {
      await bedrockAdapter.invoke('test', { maxTokens: 8, temperature: 0.1 });
      liveAdapter = bedrockAdapter;
      adapterName = 'Bedrock';
    } catch (err: any) {
      logFail(name, `No live LLM available: ${err.message}`, 0);
      return;
    }
  }

  (LLMAdapterFactory as any).bedrockInstance = liveAdapter;
  (LLMAdapterFactory as any).nimInstance = liveAdapter;
  LLMAdapterFactory.getPrimaryAdapter = () => liveAdapter;
  LLMAdapterFactory.getFallbackAdapter = () => liveAdapter;

  const { MetaLoopEngine } = require('../src/services/MetaLoopEngine');
  const engine = new MetaLoopEngine();
  const sessionId = `live-${Date.now()}`;
  const userInput = 'I want to build a real-time monitoring dashboard with live charts for server metrics';

  const t = Date.now();

  try {
    const result = await engine.startSession(sessionId, userInput);
    const ms = elapsed(t);

    const hasState = !!result.state;
    const hasResponse = !!result.response && result.response.length > 0;
    const hasScore = typeof result.state.currentAmbiguityScore === 'number';

    if (hasState && hasResponse && hasScore) {
      logPass(name, `[${adapterName}] score=${result.state.currentAmbiguityScore} status=${result.state.status} response=${result.response.slice(0, 100)}…`, ms);
    } else {
      logFail(name, `Incomplete result: state=${hasState} response=${hasResponse} score=${hasScore}`, ms);
    }
  } catch (err: any) {
    logFail(name, `Pipeline error: ${err.message}`, elapsed(t));
  }
}

// ═════════════════════════════════════════════════════════════════════
//  MAIN
// ═════════════════════════════════════════════════════════════════════
async function main() {
  console.log(`\n${C.bgRed}${C.white}${C.bold}  🔴 NVIDIA NIM LIVE Integration Test (NO MOCKS)  ${C.reset}`);
  console.log(`${C.dim}  ${new Date().toISOString()}`);
  console.log(`  Region: ${ENV.AWS_REGION} | NIM Endpoint: ${ENV.NIM_ENDPOINT_NAME} | Bedrock Model: ${ENV.BEDROCK_MODEL_ID}${C.reset}\n`);

  if (!hasAWSCredentials()) {
    console.log(`${C.yellow}${C.bold}  ⚠️  No AWS credentials detected. Tests requiring live endpoints will be SKIPPED.${C.reset}`);
    console.log(`${C.dim}  Set AWS_ACCESS_KEY_ID + AWS_SECRET_ACCESS_KEY, or configure AWS_PROFILE.${C.reset}\n`);
  }

  const t0 = Date.now();

  banner('NIM Adapter — Live Endpoint Tests');
  await testNIMBasicInvoke();
  await testNIMLongerGeneration();
  await testNIMSystemPrompt();
  await testNIMRetry();
  await testNIMCostEstimation();

  banner('Bedrock Adapter — Live Endpoint Tests');
  await testBedrockBasicInvoke();
  await testBedrockLongerGeneration();

  banner('Integration Tests');
  await testNIMToBedrockFallback();
  await testLatencyBenchmark();
  await testConcurrentBurst();

  banner('Full Pipeline — Real LLM');
  await testFullPipelineReal();

  const totalMs = Date.now() - t0;
  console.log(`\n${C.bold}${'─'.repeat(60)}${C.reset}`);
  console.log(`${C.bold}  RESULTS: ${C.green}${passed} passed${C.reset}, ${C.red}${failed} failed${C.reset}, ${C.yellow}${skipped} skipped${C.reset} ${C.dim}(${totalMs}ms)${C.reset}`);
  console.log(`${C.bold}${'─'.repeat(60)}${C.reset}\n`);

  if (failed > 0) {
    console.log(`${C.red}${C.bold}  Failed tests:${C.reset}`);
    results.filter(r => r.status === 'FAIL').forEach(r => {
      console.log(`${C.red}    • ${r.name}: ${r.detail}${C.reset}`);
    });
    console.log();
  }

  if (skipped > 0) {
    console.log(`${C.yellow}  Skipped tests need AWS credentials to run against live endpoints.${C.reset}\n`);
  }

  process.exit(failed > 0 ? 1 : 0);
}

main().catch(err => {
  console.error(`${C.red}${C.bold}FATAL:${C.reset}`, err);
  process.exit(1);
});
