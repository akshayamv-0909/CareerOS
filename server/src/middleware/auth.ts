import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { env, isFirebaseConfigured } from '../config/env.js';
import { DEMO_FRESH_UID, DEMO_STUDENT_UID } from '../data/demoStudent.js';
import { getFirebaseRuntimeStatus, store, verifyFirebaseToken } from '../services/store.js';

export interface AuthenticatedRequest extends Request {
  authUser?: {
    uid: string;
    email: string;
    display_name: string;
    role: 'student' | 'admin';
    isDemo: boolean;
    authProvider: 'firebase' | 'local' | 'demo';
  };
}

// Ephemeral fallback secret for local demo mode only (overridden by SESSION_SECRET in prod)
const LOCAL_TOKEN_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

export function signLocalToken(payload: { uid: string; email: string; display_name: string; role: 'student' | 'admin' }): string {
  const data = Buffer.from(JSON.stringify({ ...payload, iat: Date.now() })).toString('base64url');
  const sig = crypto.createHmac('sha256', LOCAL_TOKEN_SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}

export function verifyLocalToken(
  token: string
): { uid: string; email: string; display_name: string; role: 'student' | 'admin' } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  const expected = crypto.createHmac('sha256', LOCAL_TOKEN_SECRET).update(data).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    return JSON.parse(Buffer.from(data, 'base64url').toString('utf-8'));
  } catch {
    return null;
  }
}

export async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

    if (bearer) {
      const looksLikeJwt = bearer.split('.').length === 3;

      // 1. Try Firebase token when Firebase Admin SDK is initialized
      if (isFirebaseConfigured() && getFirebaseRuntimeStatus().initialized) {
        try {
          const decoded = await verifyFirebaseToken(bearer);
          if (decoded) {
            const email = (decoded.email || '').toLowerCase();
            req.authUser = {
              uid: decoded.uid,
              email,
              display_name: decoded.name || email.split('@')[0] || 'Student',
              role: env.adminEmails.includes(email) ? 'admin' : 'student',
              isDemo: false,
              authProvider: 'firebase',
            };
            return next();
          }
        } catch (err) {
          if (looksLikeJwt) {
            console.warn('Firebase token verification failed:', err instanceof Error ? err.message : err);
            return res.status(401).json({
              error: 'Invalid or expired Firebase session token. Please sign in again.',
            });
          }
        }
      } else if (looksLikeJwt) {
        return res.status(401).json({
          error:
            'Backend Firebase Admin SDK is not configured on the server (missing FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, or FIREBASE_PRIVATE_KEY). Add server Firebase credentials or use Demo Workspace.',
        });
      }

      // 2. Try local signed session token
      const localPayload = verifyLocalToken(bearer);
      if (localPayload) {
        const userRecord = await store.getLocalUserByUid(localPayload.uid);
        if (userRecord) {
          req.authUser = {
            uid: userRecord.uid,
            email: userRecord.email,
            display_name: userRecord.display_name,
            role: userRecord.role,
            isDemo: false,
            authProvider: 'local',
          };
          return next();
        }
      }
    }

    // 3. Explicit Demo Workspace UIDs only (never allow arbitrary UID impersonation)
    const demoUid = String(req.headers['x-demo-user-id'] || '').trim();
    if (demoUid === DEMO_STUDENT_UID || demoUid === DEMO_FRESH_UID) {
      req.authUser = {
        uid: demoUid,
        email: demoUid === DEMO_STUDENT_UID ? 'ananya.demo@careeros.local' : 'new.student@careeros.local',
        display_name: demoUid === DEMO_STUDENT_UID ? 'Ananya Sharma (Demo)' : 'New Student (Onboarding)',
        role: 'student',
        isDemo: true,
        authProvider: 'demo',
      };
      return next();
    }

    return res.status(401).json({ error: 'Authentication required. Sign in or enter Demo Workspace.' });
  } catch (err) {
    return res.status(401).json({ error: 'Invalid authentication credentials.' });
  }
}
