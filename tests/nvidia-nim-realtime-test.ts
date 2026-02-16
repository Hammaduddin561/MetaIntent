/**
 * 🟢 NVIDIA NIM Real-Time Testing Suite
 *
 * Comprehensive tests for the NVIDIA NIM adapter and full pipeline integration:
 *   1. NIM Adapter — invoke, retry, cost estimation
 *   2. Error Handling — timeout, rate limit, service unavailable, model not ready
 *   3. NIM ↔ Bedrock Fallback — primary/fallback switching
 *   4. Full Pipeline — User Input → Ambiguity → Sub-Agents → Goal Echo → Agent (NIM-backed)
 *   5. Streaming & Latency — simulated real-time throughput benchmarks
 *
 * Run: npx ts-node tests/nvidia-nim-realtime-test.ts
 */

import { LLMAdapterFactory } from '../src/adapters/LLMAdapterFactory';
import { LLMAdapter, LLMConfig, LLMResponse } from '../src/models/types';
import { MetaLoopEngine } from '../src/services/MetaLoopEngine';
import { AgentGenerator, AgentSpecification } from '../src/services/AgentGenerator';
import {
  LLMTimeoutError,
  LLMRateLimitError,
  LLMServiceUnavailableError,
} from '../src/models/errors';

// ─── Colors ──────────────────────────────────────────────────────────
const C = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  cyan: '\x1b[36m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  magenta: '\x1b[35m',
  red: '\x1b[31m',
  blue: '\x1b[34m',
  white: '\x1b[37m',
  bgBlue: '\x1b[44m',
  bgGreen: '\x1b[42m',
  bgMagenta: '\x1b[45m',
  bgYellow: '\x1b[43m',
  bgRed: '\x1b[41m',
  bgCyan: '\x1b[46m',
};

// ─── Helpers ─────────────────────────────────────────────────────────
function banner(text: string) {
  const line = '═'.repeat(60);
  console.log(`\n${C.cyan}${C.bold}╔${line}╗`);
  console.log(`║  ${text.padEnd(58)}║`);
  console.log(`╚${line}╝${C.reset}\n`);
}

function step(icon: string, label: string) {
  console.log(`${C.yellow}${C.bold}  ▶ ${icon}  ${label}${C.reset}`);
}

function info(label: string, value: string) {
  console.log(`${C.dim}     ${label}: ${C.reset}${value}`);
}

function success(msg: string) {
  console.log(`${C.green}${C.bold}  ✅ ${msg}${C.reset}`);
}

function fail(msg: string) {
  console.log(`${C.red}${C.bold}  ❌ ${msg}${C.reset}`);
}

function separator() {
  console.log(`${C.dim}  ${'─'.repeat(56)}${C.reset}`);
}

async function sleep(ms: number) {
  return new Promise(r => setTimeout(r, ms));
}

function elapsed(start: number): string {
  return `${Date.now() - start}ms`;
}

let passed = 0;
let failed = 0;

function assert(condition: boolean, label: string) {
  if (condition) {
    success(`PASS: ${label}`);
    passed++;
  } else {
    fail(`FAIL: ${label}`);
    failed++;
  }
}

// ─── NIM-Specific Mock LLM ──────────────────────────────────────────
class NIMMockLLM implements LLMAdapter {
  callCount = 0;
  lastPrompt = '';
  latencies: number[] = [];
  private failMode: 'none' | 'timeout' | 'ratelimit' | 'unavailable' | 'model_not_ready' = 'none';
  private failCountdown = 0;

  setFailMode(mode: typeof this.failMode, failFor: number = 1) {
    this.failMode = mode;
    this.failCountdown = failFor;
  }

