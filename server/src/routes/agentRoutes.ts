import crypto from 'crypto';
import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { confirmAgentAction, runAgentTurn } from '../services/agentTools.js';
import { store } from '../services/store.js';
import type { AgentContextPayload, AgentMessage, AgentPendingAction } from '../../../shared/types.js';

export const agentRouter = Router();
agentRouter.use(requireAuth);

const chatSchema = z.object({
  message: z.string().min(1).max(2000),
  context: z
    .object({
      activeModule: z.enum([
        'overview',
        'discover',
        'roadmap',
        'learn',
        'build',
        'opportunities',
        'identity',
        'jobs',
        'applications',
        'companion',
        'profile',
      ]),
      selectedRecord: z
        .object({
          kind: z.enum(['career', 'course', 'project', 'opportunity', 'job', 'milestone', 'resume']),
          id: z.string(),
          title: z.string(),
          summary: z.string().optional(),
          data: z.record(z.unknown()).optional(),
        })
        .nullable()
        .optional(),
    })
    .default({ activeModule: 'companion' }),
});

agentRouter.get('/history', async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const messages = await store.getAgentMessages(user.uid);
  res.json({ messages });
});

agentRouter.delete('/history', async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  await store.saveAgentMessages(user.uid, []);
  res.json({ ok: true });
});

agentRouter.post('/chat', async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const parsed = chatSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid chat request' });
  }

  const userMsg: AgentMessage = {
    id: `msg-${crypto.randomUUID().slice(0, 8)}`,
    role: 'user',
    content: parsed.data.message,
    context: parsed.data.context as AgentContextPayload,
    mode: 'gemini',
    timestamp: new Date().toISOString(),
  };

  const history = await store.getAgentMessages(user.uid);
  const assistantMsg = await runAgentTurn(
    user.uid,
    parsed.data.message,
    parsed.data.context as AgentContextPayload,
    history
  );

  const nextHistory = [...history, userMsg, assistantMsg].slice(-40);
  await store.saveAgentMessages(user.uid, nextHistory);

  res.json({ reply: assistantMsg, messages: nextHistory });
});

agentRouter.post('/confirm', async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const actionId = String(req.body?.action_id || '').trim();
  const decision = req.body?.decision === 'cancel' ? 'cancel' : 'confirm';

  const history = await store.getAgentMessages(user.uid);
  const msgIdx = history.findIndex((m) => m.pending_action?.action_id === actionId);
  if (msgIdx === -1 || !history[msgIdx].pending_action) {
    return res.status(404).json({ error: 'Pending action not found.' });
  }

  const pending = history[msgIdx].pending_action as AgentPendingAction;
  if (pending.status !== 'pending') {
    return res.status(400).json({ error: 'This action has already been processed.' });
  }

  if (decision === 'cancel') {
    pending.status = 'cancelled';
    const cancelNotice: AgentMessage = {
      id: `msg-${crypto.randomUUID().slice(0, 8)}`,
      role: 'assistant',
      content: `Cancelled: "${pending.summary}". No changes were saved.`,
      mode: history[msgIdx].mode,
      timestamp: new Date().toISOString(),
    };
    const nextHistory = [...history, cancelNotice];
    await store.saveAgentMessages(user.uid, nextHistory);
    return res.json({ ok: true, status: 'cancelled', messages: nextHistory });
  }

  try {
    const result = await confirmAgentAction(user.uid, pending);
    pending.status = 'confirmed';
    const confirmNotice: AgentMessage = {
      id: `msg-${crypto.randomUUID().slice(0, 8)}`,
      role: 'assistant',
      content: result.message,
      mode: history[msgIdx].mode,
      timestamp: new Date().toISOString(),
    };
    const nextHistory = [...history, confirmNotice];
    await store.saveAgentMessages(user.uid, nextHistory);
    return res.json({ ok: true, status: 'confirmed', result, messages: nextHistory });
  } catch (err) {
    return res.status(400).json({ error: err instanceof Error ? err.message : 'Action failed' });
  }
});
