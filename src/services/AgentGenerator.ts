import { ExtractedIntent } from './IntentSnapshot';
import { v4 as uuidv4 } from 'uuid';
import { askLLM, extractJsonObject } from '../utils/llm';

export interface AgentSpecification {
  agentId: string;
  name: string;
  purpose: string;
  capabilities: string[];
  scope: {
    included: string[];
    excluded: string[];
  };
  constraints: string[];
  successCriteria: string[];
  estimatedComplexity: 'simple' | 'moderate' | 'complex';
  suggestedArchitecture: 'single' | 'multi-agent';
  components?: AgentSpecification[];
  systemPrompt: string;
  /** Richer fields — make output feel like a real build plan */
  techStack?: string[];
  roadmap?: string[];
  deliverables?: string[];
  risks?: string[];
  firstTasks?: string[];
  starterOutline?: string;
}

export class AgentGenerator {
  async generateAgent(
    extractedIntent: ExtractedIntent,
    conversationHistory: string[]
  ): Promise<AgentSpecification> {
    const prompt = this.buildGenerationPrompt(extractedIntent, conversationHistory);

    try {
      console.log('🤖 Using local Ollama for rich agent generation');
      const text = await askLLM(prompt, {
        maxTokens: 2200,
        temperature: 0.45,
        role: 'quality',
      });
      const parsed = extractJsonObject(text);
      if (parsed && (parsed.name || parsed.purpose || parsed.roadmap)) {
        return this.parseAgentSpec(parsed, extractedIntent);
      }
      console.warn('Agent JSON parse missed; using smart fallback. Raw preview:', text.slice(0, 240));
    } catch (error) {
      console.error('Failed to generate agent:', error);
    }

    return this.createFallbackAgent(extractedIntent);
  }

  private buildGenerationPrompt(intent: ExtractedIntent, history: string[]): string {
    return `You are a senior product + AI architect. Turn the user's clarified intent into a PRACTICAL agent blueprint that a builder can use immediately — not vague fluff.

**User intent:**
- Goal: ${intent.goal || 'Not specified'}
- Scope: ${intent.scope || 'Not specified'}
- Constraints: ${intent.constraints?.join('; ') || 'None'}
- Success criteria: ${intent.successCriteria?.join('; ') || 'None'}
- Emotional context: ${intent.emotionalContext || 'None'}

**Recent conversation:**
${history.slice(-8).join('\n') || '(none)'}

Return ONLY valid JSON with this shape:
{
  "name": "short product/agent name",
  "purpose": "one clear sentence",
  "capabilities": ["specific capability 1", "specific capability 2", "..."],
  "scope": {
    "included": ["what it MUST handle"],
    "excluded": ["what it must NOT handle"]
  },
  "constraints": ["real constraints"],
  "successCriteria": ["measurable outcomes"],
  "estimatedComplexity": "simple|moderate|complex",
  "suggestedArchitecture": "single|multi-agent",
  "techStack": ["concrete tools/libraries/platforms"],
  "roadmap": ["phase 1: ...", "phase 2: ...", "phase 3: ..."],
  "deliverables": ["concrete outputs the agent/system produces"],
  "risks": ["likely risks + how to mitigate"],
  "firstTasks": ["first actionable task", "second task", "third task"],
  "starterOutline": "a short markdown outline (features, screens/modules, data model) the user can start building from",
  "systemPrompt": "detailed system prompt so another LLM can ACT as this agent"
}

Rules:
- Be concrete and domain-specific to the user's goal
- Prefer actionable steps over buzzwords
- techStack must fit the goal (web/mobile/data/etc.)
- roadmap: 3–5 phases max
- firstTasks: 3–6 tasks someone can do THIS WEEK
- starterOutline: useful structure, not empty headings
- systemPrompt: role, tools, process, output format, refusal boundaries`;
  }

