import { ENV } from '../models/constants';

export interface BackendHealth {
  ok: boolean;
  backend: string;
  fallback: string;
  ollama: {
    baseUrl: string;
    reachable: boolean;
    models: { fast: string; quality: string; embed: string; installed: string[] };
  };
  nim: {
    baseUrl: string;
    configured: boolean;
    models: { fast: string; quality: string; default: string };
  };
  tip: string;
}

export async function getBackendHealth(): Promise<BackendHealth> {
  let installed: string[] = [];
  let ollamaReachable = false;

  try {
    const tags = await fetch(`${ENV.OLLAMA_BASE_URL}/api/tags`);
    if (tags.ok) {
      const data: any = await tags.json();
      installed = (data.models || []).map((m: any) => m.name);
      ollamaReachable = true;
    }
  } catch {
    // offline is fine when using NIM
  }

  const nimConfigured = Boolean(ENV.NVIDIA_API_KEY);
  const backend = ENV.PRIMARY_LLM_BACKEND;

  let tip = 'Keep Ollama running for local mode.';
  if (backend === 'nim') {
    tip = nimConfigured
      ? 'Using NVIDIA NIM. Ollama is optional fallback.'
      : 'PRIMARY_LLM_BACKEND=nim but NVIDIA_API_KEY is missing.';
  } else if (!ollamaReachable) {
    tip = 'Ollama unreachable. Start with `ollama serve`, or set PRIMARY_LLM_BACKEND=nim.';
  }

  return {
    ok: backend === 'nim' ? nimConfigured : ollamaReachable,
    backend,
    fallback: ENV.FALLBACK_LLM_BACKEND,
    ollama: {
      baseUrl: ENV.OLLAMA_BASE_URL,
      reachable: ollamaReachable,
      models: {
        fast: ENV.OLLAMA_MODEL_FAST,
        quality: ENV.OLLAMA_MODEL_QUALITY,
        embed: ENV.OLLAMA_MODEL_EMBED,
        installed,
      },
    },
    nim: {
      baseUrl: ENV.NIM_BASE_URL,
      configured: nimConfigured,
      models: {
        fast: ENV.NIM_MODEL_FAST,
        quality: ENV.NIM_MODEL_QUALITY,
        default: ENV.NIM_MODEL,
      },
    },
    tip,
  };
}
