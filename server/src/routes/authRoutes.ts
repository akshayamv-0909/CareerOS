import { Router } from 'express';
import { z } from 'zod';
import { isFirebaseConfigured } from '../config/env.js';
import { requireAuth, signLocalToken, type AuthenticatedRequest } from '../middleware/auth.js';
import { store } from '../services/store.js';

export const authRouter = Router();

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  display_name: z.string().min(2, 'Name must be at least 2 characters').max(80),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

authRouter.post('/register', async (req, res) => {
  if (isFirebaseConfigured()) {
    return res.status(400).json({
      error: 'Firebase Auth is enabled. Please register through Firebase Authentication on the client.',
    });
  }
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration data' });
  }
  try {
    const user = await store.registerLocalUser(
      parsed.data.email,
      parsed.data.password,
      parsed.data.display_name
    );
    const token = signLocalToken({
      uid: user.uid,
      email: user.email,
      display_name: user.display_name,
      role: user.role,
    });
    return res.status(201).json({
      token,
      user: {
        uid: user.uid,
        email: user.email,
        display_name: user.display_name,
        role: user.role,
        isDemo: false,
        authProvider: 'local',
      },
    });
  } catch (err) {
    return res.status(409).json({ error: err instanceof Error ? err.message : 'Registration failed' });
  }
});

authRouter.post('/login', async (req, res) => {
  if (isFirebaseConfigured()) {
    return res.status(400).json({
      error: 'Firebase Auth is enabled. Please sign in through Firebase Authentication on the client.',
    });
  }
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Valid email and password are required.' });
  }
  try {
    const user = await store.loginLocalUser(parsed.data.email, parsed.data.password);
    const token = signLocalToken({
      uid: user.uid,
      email: user.email,
      display_name: user.display_name,
      role: user.role,
    });
    return res.json({
      token,
      user: {
        uid: user.uid,
        email: user.email,
        display_name: user.display_name,
        role: user.role,
        isDemo: false,
        authProvider: 'local',
      },
    });
  } catch (err) {
    return res.status(401).json({ error: err instanceof Error ? err.message : 'Login failed' });
  }
});

authRouter.get('/session', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const authUser = req.authUser!;
    if (!authUser.isDemo) {
      await store.ensureStudentProfile(authUser.uid, authUser.email, authUser.display_name);
    }
    res.json({ user: authUser });
  } catch (err) {
    next(err);
  }
});
