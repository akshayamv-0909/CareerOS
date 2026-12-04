import { GoogleGenAI, Type, type FunctionDeclaration, type Schema } from '@google/genai';
import { resolveProviderApiKey, resolveProviderModel } from '../../config/env.js';
import { scrubSecrets } from './openai.provider.js';
import type {
  LLMDiagnostics,
  LLMGenerateRequest,
  LLMGenerateResponse,
  LLMJsonSchemaProperty,
  LLMMessage,
  LLMProbeResult,
  LLMProvider,
  LLMProviderCapabilities,
  LLMStructuredJsonRequest,
  LLMStructuredJsonResponse,
  LLMToolCall,
  LLMToolDefinition,
} from '../interfaces/llm-provider.interface.js';

const PROBE_CACHE_TTL_MS = 60_000;
const GEMINI_FALLBACK_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.8-flash'];

function toGeminiType(t: string): Type {
  switch (t) {
    case 'boolean':
      return Type.BOOLEAN;
    case 'number':
      return Type.NUMBER;
    case 'integer':
      return Type.INTEGER;
    case 'array':
      return Type.ARRAY;
    case 'object':
      return Type.OBJECT;
    default:
      return Type.STRING;
  }
}

function toGeminiSchemaProperty(prop: LLMJsonSchemaProperty): Schema {
  const out: Schema = {
    type: toGeminiType(prop.type),
    ...(prop.description ? { description: prop.description } : {}),
  };
  if (prop.items) out.items = toGeminiSchemaProperty(prop.items);
  if (prop.properties) {
    out.properties = Object.fromEntries(
      Object.entries(prop.properties).map(([k, v]) => [k, toGeminiSchemaProperty(v)])
    );
  }
  if (prop.required?.length) out.required = prop.required;
  return out;
}

function toGeminiFunctionDeclarations(tools?: LLMToolDefinition[]): FunctionDeclaration[] | undefined {
  if (!tools || tools.length === 0) return undefined;
  return tools.map((tool) => {
    const propEntries = Object.entries(tool.parameters.properties || {});
    if (propEntries.length === 0) {
      // Gemini Developer API rejects OBJECT schemas with empty properties: {}
      return {
        name: tool.name,
        description: tool.description,
      };
    }
    return {
      name: tool.name,
      description: tool.description,
      parameters: {
        type: Type.OBJECT,
        properties: Object.fromEntries(
          propEntries.map(([k, v]) => [k, toGeminiSchemaProperty(v)])
        ),
        ...(tool.parameters.required?.length ? { required: tool.parameters.required } : {}),
      },
    };
  });
}

function toGeminiContents(messages: LLMMessage[]): any[] {
  const contents: any[] = [];
  for (const msg of messages) {
    if (msg.role === 'user') {
      if (msg.text?.trim()) {
        contents.push({ role: 'user', parts: [{ text: msg.text }] });
      }
      continue;
    }
    if (msg.role === 'assistant') {
      const parts: any[] = [];
      if (msg.text?.trim()) parts.push({ text: msg.text });
      if (msg.toolCalls?.length) {
        for (const call of msg.toolCalls) {
          parts.push({ functionCall: { name: call.name, args: call.args } });
        }
      }
      if (parts.length) contents.push({ role: 'model', parts });
      continue;
    }
    if (msg.role === 'tool_round') {
      if (msg.rawModelParts?.length) {
        contents.push({
          role: 'model',
          parts: msg.rawModelParts,
        });
      } else if (msg.toolCalls?.length) {
        contents.push({
          role: 'model',
          parts: msg.toolCalls.map((call) => ({
            functionCall: { name: call.name, args: call.args },
          })),
        });
      }
      if (msg.toolResults?.length) {
        contents.push({
          role: 'user',
          parts: msg.toolResults.map((res) => ({
            functionResponse: { name: res.name, response: { output: res.output } },
          })),
        });
      }
    }
  }
  return contents;
}

function isModelOrRegionFallbackError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || '');
  const status = err && typeof err === 'object' && 'status' in err ? (err as { status?: unknown }).status : null;
  return (
    status === 404 ||
    /404|not found|no longer available|deprecated|unsupported.*model|User location is not supported/i.test(
      msg
    )
  );
}

