import crypto from 'crypto';
import type {
  AgentContextPayload,
  AssessmentRecord,
  CareerRecommendation,
  LLMProviderId,
} from '../../../shared/types.js';
import type {
  LLMDiagnostics,
  LLMMessage,
  LLMProbeResult,
  LLMProvider,
  LLMToolCall,
  LLMToolResult,
} from './interfaces/llm-provider.interface.js';
import {
  clearAllLLMStates,
  getActiveLLMProvider,
  getProviderById,
  hasTestClient,
  markTestProviderOverride,
} from './llm.factory.js';
import {
  buildCareerCompanionSystemInstruction,
  buildCareerExplanationPrompt,
  CAREER_EXPLANATION_JSON_SCHEMA,
} from './prompt-registry.js';
import { CAREEROS_TOOL_REGISTRY } from './tool-registry.js';

const EXPLANATION_CACHE_TTL_MS = 5 * 60_000;
const explanationCache = new Map<
  string,
  { expiresAt: number; provider: LLMProviderId; map: Record<string, string> }
>();

export function clearLLMCaches() {
  explanationCache.clear();
  clearAllLLMStates();
}

export function getLLMDiagnostics(): LLMDiagnostics {
  const { provider, configError } = getActiveLLMProvider();
  const diag = provider.getDiagnostics();
  return {
    ...diag,
    lastError: configError || diag.lastError,
  };
}

export async function probeActiveLLM(forceRefresh = false): Promise<LLMProbeResult> {
  const { provider, configured, configError } = getActiveLLMProvider();
  if (!configured && configError) {
    // Allow test-client overrides even when env var key is empty in vitest
    const diag = provider.getDiagnostics();
    if (!diag.configured && !hasTestClient(provider.id)) {
      return {
        provider: provider.id,
        connected: false,
        operational: false,
        model: provider.getModel(),
        latencyMs: null,
        checkedAt: new Date().toISOString(),
        sampleReply: null,
        endpointMode: diag.endpointMode,
        error: configError,
      };
    }
  }
  return provider.probe(forceRefresh);
}

export { markTestProviderOverride };

function isProviderReady(provider: LLMProvider): boolean {
  return provider.isConfigured() || hasTestClient(provider.id);
}

export interface ToolLoopOutcome {
  ok: boolean;
  reply: string;
  toolsUsed: string[];
  providerUsed: LLMProviderId | null;
  modelUsed: string | null;
  fallbackProviderUsed: boolean;
  error: string | null;
}

export async function runToolAugmentedChat(params: {
  userMessage: string;
  historyMessages: LLMMessage[];
  context: AgentContextPayload;
  executeTool: (call: LLMToolCall) => Promise<unknown>;
  maxSteps?: number;
}): Promise<ToolLoopOutcome> {
  const { provider, fallbackProvider, configError } = getActiveLLMProvider();
  const systemInstruction = buildCareerCompanionSystemInstruction(params.context);
  const maxSteps = params.maxSteps ?? 4;

  const tryWithProvider = async (target: LLMProvider): Promise<ToolLoopOutcome> => {
    const messages: LLMMessage[] = [
      ...params.historyMessages,
      { role: 'user', text: params.userMessage },
    ];
    const toolsUsed: string[] = [];
    let finalText = '';
    let lastModel = target.getModel();

    for (let step = 0; step < maxSteps; step++) {
      const response = await target.generate({
        systemInstruction,
        messages,
        tools: CAREEROS_TOOL_REGISTRY,
      });
      lastModel = response.model;

      if (!response.toolCalls || response.toolCalls.length === 0) {
        finalText = response.text || 'I reviewed your CareerOS profile and dataset records.';
        break;
      }

      const toolResults: LLMToolResult[] = [];
      for (const call of response.toolCalls) {
        toolsUsed.push(call.name);
        const output = await params.executeTool(call);
        toolResults.push({
          callId: call.callId,
          name: call.name,
          output,
        });
      }

      messages.push({
        role: 'tool_round',
        toolCalls: response.toolCalls,
        toolResults,
        rawModelParts: response.rawModelParts,
      });
    }

    if (!finalText) {
      return {
        ok: false,
        reply: '',
        toolsUsed,
        providerUsed: null,
        modelUsed: lastModel,
        fallbackProviderUsed: false,
        error: `${target.id.toUpperCase()} completed tool loop without producing a response message.`,
      };
    }

    return {
      ok: true,
      reply: finalText,
      toolsUsed,
      providerUsed: target.id,
      modelUsed: lastModel,
      fallbackProviderUsed: false,
      error: null,
    };
  };

  if (!isProviderReady(provider)) {
    return {
      ok: false,
      reply: '',
      toolsUsed: [],
      providerUsed: null,
      modelUsed: provider.getModel(),
      fallbackProviderUsed: false,
      error: configError,
    };
  }

  try {
    return await tryWithProvider(provider);
  } catch (primaryErr) {
    const primarySanitized = provider.sanitizeError(primaryErr);
    if (
      fallbackProvider &&
      fallbackProvider.id !== provider.id &&
      isProviderReady(fallbackProvider) &&
      fallbackProvider.capabilities.toolCalling
    ) {
      try {
        const fbResult = await tryWithProvider(fallbackProvider);
        if (fbResult.ok) {
          return {
            ...fbResult,
            fallbackProviderUsed: true,
            reply: `[Generated via explicit fallback provider: ${fallbackProvider.id} (${fbResult.modelUsed}) after ${provider.id} error: ${primarySanitized}]\n\n${fbResult.reply}`,
          };
        }
      } catch (fbErr) {
        const fbSanitized = fallbackProvider.sanitizeError(fbErr);
        return {
          ok: false,
          reply: '',
          toolsUsed: [],
          providerUsed: null,
          modelUsed: provider.getModel(),
          fallbackProviderUsed: false,
          error: `${primarySanitized} | Fallback (${fallbackProvider.id}) failed: ${fbSanitized}`,
        };
      }
    }

    return {
      ok: false,
      reply: '',
      toolsUsed: [],
      providerUsed: null,
      modelUsed: provider.getModel(),
      fallbackProviderUsed: false,
      error: primarySanitized,
    };
  }
}

