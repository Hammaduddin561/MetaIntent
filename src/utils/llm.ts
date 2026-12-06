// Shared LLM helper — primary backend with optional fallback

import { LLMAdapterFactory } from '../adapters/LLMAdapterFactory';
import { DEFAULT_LLM_CONFIG, ENV, ModelRole, resolveModelForRole } from '../models/constants';
import { LLMConfig } from '../models/types';

export async function askLLM(
  prompt: string,
  options: Partial<LLMConfig> & { role?: ModelRole } = {}
): Promise<string> {
  const role: ModelRole = options.role || 'fast';
  const config: LLMConfig = {
    maxTokens: options.maxTokens ?? DEFAULT_LLM_CONFIG.maxTokens,
    temperature: options.temperature ?? DEFAULT_LLM_CONFIG.temperature,
    systemPrompt: options.systemPrompt,
    stopSequences: options.stopSequences,
  };

  const primary = ENV.PRIMARY_LLM_BACKEND;
  const fallback = ENV.FALLBACK_LLM_BACKEND;

  try {
    const adapter = LLMAdapterFactory.getForRole(role, primary);
    console.error(`🧠 LLM backend=${primary} role=${role} model=${resolveModelForRole(role, primary)}`);
    const response = await adapter.invokeWithRetry(prompt, config, 2);
    return response.content.trim();
  } catch (error) {
    if (fallback && fallback !== primary) {
      console.error(
        `⚠️ Primary ${primary} failed, trying fallback ${fallback}:`,
        error instanceof Error ? error.message : error
      );
      const adapter = LLMAdapterFactory.getForRole(role, fallback);
      console.error(
        `🧠 LLM backend=${fallback} role=${role} model=${resolveModelForRole(role, fallback)}`
      );
      const response = await adapter.invokeWithRetry(prompt, config, 2);
      return response.content.trim();
    }
    throw error;
  }
}

export function extractJsonObject(text: string): any | null {
  if (!text) return null;

  let cleaned = text
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/```json\s*/gi, '')
    .replace(/```/g, '')
    .trim();

  const match = cleaned.match(/\{[\s\S]*\}/);
  if (!match) return null;

  const candidates = [match[0], softFixJson(match[0])];
  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate);
    } catch {
      // try next
    }
  }
  return null;
}

/** Fix common local-model JSON issues: trailing commas, smart quotes */
function softFixJson(raw: string): string {
  return raw
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/,\s*([}\]])/g, '$1');
}

export function extractJsonArray(text: string): any[] | null {
  const cleaned = text
    .replace(/```json\s*/gi, '')
    .replace(/```/g, '')
    .trim();
  const match = cleaned.match(/\[[\s\S]*\]/);
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[0]);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}
