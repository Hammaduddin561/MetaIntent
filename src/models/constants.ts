// MetaIntent configuration — Ollama (local) + NVIDIA NIM (hosted)

import 'dotenv/config';
import { LLMBackend, RetryConfig } from './types';

export type ModelRole = 'fast' | 'quality' | 'embed';

function asBackend(value: string | undefined, fallback: LLMBackend): LLMBackend {
  if (value === 'nim' || value === 'ollama') return value;
  return fallback;
}

/** Max user clarify turns before MetaIntent locks intent and moves to plan */
export const MAX_CLARIFY_ROUNDS = Number(process.env.MAX_CLARIFY_ROUNDS || 2);

export const ENV = {
  PORT: Number(process.env.PORT || 8787),

  // Where project packs are written (MCP bootstrap / API bootstrap)
  WORKSPACE_ROOT: process.env.METAINTENT_WORKSPACE || process.cwd(),

  // Local Ollama
  OLLAMA_BASE_URL: process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434',
  OLLAMA_MODEL: process.env.OLLAMA_MODEL || 'qwen2.5-coder:3b',
  OLLAMA_MODEL_FAST: process.env.OLLAMA_MODEL_FAST || 'qwen2.5-coder:3b',
  OLLAMA_MODEL_QUALITY: process.env.OLLAMA_MODEL_QUALITY || 'qwen2.5-coder:7b',
  OLLAMA_MODEL_EMBED: process.env.OLLAMA_MODEL_EMBED || 'nomic-embed-text:latest',
  OLLAMA_TIMEOUT_MS: Number(process.env.OLLAMA_TIMEOUT_MS || 60000),

  // NVIDIA NIM (OpenAI-compatible)
  NVIDIA_API_KEY: process.env.NVIDIA_API_KEY || '',
  NIM_BASE_URL: process.env.NIM_BASE_URL || 'https://integrate.api.nvidia.com/v1',
  NIM_MODEL: process.env.NIM_MODEL || 'meta/llama-3.1-8b-instruct',
  NIM_MODEL_FAST: process.env.NIM_MODEL_FAST || 'meta/llama-3.1-8b-instruct',
  NIM_MODEL_QUALITY:
    process.env.NIM_MODEL_QUALITY || 'meta/llama-3.1-70b-instruct',
  NIM_TIMEOUT_MS: Number(process.env.NIM_TIMEOUT_MS || 90000),

  PRIMARY_LLM_BACKEND: asBackend(process.env.PRIMARY_LLM_BACKEND, 'ollama'),
  FALLBACK_LLM_BACKEND: asBackend(process.env.FALLBACK_LLM_BACKEND, 'ollama'),
};

export function resolveModelForRole(
  role: ModelRole = 'fast',
  backend: LLMBackend = ENV.PRIMARY_LLM_BACKEND
): string {
  if (backend === 'nim') {
    switch (role) {
      case 'quality':
        return ENV.NIM_MODEL_QUALITY;
      case 'embed':
        // NIM catalog is chat-first; reuse fast model if someone asks embed
        return ENV.NIM_MODEL_FAST;
      case 'fast':
      default:
        return ENV.NIM_MODEL_FAST || ENV.NIM_MODEL;
    }
  }

  switch (role) {
    case 'quality':
      return ENV.OLLAMA_MODEL_QUALITY;
    case 'embed':
      return ENV.OLLAMA_MODEL_EMBED;
    case 'fast':
    default:
      return ENV.OLLAMA_MODEL_FAST || ENV.OLLAMA_MODEL;
  }
}

export const DEFAULT_RETRY_CONFIG: RetryConfig = {
  maxAttempts: 2,
  initialDelay: 500,
  maxDelay: 4000,
  backoffMultiplier: 2,
};

export const DEFAULT_LLM_CONFIG = {
  maxTokens: 768,
  temperature: 0.7,
};
