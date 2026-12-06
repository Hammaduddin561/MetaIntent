// NVIDIA NIM adapter (OpenAI-compatible Chat Completions)

import { LLMAdapter, LLMConfig, LLMResponse } from '../models/types';
import {
  LLMTimeoutError,
  LLMRateLimitError,
  LLMServiceUnavailableError,
} from '../models/errors';
import { ENV } from '../models/constants';

export class NIMAdapter implements LLMAdapter {
  constructor(
    private model: string = ENV.NIM_MODEL,
    private baseUrl: string = ENV.NIM_BASE_URL,
    private apiKey: string = ENV.NVIDIA_API_KEY
  ) {}

  async invoke(prompt: string, config: LLMConfig): Promise<LLMResponse> {
    if (!this.apiKey) {
      throw new LLMServiceUnavailableError(
        'NVIDIA_API_KEY missing. Set it in .env (get one at https://build.nvidia.com/settings)'
      );
    }

    const controller = new AbortController();
    const timeoutMs = ENV.NIM_TIMEOUT_MS;
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const messages: Array<{ role: string; content: string }> = [];
      if (config.systemPrompt) {
        messages.push({ role: 'system', content: config.systemPrompt });
      }
      messages.push({ role: 'user', content: prompt });

      const url = `${this.baseUrl.replace(/\/$/, '')}/chat/completions`;
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: this.model,
          messages,
          temperature: config.temperature,
          max_tokens: config.maxTokens,
          stream: false,
          ...(config.stopSequences?.length ? { stop: config.stopSequences } : {}),
        }),
      });

      if (!response.ok) {
        const text = await response.text();
        throw this.handleHttpError(response.status, text);
      }

      const data: any = await response.json();
      let content = data.choices?.[0]?.message?.content || '';
      content = this.stripThinking(content);

      return {
        content,
        usage: {
          inputTokens: data.usage?.prompt_tokens || this.estimateTokens(prompt),
          outputTokens: data.usage?.completion_tokens || this.estimateTokens(content),
        },
        metadata: {
          modelId: this.model,
          backend: 'nim',
          id: data.id,
        },
      };
    } catch (error: any) {
      if (error.name === 'AbortError') {
        throw new LLMTimeoutError(`NIM timed out after ${timeoutMs}ms`);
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
    let lastError: Error = new Error('NIM invoke failed');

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
    return 0; // hosted NIM usage billed on NVIDIA account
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
    if (status === 401 || status === 403) {
      return new LLMServiceUnavailableError(
        'NIM auth failed. Check NVIDIA_API_KEY at https://build.nvidia.com/settings'
      );
    }
    if (status === 404) {
      return new LLMServiceUnavailableError(
        `NIM model "${this.model}" not found. Pick a model from https://build.nvidia.com`
      );
    }
    if (status === 429) {
      return new LLMRateLimitError(body || 'NIM rate limited');
    }
    if (status >= 500) {
      return new LLMServiceUnavailableError(body || `NIM HTTP ${status}`);
    }
    return new Error(`NIM error (${status}): ${body}`);
  }

  private handleError(error: any): Error {
    const message = error.message || 'Unknown NIM error';
    if (message.includes('fetch failed') || message.includes('ECONNREFUSED')) {
      return new LLMServiceUnavailableError(
        `Cannot reach NIM at ${this.baseUrl}. Check NIM_BASE_URL / network.`
      );
    }
    if (message.includes('timeout')) {
      return new LLMTimeoutError(message);
    }
    return new Error(`NIM error: ${message}`);
  }
}
