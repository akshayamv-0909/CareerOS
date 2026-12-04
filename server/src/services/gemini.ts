import crypto from 'crypto';
import { GoogleGenAI, Type } from '@google/genai';
import { env, isGeminiConfigured } from '../config/env.js';
import type { AssessmentRecord, CareerRecommendation } from '../../../shared/types.js';

let aiClient: GoogleGenAI | null = null;
let vertexClient: GoogleGenAI | null = null;
let cachedKey = '';
let activeGeminiModel: string | null = null;
let activeClientMode: 'developer_api' | 'vertex_express' | null = null;

const GEMINI_FALLBACK_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.0-flash',
  'gemini-3.8-flash',
];

export function getEffectiveGeminiModel(): string {
  return activeGeminiModel || env.geminiModel;
}

function isModelOrRegionFallbackError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || '');
  const status = err && typeof err === 'object' && 'status' in err ? (err as { status?: unknown }).status : null;
  return (
    status === 404 ||
    /404|not found|no longer available|deprecated|unsupported.*model|User location is not supported/i.test(msg)
  );
}

function getOrderedLiveClients(): Array<{ mode: 'developer_api' | 'vertex_express'; client: GoogleGenAI }> {
  getGeminiClient();
  if (testClientOverride !== undefined) {
    return testClientOverride ? [{ mode: 'developer_api', client: testClientOverride }] : [];
  }
  if (!aiClient || !vertexClient) return [];

  // AQ.* / non-AIza 53-char keys are Vertex AI Express Mode keys (aiplatform.googleapis.com).
  // If an active client already succeeded, try it first; otherwise prefer Vertex Express for non-AIza keys.
  const preferVertex =
    activeClientMode === 'vertex_express' ||
    (activeClientMode === null && !env.geminiApiKey.startsWith('AIza'));

  return preferVertex
    ? [
        { mode: 'vertex_express', client: vertexClient },
        { mode: 'developer_api', client: aiClient },
      ]
    : [
        { mode: 'developer_api', client: aiClient },
        { mode: 'vertex_express', client: vertexClient },
      ];
}

export async function generateContentWithModelFallback(
  _ai: GoogleGenAI,
  request: { contents: any; config?: any }
) {
  const isInjectedTestClient =
    testClientOverride !== undefined || (_ai !== aiClient && _ai !== vertexClient);
  const clients = isInjectedTestClient
    ? [{ mode: 'developer_api' as const, client: _ai }]
    : getOrderedLiveClients();
  const candidates = Array.from(new Set([getEffectiveGeminiModel(), ...GEMINI_FALLBACK_MODELS]));
  let primaryErr: unknown;
  const failures: string[] = [];

  for (const { mode, client } of clients) {
    for (const model of candidates) {
      try {
        const response = await client.models.generateContent({
          model,
          contents: request.contents,
          ...(request.config ? { config: request.config } : {}),
        });
        activeGeminiModel = model;
        activeClientMode = mode;
        return { response, model };
      } catch (err) {
        if (!primaryErr) primaryErr = err;
        const msg = err instanceof Error ? err.message : String(err || '');
        failures.push(`${mode}/${model}: ${msg.slice(0, 110)}`);
        if (!isModelOrRegionFallbackError(err)) {
          // If vertex vs developer key endpoint returned an auth error (e.g. 401/400 on wrong endpoint), allow trying alternate endpoint
          break;
        }
        if (activeGeminiModel === model) {
          activeGeminiModel = null;
        }
      }
    }
  }
  if (failures.length > 1 && primaryErr instanceof Error) {
    throw new Error(`${primaryErr.message} [tried: ${failures.join(' | ')}]`);
  }
  throw primaryErr;
}

const AI_CACHE_TTL_MS = 5 * 60_000;
const PROBE_CACHE_TTL_MS = 60_000;
const explanationCache = new Map<string, { expiresAt: number; map: Record<string, string> }>();
let testClientOverride: GoogleGenAI | null | undefined;

interface GeminiRuntimeState {
  operational: boolean;
  lastCheckedAt: string | null;
  lastLatencyMs: number | null;
  lastError: string | null;
}

const runtimeState: GeminiRuntimeState = {
  operational: false,
  lastCheckedAt: null,
  lastLatencyMs: null,
  lastError: null,
};

