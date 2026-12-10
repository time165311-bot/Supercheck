import crypto from 'crypto';

// Single ephemeral secret generated once per server process when APP_API_SECRET is not provided.
// Intentionally isolated from GEMINI_API_KEY and filesystem paths.
const EPHEMERAL_RUNTIME_SECRET = crypto.randomBytes(32).toString('hex');

export function getRuntimeSigningSecret(): string {
  const configured = (process.env.APP_API_SECRET || '').trim();
  if (configured.length >= 16) {
    return configured;
  }
  return EPHEMERAL_RUNTIME_SECRET;
}
