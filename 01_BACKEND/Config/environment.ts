import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const backendDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const backendEnvPath = path.join(backendDirectory, '.env');
let backendEnvLoaded = false;

export function loadBackendEnv(): void {
  if (backendEnvLoaded) return;
  dotenv.config({ path: backendEnvPath, override: false });
  backendEnvLoaded = true;
}

export function resolveMongoUri(env: NodeJS.ProcessEnv = process.env): string {
  const isTest = env.NODE_ENV === 'test';
  const variable = isTest ? 'MONGODB_TEST_URI' : 'MONGODB_URI';
  const mongoUri = String(env[variable] || '').trim();
  if (!mongoUri) {
    throw new Error(`${variable} is required in 01_BACKEND/.env.`);
  }
  if (!/^mongodb(\+srv)?:\/\//i.test(mongoUri)) {
    throw new Error(`${variable} must start with mongodb:// or mongodb+srv://.`);
  }

  if (isTest) {
    try {
      const normalized = mongoUri.replace(/^mongodb\+srv:/i, 'https:').replace(/^mongodb:/i, 'http:');
      const databaseName = decodeURIComponent(new URL(normalized).pathname.replace(/^\/+/, '').split('/')[0] || '');
      if (!/(^|[_-])test($|[_-])/i.test(databaseName)) {
        throw new Error('MONGODB_TEST_URI must target a test database.');
      }
    } catch (error) {
      if (error instanceof Error && /test database/i.test(error.message)) throw error;
      throw new Error('MONGODB_TEST_URI must contain a valid test database name.');
    }
  }

  return mongoUri;
}

export function validateBackendEnvironment(env: NodeJS.ProcessEnv = process.env): void {
  resolveMongoUri(env);
  const isProduction = env.NODE_ENV === 'production' || process.argv.includes('--production');
  if (isProduction && String(env.AUTH_SECRET || '').trim().length < 32) {
    throw new Error('AUTH_SECRET must contain at least 32 characters in production.');
  }
}
