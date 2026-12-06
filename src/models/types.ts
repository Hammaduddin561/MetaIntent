// Core types for MetaIntent (Ollama + NVIDIA NIM)

export type LLMBackend = 'ollama' | 'nim';
export type LogLevel = 'info' | 'warn' | 'error';

export interface LLMConfig {
  maxTokens: number;
  temperature: number;
  stopSequences?: string[];
  systemPrompt?: string;
}

export interface LLMResponse {
  content: string;
  usage: {
    inputTokens: number;
    outputTokens: number;
  };
  metadata?: Record<string, any>;
}

export interface LLMAdapter {
  invoke(prompt: string, config: LLMConfig): Promise<LLMResponse>;
  invokeWithRetry(prompt: string, config: LLMConfig, retries: number): Promise<LLMResponse>;
  estimateCost(prompt: string, config: LLMConfig): number;
}

export interface RetryConfig {
  maxAttempts: number;
  initialDelay: number;
  maxDelay: number;
  backoffMultiplier: number;
}