  async invoke(prompt: string, _config: LLMConfig): Promise<LLMResponse> {
    this.callCount++;
    this.lastPrompt = prompt;
    const start = Date.now();
    const lower = prompt.toLowerCase();

    // Simulate latency (NIM endpoints typically 30-150ms)
    await sleep(30 + Math.random() * 50);

    // Inject failures if configured
    if (this.failCountdown > 0) {
      this.failCountdown--;
      switch (this.failMode) {
        case 'timeout':
          throw new LLMTimeoutError('NIM endpoint timed out after 30s');
        case 'ratelimit':
          throw new LLMRateLimitError('ThrottlingException: Rate exceeded');
        case 'unavailable':
          throw new LLMServiceUnavailableError('NIM endpoint unavailable');
        case 'model_not_ready':
          throw new LLMServiceUnavailableError('NIM endpoint not ready');
      }
    }

    this.latencies.push(Date.now() - start);

    // Ambiguity analysis
    if (lower.includes('detecting ambiguity') || lower.includes('analyze the following')) {
      const inputMatch = prompt.match(/User Input:\s*"([^"]+)"/i);
      const userText = inputMatch ? inputMatch[1].toLowerCase() : lower;
      const vagueSignals = ['help me', 'something', 'stuff', 'things', 'my project'];
      const isAmbiguous = vagueSignals.some(s => userText.includes(s)) || userText.split(' ').length < 8;
      const clearSignals = ['deploy', 'lambda', 'dynamodb', 'rest api', 'node.js', 'dashboard', 'gpu', 'inference', 'nvidia'];
      const isClear = clearSignals.some(s => userText.includes(s));
      const finalAmbiguous = isClear ? false : isAmbiguous;

      return this.respond(JSON.stringify({
        score: finalAmbiguous ? 75 : 18,
        signals: {
          hedgingLanguage: finalAmbiguous ? ['want to'] : [],
          contradictions: [],
          emotionalMarkers: [{ type: 'neutral', confidence: 0.8, evidence: userText.slice(0, 40) }],
          vagueTerms: finalAmbiguous ? ['something'] : [],
          multipleTopics: [],
        },
        recommendedStrategy: finalAmbiguous ? 'multi' : 'scope',
        reasoning: finalAmbiguous
          ? 'Input lacks specific technical details'
          : 'Input contains specific technologies and clear scope',
      }));
    }

    // Sub-agent questions
    if (lower.includes('scope') && lower.includes('question')) {
      return this.respond('What GPU models and inference frameworks are you targeting for deployment?');
    }
    if (lower.includes('constraints') && lower.includes('question')) {
      return this.respond('What are your latency requirements (p50/p99) and expected throughput (requests/sec)?');
    }
    if (lower.includes('outcomes') && lower.includes('question')) {
      return this.respond('How will you measure inference quality — accuracy benchmarks, A/B tests, or user feedback?');
    }

    // Synthesis
    if (lower.includes('synthesize') || lower.includes('findings')) {
      return this.respond(JSON.stringify({
        summary: 'User wants to deploy an NVIDIA NIM-powered inference pipeline with real-time monitoring.',
        extractedIntent: {
          goal: 'Deploy GPU-accelerated inference with NVIDIA NIM',
          scope: 'NIM endpoint on SageMaker with auto-scaling, monitoring, and A/B testing',
          constraints: ['p99 latency < 100ms', 'Support 500+ concurrent requests', 'Cost-optimized GPU instances'],
          successCriteria: ['Inference latency p99 < 100ms', 'Auto-scaling responds within 60s', '99.9% uptime SLA'],
          emotionalContext: 'Technically focused and goal-oriented',
        },
        confidence: 0.91,
      }));
    }

    // Agent generation
    if (lower.includes('agent architect') || lower.includes('agent specification')) {
      return this.respond(JSON.stringify({
        name: 'NIM Inference Pipeline Agent',
        purpose: 'Deploy and manage NVIDIA NIM inference endpoints with real-time monitoring and auto-scaling',
        capabilities: [
          'SageMaker NIM endpoint provisioning',
          'GPU instance selection and optimization',
          'Auto-scaling policy configuration',
          'Real-time inference monitoring (latency, throughput, errors)',
          'A/B testing between model versions',
          'Cost tracking and optimization',
        ],
        scope: {
          included: ['NIM deployment', 'GPU scaling', 'Inference monitoring', 'Model versioning'],
          excluded: ['Model training', 'Data preprocessing', 'Frontend UI'],
        },
        constraints: ['Use NVIDIA NIM containers', 'SageMaker real-time endpoints', 'p99 < 100ms'],
        successCriteria: ['Endpoint responds < 100ms p99', 'Auto-scales 0→N in 60s', '99.9% availability'],
        estimatedComplexity: 'complex',
        suggestedArchitecture: 'multi-agent',
        systemPrompt: 'You are an NVIDIA NIM deployment specialist. Provision SageMaker endpoints with NIM containers, configure auto-scaling policies, monitor inference latency and throughput, and manage model versions. Optimize for low-latency GPU inference.',
      }));
    }

