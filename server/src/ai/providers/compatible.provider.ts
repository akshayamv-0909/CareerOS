import OpenAI from 'openai';
import {
  env,
  resolveProviderApiKey,
  resolveProviderModel,
} from '../../config/env.js';
import { scrubSecrets } from './openai.provider.js';
import type {
  LLMDiagnostics,
  LLMGenerateRequest,
  LLMGenerateResponse,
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

function toChatMessages(
  systemInstruction: string | undefined,
  messages: LLMMessage[]
): OpenAI.Chat.ChatCompletionMessageParam[] {
  const out: OpenAI.Chat.ChatCompletionMessageParam[] = [];
  if (systemInstruction) {
    out.push({ role: 'system', content: systemInstruction });
  }
  for (const msg of messages) {
    if (msg.role === 'user') {
      if (msg.text?.trim()) {
        out.push({ role: 'user', content: msg.text });
      }
      continue;
    }
    if (msg.role === 'assistant') {
      out.push({
        role: 'assistant',
        content: msg.text || '',
        ...(msg.toolCalls?.length
          ? {
              tool_calls: msg.toolCalls.map((c) => ({
                id: c.callId,
                type: 'function' as const,
                function: { name: c.name, arguments: JSON.stringify(c.args || {}) },
              })),
            }
          : {}),
      });
      continue;
    }
    if (msg.role === 'tool_round') {
      if (msg.toolCalls?.length) {
        out.push({
          role: 'assistant',
          content: '',
          tool_calls: msg.toolCalls.map((c) => ({
            id: c.callId,
            type: 'function' as const,
            function: { name: c.name, arguments: JSON.stringify(c.args || {}) },
          })),
        });
      }
      for (const res of msg.toolResults || []) {
        out.push({
          role: 'tool',
          tool_call_id: res.callId,
          content: JSON.stringify(res.output ?? null),
        });
      }
    }
  }
  return out;
}

function toChatTools(tools?: LLMToolDefinition[]): OpenAI.Chat.ChatCompletionTool[] | undefined {
  if (!tools || tools.length === 0) return undefined;
  return tools.map((t) => ({
    type: 'function' as const,
    function: {
      name: t.name,
      description: t.description,
      parameters: t.parameters as unknown as Record<string, unknown>,
    },
  }));
}

export class OpenAICompatibleProvider implements LLMProvider {
  readonly id = 'compatible' as const;
  readonly capabilities: LLMProviderCapabilities = {
    toolCalling: true,
    structuredJson: false, // Not all compatible endpoints enforce strict json_schema
    responsesApi: false,
  };

  private client: OpenAI | null = null;
  private cachedKey = '';
  private cachedBaseUrl = '';
  private testClientOverride: OpenAI | null | undefined = undefined;

  private operational = false;
  private lastCheckedAt: string | null = null;
  private lastLatencyMs: number | null = null;
  private lastError: string | null = null;

  setTestClient(client: OpenAI | null | undefined) {
    this.testClientOverride = client;
  }

  clearState() {
    this.operational = false;
    this.lastCheckedAt = null;
    this.lastLatencyMs = null;
    this.lastError = null;
  }

  private getApiKey(): string {
    return resolveProviderApiKey('compatible');
  }

  getModel(): string {
    return resolveProviderModel('compatible');
  }

  private getBaseUrl(): string {
    return env.llmBaseUrl;
  }

  isConfigured(): boolean {
    return Boolean(this.getApiKey() && this.getModel() && this.getBaseUrl());
  }

  private getClient(): OpenAI | null {
    if (this.testClientOverride !== undefined) return this.testClientOverride;
    const apiKey = this.getApiKey();
    const baseURL = this.getBaseUrl();
    if (!apiKey || !baseURL) {
      this.client = null;
      this.cachedKey = '';
      this.cachedBaseUrl = '';
      return null;
    }
    if (!this.client || this.cachedKey !== apiKey || this.cachedBaseUrl !== baseURL) {
      this.client = new OpenAI({
        apiKey,
        baseURL,
        timeout: env.llmTimeoutMs,
        maxRetries: 1,
      });
      this.cachedKey = apiKey;
      this.cachedBaseUrl = baseURL;
    }
    return this.client;
  }

  private recordSuccess(latencyMs?: number) {
    this.operational = true;
    this.lastCheckedAt = new Date().toISOString();
    if (typeof latencyMs === 'number') this.lastLatencyMs = latencyMs;
    this.lastError = null;
  }

  private recordFailure(err: unknown) {
    this.operational = false;
    this.lastCheckedAt = new Date().toISOString();
    this.lastError = this.sanitizeError(err);
  }

  sanitizeError(err: unknown): string {
    const statusPart =
      err && typeof err === 'object' && 'status' in err && (err as { status?: unknown }).status
        ? `[HTTP ${(err as { status?: unknown }).status}] `
        : '';
    const raw = err instanceof Error ? err.message : String(err || 'Compatible LLM endpoint error');
    const scrubbed = `${statusPart}${scrubSecrets(raw)}`.trim();
    if (/401|unauthorized|invalid.*key/i.test(scrubbed)) {
      return `Compatible LLM authentication failed (401). Check LLM_API_KEY. (${scrubbed.slice(0, 180)})`;
    }
    if (/tools.*not supported|function.*not supported|json_schema.*not supported/i.test(scrubbed)) {
      return `Compatible endpoint does not support this feature for model "${this.getModel()}": ${scrubbed.slice(0, 200)}`;
    }
    return scrubbed.slice(0, 240);
  }

  getDiagnostics(): LLMDiagnostics {
    const key = this.getApiKey();
    const baseUrl = this.getBaseUrl() || null;
    const model = this.getModel();
    const missing = !baseUrl
      ? 'LLM_BASE_URL is required for LLM_PROVIDER=compatible.'
      : !key
      ? 'LLM_API_KEY (or OPENAI_API_KEY) is required for LLM_PROVIDER=compatible.'
      : !model
      ? 'LLM_MODEL is required for LLM_PROVIDER=compatible.'
      : null;

    return {
      provider: 'compatible',
      configured: this.isConfigured(),
      keyPresent: Boolean(key),
      keyLooksValidFormat: Boolean(key && key.length >= 10),
      keyLength: key.length,
      model,
      configuredModel: model,
      baseUrl,
      endpointMode: 'openai_compatible_chat_completions',
      capabilities: this.capabilities,
      operational: this.isConfigured() && this.operational,
      lastCheckedAt: this.lastCheckedAt,
      lastLatencyMs: this.lastLatencyMs,
      lastError: missing || this.lastError,
    };
  }

  async generate(request: LLMGenerateRequest): Promise<LLMGenerateResponse> {
    const client = this.getClient();
    if (!client || !this.getModel()) {
      const msg = this.getDiagnostics().lastError || 'Compatible LLM endpoint is not configured.';
      this.recordFailure(msg);
      throw new Error(msg);
    }
    const model = request.modelOverride || this.getModel();
    const start = Date.now();
    try {
      const completion = await client.chat.completions.create(
        {
          model,
          messages: toChatMessages(request.systemInstruction, request.messages),
          ...(request.tools?.length ? { tools: toChatTools(request.tools) } : {}),
        },
        request.timeoutMs ? { timeout: request.timeoutMs } : undefined
      );
      const latencyMs = Date.now() - start;
      const choice = completion.choices?.[0]?.message;
      const toolCalls: LLMToolCall[] = (choice?.tool_calls || [])
        .filter((tc): tc is OpenAI.Chat.ChatCompletionMessageFunctionToolCall => tc.type === 'function')
        .map((tc, idx) => {
          let args: Record<string, unknown> = {};
          if (tc.function?.arguments) {
            try {
              args = JSON.parse(tc.function.arguments) as Record<string, unknown>;
            } catch {
              args = {};
            }
          }
          return {
            callId: tc.id || `compat_call_${idx + 1}`,
            name: tc.function.name,
            args,
          };
        });
      const text = (choice?.content || '').trim();
      this.recordSuccess(latencyMs);
      return {
        text,
        toolCalls,
        provider: 'compatible',
        model: completion.model || model,
        latencyMs,
        raw: completion,
      };
    } catch (err) {
      this.recordFailure(err);
      throw err;
    }
  }

  async generateStructuredJson<T>(
    request: LLMStructuredJsonRequest
  ): Promise<LLMStructuredJsonResponse<T>> {
    const client = this.getClient();
    if (!client || !this.getModel()) {
      const msg = this.getDiagnostics().lastError || 'Compatible LLM endpoint is not configured.';
      this.recordFailure(msg);
      throw new Error(msg);
    }
    const model = request.modelOverride || this.getModel();
    const start = Date.now();
    try {
      const promptWithSchema = `${request.prompt}\n\nRespond ONLY with valid JSON matching this schema:\n${JSON.stringify(request.schema)}`;
      const completion = await client.chat.completions.create(
        {
          model,
          messages: [
            ...(request.systemInstruction
              ? [{ role: 'system' as const, content: request.systemInstruction }]
              : []),
            { role: 'user' as const, content: promptWithSchema },
          ],
          response_format: { type: 'json_object' },
        },
        request.timeoutMs ? { timeout: request.timeoutMs } : undefined
      );
      const latencyMs = Date.now() - start;
      const rawText = (completion.choices?.[0]?.message?.content || '{}').trim();
      const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      const parsed = JSON.parse(cleaned) as T;
      this.recordSuccess(latencyMs);
      return {
        data: parsed,
        provider: 'compatible',
        model: completion.model || model,
        latencyMs,
      };
    } catch (err) {
      this.recordFailure(err);
      throw err;
    }
  }

  async probe(forceRefresh = false): Promise<LLMProbeResult> {
    const checkedAt = new Date().toISOString();
    const model = this.getModel();
    const client = this.getClient();
    if (!client || !model) {
      const msg = this.getDiagnostics().lastError || 'Compatible provider is not configured.';
      this.recordFailure(msg);
      return {
        provider: 'compatible',
        connected: false,
        operational: false,
        model,
        latencyMs: null,
        checkedAt,
        sampleReply: null,
        endpointMode: 'openai_compatible_chat_completions',
        error: this.lastError,
      };
    }

    if (
      !forceRefresh &&
      this.lastCheckedAt &&
      Date.now() - Date.parse(this.lastCheckedAt) < PROBE_CACHE_TTL_MS
    ) {
      return {
        provider: 'compatible',
        connected: this.operational,
        operational: this.operational,
        model,
        latencyMs: this.lastLatencyMs,
        checkedAt: this.lastCheckedAt,
        sampleReply: this.operational ? 'cached_ok' : null,
        endpointMode: 'openai_compatible_chat_completions',
        error: this.lastError,
      };
    }

    const start = Date.now();
    try {
      const res = await client.chat.completions.create({
        model,
        messages: [{ role: 'user', content: 'Respond with the exact text: COMPATIBLE_LIVE_OK' }],
      });
      const latencyMs = Date.now() - start;
      const text = (res.choices?.[0]?.message?.content || '').trim();
      if (!text) {
        this.recordFailure('Compatible LLM endpoint returned an empty response body.');
        return {
          provider: 'compatible',
          connected: false,
          operational: false,
          model,
          latencyMs,
          checkedAt,
          sampleReply: null,
          endpointMode: 'openai_compatible_chat_completions',
          error: this.lastError,
        };
      }
      this.recordSuccess(latencyMs);
      return {
        provider: 'compatible',
        connected: true,
        operational: true,
        model: res.model || model,
        latencyMs,
        checkedAt,
        sampleReply: text.slice(0, 80),
        endpointMode: 'openai_compatible_chat_completions',
        error: null,
      };
    } catch (err) {
      const latencyMs = Date.now() - start;
      this.recordFailure(err);
      return {
        provider: 'compatible',
        connected: false,
        operational: false,
        model,
        latencyMs,
        checkedAt,
        sampleReply: null,
        endpointMode: 'openai_compatible_chat_completions',
        error: this.lastError,
      };
    }
  }
}

export const compatibleProvider = new OpenAICompatibleProvider();
