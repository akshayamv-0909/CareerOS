import { getResolvedLLMConfig } from '../config/env.js';
import type { LLMProviderId } from '../../../shared/types.js';
import type { LLMProvider } from './interfaces/llm-provider.interface.js';
import { compatibleProvider } from './providers/compatible.provider.js';
import { geminiProvider } from './providers/gemini.provider.js';
import { openaiProvider } from './providers/openai.provider.js';

const PROVIDERS: Record<LLMProviderId, LLMProvider> = {
  openai: openaiProvider,
  gemini: geminiProvider,
  compatible: compatibleProvider,
};

const activeTestProviders = new Set<LLMProviderId>();

export function markTestProviderOverride(id: LLMProviderId, active: boolean) {
  if (active) activeTestProviders.add(id);
  else activeTestProviders.delete(id);
}

export function hasTestClient(id: LLMProviderId): boolean {
  return activeTestProviders.has(id);
}

export function getProviderById(id: LLMProviderId): LLMProvider {
  return PROVIDERS[id];
}

export function getActiveLLMProvider(): {
  provider: LLMProvider;
  fallbackProvider: LLMProvider | null;
  configured: boolean;
  configError: string | null;
} {
  const cfg = getResolvedLLMConfig();

  // Preserve backward compatibility when tests inject a single provider test client without setting LLM_PROVIDER
  let selectedId = cfg.provider;
  if (!cfg.providerExplicit && !cfg.configured && !hasTestClient(cfg.provider) && activeTestProviders.size === 1) {
    selectedId = Array.from(activeTestProviders)[0];
  }

  const provider = PROVIDERS[selectedId];
  const fallbackProvider = cfg.fallbackProvider ? PROVIDERS[cfg.fallbackProvider] : null;
  return {
    provider,
    fallbackProvider,
    configured: cfg.configured || hasTestClient(selectedId),
    configError: hasTestClient(selectedId) ? null : cfg.configError,
  };
}

export function clearAllLLMStates() {
  openaiProvider.clearState();
  geminiProvider.clearState();
  compatibleProvider.clearState();
}