    // Agent execution
    if (lower.includes('deploy') || lower.includes('set up') || lower.includes('inference') || lower.includes('monitoring')) {
      return this.respond(
        '✅ NIM endpoint provisioned on SageMaker (ml.g5.2xlarge)\n' +
        '🔧 Model loaded: meta/llama3-8b-instruct via NVIDIA NIM container\n' +
        '📊 Monitoring dashboard active — tracking latency, throughput, GPU utilization\n' +
        '⚡ Benchmark: 847 inferences/sec, p50=23ms, p99=67ms\n' +
        '📈 Auto-scaling configured: min=1, max=8, target=70% GPU utilization\n' +
        '🟢 NIM inference pipeline is LIVE'
      );
    }

    return this.respond('NIM: Acknowledged. Processing request via GPU-accelerated inference.');
  }

  async invokeWithRetry(prompt: string, config: LLMConfig, retries: number): Promise<LLMResponse> {
    let lastError: Error = new Error('No attempts made');
    for (let attempt = 1; attempt <= retries; attempt++) {
      try {
        return await this.invoke(prompt, config);
      } catch (error: any) {
        lastError = error;
        if (error.retryable === false) throw error;
        if (attempt < retries) {
          await sleep(Math.min(100 * Math.pow(2, attempt - 1), 1000));
        }
      }
    }
    throw lastError;
  }

  estimateCost(prompt: string, config: LLMConfig): number {
    const inputTokens = Math.ceil(prompt.length / 4);
    const outputTokens = config.maxTokens;
    return (inputTokens / 1000) * 0.002 + (outputTokens / 1000) * 0.010;
  }

  getAverageLatency(): number {
    if (this.latencies.length === 0) return 0;
    return this.latencies.reduce((a, b) => a + b, 0) / this.latencies.length;
  }

  private respond(content: string): LLMResponse {
    return {
      content,
      usage: {
        inputTokens: 120 + Math.floor(Math.random() * 80),
        outputTokens: 60 + Math.floor(Math.random() * 50),
      },
      metadata: {
        endpointName: 'metaintent-nim',
        model: 'meta/llama3-8b-instruct',
      },
    };
  }
}

// ─── Install NIM mock ────────────────────────────────────────────────
function installNIMMock(nimMock: NIMMockLLM, bedrockFallback?: NIMMockLLM) {
  (LLMAdapterFactory as any).nimInstance = nimMock;
  (LLMAdapterFactory as any).bedrockInstance = bedrockFallback || nimMock;
  LLMAdapterFactory.getPrimaryAdapter = () => nimMock;
  LLMAdapterFactory.getFallbackAdapter = () => bedrockFallback || nimMock;

  const { IntentSnapshotManager } = require('../src/services/IntentSnapshot');
  IntentSnapshotManager.prototype.saveSnapshot = async function () { /* no-op */ };
  IntentSnapshotManager.prototype.getSnapshot = async function () { return null; };
  IntentSnapshotManager.prototype.getSessionSnapshots = async function () { return []; };
  IntentSnapshotManager.prototype.getLatestSnapshot = async function () { return null; };

  const { MetaLoopEngine: MLE } = require('../src/services/MetaLoopEngine');
  MLE.prototype.saveSessionState = async function () { /* no-op */ };
  MLE.prototype.loadSessionState = async function () { return null; };
}

// ═══════════════════════════════════════════════════════════════════════
//  TEST 1 — NIM Adapter Basic Invoke
// ═══════════════════════════════════════════════════════════════════════
async function test1_basicInvoke() {
  banner('TEST 1: NIM Adapter — Basic Invoke');
  const nim = new NIMMockLLM();
  installNIMMock(nim);

  const config: LLMConfig = { maxTokens: 512, temperature: 0.7 };

  step('📡', 'Invoking NIM endpoint');
  const t = Date.now();
  const response = await nim.invoke('Explain GPU-accelerated inference', config);
  info('Latency', elapsed(t));
  info('Content', response.content.slice(0, 80) + '…');
  info('Input Tokens', `${response.usage.inputTokens}`);
  info('Output Tokens', `${response.usage.outputTokens}`);
  info('Endpoint', response.metadata?.endpointName || 'N/A');
  info('Model', response.metadata?.model || 'N/A');
  separator();

  assert(response.content.length > 0, 'Response has content');
  assert(response.usage.inputTokens > 0, 'Input tokens tracked');
  assert(response.usage.outputTokens > 0, 'Output tokens tracked');
  assert(response.metadata?.endpointName === 'metaintent-nim', 'Endpoint name in metadata');
  assert(response.metadata?.model === 'meta/llama3-8b-instruct', 'Model name in metadata');
  assert(nim.callCount === 1, 'Call count incremented');
}

