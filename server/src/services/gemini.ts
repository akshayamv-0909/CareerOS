import type { GoogleGenAI } from '@google/genai';
import {
  clearLLMCaches,
  getLLMDiagnostics,
  markTestProviderOverride,
  personalizeCareerExplanations as centralPersonalizeCareerExplanations,
  probeActiveLLM,
} from '../ai/llm.service.js';
import { geminiProvider, sanitizeGeminiError as providerSanitizeGemini } from '../ai/providers/gemini.provider.js';
import { env } from '../config/env.js';

// Backward-compatible facade over server/src/ai/ for existing tests and diagnostics.
export function sanitizeGeminiError(err: unknown): string {
  return providerSanitizeGemini(err, env.geminiModel);
}

export function recordGeminiSuccess(latencyMs?: number) {
  geminiProvider.recordSuccess(latencyMs);
}

export function recordGeminiFailure(err: unknown) {
  geminiProvider.recordFailure(err);
}

export function clearGeminiCaches() {
  clearLLMCaches();
}

export function setGeminiTestClient(client: GoogleGenAI | null | undefined) {
  geminiProvider.setTestClient(client);
  markTestProviderOverride('gemini', client !== undefined && client !== null);
}

export function getGeminiClient(): GoogleGenAI | null {
  return geminiProvider.getClientForCompat();
}

export function getGeminiDiagnostics() {
  return getLLMDiagnostics();
}

export async function runGeminiDiagnosticProbe(forceRefresh = false) {
  return probeActiveLLM(forceRefresh);
}

export const personalizeCareerExplanations = centralPersonalizeCareerExplanations;