export function sanitizeGeminiError(err: unknown): string {
  const statusPart =
    err && typeof err === 'object' && 'status' in err && (err as { status?: unknown }).status
      ? `[HTTP ${(err as { status?: unknown }).status}] `
      : '';
  const raw = err instanceof Error ? err.message : String(err || 'Unknown Gemini error');
  // Never leak any API key or token substrings
  const scrubbed = `${statusPart}${raw.replace(/AIza[0-9A-Za-z_-]{10,}|AQ\.[0-9A-Za-z._-]{15,}/g, '[REDACTED_KEY]')}`.trim();
  if (/API_KEY_INVALID|API key not valid|invalid api key/i.test(scrubbed)) {
    return `GEMINI_API_KEY is rejected by Google AI (API_KEY_INVALID). (${scrubbed.slice(0, 180)})`;
  }
  if (/requires billing to be enabled|billing/i.test(scrubbed)) {
    return `Vertex AI requires Google Cloud billing on project 744843793045, OR deploy CareerOS on Render Oregon (US) to use the free Gemini API without billing: ${scrubbed.slice(0, 320)}`;
  }
  if (/has not been used in project|SERVICE_DISABLED|API has not been used|is disabled/i.test(scrubbed)) {
    return `Google Cloud API is not enabled on this key's project (403). Enable it using the activation link below, or switch Render to US Oregon for standard Gemini API: ${scrubbed.slice(0, 360)}`;
  }
  if (/PERMISSION_DENIED|REFERER|referer|API_KEY_HTTP_REFERRER_BLOCKED|403/i.test(scrubbed)) {
    return `Gemini API key permission denied (403). Remove HTTP referrer restrictions for server-side usage. (${scrubbed.slice(0, 220)})`;
  }
  if (/\b429\b|\bquota\b|rate[- ]limit|resource_exhausted/i.test(scrubbed)) {
    return `Gemini API quota or rate limit exceeded (429 RESOURCE_EXHAUSTED). (${scrubbed.slice(0, 180)})`;
  }
  if (/User location is not supported/i.test(scrubbed)) {
    return `Google Gemini API rejected this server location (400 FAILED_PRECONDITION: User location is not supported for the API use). Redeploy on a supported US region (e.g., Render Oregon/Ohio) or enable billing on the Google AI / Vertex key. (${scrubbed.slice(0, 180)})`;
  }
  if (/404|not found|unsupported.*model/i.test(scrubbed)) {
    return `Gemini model "${env.geminiModel}" error: ${scrubbed.slice(0, 220)}`;
  }
  return scrubbed.slice(0, 260);
}

export function recordGeminiSuccess(latencyMs?: number) {
  runtimeState.operational = true;
  runtimeState.lastCheckedAt = new Date().toISOString();
  if (typeof latencyMs === 'number') runtimeState.lastLatencyMs = latencyMs;
  runtimeState.lastError = null;
}

export function recordGeminiFailure(err: unknown) {
  runtimeState.operational = false;
  runtimeState.lastCheckedAt = new Date().toISOString();
  runtimeState.lastError = sanitizeGeminiError(err);
}

export function clearGeminiCaches() {
  explanationCache.clear();
  activeGeminiModel = null;
  activeClientMode = null;
  runtimeState.operational = false;
  runtimeState.lastCheckedAt = null;
  runtimeState.lastLatencyMs = null;
  runtimeState.lastError = null;
}

export function setGeminiTestClient(client: GoogleGenAI | null | undefined) {
  testClientOverride = client;
}

export function getGeminiClient(): GoogleGenAI | null {
  if (testClientOverride !== undefined) return testClientOverride;
  if (!isGeminiConfigured()) {
    aiClient = null;
    vertexClient = null;
    cachedKey = '';
    return null;
  }
  if (!aiClient || !vertexClient || cachedKey !== env.geminiApiKey) {
    aiClient = new GoogleGenAI({ apiKey: env.geminiApiKey });
    vertexClient = new GoogleGenAI({ vertexai: true, apiKey: env.geminiApiKey });
    cachedKey = env.geminiApiKey;
  }
  return !env.geminiApiKey.startsWith('AIza') ? vertexClient : aiClient;
}

export function getGeminiDiagnostics() {
  const key = env.geminiApiKey;
  const keyPresent = Boolean(key);
  const keyLooksValidFormat = /^[A-Za-z0-9._-]{25,120}$/.test(key);
  return {
    keyPresent,
    keyLooksValidFormat,
    keyLength: key.length,
    keyStartsWithAIza: key.startsWith('AIza'),
    keyHasWhitespace: /\s/.test(key),
    model: getEffectiveGeminiModel(),
    configuredModel: env.geminiModel,
    endpointMode: activeClientMode || (key && !key.startsWith('AIza') ? 'vertex_express' : 'developer_api'),
    operational: keyPresent && runtimeState.operational,
    lastCheckedAt: runtimeState.lastCheckedAt,
    lastLatencyMs: runtimeState.lastLatencyMs,
    lastError: keyPresent ? runtimeState.lastError : 'GEMINI_API_KEY is not configured.',
  };
}

