import type { User, WardChannel } from '../types';

export const DEFAULT_WARD_ID = 'ANES-MASTER';
export const PERSONAL_SCOPE_PREFIX = 'PERSONAL__';
export const WARD_STORAGE_KEY = 'anesthesia_ward_id';
export const KNOWN_WARDS_STORAGE_KEY = 'anesthesia_ward_codes';
export const KNOWN_WARDS_UID_PREFIX = 'anesthesia_known_wards_';
export const LAST_WORKSPACE_PREFIX = 'anesthesia_last_workspace_';
export const USER_PROFILE_UID_PREFIX = 'anesthesia_user_profile_';
export const ACTIVE_SESSION_UID_KEY = 'anesthesia_active_session_uid';
export const WARD_PIN_UNLOCK_PREFIX = 'anesthesia_ward_pin_unlock_';

export interface LastWorkspaceInfo {
  mode: 'personal' | 'ward';
  scopeId: string;
  wardCode?: string;
  label: string;
  updatedAt: string;
}

export function makePersonalScopeId(uid: string): string {
  const clean = String(uid || '')
    .trim()
    .replace(/[^A-Za-z0-9_-]/g, '_')
    .slice(0, 128);
  return clean ? `${PERSONAL_SCOPE_PREFIX}${clean}` : '';
}

export function isPersonalScopeId(scopeId?: string | null): boolean {
  if (typeof scopeId !== 'string') return false;
  const trimmed = scopeId.trim();
  return (
    trimmed.startsWith(PERSONAL_SCOPE_PREFIX) &&
    trimmed.length > PERSONAL_SCOPE_PREFIX.length
  );
}

export function extractPersonalUid(scopeId?: string | null): string | null {
  if (!isPersonalScopeId(scopeId)) return null;
  const uid = String(scopeId).trim().slice(PERSONAL_SCOPE_PREFIX.length).trim();
  return uid || null;
}

/**
 * Normalizes any raw ward code, legacy channel ID, or personal workspace scope ID.
 * Preserves case-sensitive Firebase UID in `PERSONAL__<uid>`.
 * Returns '' when empty so callers never silently fall back to ANES-MASTER before selection.
 */
export function sanitizeWardCode(raw?: string | null): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';

  if (isPersonalScopeId(trimmed)) {
    const uid = extractPersonalUid(trimmed);
    return uid ? makePersonalScopeId(uid) : '';
  }

  if (trimmed.toLowerCase() === 'channel_master' || trimmed.toUpperCase() === 'MASTER') {
    return DEFAULT_WARD_ID;
  }

  const normalized = trimmed
    .toUpperCase()
    .replace(/\s+/g, '-')
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 48);

  if (normalized.length < 2) {
    return '';
  }
  return normalized;
}

export function resolveWardId(raw?: string | null): string {
  return sanitizeWardCode(raw);
}

export function isValidWardCodeInput(raw?: string | null): boolean {
  const trimmed = String(raw || '').trim();
  return /^[A-Za-z0-9_-]{2,48}$/.test(trimmed);
}

export function isValidScopeId(scopeId?: string | null): boolean {
  if (isPersonalScopeId(scopeId)) {
    return Boolean(extractPersonalUid(scopeId));
  }
  return isValidWardCodeInput(scopeId);
}

export function isDefaultWard(wardId?: string | null): boolean {
  return resolveWardId(wardId) === DEFAULT_WARD_ID;
}

export function getActiveWardIdFromStorage(): string {
  if (typeof window === 'undefined') return '';
  try {
    const saved =
      localStorage.getItem(WARD_STORAGE_KEY) ||
      localStorage.getItem('anesthesia_active_channel_id') ||
      localStorage.getItem('active_channel_id');
    return resolveWardId(saved);
  } catch {
    return '';
  }
}

export function saveActiveWardIdToStorage(wardId?: string | null): string {
  const resolved = resolveWardId(wardId);
  if (typeof window !== 'undefined') {
    try {
      if (!resolved) {
        localStorage.removeItem(WARD_STORAGE_KEY);
        localStorage.removeItem('anesthesia_active_channel_id');
        localStorage.removeItem('active_channel_id');
      } else {
        localStorage.setItem(WARD_STORAGE_KEY, resolved);
        localStorage.setItem('anesthesia_active_channel_id', resolved);
        localStorage.setItem('active_channel_id', resolved);
      }
    } catch {
      // Ignore storage quota issues
    }
  }
  return resolved;
}

