import { askLLM, extractJsonObject } from '../utils/llm';

export interface AmbiguitySignals {
  hedgingLanguage: string[];
  contradictions: string[];
  emotionalMarkers: Array<{
    type: 'frustration' | 'excitement' | 'confusion' | 'anxiety' | 'neutral';
    confidence: number;
    evidence: string;
  }>;
  vagueTerms: string[];
  multipleTopics: string[];
}

export interface AmbiguityAnalysis {
  score: number; // 0-100
  signals: AmbiguitySignals;
  recommendedStrategy: 'scope' | 'constraints' | 'outcomes' | 'emotions' | 'multi';
  reasoning: string;
}

export class AmbiguityDetector {
  async analyze(userInput: string, conversationHistory: string[] = []): Promise<AmbiguityAnalysis> {
    // Fast path: heuristics first so UI stays responsive
    const heuristic = this.createDefaultAnalysis(userInput);

    // Skip LLM on first short clear inputs; use it when conversation exists or input is vague
    const shouldUseLLM = conversationHistory.length > 0 || heuristic.score >= 40;
    if (!shouldUseLLM) {
      return heuristic;
    }

    const prompt = this.buildAnalysisPrompt(userInput, conversationHistory);

    try {
      console.log('🤖 Using local Ollama for ambiguity detection');
      const text = await askLLM(prompt, { maxTokens: 500, temperature: 0.3, role: 'fast' });
      const parsed = extractJsonObject(text);
      if (parsed) {
        return {
          score: Math.min(100, Math.max(0, parsed.score || heuristic.score)),
          signals: parsed.signals || heuristic.signals,
          recommendedStrategy: parsed.recommendedStrategy || heuristic.recommendedStrategy,
          reasoning: parsed.reasoning || heuristic.reasoning,
        };
      }
    } catch (error) {
      console.error('⚠️ Local LLM failed, using heuristic fallback:', error);
    }

    return heuristic;
  }

  private buildAnalysisPrompt(userInput: string, history: string[]): string {
    return `You are an expert at detecting ambiguity in human communication. Analyze the following user input for vagueness, contradictions, and emotional markers.

User Input: "${userInput}"

${history.length > 0 ? `Previous Context:\n${history.join('\n')}\n` : ''}

Analyze and return a JSON response with:
{
  "score": <0-100, where 100 is extremely ambiguous>,
  "signals": {
    "hedgingLanguage": [<words like "maybe", "kind of", "sort of", "I think">],
    "contradictions": [<conflicting statements>],
    "emotionalMarkers": [
      {
        "type": <"frustration"|"excitement"|"confusion"|"anxiety"|"neutral">,
        "confidence": <0-1>,
        "evidence": <quote from input>
      }
    ],
    "vagueTerms": [<words like "stuff", "things", "something">],
    "multipleTopics": [<distinct topics mentioned>]
  },
  "recommendedStrategy": <"scope"|"constraints"|"outcomes"|"emotions"|"multi">,
  "reasoning": <brief explanation of the ambiguity>
}

Focus on:
1. Hedging language that indicates uncertainty
2. Contradictory statements or goals
3. Emotional undertones (frustration, excitement, confusion)
4. Vague or undefined terms
5. Multiple unrelated topics

Return ONLY valid JSON.`;
  }

  private createDefaultAnalysis(input: string): AmbiguityAnalysis {
    const score = this.calculateSimpleAmbiguityScore(input);
    return {
      score,
      signals: this.detectSimpleSignals(input),
      recommendedStrategy: score > 70 ? 'multi' : 'scope',
      reasoning: 'Fallback analysis based on simple heuristics',
    };
  }

  private calculateSimpleAmbiguityScore(input: string): number {
    let score = 0;
    const lower = input.toLowerCase();
    const words = input.split(' ');

    const hedgingWords = ['maybe', 'perhaps', 'kind of', 'sort of', 'i think', 'not sure', 'possibly', 'might', 'could'];
    hedgingWords.forEach((word) => {
      if (lower.includes(word)) score += 20;
    });

    const vagueWords = ['stuff', 'things', 'something', 'whatever', 'anything', 'somehow'];
    vagueWords.forEach((word) => {
      if (lower.includes(word)) score += 25;
    });

    const uncertainPhrases = ["don't know", 'not sure', 'unclear', 'confused', 'unsure'];
    uncertainPhrases.forEach((phrase) => {
      if (lower.includes(phrase)) score += 30;
    });

    if (input.includes('?')) score += 15;
    if (words.length < 5) score += 30;

    const hasNumbers = /\d/.test(input);
    const hasCapitalizedWords = /[A-Z][a-z]+/.test(input);
    if (!hasNumbers && !hasCapitalizedWords && words.length < 10) {
      score += 20;
    }

    const genericActions = ['build', 'make', 'create', 'do', 'help', 'work'];
    const hasGenericAction = genericActions.some((action) => lower.includes(action));
    const hasSpecificDetails = words.length > 8 || hasNumbers || lower.includes('for') || lower.includes('with');
    if (hasGenericAction && !hasSpecificDetails) {
      score += 25;
    }

    return Math.min(100, score);
  }

  private detectSimpleSignals(input: string): AmbiguitySignals {
    const lower = input.toLowerCase();
    const signals: AmbiguitySignals = {
      hedgingLanguage: [],
      contradictions: [],
      emotionalMarkers: [],
      vagueTerms: [],
      multipleTopics: [],
    };

    ['maybe', 'perhaps', 'kind of', 'sort of', 'i think', 'not sure'].forEach((word) => {
      if (lower.includes(word)) signals.hedgingLanguage.push(word);
    });

    ['stuff', 'things', 'something', 'whatever'].forEach((word) => {
      if (lower.includes(word)) signals.vagueTerms.push(word);
    });

    if (lower.includes('frustrated') || lower.includes('annoying')) {
      signals.emotionalMarkers.push({
        type: 'frustration',
        confidence: 0.7,
        evidence: 'frustrated/annoying language detected',
      });
    }
    if (lower.includes('excited') || lower.includes('amazing')) {
      signals.emotionalMarkers.push({
        type: 'excitement',
        confidence: 0.7,
        evidence: 'excited/positive language detected',
      });
    }
    if (lower.includes('confused') || lower.includes('not sure')) {
      signals.emotionalMarkers.push({
        type: 'confusion',
        confidence: 0.8,
        evidence: 'confusion indicators detected',
      });
    }

    return signals;
  }

}
