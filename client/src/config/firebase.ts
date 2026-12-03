import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, type Auth } from 'firebase/auth';

function cleanEnvValue(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.trim().replace(/^(['"])(.*)\1$/, '$2').trim();
}

const firebaseConfig = {
  apiKey: cleanEnvValue(import.meta.env.VITE_FIREBASE_API_KEY),
  authDomain: cleanEnvValue(import.meta.env.VITE_FIREBASE_AUTH_DOMAIN),
  projectId: cleanEnvValue(import.meta.env.VITE_FIREBASE_PROJECT_ID),
};

export const isClientFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.authDomain && firebaseConfig.projectId
);

let app: FirebaseApp | null = null;
let auth: Auth | null = null;

if (isClientFirebaseConfigured) {
  app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
  auth = getAuth(app);
}

export { auth };
export const googleProvider = new GoogleAuthProvider();

const FIREBASE_AUTH_ERROR_MAP: Record<string, string> = {
  'auth/configuration-not-found':
    'Email/Password authentication is not enabled yet in Firebase Console for this project. Enable Authentication -> Sign-in method -> Email/Password, or use Demo Workspace below.',
  'auth/operation-not-allowed':
    'This sign-in method is currently disabled in Firebase Console -> Authentication -> Sign-in method.',
  'auth/email-already-in-use':
    'An account with this email already exists. Please sign in instead.',
  'auth/invalid-email': 'Please enter a valid email address.',
  'auth/weak-password': 'Password is too weak. Please choose at least 6 characters.',
  'auth/invalid-credential':
    'Incorrect email or password. Please verify your credentials and try again.',
  'auth/wrong-password': 'Incorrect password. Please try again.',
  'auth/user-not-found': 'No account found for this email. Please create an account first.',
  'auth/too-many-requests':
    'Too many attempts in a short time. Please wait a few minutes and try again.',
  'auth/unauthorized-domain':
    'This domain is not authorized for Firebase sign-in. Add it under Firebase Console -> Authentication -> Settings -> Authorized domains.',
  'auth/popup-closed-by-user':
    'Google sign-in popup was closed before completing. Please try again.',
  'auth/cancelled-popup-request':
    'Google sign-in was interrupted by another sign-in request. Please try again.',
  'auth/popup-blocked':
    'Sign-in popup was blocked by the browser. Please allow popups for this site and try again.',
  'auth/network-request-failed':
    'Network error while reaching Firebase Authentication. Check your internet connection and try again.',
  'auth/invalid-api-key':
    'Firebase Web API key is invalid or mismatched. Verify VITE_FIREBASE_API_KEY in deployment settings.',
};

export function formatFirebaseAuthError(err: unknown, fallback = 'Authentication failed.'): string {
  if (!err || typeof err !== 'object') {
    return typeof err === 'string' && err.trim() ? err : fallback;
  }

  const maybeCode =
    'code' in err && typeof (err as { code?: unknown }).code === 'string'
      ? (err as { code: string }).code
      : '';
  const message =
    'message' in err && typeof (err as { message?: unknown }).message === 'string'
      ? (err as { message: string }).message
      : '';

  if (maybeCode && FIREBASE_AUTH_ERROR_MAP[maybeCode]) {
    return FIREBASE_AUTH_ERROR_MAP[maybeCode];
  }

  const codeMatch = message.match(/\((auth\/[a-z0-9-]+)\)/i);
  if (codeMatch) {
    const extracted = codeMatch[1].toLowerCase();
    if (FIREBASE_AUTH_ERROR_MAP[extracted]) {
      return FIREBASE_AUTH_ERROR_MAP[extracted];
    }
    return `Authentication error (${extracted}). Please check your credentials and Firebase configuration.`;
  }

  return message || fallback;
}
