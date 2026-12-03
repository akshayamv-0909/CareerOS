import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../services/api';
import { useAuth } from './AuthContext';
import type {
  AgentContextPayload,
  AgentMessage,
  AgentModuleName,
  AgentSelectedRecord,
} from '@shared/types';

interface AgentContextValue {
  context: AgentContextPayload;
  drawerOpen: boolean;
  messages: AgentMessage[];
  loadingHistory: boolean;
  sending: boolean;
  error: string | null;
  openDrawer: (selected?: AgentSelectedRecord | null) => void;
  closeDrawer: () => void;
  setModuleContext: (activeModule: AgentModuleName, selectedRecord?: AgentSelectedRecord | null) => void;
  sendMessage: (message: string) => Promise<void>;
  confirmAction: (actionId: string, decision: 'confirm' | 'cancel') => Promise<void>;
  clearHistory: () => Promise<void>;
}

const AgentContext = createContext<AgentContextValue | null>(null);

export function AgentProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [context, setContext] = useState<AgentContextPayload>({
    activeModule: 'overview',
    selectedRecord: null,
  });
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [messages, setMessages] = useState<AgentMessage[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    if (!user) return;
    setLoadingHistory(true);
    try {
      const res = await apiFetch<{ messages: AgentMessage[] }>('/api/agent/history');
      setMessages(res.messages || []);
    } catch {
      // non-fatal
    } finally {
      setLoadingHistory(false);
    }
  }, [user]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const setModuleContext = useCallback(
    (activeModule: AgentModuleName, selectedRecord?: AgentSelectedRecord | null) => {
      setContext({ activeModule, selectedRecord: selectedRecord ?? null });
    },
    []
  );

  const openDrawer = useCallback((selected?: AgentSelectedRecord | null) => {
    if (selected !== undefined) {
      setContext((prev) => ({ ...prev, selectedRecord: selected }));
    }
    setDrawerOpen(true);
  }, []);

  const closeDrawer = useCallback(() => setDrawerOpen(false), []);

  const sendMessage = useCallback(
    async (message: string) => {
      const trimmed = message.trim();
      if (!trimmed) return;
      setSending(true);
      setError(null);
      try {
        const res = await apiFetch<{ messages: AgentMessage[] }>('/api/agent/chat', {
          method: 'POST',
          body: JSON.stringify({ message: trimmed, context }),
        });
        setMessages(res.messages);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to contact AI Career Companion');
      } finally {
        setSending(false);
      }
    },
    [context]
  );

  const confirmAction = useCallback(async (actionId: string, decision: 'confirm' | 'cancel') => {
    setSending(true);
    setError(null);
    try {
      const res = await apiFetch<{ messages: AgentMessage[] }>('/api/agent/confirm', {
        method: 'POST',
        body: JSON.stringify({ action_id: actionId, decision }),
      });
      setMessages(res.messages);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process confirmation');
    } finally {
      setSending(false);
    }
  }, []);

  const clearHistory = useCallback(async () => {
    await apiFetch('/api/agent/history', { method: 'DELETE' });
    setMessages([]);
  }, []);

  const value = useMemo(
    () => ({
      context,
      drawerOpen,
      messages,
      loadingHistory,
      sending,
      error,
      openDrawer,
      closeDrawer,
      setModuleContext,
      sendMessage,
      confirmAction,
      clearHistory,
    }),
    [
      context,
      drawerOpen,
      messages,
      loadingHistory,
      sending,
      error,
      openDrawer,
      closeDrawer,
      setModuleContext,
      sendMessage,
      confirmAction,
      clearHistory,
    ]
  );

  return <AgentContext.Provider value={value}>{children}</AgentContext.Provider>;
}

export function useAgent() {
  const ctx = useContext(AgentContext);
  if (!ctx) throw new Error('useAgent must be used inside AgentProvider');
  return ctx;
}

export function useAgentModule(
  activeModule: AgentModuleName,
  selectedRecord?: AgentSelectedRecord | null
) {
  const { setModuleContext } = useAgent();
  const key = `${activeModule}:${selectedRecord?.kind || ''}:${selectedRecord?.id || ''}`;
  useEffect(() => {
    setModuleContext(activeModule, selectedRecord ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}
