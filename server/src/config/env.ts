import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type { ServiceStatus } from '../../../shared/types.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
for (const candidate of [
  path.resolve(process.cwd(), '.env'),
  path.resolve(__dirname, '../../../.env'),
  path.resolve(__dirname, '../../../../../.env'),
  '/etc/secrets/.env',
]) {
  if (fs.existsSync(candidate)) {
    dotenv.config({ path: candidate });
  }
}

export function cleanEnvValue(value: string | undefined): string {
  return (value || '').trim().replace(/^(['"])([\s\S]*)\1$/, '$2').trim();
}

export function cleanGeminiApiKey(value: string | undefined): string {
  const cleaned = cleanEnvValue(value);
  return cleaned.replace(/^GEMINI_API_KEY\s*=\s*/i, '').trim().replace(/^(['"])([\s\S]*)\1$/, '$2').trim();
}

export function parseFirebasePrivateKey(value: string | undefined): string {
  if (!value) return '';
  // Strip optional trailing JSON comma and matching single/double quotes (including multiline keys)
  let cleaned = value.trim().replace(/,\s*$/, '').trim();
  cleaned = cleaned.replace(/^(['"])([\s\S]*)\1$/, '$2').trim();
  // Normalize escaped newlines (\r\n, \\n, and \n literals) into actual LF newlines
  cleaned = cleaned
    .replace(/\\\\n/g, '\n')
    .replace(/\\r\\n/g, '\n')
    .replace(/\\n/g, '\n')
    .replace(/\r\n/g, '\n')
    .trim();
  return cleaned;
}

function loadServiceAccountFallback(): {
  project_id?: string;
  client_email?: string;
  private_key?: string;
} {
  const inlineJson = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  if (inlineJson.startsWith('{')) {
    try {
      return JSON.parse(inlineJson);
    } catch {
      return {};
    }
  }
  const saPath =
    (process.env.GOOGLE_APPLICATION_CREDENTIALS || '').trim() ||
    '/etc/secrets/firebase-service-account.json';
  if (saPath && fs.existsSync(saPath)) {
    try {
      return JSON.parse(fs.readFileSync(saPath, 'utf-8'));
    } catch {
      return {};
    }
  }
  return {};
}

const saFallback = loadServiceAccountFallback();

export const env = {
  port: Number(process.env.PORT || 8080),
  nodeEnv: process.env.NODE_ENV || 'development',
  geminiApiKey: cleanGeminiApiKey(process.env.GEMINI_API_KEY),
  geminiModel: cleanEnvValue(process.env.GEMINI_MODEL) || 'gemini-3.5-flash-lite',
  firebaseProjectId: cleanEnvValue(process.env.FIREBASE_PROJECT_ID || saFallback.project_id),
  firebaseClientEmail: cleanEnvValue(process.env.FIREBASE_CLIENT_EMAIL || saFallback.client_email),
  firebasePrivateKey: parseFirebasePrivateKey(process.env.FIREBASE_PRIVATE_KEY || saFallback.private_key),
  adminEmails: (process.env.ADMIN_EMAILS || 'admin@careeros.local')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean),
};

export function isFirebaseConfigured(): boolean {
  return Boolean(env.firebaseProjectId && env.firebaseClientEmail && env.firebasePrivateKey);
}

export function isGeminiConfigured(): boolean {
  return Boolean(env.geminiApiKey);
}

export function getServiceStatus(): ServiceStatus {
  const firebaseConfigured = isFirebaseConfigured();
  const geminiConfigured = isGeminiConfigured();
  return {
    firebaseConfigured,
    geminiConfigured,
    mode: firebaseConfigured && geminiConfigured ? 'live' : 'demo',
    geminiModel: env.geminiModel,
  };
}