export function sanitizeGeminiError(err: unknown, configuredModel: string): string {
  const statusPart =
    err && typeof err === 'object' && 'status' in err && (err as { status?: unknown }).status
      ? `[HTTP ${(err as { status?: unknown }).status}] `
      : '';
  const raw = err instanceof Error ? err.message : String(err || 'Unknown Gemini error');
  const scrubbed = `${statusPart}${scrubSecrets(raw)}`.trim();

  if (/API_KEY_INVALID|API key not valid|invalid api key/i.test(scrubbed)) {
    return `GEMINI_API_KEY is rejected by Google AI (API_KEY_INVALID). (${scrubbed.slice(0, 180)})`;
  }
  if (/requires billing to be enabled|billing/i.test(scrubbed)) {
    return `Vertex AI requires Google Cloud billing, or switch to OpenAI/US region: ${scrubbed.slice(0, 320)}`;
  }
  if (/has not been used in project|SERVICE_DISABLED|API has not been used|is disabled/i.test(scrubbed)) {
    return `Google Cloud API is not enabled on this key's project (403): ${scrubbed.slice(0, 340)}`;
  }
  if (/PERMISSION_DENIED|REFERER|referer|API_KEY_HTTP_REFERRER_BLOCKED|403/i.test(scrubbed)) {
    return `Gemini API key permission denied (403). Remove HTTP referrer restrictions for server-side usage. (${scrubbed.slice(0, 220)})`;
  }
  if (/\b429\b|\bquota\b|rate[- ]limit|resource_exhausted/i.test(scrubbed)) {
    return `Gemini API quota or rate limit exceeded (429 RESOURCE_EXHAUSTED). (${scrubbed.slice(0, 180)})`;
  }
  if (/User location is not supported/i.test(scrubbed)) {
    return `Google Gemini API rejected this server location (400 FAILED_PRECONDITION: User location is not supported for the API use). (${scrubbed.slice(0, 180)})`;
  }
  if (/404|not found|unsupported.*model/i.test(scrubbed)) {
    return `Gemini model "${configuredModel}" error: ${scrubbed.slice(0, 220)}`;
  }
  return scrubbed.slice(0, 260);
}

export class GeminiProvider implements LLMProvider {
  readonly id = 'gemini' as const;
  readonly capabilities: LLMProviderCapabilities = {
    toolCalling: true,
    structuredJson: true,
    responsesApi: false,
  };

  private aiClient: GoogleGenAI | null = null;
  private vertexClient: GoogleGenAI | null = null;
  private cachedKey = '';
  private activeModel: string | null = null;
  private activeClientMode: 'developer_api' | 'vertex_express' | null = null;
  private testClientOverride: GoogleGenAI | null | undefined = undefined;

  private operational = false;
  private lastCheckedAt: string | null = null;
  private lastLatencyMs: number | null = null;
  private lastError: string | null = null;

  setTestClient(client: GoogleGenAI | null | undefined) {
    this.testClientOverride = client;
  }

  getClientForCompat(): GoogleGenAI | null {
    if (this.testClientOverride !== undefined) return this.testClientOverride;
    const key = this.getApiKey();
    if (!key) {
      this.aiClient = null;
      this.vertexClient = null;
      this.cachedKey = '';
      return null;
    }
    if (!this.aiClient || !this.vertexClient || this.cachedKey !== key) {
      this.aiClient = new GoogleGenAI({ apiKey: key });
      this.vertexClient = new GoogleGenAI({ vertexai: true, apiKey: key });
      this.cachedKey = key;
    }
    return this.activeClientMode === 'vertex_express' ? this.vertexClient : this.aiClient;
  }

  clearState() {
    this.activeModel = null;
    this.activeClientMode = null;
    this.operational = false;
    this.lastCheckedAt = null;
    this.lastLatencyMs = null;
    this.lastError = null;
  }

  private getApiKey(): string {
    return resolveProviderApiKey('gemini');
  }

  getModel(): string {
    return this.activeModel || resolveProviderModel('gemini');
  }

  isConfigured(): boolean {
    return Boolean(this.getApiKey() && resolveProviderModel('gemini'));
  }

