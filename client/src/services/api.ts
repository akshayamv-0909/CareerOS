const TOKEN_KEY = 'careeros_auth_token';
const DEMO_UID_KEY = 'careeros_demo_uid';

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export function getStoredDemoUid(): string | null {
  return localStorage.getItem(DEMO_UID_KEY);
}

export function setStoredDemoUid(uid: string | null) {
  if (uid) localStorage.setItem(DEMO_UID_KEY, uid);
  else localStorage.removeItem(DEMO_UID_KEY);
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  firebaseIdToken?: string | null
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const token = firebaseIdToken || getStoredToken();
  const demoUid = getStoredDemoUid();

  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  } else if (demoUid) {
    headers.set('X-Demo-User-Id', demoUid);
  }

  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}
