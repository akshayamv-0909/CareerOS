import React, { useEffect, useRef, useState } from 'react';
import { Bot, Check, Send, Trash2 } from 'lucide-react';
import { useAgent, useAgentModule } from '../../context/AgentContext';
import { useAuth } from '../../context/AuthContext';
import { Badge, Button, PageHeader, Panel } from '../../components/ui/Primitives';
import { ErrorBanner } from '../../components/ui/States';

const ALL_TOOLS = [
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
];

function FormattedMessage({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return (
    <div className="whitespace-pre-wrap text-xs sm:text-sm leading-relaxed">
      {parts.map((part, idx) =>
        part.startsWith('**') && part.endsWith('**') ? (
          <strong key={idx} className="font-semibold">
            {part.slice(2, -2)}
          </strong>
        ) : (
          <React.Fragment key={idx}>{part}</React.Fragment>
        )
      )}
    </div>
  );
}

export function CompanionPage() {
  useAgentModule('companion', null);
  const { status } = useAuth();
  const { messages, sending, error, sendMessage, confirmAction, clearHistory } = useAgent();
  const [input, setInput] = useState('');
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || sending) return;
    const text = input;
    setInput('');
    await sendMessage(text);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Central Intelligence · Module 08"
        title="AI Career Companion"
        description="One central assistant connected to your student profile, datasets, and all 11 specialized backend tools across Discover, Career Development, and Career Launch."
        actions={
          <div className="flex items-center gap-2">
            <Badge tone={(status?.llmOperational ?? status?.geminiOperational) ? 'sage' : 'amber'}>
              {(status?.llmOperational ?? status?.geminiOperational)
                ? `${status?.llmProvider === 'openai' ? 'OpenAI' : status?.llmProvider === 'compatible' ? 'Compatible LLM' : 'Gemini'} Verified (${status?.llmModel || status?.geminiModel})`
                : (status?.llmConfigured ?? status?.geminiConfigured)
                ? `${status?.llmProvider === 'openai' ? 'OpenAI' : status?.llmProvider === 'compatible' ? 'LLM' : 'Gemini'} Fallback Active (${status?.llmError || status?.geminiError || 'Check Key/Quota'})`
                : 'Demo Tool Router (AI Key Unset)'}
            </Badge>
            <Button size="sm" variant="outline" onClick={clearHistory}>
              <Trash2 className="w-3.5 h-3.5" />
              Clear Chat
            </Button>
          </div>
        }
      />

      <div className="grid lg:grid-cols-12 gap-5 items-start">
        <Panel className="lg:col-span-8 flex flex-col min-h-[520px]" padding="none">
          <div className="flex-1 p-5 space-y-3 overflow-y-auto max-h-[540px]">
            {error && <ErrorBanner message={error} />}

            {messages.length === 0 && (
              <div className="p-4 bg-[#F5F6F4] border border-[#E1E5E2] rounded-md text-xs text-[#263F58] space-y-2">
                <p className="font-semibold text-[#172C43]">
                  Start a conversation with your Career Companion
                </p>
                <p>
                  Try asking: &ldquo;I know Python and SQL. What should I learn next?&rdquo;,
                  &ldquo;Match internships to my profile&rdquo;, or &ldquo;Create a weekly plan
                  for my roadmap&rdquo;.
                </p>
              </div>
            )}

            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`p-3.5 rounded-md text-sm border ${
                  msg.role === 'user'
                    ? 'bg-[#172C43] text-white border-[#172C43] ml-12'
                    : 'bg-[#F5F6F4] text-[#172C43] border-[#E1E5E2] mr-8'
                }`}
              >
                {msg.role === 'assistant' && (
                  <div className="mb-2">
                    <Badge tone={msg.mode !== 'demo_tool_router' ? 'sage' : 'amber'}>
                      {msg.mode === 'openai'
                        ? 'OpenAI Responses API'
                        : msg.mode === 'gemini'
                        ? 'Gemini AI'
                        : msg.mode === 'compatible'
                        ? 'Compatible LLM'
                        : (status?.llmConfigured ?? status?.geminiConfigured)
                        ? 'Fallback Tool Router (AI Unavailable)'
                        : 'Demo Tool Router'}
                    </Badge>
                  </div>
                )}
                <FormattedMessage text={msg.content} />

                {msg.tools_used && msg.tools_used.length > 0 && (
                  <div className="mt-2.5 pt-2 border-t border-[#E1E5E2] flex flex-wrap gap-1.5">
                    {msg.tools_used.map((tool) => (
                      <span
                        key={tool}
                        className="font-mono text-[11px] px-1.5 py-0.5 bg-white border border-[#E1E5E2] rounded text-[#4A6075]"
                      >
                        {tool}()
                      </span>
                    ))}
                  </div>
                )}

                {msg.pending_action && (
                  <div className="mt-3 p-3 bg-white border border-[#C9DBD1] rounded-md space-y-2 text-xs">
                    <p className="font-semibold text-[#172C43]">Confirmation Required</p>
                    <p className="text-[#263F58]">{msg.pending_action.summary}</p>
                    {msg.pending_action.status === 'pending' ? (
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={sending}
                          onClick={() => confirmAction(msg.pending_action!.action_id, 'confirm')}
                        >
                          <Check className="w-3.5 h-3.5" />
                          Confirm & Save
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={sending}
                          onClick={() => confirmAction(msg.pending_action!.action_id, 'cancel')}
                        >
                          Cancel
                        </Button>
                      </div>
                    ) : (
                      <Badge tone={msg.pending_action.status === 'confirmed' ? 'sage' : 'neutral'}>
                        {msg.pending_action.status}
                      </Badge>
                    )}
                  </div>
                )}
              </div>
            ))}
            <div ref={bottomRef} />
          </div>

          <form
            onSubmit={handleSubmit}
            className="p-4 border-t border-[#E1E5E2] bg-[#F5F6F4] flex gap-2"
          >
            <input
              type="text"
              aria-label="Ask AI Career Companion"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about skill gaps, courses, projects, opportunities, resume, or internships..."
              className="flex-1 px-3 py-2 text-sm bg-white border border-[#CBD2CE] rounded-md focus:outline-none focus:border-[#3E6358]"
            />
            <Button type="submit" variant="secondary" disabled={sending || !input.trim()}>
              <Send className="w-4 h-4" />
              {sending ? 'Thinking...' : 'Send'}
            </Button>
          </form>
        </Panel>

        <div className="lg:col-span-4 space-y-4">
          <Panel className="space-y-3">
            <div className="flex items-center gap-2">
              <Bot className="w-4 h-4 text-[#527C70]" />
              <h2 className="text-sm font-semibold text-[#172C43]">11 Connected Backend Tools</h2>
            </div>
            <p className="text-xs text-[#4A6075] leading-relaxed">
              The central agent queries real student and catalog records via these functions and
              requests confirmation before modifying your roadmap or weekly plan.
            </p>
            <div className="flex flex-wrap gap-1.5">
              {ALL_TOOLS.map((t) => (
                <span
                  key={t}
                  className="font-mono text-[11px] px-2 py-0.5 bg-[#F5F6F4] border border-[#E1E5E2] rounded text-[#263F58]"
                >
                  {t}
                </span>
              ))}
            </div>
          </Panel>

          <Panel className="space-y-2">
            <h2 className="text-sm font-semibold text-[#172C43]">Quick Prompts</h2>
            {[
              'What should I do today based on my roadmap?',
              'What deadlines are approaching and am I falling behind?',
              'Which skills am I missing and which course should I complete next?',
              'Which internships match my current profile?',
              'Generate a 3-task weekly career plan for me.',
            ].map((q) => (
              <button
                key={q}
                type="button"
                disabled={sending}
                onClick={() => sendMessage(q)}
                className="w-full text-left text-xs p-2.5 bg-[#F5F6F4] hover:bg-[#E8F0EB] border border-[#E1E5E2] rounded-md text-[#172C43]"
              >
                {q}
              </button>
            ))}
          </Panel>
        </div>
      </div>
    </div>
  );
}