  private getOrderedLiveClients(): Array<{ mode: 'developer_api' | 'vertex_express'; client: GoogleGenAI }> {
    this.getClientForCompat();
    if (this.testClientOverride !== undefined) {
      return this.testClientOverride ? [{ mode: 'developer_api', client: this.testClientOverride }] : [];
    }
    if (!this.aiClient || !this.vertexClient) return [];
    if (this.activeClientMode === 'developer_api') {
      return [{ mode: 'developer_api', client: this.aiClient }];
    }
    if (this.activeClientMode === 'vertex_express') {
      return [{ mode: 'vertex_express', client: this.vertexClient }];
    }
    return [
      { mode: 'developer_api', client: this.aiClient },
      { mode: 'vertex_express', client: this.vertexClient },
    ];
  }

  async generateWithFallbackClient(
    injectedClient: GoogleGenAI | null,
    request: { contents: any; config?: any }
  ) {
    const isInjectedTest =
      this.testClientOverride !== undefined ||
      (injectedClient !== null && injectedClient !== this.aiClient && injectedClient !== this.vertexClient);
    const clients = isInjectedTest
      ? injectedClient
        ? [{ mode: 'developer_api' as const, client: injectedClient }]
        : []
      : this.getOrderedLiveClients();

    const candidates = Array.from(new Set([this.getModel(), ...GEMINI_FALLBACK_MODELS]));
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
          this.activeModel = model;
          this.activeClientMode = mode;
          return { response, model };
        } catch (err) {
          if (!primaryErr) primaryErr = err;
          const msg = err instanceof Error ? err.message : String(err || '');
          failures.push(`${mode}/${model}: ${msg.slice(0, 110)}`);
          if (!isModelOrRegionFallbackError(err)) break;
          if (this.activeModel === model) this.activeModel = null;
        }
      }
    }
    if (failures.length > 1 && primaryErr instanceof Error) {
      throw new Error(`${primaryErr.message} [tried: ${failures.join(' | ')}]`);
    }
    throw primaryErr;
  }

  recordSuccess(latencyMs?: number) {
    this.operational = true;
    this.lastCheckedAt = new Date().toISOString();
    if (typeof latencyMs === 'number') this.lastLatencyMs = latencyMs;
    this.lastError = null;
  }

  recordFailure(err: unknown) {
    this.operational = false;
    this.lastCheckedAt = new Date().toISOString();
    this.lastError = this.sanitizeError(err);
  }

  sanitizeError(err: unknown): string {
    return sanitizeGeminiError(err, resolveProviderModel('gemini'));
  }

  getDiagnostics(): LLMDiagnostics {
    const key = this.getApiKey();
    const keyPresent = Boolean(key);
    return {
      provider: 'gemini',
      configured: this.isConfigured(),
      keyPresent,
      keyLooksValidFormat: /^[A-Za-z0-9._-]{25,120}$/.test(key),
      keyLength: key.length,
      model: this.getModel(),
      configuredModel: resolveProviderModel('gemini'),
      baseUrl: null,
      endpointMode: this.activeClientMode || 'developer_api',
      capabilities: this.capabilities,
      operational: keyPresent && this.operational,
      lastCheckedAt: this.lastCheckedAt,
      lastLatencyMs: this.lastLatencyMs,
      lastError: keyPresent ? this.lastError : 'GEMINI_API_KEY is not configured.',
    };
  }

  async generate(request: LLMGenerateRequest): Promise<LLMGenerateResponse> {
    const client = this.getClientForCompat();
    if (!client && this.testClientOverride === undefined) {
      const msg = 'GEMINI_API_KEY is not configured.';
      this.recordFailure(msg);
      throw new Error(msg);
    }
    const start = Date.now();
    try {
      const declarations = toGeminiFunctionDeclarations(request.tools);
      const { response, model } = await this.generateWithFallbackClient(client, {
        contents: toGeminiContents(request.messages),
        config: {
          ...(request.systemInstruction ? { systemInstruction: request.systemInstruction } : {}),
          ...(declarations ? { tools: [{ functionDeclarations: declarations }] } : {}),
        },
      });
      const latencyMs = Date.now() - start;
      const toolCalls: LLMToolCall[] = (response.functionCalls || []).map((call, idx) => ({
        callId: `gem_${idx}_${call.name || 'tool'}`,
        name: call.name || '',
        args: (call.args || {}) as Record<string, unknown>,
      }));
      this.recordSuccess(latencyMs);
      return {
        text: (response.text || '').trim(),
        toolCalls,
        provider: 'gemini',
        model,
        latencyMs,
        rawModelParts: response.candidates?.[0]?.content?.parts,
        raw: response,
      };
    } catch (err) {
      this.recordFailure(err);
      throw err;
    }
  }

  async generateStructuredJson<T>(
    request: LLMStructuredJsonRequest
  ): Promise<LLMStructuredJsonResponse<T>> {
    const client = this.getClientForCompat();
    if (!client && this.testClientOverride === undefined) {
      const msg = 'GEMINI_API_KEY is not configured.';
      this.recordFailure(msg);
      throw new Error(msg);
    }
    const start = Date.now();
    try {
      const { response, model } = await this.generateWithFallbackClient(client, {
        contents: request.prompt,
        config: {
          ...(request.systemInstruction ? { systemInstruction: request.systemInstruction } : {}),
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: Object.fromEntries(
              Object.entries(request.schema.properties).map(([k, v]) => [k, toGeminiSchemaProperty(v)])
            ),
            ...(request.schema.required?.length ? { required: request.schema.required } : {}),
          },
        },
      });
      const latencyMs = Date.now() - start;
      const parsed = JSON.parse(response.text || '{}') as T;
      this.recordSuccess(latencyMs);
      return {
        data: parsed,
        provider: 'gemini',
        model,
        latencyMs,
      };
    } catch (err) {
      this.recordFailure(err);
      throw err;
    }
  }

  async probe(forceRefresh = false): Promise<LLMProbeResult> {
    const checkedAt = new Date().toISOString();
    const client = this.getClientForCompat();
    const diag = this.getDiagnostics();

    if (!client && this.testClientOverride === undefined) {
      this.recordFailure('GEMINI_API_KEY is missing or empty.');
      return {
        provider: 'gemini',
        connected: false,
        operational: false,
        model: resolveProviderModel('gemini'),
        latencyMs: null,
        checkedAt,
        sampleReply: null,
        endpointMode: diag.endpointMode,
        error: 'GEMINI_API_KEY is missing or empty.',
      };
    }

    if (
      !forceRefresh &&
      this.lastCheckedAt &&
      Date.now() - Date.parse(this.lastCheckedAt) < PROBE_CACHE_TTL_MS
    ) {
      return {
        provider: 'gemini',
        connected: this.operational,
        operational: this.operational,
        model: this.getModel(),
        latencyMs: this.lastLatencyMs,
        checkedAt: this.lastCheckedAt,
        sampleReply: this.operational ? 'cached_ok' : null,
        endpointMode: diag.endpointMode,
        error: this.lastError,
      };
    }

    const start = Date.now();
    try {
      const { response, model } = await this.generateWithFallbackClient(client, {
        contents: 'Respond with the exact text: GEMINI_LIVE_OK',
      });
      const latencyMs = Date.now() - start;
      const text = (response.text || '').trim();
      if (!text) {
        this.recordFailure('Gemini API returned an empty response body.');
        return {
          provider: 'gemini',
          connected: false,
          operational: false,
          model,
          latencyMs,
          checkedAt,
          sampleReply: null,
          endpointMode: this.getDiagnostics().endpointMode,
          error: this.lastError,
        };
      }
      this.recordSuccess(latencyMs);
      return {
        provider: 'gemini',
        connected: true,
        operational: true,
        model,
        latencyMs,
        checkedAt,
        sampleReply: text.slice(0, 80),
        endpointMode: this.getDiagnostics().endpointMode,
        error: null,
      };
    } catch (err) {
      const latencyMs = Date.now() - start;
      this.recordFailure(err);
      return {
        provider: 'gemini',
        connected: false,
        operational: false,
        model: this.getModel(),
        latencyMs,
        checkedAt,
        sampleReply: null,
        endpointMode: this.getDiagnostics().endpointMode,
        error: this.lastError,
      };
    }
  }
}

export const geminiProvider = new GeminiProvider();
