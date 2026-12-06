// Local Ollama adapter (OpenAI-compatible + native chat API)

import { LLMAdapter, LLMConfig, LLMResponse } from '../models/types';
import {
  LLMTimeoutError,
  LLMRateLimitError,
  LLMServiceUnavailableError,
} from '../models/errors';
import { ENV } from '../models/constants';

export class OllamaAdapter implements LLMAdapter {
  constructor(
    private model: string = ENV.OLLAMA_MODEL,
    private baseUrl: string = ENV.OLLAMA_BASE_URL
  ) {}

  async invoke(prompt: string, config: LLMConfig): Promise<LLMResponse> {
    const controller = new AbortController();
    const timeoutMs = ENV.OLLAMA_TIMEOUT_MS;
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const messages: Array<{ role: string; content: string }> = [];
      if (config.systemPrompt) {
        messages.push({ role: 'system', content: config.systemPrompt });
      }
      messages.push({ role: 'user', content: prompt });

      const response = await fetch(`${this.baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          model: this.model,
          messages,
          stream: false,
          // qwen3/gemma thinking models are slow — disable for interactive chat
          think: false,
          options: {
            temperature: config.temperature,
            num_predict: config.maxTokens,
            stop: config.stopSequences || [],
          },
        }),
      });

      if (!response.ok) {
        const text = await response.text();
        throw this.handleHttpError(response.status, text);
      }

      const data: any = await response.json();
      let content = data.message?.content || data.response || '';
      content = this.stripThinking(content);

      const inputTokens =
        data.prompt_eval_count || this.estimateTokens(prompt + (config.systemPrompt || ''));
      const outputTokens = data.eval_count || this.estimateTokens(content);

      return {
        content,
        usage: { inputTokens, outputTokens },
        metadata: {
          modelId: this.model,
          backend: 'ollama',
          totalDuration: data.total_duration,
        },
      };
    } catch (error: any) {
      if (error.name === 'AbortError') {
        throw new LLMTimeoutError(`Ollama timed out after ${timeoutMs}ms`);
      }
      if (
        error instanceof LLMTimeoutError ||
        error instanceof LLMRateLimitError ||
        error instanceof LLMServiceUnavailableError
      ) {
        throw error;
      }
      throw this.handleError(error);
    } finally {
      clearTimeout(timer);
    }
  }

  async invokeWithRetry(
    prompt: string,
    config: LLMConfig,
    retries: number
  ): Promise<LLMResponse> {
    let lastError: Error = new Error('Ollama invoke failed');

    for (let attempt = 1; attempt <= retries; attempt++) {
      try {
        return await this.invoke(prompt, config);
      } catch (error: any) {
        lastError = error;
        if (error.retryable === false) throw error;
        if (attempt < retries) {
          const delay = Math.min(1000 * Math.pow(2, attempt - 1), 8000);
          await new Promise((resolve) => setTimeout(resolve, delay));
        }
      }
    }

    throw lastError;
  }

  estimateCost(_prompt: string, _config: LLMConfig): number {
    return 0; // local model — free
  }

  private stripThinking(text: string): string {
    return text
      .replace(/<think>[\s\S]*?<\/think>/gi, '')
      .replace(/<thinking>[\s\S]*?<\/thinking>/gi, '')
      .trim();
  }

  private estimateTokens(text: string): number {
    return Math.ceil(text.length / 4);
  }

  private handleHttpError(status: number, body: string): Error {
    if (status === 404) {
      return new LLMServiceUnavailableError(
        `Ollama model "${this.model}" not found. Run: ollama pull ${this.model}`
      );
    }
    if (status === 429) {
      return new LLMRateLimitError(body || 'Ollama rate limited');
    }
    if (status >= 500) {
      return new LLMServiceUnavailableError(body || `Ollama HTTP ${status}`);
    }
    return new Error(`Ollama error (${status}): ${body}`);
  }

  private handleError(error: any): Error {
    const message = error.message || 'Unknown Ollama error';
    if (message.includes('fetch failed') || message.includes('ECONNREFUSED')) {
      return new LLMServiceUnavailableError(
        'Cannot reach Ollama. Is it running? Start with: ollama serve'
      );
    }
    if (message.includes('timeout')) {
      return new LLMTimeoutError(message);
    }
    return new Error(`Ollama error: ${message}`);
  }
}