export async function runGeminiDiagnosticProbe(forceRefresh = false): Promise<{
  connected: boolean;
  operational: boolean;
  model: string;
  latencyMs: number | null;
  checkedAt: string;
  sampleReply: string | null;
  error: string | null;
}> {
  const checkedAt = new Date().toISOString();
  const ai = getGeminiClient();
  if (!ai) {
    recordGeminiFailure('GEMINI_API_KEY is not configured on the server.');
    return {
      connected: false,
      operational: false,
      model: env.geminiModel,
      latencyMs: null,
      checkedAt,
      sampleReply: null,
      error: 'GEMINI_API_KEY is missing or empty.',
    };
  }

  if (
    !forceRefresh &&
    runtimeState.lastCheckedAt &&
    Date.now() - Date.parse(runtimeState.lastCheckedAt) < PROBE_CACHE_TTL_MS
  ) {
    return {
      connected: runtimeState.operational,
      operational: runtimeState.operational,
      model: env.geminiModel,
      latencyMs: runtimeState.lastLatencyMs,
      checkedAt: runtimeState.lastCheckedAt,
      sampleReply: runtimeState.operational ? 'cached_ok' : null,
      error: runtimeState.lastError,
    };
  }

  const start = Date.now();
  try {
    const { response, model } = await generateContentWithModelFallback(ai, {
      contents: 'Respond with the exact text: GEMINI_LIVE_OK',
    });
    const latencyMs = Date.now() - start;
    const text = (response.text || '').trim();
    if (!text) {
      recordGeminiFailure('Gemini API returned an empty response body.');
      return {
        connected: false,
        operational: false,
        model,
        latencyMs,
        checkedAt,
        sampleReply: null,
        error: runtimeState.lastError,
      };
    }
    recordGeminiSuccess(latencyMs);
    return {
      connected: true,
      operational: true,
      model,
      latencyMs,
      checkedAt,
      sampleReply: text.slice(0, 80),
      error: null,
    };
  } catch (err) {
    const latencyMs = Date.now() - start;
    recordGeminiFailure(err);
    return {
      connected: false,
      operational: false,
      model: getEffectiveGeminiModel(),
      latencyMs,
      checkedAt,
      sampleReply: null,
      error: runtimeState.lastError,
    };
  }
}

export async function personalizeCareerExplanations(
  answers: AssessmentRecord['answers'],
  candidates: CareerRecommendation[]
): Promise<{ recommendations: CareerRecommendation[]; usedGemini: boolean }> {
  const ai = getGeminiClient();
  if (!ai) {
    return { recommendations: candidates, usedGemini: false };
  }

  const cacheKey = crypto
    .createHash('sha256')
    .update(JSON.stringify({ answers, ids: candidates.map((c) => [c.career_id, c.compatibility_pct]) }))
    .digest('hex');

  const cached = explanationCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) {
    return {
      usedGemini: true,
      recommendations: candidates.map((c) =>
        cached.map[c.career_id]
          ? { ...c, explanation: cached.map[c.career_id], generated_by: 'gemini' }
          : c
      ),
    };
  }

  try {
    const prompt = `You are a structured career advisor for undergraduate engineering students in India.
Given the student's assessment profile and dataset-matched career candidates below, write a clear, encouraging, honest 2-sentence personalised explanation for EACH career_id explaining why it fits (or serves as an alternative path) based strictly on their subjects, interests, strengths, and matched/missing skills. Do NOT invent new required skills or guarantee job outcomes.

Student profile:
- Academic background: ${answers.academic_background} (${answers.year_of_study})
- Career clarity: ${answers.career_clarity}
- Favourite subjects: ${answers.favourite_subjects.join(', ') || 'Not specified'}
- Interests: ${answers.interests.join(', ') || 'Not specified'}
- Strengths: ${answers.strengths.join(', ') || 'Not specified'}
- Current skills: ${[...answers.technical_skills, ...answers.non_technical_skills].join(', ') || 'None listed yet'}
- Work preference: ${answers.work_preference || 'Not specified'}
- Aspirations: ${answers.aspirations || 'Exploring options'}

Career candidates (dataset-grounded):
${candidates
  .map(
    (c) =>
      `- ${c.career_id} (${c.role_name}): compatibility=${c.compatibility_pct}%, matching=[${c.matching_skills.join(', ')}], missing=[${c.missing_skills.join(', ')}]`
  )
  .join('\n')}`;

    const { response } = await generateContentWithModelFallback(ai, {
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            explanations: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  career_id: { type: Type.STRING },
                  explanation: { type: Type.STRING },
                },
                required: ['career_id', 'explanation'],
              },
            },
          },
          required: ['explanations'],
        },
      },
    });

    const parsed = JSON.parse(response.text || '{}') as {
      explanations?: { career_id?: unknown; explanation?: unknown }[];
    };
    if (!Array.isArray(parsed.explanations) || parsed.explanations.length === 0) {
      recordGeminiFailure('Gemini returned empty explanations array.');
      return { recommendations: candidates, usedGemini: false };
    }

    const cleanMap: Record<string, string> = {};
    for (const item of parsed.explanations) {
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
      recordGeminiFailure('Gemini explanations response contained no valid entries.');
      return { recommendations: candidates, usedGemini: false };
    }

    recordGeminiSuccess();
    if (explanationCache.size >= 100) {
      explanationCache.clear();
    }
    explanationCache.set(cacheKey, { expiresAt: Date.now() + AI_CACHE_TTL_MS, map: cleanMap });

    return {
      usedGemini: true,
      recommendations: candidates.map((c) => {
        const custom = cleanMap[c.career_id];
        return custom
          ? { ...c, explanation: custom, generated_by: 'gemini' }
          : c;
      }),
    };
  } catch (err) {
    recordGeminiFailure(err);
    console.warn('Gemini career explanation fallback:', sanitizeGeminiError(err));
    return { recommendations: candidates, usedGemini: false };
  }
}
