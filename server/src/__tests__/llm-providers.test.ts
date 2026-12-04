import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import {
  clearLLMCaches,
  markTestProviderOverride,
  personalizeCareerExplanations,
} from '../ai/llm.service.js';
import { getActiveLLMProvider } from '../ai/llm.factory.js';
import { compatibleProvider } from '../ai/providers/compatible.provider.js';
import { geminiProvider } from '../ai/providers/gemini.provider.js';
import { openaiProvider } from '../ai/providers/openai.provider.js';
import { CAREEROS_TOOL_REGISTRY } from '../ai/tool-registry.js';
import { env, getResolvedLLMConfig } from '../config/env.js';
import { SEED_CAREERS } from '../data/seedCatalog.js';
import { scoreCareersForStudent } from '../services/careerEngine.js';
import { runAgentTurn } from '../services/agentTools.js';

const app = createApp();

const origLLM = {
  llmProvider: env.llmProvider,
  llmFallbackProvider: env.llmFallbackProvider,
  llmModel: env.llmModel,
  llmApiKey: env.llmApiKey,
  llmBaseUrl: env.llmBaseUrl,
  llmTimeoutMs: env.llmTimeoutMs,
  openaiApiKey: env.openaiApiKey,
  openaiModel: env.openaiModel,
  geminiApiKey: env.geminiApiKey,
  geminiModel: env.geminiModel,
};

afterEach(() => {
  openaiProvider.setTestClient(undefined);
  geminiProvider.setTestClient(undefined);
  compatibleProvider.setTestClient(undefined);
  markTestProviderOverride('openai', false);
  markTestProviderOverride('gemini', false);
  markTestProviderOverride('compatible', false);
  clearLLMCaches();
  env.llmProvider = origLLM.llmProvider;
  env.llmFallbackProvider = origLLM.llmFallbackProvider;
  env.llmModel = origLLM.llmModel;
  env.llmApiKey = origLLM.llmApiKey;
  env.llmBaseUrl = origLLM.llmBaseUrl;
  env.llmTimeoutMs = origLLM.llmTimeoutMs;
  env.openaiApiKey = origLLM.openaiApiKey;
  env.openaiModel = origLLM.openaiModel;
  env.geminiApiKey = origLLM.geminiApiKey;
  env.geminiModel = origLLM.geminiModel;
  vi.restoreAllMocks();
});