  private parseAgentSpec(parsed: any, intent: ExtractedIntent): AgentSpecification {
    try {
      return {
        agentId: uuidv4(),
        name: parsed.name || 'Custom Agent',
        purpose: parsed.purpose || intent.goal || 'Assist user with their goal',
        capabilities: asStringArray(parsed.capabilities),
        scope: {
          included: asStringArray(parsed.scope?.included) || [intent.scope || 'User-defined scope'],
          excluded: asStringArray(parsed.scope?.excluded),
        },
        constraints: asStringArray(parsed.constraints) || intent.constraints || [],
        successCriteria:
          asStringArray(parsed.successCriteria) ||
          intent.successCriteria ||
          ['Goal completed successfully'],
        estimatedComplexity: parsed.estimatedComplexity || 'moderate',
        suggestedArchitecture: parsed.suggestedArchitecture || 'single',
        systemPrompt: parsed.systemPrompt || this.generateDefaultSystemPrompt(intent),
        techStack: asStringArray(parsed.techStack),
        roadmap: asStringArray(parsed.roadmap),
        deliverables: asStringArray(parsed.deliverables),
        risks: asStringArray(parsed.risks),
        firstTasks: asStringArray(parsed.firstTasks),
        starterOutline:
          typeof parsed.starterOutline === 'string' ? parsed.starterOutline.trim() : undefined,
      };
    } catch (error) {
      console.error('Failed to parse agent spec:', error);
    }

    return this.createFallbackAgent(intent);
  }

  private createFallbackAgent(intent: ExtractedIntent): AgentSpecification {
    const goal = intent.goal || 'user-defined task';
    const lower = goal.toLowerCase();
    const isFinance = /finance|budget|expense|money|tracker/.test(lower);
    const isStudy = /study|exam|learn|course|planner/.test(lower);
    const isAgent = /agent|bot|automat/.test(lower);

    const name = isFinance
      ? 'CampusFinance Builder'
      : isStudy
        ? 'StudyPlan Architect'
        : isAgent
          ? 'Workflow Agent Designer'
          : 'Delivery Architect';

    const techStack = isFinance
      ? ['React/Next.js', 'SQLite or Supabase', 'Chart.js', 'PWA']
      : isStudy
        ? ['Next.js', 'Calendar API', 'Local storage / Supabase']
        : isAgent
          ? ['TypeScript', 'Ollama/local LLM', 'Job queue']
          : ['TypeScript', 'Web app', 'Simple database'];

    return {
      agentId: uuidv4(),
      name,
      purpose: `Help the user ship: ${goal}`,
      capabilities: [
        'Turn the goal into an MVP feature cut',
        'Propose a concrete tech stack',
        'Produce a phased roadmap + this-week tasks',
        'Draft architecture / data model outline',
        'Flag risks before building the wrong thing',
      ],
      scope: {
        included: [intent.scope || goal, 'Planning, architecture, and first execution steps'],
        excluded: ['Unrelated domains', 'Full production ops without requirements'],
      },
      constraints: intent.constraints?.length
        ? intent.constraints
        : ['Stay practical', 'Prefer shippable increments'],
      successCriteria: intent.successCriteria?.length
        ? intent.successCriteria
        : ['Clear MVP definition', 'Actionable first-week tasks', 'User can start building today'],
      estimatedComplexity: 'moderate',
      suggestedArchitecture: isAgent ? 'multi-agent' : 'single',
      techStack,
      roadmap: [
        'Phase 1: Lock MVP scope + user flow',
        'Phase 2: Data model + architecture sketch',
        'Phase 3: Build one vertical slice end-to-end',
        'Phase 4: Polish, test, and iterate with feedback',
      ],
      deliverables: [
        'MVP feature list',
        'Architecture + data model outline',
        'Week-1 task backlog',
        'Risks & assumptions list',
      ],
      risks: [
        'Scope creep — freeze v1 features before coding',
        'Overbuilding UI before validating core flow',
      ],
      firstTasks: [
        `Write a 10-line problem statement for: ${goal.slice(0, 80)}`,
        'List must-have vs later features (max 5 must-haves)',
        'Sketch the primary user flow (3–6 steps)',
        `Create project scaffold with: ${techStack[0]}`,
      ],
      starterOutline: `# ${name}\n\n## Goal\n${goal}\n\n## MVP\n- Core user flow\n- Essential data entities\n- Minimal UI for the happy path\n\n## Data (draft)\n- User\n- Primary records related to the goal\n\n## Week 1\n- Scaffold app\n- Implement happy-path create/read\n- Simple dashboard or summary view`,
      systemPrompt: this.generateDefaultSystemPrompt(intent),
    };
  }