export function getLastWorkspaceForUid(uid?: string | null): LastWorkspaceInfo | null {
  if (typeof window === 'undefined' || !uid) return null;
  try {
    const raw = localStorage.getItem(`${LAST_WORKSPACE_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LastWorkspaceInfo;
    if (!parsed || !parsed.scopeId || !isValidScopeId(parsed.scopeId)) return null;
    if (parsed.mode === 'personal' && extractPersonalUid(parsed.scopeId) !== uid) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveLastWorkspaceForUid(
  uid?: string | null,
  info?: LastWorkspaceInfo | null
): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    const key = `${LAST_WORKSPACE_PREFIX}${uid}`;
    if (!info) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, JSON.stringify(info));
    }
  } catch {
    // Ignore storage quota issues
  }
}

export function getKnownWardsForUid(uid?: string | null): WardChannel[] {
  if (typeof window === 'undefined' || !uid) return [];
  try {
    const raw = localStorage.getItem(`${KNOWN_WARDS_UID_PREFIX}${uid}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (c) =>
        c &&
        typeof c.id === 'string' &&
        typeof c.name === 'string' &&
        !isPersonalScopeId(c.id) &&
        isValidWardCodeInput(c.id)
    );
  } catch {
    return [];
  }
}

export function saveKnownWardsForUid(uid?: string | null, list?: WardChannel[]): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    const clean = (list || []).filter(
      (c) => c && c.id && !isPersonalScopeId(c.id) && isValidWardCodeInput(c.id)
    );
    localStorage.setItem(`${KNOWN_WARDS_UID_PREFIX}${uid}`, JSON.stringify(clean));
  } catch {
    // Ignore storage quota issues
  }
}

export function getCachedUserProfileForUid(uid?: string | null): User | null {
  if (typeof window === 'undefined' || !uid) return null;
  try {
    const raw = localStorage.getItem(`${USER_PROFILE_UID_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as User;
    if (!parsed || (parsed.uid && parsed.uid !== uid) || (parsed.id && parsed.id !== uid)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveCachedUserProfileForUid(uid?: string | null, user?: User | null): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    const key = `${USER_PROFILE_UID_PREFIX}${uid}`;
    if (!user) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, JSON.stringify({ ...user, id: uid, uid }));
    }
  } catch {
    // Ignore storage quota issues
  }
}

export function clearGlobalProfileAndWardLeaks(): void {
  if (typeof window === 'undefined') return;
  const globalKeys = [
    'user_display_name',
    'user_display_position',
    'user_name_default',
    'user_position_default',
    'user_signature_default',
    'user_id_default',
    'operatorName',
    'operatorRole',
    'isAdminUnlocked',
    'anesthesia_session',
    KNOWN_WARDS_STORAGE_KEY,
    'anesthesia_channels',
    WARD_STORAGE_KEY,
    'anesthesia_active_channel_id',
    'active_channel_id',
    ACTIVE_SESSION_UID_KEY,
    'super_admin_token',
  ];
  try {
    for (const k of globalKeys) {
      localStorage.removeItem(k);
    }
    sessionStorage.removeItem('super_admin_token');
  } catch {
    // Ignore storage access errors
  }
}

// --- 4-Digit Edit Protection PIN Hashing (SHA-256 via Web Crypto) ---

export function isValidFourDigitPin(pin: string): boolean {
  return /^\d{4}$/.test(String(pin || '').trim());
}

export function generatePinSalt(): string {
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    const bytes = new Uint8Array(12);
    window.crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return `${Date.now().toString(16)}${Math.random().toString(16).slice(2, 10)}`;
}

async function sha256Hex(text: string): Promise<string> {
  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    const encoded = new TextEncoder().encode(text);
    const digest = await window.crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i << 1);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export async function hashPinWithSalt(pin: string, salt: string): Promise<string> {
  const cleanPin = String(pin || '').trim();
  const cleanSalt = String(salt || '').trim();
  return sha256Hex(`ac_ward_pin_v1:${cleanSalt}:${cleanPin}`);
}

export async function verifyPinHash(
  pin: string,
  salt: string | undefined,
  expectedHash: string | undefined
): Promise<boolean> {
  if (!expectedHash || !salt || !isValidFourDigitPin(pin)) return false;
  const computed = await hashPinWithSalt(pin, salt);
  return computed === expectedHash;
}

export function isWardSessionUnlocked(wardId: string, expectedPinHash?: string): boolean {
  if (typeof window === 'undefined') return false;
  if (!expectedPinHash) return true;
  const resolved = resolveWardId(wardId);
  if (!resolved) return true;
  try {
    return sessionStorage.getItem(`${WARD_PIN_UNLOCK_PREFIX}${resolved}`) === expectedPinHash;
  } catch {
    return false;
  }
}

export function setWardSessionUnlocked(wardId: string, pinHash: string | null): void {
  if (typeof window === 'undefined') return;
  const resolved = resolveWardId(wardId);
  if (!resolved) return;
  const key = `${WARD_PIN_UNLOCK_PREFIX}${resolved}`;
  try {
    if (pinHash) {
      sessionStorage.setItem(key, pinHash);
    } else {
      sessionStorage.removeItem(key);
    }
  } catch {
    // Ignore sessionStorage errors
  }
}
