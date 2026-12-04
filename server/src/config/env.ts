import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import type { ServiceStatus } from '../../../shared/types.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

export function cleanEnvValue(value: string | undefined): string {
  return (value || '').trim().replace(/^(['"])([\s\S]*)\1$/, '$2').trim();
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

export const env = {
  port: Number(process.env.PORT || 8080),
  nodeEnv: process.env.NODE_ENV || 'development',
  geminiApiKey: cleanEnvValue(process.env.GEMINI_API_KEY),
  geminiModel: cleanEnvValue(process.env.GEMINI_MODEL) || 'gemini-2.5-flash',
  firebaseProjectId: cleanEnvValue(process.env.FIREBASE_PROJECT_ID),
  firebaseClientEmail: cleanEnvValue(process.env.FIREBASE_CLIENT_EMAIL),
  firebasePrivateKey: parseFirebasePrivateKey(process.env.FIREBASE_PRIVATE_KEY),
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
