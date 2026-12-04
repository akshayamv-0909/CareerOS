import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanAuthDomain, formatFirebaseAuthError, googleProvider } from '../config/firebase';
import { AuthProvider, useAuth } from '../context/AuthContext';
import { LoginPage } from '../pages/public/LoginPage';
import { RegisterPage } from '../pages/public/RegisterPage';

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

function mockJson(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as unknown as Response;
}

describe('Authentication Error Handling, Persistence & Sign Out', () => {
  it('translates Firebase error codes into actionable student-friendly messages', () => {
    expect(
      formatFirebaseAuthError({
        code: 'auth/configuration-not-found',
        message: 'Firebase: Error (auth/configuration-not-found).',
      })
    ).toMatch(/Authentication provider .* not enabled yet in Firebase Console/i);

    expect(
      formatFirebaseAuthError(new Error('Firebase: Error (auth/email-already-in-use).'))
    ).toMatch(/account with this email already exists/i);

    expect(
      formatFirebaseAuthError(new Error('Firebase: Error (auth/invalid-credential).'))
    ).toMatch(/Incorrect email or password/i);

    expect(
      formatFirebaseAuthError(new Error('Firebase: Error (auth/unauthorized-domain).'))
    ).toMatch(/Authorized domains/i);

    expect(
      formatFirebaseAuthError({ code: 'auth/popup-closed-by-user' })
    ).toMatch(/popup was closed before completing/i);

    expect(
      formatFirebaseAuthError({ code: 'auth/popup-blocked' })
    ).toMatch(/popup was blocked/i);

    expect(
      formatFirebaseAuthError({ code: 'auth/account-exists-with-different-credential' })
    ).toMatch(/another sign-in method/i);

    expect(
      formatFirebaseAuthError({ code: 'auth/network-request-failed' })
    ).toMatch(/Network error/i);

    expect(
      formatFirebaseAuthError({ code: 'auth/internal-error' })
    ).toMatch(/Support Email/i);

    expect(cleanAuthDomain('https://careeros-17ce1.firebaseapp.com/')).toBe(
      'careeros-17ce1.firebaseapp.com'
    );
    expect(googleProvider.getScopes()).toEqual(expect.arrayContaining(['email', 'profile']));
    expect(googleProvider.getCustomParameters()).toMatchObject({ prompt: 'select_account' });

    expect(formatFirebaseAuthError(new Error('Backend service temporarily unavailable'))).toBe(
      'Backend service temporarily unavailable'
    );
  });

  it('registers a student, persists session across reload, and clears session on signOut', async () => {
    const fakeUser = {
      uid: 'local-u-100',
      email: 'arjun@college.edu.in',
      display_name: 'Arjun Mehta',
      role: 'student',
      isDemo: false,
      authProvider: 'local',
    };

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
      if (url.includes('/api/status')) {
        return mockJson({
          firebaseConfigured: false,
          geminiConfigured: false,
          mode: 'demo',
          geminiModel: 'gemini-2.5-flash',
        });
      }
      if (url.includes('/api/auth/register')) {
        return mockJson({ token: 'local-signed-token', user: fakeUser }, 201);
      }
      if (url.includes('/api/auth/session')) {
        const headers = new Headers(init?.headers);
        if (headers.get('Authorization') === 'Bearer local-signed-token') {
          return mockJson({ user: fakeUser });
        }
        return mockJson({ error: 'Unauthorized' }, 401);
      }
      return mockJson({});
    });

    function SessionProbe() {
      const { user, signOut, loading } = useAuth();
      if (loading) return <p>Checking session...</p>;
      return (
        <div>
          <p>{user ? `Signed in: ${user.display_name}` : 'Signed out'}</p>
          {user && (
            <button type="button" onClick={() => signOut()}>
              Log Out Now
            </button>
          )}
        </div>
      );
    }

    const user = userEvent.setup();
    const { unmount } = render(
      <MemoryRouter initialEntries={['/register']}>
        <AuthProvider>
          <Routes>
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/app/overview" element={<SessionProbe />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    );

    await user.type(screen.getByLabelText(/Full name/i), 'Arjun Mehta');
    await user.type(screen.getByLabelText(/Email address/i), 'arjun@college.edu.in');
    await user.type(screen.getByLabelText(/Password/i), 'Password123!');
    await user.click(screen.getByRole('button', { name: /Create Account & Continue/i }));

    await waitFor(() => {
      expect(screen.getByText('Signed in: Arjun Mehta')).toBeInTheDocument();
    });
    expect(localStorage.getItem('careeros_auth_token')).toBe('local-signed-token');

    // Simulate full browser reload with persisted token
    unmount();
    render(
      <MemoryRouter initialEntries={['/app/overview']}>
        <AuthProvider>
          <Routes>
            <Route path="/app/overview" element={<SessionProbe />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Signed in: Arjun Mehta')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /Log Out Now/i }));
    await waitFor(() => {
      expect(screen.getByText('Signed out')).toBeInTheDocument();
    });
    expect(localStorage.getItem('careeros_auth_token')).toBeNull();
  }, 15000);

  it('displays clear error feedback on failed login without silently redirecting', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
      if (url.includes('/api/status')) {
        return mockJson({
          firebaseConfigured: false,
          geminiConfigured: false,
          mode: 'demo',
          geminiModel: 'gemini-2.5-flash',
        });
      }
      if (url.includes('/api/auth/login')) {
        return mockJson({ error: 'Invalid email or password.' }, 401);
      }
      return mockJson({});
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/app/overview" element={<p>Should not reach</p>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    );

    await user.type(screen.getByLabelText(/Email address/i), 'wrong@college.edu.in');
    await user.type(screen.getByLabelText(/Password/i), 'badpass');
    await user.click(screen.getByRole('button', { name: /^Sign In$/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Invalid email or password.');
    });
  });
});