export async function personalizeCareerExplanations(
  answers: AssessmentRecord['answers'],
  candidates: CareerRecommendation[]
): Promise<{
  recommendations: CareerRecommendation[];
  usedGemini: boolean;
  usedAI: boolean;
  provider: LLMProviderId | 'rule_engine';
}> {
  const { provider, fallbackProvider } = getActiveLLMProvider();

  const tryStructuredWith = async (target: LLMProvider) => {
    const prompt = buildCareerExplanationPrompt(answers, candidates);
    const res = await target.generateStructuredJson<{
      explanations?: { career_id?: unknown; explanation?: unknown }[];
    }>({
      prompt,
      schemaName: 'career_explanations',
      schemaDescription: 'Personalized 2-sentence explanations for matched career paths.',
      schema: CAREER_EXPLANATION_JSON_SCHEMA,
    });
    return res;
  };

  if (!isProviderReady(provider)) {
    return {
      recommendations: candidates,
      usedGemini: false,
      usedAI: false,
      provider: 'rule_engine',
    };
  }

  const cacheKey = crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        provider: provider.id,
        answers,
        ids: candidates.map((c) => [c.career_id, c.compatibility_pct]),
      })
    )
    .digest('hex');

  const cached = explanationCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) {
    return {
      usedGemini: true,
      usedAI: true,
      provider: cached.provider,
      recommendations: candidates.map((c) =>
        cached.map[c.career_id]
          ? { ...c, explanation: cached.map[c.career_id], generated_by: cached.provider }
          : c
      ),
    };
  }

  const executeAndExtract = async (target: LLMProvider) => {
    const res = await tryStructuredWith(target);
    const explanations = res.data?.explanations;
    if (!Array.isArray(explanations) || explanations.length === 0) {
      throw new Error(`${target.id} returned empty explanations array.`);
    }
    const cleanMap: Record<string, string> = {};
    for (const item of explanations) {
      if (
        item &&
        typeof item.career_id === 'string' &&
        typeof item.explanation === 'string' &&
        item.explanation.trim().length > 5
      ) {
        cleanMap[item.career_id] = item.explanation.trim();
      }
    }
    if (Object.keys(cleanMap).length === 0) {
      throw new Error(`${target.id} explanations response contained no valid entries.`);
    }
    return { cleanMap, usedProvider: res.provider };
  };

  try {
    const { cleanMap, usedProvider } = await executeAndExtract(provider);
    if (explanationCache.size >= 100) explanationCache.clear();
    explanationCache.set(cacheKey, {
      expiresAt: Date.now() + EXPLANATION_CACHE_TTL_MS,
      provider: usedProvider,
      map: cleanMap,
    });
    return {
      usedGemini: true,
      usedAI: true,
      provider: usedProvider,
      recommendations: candidates.map((c) =>
        cleanMap[c.career_id]
          ? { ...c, explanation: cleanMap[c.career_id], generated_by: usedProvider }
          : c
      ),
    };
  } catch (err) {
    console.warn(`LLM (${provider.id}) career explanation fallback:`, provider.sanitizeError(err));
    if (fallbackProvider && isProviderReady(fallbackProvider)) {
      try {
        const { cleanMap, usedProvider } = await executeAndExtract(fallbackProvider);
        return {
          usedGemini: true,
          usedAI: true,
          provider: usedProvider,
          recommendations: candidates.map((c) =>
            cleanMap[c.career_id]
              ? { ...c, explanation: cleanMap[c.career_id], generated_by: usedProvider }
              : c
          ),
        };
      } catch (fbErr) {
        console.warn(
          `Fallback LLM (${fallbackProvider.id}) career explanation failed:`,
          fallbackProvider.sanitizeError(fbErr)
        );
      }
    }
    return {
      recommendations: candidates,
      usedGemini: false,
      usedAI: false,
      provider: 'rule_engine',
    };
  }
}

export { getProviderById };
