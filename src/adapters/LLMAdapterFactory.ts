// Adapter factory: local Ollama + NVIDIA NIM

import { LLMAdapter, LLMBackend } from '../models/types';
import { OllamaAdapter } from './OllamaAdapter';
import { NIMAdapter } from './NIMAdapter';
import { ENV, ModelRole, resolveModelForRole } from '../models/constants';

export class LLMAdapterFactory {
  private static ollamaByModel = new Map<string, OllamaAdapter>();
  private static nimByModel = new Map<string, NIMAdapter>();

  static getAdapter(backend: LLMBackend = ENV.PRIMARY_LLM_BACKEND, modelOverride?: string): LLMAdapter {
    if (backend === 'nim') {
      const model = modelOverride || ENV.NIM_MODEL;
      let instance = this.nimByModel.get(model);
      if (!instance) {
        instance = new NIMAdapter(model, ENV.NIM_BASE_URL, ENV.NVIDIA_API_KEY);
        this.nimByModel.set(model, instance);
      }
      return instance;
    }

    const model = modelOverride || ENV.OLLAMA_MODEL;
    let instance = this.ollamaByModel.get(model);
    if (!instance) {
      instance = new OllamaAdapter(model, ENV.OLLAMA_BASE_URL);
      this.ollamaByModel.set(model, instance);
    }
    return instance;
  }

  static getPrimaryAdapter(): LLMAdapter {
    return this.getAdapter(ENV.PRIMARY_LLM_BACKEND);
  }

  static getFallbackAdapter(): LLMAdapter {
    return this.getAdapter(ENV.FALLBACK_LLM_BACKEND, resolveModelForRole('fast', ENV.FALLBACK_LLM_BACKEND));
  }

  static getForRole(role: ModelRole, backend: LLMBackend = ENV.PRIMARY_LLM_BACKEND): LLMAdapter {
    return this.getAdapter(backend, resolveModelForRole(role, backend));
  }

  static reset(): void {
    this.ollamaByModel.clear();
    this.nimByModel.clear();
  }
}