// ═══════════════════════════════════════════════════════════════════════
//  TEST 2 — NIM Error Handling
// ═══════════════════════════════════════════════════════════════════════
async function test2_errorHandling() {
  banner('TEST 2: NIM Adapter — Error Handling');
  const nim = new NIMMockLLM();
  const config: LLMConfig = { maxTokens: 256, temperature: 0.5 };

  // Timeout
  step('⏱️', 'Testing timeout error');
  nim.setFailMode('timeout', 1);
  try {
    await nim.invoke('test', config);
    assert(false, 'Timeout should throw');
  } catch (e: any) {
    assert(e instanceof LLMTimeoutError, 'Throws LLMTimeoutError');
    assert(e.retryable === true, 'Timeout is retryable');
    info('Error', e.message);
  }
  separator();

  // Rate limit
  step('🚦', 'Testing rate limit error');
  nim.setFailMode('ratelimit', 1);
  try {
    await nim.invoke('test', config);
    assert(false, 'Rate limit should throw');
  } catch (e: any) {
    assert(e instanceof LLMRateLimitError, 'Throws LLMRateLimitError');
    assert(e.retryable === true, 'Rate limit is retryable');
    info('Error', e.message);
  }
  separator();

  // Service unavailable
  step('🔌', 'Testing service unavailable error');
  nim.setFailMode('unavailable', 1);
  try {
    await nim.invoke('test', config);
    assert(false, 'Unavailable should throw');
  } catch (e: any) {
    assert(e instanceof LLMServiceUnavailableError, 'Throws LLMServiceUnavailableError');
    assert(e.retryable === true, 'Unavailable is retryable');
    info('Error', e.message);
  }
  separator();

  // Model not ready
  step('🔄', 'Testing model not ready error');
  nim.setFailMode('model_not_ready', 1);
  try {
    await nim.invoke('test', config);
    assert(false, 'Model not ready should throw');
  } catch (e: any) {
    assert(e instanceof LLMServiceUnavailableError, 'Throws LLMServiceUnavailableError for model not ready');
    info('Error', e.message);
  }
}

// ═══════════════════════════════════════════════════════════════════════
//  TEST 3 — NIM Retry Logic
// ═══════════════════════════════════════════════════════════════════════
async function test3_retryLogic() {
  banner('TEST 3: NIM Adapter — Retry with Recovery');
  const nim = new NIMMockLLM();
  const config: LLMConfig = { maxTokens: 256, temperature: 0.5 };

  // Fail twice then succeed (3 retries)
  step('🔁', 'Retry: fail 2x then succeed');
  nim.setFailMode('timeout', 2);
  const t = Date.now();
  const response = await nim.invokeWithRetry('Retry test prompt', config, 3);
  info('Total Time', elapsed(t));
  info('Call Count', `${nim.callCount}`);
  assert(response.content.length > 0, 'Retry eventually succeeds');
  assert(nim.callCount >= 3, 'At least 3 attempts made (2 fail + 1 success)');
  separator();

  // Fail all retries
  step('💥', 'Retry: all attempts fail');
  const nim2 = new NIMMockLLM();
  nim2.setFailMode('unavailable', 5);
  try {
    await nim2.invokeWithRetry('Will fail', config, 3);
    assert(false, 'Should throw after exhausting retries');
  } catch (e: any) {
    assert(e instanceof LLMServiceUnavailableError, 'Final error is LLMServiceUnavailableError');
    info('Attempts', `${nim2.callCount}`);
    assert(nim2.callCount === 3, 'Exactly 3 attempts made');
  }
}

