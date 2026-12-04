import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type { LLMProviderId, ServiceStatus } from '../../../shared/types.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
for (const candidate of [
  path.resolve(process.cwd(), '.env'),
  path.resolve(__dirname, '../../../.env'),
  path.resolve(__dirname, '../../../../../.env'),
  '/etc/secrets/.env',
]) {
  if (fs.existsSync(candidate)) {
    dotenv.config({ path: candidate });
  }
}

export function cleanEnvValue(value: string | undefined): string {
  return (value || '').trim().replace(/^(['"])([\s\S]*)\1$/, '$2').trim();
}

export function cleanApiKey(value: string | undefined, varName = 'API_KEY'): string {
  const cleaned = cleanEnvValue(value);
  const pattern = new RegExp(`^(?:${varName}|LLM_API_KEY)\\s*=\\s*`, 'i');
  return cleaned.replace(pattern, '').trim().replace(/^(['"])([\s\S]*)\1$/, '$2').trim();
}

export function cleanGeminiApiKey(value: string | undefined): string {
  return cleanApiKey(value, 'GEMINI_API_KEY');
}

export function parseFirebasePrivateKey(value: string | undefined): string {
  if (!value) return '';
  let cleaned = value.trim().replace(/,\s*$/, '').trim();
  cleaned = cleaned.replace(/^(['"])([\s\S]*)\1$/, '$2').trim();
  cleaned = cleaned
    .replace(/\\\\n/g, '\n')
    .replace(/\\r\\n/g, '\n')
    .replace(/\\n/g, '\n')
    .replace(/\r\n/g, '\n')
    .trim();
  return cleaned;
}

function loadServiceAccountFallback(): {
  project_id?: string;
  client_email?: string;
  private_key?: string;
} {
  const inlineJson = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  if (inlineJson.startsWith('{')) {
    try {
      return JSON.parse(inlineJson);
    } catch {
      return {};
    }
  }
  const saPath =
    (process.env.GOOGLE_APPLICATION_CREDENTIALS || '').trim() ||
    '/etc/secrets/firebase-service-account.json';
  if (saPath && fs.existsSync(saPath)) {
    try {
      return JSON.parse(fs.readFileSync(saPath, 'utf-8'));
    } catch {
      return {};
    }
  }
  return {};
}

const saFallback = loadServiceAccountFallback();

export const SUPPORTED_LLM_PROVIDERS: readonly LLMProviderId[] = [
  'openai',
  'gemini',
  'compatible',
] as const;

export const DEFAULT_OPENAI_MODEL = 'gpt-4.1-mini';
export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';

export const env = {
  port: Number(process.env.PORT || 8080),
  nodeEnv: process.env.NODE_ENV || 'development',

  // Provider-agnostic LLM configuration
  llmProvider: cleanEnvValue(process.env.LLM_PROVIDER).toLowerCase(),
  llmFallbackProvider: cleanEnvValue(process.env.LLM_FALLBACK_PROVIDER).toLowerCase(),
  llmModel: cleanEnvValue(process.env.LLM_MODEL),
  llmApiKey: cleanApiKey(process.env.LLM_API_KEY, 'LLM_API_KEY'),
  llmBaseUrl: cleanEnvValue(process.env.LLM_BASE_URL),
  llmTimeoutMs: Math.max(2000, Number(process.env.LLM_TIMEOUT_MS || 25000) || 25000),

  // Provider-specific keys & models (documented precedence: LLM_* overrides provider-specific)
  openaiApiKey: cleanApiKey(process.env.OPENAI_API_KEY, 'OPENAI_API_KEY'),
  openaiModel: cleanEnvValue(process.env.OPENAI_MODEL) || DEFAULT_OPENAI_MODEL,
  geminiApiKey: cleanGeminiApiKey(process.env.GEMINI_API_KEY),
  geminiModel: cleanEnvValue(process.env.GEMINI_MODEL) || DEFAULT_GEMINI_MODEL,

  // Firebase Admin SDK configuration
  firebaseProjectId: cleanEnvValue(process.env.FIREBASE_PROJECT_ID || saFallback.project_id),
  firebaseClientEmail: cleanEnvValue(process.env.FIREBASE_CLIENT_EMAIL || saFallback.client_email),
  firebasePrivateKey: parseFirebasePrivateKey(
    process.env.FIREBASE_PRIVATE_KEY || saFallback.private_key
  ),
  adminEmails: (process.env.ADMIN_EMAILS || 'admin@careeros.local')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean),
};

export interface ResolvedLLMConfig {
  provider: LLMProviderId;
  providerExplicit: boolean;
  providerValid: boolean;
  fallbackProvider: LLMProviderId | null;
  apiKey: string;
  model: string;
  baseUrl: string | null;
  configured: boolean;
  configError: string | null;
}

export function resolveProviderApiKey(provider: LLMProviderId): string {
  if (env.llmApiKey) return env.llmApiKey;
  if (provider === 'openai' || provider === 'compatible') return env.openaiApiKey;
  return env.geminiApiKey;
}

export function resolveProviderModel(provider: LLMProviderId): string {
  if (env.llmModel) return env.llmModel;
  if (provider === 'openai') return env.openaiModel || DEFAULT_OPENAI_MODEL;
  if (provider === 'gemini') return env.geminiModel || DEFAULT_GEMINI_MODEL;
  return env.openaiModel || '';
}

export function getResolvedLLMConfig(): ResolvedLLMConfig {
  const raw = env.llmProvider;
  const providerExplicit = Boolean(raw);

  let provider: LLMProviderId = 'openai';
  let providerValid = true;
  let configError: string | null = null;

  if (providerExplicit) {
    if (SUPPORTED_LLM_PROVIDERS.includes(raw as LLMProviderId)) {
      provider = raw as LLMProviderId;
    } else {
      providerValid = false;
      configError = `Invalid LLM_PROVIDER "${raw}". Supported values: openai, gemini, compatible.`;
    }
  } else if (env.llmBaseUrl && (env.llmApiKey || env.openaiApiKey)) {
    provider = 'compatible';
  } else if (env.openaiApiKey) {
    provider = 'openai';
  } else if (env.geminiApiKey) {
    provider = 'gemini';
  } else {
    provider = 'openai';
  }

  const apiKey = resolveProviderApiKey(provider);
  const model = resolveProviderModel(provider);
  const baseUrl = env.llmBaseUrl || null;

  if (providerValid) {
    if (!apiKey) {
      const expectedVar =
        provider === 'gemini' ? 'LLM_API_KEY or GEMINI_API_KEY' : 'LLM_API_KEY or OPENAI_API_KEY';
      configError = `${provider.toUpperCase()} API key is missing (${expectedVar}).`;
    } else if (provider === 'compatible' && !baseUrl) {
      configError = 'LLM_BASE_URL is required when LLM_PROVIDER=compatible.';
    } else if (!model) {
      configError = `LLM_MODEL (or provider model variable) is required for provider "${provider}".`;
    }
  }

  const rawFallback = env.llmFallbackProvider;
  const fallbackProvider =
    rawFallback &&
    rawFallback !== provider &&
    SUPPORTED_LLM_PROVIDERS.includes(rawFallback as LLMProviderId)
      ? (rawFallback as LLMProviderId)
      : null;

  const configured =
    providerValid &&
    Boolean(apiKey) &&
    Boolean(model) &&
    (provider !== 'compatible' || Boolean(baseUrl));

  return {
    provider,
    providerExplicit,
    providerValid,
    fallbackProvider,
    apiKey,
    model,
    baseUrl,
    configured,
    configError,
  };
}

export function isFirebaseConfigured(): boolean {
  return Boolean(env.firebaseProjectId && env.firebaseClientEmail && env.firebasePrivateKey);
}

export function isLLMConfigured(): boolean {
  return getResolvedLLMConfig().configured;
}

export function isGeminiConfigured(): boolean {
  const cfg = getResolvedLLMConfig();
  return cfg.provider === 'gemini' ? cfg.configured : Boolean(env.geminiApiKey);
}

export function getServiceStatus(): ServiceStatus {
  const firebaseConfigured = isFirebaseConfigured();
  const llm = getResolvedLLMConfig();
  return {
    firebaseConfigured,
    geminiConfigured: llm.configured,
    llmProvider: llm.provider,
    llmModel: llm.model,
    llmConfigured: llm.configured,
    mode: firebaseConfigured && llm.configured ? 'live' : 'demo',
    geminiModel: llm.model,
  };
}
