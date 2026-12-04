import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bot, Check, Maximize2, Send, Trash2, X } from 'lucide-react';
import { useAgent } from '../../context/AgentContext';
import { useAuth } from '../../context/AuthContext';
import { Badge, Button } from '../ui/Primitives';
import { ErrorBanner } from '../ui/States';

const QUICK_PROMPTS: Record<string, string[]> = {
  overview: ['What should I focus on next?', 'Generate my weekly action plan'],
  discover: ['Compare my top career matches', 'Explain missing skills for my top role'],
  roadmap: ['Create a weekly plan for my next milestone', 'Recommend courses for my missing skills'],
  learn: ['Find courses for my missing skills', 'Create a weekly learning plan'],
  build: ['Recommend a portfolio project for my target career'],
  opportunities: ['Which open opportunities fit my skills?'],
  identity: ['Review my latest resume gaps'],
  jobs: ['Compare internships against my current skills'],
  applications: ['How ready am I for my saved applications?'],
  profile: ['Analyse my skill gap for my target career'],
  companion: ['What should I do this week?', 'Match my skills against available internships'],
};

function FormattedMessage({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return (
    <div className="whitespace-pre-wrap">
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

export function ContextualAgentDrawer() {
  const { status } = useAuth();
  const {
    context,
    drawerOpen,
    messages,
    sending,
    error,
    closeDrawer,
    sendMessage,
    confirmAction,
    clearHistory,
  } = useAgent();
  const [input, setInput] = useState('');
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeDrawer();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen, closeDrawer]);

  useEffect(() => {
    if (drawerOpen) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [drawerOpen, messages.length]);

  if (!drawerOpen) return null;

  const baseSuggestions = QUICK_PROMPTS[context.activeModule] || QUICK_PROMPTS.overview;
  const suggestions = context.selectedRecord
    ? [`Analyse "${context.selectedRecord.title}" against my profile`, ...baseSuggestions.slice(0, 1)]
    : baseSuggestions;

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || sending) return;
    const text = input;
    setInput('');
    await sendMessage(text);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="AI Career Companion"
      className="fixed inset-0 z-50 flex justify-end"
    >
      <div
        className="flex-1 bg-[#172C43]/30"
        onClick={closeDrawer}
        aria-hidden="true"
      />
      <aside className="w-full max-w-md bg-white border-l border-[#E1E5E2] h-full flex flex-col">
        {/* Header */}
        <div className="px-4 py-3 border-b border-[#E1E5E2] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-md bg-[#172C43] text-white flex items-center justify-center">
              <Bot className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[#172C43]">AI Career Companion</h2>
              <p className="text-[11px] text-[#3E5266]">
                {(status?.llmOperational ?? status?.geminiOperational)
                  ? `${status?.llmProvider === 'openai' ? 'OpenAI' : status?.llmProvider === 'compatible' ? 'Compatible LLM' : 'Gemini'} Verified (${status?.llmModel || status?.geminiModel})`
                  : (status?.llmConfigured ?? status?.geminiConfigured)
                  ? `Fallback Active (${status?.llmError || status?.geminiError || 'Check AI Key/Quota'})`
                  : 'Demo Tool Router (Offline AI)'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <Link
              to="/app/companion"
              onClick={closeDrawer}
              className="p-1.5 text-[#3E5266] hover:text-[#172C43] rounded"
              title="Open full page"
              aria-label="Open full page"
            >
              <Maximize2 className="w-4 h-4" aria-hidden="true" />
            </Link>
            <button
              type="button"
              onClick={clearHistory}
              className="p-1.5 text-[#3E5266] hover:text-[#172C43] rounded"
              title="Clear history"
              aria-label="Clear history"
            >
              <Trash2 className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={closeDrawer}
              className="p-1.5 text-[#3E5266] hover:text-[#172C43] rounded"
              aria-label="Close assistant"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Active Context Strip */}
        <div className="px-4 py-2 bg-[#F5F6F4] border-b border-[#E1E5E2] flex flex-wrap items-center gap-1.5 text-[11px]">
          <Badge tone="navy">Module: {context.activeModule}</Badge>
          {context.selectedRecord && (
            <Badge tone="sage">
              Selected {context.selectedRecord.kind}: {context.selectedRecord.title}
            </Badge>
          )}
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {error && <ErrorBanner message={error} />}

          {messages.length === 0 && (
            <div className="p-3.5 bg-[#F5F6F4] border border-[#E1E5E2] rounded-md text-xs text-[#263F58] space-y-2">
              <p className="font-medium text-[#172C43]">
                Central Contextual Agent ready on {context.activeModule}.
              </p>
              <p>
                Ask about your skill gaps, roadmap milestones, courses, projects, resume feedback,
                or selected items. All advice reads from your saved profile and dataset records.
              </p>
            </div>
          )}

          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`p-3 rounded-md text-xs leading-relaxed border ${
                msg.role === 'user'
                  ? 'bg-[#172C43] text-white border-[#172C43] ml-8'
                  : 'bg-[#F5F6F4] text-[#172C43] border-[#E1E5E2] mr-4'
              }`}
            >
              {msg.role === 'assistant' && (
                <div className="mb-1.5">
                  <Badge tone={msg.mode !== 'demo_tool_router' ? 'sage' : 'amber'}>
                    {msg.mode === 'openai'
                      ? 'OpenAI Responses API'
                      : msg.mode === 'gemini'
                      ? 'Gemini AI'
                      : msg.mode === 'compatible'
                      ? 'Compatible LLM'
                      : (status?.llmConfigured ?? status?.geminiConfigured)
                      ? 'Fallback Tool Router'
                      : 'Demo Tool Router'}
                  </Badge>
                </div>
              )}
              <FormattedMessage text={msg.content} />

              {msg.tools_used && msg.tools_used.length > 0 && (
                <div className="mt-2 pt-2 border-t border-[#E1E5E2] flex flex-wrap gap-1">
                  {msg.tools_used.map((t) => (
                    <span
                      key={t}
                      className="font-mono text-[10px] px-1.5 py-0.5 bg-white border border-[#E1E5E2] rounded text-[#4A6075]"
                    >
                      {t}()
                    </span>
                  ))}
                </div>
              )}

              {msg.pending_action && (
                <div className="mt-2.5 p-2.5 bg-white border border-[#C9DBD1] rounded space-y-2">
                  <p className="font-semibold text-[#172C43]">Confirm Proposed Action</p>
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
                        Confirm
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

        {/* Suggestions + Input */}
        <div className="p-3 border-t border-[#E1E5E2] bg-white space-y-2.5">
          <div className="flex flex-wrap gap-1.5">
            {suggestions.map((s) => (
              <button
                key={s}
                type="button"
                disabled={sending}
                onClick={() => sendMessage(s)}
                className="text-[11px] px-2 py-1 bg-[#F5F6F4] hover:bg-[#E8F0EB] border border-[#E1E5E2] rounded text-[#263F58]"
              >
                {s}
              </button>
            ))}
          </div>
          <form onSubmit={handleSend} className="flex gap-2">
            <input
              type="text"
              aria-label="Message AI Career Companion"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask CareerOS Companion..."
              className="flex-1 px-3 py-2 text-xs bg-white border border-[#CBD2CE] rounded-md focus:outline-none focus:border-[#3E6358]"
            />
            <Button
              type="submit"
              variant="secondary"
              size="sm"
              aria-label="Send message"
              disabled={sending || !input.trim()}
            >
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
            </Button>
          </form>
        </div>
      </aside>
    </div>
  );
}