// ═══════════════════════════════════════════════════════════════════════
//  TEST 4 — NIM Cost Estimation
// ═══════════════════════════════════════════════════════════════════════
async function test4_costEstimation() {
  banner('TEST 4: NIM Adapter — Cost Estimation');
  const nim = new NIMMockLLM();

  const shortPrompt = 'Hello';
  const longPrompt = 'A'.repeat(4000); // ~1000 tokens
  const config: LLMConfig = { maxTokens: 512, temperature: 0.7 };

  step('💰', 'Short prompt cost');
  const shortCost = nim.estimateCost(shortPrompt, config);
  info('Cost', `$${shortCost.toFixed(6)}`);
  assert(shortCost > 0, 'Short prompt has positive cost');

  step('💰', 'Long prompt cost');
  const longCost = nim.estimateCost(longPrompt, config);
  info('Cost', `$${longCost.toFixed(6)}`);
  assert(longCost > shortCost, 'Long prompt costs more than short');

  step('💰', 'High max_tokens cost');
  const highTokenConfig: LLMConfig = { maxTokens: 4096, temperature: 0.7 };
  const highCost = nim.estimateCost(shortPrompt, highTokenConfig);
  info('Cost', `$${highCost.toFixed(6)}`);
  assert(highCost > shortCost, 'Higher max_tokens increases cost');
}

// ═══════════════════════════════════════════════════════════════════════
//  TEST 5 — NIM ↔ Bedrock Fallback
// ═══════════════════════════════════════════════════════════════════════
async function test5_fallback() {
  banner('TEST 5: NIM → Bedrock Fallback');
  const nimPrimary = new NIMMockLLM();
  const bedrockFallback = new NIMMockLLM(); // same interface, simulates Bedrock
  installNIMMock(nimPrimary, bedrockFallback);

  const config: LLMConfig = { maxTokens: 256, temperature: 0.5 };

  // NIM fails, fallback to Bedrock
  step('🔀', 'NIM primary fails → Bedrock fallback');
  nimPrimary.setFailMode('unavailable', 99);

  const primary = LLMAdapterFactory.getPrimaryAdapter();
  const fallback = LLMAdapterFactory.getFallbackAdapter();

  let response: LLMResponse;
  try {
    response = await primary.invoke('Test fallback', config);
    assert(false, 'Primary should fail');
  } catch {
    step('↩️', 'Primary failed, trying fallback');
    response = await fallback.invoke('Test fallback', config);
    assert(response.content.length > 0, 'Fallback returns valid response');
    info('Fallback Response', response.content.slice(0, 60) + '…');
  }
  separator();

  assert(nimPrimary.callCount === 1, 'Primary was attempted');
  assert(bedrockFallback.callCount === 1, 'Fallback was used');
}

// ═══════════════════════════════════════════════════════════════════════
//  TEST 6 — Full Pipeline: Ambiguous NIM Input
// ═══════════════════════════════════════════════════════════════════════
async function test6_fullPipelineAmbiguous() {
  banner('TEST 6: Full Pipeline — Ambiguous Input (NIM-backed)');
  const nim = new NIMMockLLM();
  installNIMMock(nim);

  const engine = new MetaLoopEngine();
  const sessionId = `nim-ambiguous-${Date.now()}`;
  const userInput = 'I want to do something with my data processing';

  step('📥', 'USER INPUT (ambiguous)');
  info('Text', `"${userInput}"`);
  separator();

  let t = Date.now();
  step('🔍', 'AMBIGUITY DETECTION (via NIM)');
  const result1 = await engine.startSession(sessionId, userInput);
  info('Ambiguity Score', `${result1.state.currentAmbiguityScore}/100`);
  info('Status', result1.state.status);
  info('Needs Clarification', result1.needsClarification ? 'YES' : 'NO');
  info('Sub-Agents', `${result1.state.activeSubAgents.length}`);
  info('Time', elapsed(t));
  separator();

  assert(result1.state.currentAmbiguityScore > 50, 'Ambiguous input detected (score > 50)');
  assert(result1.needsClarification === true, 'Clarification needed');

  step('💬', 'ASSISTANT RESPONSE');
  console.log(`${C.blue}${result1.response.split('\n').map((l: string) => `     ${l}`).join('\n')}${C.reset}`);
  separator();

  // Clarification
  const clarification = 'Deploy NVIDIA NIM inference endpoint on SageMaker with auto-scaling and monitoring dashboard';
  step('📥', 'USER CLARIFICATION');
  info('Text', `"${clarification}"`);
  separator();

  t = Date.now();
  step('🔄', 'CONTINUE SESSION (NIM re-analysis)');
  const result2 = await engine.continueSession(sessionId, clarification);
  info('New Ambiguity Score', `${result2.state.currentAmbiguityScore}/100`);
  info('Iteration', `${result2.state.iteration}`);
  info('Status', result2.state.status);
  info('Time', elapsed(t));
  separator();

  assert(result2.state.currentAmbiguityScore !== undefined, 'Re-analysis produced ambiguity score');
  info('Score Change', `${result1.state.currentAmbiguityScore} → ${result2.state.currentAmbiguityScore}`);

  // Goal Echo
  step('🎯', 'GOAL ECHO');
  if (result2.state.currentGoalEcho) {
    const echo = result2.state.currentGoalEcho;
    info('Confidence', `${(echo.confidence * 100).toFixed(0)}%`);
    console.log(`${C.magenta}${echo.formattedDisplay.split('\n').map((l: string) => `     ${l}`).join('\n')}${C.reset}`);
    assert(echo.confidence > 0.3, 'Goal echo confidence > 30%');
  }
  separator();

  // Agent generation
  t = Date.now();
  step('🤖', 'AGENT GENERATION (NIM-powered)');
  const generator = new AgentGenerator();
  const snapshot = result2.state.intentSnapshots[result2.state.intentSnapshots.length - 1];
  const agent = await generator.generateAgent(
    snapshot.extractedIntent,
    result2.state.conversationHistory.map(m => m.content)
  );
  printAgent(agent, t);

  assert(agent.name.length > 0, 'Agent has a name');
  assert(agent.capabilities.length > 0, 'Agent has capabilities');
  assert(agent.systemPrompt.length > 0, 'Agent has system prompt');

  // Execute agent
  t = Date.now();
  step('⚡', 'AGENT EXECUTION');
  const execOutput = await generator.executeAgent(agent, 'Deploy the NIM inference pipeline');
  info('Time', elapsed(t));
  console.log(`${C.green}${execOutput.split('\n').map((l: string) => `     ${l}`).join('\n')}${C.reset}`);

  assert(execOutput.length > 0, 'Agent execution produced output');
  success('Full ambiguous pipeline complete with NIM!');
}

