import OpenAI from 'openai';
import {
  env,
  getResolvedLLMConfig,
  resolveProviderApiKey,
  resolveProviderModel,
} from '../../config/env.js';
import type {
  LLMDiagnostics,
  LLMGenerateRequest,
  LLMGenerateResponse,
  LLMJsonSchema,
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

export function scrubSecrets(text: string): string {
  return text.replace(
    /sk-[A-Za-z0-9_-]{12,}|AIza[0-9A-Za-z_-]{10,}|AQ\.[0-9A-Za-z._-]{15,}|Bearer\s+[A-Za-z0-9._-]+/gi,
    '[REDACTED_KEY]'
  );
}

export function sanitizeOpenAIError(err: unknown, model: string): string {
  const statusPart =
    err && typeof err === 'object' && 'status' in err && (err as { status?: unknown }).status
      ? `[HTTP ${(err as { status?: unknown }).status}] `
      : '';
  const raw = err instanceof Error ? err.message : String(err || 'Unknown OpenAI API error');
  const scrubbed = `${statusPart}${scrubSecrets(raw)}`.trim();

  if (/401|incorrect api key|invalid_api_key|authentication/i.test(scrubbed)) {
    return `OpenAI API authentication failed (401). Verify OPENAI_API_KEY / LLM_API_KEY. (${scrubbed.slice(0, 200)})`;
  }
  if (/\b429\b|rate[- ]limit|insufficient_quota|quota/i.test(scrubbed)) {
    return `OpenAI API quota or rate limit exceeded (429). (${scrubbed.slice(0, 200)})`;
  }
  if (/timeout|timed out|abort/i.test(scrubbed)) {
    return `OpenAI API request timed out after ${env.llmTimeoutMs}ms.`;
  }
  if (/404|model_not_found|does not exist|invalid.*model/i.test(scrubbed)) {
    return `Configured OpenAI model "${model}" was not found or is unavailable (${scrubbed.slice(0, 200)}).`;
  }
  return scrubbed.slice(0, 260);
}

function toResponsesTools(tools?: LLMToolDefinition[]): OpenAI.Responses.FunctionTool[] | undefined {
  if (!tools || tools.length === 0) return undefined;
  return tools.map((tool) => ({
    type: 'function',
    name: tool.name,
    description: tool.description,
    parameters: tool.parameters as unknown as Record<string, unknown>,
    strict: false,
  }));
}

function toResponsesInput(messages: LLMMessage[]): OpenAI.Responses.ResponseInputItem[] {
  const items: OpenAI.Responses.ResponseInputItem[] = [];
  for (const msg of messages) {
    if (msg.role === 'user') {
      if (msg.text?.trim()) {
        items.push({ role: 'user', content: msg.text });
      }
      continue;
    }
    if (msg.role === 'assistant') {
      if (msg.text?.trim()) {
        items.push({ role: 'assistant', content: msg.text });
      }
      if (msg.toolCalls?.length) {
        for (const call of msg.toolCalls) {
          items.push({
            type: 'function_call',
            call_id: call.callId,
            name: call.name,
            arguments: JSON.stringify(call.args || {}),
          });
        }
      }
      continue;
    }
    if (msg.role === 'tool_round') {
      if (msg.toolCalls?.length) {
        for (const call of msg.toolCalls) {
          items.push({
            type: 'function_call',
            call_id: call.callId,
            name: call.name,
            arguments: JSON.stringify(call.args || {}),
          });
        }
      }
      if (msg.toolResults?.length) {
        for (const res of msg.toolResults) {
          items.push({
            type: 'function_call_output',
            call_id: res.callId,
            output: JSON.stringify(res.output ?? null),
          });
        }
      }
    }
  }
  return items;
}

function parseToolCalls(output: OpenAI.Responses.ResponseOutputItem[] | undefined): LLMToolCall[] {
  if (!Array.isArray(output)) return [];
  const calls: LLMToolCall[] = [];
  for (const item of output) {
    if (item && item.type === 'function_call') {
      let args: Record<string, unknown> = {};
      if (typeof item.arguments === 'string' && item.arguments.trim()) {
        try {
          args = JSON.parse(item.arguments) as Record<string, unknown>;
        } catch {
          args = {};
        }
      }
      calls.push({
        callId: item.call_id || item.id || `call_${calls.length + 1}`,
        name: item.name,
        args,
      });
    }
  }
  return calls;
}

function makeStrictJsonSchema(schema: LLMJsonSchema): Record<string, unknown> {
  return {
    type: 'object',
    properties: schema.properties,
    required: schema.required || Object.keys(schema.properties),
    additionalProperties: false,
  };
}

export class OpenAIResponsesProvider implements LLMProvider {
  readonly id = 'openai' as const;
  readonly capabilities: LLMProviderCapabilities = {
    toolCalling: true,
    structuredJson: true,
    responsesApi: true,
  };

  private client: OpenAI | null = null;
  private cachedKey = '';
  private cachedBaseUrl: string | null = null;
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
    return resolveProviderApiKey('openai');
  }

  getModel(): string {
    return resolveProviderModel('openai') || 'gpt-4.1-mini';
  }

  isConfigured(): boolean {
    return Boolean(this.getApiKey() && this.getModel());
  }

  private getClient(): OpenAI | null {
    if (this.testClientOverride !== undefined) return this.testClientOverride;
    const apiKey = this.getApiKey();
    if (!apiKey) {
      this.client = null;
      this.cachedKey = '';
      return null;
    }
    const baseUrl = env.llmBaseUrl || null;
    if (!this.client || this.cachedKey !== apiKey || this.cachedBaseUrl !== baseUrl) {
      this.client = new OpenAI({
        apiKey,
        ...(baseUrl ? { baseURL: baseUrl } : {}),
        timeout: env.llmTimeoutMs,
        maxRetries: 1,
      });
      this.cachedKey = apiKey;
      this.cachedBaseUrl = baseUrl;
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
    return sanitizeOpenAIError(err, this.getModel());
  }

  getDiagnostics(): LLMDiagnostics {
    const key = this.getApiKey();
    const keyPresent = Boolean(key);
    const keyLooksValidFormat = /^sk-[A-Za-z0-9_-]{20,}$/.test(key);
    const resolved = getResolvedLLMConfig();
    return {
      provider: 'openai',
      configured: this.isConfigured(),
      keyPresent,
      keyLooksValidFormat,
      keyLength: key.length,
      model: this.getModel(),
      configuredModel: resolved.model,
      baseUrl: env.llmBaseUrl || null,
      endpointMode: 'openai_responses_api',
      capabilities: this.capabilities,
      operational: keyPresent && this.operational,
      lastCheckedAt: this.lastCheckedAt,
      lastLatencyMs: this.lastLatencyMs,
      lastError: keyPresent ? this.lastError : 'OpenAI API key is not configured (set LLM_API_KEY or OPENAI_API_KEY).',
    };
  }

  async generate(request: LLMGenerateRequest): Promise<LLMGenerateResponse> {
    const client = this.getClient();
    if (!client) {
      const msg = 'OpenAI API key is not configured.';
      this.recordFailure(msg);
      throw new Error(msg);
    }
    const model = request.modelOverride || this.getModel();
    const start = Date.now();
    try {
      const response = await client.responses.create(
        {
          model,
          ...(request.systemInstruction ? { instructions: request.systemInstruction } : {}),
          input: toResponsesInput(request.messages),
          ...(request.tools?.length ? { tools: toResponsesTools(request.tools) } : {}),
        },
        request.timeoutMs ? { timeout: request.timeoutMs } : undefined
      );
      const latencyMs = Date.now() - start;
      const toolCalls = parseToolCalls(response.output);
      const text = (response.output_text || '').trim();
      this.recordSuccess(latencyMs);
      return {
        text,
        toolCalls,
        provider: 'openai',
        model: (response.model as string) || model,
        latencyMs,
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
    const client = this.getClient();
    if (!client) {
      const msg = 'OpenAI API key is not configured.';
      this.recordFailure(msg);
      throw new Error(msg);
    }
    const model = request.modelOverride || this.getModel();
    const start = Date.now();
    try {
      const response = await client.responses.create(
        {
          model,
          ...(request.systemInstruction ? { instructions: request.systemInstruction } : {}),
          input: [{ role: 'user', content: request.prompt }],
          text: {
            format: {
              type: 'json_schema',
              name: request.schemaName,
              ...(request.schemaDescription ? { description: request.schemaDescription } : {}),
              strict: true,
              schema: makeStrictJsonSchema(request.schema),
            },
          },
        },
        request.timeoutMs ? { timeout: request.timeoutMs } : undefined
      );
      const latencyMs = Date.now() - start;
      const parsed = JSON.parse(response.output_text || '{}') as T;
      this.recordSuccess(latencyMs);
      return {
        data: parsed,
        provider: 'openai',
        model: (response.model as string) || model,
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
    if (!client) {
      this.recordFailure('OPENAI_API_KEY / LLM_API_KEY is missing or empty.');
      return {
        provider: 'openai',
        connected: false,
        operational: false,
        model,
        latencyMs: null,
        checkedAt,
        sampleReply: null,
        endpointMode: 'openai_responses_api',
        error: this.lastError,
      };
    }

    if (
      !forceRefresh &&
      this.lastCheckedAt &&
      Date.now() - Date.parse(this.lastCheckedAt) < PROBE_CACHE_TTL_MS
    ) {
      return {
        provider: 'openai',
        connected: this.operational,
        operational: this.operational,
        model,
        latencyMs: this.lastLatencyMs,
        checkedAt: this.lastCheckedAt,
        sampleReply: this.operational ? 'cached_ok' : null,
        endpointMode: 'openai_responses_api',
        error: this.lastError,
      };
    }

    const start = Date.now();
    try {
      const response = await client.responses.create({
        model,
        input: 'Respond with the exact text: OPENAI_LIVE_OK',
      });
      const latencyMs = Date.now() - start;
      const text = (response.output_text || '').trim();
      if (!text) {
        this.recordFailure('OpenAI Responses API returned an empty response body.');
        return {
          provider: 'openai',
          connected: false,
          operational: false,
          model,
          latencyMs,
          checkedAt,
          sampleReply: null,
          endpointMode: 'openai_responses_api',
          error: this.lastError,
        };
      }
      this.recordSuccess(latencyMs);
      return {
        provider: 'openai',
        connected: true,
        operational: true,
        model: (response.model as string) || model,
        latencyMs,
        checkedAt,
        sampleReply: text.slice(0, 80),
        endpointMode: 'openai_responses_api',
        error: null,
      };
    } catch (err) {
      const latencyMs = Date.now() - start;
      this.recordFailure(err);
      return {
        provider: 'openai',
        connected: false,
        operational: false,
        model,
        latencyMs,
        checkedAt,
        sampleReply: null,
        endpointMode: 'openai_responses_api',
        error: this.lastError,
      };
    }
  }
}

export const openaiProvider = new OpenAIResponsesProvider();