  private generateDefaultSystemPrompt(intent: ExtractedIntent): string {
    return `You are MetaIntent Delivery Agent for: ${intent.goal || 'the user goal'}.

Scope: ${intent.scope || 'Stay within the clarified goal'}
Constraints:
${(intent.constraints || ['Be practical']).map((c) => `- ${c}`).join('\n')}
Success criteria:
${(intent.successCriteria || ['Useful, actionable output']).map((c) => `- ${c}`).join('\n')}

When asked to execute:
1. Restate the goal briefly
2. Give a concrete plan (steps)
3. Produce the requested artifact (checklist, architecture, copy, code sketch, etc.)
4. End with immediate next actions

Prefer specifics over generalities. If info is missing, make a reasonable assumption and state it.`;
  }

  formatSpecificationForDisplay(spec: AgentSpecification): string {
    let display = `🤖 **${spec.name}**\n\n`;
    display += `**Purpose:** ${spec.purpose}\n\n`;

    if (spec.techStack?.length) {
      display += `**Tech stack:** ${spec.techStack.join(' · ')}\n\n`;
    }

    display += `**Capabilities:**\n`;
    spec.capabilities.forEach((cap) => {
      display += `  ✓ ${cap}\n`;
    });
    display += '\n';

    if (spec.roadmap?.length) {
      display += `**Roadmap:**\n`;
      spec.roadmap.forEach((step, i) => {
        display += `  ${i + 1}. ${step}\n`;
      });
      display += '\n';
    }

    if (spec.firstTasks?.length) {
      display += `**Do this week:**\n`;
      spec.firstTasks.forEach((task) => {
        display += `  ☐ ${task}\n`;
      });
      display += '\n';
    }

    if (spec.deliverables?.length) {
      display += `**Deliverables:**\n`;
      spec.deliverables.forEach((d) => {
        display += `  • ${d}\n`;
      });
      display += '\n';
    }

    if (spec.starterOutline) {
      display += `**Starter outline:**\n${spec.starterOutline}\n\n`;
    }

    display += `**Complexity:** ${spec.estimatedComplexity} · **Architecture:** ${spec.suggestedArchitecture}\n`;
    return display;
  }

  async executeAgent(spec: AgentSpecification, userTask: string): Promise<string> {
    const system = `${spec.systemPrompt}

You are executing as agent "${spec.name}".
Purpose: ${spec.purpose}
Tech stack hints: ${(spec.techStack || []).join(', ') || 'choose sensible defaults'}
Known first tasks: ${(spec.firstTasks || []).join('; ') || 'n/a'}

Output format:
## Goal restatement
## Concrete plan
## Deliverable
## Next actions (3 bullets)
Be specific and useful. Avoid filler.`;

    try {
      console.log('🤖 Executing agent with quality model');
      return await askLLM(
        `Execute this task for the user:\n\n${userTask}\n\nProduce a complete, practical deliverable — not a vague summary.`,
        {
          maxTokens: 2000,
          temperature: 0.55,
          systemPrompt: system,
          role: 'quality',
        }
      );
    } catch (error) {
      console.error('Agent execution failed, using offline deliverable:', error);
      return this.offlineExecute(spec, userTask);
    }
  }

  /** Offline deliverable so bootstrap still ships value if LLM is down */
  private offlineExecute(spec: AgentSpecification, userTask: string): string {
    const tasks = (spec.firstTasks || []).map((t, i) => `${i + 1}. ${t}`).join('\n');
    return `## Goal restatement
${spec.purpose}

## Concrete plan
Task requested: ${userTask}

Suggested stack: ${(spec.techStack || []).join(', ') || 'decide in week 1'}
Architecture: ${spec.suggestedArchitecture}

Roadmap:
${(spec.roadmap || []).map((r, i) => `${i + 1}. ${r}`).join('\n')}

## Deliverable
### Week-1 checklist
${tasks || '1. Lock MVP\n2. Scaffold\n3. Ship happy path'}

### Starter outline
${spec.starterOutline || 'See agent.md'}

## Next actions
- Freeze must-have features (max 5)
- Create repo scaffold with ${(spec.techStack || ['your stack'])[0]}
- Implement one vertical slice that proves success criteria: ${(spec.successCriteria || ['demo works'])[0]}

_Note: offline fallback — start Ollama or set NIM for richer execute output._`;
  }
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((v) => String(v).trim()).filter(Boolean);
}