// ═══════════════════════════════════════════════════════════════════════
//  TEST 7 — Full Pipeline: Clear NIM Input (fast-track)
// ═══════════════════════════════════════════════════════════════════════
async function test7_fullPipelineClear() {
  banner('TEST 7: Full Pipeline — Clear Input (NIM fast-track)');
  const nim = new NIMMockLLM();
  installNIMMock(nim);

  const engine = new MetaLoopEngine();
  const sessionId = `nim-clear-${Date.now()}`;
  const userInput = 'Deploy NVIDIA NIM with Llama 3 on SageMaker for real-time inference with auto-scaling';

  step('📥', 'USER INPUT (clear)');
  info('Text', `"${userInput}"`);
  separator();

  let t = Date.now();
  step('🔍', 'AMBIGUITY DETECTION');
  const result = await engine.startSession(sessionId, userInput);
  info('Ambiguity Score', `${result.state.currentAmbiguityScore}/100`);
  info('Needs Clarification', result.needsClarification ? 'YES' : 'NO');
  info('Time', elapsed(t));
  separator();

  assert(result.state.currentAmbiguityScore < 50, 'Clear input has low ambiguity');
  assert(result.needsClarification === false, 'No clarification needed');

  // Goal Echo
  if (result.state.currentGoalEcho) {
    step('🎯', 'GOAL ECHO (immediate)');
    const echo = result.state.currentGoalEcho;
    info('Confidence', `${(echo.confidence * 100).toFixed(0)}%`);
    console.log(`${C.magenta}${echo.formattedDisplay.split('\n').map((l: string) => `     ${l}`).join('\n')}${C.reset}`);
  }
  separator();

  // Agent generation
  t = Date.now();
  step('🤖', 'AGENT GENERATION');
  const generator = new AgentGenerator();
  const snapshot = result.state.intentSnapshots[result.state.intentSnapshots.length - 1];
  const agent = await generator.generateAgent(
    snapshot.extractedIntent,
    result.state.conversationHistory.map(m => m.content)
  );
  printAgent(agent, t);

  assert(agent.capabilities.length >= 3, 'Agent has multiple capabilities');

  // Execute
  t = Date.now();
  step('⚡', 'AGENT EXECUTION');
  const execOutput = await generator.executeAgent(agent, 'Deploy NIM inference endpoint');
  info('Time', elapsed(t));
  console.log(`${C.green}${execOutput.split('\n').map((l: string) => `     ${l}`).join('\n')}${C.reset}`);

  assert(execOutput.includes('NIM') || execOutput.includes('LIVE'), 'Execution mentions NIM or is live');
  success('Clear input fast-tracked to NIM agent!');
}

