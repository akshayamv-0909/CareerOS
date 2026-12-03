import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updateProfile as firebaseUpdateProfile,
} from 'firebase/auth';
import { auth, googleProvider, isClientFirebaseConfigured } from '../config/firebase';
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

  useEffect(() => {
    loadStatus();
    if (isClientFirebaseConfigured && auth) {
      const unsub = onAuthStateChanged(auth, async (fbUser) => {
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
      const cred = await signInWithEmailAndPassword(auth, email, password);
      const idToken = await cred.user.getIdToken();
      setStoredToken(idToken);
      setStoredDemoUid(null);
      await restoreSession(idToken);
      return;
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
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      await firebaseUpdateProfile(cred.user, { displayName });
      const idToken = await cred.user.getIdToken();
      setStoredToken(idToken);
      setStoredDemoUid(null);
      await restoreSession(idToken);
      return;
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
    const cred = await signInWithPopup(auth, googleProvider);
    const idToken = await cred.user.getIdToken();
    setStoredToken(idToken);
    setStoredDemoUid(null);
    await restoreSession(idToken);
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
