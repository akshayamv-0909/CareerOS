import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const firebaseMocks = vi.hoisted(() => ({
  signInWithPopup: vi.fn(),
  signInWithRedirect: vi.fn(),
  getRedirectResult: vi.fn(),
  onIdTokenChanged: vi.fn(),
  signInWithEmailAndPassword: vi.fn(),
  createUserWithEmailAndPassword: vi.fn(),
  signOut: vi.fn(),
  updateProfile: vi.fn(),
  shouldPreferRedirectAuth: vi.fn(),
}));

vi.mock('firebase/auth', async () => {
  const actual = await vi.importActual<typeof import('firebase/auth')>('firebase/auth');
  return {
    ...actual,
    signInWithPopup: firebaseMocks.signInWithPopup,
    signInWithRedirect: firebaseMocks.signInWithRedirect,
    getRedirectResult: firebaseMocks.getRedirectResult,
    onIdTokenChanged: firebaseMocks.onIdTokenChanged,
    signInWithEmailAndPassword: firebaseMocks.signInWithEmailAndPassword,
    createUserWithEmailAndPassword: firebaseMocks.createUserWithEmailAndPassword,
    signOut: firebaseMocks.signOut,
    updateProfile: firebaseMocks.updateProfile,
  };
});

vi.mock('../config/firebase', async () => {
  const actual = await vi.importActual<typeof import('../config/firebase')>('../config/firebase');
  return {
    ...actual,
    isClientFirebaseConfigured: true,
    auth: { app: { options: { projectId: 'careeros-17ce1', authDomain: 'careeros-17ce1.firebaseapp.com' } } },
    shouldPreferRedirectAuth: firebaseMocks.shouldPreferRedirectAuth,
  };
});

import { AuthProvider } from '../context/AuthContext';
import { LoginPage } from '../pages/public/LoginPage';

function mockJson(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as unknown as Response;
}

const GOOGLE_USER = {
  uid: 'fb-google-u1',
  email: 'ananya.g@college.edu.in',
  display_name: 'Ananya Google',
  role: 'student' as const,
  isDemo: false,
  authProvider: 'firebase' as const,
};

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  firebaseMocks.shouldPreferRedirectAuth.mockReturnValue(false);
  firebaseMocks.getRedirectResult.mockResolvedValue(null);
  firebaseMocks.signOut.mockResolvedValue(undefined);
  firebaseMocks.onIdTokenChanged.mockImplementation((_auth, cb) => {
    void cb(null);
    return () => {};
  });

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
    if (url.includes('/api/status')) {
      return mockJson({
        firebaseConfigured: true,
        geminiConfigured: true,
        mode: 'live',
        geminiModel: 'gemini-2.5-flash',
        firebaseProjectId: 'careeros-17ce1',
        firestoreConnected: true,
      });
    }
    if (url.includes('/api/auth/session')) {
      const headers = new Headers(init?.headers);
      if (headers.get('Authorization') === 'Bearer google-id-token-123') {
        return mockJson({ user: GOOGLE_USER });
      }
      return mockJson({ error: 'Unauthorized' }, 401);
    }
    return mockJson({});
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

function renderLogin() {
  return render(
    <MemoryRouter initialEntries={['/login']}>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/app/overview" element={<p>Dashboard Overview Reached</p>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>
  );
}

describe('Google OAuth Authentication Flow', () => {
  it('completes desktop Google sign-in via signInWithPopup and redirects to /app/overview', async () => {
    firebaseMocks.signInWithPopup.mockResolvedValue({
      user: { getIdToken: async () => 'google-id-token-123' },
    });

    const user = userEvent.setup();
    renderLogin();

    const googleBtn = await screen.findByRole('button', { name: /Continue with Google/i });
    await user.click(googleBtn);

    await waitFor(() => {
      expect(screen.getByText('Dashboard Overview Reached')).toBeInTheDocument();
    });
    expect(firebaseMocks.signInWithPopup).toHaveBeenCalledTimes(1);
    expect(firebaseMocks.signInWithRedirect).not.toHaveBeenCalled();
    expect(localStorage.getItem('careeros_auth_token')).toBe('google-id-token-123');
  });

  it('falls back to signInWithRedirect on desktop when popup is blocked', async () => {
    firebaseMocks.signInWithPopup.mockRejectedValue({
      code: 'auth/popup-blocked',
      message: 'Firebase: Error (auth/popup-blocked).',
    });
    firebaseMocks.signInWithRedirect.mockResolvedValue(undefined);

    const user = userEvent.setup();
    renderLogin();

    await user.click(await screen.findByRole('button', { name: /Continue with Google/i }));

    await waitFor(() => {
      expect(firebaseMocks.signInWithRedirect).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('uses signInWithRedirect directly on mobile browsers', async () => {
    firebaseMocks.shouldPreferRedirectAuth.mockReturnValue(true);
    firebaseMocks.signInWithRedirect.mockResolvedValue(undefined);

    const user = userEvent.setup();
    renderLogin();

    await user.click(await screen.findByRole('button', { name: /Continue with Google/i }));

    await waitFor(() => {
      expect(firebaseMocks.signInWithRedirect).toHaveBeenCalledTimes(1);
    });
    expect(firebaseMocks.signInWithPopup).not.toHaveBeenCalled();
  });

  it('processes getRedirectResult on mount and automatically navigates signed-in user to dashboard', async () => {
    firebaseMocks.getRedirectResult.mockResolvedValue({
      user: { getIdToken: async () => 'google-id-token-123' },
    });

    renderLogin();

    await waitFor(() => {
      expect(screen.getByText('Dashboard Overview Reached')).toBeInTheDocument();
    });
    expect(localStorage.getItem('careeros_auth_token')).toBe('google-id-token-123');
  });

  it('surfaces readable errors for cancelled popups, unauthorized domains, and redirect failures', async () => {
    firebaseMocks.signInWithPopup
      .mockRejectedValueOnce({ code: 'auth/popup-closed-by-user' })
      .mockRejectedValueOnce({ code: 'auth/unauthorized-domain' })
      .mockRejectedValueOnce({ code: 'auth/account-exists-with-different-credential' });

    const user = userEvent.setup();
    renderLogin();

    const googleBtn = await screen.findByRole('button', { name: /Continue with Google/i });

    await user.click(googleBtn);
    expect(await screen.findByRole('alert')).toHaveTextContent(/popup was closed before completing/i);

    await user.click(googleBtn);
    expect(await screen.findByRole('alert')).toHaveTextContent(/Authorized domains/i);

    await user.click(googleBtn);
    expect(await screen.findByRole('alert')).toHaveTextContent(/another sign-in method/i);
    expect(screen.queryByText(/google-id-token-123/i)).not.toBeInTheDocument();
  });

  it('displays redirect OAuth error returned by getRedirectResult on mount', async () => {
    firebaseMocks.getRedirectResult.mockRejectedValue({ code: 'auth/network-request-failed' });

    renderLogin();

    expect(await screen.findByRole('alert')).toHaveTextContent(/Network error/i);
  });
});