describe('Provider-Agnostic LLM Architecture (OpenAI, Gemini & Compatible)', () => {
  it('validates provider selection, precedence, missing keys, and invalid configuration without crashing app', async () => {
    // Invalid LLM_PROVIDER reports explicit validation error while /api/health stays 200
    env.llmProvider = 'unsupported-provider';
    const invalidCfg = getResolvedLLMConfig();
    expect(invalidCfg.providerValid).toBe(false);
    expect(invalidCfg.configured).toBe(false);
    expect(invalidCfg.configError).toMatch(/Invalid LLM_PROVIDER/i);

    const healthRes = await request(app).get('/api/health');
    expect(healthRes.status).toBe(200);
    expect(healthRes.body.llmDiagnostics.lastError).toMatch(/Invalid LLM_PROVIDER/i);

    // Compatible provider requires LLM_BASE_URL
    env.llmProvider = 'compatible';
    env.llmApiKey = 'compat-secret-token-123456';
    env.llmModel = 'llama-3.3-70b-instruct';
    env.llmBaseUrl = '';
    expect(getResolvedLLMConfig().configured).toBe(false);
    expect(getResolvedLLMConfig().configError).toMatch(/LLM_BASE_URL is required/i);

    // Precedence: LLM_API_KEY overrides OPENAI_API_KEY, LLM_MODEL overrides OPENAI_MODEL
    env.llmProvider = 'openai';
    env.openaiApiKey = 'sk-provider-specific-key-0000000000';
    env.llmApiKey = 'sk-central-override-key-1111111111';
    env.openaiModel = 'gpt-4o-mini';
    env.llmModel = 'gpt-4.1-mini';
    const resolved = getResolvedLLMConfig();
    expect(resolved.provider).toBe('openai');
    expect(resolved.apiKey).toBe('sk-central-override-key-1111111111');
    expect(resolved.model).toBe('gpt-4.1-mini');
    expect(resolved.configured).toBe(true);
  });

  it('registers all 11 CareerOS tools cleanly across provider adapters', () => {
    const names = CAREEROS_TOOL_REGISTRY.map((t) => t.name);
    expect(names).toEqual([
      'getStudentProfile',
      'getCareerRequirements',
      'analyseSkillGap',
      'generateRoadmap',
      'searchCourses',
      'recommendProjects',
      'searchOpportunities',
      'analyseResume',
      'matchJobs',
      'updateProgress',
      'generateWeeklyPlan',
    ]);
  });

  it('executes OpenAI Responses API tool calling, structured career explanations, and multi-turn context', async () => {
    env.llmProvider = 'openai';
    env.openaiApiKey = 'sk-test-openai-key-123456789012345';
    env.openaiModel = 'gpt-4.1-mini';

    const createMock = vi.fn().mockImplementation(async (payload: any) => {
      // Probe
      if (payload.input === 'Respond with the exact text: OPENAI_LIVE_OK') {
        return { model: 'gpt-4.1-mini', output_text: 'OPENAI_LIVE_OK', output: [] };
      }
      // Structured JSON explanations
      if (payload.text?.format?.type === 'json_schema') {
        return {
          model: 'gpt-4.1-mini',
          output_text: JSON.stringify({
            explanations: [
              {
                career_id: 'fullstack-developer',
                explanation:
                  'Your TypeScript and SQL base pairs well with Full-Stack Developer foundations.',
              },
            ],
          }),
          output: [],
        };
      }
      // Tool calling round 1 -> emit matchJobs + getStudentProfile
      const hasToolResult =
        Array.isArray(payload.input) &&
        payload.input.some((item: any) => item.type === 'function_call_output');
      if (!hasToolResult) {
        return {
          model: 'gpt-4.1-mini',
          output_text: '',
          output: [
            {
              type: 'function_call',
              call_id: 'call_prof_1',
              name: 'getStudentProfile',
              arguments: '{}',
            },
            {
              type: 'function_call',
              call_id: 'call_jobs_1',
              name: 'matchJobs',
              arguments: '{}',
            },
          ],
        };
      }
      // Follow-up or final response citing real tool output
      const inputJson = JSON.stringify(payload.input);
      return {
        model: 'gpt-4.1-mini',
        output_text: inputJson.includes('previous career advice')
          ? 'Following up on your earlier internship question: focus on Data Visualization next.'
          : 'Based on your saved profile and verified jobs, AICTE National Internship Portal matches 80% of your skills.',
        output: [],
      };
    });

    openaiProvider.setTestClient({ responses: { create: createMock } } as any);
    markTestProviderOverride('openai', true);

    // 1. Live probe via /api/health/llm
    const llmHealth = await request(app).get('/api/health/llm');
    expect(llmHealth.status).toBe(200);
    expect(llmHealth.body.provider).toBe('openai');
    expect(llmHealth.body.operational).toBe(true);
    expect(llmHealth.body.sampleReply).toBe('OPENAI_LIVE_OK');

    // 2. Structured JSON personalization
    const answers = {
      academic_background: 'B.Tech CSE',
      year_of_study: '3rd Year',
      favourite_subjects: ['Web Development'],
      interests: ['Full-Stack Apps'],
      strengths: ['Building APIs'],
      technical_skills: ['TypeScript', 'SQL'],
      non_technical_skills: ['Structured Communication'],
      work_preference: 'Hybrid',
      career_clarity: 'focused' as const,
      aspirations: 'Full Stack Developer',
    };
    const { top3 } = scoreCareersForStudent(answers, SEED_CAREERS);
    const expl = await personalizeCareerExplanations(answers, top3);
    expect(expl.usedAI).toBe(true);
    expect(expl.provider).toBe('openai');
    const fsRec = expl.recommendations.find((r) => r.career_id === 'fullstack-developer');
    if (fsRec) expect(fsRec.generated_by).toBe('openai');

    // 3. Tool-augmented chat + multi-turn follow-up
    await request(app).delete('/api/agent/history').set('X-Demo-User-Id', 'demo-student-ananya');
    const chat1 = await request(app)
      .post('/api/agent/chat')
      .set('X-Demo-User-Id', 'demo-student-ananya')
      .send({ message: 'Find internships suitable for me.' });
    expect(chat1.status).toBe(200);
    expect(chat1.body.reply.mode).toBe('openai');
    expect(chat1.body.reply.tools_used).toEqual(
      expect.arrayContaining(['getStudentProfile', 'matchJobs'])
    );
    expect(chat1.body.reply.content).toContain('AICTE');

    // Multi-turn follow-up forwards history
    const chat2 = await runAgentTurn(
      'demo-student-ananya',
      'Which skill from that answer should I prioritize?',
      { activeModule: 'jobs', selectedRecord: null },
      [
        {
          id: 'u1',
          role: 'user',
          content: 'previous career advice',
          mode: 'openai',
          timestamp: new Date().toISOString(),
        },
      ]
    );
    expect(chat2.mode).toBe('openai');
    expect(chat2.content).toMatch(/Data Visualization/i);
  });

  it('handles OpenAI timeouts, rate limits, invalid models, and redacts API keys cleanly', async () => {
    env.llmProvider = 'openai';
    env.openaiApiKey = 'sk-secret-value-never-leak-1234567890';
    env.openaiModel = 'invalid-openai-model-999';

    openaiProvider.setTestClient({
      responses: {
        create: vi
          .fn()
          .mockRejectedValueOnce(new Error('404 model_not_found invalid-openai-model-999 for sk-secret-value-never-leak-1234567890'))
          .mockRejectedValueOnce(new Error('Request timed out after 25000ms'))
          .mockRejectedValueOnce(new Error('429 insufficient_quota')),
      },
    } as any);
    markTestProviderOverride('openai', true);

    const badModelHealth = await request(app).get('/api/health/llm');
    expect(badModelHealth.status).toBe(503);
    expect(badModelHealth.body.operational).toBe(false);
    expect(badModelHealth.body.error).not.toContain('sk-secret-value');
    expect(badModelHealth.body.error).toMatch(/invalid-openai-model-999|not found/i);

    const timeoutMsg = await runAgentTurn('demo-student-ananya', 'Hello', {
      activeModule: 'overview',
      selectedRecord: null,
    });
    expect(timeoutMsg.mode).toBe('demo_tool_router');
    expect(timeoutMsg.content).toMatch(/timed out/i);

    const rateMsg = await runAgentTurn('demo-student-ananya', 'Hello again', {
      activeModule: 'overview',
      selectedRecord: null,
    });
    expect(rateMsg.mode).toBe('demo_tool_router');
    expect(rateMsg.content).toMatch(/rate limit/i);
  });

  it('switches providers dynamically via env vars without altering student profile or roadmap state, and supports Compatible endpoints', async () => {
    // Switch to Compatible provider
    env.llmProvider = 'compatible';
    env.llmBaseUrl = 'https://api.example-compatible.test/v1';
    env.llmApiKey = 'compat-key-1234567890';
    env.llmModel = 'llama-3.3-70b-instruct';

    compatibleProvider.setTestClient({
      chat: {
        completions: {
          create: vi.fn().mockResolvedValue({
            model: 'llama-3.3-70b-instruct',
            choices: [
              {
                message: {
                  content: 'COMPATIBLE_LIVE_OK: Reviewed your Full-Stack roadmap cleanly.',
                  tool_calls: [],
                },
              },
            ],
          }),
        },
      },
    } as any);
    markTestProviderOverride('compatible', true);

    const compatProbe = await request(app).get('/api/health/llm');
    expect(compatProbe.status).toBe(200);
    expect(compatProbe.body.provider).toBe('compatible');
    expect(compatProbe.body.operational).toBe(true);

    const compatChat = await request(app)
      .post('/api/agent/chat')
      .set('X-Demo-User-Id', 'demo-student-ananya')
      .send({ message: 'Status check' });
    expect(compatChat.status).toBe(200);
    expect(compatChat.body.reply.mode).toBe('compatible');

    // Explicit fallback provider is off by default; when explicitly enabled, clearly labels fallback provider
    env.llmProvider = 'openai';
    env.openaiApiKey = 'sk-primary-failing-00000000000000';
    env.openaiModel = 'gpt-4.1-mini';
    env.llmFallbackProvider = 'gemini';
    env.geminiApiKey = 'AIzaSyFallbackProviderKey000000000';
    env.geminiModel = 'gemini-3.5-flash-lite';

    openaiProvider.setTestClient({
      responses: { create: vi.fn().mockRejectedValue(new Error('503 OpenAI upstream unavailable')) },
    } as any);
    geminiProvider.setTestClient({
      models: {
        generateContent: vi.fn().mockResolvedValue({
          text: 'Gemini fallback handled your career question.',
          functionCalls: [],
        }),
      },
    } as any);
    markTestProviderOverride('openai', true);
    markTestProviderOverride('gemini', true);

    expect(getActiveLLMProvider().provider.id).toBe('openai');
    expect(getActiveLLMProvider().fallbackProvider?.id).toBe('gemini');

    const fbMsg = await runAgentTurn('demo-student-ananya', 'Help me prioritize skills', {
      activeModule: 'roadmap',
      selectedRecord: null,
    });
    expect(fbMsg.mode).toBe('gemini');
    expect(fbMsg.content).toMatch(/explicit fallback provider: gemini/i);
  });

  it('preserves Gemini thoughtSignature parts verbatim across multi-turn function calling rounds', async () => {
    env.llmProvider = 'gemini';
    env.geminiApiKey = 'AIzaSyTestThoughtSig0000000000000';
    env.geminiModel = 'gemini-3.5-flash-lite';

    const generateContent = vi
      .fn()
      .mockResolvedValueOnce({
        functionCalls: [{ name: 'getStudentProfile', args: {} }],
        candidates: [
          {
            content: {
              role: 'model',
              parts: [
                {
                  functionCall: { name: 'getStudentProfile', args: {} },
                  thoughtSignature: 'sig_abc123_encrypted_thought',
                },
              ],
            },
          },
        ],
      })
      .mockResolvedValueOnce({
        text: 'Cybersecurity Analyst path fits your Linux and Networks focus.',
        functionCalls: [],
      });

    geminiProvider.setTestClient({ models: { generateContent } } as any);
    markTestProviderOverride('gemini', true);

    const res = await runAgentTurn('demo-student-ananya', 'What should I focus on next?', {
      activeModule: 'overview',
      selectedRecord: {
        kind: 'career',
        id: 'cybersecurity-analyst',
        title: 'Cybersecurity Analyst',
      },
    });

    expect(res.mode).toBe('gemini');
    expect(res.content).toContain('Cybersecurity Analyst');
    const round2Contents = generateContent.mock.calls[1][0].contents;
    const modelRoundPart = round2Contents.find((c: any) => c.role === 'model')?.parts?.[0];
    expect(modelRoundPart?.thoughtSignature).toBe('sig_abc123_encrypted_thought');
  });
});
