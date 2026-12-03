import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onIdTokenChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updateProfile as firebaseUpdateProfile,
} from 'firebase/auth';
import { auth, formatFirebaseAuthError, googleProvider, isClientFirebaseConfigured } from '../config/firebase';
import {
  apiFetch,
  getStoredDemoUid,
  getStoredToken,
  setStoredDemoUid,
  setStoredToken,
} from '../services/api';
import type { ServiceStatus } from '@shared/types';

export const DEMO_POPULATED_UID = 'demo-student-ananya';
export const DEMO_FRESH_UID = 'demo-student-fresh';

export interface SessionUser {
  uid: string;
  email: string;
  display_name: string;
  role: 'student' | 'admin';
  isDemo: boolean;
  authProvider: 'firebase' | 'local' | 'demo';
}

interface AuthContextValue {
  user: SessionUser | null;
  status: ServiceStatus | null;
  loading: boolean;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (email: string, password: string, displayName: string) => Promise<void>;
  loginWithGoogle: () => Promise<void>;
  enterDemoMode: (variant?: 'populated' | 'fresh') => Promise<void>;
  resetDemoWorkspace: (variant: 'populated' | 'fresh') => Promise<void>;
  updateUserDisplayName: (displayName: string) => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [status, setStatus] = useState<ServiceStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const skipObserverRef = useRef(false);

  const loadStatus = useCallback(async () => {
    try {
      const s = await apiFetch<ServiceStatus>('/api/status');
      setStatus(s);
    } catch {
      // ignore initial status fetch failure
    }
  }, []);

  const restoreSession = useCallback(async (firebaseToken?: string | null) => {
    const token = firebaseToken || getStoredToken();
    const demoUid = getStoredDemoUid();
    if (!token && !demoUid) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const data = await apiFetch<{ user: SessionUser }>('/api/auth/session', {}, firebaseToken);
      setUser(data.user);
    } catch {
      setStoredToken(null);
      setStoredDemoUid(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  const verifySessionStrict = useCallback(async (idToken: string) => {
    try {
      const data = await apiFetch<{ user: SessionUser }>('/api/auth/session', {}, idToken);
      setStoredToken(idToken);
      setStoredDemoUid(null);
      setUser(data.user);
    } catch (err) {
      if (isClientFirebaseConfigured && auth) {
        await firebaseSignOut(auth).catch(() => {});
      }
      setStoredToken(null);
      setStoredDemoUid(null);
      setUser(null);
      throw err;
    }
  }, []);

  useEffect(() => {
    loadStatus();
    if (isClientFirebaseConfigured && auth) {
      const unsub = onIdTokenChanged(auth, async (fbUser) => {
        if (skipObserverRef.current) return;
        if (fbUser) {
          const idToken = await fbUser.getIdToken();
          setStoredToken(idToken);
          setStoredDemoUid(null);
          await restoreSession(idToken);
        } else {
          await restoreSession();
        }
      });
      return () => unsub();
    } else {
      restoreSession();
    }
  }, [loadStatus, restoreSession]);

  const loginWithEmail = async (email: string, password: string) => {
    if (isClientFirebaseConfigured && auth) {
      skipObserverRef.current = true;
      try {
        const cred = await signInWithEmailAndPassword(auth, email, password);
        const idToken = await cred.user.getIdToken();
        await verifySessionStrict(idToken);
        return;
      } catch (err) {
        throw new Error(formatFirebaseAuthError(err, 'Unable to sign in'));
      } finally {
        skipObserverRef.current = false;
      }
    }
    const res = await apiFetch<{ token: string; user: SessionUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setStoredDemoUid(null);
    setStoredToken(res.token);
    setUser(res.user);
  };

  const registerWithEmail = async (email: string, password: string, displayName: string) => {
    if (isClientFirebaseConfigured && auth) {
      skipObserverRef.current = true;
      try {
        const cred = await createUserWithEmailAndPassword(auth, email, password);
        await firebaseUpdateProfile(cred.user, { displayName });
        const idToken = await cred.user.getIdToken(true);
        await verifySessionStrict(idToken);
        return;
      } catch (err) {
        throw new Error(formatFirebaseAuthError(err, 'Registration failed'));
      } finally {
        skipObserverRef.current = false;
      }
    }
    const res = await apiFetch<{ token: string; user: SessionUser }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, password, display_name: displayName }),
    });
    setStoredDemoUid(null);
    setStoredToken(res.token);
    setUser(res.user);
  };

  const loginWithGoogle = async () => {
    if (!isClientFirebaseConfigured || !auth) {
      throw new Error('Google Sign-In requires Firebase Web SDK configuration in .env.');
    }
    skipObserverRef.current = true;
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const idToken = await cred.user.getIdToken();
      await verifySessionStrict(idToken);
    } catch (err) {
      throw new Error(formatFirebaseAuthError(err, 'Google sign-in failed'));
    } finally {
      skipObserverRef.current = false;
    }
  };

  const enterDemoMode = async (variant: 'populated' | 'fresh' = 'populated') => {
    const uid = variant === 'populated' ? DEMO_POPULATED_UID : DEMO_FRESH_UID;
    setStoredToken(null);
    setStoredDemoUid(uid);
    const data = await apiFetch<{ user: SessionUser }>('/api/auth/session');
    setUser(data.user);
  };

  const resetDemoWorkspace = async (variant: 'populated' | 'fresh') => {
    const uid = variant === 'populated' ? DEMO_POPULATED_UID : DEMO_FRESH_UID;
    setStoredToken(null);
    setStoredDemoUid(uid);
    await apiFetch('/api/workspace/demo/reset', {
      method: 'POST',
      body: JSON.stringify({ variant }),
    });
    const data = await apiFetch<{ user: SessionUser }>('/api/auth/session');
    setUser(data.user);
  };

  const updateUserDisplayName = useCallback((displayName: string) => {
    setUser((prev) => (prev ? { ...prev, display_name: displayName } : prev));
  }, []);

  const signOut = useCallback(async () => {
    if (isClientFirebaseConfigured && auth) {
      await firebaseSignOut(auth).catch(() => {});
    }
    setStoredToken(null);
    setStoredDemoUid(null);
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({
      user,
      status,
      loading,
      loginWithEmail,
      registerWithEmail,
      loginWithGoogle,
      enterDemoMode,
      resetDemoWorkspace,
      updateUserDisplayName,
      signOut,
    }),
    [user, status, loading, updateUserDisplayName, signOut]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