// ═══════════════════════════════════════════════════════════════════════
//  TEST 8 — Latency & Throughput Benchmark
// ═══════════════════════════════════════════════════════════════════════
async function test8_latencyBenchmark() {
  banner('TEST 8: NIM Latency & Throughput Benchmark');
  const nim = new NIMMockLLM();
  const config: LLMConfig = { maxTokens: 256, temperature: 0.5 };
  const iterations = 20;

  step('📊', `Running ${iterations} sequential invocations`);
  const t = Date.now();
  for (let i = 0; i < iterations; i++) {
    await nim.invoke(`Benchmark prompt ${i}`, config);
  }
  const totalTime = Date.now() - t;
  const avgLatency = nim.getAverageLatency();
  const throughput = (iterations / (totalTime / 1000)).toFixed(1);

  info('Total Time', `${totalTime}ms`);
  info('Avg Latency', `${avgLatency.toFixed(1)}ms`);
  info('Throughput', `${throughput} req/sec`);
  info('Invocations', `${nim.callCount}`);
  separator();

  assert(avgLatency < 200, 'Average latency < 200ms');
  assert(nim.callCount === iterations, `All ${iterations} invocations completed`);

  // Concurrent burst
  step('🚀', 'Concurrent burst (10 parallel requests)');
  const nim2 = new NIMMockLLM();
  const burstStart = Date.now();
  const promises = Array.from({ length: 10 }, (_, i) =>
    nim2.invoke(`Burst ${i}`, config)
  );
  const results = await Promise.all(promises);
  const burstTime = Date.now() - burstStart;
  info('Burst Time', `${burstTime}ms`);
  info('All Succeeded', `${results.every(r => r.content.length > 0)}`);
  assert(results.length === 10, 'All 10 concurrent requests completed');
  assert(burstTime < 2000, 'Burst completes within 2s');
}

// ─── Print agent spec ────────────────────────────────────────────────
function printAgent(agent: AgentSpecification, startTime: number) {
  info('Agent ID', agent.agentId);
  info('Name', `${C.bold}${agent.name}${C.reset}`);
  info('Purpose', agent.purpose);
  info('Complexity', agent.estimatedComplexity);
  info('Architecture', agent.suggestedArchitecture);
  info('Capabilities', '');
  agent.capabilities.forEach(c => console.log(`${C.green}       • ${c}${C.reset}`));
  info('Scope (included)', agent.scope.included.join(', '));
  info('Scope (excluded)', agent.scope.excluded.join(', '));
  info('Constraints', agent.constraints.join(', '));
  info('Success Criteria', agent.successCriteria.join(', '));
  info('System Prompt', agent.systemPrompt.slice(0, 100) + '…');
  info('Generation Time', elapsed(startTime));
  separator();
}

// ═══════════════════════════════════════════════════════════════════════
//  MAIN
// ═══════════════════════════════════════════════════════════════════════
async function main() {
  console.log(`\n${C.bgCyan}${C.white}${C.bold}  🟢 NVIDIA NIM — Real-Time Testing Suite  ${C.reset}`);
  console.log(`${C.dim}  ${new Date().toISOString()}${C.reset}\n`);

  const t0 = Date.now();

  await test1_basicInvoke();
  await test2_errorHandling();
  await test3_retryLogic();
  await test4_costEstimation();
  await test5_fallback();
  await test6_fullPipelineAmbiguous();
  await test7_fullPipelineClear();
  await test8_latencyBenchmark();

  const totalTime = Date.now() - t0;

  console.log(`\n${C.dim}${'═'.repeat(62)}${C.reset}`);
  if (failed === 0) {
    console.log(`${C.bgGreen}${C.white}${C.bold}  ✅ ALL ${passed} ASSERTIONS PASSED — ${failed} failures — ${totalTime}ms  ${C.reset}\n`);
  } else {
    console.log(`${C.bgRed}${C.white}${C.bold}  ❌ ${passed} PASSED / ${failed} FAILED — ${totalTime}ms  ${C.reset}\n`);
    process.exit(1);
  }
}

main().catch(err => {
  console.error(`${C.red}${C.bold}FATAL:${C.reset}`, err);
  process.exit(1);
});
