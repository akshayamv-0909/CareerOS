import type { LLMProviderId } from '../../../../shared/types.js';

export type LLMJsonSchemaPropertyType = 'string' | 'boolean' | 'number' | 'integer' | 'array' | 'object';

export interface LLMJsonSchemaProperty {
  type: LLMJsonSchemaPropertyType;
  description?: string;
  items?: LLMJsonSchemaProperty;
  properties?: Record<string, LLMJsonSchemaProperty>;
  required?: string[];
  additionalProperties?: boolean;
}

export interface LLMJsonSchema {
  type: 'object';
  properties: Record<string, LLMJsonSchemaProperty>;
  required?: string[];
  additionalProperties?: boolean;
}

export interface LLMToolDefinition {
  name: string;
  description: string;
  parameters: LLMJsonSchema;
  requiresConfirmation?: boolean;
}

export interface LLMToolCall {
  callId: string;
  name: string;
  args: Record<string, unknown>;
}

export interface LLMToolResult {
  callId: string;
  name: string;
  output: unknown;
}

export interface LLMMessage {
  role: 'user' | 'assistant' | 'tool_round';
  text?: string;
  toolCalls?: LLMToolCall[];
  toolResults?: LLMToolResult[];
  rawModelParts?: unknown[];
}

export interface LLMProviderCapabilities {
  toolCalling: boolean;
  structuredJson: boolean;
  responsesApi: boolean;
}

export interface LLMGenerateRequest {
  systemInstruction?: string;
  messages: LLMMessage[];
  tools?: LLMToolDefinition[];
  modelOverride?: string;
  timeoutMs?: number;
}

export interface LLMGenerateResponse {
  text: string;
  toolCalls: LLMToolCall[];
  provider: LLMProviderId;
  model: string;
  latencyMs: number;
  rawModelParts?: unknown[];
  raw?: unknown;
}

export interface LLMStructuredJsonRequest {
  systemInstruction?: string;
  prompt: string;
  schemaName: string;
  schemaDescription?: string;
  schema: LLMJsonSchema;
  modelOverride?: string;
  timeoutMs?: number;
}

export interface LLMStructuredJsonResponse<T> {
  data: T;
  provider: LLMProviderId;
  model: string;
  latencyMs: number;
}

export interface LLMProbeResult {
  provider: LLMProviderId;
  connected: boolean;
  operational: boolean;
  model: string;
  latencyMs: number | null;
  checkedAt: string;
  sampleReply: string | null;
  endpointMode: string;
  error: string | null;
}

export interface LLMDiagnostics {
  provider: LLMProviderId;
  configured: boolean;
  keyPresent: boolean;
  keyLooksValidFormat: boolean;
  keyLength: number;
  model: string;
  configuredModel: string;
  baseUrl: string | null;
  endpointMode: string;
  capabilities: LLMProviderCapabilities;
  operational: boolean;
  lastCheckedAt: string | null;
  lastLatencyMs: number | null;
  lastError: string | null;
}

export interface LLMProvider {
  readonly id: LLMProviderId;
  readonly capabilities: LLMProviderCapabilities;
  isConfigured(): boolean;
  getModel(): string;
  getDiagnostics(): LLMDiagnostics;
  generate(request: LLMGenerateRequest): Promise<LLMGenerateResponse>;
  generateStructuredJson<T>(request: LLMStructuredJsonRequest): Promise<LLMStructuredJsonResponse<T>>;
  probe(forceRefresh?: boolean): Promise<LLMProbeResult>;
  sanitizeError(err: unknown): string;
  clearState(): void;
}
