import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, type Auth } from 'firebase/auth';

function cleanEnvValue(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.trim().replace(/^(['"])(.*)\1$/, '$2').trim();
}

export function cleanAuthDomain(value: unknown): string {
  const cleaned = cleanEnvValue(value);
  if (!cleaned) return '';
  return cleaned.replace(/^https?:\/\//i, '').replace(/\/.*$/, '').trim();
}

const storageBucket = cleanEnvValue(import.meta.env.VITE_FIREBASE_STORAGE_BUCKET);
const messagingSenderId = cleanEnvValue(import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID);
const appId = cleanEnvValue(import.meta.env.VITE_FIREBASE_APP_ID);

const firebaseConfig = {
  apiKey: cleanEnvValue(import.meta.env.VITE_FIREBASE_API_KEY),
  authDomain: cleanAuthDomain(import.meta.env.VITE_FIREBASE_AUTH_DOMAIN),
  projectId: cleanEnvValue(import.meta.env.VITE_FIREBASE_PROJECT_ID),
  ...(storageBucket ? { storageBucket } : {}),
  ...(messagingSenderId ? { messagingSenderId } : {}),
  ...(appId ? { appId } : {}),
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
googleProvider.addScope('email');
googleProvider.addScope('profile');
googleProvider.setCustomParameters({ prompt: 'select_account' });

export function shouldPreferRedirectAuth(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|FBAN|FBAV|Instagram|Line|MicroMessenger/i.test(
    ua
  );
}

export function extractFirebaseAuthCode(err: unknown): string {
  if (!err || typeof err !== 'object') return '';
  if ('code' in err && typeof (err as { code?: unknown }).code === 'string') {
    return (err as { code: string }).code.toLowerCase();
  }
  const message =
    'message' in err && typeof (err as { message?: unknown }).message === 'string'
      ? (err as { message: string }).message
      : '';
  const match = message.match(/\((auth\/[a-z0-9-]+)\)/i);
  return match ? match[1].toLowerCase() : '';
}

export function isPopupBlockedOrUnsupportedError(err: unknown): boolean {
  const code = extractFirebaseAuthCode(err);
  return code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment';
}

const FIREBASE_AUTH_ERROR_MAP: Record<string, string> = {
  'auth/configuration-not-found':
    'Authentication provider (Email/Password or Google) is not enabled yet in Firebase Console for this project. Enable Authentication -> Sign-in method, or use Demo Workspace below.',
  'auth/operation-not-allowed':
    'This sign-in method is currently disabled in Firebase Console -> Authentication -> Sign-in method.',
  'auth/operation-not-supported-in-this-environment':
    'This browser environment does not support sign-in popups. Trying redirect sign-in instead.',
  'auth/email-already-in-use':
    'An account with this email already exists. Please sign in instead.',
  'auth/account-exists-with-different-credential':
    'An account already exists with this email using another sign-in method (such as Email/Password). Sign in with your original method first.',
  'auth/credential-already-in-use':
    'This Google account is already linked to another CareerOS account.',
  'auth/invalid-email': 'Please enter a valid email address.',
  'auth/weak-password': 'Password is too weak. Please choose at least 6 characters.',
  'auth/invalid-credential':
    'Incorrect email or password. Please verify your credentials and try again.',
  'auth/wrong-password': 'Incorrect password. Please try again.',
  'auth/user-not-found': 'No account found for this email. Please create an account first.',
  'auth/user-disabled':
    'This account has been disabled. Please contact your CareerOS administrator.',
  'auth/too-many-requests':
    'Too many attempts in a short time. Please wait a few minutes and try again.',
  'auth/unauthorized-domain':
    'This domain is not authorized for Firebase sign-in. Add it under Firebase Console -> Authentication -> Settings -> Authorized domains.',
  'auth/popup-closed-by-user':
    'Google sign-in popup was closed before completing. Please try again.',
  'auth/cancelled-popup-request':
    'Google sign-in was interrupted by another sign-in request. Please try again.',
  'auth/redirect-cancelled-by-user':
    'Google sign-in redirect was cancelled before completing. Please try again.',
  'auth/redirect-operation-pending':
    'A Google sign-in attempt is already in progress. Please complete it or refresh the page.',
  'auth/popup-blocked':
    'Sign-in popup was blocked by the browser. Allow popups for this site or try again to use redirect sign-in.',
  'auth/web-storage-unsupported':
    'Your browser is blocking storage/cookies required for OAuth sign-in. Enable third-party cookies for Firebase Auth or sign in with Email/Password.',
  'auth/internal-error':
    'Google authentication failed to complete. Verify that Google Sign-In and a Support Email are configured in Firebase Console -> Authentication -> Sign-in method.',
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
