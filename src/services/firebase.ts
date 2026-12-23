import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  browserLocalPersistence,
  setPersistence,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User as FirebaseAuthUser,
} from 'firebase/auth';
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  getDocs,
  query,
  where,
  limit,
  onSnapshot,
  writeBatch,
  serverTimestamp,
  Timestamp,
  FieldValue,
} from 'firebase/firestore';
import { getStorage, ref as storageRef, uploadBytes, getDownloadURL } from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  User,
  HaAuditLogEntry,
  InspectionHistoryRecord,
  EquipmentItem,
  DrugItem,
  WardChannel,
  WardPermissionLocks,
  TrashItemRecord,
  WardMemberRecord,
  WardMemberRole,
  WardAppRules,
  WardSystemSnapshot,
  ListConfig,
} from '../types';
import {
  DEFAULT_WARD_ID,
  getActiveWardIdFromStorage,
  isPersonalScopeId,
  resolveWardId,
} from '../utils/wardUtils';
import { clearRoomEquipmentTombstones, clearDrugTombstones } from './storage';

// Initialize Firebase App
export const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApps()[0];

// Initialize Auth with browserLocalPersistence (optional / admin sign-in; never required for Shared Ward sync)
export const auth = getAuth(app);
try {
  setPersistence(auth, browserLocalPersistence).catch(() => {});
} catch {
  // Ignore persistence fallback errors in restricted iframes
}

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export async function signInWithGooglePopup(): Promise<FirebaseAuthUser> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export function resolveCanonicalUid(fallbackFbUid?: string | null): string {
  const current = auth.currentUser;
  if (current && !current.isAnonymous) {
    return current.uid;
  }
  return fallbackFbUid ? String(fallbackFbUid).trim() : '';
}

export function isAuthorizedMemberSession(fbUser?: FirebaseAuthUser | null): boolean {
  const u = fbUser ?? auth.currentUser;
  return Boolean(u && !u.isAnonymous && u.emailVerified);
}

export async function signOutFirebase(): Promise<void> {
  await signOut(auth);
}

// Initialize Firestore targeting the provisioned database ID with multi-tab IndexedDB offline persistence
// Using experimentalForceLongPolling to resolve restricted iframe proxy connectivity
export const db = initializeFirestore(
  app,
  {
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
    experimentalForceLongPolling: true,
  },
  firebaseConfig.firestoreDatabaseId
);

export const storage = getStorage(app);

export interface CloudConnectivityResult {
  ok: boolean;
  status: 'online' | 'needs_auth' | 'offline' | 'error';
  msg: string;
  latencyMs?: number;
}

/**
 * Tests real connectivity to Cloud Firestore for the active Shared Ward Workspace.
 * Works seamlessly across Desktop, Mobile, and Incognito without requiring Google sign-in.
 */
export async function testCloudConnectivity(
  wardId?: string
): Promise<CloudConnectivityResult> {
  const start = Date.now();
  const resolvedWard = resolveWardId(wardId || getActiveWardIdFromStorage());
  if (!auth.currentUser || !resolvedWard) {
    return {
      ok: false,
      status: 'needs_auth',
      msg: 'กรุณาเข้าสู่ระบบและเลือกห้องวอร์ดก่อนทดสอบการเชื่อมต่อ',
    };
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      ok: false,
      status: 'offline',
      msg: 'อุปกรณ์ไม่ได้เชื่อมต่ออินเทอร์เน็ต (Offline)',
    };
  }

  try {
    await getDocFromServer(doc(db, 'wards', resolvedWard));
    return {
      ok: true,
      status: 'online',
      msg: `เชื่อมต่อห้องวอร์ดกลาง ${resolvedWard} บน Firebase Cloud สำเร็จ (Real-time)`,
      latencyMs: Date.now() - start,
    };
  } catch (error: any) {
    const errMsg = String(error?.message || error || '');
    if (
      errMsg.includes('offline') ||
      errMsg.includes('Could not reach Cloud Firestore') ||
      errMsg.includes('Failed to get document')
    ) {
      return {
        ok: false,
        status: 'offline',
        msg: 'ไม่สามารถติดต่อเซิร์ฟเวอร์ Firestore ได้ในขณะนี้ (Offline)',
      };
    }
    if (
      errMsg.includes('permission') ||
      errMsg.includes('Missing or insufficient permissions')
    ) {
      return {
        ok: false,
        status: 'error',
        msg: `สิทธิ์การเข้าถึงห้องวอร์ด ${resolvedWard} ถูกปฏิเสธ กรุณาตรวจสอบรหัสห้องวอร์ด`,
      };
    }
    return {
      ok: false,
      status: 'error',
      msg: `เกิดข้อผิดพลาดในการเชื่อมต่อ: ${errMsg}`,
    };
  }
}

/**
 * Validates connection to Firestore on boot using getDocFromServer as required.
 */
async function testFirestoreConnection() {
  try {
    const user = await authReadyPromise;
    if (!user) return;
    const activeWard = resolveWardId(getActiveWardIdFromStorage()) || DEFAULT_WARD_ID;
    await getDocFromServer(doc(db, 'wards', activeWard));
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : String(error);
    if (errMsg.includes('offline') || errMsg.includes("Backend didn't respond")) {
      console.warn('Firestore is starting in offline mode. Connectivity issues detected.');
    }
  }
}

// Auth readiness promise resolving on initial Firebase Auth state resolution
export const authReadyPromise: Promise<FirebaseAuthUser | null> = new Promise((resolve) => {
  const unsub = onAuthStateChanged(
    auth,
    (user) => {
      unsub();
      resolve(user);
    },
    () => {
      resolve(null);
    }
  );
});
void testFirestoreConnection();

// Standardized Firestore Error Handling as per Firebase integration guidelines
export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo: Array<{
      providerId?: string | null;
      displayName?: string | null;
      email?: string | null;
      photoUrl?: string | null;
    }>;
  };
}

// --- FIRESTORE QUOTA EXCEEDED / OFFLINE FALLBACK STATE ---
const QUOTA_COOLDOWN_MS = 5 * 60 * 1000;
const QUOTA_STATUS_STORAGE_KEY = 'anesthesia_firestore_quota_status';
let quotaExceededAtMs: number | null = null;
let quotaExceededReason = '';

function hydrateQuotaStateFromStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(QUOTA_STATUS_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as { exceededAt?: number; reason?: string };
    const ts = Number(parsed?.exceededAt || 0);
    if (ts > 0 && Date.now() - ts <= QUOTA_COOLDOWN_MS) {
      quotaExceededAtMs = ts;
      quotaExceededReason = typeof parsed?.reason === 'string' ? parsed.reason : '';
    } else {
      window.localStorage.removeItem(QUOTA_STATUS_STORAGE_KEY);
    }
  } catch {
    // Ignore storage read errors
  }
}
hydrateQuotaStateFromStorage();

export interface FirestoreQuotaStatus {
  quotaExceeded: boolean;
  exceededAt: number | null;
  reason: string;
}

export function isQuotaExceededError(error: unknown): boolean {
  const errMsg = (error instanceof Error ? error.message : String(error || '')).toLowerCase();
  const code = String((error as any)?.code || '').toLowerCase();
  return (
    code === 'resource-exhausted' ||
    errMsg.includes('resource-exhausted') ||
    errMsg.includes('quota exceeded') ||
    errMsg.includes('quota limit exceeded') ||
    errMsg.includes('free daily write units')
  );
}

export function getIsQuotaExceeded(): boolean {
  if (quotaExceededAtMs === null) {
    hydrateQuotaStateFromStorage();
  }
  if (quotaExceededAtMs === null) return false;
  if (Date.now() - quotaExceededAtMs > QUOTA_COOLDOWN_MS) {
    quotaExceededAtMs = null;
    quotaExceededReason = '';
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem(QUOTA_STATUS_STORAGE_KEY);
      } catch {}
    }
    return false;
  }
  return true;
}

export function getQuotaExceededInfo(): FirestoreQuotaStatus {
  return {
    quotaExceeded: getIsQuotaExceeded(),
    exceededAt: quotaExceededAtMs,
    reason: quotaExceededReason,
  };
}

function emitQuotaStatusEvent(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('firestore_quota_status', {
        detail: getQuotaExceededInfo(),
      })
    );
  }
}

export function markQuotaExceeded(reason?: string): void {
  const wasExceeded = getIsQuotaExceeded();
  quotaExceededAtMs = Date.now();
  if (reason) quotaExceededReason = reason;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(
        QUOTA_STATUS_STORAGE_KEY,
        JSON.stringify({ exceededAt: quotaExceededAtMs, reason: quotaExceededReason })
      );
    } catch {}
  }
  if (!wasExceeded) {
    emitQuotaStatusEvent();
  }
}

export function clearQuotaExceededFlag(): void {
  const wasExceeded = quotaExceededAtMs !== null;
  quotaExceededAtMs = null;
  quotaExceededReason = '';
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(QUOTA_STATUS_STORAGE_KEY);
    } catch {}
  }
  if (wasExceeded) {
    emitQuotaStatusEvent();
  }
}

export function subscribeQuotaStatus(
  callback: (status: FirestoreQuotaStatus) => void
): () => void {
  callback(getQuotaExceededInfo());
  if (typeof window === 'undefined') return () => {};
  const handler = (e: Event) => {
    const detail = (e as CustomEvent<FirestoreQuotaStatus>).detail;
    callback(detail || getQuotaExceededInfo());
  };
  window.addEventListener('firestore_quota_status', handler);
  return () => window.removeEventListener('firestore_quota_status', handler);
}

function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
) {
  const errMsg = error instanceof Error ? error.message : String(error);
  if (isQuotaExceededError(error)) {
    markQuotaExceeded(errMsg);
    console.warn(`[firebase] Quota limit reached (${operationType} ${path || ''}); falling back to offline cache.`);
    return;
  }

  const isOffline =
    errMsg.includes('offline') ||
    errMsg.includes('Failed to get document because the client is offline') ||
    errMsg.includes('Could not reach Cloud Firestore backend') ||
    errMsg.includes('securetoken.googleapis.com') ||
    errMsg.includes('token-service-api') ||
    errMsg.includes('Fetching auth token failed');

  const errInfo: FirestoreErrorInfo = {
    error: isOffline ? 'Firestore is currently in offline mode' : errMsg,
    authInfo: {
      userId: resolveCanonicalUid(auth.currentUser?.uid) || auth.currentUser?.uid || null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo: (auth.currentUser?.providerData || []).map((provider) => ({
        providerId: provider.providerId,
        displayName: provider.displayName,
        email: provider.email,
        photoUrl: provider.photoURL,
      })),
    },
    operationType,
    path,
  };

  console.error('Firestore Error: ', JSON.stringify(errInfo));
  if (!isOffline) {
    throw new Error(JSON.stringify(errInfo));
  }
}

/**
 * Recursively removes all `undefined` values and functions from an object or array,
 * preventing Firestore fatal errors such as:
 * "Function setDoc() called with invalid data. Unsupported field value: undefined"
 */
export function sanitizeForFirestore<T>(data: T): T {
  if (data === null || data === undefined) {
    return null as unknown as T;
  }
  if (typeof data === 'number' && Number.isNaN(data)) {
    return null as unknown as T;
  }
  if (Array.isArray(data)) {
    return data
      .filter((item) => item !== undefined && typeof item !== 'function')
      .map((item) => sanitizeForFirestore(item)) as unknown as T;
  }
  if (typeof data === 'object') {
    if (data instanceof Date || data instanceof Timestamp || data instanceof FieldValue) {
      return data;
    }
    const cleanObj: Record<string, any> = {};
    for (const [key, val] of Object.entries(data as Record<string, any>)) {
      if (val !== undefined && typeof val !== 'function') {
        cleanObj[key] = sanitizeForFirestore(val);
      }
    }
    return cleanObj as T;
  }
  return data;
}

const EQUIPMENT_ALLOWED_KEYS = new Set([
  'id', 'name', 'code', 'sap', 'spec', 'source', 'date', 'qty', 'tax', 'price',
  'location', 'img', 'no', 'exp', 'note', 'type', 'category', 'groupName', 'roomId',
  'barcode', 'serialNumber', 'subExps', 'subItemQuantities', 'checkType',
  'subItems', 'unitText', 'initialQtyText', 'channelId', 'wardId',
  'orderNumber', 'orderNo', 'assetCode', 'sapCode', 'brandModel', 'status', 'statusNote', 'isMarked',
  'readingUnit', 'readingMin', 'readingCount', 'readingDefault', 'updatedAt',
]);

const DRUG_ALLOWED_KEYS = new Set([
  'id', 'category', 'name', 'remaining', 'totalQty', 'receivedDate',
  'receivedQty', 'minStock', 'batchRequest', 'unit', 'expDate', 'exp',
  'lotNumber', 'lots', 'batches', 'tmtCode', 'hospitalDrugCode',
  'spec', 'note', 'img', 'barcode', 'channelId', 'wardId', 'updatedAt',
]);

const USER_ALLOWED_KEYS = new Set([
  'id', 'uid', 'email', 'username', 'name', 'displayName', 'role', 'position',
  'signature', 'signatureDataUrl', 'active', 'must', 'created', 'last',
  'updatedAt', 'avatar', 'avatarUrl', 'joinedWards', 'ringColor',
]);

const WARD_ALLOWED_KEYS = new Set([
  'id', 'name', 'lists', 'globalChecks', 'emergencyWeekDates',
  'deletedItemIds', 'drugsCleared', 'equipmentCleared',
  'bagCleared', 'cartCleared',
  'equipmentSeeded', 'drugsSeeded', 'migratedFromLegacy',
  'pinEnabled', 'pinHash', 'pinSalt', 'sheetUrl', 'apiUrl', 'updatedAt',
]);

function normalizeFirestoreDocId(rawId: string, prefix: string): string {
  const safe = String(rawId || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return safe || `${prefix}_${Date.now()}`;
}

function isValidFirestoreDocId(id?: string): boolean {
  return Boolean(id && /^[a-zA-Z0-9_-]{1,128}$/.test(id));
}

const EQUIPMENT_STRING_LIMITS: Record<string, number> = {
  code: 150,
  sap: 150,
  spec: 1000,
  source: 200,
  date: 100,
  qty: 100,
  tax: 50,
  price: 100,
  location: 200,
  no: 50,
  exp: 1000,
  note: 1000,
  type: 50,
  category: 200,
  groupName: 200,
  roomId: 100,
  barcode: 150,
  serialNumber: 150,
  checkType: 30,
  unitText: 100,
  initialQtyText: 100,
  channelId: 128,
  orderNumber: 50,
  orderNo: 50,
  assetCode: 150,
  sapCode: 150,
  brandModel: 500,
  status: 100,
  statusNote: 500,
  readingUnit: 30,
  readingDefault: 200,
};

const DRUG_STRING_LIMITS: Record<string, number> = {
  receivedDate: 100,
  batchRequest: 150,
  unit: 100,
  expDate: 1000,
  exp: 1000,
  lotNumber: 150,
  tmtCode: 100,
  hospitalDrugCode: 100,
  spec: 500,
  note: 1000,
  barcode: 150,
  channelId: 128,
};

export function sanitizeEquipmentForFirestore(
  item: EquipmentItem,
  fallbackId?: string,
  wardIdOverride?: string
): Record<string, any> {
  const resolvedWard = resolveWardId(wardIdOverride || (item as any).wardId || (item as any).channelId);
  const safeId = normalizeFirestoreDocId(
    item.id || fallbackId || `eq_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    'eq'
  );
  const out: Record<string, any> = {
    id: safeId,
    wardId: resolvedWard,
    name: String(item.name || 'รายการครุภัณฑ์').trim().slice(0, 300) || 'รายการครุภัณฑ์',
    updatedAt: new Date().toISOString().slice(0, 100),
  };
  for (const key of EQUIPMENT_ALLOWED_KEYS) {
    if (key === 'id' || key === 'name' || key === 'wardId' || key === 'updatedAt') continue;
    const val = (item as any)[key];
    if (val === undefined || typeof val === 'function') continue;
    if (key === 'isMarked') {
      if (val !== null) out.isMarked = Boolean(val);
    } else if (key === 'readingMin' || key === 'readingCount') {
      if (val !== null && val !== '') {
        const n = Number(val);
        if (Number.isFinite(n)) out[key] = key === 'readingCount' ? Math.max(1, Math.min(12, Math.round(n))) : n;
      }
    } else if (key === 'subItems') {
      if (Array.isArray(val) && val.length > 0) {
        out.subItems = val.slice(0, 100).map((s) => String(s ?? '').slice(0, 200));
      }
    } else if (key === 'subItemQuantities') {
      if (Array.isArray(val) && val.length > 0) {
        out.subItemQuantities = val.slice(0, 100).map((q) => {
          const n = Number(q);
          return Number.isFinite(n) ? n : 1;
        });
      }
    } else if (key === 'subExps') {
      if (Array.isArray(val) && val.length > 0) {
        out.subExps = val.slice(0, 100).map((se) => {
          if (!se || typeof se !== 'object') return {};
          return {
            ...(se.label !== undefined ? { label: String(se.label).slice(0, 200) } : {}),
            ...(se.exp !== undefined ? { exp: String(se.exp).slice(0, 200) } : {}),
            ...(se.qty !== undefined && Number.isFinite(Number(se.qty)) ? { qty: Number(se.qty) } : {}),
            ...(se.hasNoExp !== undefined ? { hasNoExp: Boolean(se.hasNoExp) } : {}),
          };
        });
      }
    } else if (key === 'img') {
      if (typeof val === 'string' && val.length > 0) {
        out.img = val.length <= 490000 ? val : '';
      }
    } else if (key in EQUIPMENT_STRING_LIMITS) {
      if (val !== null && (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean')) {
        out[key] = String(val).slice(0, EQUIPMENT_STRING_LIMITS[key]);
      }
    }
  }
  return sanitizeForFirestore(out);
}

export function sanitizeDrugForFirestore(
  item: DrugItem,
  wardIdOverride?: string
): Record<string, any> {
  const resolvedWard = resolveWardId(wardIdOverride || (item as any).wardId || item.channelId);
  const safeId = normalizeFirestoreDocId(item.id || `drug_${Date.now()}`, 'drug');
  const cat =
    item.category === 'monthly' || item.category === 'quarterly' || item.category === 'adhoc'
      ? item.category
      : 'monthly';
  const out: Record<string, any> = {
    id: safeId,
    wardId: resolvedWard,
    name: String(item.name || 'รายการยา').trim().slice(0, 300) || 'รายการยา',
    category: cat,
    updatedAt: new Date().toISOString().slice(0, 100),
  };
  for (const key of DRUG_ALLOWED_KEYS) {
    if (key === 'id' || key === 'name' || key === 'category' || key === 'wardId' || key === 'updatedAt') continue;
    const val = (item as any)[key];
    if (val === undefined || typeof val === 'function') continue;
    if (key === 'remaining' || key === 'totalQty' || key === 'receivedQty' || key === 'minStock') {
      if (val === null) out[key] = null;
      else {
        const n = Number(val);
        if (Number.isFinite(n)) out[key] = n;
      }
    } else if (key === 'lots' || key === 'batches') {
      if (val === null) out[key] = null;
      else if (Array.isArray(val)) out[key] = val.slice(0, 100);
    } else if (key === 'img') {
      if (val === null) out.img = null;
      else if (typeof val === 'string') out.img = val.length <= 490000 ? val : '';
    } else if (key in DRUG_STRING_LIMITS) {
      if (val === null) {
        out[key] = null;
      } else if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
        out[key] = String(val).slice(0, DRUG_STRING_LIMITS[key]);
      }
    }
  }
  return sanitizeForFirestore(out);
}

/**
 * Converts a File, Blob, or data:image/... string into a compressed JPEG Blob
 * (max 1024px, quality 0.78) so uploads are fast and lightweight.
 */
async function compressImageSourceToJpegBlob(
  source: File | Blob | string,
  maxWidth: number = 1024,
  quality: number = 0.78
): Promise<{ blob: Blob; fallbackDataUrl: string }> {
  const dataUrl: string = await new Promise((resolve, reject) => {
    if (typeof source === 'string') {
      resolve(source);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพได้'));
    reader.readAsDataURL(source);
  });

  if (typeof document === 'undefined') {
    const res = await fetch(dataUrl);
    const blob = await res.blob();
    return { blob, fallbackDataUrl: dataUrl };
  }

  return new Promise((resolve) => {
    const img = new window.Image();
    img.onload = () => {
      try {
        let width = img.naturalWidth || img.width || maxWidth;
        let height = img.naturalHeight || img.height || maxWidth;
        if (width > maxWidth || height > maxWidth) {
          if (width > height) {
            height = Math.max(1, Math.round((height * maxWidth) / width));
            width = maxWidth;
          } else {
            width = Math.max(1, Math.round((width * maxWidth) / height));
            height = maxWidth;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          fetch(dataUrl)
            .then((r) => r.blob())
            .then((b) => resolve({ blob: b, fallbackDataUrl: dataUrl }))
            .catch(() => resolve({ blob: new Blob(), fallbackDataUrl: dataUrl }));
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        const compressedUrl = canvas.toDataURL('image/jpeg', quality);
        // Tighter fallback if offline / Storage unavailable so Firestore docs stay compact
        const tightFallback =
          compressedUrl.length <= 140000
            ? compressedUrl
            : canvas.toDataURL('image/jpeg', 0.45);

        canvas.toBlob(
          (blob) => {
            if (blob) {
              resolve({ blob, fallbackDataUrl: tightFallback });
            } else {
              fetch(compressedUrl)
                .then((r) => r.blob())
                .then((b) => resolve({ blob: b, fallbackDataUrl: tightFallback }))
                .catch(() => resolve({ blob: new Blob(), fallbackDataUrl: tightFallback }));
            }
          },
          'image/jpeg',
          quality
        );
      } catch {
        resolve({
          blob: new Blob(),
          fallbackDataUrl: dataUrl.length <= 180000 ? dataUrl : dataUrl.slice(0, 180000),
        });
      }
    };
    img.onerror = () => {
      resolve({
        blob: new Blob(),
        fallbackDataUrl: dataUrl.length <= 180000 ? dataUrl : '',
      });
    };
    img.src = dataUrl;
  });
}

/**
 * Compresses an item image and uploads it to Firebase Storage, returning a lightweight HTTPS URL
 * so Firestore documents stay tiny (< 1KB per item image) instead of hitting 1MB limits.
 * Falls back gracefully to a tightly compressed Base64 string if Storage is unreachable.
 */
export async function uploadOptimizedImageToFirebaseStorage(
  imageSource: File | Blob | string | undefined | null,
  options: {
    wardId?: string;
    folder?: 'equipment' | 'drugs' | 'avatars' | 'signatures';
    itemId?: string;
  } = {}
): Promise<string> {
  if (!imageSource) return '';
  if (typeof imageSource === 'string') {
    const trimmed = imageSource.trim();
    if (!trimmed) return '';
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      return trimmed;
    }
    if (!trimmed.startsWith('data:image/')) {
      return trimmed;
    }
  }

  const resolvedWard = resolveWardId(options.wardId || getActiveWardIdFromStorage());
  const folder = options.folder || 'equipment';
  const safeItemId = normalizeFirestoreDocId(
    options.itemId || `img_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    'img'
  );

  const { blob, fallbackDataUrl } = await compressImageSourceToJpegBlob(imageSource, 1024, 0.78);
  if (!blob || blob.size === 0) {
    return fallbackDataUrl;
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return fallbackDataUrl;
  }

  try {
    const fileRef = storageRef(storage, `wards/${resolvedWard}/${folder}/${safeItemId}_${Date.now()}.jpg`);
    const uploadPromise = (async () => {
      await uploadBytes(fileRef, blob, {
        contentType: 'image/jpeg',
        cacheControl: 'public,max-age=31536000',
      });
      return await getDownloadURL(fileRef);
    })();
    const timeoutPromise = new Promise<string>((_, reject) =>
      setTimeout(() => reject(new Error('Storage upload timeout')), 8000)
    );
    const downloadUrl = await Promise.race([uploadPromise, timeoutPromise]);
    return downloadUrl || fallbackDataUrl;
  } catch (err) {
    console.warn(`[firebase] Storage upload fallback to compressed data URL (${folder}/${safeItemId}):`, err);
    return fallbackDataUrl;
  }
}

function sanitizeListsMapForWardDoc(listsValue: Record<string, any>): Record<string, any> {
  if (!listsValue || typeof listsValue !== 'object') return listsValue;
  const cleanedLists: Record<string, any> = {};
  Object.entries(listsValue).forEach(([catKey, listConfig]) => {
    if (!listConfig || typeof listConfig !== 'object') {
      cleanedLists[catKey] = listConfig;
      return;
    }
    const groups = (listConfig as any).groups;
    if (!groups || typeof groups !== 'object') {
      cleanedLists[catKey] = listConfig;
      return;
    }
    const cleanedGroups: Record<string, any[]> = {};
    Object.entries(groups).forEach(([gName, items]) => {
      if (!Array.isArray(items)) {
        cleanedGroups[gName] = items as any;
        return;
      }
      cleanedGroups[gName] = items.map((it: any) => {
        if (!it || typeof it !== 'object') return it;
        const imgVal = typeof it.img === 'string' ? it.img.trim() : '';
        // Strip oversized inline Base64 data URLs from the monolithic ward `lists` doc
        // (keeps lightweight HTTPS Firebase Storage URLs intact!)
        if (imgVal.startsWith('data:image/') && imgVal.length > 35000) {
          const { img: _dropped, ...rest } = it;
          return rest;
        }
        return it;
      });
    });
    cleanedLists[catKey] = {
      ...(listConfig as any),
      groups: cleanedGroups,
    };
  });
  return cleanedLists;
}

const WARD_STRING_LIMITS: Record<string, number> = {
  pinHash: 128,
  pinSalt: 64,
  sheetUrl: 1000,
  apiUrl: 1000,
};

const WARD_BOOL_KEYS = new Set([
  'drugsCleared',
  'equipmentCleared',
  'bagCleared',
  'cartCleared',
  'equipmentSeeded',
  'drugsSeeded',
  'migratedFromLegacy',
  'pinEnabled',
]);

function isPlainRecord(val: unknown): val is Record<string, any> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

function sanitizeWardPatch(wardId: string, patch: Record<string, any>): Record<string, any> {
  const resolved = resolveWardId(wardId);
  const out: Record<string, any> = {
    updatedAt: new Date().toISOString().slice(0, 100),
  };
  for (const [key, val] of Object.entries(patch || {})) {
    if (!WARD_ALLOWED_KEYS.has(key) || val === undefined || typeof val === 'function') continue;
    if (key === 'id') {
      out.id = resolved;
    } else if (key === 'deletedItemIds') {
      if (val === null) out.deletedItemIds = null;
      else if (Array.isArray(val)) out.deletedItemIds = val.slice(-500);
    } else if (key === 'name') {
      if (val === null) out.name = null;
      else if (typeof val === 'string') out.name = val.trim().slice(0, 150);
    } else if (key === 'lists') {
      if (val === null) out.lists = null;
      else if (isPlainRecord(val)) out.lists = sanitizeListsMapForWardDoc(val);
    } else if (key === 'globalChecks' || key === 'emergencyWeekDates') {
      if (val === null) out[key] = null;
      else if (isPlainRecord(val)) out[key] = val;
    } else if (WARD_BOOL_KEYS.has(key)) {
      if (val === null) out[key] = null;
      else out[key] = Boolean(val);
    } else if (key in WARD_STRING_LIMITS) {
      if (val === null) out[key] = null;
      else if (typeof val === 'string') out[key] = val.slice(0, WARD_STRING_LIMITS[key]);
    }
  }
  return sanitizeForFirestore(out);
}

const wardInitInFlight = new Map<string, Promise<any | null>>();
const verifiedServerWards = new Set<string>();
const cachedWardDocs = new Map<string, { data: any; fetchedAt: number }>();

/**
 * Ensures `wards/{wardId}` document exists before subcollection reads/writes (`wardExists` Master Gate).
 * When `ANES-MASTER` is brand new and an authenticated user is migrating from legacy collections,
 * performs a safe one-time migration so existing hospital data carries forward seamlessly.
 */
export async function ensureWardWorkspaceInitialized(
  wardId?: string,
  seedPayload?: Record<string, any>,
  options?: { forceServer?: boolean }
): Promise<any | null> {
  const resolved = resolveWardId(wardId);
  if (!resolved) return null;
  const forceServer = Boolean(options?.forceServer);
  const cachedEntry = cachedWardDocs.get(resolved);
  if (!forceServer && verifiedServerWards.has(resolved) && !seedPayload) {
    if (cachedEntry && Date.now() - cachedEntry.fetchedAt < 15_000) {
      return cachedEntry.data;
    }
    return { id: resolved };
  }
  if (!forceServer && wardInitInFlight.has(resolved)) {
    return wardInitInFlight.get(resolved)!;
  }

  const task = (async () => {
    const wardRef = doc(db, 'wards', resolved);
    try {
      if (getIsQuotaExceeded()) {
        if (forceServer) return null;
        const cachedSnap = await getDoc(wardRef).catch(() => null);
        if (cachedSnap?.exists()) {
          const data = { id: resolved, ...cachedSnap.data(), _fromCache: true };
          cachedWardDocs.set(resolved, { data, fetchedAt: Date.now() });
          return data;
        }
        return cachedEntry?.data
          ? { ...cachedEntry.data, _fromCache: true }
          : { id: resolved, offlineFallback: true, _fromCache: true };
      }

      let existingSnap: any = null;
      try {
        existingSnap = await getDocFromServer(wardRef);
      } catch (serverErr: any) {
        if (isQuotaExceededError(serverErr)) {
          markQuotaExceeded(serverErr?.message);
        }
        const msg = String(serverErr?.message || '');
        const code = String(serverErr?.code || '');
        if (code === 'unavailable' || msg.includes('offline') || isQuotaExceededError(serverErr)) {
          if (forceServer) {
            return null;
          }
          existingSnap = await getDoc(wardRef).catch(() => null);
          if (existingSnap?.exists()) {
            const data = { id: resolved, ...existingSnap.data(), _fromCache: true };
            cachedWardDocs.set(resolved, { data, fetchedAt: Date.now() });
            return data;
          }
          return null;
        }
      }

      if (existingSnap?.exists()) {
        verifiedServerWards.add(resolved);
        const data = { id: resolved, ...existingSnap.data() };
        cachedWardDocs.set(resolved, { data, fetchedAt: Date.now() });
        return data;
      }

      // First-time setup for this ward workspace
      const minimalWorkspace: Record<string, any> = {
        id: resolved,
        name:
          resolved === DEFAULT_WARD_ID
            ? 'ห้องวิสัญญี (ANES-MASTER)'
            : seedPayload?.name || `ห้องวอร์ด ${resolved}`,
        lists: isPlainRecord(seedPayload?.lists) ? seedPayload!.lists : {},
        globalChecks: isPlainRecord(seedPayload?.globalChecks) ? seedPayload!.globalChecks : {},
        emergencyWeekDates: isPlainRecord(seedPayload?.emergencyWeekDates)
          ? seedPayload!.emergencyWeekDates
          : {},
        deletedItemIds: Array.isArray(seedPayload?.deletedItemIds)
          ? seedPayload.deletedItemIds.slice(-500)
          : [],
        updatedAt: new Date().toISOString(),
      };

      const initialWorkspace: Record<string, any> = { ...minimalWorkspace };

      // Optional one-time legacy migration into ANES-MASTER when an authenticated user upgrades
      if (resolved === DEFAULT_WARD_ID && auth.currentUser && !getIsQuotaExceeded()) {
        try {
          const [legacyMasterSnap, legacyFlagsSnap, legacyEqSnap, legacyDrugsSnap, legacyHistorySnap] =
            await Promise.all([
              getDoc(doc(db, 'channels', 'channel_master')).catch(() => null),
              getDoc(doc(db, 'settings', 'app_state')).catch(() => null),
              getDocs(collection(db, 'equipment')).catch(() => null),
              getDocs(collection(db, 'drugs')).catch(() => null),
              getDocs(collection(db, 'inspection_records')).catch(() => null),
            ]);

          const legacyMaster = legacyMasterSnap?.exists() ? legacyMasterSnap.data() : null;
          const legacyFlags = legacyFlagsSnap?.exists() ? legacyFlagsSnap.data() : null;

          if (legacyMaster) {
            if (isPlainRecord(legacyMaster.lists) && Object.keys(legacyMaster.lists).length > 0) {
              initialWorkspace.lists = legacyMaster.lists;
            }
            if (isPlainRecord(legacyMaster.globalChecks)) {
              initialWorkspace.globalChecks = legacyMaster.globalChecks;
            }
            if (isPlainRecord(legacyMaster.emergencyWeekDates)) {
              initialWorkspace.emergencyWeekDates = legacyMaster.emergencyWeekDates;
            }
            if (Array.isArray(legacyMaster.deletedItemIds)) {
              initialWorkspace.deletedItemIds = legacyMaster.deletedItemIds.slice(-500);
            }
          }
          if (legacyFlags) {
            if (typeof legacyFlags.drugsCleared === 'boolean') initialWorkspace.drugsCleared = legacyFlags.drugsCleared;
            if (typeof legacyFlags.equipmentCleared === 'boolean') initialWorkspace.equipmentCleared = legacyFlags.equipmentCleared;
            if (typeof legacyFlags.bagCleared === 'boolean') initialWorkspace.bagCleared = legacyFlags.bagCleared;
            if (typeof legacyFlags.cartCleared === 'boolean') initialWorkspace.cartCleared = legacyFlags.cartCleared;
          }

          const hasLegacyEq = Boolean(legacyEqSnap && !legacyEqSnap.empty);
          const hasLegacyDrugs = Boolean(legacyDrugsSnap && !legacyDrugsSnap.empty);
          const hasLegacyHistory = Boolean(legacyHistorySnap && !legacyHistorySnap.empty);

          if (legacyMaster || hasLegacyEq || hasLegacyDrugs || hasLegacyHistory) {
            initialWorkspace.migratedFromLegacy = true;
            if (hasLegacyEq) initialWorkspace.equipmentSeeded = true;
            if (hasLegacyDrugs) initialWorkspace.drugsSeeded = true;
          }

          const cleanInit = sanitizeWardPatch(resolved, { ...initialWorkspace, id: resolved });
          await setDoc(wardRef, cleanInit);
          verifiedServerWards.add(resolved);

          if (hasLegacyEq && legacyEqSnap) {
            const docs = legacyEqSnap.docs;
            for (let i = 0; i < docs.length; i += 400) {
              const batch = writeBatch(db);
              docs.slice(i, i + 400).forEach((d) => {
                const payload = sanitizeEquipmentForFirestore(
                  { ...(d.data() as EquipmentItem), id: d.id },
                  d.id,
                  resolved
                );
                batch.set(doc(db, 'wards', resolved, 'equipment', payload.id), payload);
              });
              await batch.commit();
            }
          }

          if (hasLegacyDrugs && legacyDrugsSnap) {
            const docs = legacyDrugsSnap.docs;
            for (let i = 0; i < docs.length; i += 400) {
              const batch = writeBatch(db);
              docs.slice(i, i + 400).forEach((d) => {
                const payload = sanitizeDrugForFirestore(
                  { ...(d.data() as DrugItem), id: d.id },
                  resolved
                );
                batch.set(doc(db, 'wards', resolved, 'drugs', payload.id), payload);
              });
              await batch.commit();
            }
          }

          if (hasLegacyHistory && legacyHistorySnap) {
            const docs = legacyHistorySnap.docs.slice(0, 100);
            for (let i = 0; i < docs.length; i += 400) {
              const batch = writeBatch(db);
              docs.slice(i, i + 400).forEach((d) => {
                const rec = d.data() || {};
                const recId = normalizeFirestoreDocId(d.id, 'rec');
                batch.set(
                  doc(db, 'wards', resolved, 'inspection_records', recId),
                  sanitizeForFirestore({ ...rec, id: recId, wardId: resolved })
                );
              });
              await batch.commit();
            }
          }

          return cleanInit;
        } catch {
          // Proceed with clean ward initialization if legacy read/migration fails
        }
      }

      const cleanInit = sanitizeWardPatch(resolved, { ...minimalWorkspace, id: resolved });
      await setDoc(wardRef, cleanInit);
      verifiedServerWards.add(resolved);
      return cleanInit;
    } catch (err) {
      console.warn(`[firebase] ensureWardWorkspaceInitialized(${resolved}) warning:`, err);
      return null;
    } finally {
      if (!forceServer) {
        wardInitInFlight.delete(resolved);
      }
    }
  })();

  if (!forceServer) {
    wardInitInFlight.set(resolved, task);
  }
  return task;
}

/**
 * Updates fields on `wards/{wardId}` cleanly using updateDoc (replaces whole top-level map fields
 * like `lists` or `globalChecks` so deleted groups/keys never linger), falling back to setDoc if missing
 * or if an older document contains legacy unallowed keys.
 */
export async function saveWardWorkspacePatchToFirebase(
  wardId: string,
  patch: Record<string, any>
): Promise<boolean> {
  const resolved = resolveWardId(wardId);
  if (!resolved || getIsQuotaExceeded()) return false;
  const path = `wards/${resolved}`;
  const wardRef = doc(db, 'wards', resolved);
  try {
    const patchKeys = sanitizeWardPatch(resolved, patch);
    delete patchKeys.id; // id is immutable on update
    if (Object.keys(patchKeys).length === 0) return true;

    try {
      await updateDoc(wardRef, patchKeys);
      verifiedServerWards.add(resolved);
    } catch (err: any) {
      if (isQuotaExceededError(err)) {
        markQuotaExceeded(err?.message);
        return false;
      }
      const code = String(err?.code || '');
      const msg = String(err?.message || '');
      if (code === 'not-found' || msg.includes('No document to update')) {
        const fullCreate = sanitizeWardPatch(resolved, { id: resolved, ...patch });
        await setDoc(wardRef, fullCreate);
        verifiedServerWards.add(resolved);
      } else if (code === 'permission-denied' || msg.includes('Missing or insufficient permissions')) {
        const snap = await getDocFromServer(wardRef).catch(() => getDoc(wardRef).catch(() => null));
        const existingData = snap?.exists() ? snap.data() || {} : {};
        const rebuilt = sanitizeWardPatch(resolved, { ...existingData, ...patch, id: resolved });
        await setDoc(wardRef, rebuilt);
        verifiedServerWards.add(resolved);
      } else {
        throw err;
      }
    }
    const prevCached = cachedWardDocs.get(resolved)?.data || { id: resolved };
    cachedWardDocs.set(resolved, {
      data: { ...prevCached, ...patchKeys, id: resolved },
      fetchedAt: Date.now(),
    });
    return true;
  } catch (e) {
    handleFirestoreError(e, OperationType.WRITE, path);
    return false;
  }
}

export function subscribeWardWorkspace(
  wardId: string,
  callback: (data: Record<string, any> | null, meta: { fromCache: boolean; hasPendingWrites: boolean }) => void
): () => void {
  const resolved = resolveWardId(wardId);
  if (!resolved) return () => {};
  const path = `wards/${resolved}`;
  try {
    return onSnapshot(
      doc(db, 'wards', resolved),
      (snap) => {
        callback(
          snap.exists() ? ({ id: resolved, ...snap.data() } as Record<string, any>) : null,
          { fromCache: snap.metadata.fromCache, hasPendingWrites: snap.metadata.hasPendingWrites }
        );
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, path);
      }
    );
  } catch {
    return () => {};
  }
}

export function subscribeWardEquipment(
  wardId: string,
  callback: (items: EquipmentItem[]) => void
): () => void {
  const resolved = resolveWardId(wardId);
  if (!resolved) return () => {};
  const path = `wards/${resolved}/equipment`;
  try {
    const q = query(
      collection(db, 'wards', resolved, 'equipment'),
      where('wardId', '==', resolved),
      limit(2000)
    );
    return onSnapshot(
      q,
      (snap) => {
        const items: EquipmentItem[] = [];
        snap.forEach((d) => items.push({ ...d.data(), id: d.id } as EquipmentItem));
        callback(items);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    );
  } catch {
    return () => {};
  }
}

export function subscribeWardDrugs(
  wardId: string,
  callback: (drugs: DrugItem[]) => void
): () => void {
  const resolved = resolveWardId(wardId);
  if (!resolved) return () => {};
  const path = `wards/${resolved}/drugs`;
  try {
    const q = query(
      collection(db, 'wards', resolved, 'drugs'),
      where('wardId', '==', resolved),
      limit(2000)
    );
    return onSnapshot(
      q,
      (snap) => {
        const items: DrugItem[] = [];
        snap.forEach((d) => items.push({ ...d.data(), id: d.id } as DrugItem));
        callback(items);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    );
  } catch {
    return () => {};
  }
}

export function subscribeWardInspectionHistory(
  wardId: string,
  callback: (records: InspectionHistoryRecord[]) => void
): () => void {
  const resolved = resolveWardId(wardId);
  if (!resolved) return () => {};
  const path = `wards/${resolved}/inspection_records`;
  try {
    const q = query(
      collection(db, 'wards', resolved, 'inspection_records'),
      where('wardId', '==', resolved),
      limit(200)
    );
    return onSnapshot(
      q,
      (snap) => {
        const records: InspectionHistoryRecord[] = [];
        snap.forEach((docSnap) => records.push({ ...docSnap.data(), id: docSnap.id } as InspectionHistoryRecord));
        records.sort((a, b) => String(b.timestamp || '').localeCompare(String(a.timestamp || '')));
        callback(records.slice(0, 50));
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    );
  } catch {
    return () => {};
  }
}

// --- SHARED WARD EQUIPMENT & DRUG HELPERS (Channel-compatible aliases -> wards/{wardId}/...) ---

export async function fetchChannelEquipmentFromFirebase(wardId: string): Promise<EquipmentItem[]> {
  const resolved = resolveWardId(wardId);
  if (!resolved) return [];
  const path = `wards/${resolved}/equipment`;
  try {
    const q = query(collection(db, 'wards', resolved, 'equipment'), where('wardId', '==', resolved));
    const snap = await getDocs(q);
    const items: EquipmentItem[] = [];
    snap.forEach((d) => items.push({ ...d.data(), id: d.id } as EquipmentItem));
    return items;
  } catch (e) {
    handleFirestoreError(e, OperationType.LIST, path);
    return [];
  }
}

async function commitWithWardBootstrapRetry(
  resolved: string,
  writeFn: () => Promise<void>,
  atomicFallbackFn: (minimalWardDoc: Record<string, any>) => Promise<void>
): Promise<void> {
  try {
    await writeFn();
  } catch (err: any) {
    const msg = String(err?.message || '');
    const code = String(err?.code || '');
    if (code !== 'permission-denied' && !msg.includes('Missing or insufficient permissions')) {
      throw err;
    }
    // Refresh the Auth ID token once in case cached token claims (e.g. email_verified) went stale
    if (auth.currentUser) {
      await auth.currentUser.getIdToken(true).catch(() => {});
    }
    verifiedServerWards.delete(resolved);
    cachedWardDocs.delete(resolved);
    const reinit = await ensureWardWorkspaceInitialized(resolved, undefined, { forceServer: true });
    if (reinit && !reinit._fromCache) {
      try {
        await writeFn();
        return;
      } catch (retryErr: any) {
        const retryMsg = String(retryErr?.message || '');
        const retryCode = String(retryErr?.code || '');
        if (
          retryCode !== 'permission-denied' &&
          !retryMsg.includes('Missing or insufficient permissions')
        ) {
          throw retryErr;
        }
        console.warn(
          `[firebase] Permission denied on ${resolved} even after token refresh & ward bootstrap check`,
          { hasUser: Boolean(auth.currentUser), emailVerified: auth.currentUser?.emailVerified ?? null }
        );
        // Ward doc already exists on server: do NOT overwrite existing data
        throw retryErr;
      }
    }
    // Check server existence directly before falling back to atomic create
    const wardRef = doc(db, 'wards', resolved);
    let serverConfirmedMissing = false;
    try {
      const snap = await getDocFromServer(wardRef);
      if (snap.exists()) {
        await writeFn();
        verifiedServerWards.add(resolved);
        return;
      }
      serverConfirmedMissing = true;
    } catch (checkErr: any) {
      const checkCode = String(checkErr?.code || '');
      if (checkCode === 'not-found') {
        serverConfirmedMissing = true;
      } else {
        throw err;
      }
    }
    if (!serverConfirmedMissing) {
      throw err;
    }
    // Final recovery: atomically create minimal ward doc alongside subcollection write
    const minimalWardDoc = sanitizeWardPatch(resolved, {
      id: resolved,
      name:
        resolved === DEFAULT_WARD_ID
          ? 'ห้องวิสัญญี (ANES-MASTER)'
          : `ห้องวอร์ด ${resolved}`,
      lists: {},
      globalChecks: {},
      emergencyWeekDates: {},
      deletedItemIds: [],
      updatedAt: new Date().toISOString(),
    });
    await atomicFallbackFn(minimalWardDoc);
    verifiedServerWards.add(resolved);
  }
}

export async function saveChannelEquipmentItemToFirebase(wardId: string, item: EquipmentItem) {
  if (getIsQuotaExceeded()) return item;
  const resolved = resolveWardId(wardId);
  await authReadyPromise;
  await ensureWardWorkspaceInitialized(resolved);
  let itemWithOptimizedImg = item;
  if (typeof item.img === 'string' && item.img.trim().startsWith('data:image/')) {
    const uploadedUrl = await uploadOptimizedImageToFirebaseStorage(item.img, {
      wardId: resolved,
      folder: 'equipment',
      itemId: item.id || item.code || item.name,
    });
    if (uploadedUrl) {
      itemWithOptimizedImg = { ...item, img: uploadedUrl };
    }
  }
  const cleanPayload = sanitizeEquipmentForFirestore(itemWithOptimizedImg, undefined, resolved);
  const id = cleanPayload.id;
  const path = `wards/${resolved}/equipment/${id}`;
  const wardRef = doc(db, 'wards', resolved);
  const eqRef = doc(db, 'wards', resolved, 'equipment', id);
  try {
    await commitWithWardBootstrapRetry(
      resolved,
      () => setDoc(eqRef, cleanPayload),
      (minimalWardDoc) => {
        const batch = writeBatch(db);
        batch.set(wardRef, minimalWardDoc);
        batch.set(eqRef, cleanPayload);
        return batch.commit();
      }
    );
    return { ...itemWithOptimizedImg, id };
  } catch (e: any) {
    let errorToReport: unknown = e;
    if (String(e?.code || '') === 'permission-denied' || String(e?.message || '').includes('Missing or insufficient permissions')) {
      const extraKeys = Object.keys(cleanPayload).filter((k) => !EQUIPMENT_ALLOWED_KEYS.has(k));
      const badStrings = Object.entries(EQUIPMENT_STRING_LIMITS)
        .filter(([k, lim]) => cleanPayload[k] != null && (typeof cleanPayload[k] !== 'string' || cleanPayload[k].length > lim))
        .map(([k]) => k);
      const badTypes: string[] = [];
      if (cleanPayload.updatedAt != null && (typeof cleanPayload.updatedAt !== 'string' || cleanPayload.updatedAt.length > 100)) badTypes.push('updatedAt');
      if (cleanPayload.isMarked != null && typeof cleanPayload.isMarked !== 'boolean') badTypes.push('isMarked');
      if (cleanPayload.readingMin != null && (typeof cleanPayload.readingMin !== 'number' || !Number.isFinite(cleanPayload.readingMin))) badTypes.push('readingMin');
      if (cleanPayload.readingCount != null && (typeof cleanPayload.readingCount !== 'number' || !Number.isFinite(cleanPayload.readingCount))) badTypes.push('readingCount');
      if (cleanPayload.subItems != null && (!Array.isArray(cleanPayload.subItems) || cleanPayload.subItems.length > 100)) badTypes.push('subItems');
      if (cleanPayload.subItemQuantities != null && (!Array.isArray(cleanPayload.subItemQuantities) || cleanPayload.subItemQuantities.length > 100)) badTypes.push('subItemQuantities');
      if (cleanPayload.subExps != null && (!Array.isArray(cleanPayload.subExps) || cleanPayload.subExps.length > 100)) badTypes.push('subExps');
      if (cleanPayload.img != null && (typeof cleanPayload.img !== 'string' || cleanPayload.img.length > 500000)) badTypes.push('img');
      if (typeof cleanPayload.wardId !== 'string' || cleanPayload.wardId.length > 140) badTypes.push('wardId');
      let tokenVerified: boolean | null = null;
      let wardExistsNow: string = 'unchecked';
      let eqExistsNow: string = 'unchecked';
      try {
        if (auth.currentUser) {
          const idTokenRes = await auth.currentUser.getIdTokenResult();
          tokenVerified = Boolean(idTokenRes.claims?.email_verified);
        }
      } catch {
        tokenVerified = null;
      }
      try {
        const wSnap = await getDocFromServer(wardRef);
        wardExistsNow = wSnap.exists() ? 'yes' : 'no';
      } catch (wErr: any) {
        wardExistsNow = `err:${String(wErr?.code || 'unknown')}`;
      }
      try {
        const eSnap = await getDocFromServer(eqRef);
        eqExistsNow = eSnap.exists() ? 'yes' : 'no';
      } catch (eqErr: any) {
        eqExistsNow = `err:${String(eqErr?.code || 'unknown')}`;
      }
      const diag = {
        code: String(e?.code || ''),
        idValid: isValidFirestoreDocId(cleanPayload.id),
        wardValid: /^[a-zA-Z0-9_-]{2,140}$/.test(resolved),
        wardMatch: cleanPayload.wardId === resolved,
        wardExists: wardExistsNow,
        eqExists: eqExistsNow,
        tokenVerified,
        nameLen: typeof cleanPayload.name === 'string' ? cleanPayload.name.length : -1,
        extraKeys,
        badStrings,
        badTypes,
        keys: Object.keys(cleanPayload),
        imgLen: typeof cleanPayload.img === 'string' ? cleanPayload.img.length : 0,
      };
      console.warn('[firebase] equipment write rejected', { path, ...diag });
      errorToReport = new Error(`${e instanceof Error ? e.message : String(e)} [diag:${JSON.stringify(diag)}]`);
    }
    handleFirestoreError(errorToReport, OperationType.WRITE, path);
    return null;
  }
}

export async function saveChannelBatchEquipmentToFirebase(
  wardId: string,
  items: EquipmentItem[]
): Promise<boolean> {
  if (!items || items.length === 0) return true;
  if (getIsQuotaExceeded()) return false;
  const resolved = resolveWardId(wardId);
  await authReadyPromise;
  await ensureWardWorkspaceInitialized(resolved);
  const path = `wards/${resolved}/equipment`;
  const wardRef = doc(db, 'wards', resolved);
  try {
    for (let i = 0; i < items.length; i += 400) {
      const chunk = items.slice(i, i + 400).map((item, idx) => {
        const fallbackId = `eq_${Date.now()}_${i + idx}`;
        return sanitizeEquipmentForFirestore(item, fallbackId, resolved);
      });
      await commitWithWardBootstrapRetry(
        resolved,
        () => {
          const batch = writeBatch(db);
          chunk.forEach((cleanPayload) => {
            batch.set(doc(db, 'wards', resolved, 'equipment', cleanPayload.id), cleanPayload);
          });
          return batch.commit();
        },
        (minimalWardDoc) => {
          const batch = writeBatch(db);
          batch.set(wardRef, minimalWardDoc);
          chunk.forEach((cleanPayload) => {
            batch.set(doc(db, 'wards', resolved, 'equipment', cleanPayload.id), cleanPayload);
          });
          return batch.commit();
        }
      );
    }
    return true;
  } catch (e) {
    handleFirestoreError(e, OperationType.WRITE, path);
    return false;
  }
}

export async function deleteChannelEquipmentItemInFirebase(wardId: string, id: string) {
  if (!isValidFirestoreDocId(id)) {
    return false;
  }
  const resolved = resolveWardId(wardId);
  const path = `wards/${resolved}/equipment/${id}`;
  try {
    await deleteDoc(doc(db, 'wards', resolved, 'equipment', id));
    return true;
  } catch (e) {
    console.warn(`[firebase] deleteChannelEquipmentItemInFirebase(${path}) skipped:`, e);
    return false;
  }
}

export async function clearChannelEquipmentInFirebase(
  wardId: string,
  filterType: 'room' | 'bag' | 'cart' | 'all' = 'all'
): Promise<boolean> {
  const resolved = resolveWardId(wardId);
  const path = `wards/${resolved}/equipment`;
  try {
    const q = query(collection(db, 'wards', resolved, 'equipment'), where('wardId', '==', resolved));
    const snap = await getDocs(q);
    const docsToDelete = snap.docs.filter((d) => {
      if (filterType === 'all') return true;
      const data = d.data() || {};
      const t = String(data.type || 'room').toLowerCase();
      if (filterType === 'room') {
        return t !== 'bag' && t !== 'cart';
      }
      return t === filterType;
    });
    for (let i = 0; i < docsToDelete.length; i += 400) {
      const batch = writeBatch(db);
      docsToDelete.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
    return true;
  } catch (e) {
    handleFirestoreError(e, OperationType.DELETE, path);
    return false;
  }
}

export async function fetchChannelDrugsFromFirebase(wardId: string): Promise<DrugItem[]> {
  const resolved = resolveWardId(wardId);
  if (!resolved) return [];
  const path = `wards/${resolved}/drugs`;
  try {
    const q = query(collection(db, 'wards', resolved, 'drugs'), where('wardId', '==', resolved));
    const snap = await getDocs(q);
    const items: DrugItem[] = [];
    snap.forEach((d) => items.push({ ...d.data(), id: d.id } as DrugItem));
    return items;
  } catch (e) {
    handleFirestoreError(e, OperationType.LIST, path);
    return [];
  }
}

export async function saveChannelDrugItemToFirebase(wardId: string, item: DrugItem): Promise<boolean> {
  if (getIsQuotaExceeded()) return false;
  const resolved = resolveWardId(wardId);
  await authReadyPromise;
  await ensureWardWorkspaceInitialized(resolved);
  let itemWithOptimizedImg = item;
  if (typeof item.img === 'string' && item.img.trim().startsWith('data:image/')) {
    const uploadedUrl = await uploadOptimizedImageToFirebaseStorage(item.img, {
      wardId: resolved,
      folder: 'drugs',
      itemId: item.id || item.name,
    });
    if (uploadedUrl) {
      itemWithOptimizedImg = { ...item, img: uploadedUrl };
    }
  }
  const cleanPayload = sanitizeDrugForFirestore(itemWithOptimizedImg, resolved);
  const path = `wards/${resolved}/drugs/${cleanPayload.id}`;
  const wardRef = doc(db, 'wards', resolved);
  const drugRef = doc(db, 'wards', resolved, 'drugs', cleanPayload.id);
  try {
    await commitWithWardBootstrapRetry(
      resolved,
      () => setDoc(drugRef, cleanPayload),
      (minimalWardDoc) => {
        const batch = writeBatch(db);
        batch.set(wardRef, minimalWardDoc);
        batch.set(drugRef, cleanPayload);
        return batch.commit();
      }
    );
    return true;
  } catch (e) {
    handleFirestoreError(e, OperationType.WRITE, path);
    return false;
  }
}

export async function saveChannelBatchDrugsToFirebase(wardId: string, items: DrugItem[]): Promise<boolean> {
  if (!items || items.length === 0) return true;
  if (getIsQuotaExceeded()) return false;
  const resolved = resolveWardId(wardId);
  await authReadyPromise;
  await ensureWardWorkspaceInitialized(resolved);
  const path = `wards/${resolved}/drugs`;
  const wardRef = doc(db, 'wards', resolved);
  try {
    for (let i = 0; i < items.length; i += 400) {
      const chunk = items.slice(i, i + 400).map((item) => sanitizeDrugForFirestore(item, resolved));
      await commitWithWardBootstrapRetry(
        resolved,
        () => {
          const batch = writeBatch(db);
          chunk.forEach((cleanPayload) => {
            batch.set(doc(db, 'wards', resolved, 'drugs', cleanPayload.id), cleanPayload);
          });
          return batch.commit();
        },
        (minimalWardDoc) => {
          const batch = writeBatch(db);
          batch.set(wardRef, minimalWardDoc);
          chunk.forEach((cleanPayload) => {
            batch.set(doc(db, 'wards', resolved, 'drugs', cleanPayload.id), cleanPayload);
          });
          return batch.commit();
        }
      );
    }
    return true;
  } catch (e) {
    handleFirestoreError(e, OperationType.WRITE, path);
    return false;
  }
}

/**
 * Atomically saves multiple updated drugs, equipment/checklist items, and ward workspace patch
 * (lists / globalChecks) in a single Firestore writeBatch commit (chunked at 400 ops max per batch).
 */
export async function saveBatchWardUpdatesToFirebase(
  wardId: string,
  payload: {
    drugsToSave?: DrugItem[];
    equipmentToSave?: EquipmentItem[];
    wardPatch?: Record<string, any>;
  }
): Promise<{ ok: boolean; error?: string }> {
  if (getIsQuotaExceeded()) {
    return { ok: false, error: 'โควตาคลาวด์เต็มชั่วคราว (บันทึกข้อมูลลงเครื่องแล้ว)' };
  }
  const resolved = resolveWardId(wardId || getActiveWardIdFromStorage());
  if (!resolved) {
    return { ok: false, error: 'กรุณาเลือกห้องวอร์ดก่อนบันทึกข้อมูล' };
  }
  const path = `wards/${resolved}`;
  try {
    const initialized = await ensureWardWorkspaceInitialized(resolved);
    if (!initialized) {
      return { ok: false, error: 'ไม่สามารถเตรียมพื้นที่เก็บข้อมูลห้องวอร์ดบน Firestore ได้' };
    }

    const drugsToSave = payload.drugsToSave || [];
    const equipmentToSave = payload.equipmentToSave || [];
    const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

    drugsToSave.forEach((d) => {
      const cleanDrug = sanitizeDrugForFirestore(d, resolved);
      ops.push((batch) => {
        batch.set(doc(db, 'wards', resolved, 'drugs', cleanDrug.id), cleanDrug);
      });
    });

    equipmentToSave.forEach((eq, idx) => {
      const fallbackId = `eq_${Date.now()}_${idx}`;
      const cleanEq = sanitizeEquipmentForFirestore(eq, fallbackId, resolved);
      ops.push((batch) => {
        batch.set(doc(db, 'wards', resolved, 'equipment', cleanEq.id), cleanEq);
      });
    });

    if (payload.wardPatch && Object.keys(payload.wardPatch).length > 0) {
      const patchKeys = sanitizeWardPatch(resolved, payload.wardPatch);
      delete patchKeys.id;
      if (Object.keys(patchKeys).length > 0) {
        ops.push((batch) => {
          batch.update(doc(db, 'wards', resolved), patchKeys);
        });
      }
    }

    if (ops.length === 0) return { ok: true };

    for (let i = 0; i < ops.length; i += 400) {
      const batch = writeBatch(db);
      ops.slice(i, i + 400).forEach((applyOp) => applyOp(batch));
      await batch.commit();
    }

    return { ok: true };
  } catch (e: any) {
    console.warn(`[firebase] saveBatchWardUpdatesToFirebase(${path}) failed:`, e);
    return { ok: false, error: e?.message || 'เกิดข้อผิดพลาดในการบันทึกแบบกลุ่มลง Firestore' };
  }
}

/**
 * Atomically deletes all legacy/duplicate emergency bag documents under `wards/{wardId}/equipment`,
 * writes the exact 22 standard bag items, resets bag tombstones & checks, and updates `wards/{wardId}`
 * in chunked Firestore writeBatch commits without touching `cart`, `room`, or `drugs`.
 */
export async function resetWardEmergencyBagWithWriteBatch(
  wardId: string,
  standardBagList: ListConfig
): Promise<{
  ok: boolean;
  deletedCount: number;
  writtenCount: number;
  cleanedTombstones: string[];
  quotaFallback?: boolean;
  error?: string;
}> {
  const resolved = resolveWardId(wardId || getActiveWardIdFromStorage()) || DEFAULT_WARD_ID;
  const path = `wards/${resolved}`;
  const cleanGroups: Record<string, EquipmentItem[]> = {};
  const standardItems: EquipmentItem[] = [];
  Object.entries(standardBagList?.groups || {}).forEach(([groupName, groupItems]) => {
    const sanitizedList = (groupItems || []).map((item, idx) => {
      const cleanItem: EquipmentItem = {
        ...item,
        id: item.id || `BAG-${String(idx + 1).padStart(2, '0')}`,
        type: 'bag',
        category: item.category || groupName,
        location: item.location || groupName,
        wardId: resolved,
      };
      standardItems.push(cleanItem);
      return cleanItem;
    });
    cleanGroups[groupName] = sanitizedList;
  });

  const cleanBagListConfig: ListConfig = {
    title: standardBagList?.title || 'กระเป๋าฉุกเฉิน',
    sheet: standardBagList?.sheet || 'กระเป๋า Emergency',
    groups: cleanGroups,
  };

  if (getIsQuotaExceeded()) {
    return {
      ok: false,
      deletedCount: 0,
      writtenCount: standardItems.length,
      cleanedTombstones: [],
      quotaFallback: true,
      error: 'โควตาการเขียน Firestore เต็มชั่วคราว (สลับไปใช้หน่วยความจำในเครื่อง)',
    };
  }

  try {
    const initialized = await ensureWardWorkspaceInitialized(resolved);
    if (!initialized || (initialized as any)?.offlineFallback) {
      return {
        ok: false,
        deletedCount: 0,
        writtenCount: standardItems.length,
        cleanedTombstones: [],
        quotaFallback: getIsQuotaExceeded(),
        error: 'ไม่สามารถเตรียมพื้นที่เก็บข้อมูลห้องวอร์ดบน Firestore ได้',
      };
    }

    const eqSnap = await getDocs(
      query(collection(db, 'wards', resolved, 'equipment'), where('wardId', '==', resolved))
    );
    const oldBagDocs = eqSnap.docs.filter((d) => {
      const data = d.data() || {};
      const t = String(data.type || '').toLowerCase();
      return t === 'bag' || d.id.startsWith('bag_') || d.id.startsWith('BAG-');
    });
    const deletedIdSet = new Set<string>(oldBagDocs.map((d) => d.id));

    const wardRef = doc(db, 'wards', resolved);
    let wardSnap;
    try {
      wardSnap = await getDocFromServer(wardRef);
    } catch {
      wardSnap = await getDoc(wardRef);
    }
    const existingWardData = wardSnap.exists() ? wardSnap.data() || {} : {};
    const existingLists =
      existingWardData.lists && typeof existingWardData.lists === 'object' ? { ...existingWardData.lists } : {};
    const existingGlobalChecks =
      existingWardData.globalChecks && typeof existingWardData.globalChecks === 'object'
        ? { ...existingWardData.globalChecks }
        : {};
    const rawTombstones: string[] = Array.isArray(existingWardData.deletedItemIds)
      ? existingWardData.deletedItemIds
      : [];

    const cleanedTombstones = rawTombstones.filter((tok) => {
      const s = String(tok || '').trim();
      if (!s) return false;
      if (deletedIdSet.has(s) || deletedIdSet.has(s.replace(/^id:/i, ''))) return false;
      if (
        s.startsWith('sig:bag|') ||
        s.startsWith('name:bag|') ||
        s.startsWith('code:bag|') ||
        s.startsWith('key:bag_') ||
        s.startsWith('id:BAG-') ||
        s.startsWith('id:bag_') ||
        s.startsWith('BAG-') ||
        s.startsWith('bag_')
      ) {
        return false;
      }
      return true;
    });

    const wardPatchInput = {
      lists: {
        ...existingLists,
        bag: cleanBagListConfig,
      },
      globalChecks: {
        ...existingGlobalChecks,
        bag: {},
      },
      deletedItemIds: cleanedTombstones,
      bagCleared: false,
    };

    const wardSaved = await saveWardWorkspacePatchToFirebase(resolved, wardPatchInput);
    if (!wardSaved) {
      return {
        ok: false,
        deletedCount: 0,
        writtenCount: standardItems.length,
        cleanedTombstones,
        quotaFallback: getIsQuotaExceeded(),
        error: getIsQuotaExceeded()
          ? 'โควตาการเขียน Firestore เต็มชั่วคราว'
          : 'ไม่สามารถบันทึกโครงสร้างกระเป๋าฉุกเฉินลง Firestore ได้',
      };
    }

    const cleanPayloads = standardItems.map((item, idx) =>
      sanitizeEquipmentForFirestore(item, item.id || `BAG-${String(idx + 1).padStart(2, '0')}`, resolved)
    );
    const newIdSet = new Set(cleanPayloads.map((p) => p.id));
    const docsToDelete = oldBagDocs.filter((d) => !newIdSet.has(d.id));

    const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
    docsToDelete.forEach((d) => {
      ops.push((batch) => batch.delete(d.ref));
    });
    cleanPayloads.forEach((cleanPayload) => {
      ops.push((batch) => {
        batch.set(doc(db, 'wards', resolved, 'equipment', cleanPayload.id), cleanPayload);
      });
    });

    for (let i = 0; i < ops.length; i += 400) {
      const batch = writeBatch(db);
      ops.slice(i, i + 400).forEach((applyOp) => applyOp(batch));
      await Promise.race([
        batch.commit(),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Firestore write timeout (Offline fallback)')), 12000)
        ),
      ]);
    }

    return {
      ok: true,
      deletedCount: oldBagDocs.length,
      writtenCount: standardItems.length,
      cleanedTombstones,
    };
  } catch (e: any) {
    if (isQuotaExceededError(e)) {
      markQuotaExceeded(e?.message);
    }
    console.warn(`[firebase] resetWardEmergencyBagWithWriteBatch(${path}) failed:`, e);
    return {
      ok: false,
      deletedCount: 0,
      writtenCount: standardItems.length,
      cleanedTombstones: [],
      quotaFallback: isQuotaExceededError(e) || getIsQuotaExceeded(),
      error: e?.message || 'เกิดข้อผิดพลาดในการรีเซ็ตกระเป๋าฉุกเฉินบน Firestore',
    };
  }
}

/**
 * Atomically deletes all legacy/duplicate crash cart documents under `wards/{wardId}/equipment`,
 * writes the exact 38 standard crash cart items, resets cart tombstones & checks, and updates `wards/{wardId}`
 * in chunked Firestore writeBatch commits without touching `bag`, `room`, or `drugs`.
 */
export async function resetWardCrashCartWithWriteBatch(
  wardId: string,
  standardCartList: ListConfig
): Promise<{
  ok: boolean;
  deletedCount: number;
  writtenCount: number;
  cleanedTombstones: string[];
  quotaFallback?: boolean;
  error?: string;
}> {
  const resolved = resolveWardId(wardId || getActiveWardIdFromStorage()) || DEFAULT_WARD_ID;
  const path = `wards/${resolved}`;
  const cleanGroups: Record<string, EquipmentItem[]> = {};
  const standardItems: EquipmentItem[] = [];
  Object.entries(standardCartList?.groups || {}).forEach(([groupName, groupItems]) => {
    const sanitizedList = (groupItems || []).map((item, idx) => {
      const cleanItem: EquipmentItem = {
        ...item,
        id: item.id || `CART-${String(idx + 1).padStart(2, '0')}`,
        type: 'cart',
        category: item.category || groupName,
        location: item.location || groupName,
        wardId: resolved,
      };
      standardItems.push(cleanItem);
      return cleanItem;
    });
    cleanGroups[groupName] = sanitizedList;
  });

  const cleanCartListConfig: ListConfig = {
    title: standardCartList?.title || 'เช็ครถอีเมอร์เจนซี่',
    sheet: standardCartList?.sheet || 'รถ Emergency',
    groups: cleanGroups,
  };

  if (getIsQuotaExceeded()) {
    return {
      ok: false,
      deletedCount: 0,
      writtenCount: standardItems.length,
      cleanedTombstones: [],
      quotaFallback: true,
      error: 'โควตาการเขียน Firestore เต็มชั่วคราว (สลับไปใช้หน่วยความจำในเครื่อง)',
    };
  }

  try {
    const initialized = await ensureWardWorkspaceInitialized(resolved);
    if (!initialized || (initialized as any)?.offlineFallback) {
      return {
        ok: false,
        deletedCount: 0,
        writtenCount: standardItems.length,
        cleanedTombstones: [],
        quotaFallback: getIsQuotaExceeded(),
        error: 'ไม่สามารถเตรียมพื้นที่เก็บข้อมูลห้องวอร์ดบน Firestore ได้',
      };
    }

    const eqSnap = await getDocs(
      query(collection(db, 'wards', resolved, 'equipment'), where('wardId', '==', resolved))
    );
    const oldCartDocs = eqSnap.docs.filter((d) => {
      const data = d.data() || {};
      const t = String(data.type || '').toLowerCase();
      return t === 'cart' || d.id.startsWith('cart_') || d.id.startsWith('CART-');
    });
    const deletedIdSet = new Set<string>(oldCartDocs.map((d) => d.id));

    const wardRef = doc(db, 'wards', resolved);
    let wardSnap;
    try {
      wardSnap = await getDocFromServer(wardRef);
    } catch {
      wardSnap = await getDoc(wardRef);
    }
    const existingWardData = wardSnap.exists() ? wardSnap.data() || {} : {};
    const existingLists =
      existingWardData.lists && typeof existingWardData.lists === 'object' ? { ...existingWardData.lists } : {};
    const existingGlobalChecks =
      existingWardData.globalChecks && typeof existingWardData.globalChecks === 'object'
        ? { ...existingWardData.globalChecks }
        : {};
    const rawTombstones: string[] = Array.isArray(existingWardData.deletedItemIds)
      ? existingWardData.deletedItemIds
      : [];

    const cleanedTombstones = rawTombstones.filter((tok) => {
      const s = String(tok || '').trim();
      if (!s) return false;
      if (deletedIdSet.has(s) || deletedIdSet.has(s.replace(/^id:/i, ''))) return false;
      if (
        s.startsWith('sig:cart|') ||
        s.startsWith('name:cart|') ||
        s.startsWith('code:cart|') ||
        s.startsWith('key:cart_') ||
        s.startsWith('id:CART-') ||
        s.startsWith('id:cart_') ||
        s.startsWith('CART-') ||
        s.startsWith('cart_')
      ) {
        return false;
      }
      return true;
    });

    const wardPatchInput = {
      lists: {
        ...existingLists,
        cart: cleanCartListConfig,
      },
      globalChecks: {
        ...existingGlobalChecks,
        cart: {},
      },
      deletedItemIds: cleanedTombstones,
      cartCleared: false,
    };

    const wardSaved = await saveWardWorkspacePatchToFirebase(resolved, wardPatchInput);
    if (!wardSaved) {
      return {
        ok: false,
        deletedCount: 0,
        writtenCount: standardItems.length,
        cleanedTombstones,
        quotaFallback: getIsQuotaExceeded(),
        error: getIsQuotaExceeded()
          ? 'โควตาการเขียน Firestore เต็มชั่วคราว'
          : 'ไม่สามารถบันทึกโครงสร้างรถฉุกเฉินลง Firestore ได้',
      };
    }

    const cleanPayloads = standardItems.map((item, idx) =>
      sanitizeEquipmentForFirestore(item, item.id || `CART-${String(idx + 1).padStart(2, '0')}`, resolved)
    );
    const newIdSet = new Set(cleanPayloads.map((p) => p.id));
    const docsToDelete = oldCartDocs.filter((d) => !newIdSet.has(d.id));

    const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
    docsToDelete.forEach((d) => {
      ops.push((batch) => batch.delete(d.ref));
    });
    cleanPayloads.forEach((cleanPayload) => {
      ops.push((batch) => {
        batch.set(doc(db, 'wards', resolved, 'equipment', cleanPayload.id), cleanPayload);
      });
    });

    for (let i = 0; i < ops.length; i += 400) {
      const batch = writeBatch(db);
      ops.slice(i, i + 400).forEach((applyOp) => applyOp(batch));
      await Promise.race([
        batch.commit(),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Firestore write timeout (Offline fallback)')), 12000)
        ),
      ]);
    }

    return {
      ok: true,
      deletedCount: oldCartDocs.length,
      writtenCount: standardItems.length,
      cleanedTombstones,
    };
  } catch (e: any) {
    if (isQuotaExceededError(e)) {
      markQuotaExceeded(e?.message);
    }
    console.warn(`[firebase] resetWardCrashCartWithWriteBatch(${path}) failed:`, e);
    return {
      ok: false,
      deletedCount: 0,
      writtenCount: standardItems.length,
      cleanedTombstones: [],
      quotaFallback: isQuotaExceededError(e) || getIsQuotaExceeded(),
      error: e?.message || 'เกิดข้อผิดพลาดในการโหลดข้อมูลมาตรฐานรถฉุกเฉินบน Firestore',
    };
  }
}

/**
 * Atomic Reset / Load Standard Drug Inventory (47 items) via writeBatch + Offline Cache Fallback:
 * Deletes obsolete drug docs under `wards/{wardId}/drugs`, writes standard drug docs,
 * clears drug tombstones, and sets `drugsCleared: false, drugsSeeded: true`.
 */
export async function resetWardDrugsWithWriteBatch(
  wardId: string,
  standardDrugs: DrugItem[]
): Promise<{
  ok: boolean;
  deletedCount: number;
  writtenCount: number;
  cleanedTombstones: string[];
  quotaFallback?: boolean;
  error?: string;
}> {
  const resolved = resolveWardId(wardId || getActiveWardIdFromStorage()) || DEFAULT_WARD_ID;
  const path = `wards/${resolved}`;
  const cleanDrugs = (Array.isArray(standardDrugs) ? standardDrugs : []).map((d, idx) => ({
    ...d,
    id: d.id || `drug_std_${idx + 1}`,
  }));

  if (getIsQuotaExceeded()) {
    return {
      ok: false,
      deletedCount: 0,
      writtenCount: cleanDrugs.length,
      cleanedTombstones: [],
      quotaFallback: true,
      error: 'โควตาการเขียน Firestore เต็มชั่วคราว (สลับไปใช้หน่วยความจำในเครื่อง)',
    };
  }

  try {
    const initialized = await ensureWardWorkspaceInitialized(resolved);
    if (!initialized || (initialized as any)?.offlineFallback) {
      return {
        ok: false,
        deletedCount: 0,
        writtenCount: cleanDrugs.length,
        cleanedTombstones: [],
        quotaFallback: getIsQuotaExceeded(),
        error: 'ไม่สามารถเตรียมพื้นที่เก็บข้อมูลห้องวอร์ดบน Firestore ได้',
      };
    }

    const drugsSnap = await getDocs(
      query(collection(db, 'wards', resolved, 'drugs'), where('wardId', '==', resolved))
    );
    const oldDrugDocs = drugsSnap.docs;
    const deletedIdSet = new Set<string>(oldDrugDocs.map((d) => d.id));

    const wardRef = doc(db, 'wards', resolved);
    let wardSnap;
    try {
      wardSnap = await getDocFromServer(wardRef);
    } catch {
      wardSnap = await getDoc(wardRef);
    }
    const existingWardData = wardSnap.exists() ? wardSnap.data() || {} : {};
    const rawTombstones: string[] = Array.isArray(existingWardData.deletedItemIds)
      ? existingWardData.deletedItemIds
      : [];

    const cleanedTombstones = clearDrugTombstones(rawTombstones, {
      extraDeletedIds: deletedIdSet,
      standardItems: cleanDrugs,
    });

    const wardSaved = await saveWardWorkspacePatchToFirebase(resolved, {
      deletedItemIds: cleanedTombstones,
      drugsCleared: false,
      drugsSeeded: true,
    });
    if (!wardSaved) {
      return {
        ok: false,
        deletedCount: 0,
        writtenCount: cleanDrugs.length,
        cleanedTombstones,
        quotaFallback: getIsQuotaExceeded(),
        error: getIsQuotaExceeded()
          ? 'โควตาการเขียน Firestore เต็มชั่วคราว'
          : 'ไม่สามารถบันทึกสถานะคลังยาลง Firestore ได้',
      };
    }

    const cleanPayloads = cleanDrugs.map((d) => sanitizeDrugForFirestore(d, resolved));
    const newIdSet = new Set(cleanPayloads.map((p) => p.id));
    const docsToDelete = oldDrugDocs.filter((d) => !newIdSet.has(d.id));

    const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
    docsToDelete.forEach((d) => {
      ops.push((batch) => batch.delete(d.ref));
    });
    cleanPayloads.forEach((cleanPayload) => {
      ops.push((batch) => {
        batch.set(doc(db, 'wards', resolved, 'drugs', cleanPayload.id), cleanPayload);
      });
    });

    for (let i = 0; i < ops.length; i += 400) {
      const batch = writeBatch(db);
      ops.slice(i, i + 400).forEach((applyOp) => applyOp(batch));
      await Promise.race([
        batch.commit(),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Firestore write timeout (Offline fallback)')), 12000)
        ),
      ]);
    }

    return {
      ok: true,
      deletedCount: oldDrugDocs.length,
      writtenCount: cleanDrugs.length,
      cleanedTombstones,
    };
  } catch (e: any) {
    if (isQuotaExceededError(e)) {
      markQuotaExceeded(e?.message);
    }
    console.warn(`[firebase] resetWardDrugsWithWriteBatch(${path}) failed:`, e);
    return {
      ok: false,
      deletedCount: 0,
      writtenCount: cleanDrugs.length,
      cleanedTombstones: [],
      quotaFallback: isQuotaExceededError(e) || getIsQuotaExceeded(),
      error: e?.message || 'เกิดข้อผิดพลาดในการโหลดข้อมูลคลังยามาตรฐานบน Firestore',
    };
  }
}

/**
 * Atomic Reset / Bulk Apply Standard Room Equipment (writeBatch + Offline Cache Fallback):
 * Deletes existing room equipment documents in `wards/{wardId}/equipment` (type === 'room'),
 * resets room check states cleanly, clears equipmentCleared flag, and writes the new master items.
 */
export async function resetWardEquipmentWithWriteBatch(
  wardId: string,
  equipmentByRoom: Record<string, EquipmentItem[]>
): Promise<{
  ok: boolean;
  deletedCount: number;
  writtenCount: number;
  cleanedTombstones: string[];
  quotaFallback?: boolean;
  error?: string;
}> {
  const resolved = resolveWardId(wardId || getActiveWardIdFromStorage()) || DEFAULT_WARD_ID;
  const path = `wards/${resolved}`;
  const standardItems: EquipmentItem[] = [];

  Object.entries(equipmentByRoom || {}).forEach(([roomId, roomItems]) => {
    (roomItems || []).forEach((item, idx) => {
      const ord = String(item.orderNo || item.orderNumber || item.no || idx + 1).trim();
      const safeId =
        item.id ||
        `EQ-${roomId.toUpperCase()}-${ord.replace(/[^a-zA-Z0-9_-]/g, '') || idx + 1}`;
      standardItems.push({
        ...item,
        id: safeId,
        type: 'room',
        roomId: item.roomId || roomId,
        wardId: resolved,
      });
    });
  });

  if (getIsQuotaExceeded()) {
    return {
      ok: false,
      deletedCount: 0,
      writtenCount: standardItems.length,
      cleanedTombstones: [],
      quotaFallback: true,
      error: 'โควตาการเขียน Firestore เต็มชั่วคราว (สลับไปใช้หน่วยความจำในเครื่อง)',
    };
  }

  try {
    const initialized = await ensureWardWorkspaceInitialized(resolved);
    if (!initialized || (initialized as any)?.offlineFallback) {
      return {
        ok: false,
        deletedCount: 0,
        writtenCount: standardItems.length,
        cleanedTombstones: [],
        quotaFallback: getIsQuotaExceeded(),
        error: 'ไม่สามารถเตรียมพื้นที่เก็บข้อมูลห้องวอร์ดบน Firestore ได้',
      };
    }

    const eqSnap = await getDocs(
      query(collection(db, 'wards', resolved, 'equipment'), where('wardId', '==', resolved))
    );
    const oldRoomDocs = eqSnap.docs.filter((d) => {
      const data = d.data() || {};
      const t = String(data.type || 'room').toLowerCase();
      return t !== 'bag' && t !== 'cart';
    });
    const deletedIdSet = new Set<string>(oldRoomDocs.map((d) => d.id));

    const wardRef = doc(db, 'wards', resolved);
    let wardSnap;
    try {
      wardSnap = await getDocFromServer(wardRef);
    } catch {
      wardSnap = await getDoc(wardRef);
    }
    const existingWardData = wardSnap.exists() ? wardSnap.data() || {} : {};
    const existingGlobalChecks =
      existingWardData.globalChecks && typeof existingWardData.globalChecks === 'object'
        ? { ...existingWardData.globalChecks }
        : {};
    const rawTombstones: string[] = Array.isArray(existingWardData.deletedItemIds)
      ? existingWardData.deletedItemIds
      : [];

    const cleanedTombstones = clearRoomEquipmentTombstones(rawTombstones, {
      extraDeletedIds: deletedIdSet,
      standardItems,
    });

    // Clear previous per-room equipment check states while keeping bag & cart checks intact
    const nextGlobalChecks: Record<string, any> = {};
    if (existingGlobalChecks.bag) nextGlobalChecks.bag = existingGlobalChecks.bag;
    if (existingGlobalChecks.cart) nextGlobalChecks.cart = existingGlobalChecks.cart;

    const cleanPayloads = standardItems.map((item, idx) =>
      sanitizeEquipmentForFirestore(
        item,
        item.id || `EQ-${String(idx + 1).padStart(3, '0')}`,
        resolved
      )
    );
    const newIdSet = new Set(cleanPayloads.map((p) => p.id));
    const docsToDelete = oldRoomDocs.filter((d) => !newIdSet.has(d.id));

    // Write standard items BEFORE deleting obsolete docs so multi-batch writes never expose an empty 0-doc collection
    const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
    cleanPayloads.forEach((cleanPayload) => {
      ops.push((batch) => {
        batch.set(doc(db, 'wards', resolved, 'equipment', cleanPayload.id), cleanPayload);
      });
    });
    docsToDelete.forEach((d) => {
      ops.push((batch) => batch.delete(d.ref));
    });

    for (let i = 0; i < ops.length; i += 400) {
      const batch = writeBatch(db);
      ops.slice(i, i + 400).forEach((applyOp) => applyOp(batch));
      await Promise.race([
        batch.commit(),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Firestore write timeout (Offline fallback)')), 30000)
        ),
      ]);
    }

    const wardSaved = await saveWardWorkspacePatchToFirebase(resolved, {
      globalChecks: nextGlobalChecks,
      deletedItemIds: cleanedTombstones,
      equipmentCleared: false,
      equipmentSeeded: true,
    });
    if (!wardSaved) {
      return {
        ok: false,
        deletedCount: oldRoomDocs.length,
        writtenCount: standardItems.length,
        cleanedTombstones,
        quotaFallback: getIsQuotaExceeded(),
        error: getIsQuotaExceeded()
          ? 'โควตาการเขียน Firestore เต็มชั่วคราว'
          : 'ไม่สามารถอัปเดตสถานะครุภัณฑ์ลง Firestore ได้',
      };
    }

    return {
      ok: true,
      deletedCount: oldRoomDocs.length,
      writtenCount: standardItems.length,
      cleanedTombstones,
    };
  } catch (e: any) {
    if (isQuotaExceededError(e)) {
      markQuotaExceeded(e?.message);
    }
    console.warn(`[firebase] resetWardEquipmentWithWriteBatch(${path}) failed:`, e);
    return {
      ok: false,
      deletedCount: 0,
      writtenCount: standardItems.length,
      cleanedTombstones: [],
      quotaFallback: isQuotaExceededError(e) || getIsQuotaExceeded(),
      error: e?.message || 'เกิดข้อผิดพลาดในการโหลดข้อมูลครุภัณฑ์มาตรฐานบน Firestore',
    };
  }
}

export async function deleteChannelDrugItemInFirebase(wardId: string, id: string): Promise<boolean> {
  if (!isValidFirestoreDocId(id)) return false;
  const resolved = resolveWardId(wardId);
  const path = `wards/${resolved}/drugs/${id}`;
  try {
    await deleteDoc(doc(db, 'wards', resolved, 'drugs', id));
    return true;
  } catch (e) {
    console.warn(`[firebase] deleteChannelDrugItemInFirebase(${path}) skipped:`, e);
    return false;
  }
}

export async function clearChannelDrugsInFirebase(wardId: string): Promise<boolean> {
  const resolved = resolveWardId(wardId);
  const path = `wards/${resolved}/drugs`;
  try {
    const q = query(collection(db, 'wards', resolved, 'drugs'), where('wardId', '==', resolved));
    const snap = await getDocs(q);
    for (let i = 0; i < snap.docs.length; i += 400) {
      const batch = writeBatch(db);
      snap.docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
    return true;
  } catch (e) {
    handleFirestoreError(e, OperationType.DELETE, path);
    return false;
  }
}

// Default ward wrappers for backward compatibility
export async function fetchEquipmentFromFirebase(wardId?: string): Promise<EquipmentItem[]> {
  return fetchChannelEquipmentFromFirebase(resolveWardId(wardId));
}
export async function saveEquipmentItemToFirebase(item: EquipmentItem, wardId?: string) {
  return saveChannelEquipmentItemToFirebase(resolveWardId(wardId || getActiveWardIdFromStorage()), item);
}
export async function deleteEquipmentItemInFirebase(id: string, wardId?: string) {
  return deleteChannelEquipmentItemInFirebase(resolveWardId(wardId || getActiveWardIdFromStorage()), id);
}
export async function clearAllEquipmentInFirebase(
  filterType: 'room' | 'bag' | 'cart' | 'all' = 'all',
  wardId?: string
): Promise<boolean> {
  return clearChannelEquipmentInFirebase(resolveWardId(wardId || getActiveWardIdFromStorage()), filterType);
}
export async function fetchDrugsFromFirebase(wardId?: string): Promise<DrugItem[]> {
  return fetchChannelDrugsFromFirebase(resolveWardId(wardId || getActiveWardIdFromStorage()));
}
export async function saveDrugItemToFirebase(item: DrugItem, wardId?: string) {
  return saveChannelDrugItemToFirebase(resolveWardId(wardId || getActiveWardIdFromStorage()), item);
}
export async function saveBatchDrugsToFirebase(items: DrugItem[], wardId?: string): Promise<boolean> {
  return saveChannelBatchDrugsToFirebase(resolveWardId(wardId || getActiveWardIdFromStorage()), items);
}
export async function deleteDrugItemInFirebase(id: string, wardId?: string): Promise<boolean> {
  return deleteChannelDrugItemInFirebase(resolveWardId(wardId || getActiveWardIdFromStorage()), id);
}
export async function clearAllDrugsInFirebase(wardId?: string): Promise<boolean> {
  return clearChannelDrugsInFirebase(resolveWardId(wardId || getActiveWardIdFromStorage()));
}

export async function saveRestockRequisitionToFirebase(reqPayload: {
  id: string;
  channelId?: string;
  wardId?: string;
  targetCategory?: string;
  requestedBy?: string;
  status?: string;
  notes?: string;
  items: any[];
  createdAt: string;
}): Promise<boolean> {
  if (getIsQuotaExceeded()) return false;
  const resolved = resolveWardId(reqPayload.wardId || reqPayload.channelId || getActiveWardIdFromStorage());
  await ensureWardWorkspaceInitialized(resolved);
  const reqId = normalizeFirestoreDocId(reqPayload.id || `req_${Date.now()}`, 'req');
  const path = `wards/${resolved}/restock_requisitions/${reqId}`;
  try {
    const cleanPayload = sanitizeForFirestore({
      ...reqPayload,
      id: reqId,
      wardId: resolved,
      channelId: resolved,
      updatedAt: new Date().toISOString(),
    });
    await setDoc(doc(db, 'wards', resolved, 'restock_requisitions', reqId), cleanPayload, { merge: true });
    return true;
  } catch (e) {
    handleFirestoreError(e, OperationType.WRITE, path);
    return false;
  }
}

// --- INSPECTION RECORD HELPERS ---

export async function saveInspectionToFirebase(
  record: InspectionHistoryRecord,
  wardId?: string
) {
  if (getIsQuotaExceeded()) return false;
  const resolved = resolveWardId(wardId || (record as any).wardId || (record as any).channelId || getActiveWardIdFromStorage());
  await ensureWardWorkspaceInitialized(resolved);
  const recId = normalizeFirestoreDocId(record.id || `rec_${Date.now()}`, 'rec');
  const path = `wards/${resolved}/inspection_records/${recId}`;
  try {
    const cleanPayload = sanitizeForFirestore({
      ...record,
      id: recId,
      wardId: resolved,
      channelId: resolved,
    });
    await setDoc(doc(db, 'wards', resolved, 'inspection_records', recId), cleanPayload, { merge: true });
    return true;
  } catch (e) {
    handleFirestoreError(e, OperationType.WRITE, path);
    return false;
  }
}

export async function subscribeInspectionHistory(
  callback: (records: InspectionHistoryRecord[]) => void,
  wardId?: string
) {
  return subscribeWardInspectionHistory(resolveWardId(wardId || getActiveWardIdFromStorage()), callback);
}

export async function deleteInspectionFromFirebase(id: string, wardId?: string) {
  const resolved = resolveWardId(wardId || getActiveWardIdFromStorage());
  if (!isValidFirestoreDocId(id)) return false;
  const path = `wards/${resolved}/inspection_records/${id}`;
  try {
    await deleteDoc(doc(db, 'wards', resolved, 'inspection_records', id));
    return true;
  } catch (e) {
    handleFirestoreError(e, OperationType.DELETE, path);
    return false;
  }
}

export async function deleteBatchInspectionsFromFirebase(ids: string[], wardId?: string): Promise<boolean> {
  if (!ids || ids.length === 0) return true;
  const resolved = resolveWardId(wardId || getActiveWardIdFromStorage());
  const path = `wards/${resolved}/inspection_records`;
  try {
    for (let i = 0; i < ids.length; i += 400) {
      const batch = writeBatch(db);
      ids.slice(i, i + 400).forEach((id) => {
        if (id && isValidFirestoreDocId(id)) {
          batch.delete(doc(db, 'wards', resolved, 'inspection_records', id));
        }
      });
      await batch.commit();
    }
    return true;
  } catch (e) {
    handleFirestoreError(e, OperationType.DELETE, path);
    return false;
  }
}

// --- USER HELPERS (Authenticated Personal Profile Only; never required for Shared Ward sync) ---

export async function fetchUsersFromFirebase(): Promise<User[]> {
  if (!auth.currentUser) return [];
  const path = 'users';
  try {
    const snap = await getDocs(collection(db, path));
    const users: User[] = [];
    snap.forEach((d) => users.push(d.data() as User));
    return users;
  } catch (e) {
    handleFirestoreError(e, OperationType.LIST, path);
    return [];
  }
}

export interface FirestoreUserProfileResult {
  exists: boolean;
  displayName?: string;
  position?: string;
  role?: 'admin' | 'user';
  avatarUrl: string | null;
  signatureDataUrl: string | null;
  joinedWards: WardChannel[];
  ringColor?: string;
  firebaseUid?: string;
  authProvider?: 'google';
  created?: string;
  last?: string;
}

function normalizeJoinedWardsList(rawList: unknown): WardChannel[] {
  if (!Array.isArray(rawList)) return [];
  const seen = new Set<string>();
  const result: WardChannel[] = [];
  for (const entry of rawList) {
    if (result.length >= 50) break;
    if (typeof entry === 'string') {
      const id = resolveWardId(entry);
      if (!id || id.startsWith('PERSONAL__') || seen.has(id)) continue;
      seen.add(id);
      result.push({
        id,
        name: id === DEFAULT_WARD_ID ? 'ห้องวิสัญญี (ANES-MASTER)' : `ห้องวอร์ด ${id}`,
        isDefault: id === DEFAULT_WARD_ID,
        createdAt: new Date().toISOString(),
      });
    } else if (entry && typeof entry === 'object' && typeof (entry as any).id === 'string') {
      const id = resolveWardId((entry as any).id);
      if (!id || id.startsWith('PERSONAL__') || seen.has(id)) continue;
      seen.add(id);
      const rawName = String((entry as any).name || '').trim();
      result.push({
        id,
        name:
          rawName ||
          (id === DEFAULT_WARD_ID ? 'ห้องวิสัญญี (ANES-MASTER)' : `ห้องวอร์ด ${id}`),
        isDefault: id === DEFAULT_WARD_ID,
        createdAt:
          typeof (entry as any).createdAt === 'string'
            ? (entry as any).createdAt
            : new Date().toISOString(),
      });
    }
  }
  return result;
}

export async function fetchUserProfileFromFirebase(
  uid?: string | null
): Promise<FirestoreUserProfileResult | null> {
  const fbUser = auth.currentUser;
  const fbUid = fbUser?.uid;
  const canonicalUid = resolveCanonicalUid(fbUid);
  const targetUid = uid || canonicalUid;
  const isAllowedTarget = Boolean(fbUid && targetUid && targetUid === fbUid && !fbUser?.isAnonymous);
  if (!isAllowedTarget) return null;

  const safeUid = normalizeFirestoreDocId(targetUid, 'usr');
  const rootRef = doc(db, 'users', safeUid);
  const profileRef = doc(db, 'users', safeUid, 'profile', 'data');

  try {
    const readDocPreferServer = async (ref: ReturnType<typeof doc>) => {
      try {
        return await getDocFromServer(ref);
      } catch {
        return await getDoc(ref);
      }
    };

    const [rootSnap, profileSnap] = await Promise.all([
      readDocPreferServer(rootRef).catch(() => null),
      readDocPreferServer(profileRef).catch(() => null),
    ]);

    const rootData = rootSnap && rootSnap.exists() ? (rootSnap.data() as Record<string, any>) : null;
    const profileData =
      profileSnap && profileSnap.exists() ? (profileSnap.data() as Record<string, any>) : null;

    if (!rootData && !profileData) {
      return {
        exists: false,
        avatarUrl: null,
        signatureDataUrl: null,
        joinedWards: [],
      };
    }

    const displayNameRaw =
      profileData?.displayName ?? rootData?.displayName ?? rootData?.name ?? undefined;
    const positionRaw =
      profileData?.role ?? rootData?.position ?? undefined;

    const rawAvatar =
      profileData && 'avatarUrl' in profileData
        ? profileData.avatarUrl
        : rootData && 'avatarUrl' in rootData
        ? rootData.avatarUrl
        : rootData?.avatar;

    const rawSignature =
      profileData && 'signatureDataUrl' in profileData
        ? profileData.signatureDataUrl
        : rootData && 'signatureDataUrl' in rootData
        ? rootData.signatureDataUrl
        : rootData?.signature;

    const rawJoinedWards =
      profileData && Array.isArray(profileData.joinedWards)
        ? profileData.joinedWards
        : rootData?.joinedWards;

    return {
      exists: true,
      displayName: typeof displayNameRaw === 'string' && displayNameRaw.trim() ? displayNameRaw.trim() : undefined,
      position: typeof positionRaw === 'string' && positionRaw.trim() ? positionRaw.trim() : undefined,
      role: rootData?.role === 'admin' ? 'admin' : 'user',
      avatarUrl: typeof rawAvatar === 'string' && rawAvatar.trim() ? rawAvatar.trim() : null,
      signatureDataUrl:
        typeof rawSignature === 'string' && rawSignature.trim() ? rawSignature.trim() : null,
      joinedWards: normalizeJoinedWardsList(rawJoinedWards),
      ringColor: typeof rootData?.ringColor === 'string' ? rootData.ringColor : undefined,
      firebaseUid: typeof rootData?.firebaseUid === 'string' ? rootData.firebaseUid : undefined,
      authProvider: 'google',
      created: typeof rootData?.created === 'string' ? rootData.created : undefined,
      last: typeof rootData?.last === 'string' ? rootData.last : undefined,
    };
  } catch (e) {
    console.warn(`[firebase] fetchUserProfileFromFirebase(users/${safeUid}) failed:`, e);
    return null;
  }
}

export async function saveUserToFirebase(
  user: User,
  options?: { joinedWards?: WardChannel[]; allowRoleUpdate?: boolean }
): Promise<boolean> {
  if (getIsQuotaExceeded()) return false;
  const fbUser = auth.currentUser;
  const fbUid = fbUser?.uid;
  if (!fbUid || fbUser?.isAnonymous) {
    return false;
  }
  const targetId = normalizeFirestoreDocId(fbUid, 'usr');
  const path = `users/${targetId}`;
  const profilePath = `users/${targetId}/profile/data`;

  const displayName =
    String(
      user.displayName ||
        user.name ||
        fbUser?.displayName ||
        fbUser?.email?.split('@')[0] ||
        'เจ้าหน้าที่วิสัญญี'
    )
      .trim()
      .slice(0, 150) || 'เจ้าหน้าที่วิสัญญี';
  const position = String(user.position || 'พยาบาลวิสัญญี').trim().slice(0, 150) || 'พยาบาลวิสัญญี';

  const rawAvatar = user.avatarUrl !== undefined ? user.avatarUrl : user.avatar;
  const cleanAvatar =
    typeof rawAvatar === 'string' && rawAvatar.trim() && rawAvatar.length <= 490000
      ? rawAvatar.trim()
      : null;

  const rawSig = user.signatureDataUrl !== undefined ? user.signatureDataUrl : user.signature;
  const cleanSig =
    typeof rawSig === 'string' && rawSig.trim() && rawSig.length <= 490000
      ? rawSig.trim()
      : null;

  const joinedWardsSource = options?.joinedWards ?? user.joinedWards;
  const cleanJoinedWards =
    joinedWardsSource !== undefined ? normalizeJoinedWardsList(joinedWardsSource) : undefined;

  const nowIso = new Date().toISOString();
  const safeEmail = (user.email || fbUser?.email || '').trim().slice(0, 200) || null;
  const safeUsername =
    String(user.username || (fbUser?.email || fbUid).split('@')[0] || 'staff')
      .trim()
      .slice(0, 80) || 'staff';
  const safeCreated =
    String(user.created || fbUser?.metadata?.creationTime || nowIso)
      .trim()
      .slice(0, 100) || nowIso;
  const safeRingColor =
    typeof user.ringColor === 'string' && user.ringColor.trim()
      ? user.ringColor.trim().slice(0, 50)
      : undefined;
  const isBootstrappedOwner =
    Boolean(fbUser?.emailVerified) &&
    (fbUser?.email || '').toLowerCase().trim() === 'time165311@gmail.com';

  let activePath = path;

  try {
    const userRef = doc(db, 'users', targetId);
    let existingData: Record<string, any> | null = null;
    try {
      const existingSnap = await getDoc(userRef);
      existingData = existingSnap.exists() ? (existingSnap.data() as Record<string, any>) : null;
    } catch {
      existingData = null;
    }

    const rootPayload: Record<string, any> = {
      id: targetId,
      uid: targetId,
      firebaseUid: fbUid,
      authProvider: 'google',
      email: safeEmail,
      username: safeUsername,
      name: displayName,
      displayName,
      position,
      avatar: cleanAvatar,
      avatarUrl: cleanAvatar,
      signature: cleanSig,
      signatureDataUrl: cleanSig,
      active: user.active ?? true,
      must: user.must ?? false,
      created: safeCreated,
      last: nowIso,
      updatedAt: nowIso,
      ...(safeRingColor ? { ringColor: safeRingColor } : {}),
      ...(cleanJoinedWards !== undefined ? { joinedWards: cleanJoinedWards } : {}),
    };

    const existingRole = existingData?.role;
    if (!existingData) {
      rootPayload.role = isBootstrappedOwner || user.role === 'admin' ? 'admin' : 'user';
    } else if (options?.allowRoleUpdate || isBootstrappedOwner) {
      rootPayload.role = isBootstrappedOwner || user.role === 'admin' ? 'admin' : 'user';
    } else if (existingRole !== 'admin' && existingRole !== 'user') {
      rootPayload.role = 'user';
    }

    await setDoc(userRef, sanitizeForFirestore(rootPayload), { merge: true });

    activePath = profilePath;
    const profileDataPayload: Record<string, any> = sanitizeForFirestore({
      displayName,
      role: position,
      avatarUrl: cleanAvatar,
      signatureDataUrl: cleanSig,
      ...(cleanJoinedWards !== undefined ? { joinedWards: cleanJoinedWards } : {}),
      updatedAt: nowIso,
    });

    await setDoc(doc(db, 'users', targetId, 'profile', 'data'), profileDataPayload, { merge: true });
    return true;
  } catch (e) {
    console.warn(`[firebase] saveUserToFirebase(${activePath}) failed:`, e);
    handleFirestoreError(e, OperationType.WRITE, activePath);
    return false;
  }
}

export async function saveJoinedWardsToFirebase(
  joinedWards: WardChannel[],
  profileFallback?: { displayName?: string; position?: string; avatarUrl?: string | null; signatureDataUrl?: string | null }
): Promise<boolean> {
  if (getIsQuotaExceeded()) return false;
  const fbUser = auth.currentUser;
  const fbUid = fbUser?.uid;
  if (!fbUid || fbUser?.isAnonymous) return false;
  const targetId = normalizeFirestoreDocId(fbUid, 'usr');
  const cleanJoinedWards = normalizeJoinedWardsList(joinedWards);
  const nowIso = new Date().toISOString();
  const isBootstrappedOwner =
    Boolean(fbUser?.emailVerified) &&
    (fbUser?.email || '').toLowerCase().trim() === 'time165311@gmail.com';

  try {
    const userRef = doc(db, 'users', targetId);
    const snap = await getDoc(userRef).catch(() => null);
    const existingData = snap && snap.exists() ? (snap.data() as Record<string, any>) : null;
    const displayName =
      String(
        profileFallback?.displayName ||
          existingData?.displayName ||
          existingData?.name ||
          fbUser?.displayName ||
          fbUser?.email?.split('@')[0] ||
          'เจ้าหน้าที่วิสัญญี'
      )
        .trim()
        .slice(0, 150) || 'เจ้าหน้าที่วิสัญญี';
    const position =
      String(profileFallback?.position || existingData?.position || 'พยาบาลวิสัญญี')
        .trim()
        .slice(0, 150) || 'พยาบาลวิสัญญี';

    const rootPatch: Record<string, any> = {
      id: targetId,
      uid: targetId,
      firebaseUid: fbUid,
      authProvider: 'google',
      name: displayName,
      displayName,
      position,
      joinedWards: cleanJoinedWards,
      last: nowIso,
      updatedAt: nowIso,
    };
    if (!existingData) {
      rootPatch.email = (fbUser?.email || '').trim().slice(0, 200) || null;
      rootPatch.username =
        String((fbUser?.email || fbUid).split('@')[0] || 'staff')
          .trim()
          .slice(0, 80) || 'staff';
      rootPatch.role = isBootstrappedOwner ? 'admin' : 'user';
      rootPatch.active = true;
      rootPatch.must = false;
      rootPatch.created =
        String(fbUser?.metadata?.creationTime || nowIso)
          .trim()
          .slice(0, 100) || nowIso;
    }

    await setDoc(userRef, sanitizeForFirestore(rootPatch), { merge: true });
    await setDoc(
      doc(db, 'users', targetId, 'profile', 'data'),
      sanitizeForFirestore({
        displayName,
        role: position,
        joinedWards: cleanJoinedWards,
        updatedAt: nowIso,
      }),
      { merge: true }
    );
    return true;
  } catch (e) {
    if (isQuotaExceededError(e)) markQuotaExceeded((e as any)?.message);
    console.warn(`[firebase] saveJoinedWardsToFirebase(users/${targetId}) failed:`, e);
    return false;
  }
}

export interface InventoryStateFlags {
  drugsCleared?: boolean;
  equipmentCleared?: boolean;
  bagCleared?: boolean;
  cartCleared?: boolean;
  equipmentSeeded?: boolean;
  drugsSeeded?: boolean;
  channelsInitialized?: boolean;
  updatedAt?: string;
}

export async function saveInventoryFlagsToFirebase(
  flags: InventoryStateFlags,
  wardId?: string
): Promise<boolean> {
  const resolved = resolveWardId(wardId || getActiveWardIdFromStorage());
  return saveWardWorkspacePatchToFirebase(resolved, flags);
}

export async function loadInventoryFlagsFromFirebase(
  wardId?: string
): Promise<InventoryStateFlags | null> {
  const resolved = resolveWardId(wardId || getActiveWardIdFromStorage());
  if (!resolved) return null;
  try {
    const snap = await getDoc(doc(db, 'wards', resolved));
    if (!snap.exists()) return null;
    const data = snap.data() || {};
    return {
      drugsCleared: data.drugsCleared,
      equipmentCleared: data.equipmentCleared,
      bagCleared: data.bagCleared,
      cartCleared: data.cartCleared,
      equipmentSeeded: data.equipmentSeeded,
      drugsSeeded: data.drugsSeeded,
      updatedAt: data.updatedAt,
    };
  } catch {
    return null;
  }
}

export async function saveChannelsToFirebase(channels: WardChannel[]): Promise<boolean> {
  if (getIsQuotaExceeded()) return false;
  if (!auth.currentUser) return true;
  const path = 'settings/channels';
  try {
    const cleanPayload = sanitizeForFirestore({
      channels,
      channelsInitialized: true,
      updatedAt: new Date().toISOString(),
    });
    await setDoc(doc(db, 'settings', 'channels'), cleanPayload);
    return true;
  } catch (e) {
    if (isQuotaExceededError(e)) markQuotaExceeded((e as any)?.message);
    return false;
  }
}

export async function fetchChannelsFromFirebase(): Promise<WardChannel[] | null> {
  if (!auth.currentUser) return null;
  try {
    const snap = await getDoc(doc(db, 'settings', 'channels'));
    if (!snap.exists()) return null;
    const data = snap.data();
    return Array.isArray(data?.channels) ? (data.channels as WardChannel[]) : null;
  } catch {
    return null;
  }
}

export async function saveChannelDataToFirebase(wardId: string, data: any): Promise<boolean> {
  const resolved = resolveWardId(wardId);
  const patch: Record<string, any> = {};
  if (data && typeof data === 'object') {
    if (data.name !== undefined) patch.name = data.name;
    if (data.lists !== undefined) patch.lists = data.lists;
    if (data.globalChecks !== undefined) patch.globalChecks = data.globalChecks;
    if (data.emergencyWeekDates !== undefined) patch.emergencyWeekDates = data.emergencyWeekDates;
    if (Array.isArray(data.deletedItemIds)) patch.deletedItemIds = data.deletedItemIds.slice(-500);
    if (typeof data.drugsCleared === 'boolean') patch.drugsCleared = data.drugsCleared;
    if (typeof data.equipmentCleared === 'boolean') patch.equipmentCleared = data.equipmentCleared;
    if (typeof data.bagCleared === 'boolean') patch.bagCleared = data.bagCleared;
    if (typeof data.cartCleared === 'boolean') patch.cartCleared = data.cartCleared;
    if (typeof data.pinEnabled === 'boolean') patch.pinEnabled = data.pinEnabled;
    if (data.pinHash !== undefined) patch.pinHash = data.pinHash;
    if (data.pinSalt !== undefined) patch.pinSalt = data.pinSalt;
    if (data.sheetUrl !== undefined) patch.sheetUrl = data.sheetUrl;
    if (data.apiUrl !== undefined) patch.apiUrl = data.apiUrl;
  }
  return saveWardWorkspacePatchToFirebase(resolved, patch);
}

export async function fetchChannelDataFromFirebase(wardId: string): Promise<any | null> {
  const resolved = resolveWardId(wardId);
  if (!resolved) return null;
  const path = `wards/${resolved}`;
  try {
    let snap;
    try {
      snap = await getDocFromServer(doc(db, 'wards', resolved));
    } catch {
      snap = await getDoc(doc(db, 'wards', resolved));
    }
    return snap.exists() ? { id: resolved, ...snap.data() } : null;
  } catch (e) {
    handleFirestoreError(e, OperationType.GET, path);
    return null;
  }
}

export async function deleteChannelInFirebase(wardId: string): Promise<boolean> {
  const resolved = resolveWardId(wardId);
  if (!resolved || resolved === DEFAULT_WARD_ID) return false;
  const path = `wards/${resolved}`;
  try {
    const subcollections = [
      'equipment',
      'drugs',
      'inspection_records',
      'restock_requisitions',
      'audit_logs',
      'admin_config',
      'trash',
      'ai_memory',
      'members',
      'snapshots',
    ];
    for (const sub of subcollections) {
      try {
        const subSnap = await getDocs(
          query(collection(db, 'wards', resolved, sub), where('wardId', '==', resolved))
        );
        if (!subSnap.empty) {
          for (let i = 0; i < subSnap.docs.length; i += 400) {
            const batch = writeBatch(db);
            subSnap.docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
            await batch.commit();
          }
        }
      } catch {
        // Continue cleanup
      }
    }
    if (auth.currentUser) {
      await deleteDoc(doc(db, 'wards', resolved)).catch(() => {});
      verifiedServerWards.delete(resolved);
      cachedWardDocs.delete(resolved);
    }
    return true;
  } catch (e) {
    handleFirestoreError(e, OperationType.DELETE, path);
    return false;
  }
}

function withFirestoreTimeout<T>(promise: Promise<T>, ms: number, errorMessage: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(errorMessage)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

export async function checkWardExistsInFirebase(wardId: string): Promise<{
  exists: boolean;
  offline?: boolean;
  data?: Record<string, any> | null;
}> {
  const resolved = resolveWardId(wardId);
  if (!resolved) return { exists: false };
  const path = `wards/${resolved}`;
  try {
    const snap = await withFirestoreTimeout(
      getDocFromServer(doc(db, 'wards', resolved)),
      5000,
      'หมดเวลาตรวจสอบรหัสห้องบนเซิร์ฟเวอร์'
    );
    return { exists: snap.exists(), data: snap.exists() ? { id: resolved, ...snap.data() } : null };
  } catch (serverErr: any) {
    const msg = String(serverErr?.message || '');
    const code = String(serverErr?.code || '');
    if (code === 'unavailable' || msg.includes('offline') || msg.includes('หมดเวลา')) {
      try {
        const cachedSnap = await withFirestoreTimeout(
          getDoc(doc(db, 'wards', resolved)),
          2500,
          'offline'
        );
        return {
          exists: cachedSnap.exists(),
          offline: true,
          data: cachedSnap.exists() ? { id: resolved, ...cachedSnap.data() } : null,
        };
      } catch {
        return { exists: false, offline: true, data: null };
      }
    }
    if (code === 'permission-denied' || msg.includes('Missing or insufficient permissions')) {
      handleFirestoreError(serverErr, OperationType.GET, path);
    }
    return { exists: false, data: null };
  }
}

export async function migrateWardCodeInFirebase(
  oldWardIdRaw: string,
  newWardIdRaw: string,
  options?: {
    nextName?: string;
    fallbackWardData?: Record<string, any>;
    deleteOldAfterMigrate?: boolean;
  }
): Promise<{ ok: boolean; wardId: string; name: string; error?: string }> {
  const oldWardId = resolveWardId(oldWardIdRaw);
  const newWardId = resolveWardId(newWardIdRaw);
  if (!oldWardId || !newWardId) {
    return { ok: false, wardId: oldWardId, name: '', error: 'รหัสห้องวอร์ดไม่ถูกต้อง' };
  }
  if (oldWardId === newWardId) {
    return { ok: false, wardId: oldWardId, name: '', error: 'รหัสห้องใหม่ซ้ำกับรหัสเดิม' };
  }

  const existingCheck = await checkWardExistsInFirebase(newWardId);
  if (existingCheck.exists) {
    return {
      ok: false,
      wardId: oldWardId,
      name: '',
      error: `รหัสห้อง "${newWardId}" ถูกใช้งานแล้วใน Firestore กรุณาใช้รหัสอื่น`,
    };
  }

  const newWardPath = `wards/${newWardId}`;
  try {
    const oldRemote = await withFirestoreTimeout(
      fetchChannelDataFromFirebase(oldWardId),
      6000,
      'timeout'
    ).catch(() => null);
    const baseData = oldRemote || options?.fallbackWardData || {};
    const rawOldName = String(baseData.name || '').trim();
    const derivedName =
      options?.nextName?.trim() ||
      (rawOldName && rawOldName.includes(`(${oldWardId})`)
        ? rawOldName.replace(`(${oldWardId})`, `(${newWardId})`)
        : rawOldName || `ห้องวอร์ด ${newWardId}`);

    const cleanNewDoc = sanitizeWardPatch(newWardId, {
      ...baseData,
      id: newWardId,
      name: derivedName,
      updatedAt: new Date().toISOString(),
    });

    await withFirestoreTimeout(
      setDoc(doc(db, 'wards', newWardId), cleanNewDoc),
      7000,
      'หมดเวลาสร้างห้องวอร์ดใหม่บน Firestore กรุณาตรวจสอบอินเทอร์เน็ตหรือโควตา'
    );
    verifiedServerWards.add(newWardId);

    // Ensure current signed-in user has member/admin record on the new ward before protected subcollection writes
    if (auth.currentUser && isAuthorizedMemberSession(auth.currentUser)) {
      const uid = normalizeFirestoreDocId(auth.currentUser.uid, 'usr');
      const isOwner =
        Boolean(auth.currentUser.emailVerified) &&
        (auth.currentUser.email || '').toLowerCase().trim() === 'time165311@gmail.com';
      await withFirestoreTimeout(
        setDoc(
          doc(db, 'wards', newWardId, 'members', uid),
          sanitizeForFirestore({
            uid,
            wardId: newWardId,
            role: isOwner ? 'admin' : 'staff',
            displayName: auth.currentUser.displayName || auth.currentUser.email || 'Admin',
            email: null,
            avatarUrl: auth.currentUser.photoURL || null,
            firebaseUid: auth.currentUser.uid,
            authProvider: 'google',
            isOnline: true,
            updatedAt: new Date().toISOString(),
          })
        ),
        5000,
        'timeout'
      ).catch(() => {});
    }

    const cloneSubcollection = async (
      sub: string,
      chunkSize: number,
      timeoutMs: number
    ): Promise<boolean> => {
      try {
        const snap = await withFirestoreTimeout(
          getDocs(query(collection(db, 'wards', oldWardId, sub), where('wardId', '==', oldWardId))),
          timeoutMs,
          `timeout_${sub}`
        );
        if (snap.empty) return true;

        const eligibleDocs = snap.docs.filter((d) => {
          if (sub === 'restock_requisitions') {
            const status = d.data()?.status;
            return !status || status === 'draft' || status === 'pending';
          }
          return true;
        });
        if (eligibleDocs.length === 0) return true;

        const chunks: Array<typeof eligibleDocs> = [];
        for (let i = 0; i < eligibleDocs.length; i += chunkSize) {
          chunks.push(eligibleDocs.slice(i, i + chunkSize));
        }

        const results = await Promise.allSettled(
          chunks.map((chunk) => {
            const batch = writeBatch(db);
            chunk.forEach((d) => {
              const raw = d.data() || {};
              let payload: Record<string, any>;
              if (sub === 'equipment') {
                payload = sanitizeEquipmentForFirestore({ ...(raw as EquipmentItem), id: d.id }, d.id, newWardId);
                if (payload.channelId !== undefined) payload.channelId = newWardId;
              } else if (sub === 'drugs') {
                payload = sanitizeDrugForFirestore({ ...(raw as DrugItem), id: d.id }, newWardId);
                if (payload.channelId !== undefined) payload.channelId = newWardId;
              } else {
                payload = sanitizeForFirestore({
                  ...raw,
                  wardId: newWardId,
                  ...(raw.channelId !== undefined ? { channelId: newWardId } : {}),
                });
              }
              batch.set(doc(db, 'wards', newWardId, sub, d.id), payload);
            });
            return withFirestoreTimeout(batch.commit(), timeoutMs, `commit_timeout_${sub}`);
          })
        );
        return results.every((r) => r.status === 'fulfilled');
      } catch (err) {
        console.warn(`cloneSubcollection(${sub}) failed:`, err);
        return false;
      }
    };

    // Phase 1: Migrate essential operational data in parallel with small safe batches
    const phase1Results = await Promise.all([
      cloneSubcollection('admin_config', 50, 6000),
      cloneSubcollection('members', 50, 6000),
      cloneSubcollection('equipment', 25, 8000),
      cloneSubcollection('drugs', 40, 8000),
    ]);
    const phase1AllOk = phase1Results.every(Boolean);

    // Phase 2: Clone history/archive collections & clean old room ONLY if all migrations succeeded
    void Promise.all([
      cloneSubcollection('inspection_records', 50, 10000),
      cloneSubcollection('trash', 50, 10000),
      cloneSubcollection('ai_memory', 50, 10000),
      cloneSubcollection('snapshots', 5, 12000),
      cloneSubcollection('audit_logs', 100, 10000),
      cloneSubcollection('restock_requisitions', 50, 10000),
    ]).then((phase2Results) => {
      const phase2AllOk = phase2Results.every(Boolean);
      if (
        options?.deleteOldAfterMigrate &&
        oldWardId !== DEFAULT_WARD_ID &&
        phase1AllOk &&
        phase2AllOk
      ) {
        void deleteChannelInFirebase(oldWardId).catch(() => false);
      } else if (options?.deleteOldAfterMigrate && (!phase1AllOk || !phase2AllOk)) {
        console.warn('Skipped deleting old ward after migration because some subcollections failed to copy.');
      }
    });

    return { ok: true, wardId: newWardId, name: derivedName };
  } catch (e: any) {
    const code = String(e?.code || '');
    const msg = String(e?.message || '');
    if (code === 'permission-denied' || msg.includes('Missing or insufficient permissions')) {
      handleFirestoreError(e, OperationType.WRITE, newWardPath);
    }
    return {
      ok: false,
      wardId: oldWardId,
      name: '',
      error: msg || 'ไม่สามารถอัปเดตรหัสห้องวอร์ดบน Firestore ได้',
    };
  }
}

// --- SETTINGS HELPERS (Shared per ward + legacy admin config fallback) ---

export async function saveSettingsToFirebase(settings: any, wardId?: string) {
  if (getIsQuotaExceeded()) return false;
  const resolved = resolveWardId(wardId || getActiveWardIdFromStorage());
  await saveWardWorkspacePatchToFirebase(resolved, {
    ...(settings?.sheetUrl !== undefined ? { sheetUrl: settings.sheetUrl } : {}),
    ...(settings?.apiUrl !== undefined ? { apiUrl: settings.apiUrl } : {}),
  });
  if (auth.currentUser && !getIsQuotaExceeded()) {
    try {
      const cleanPayload = sanitizeForFirestore({ ...settings, updatedAt: new Date().toISOString() });
      await setDoc(doc(db, 'settings', 'config'), cleanPayload, { merge: true });
    } catch (e) {
      if (isQuotaExceededError(e)) markQuotaExceeded((e as any)?.message);
      // Non-admin users write to ward doc only
    }
  }
  return true;
}

export async function loadSettingsFromFirebase(wardId?: string): Promise<any> {
  const resolved = resolveWardId(wardId || getActiveWardIdFromStorage());
  try {
    const wardSnap = await getDoc(doc(db, 'wards', resolved));
    if (wardSnap.exists()) {
      const d = wardSnap.data() || {};
      if (d.sheetUrl || d.apiUrl) {
        return { sheetUrl: d.sheetUrl || '', apiUrl: d.apiUrl || '' };
      }
    }
    if (auth.currentUser) {
      const snap = await getDoc(doc(db, 'settings', 'config'));
      return snap.exists() ? snap.data() : null;
    }
    return null;
  } catch {
    return null;
  }
}

// --- HA / JCI AUDIT TRAIL LOGGING (APPEND-ONLY under wards/{wardId}/audit_logs) ---

export async function recordHaAuditLog(
  entry: HaAuditLogEntry,
  wardId?: string
): Promise<string> {
  const resolved = resolveWardId(wardId || (entry.details?.channelId as string) || getActiveWardIdFromStorage());
  const id = normalizeFirestoreDocId(
    entry.id || `audit_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    'audit'
  );
  const path = `wards/${resolved}/audit_logs/${id}`;
  const record: HaAuditLogEntry & { wardId: string } = {
    ...entry,
    id,
    wardId: resolved,
    timestamp: entry.timestamp || new Date().toISOString(),
    ipAddress: entry.ipAddress || 'client-browser',
  };

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('ha_audit_log_added', { detail: record }));
  }

  if (getIsQuotaExceeded()) {
    return id;
  }

  try {
    await ensureWardWorkspaceInitialized(resolved);
    const cleanPayload = sanitizeForFirestore(record);
    await setDoc(doc(db, 'wards', resolved, 'audit_logs', id), cleanPayload);
    return id;
  } catch (e: any) {
    if (isQuotaExceededError(e)) {
      markQuotaExceeded(e?.message);
    }
    console.warn(`[firebase] recordHaAuditLog(${path}) skipped:`, e);
    return id;
  }
}

export async function fetchHaAuditLogs(
  limitCount = 100,
  wardId?: string
): Promise<HaAuditLogEntry[]> {
  const resolved = resolveWardId(wardId || getActiveWardIdFromStorage());
  const path = `wards/${resolved}/audit_logs`;
  try {
    const capped = Math.min(Math.max(1, limitCount), 200);
    const q = query(
      collection(db, 'wards', resolved, 'audit_logs'),
      where('wardId', '==', resolved),
      limit(capped)
    );
    const snap = await getDocs(q);
    const logs: HaAuditLogEntry[] = [];
    snap.forEach((d) => logs.push({ ...d.data(), id: d.id } as HaAuditLogEntry));
    logs.sort((a, b) => String(b.timestamp || '').localeCompare(String(a.timestamp || '')));
    return logs.slice(0, limitCount);
  } catch (e) {
    handleFirestoreError(e, OperationType.LIST, path);
    return [];
  }
}

export function subscribeHaAuditLogs(
  callback: (logs: HaAuditLogEntry[]) => void,
  limitCount = 100,
  wardId?: string
) {
  const resolved = resolveWardId(wardId || getActiveWardIdFromStorage());
  const path = `wards/${resolved}/audit_logs`;
  try {
    const capped = Math.min(Math.max(1, limitCount), 200);
    const q = query(
      collection(db, 'wards', resolved, 'audit_logs'),
      where('wardId', '==', resolved),
      limit(capped)
    );
    return onSnapshot(
      q,
      (snapshot) => {
        const logs: HaAuditLogEntry[] = [];
        snapshot.forEach((d) => logs.push({ ...d.data(), id: d.id } as HaAuditLogEntry));
        logs.sort((a, b) => String(b.timestamp || '').localeCompare(String(a.timestamp || '')));
        callback(logs.slice(0, limitCount));
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, path);
      }
    );
  } catch {
    return () => {};
  }
}

export async function markAuditLogRestoredInFirebase(
  wardId: string,
  logId: string,
  restoredBy: string
): Promise<{ ok: boolean; permissionDenied?: boolean }> {
  const resolved = resolveWardId(wardId || getActiveWardIdFromStorage());
  if (!isValidFirestoreDocId(logId)) return { ok: false };
  try {
    await updateDoc(doc(db, 'wards', resolved, 'audit_logs', logId), {
      restoredAt: new Date().toISOString(),
      restoredBy: String(restoredBy || 'Admin').slice(0, 150),
    });
    return { ok: true };
  } catch (e: any) {
    const msg = String(e?.code || e?.message || '');
    return {
      ok: false,
      permissionDenied: msg.includes('permission-denied') || msg.includes('PERMISSION_DENIED'),
    };
  }
}

export async function deleteAuditLogInFirebase(
  wardId: string,
  logId: string
): Promise<{ ok: boolean; permissionDenied?: boolean }> {
  const resolved = resolveWardId(wardId || getActiveWardIdFromStorage());
  if (!isValidFirestoreDocId(logId)) return { ok: false };
  try {
    await deleteDoc(doc(db, 'wards', resolved, 'audit_logs', logId));
    return { ok: true };
  } catch (e: any) {
    const msg = String(e?.code || e?.message || '');
    return {
      ok: false,
      permissionDenied: msg.includes('permission-denied') || msg.includes('PERMISSION_DENIED'),
    };
  }
}

// --- WARD ADMIN PERMISSION LOCKS & TRASH RESTORE HELPERS ---

export const DEFAULT_WARD_PERMISSION_LOCKS: WardPermissionLocks = {
  lockStaffDeleteItems: false,
  lockStaffEditStructure: false,
  lockGoogleSheetsExport: false,
};

export function subscribeWardAdminLocks(
  wardId: string,
  callback: (locks: WardPermissionLocks | null) => void
): () => void {
  const resolved = resolveWardId(wardId || getActiveWardIdFromStorage());
  if (!resolved) return () => {};
  try {
    return onSnapshot(
      doc(db, 'wards', resolved, 'admin_config', 'locks'),
      (snap) => {
        if (!snap.exists()) {
          callback(null);
          return;
        }
        const d = snap.data() || {};
        callback({
          lockStaffDeleteItems:
            typeof d.lockStaffDeleteItems === 'boolean'
              ? d.lockStaffDeleteItems
              : DEFAULT_WARD_PERMISSION_LOCKS.lockStaffDeleteItems,
          lockStaffEditStructure:
            typeof d.lockStaffEditStructure === 'boolean'
              ? d.lockStaffEditStructure
              : DEFAULT_WARD_PERMISSION_LOCKS.lockStaffEditStructure,
          lockGoogleSheetsExport:
            typeof d.lockGoogleSheetsExport === 'boolean'
              ? d.lockGoogleSheetsExport
              : DEFAULT_WARD_PERMISSION_LOCKS.lockGoogleSheetsExport,
          updatedAt: typeof d.updatedAt === 'string' ? d.updatedAt : undefined,
          updatedBy: typeof d.updatedBy === 'string' ? d.updatedBy : undefined,
        });
      },
      () => {
        callback(null);
      }
    );
  } catch {
    return () => {};
  }
}

export async function saveWardAdminLocksToFirebase(
  wardId: string,
  locks: WardPermissionLocks
): Promise<{ ok: boolean; permissionDenied?: boolean; quotaExceeded?: boolean }> {
  if (getIsQuotaExceeded()) return { ok: false, quotaExceeded: true };
  const resolved = resolveWardId(wardId || getActiveWardIdFromStorage());
  await ensureWardWorkspaceInitialized(resolved);
  try {
    const cleanPayload = sanitizeForFirestore({
      id: 'locks',
      wardId: resolved,
      lockStaffDeleteItems: Boolean(locks.lockStaffDeleteItems),
      lockStaffEditStructure: Boolean(locks.lockStaffEditStructure),
      lockGoogleSheetsExport: Boolean(locks.lockGoogleSheetsExport),
      updatedAt: locks.updatedAt || new Date().toISOString(),
      updatedBy: String(locks.updatedBy || 'Admin').slice(0, 150),
    });
    await setDoc(doc(db, 'wards', resolved, 'admin_config', 'locks'), cleanPayload, { merge: true });
    return { ok: true };
  } catch (e: any) {
    if (isQuotaExceededError(e)) {
      markQuotaExceeded(e?.message);
      return { ok: false, quotaExceeded: true };
    }
    const msg = String(e?.code || e?.message || '');
    return {
      ok: false,
      permissionDenied: msg.includes('permission-denied') || msg.includes('PERMISSION_DENIED'),
    };
  }
}

// --- WARD APP RULES & UI BANNER CONFIG (wards/{wardId}/admin_config/app_rules) ---

export const DEFAULT_WARD_APP_RULES: WardAppRules = {
  id: 'app_rules',
  expiryAlertDays: 90,
  hospitalName: 'คลินิกงานบริการผู้ป่วยในวิสัญญี',
  defaultInspectorPosition: 'พยาบาลวิสัญญี',
  noticeEnabled: false,
  noticeText: '',
};

function normalizeExpiryAlertDays(val: unknown): 15 | 30 | 60 | 90 {
  const n = Number(val);
  if (n === 15 || n === 30 || n === 60 || n === 90) return n;
  return 90;
}

export function subscribeWardAppRules(
  wardId: string,
  callback: (rules: WardAppRules | null) => void
): () => void {
  const resolved = resolveWardId(wardId || getActiveWardIdFromStorage());
  if (!resolved) return () => {};
  try {
    return onSnapshot(
      doc(db, 'wards', resolved, 'admin_config', 'app_rules'),
      (snap) => {
        if (!snap.exists()) {
          callback(null);
          return;
        }
        const d = snap.data() || {};
        callback({
          id: 'app_rules',
          wardId: resolved,
          expiryAlertDays: normalizeExpiryAlertDays(d.expiryAlertDays),
          hospitalName:
            typeof d.hospitalName === 'string' && d.hospitalName.trim()
              ? d.hospitalName
              : DEFAULT_WARD_APP_RULES.hospitalName,
          defaultInspectorPosition:
            typeof d.defaultInspectorPosition === 'string' && d.defaultInspectorPosition.trim()
              ? d.defaultInspectorPosition
              : DEFAULT_WARD_APP_RULES.defaultInspectorPosition,
          noticeEnabled: Boolean(d.noticeEnabled),
          noticeText: typeof d.noticeText === 'string' ? d.noticeText : '',
          updatedAt: typeof d.updatedAt === 'string' ? d.updatedAt : undefined,
          updatedBy: typeof d.updatedBy === 'string' ? d.updatedBy : undefined,
        });
      },
      () => {
        callback(null);
      }
    );
  } catch {
    return () => {};
  }
}

export async function saveWardAppRulesToFirebase(
  wardId: string,
  rules: WardAppRules
): Promise<{ ok: boolean; permissionDenied?: boolean; quotaExceeded?: boolean; error?: string }> {
  if (getIsQuotaExceeded()) {
    return {
      ok: false,
      quotaExceeded: true,
      error: 'โควตาคลาวด์เต็มชั่วคราว (บันทึกการตั้งค่าลงเครื่องนี้แล้ว)',
    };
  }
  const resolved = resolveWardId(wardId || getActiveWardIdFromStorage());
  await ensureWardWorkspaceInitialized(resolved);
  try {
    const cleanPayload = sanitizeForFirestore({
      id: 'app_rules',
      wardId: resolved,
      expiryAlertDays: normalizeExpiryAlertDays(rules.expiryAlertDays),
      hospitalName: String(rules.hospitalName || DEFAULT_WARD_APP_RULES.hospitalName)
        .trim()
        .slice(0, 200),
      defaultInspectorPosition: String(
        rules.defaultInspectorPosition || DEFAULT_WARD_APP_RULES.defaultInspectorPosition
      )
        .trim()
        .slice(0, 150),
      noticeEnabled: Boolean(rules.noticeEnabled),
      noticeText: String(rules.noticeText || '').trim().slice(0, 500),
      updatedAt: rules.updatedAt || new Date().toISOString(),
      updatedBy: String(rules.updatedBy || 'Admin').slice(0, 150),
    });
    await setDoc(doc(db, 'wards', resolved, 'admin_config', 'app_rules'), cleanPayload, {
      merge: true,
    });
    return { ok: true };
  } catch (e: any) {
    if (isQuotaExceededError(e)) {
      markQuotaExceeded(e?.message);
      return {
        ok: false,
        quotaExceeded: true,
        error: 'โควตาคลาวด์เต็มชั่วคราว (บันทึกการตั้งค่าลงเครื่องนี้แล้ว)',
      };
    }
    const msg = String(e?.code || e?.message || '');
    return {
      ok: false,
      permissionDenied: msg.includes('permission-denied') || msg.includes('PERMISSION_DENIED'),
      error: msg,
    };
  }
}

// --- WARD SYSTEM SNAPSHOTS (wards/{wardId}/snapshots/{snapshotId}) ---

function compactSnapshotForFirestore(snap: WardSystemSnapshot['snapshot']): WardSystemSnapshot['snapshot'] {
  const cloned = JSON.parse(JSON.stringify(snap || {}));
  const rawSize = JSON.stringify(cloned).length;
  if (rawSize <= 800000) return cloned;

  const stripLargeDataUrl = (val: any) => {
    if (typeof val === 'string' && val.startsWith('data:image/') && val.length > 2000) {
      return '';
    }
    return val;
  };

  if (Array.isArray(cloned.drugs)) {
    cloned.drugs = cloned.drugs.map((d: any) => ({ ...d, img: stripLargeDataUrl(d?.img) }));
  }
  if (cloned.equipment && typeof cloned.equipment === 'object') {
    Object.keys(cloned.equipment).forEach((roomId) => {
      if (Array.isArray(cloned.equipment[roomId])) {
        cloned.equipment[roomId] = cloned.equipment[roomId].map((it: any) => ({
          ...it,
          img: stripLargeDataUrl(it?.img),
        }));
      }
    });
  }
  if (cloned.lists && typeof cloned.lists === 'object') {
    Object.values(cloned.lists).forEach((listCfg: any) => {
      if (listCfg?.groups && typeof listCfg.groups === 'object') {
        Object.keys(listCfg.groups).forEach((g) => {
          if (Array.isArray(listCfg.groups[g])) {
            listCfg.groups[g] = listCfg.groups[g].map((it: any) => ({
              ...it,
              img: stripLargeDataUrl(it?.img),
            }));
          }
        });
      }
    });
  }
  return cloned;
}

export function subscribeWardSnapshots(
  wardId: string,
  callback: (snapshots: WardSystemSnapshot[]) => void,
  enabled: boolean = true
): () => void {
  const resolved = resolveWardId(wardId || getActiveWardIdFromStorage());
  if (!enabled || !resolved || !auth.currentUser || !auth.currentUser.emailVerified) {
    callback([]);
    return () => {};
  }
  try {
    const q = query(collection(db, 'wards', resolved, 'snapshots'), where('wardId', '==', resolved));
    return onSnapshot(
      q,
      (snap) => {
        const list: WardSystemSnapshot[] = [];
        snap.forEach((d) => {
          const data = d.data() as Record<string, any>;
          if (!data || !data.snapshot) return;
          list.push({
            id: String(data.id || d.id),
            wardId: String(data.wardId || resolved),
            label: String(data.label || 'จุดกู้คืนระบบ'),
            createdAt: String(data.createdAt || ''),
            createdBy: typeof data.createdBy === 'string' ? data.createdBy : undefined,
            drugCount: typeof data.drugCount === 'number' ? data.drugCount : 0,
            equipmentCount: typeof data.equipmentCount === 'number' ? data.equipmentCount : 0,
            snapshot: data.snapshot,
          });
        });
        list.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
        callback(list.slice(0, 5));
      },
      () => {
        callback([]);
      }
    );
  } catch {
    callback([]);
    return () => {};
  }
}

export async function saveWardSnapshotToFirebase(
  wardId: string,
  snapMeta: WardSystemSnapshot
): Promise<{ ok: boolean; permissionDenied?: boolean; quotaExceeded?: boolean }> {
  if (getIsQuotaExceeded()) return { ok: false, quotaExceeded: true };
  const resolved = resolveWardId(wardId || snapMeta.wardId || getActiveWardIdFromStorage());
  if (!auth.currentUser || !auth.currentUser.emailVerified) {
    return { ok: false };
  }
  await ensureWardWorkspaceInitialized(resolved);
  const safeId = normalizeFirestoreDocId(snapMeta.id, 'snap');
  try {
    const compactedSnapshot = compactSnapshotForFirestore(snapMeta.snapshot);
    const cleanPayload = sanitizeForFirestore({
      id: safeId,
      wardId: resolved,
      label: String(snapMeta.label || 'จุดกู้คืนระบบ').slice(0, 300),
      createdAt: snapMeta.createdAt || new Date().toISOString(),
      ...(snapMeta.createdBy ? { createdBy: String(snapMeta.createdBy).slice(0, 150) } : {}),
      ...(typeof snapMeta.drugCount === 'number' ? { drugCount: snapMeta.drugCount } : {}),
      ...(typeof snapMeta.equipmentCount === 'number'
        ? { equipmentCount: snapMeta.equipmentCount }
        : {}),
      snapshot: compactedSnapshot,
    });
    await setDoc(doc(db, 'wards', resolved, 'snapshots', safeId), cleanPayload);

    // Prune older snapshots on Firestore to keep strictly the 5 latest
    try {
      const q = query(collection(db, 'wards', resolved, 'snapshots'), where('wardId', '==', resolved));
      const snap = await getDocs(q);
      const existing: Array<{ id: string; createdAt: string }> = [];
      snap.forEach((d) => {
        const data = d.data() || {};
        existing.push({ id: d.id, createdAt: String(data.createdAt || '') });
      });
      existing.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      const toDelete = existing.slice(5);
      await Promise.all(
        toDelete.map((item) =>
          deleteDoc(doc(db, 'wards', resolved, 'snapshots', item.id)).catch(() => {})
        )
      );
    } catch {
      // Ignore pruning failures
    }

    return { ok: true };
  } catch (e: any) {
    if (isQuotaExceededError(e)) {
      markQuotaExceeded(e?.message);
      return { ok: false, quotaExceeded: true };
    }
    const msg = String(e?.code || e?.message || '');
    return {
      ok: false,
      permissionDenied: msg.includes('permission-denied') || msg.includes('PERMISSION_DENIED'),
    };
  }
}

export async function deleteWardSnapshotFromFirebase(
  wardId: string,
  snapshotId: string
): Promise<boolean> {
  const resolved = resolveWardId(wardId || getActiveWardIdFromStorage());
  if (!isValidFirestoreDocId(snapshotId)) return false;
  try {
    await deleteDoc(doc(db, 'wards', resolved, 'snapshots', snapshotId));
    return true;
  } catch {
    return false;
  }
}

export async function removeWardMemberFromFirebase(
  wardId: string,
  targetUid: string
): Promise<{ ok: boolean; error?: string }> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified) {
    return { ok: false, error: 'กรุณาเข้าสู่ระบบบัญชี Google ก่อนจัดการสมาชิก' };
  }
  const resolved = resolveWardId(wardId || getActiveWardIdFromStorage());
  const safeUid = normalizeFirestoreDocId(targetUid, 'usr');
  if (!resolved || !safeUid) return { ok: false, error: 'ข้อมูลสมาชิกไม่ถูกต้อง' };
  try {
    await deleteDoc(doc(db, 'wards', resolved, 'members', safeUid));
    return { ok: true };
  } catch (e: any) {
    return { ok: false, error: e?.message || 'ไม่มีสิทธิ์ลบสมาชิกออกจากห้องวอร์ด' };
  }
}

export async function checkFirestoreConnectionHealth(
  wardId?: string
): Promise<{ ok: boolean; latencyMs: number; error?: string }> {
  const resolved = resolveWardId(wardId || getActiveWardIdFromStorage());
  const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  try {
    await getDocFromServer(doc(db, 'wards', resolved));
    const endedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
    return { ok: true, latencyMs: Math.max(1, Math.round(endedAt - startedAt)) };
  } catch (e: any) {
    const endedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
    return {
      ok: false,
      latencyMs: Math.max(1, Math.round(endedAt - startedAt)),
      error: e?.message || 'ไม่สามารถติดต่อ Cloud Firestore ได้',
    };
  }
}

export async function saveTrashItemToFirebase(
  record: TrashItemRecord,
  wardId?: string
): Promise<boolean> {
  if (getIsQuotaExceeded()) return false;
  const resolved = resolveWardId(wardId || record.wardId || getActiveWardIdFromStorage());
  await ensureWardWorkspaceInitialized(resolved);
  const trashId = normalizeFirestoreDocId(record.id, 'trash');
  const path = `wards/${resolved}/trash/${trashId}`;
  try {
    const cleanPayload = sanitizeForFirestore({
      ...record,
      id: trashId,
      wardId: resolved,
      itemName: String(record.itemName || 'Deleted Item').slice(0, 300),
      deletedBy: String(record.deletedBy || auth.currentUser?.displayName || auth.currentUser?.email || 'ผู้ใช้งาน').slice(0, 150),
      deletedAt: record.deletedAt || new Date().toISOString(),
      tombstoneTokens: Array.isArray(record.tombstoneTokens)
        ? record.tombstoneTokens.slice(0, 20)
        : [],
    });
    await setDoc(doc(db, 'wards', resolved, 'trash', trashId), cleanPayload);
    return true;
  } catch (e: any) {
    if (isQuotaExceededError(e)) markQuotaExceeded(e?.message);
    console.warn(`[firebase] saveTrashItemToFirebase(${path}) skipped:`, e);
    return false;
  }
}

export function subscribeWardTrash(
  wardId: string,
  callback: (items: TrashItemRecord[]) => void
): () => void {
  const resolved = resolveWardId(wardId || getActiveWardIdFromStorage());
  if (!resolved) return () => {};
  const path = `wards/${resolved}/trash`;
  try {
    const q = query(
      collection(db, 'wards', resolved, 'trash'),
      where('wardId', '==', resolved),
      limit(200)
    );
    return onSnapshot(
      q,
      (snap) => {
        const list: TrashItemRecord[] = [];
        snap.forEach((d) => list.push({ ...d.data(), id: d.id } as TrashItemRecord));
        list.sort((a, b) => String(b.deletedAt || '').localeCompare(String(a.deletedAt || '')));
        callback(list.slice(0, 200));
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );
  } catch {
    return () => {};
  }
}

export async function markTrashRestoredInFirebase(
  wardId: string,
  trashId: string,
  restoredBy: string
): Promise<{ ok: boolean; permissionDenied?: boolean }> {
  const resolved = resolveWardId(wardId || getActiveWardIdFromStorage());
  if (!isValidFirestoreDocId(trashId)) return { ok: false };
  try {
    await updateDoc(doc(db, 'wards', resolved, 'trash', trashId), {
      restoredAt: new Date().toISOString(),
      restoredBy: String(restoredBy || 'Admin').slice(0, 150),
    });
    return { ok: true };
  } catch (e: any) {
    const msg = String(e?.code || e?.message || '');
    return {
      ok: false,
      permissionDenied: msg.includes('permission-denied') || msg.includes('PERMISSION_DENIED'),
    };
  }
}

export async function deleteTrashItemInFirebase(
  wardId: string,
  trashId: string
): Promise<{ ok: boolean; permissionDenied?: boolean }> {
  const resolved = resolveWardId(wardId || getActiveWardIdFromStorage());
  if (!isValidFirestoreDocId(trashId)) return { ok: false };
  try {
    await deleteDoc(doc(db, 'wards', resolved, 'trash', trashId));
    return { ok: true };
  } catch (e: any) {
    const msg = String(e?.code || e?.message || '');
    return {
      ok: false,
      permissionDenied: msg.includes('permission-denied') || msg.includes('PERMISSION_DENIED'),
    };
  }
}

// --- WARD MEMBER PERMISSIONS (wards/{wardId}/members/{uid}) ---

const WARD_OWNER_BOOTSTRAP_EMAIL = 'time165311@gmail.com';
const knownMemberPresencePaths = new Set<string>();

export async function upsertWardMemberPresence(
  wardId: string,
  user?: Partial<User> | null,
  options?: { isOnline?: boolean }
): Promise<boolean> {
  if (getIsQuotaExceeded()) return false;
  const fbUser = auth.currentUser;
  if (!isAuthorizedMemberSession(fbUser) || !fbUser) return false;
  const resolved = resolveWardId(wardId);
  if (!resolved) return false;

  const safeUid = normalizeFirestoreDocId(fbUser.uid, 'usr');
  const memberRef = doc(db, 'wards', resolved, 'members', safeUid);
  const path = `wards/${resolved}/members/${safeUid}`;
  const nowIso = new Date().toISOString();
  const isOnline = options?.isOnline !== undefined ? Boolean(options.isOnline) : true;
  const cleanDisplayName =
    String(
      user?.displayName ||
        user?.name ||
        fbUser.displayName ||
        fbUser.email?.split('@')[0] ||
        'เจ้าหน้าที่วิสัญญี'
    )
      .trim()
      .slice(0, 150) || 'เจ้าหน้าที่วิสัญญี';
  const rawPosition = typeof user?.position === 'string' ? user.position.trim() : '';
  const cleanPosition = rawPosition ? rawPosition.slice(0, 150) : undefined;
  const rawAvatar = user?.avatarUrl !== undefined ? user.avatarUrl : user?.avatar;
  const cleanAvatar =
    typeof rawAvatar === 'string' && rawAvatar.trim() && rawAvatar.length <= 490000
      ? rawAvatar.trim()
      : null;

  try {
    const updatePayload: Record<string, any> = sanitizeForFirestore({
      displayName: cleanDisplayName,
      ...(cleanPosition ? { position: cleanPosition } : {}),
      email: null,
      avatarUrl: cleanAvatar,
      firebaseUid: fbUser.uid,
      authProvider: 'google',
      isOnline,
      updatedAt: nowIso,
    });
    updatePayload.lastSeen = serverTimestamp();

    if (knownMemberPresencePaths.has(path)) {
      try {
        await updateDoc(memberRef, updatePayload);
        return true;
      } catch (err: any) {
        const code = String(err?.code || '');
        const msg = String(err?.message || '');
        if (code === 'not-found' || msg.includes('No document to update')) {
          knownMemberPresencePaths.delete(path);
        } else {
          throw err;
        }
      }
    }

    const existingSnap = await getDoc(memberRef).catch(() => null);
    if (existingSnap && existingSnap.exists()) {
      const existingData = existingSnap.data() || {};
      if (!updatePayload.position && typeof existingData.position === 'string' && existingData.position.trim()) {
        updatePayload.position = existingData.position.trim().slice(0, 150);
      }
      await updateDoc(memberRef, updatePayload);
      knownMemberPresencePaths.add(path);
      return true;
    }

    const isOwnerOrPersonal =
      (fbUser.email || '').toLowerCase().trim() === WARD_OWNER_BOOTSTRAP_EMAIL ||
      isPersonalScopeId(resolved);
    const initialRole: WardMemberRole = isOwnerOrPersonal ? 'admin' : 'staff';

    const createPayload: Record<string, any> = sanitizeForFirestore({
      uid: safeUid,
      wardId: resolved,
      role: initialRole,
      displayName: cleanDisplayName,
      position: cleanPosition || 'พยาบาลวิสัญญี',
      email: null,
      avatarUrl: cleanAvatar,
      firebaseUid: fbUser.uid,
      authProvider: 'google',
      isOnline,
      updatedAt: nowIso,
    });
    createPayload.lastSeen = serverTimestamp();
    await setDoc(memberRef, createPayload);
    knownMemberPresencePaths.add(path);
    return true;
  } catch (e: any) {
    if (isQuotaExceededError(e)) markQuotaExceeded(e?.message);
    console.warn(`[firebase] upsertWardMemberPresence(${path}) failed:`, e);
    return false;
  }
}

export async function markWardMemberOffline(
  wardId: string,
  uid?: string | null
): Promise<boolean> {
  if (getIsQuotaExceeded()) return false;
  const fbUser = auth.currentUser;
  if (!isAuthorizedMemberSession(fbUser) || !fbUser) return false;
  const resolved = resolveWardId(wardId);
  const safeUid = normalizeFirestoreDocId(uid || fbUser.uid, 'usr');
  if (!resolved || !safeUid) return false;

  const memberRef = doc(db, 'wards', resolved, 'members', safeUid);
  const path = `wards/${resolved}/members/${safeUid}`;
  try {
    await updateDoc(memberRef, {
      isOnline: false,
      firebaseUid: fbUser.uid,
      lastSeen: serverTimestamp(),
      updatedAt: new Date().toISOString(),
    });
    return true;
  } catch (e: any) {
    if (isQuotaExceededError(e)) markQuotaExceeded(e?.message);
    console.warn(`[firebase] markWardMemberOffline(${path}) skipped:`, e);
    return false;
  }
}

export async function saveWardMemberRole(
  wardId: string,
  targetUid: string,
  role: WardMemberRole,
  meta?: {
    displayName?: string;
    position?: string;
    email?: string | null;
    avatarUrl?: string | null;
  }
): Promise<boolean> {
  const fbUser = auth.currentUser;
  if (!isAuthorizedMemberSession(fbUser) || !fbUser) return false;
  const resolved = resolveWardId(wardId);
  if (!resolved || !targetUid) return false;

  const safeUid = normalizeFirestoreDocId(targetUid, 'usr');
  const memberRef = doc(db, 'wards', resolved, 'members', safeUid);
  const path = `wards/${resolved}/members/${safeUid}`;
  const cleanRole: WardMemberRole = role === 'admin' ? 'admin' : 'staff';
  const nowIso = new Date().toISOString();

  try {
    const existingSnap = await getDoc(memberRef).catch(() => null);
    const existingData = existingSnap && existingSnap.exists() ? existingSnap.data() : {};
    const displayName =
      String(meta?.displayName || existingData?.displayName || 'เจ้าหน้าที่วิสัญญี')
        .trim()
        .slice(0, 150) || 'เจ้าหน้าที่วิสัญญี';
    const rawPosition = meta?.position ?? existingData?.position;
    const position =
      typeof rawPosition === 'string' && rawPosition.trim()
        ? rawPosition.trim().slice(0, 150)
        : undefined;
    const rawAvatar =
      meta?.avatarUrl !== undefined ? meta.avatarUrl : existingData?.avatarUrl ?? null;
    const avatarUrl =
      typeof rawAvatar === 'string' && rawAvatar.trim() && rawAvatar.length <= 490000
        ? rawAvatar.trim()
        : null;

    const payload: WardMemberRecord = {
      uid: safeUid,
      wardId: resolved,
      role: cleanRole,
      displayName,
      ...(position ? { position } : {}),
      email: null,
      avatarUrl,
      ...(typeof existingData?.firebaseUid === 'string' ? { firebaseUid: existingData.firebaseUid } : {}),
      authProvider: 'google',
      updatedAt: nowIso,
    };
    await setDoc(memberRef, sanitizeForFirestore(payload), { merge: true });
    return true;
  } catch (e) {
    handleFirestoreError(e, OperationType.WRITE, path);
    return false;
  }
}

export function subscribeWardMemberDoc(
  wardId: string,
  uid: string | null | undefined,
  callback: (member: WardMemberRecord | null) => void
): () => void {
  const resolved = resolveWardId(wardId);
  const safeUid = uid ? normalizeFirestoreDocId(uid, 'usr') : '';
  if (!resolved || !safeUid || !isAuthorizedMemberSession(auth.currentUser)) {
    callback(null);
    return () => {};
  }
  const path = `wards/${resolved}/members/${safeUid}`;
  try {
    return onSnapshot(
      doc(db, 'wards', resolved, 'members', safeUid),
      (snap) => {
        if (!snap.exists()) {
          callback(null);
          return;
        }
        const data = snap.data() as Record<string, any>;
        callback({
          uid: String(data.uid || safeUid),
          wardId: String(data.wardId || resolved),
          role: data.role === 'admin' ? 'admin' : 'staff',
          displayName: typeof data.displayName === 'string' ? data.displayName : undefined,
          position: typeof data.position === 'string' ? data.position : undefined,
          email: typeof data.email === 'string' ? data.email : null,
          avatarUrl: typeof data.avatarUrl === 'string' ? data.avatarUrl : null,
          firebaseUid: typeof data.firebaseUid === 'string' ? data.firebaseUid : undefined,
          authProvider: data.authProvider === 'google' ? 'google' : undefined,
          isOnline: typeof data.isOnline === 'boolean' ? data.isOnline : undefined,
          lastSeen: data.lastSeen ?? data.updatedAt,
          updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : undefined,
        });
      },
      (err) => {
        console.warn(`[firebase] subscribeWardMemberDoc(${path}) warning:`, err);
        callback(null);
      }
    );
  } catch {
    callback(null);
    return () => {};
  }
}

export function subscribeWardMembers(
  wardId: string,
  callback: (members: WardMemberRecord[]) => void
): () => void {
  const resolved = resolveWardId(wardId);
  if (!resolved || !isAuthorizedMemberSession(auth.currentUser)) {
    callback([]);
    return () => {};
  }
  const path = `wards/${resolved}/members`;
  try {
    const q = query(collection(db, 'wards', resolved, 'members'), where('wardId', '==', resolved));
    return onSnapshot(
      q,
      (snap) => {
        const list: WardMemberRecord[] = [];
        snap.forEach((d) => {
          const data = d.data() as Record<string, any>;
          list.push({
            uid: String(data.uid || d.id),
            wardId: String(data.wardId || resolved),
            role: data.role === 'admin' ? 'admin' : 'staff',
            displayName: typeof data.displayName === 'string' ? data.displayName : undefined,
            position: typeof data.position === 'string' ? data.position : undefined,
            email: typeof data.email === 'string' ? data.email : null,
            avatarUrl: typeof data.avatarUrl === 'string' ? data.avatarUrl : null,
            firebaseUid: typeof data.firebaseUid === 'string' ? data.firebaseUid : undefined,
            authProvider: data.authProvider === 'google' ? 'google' : undefined,
            isOnline: typeof data.isOnline === 'boolean' ? data.isOnline : undefined,
            lastSeen: data.lastSeen ?? data.updatedAt,
            updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : undefined,
          });
        });
        list.sort((a, b) =>
          String(a.displayName || a.email || a.uid).localeCompare(
            String(b.displayName || b.email || b.uid),
            'th'
          )
        );
        callback(list);
      },
      (err) => {
        if (auth.currentUser) {
          console.warn(`[firebase] subscribeWardMembers(${path}) warning:`, err);
        }
        callback([]);
      }
    );
  } catch {
    callback([]);
    return () => {};
  }
}

// --- CLOUD STORAGE & FIRESTORE BYTE USAGE SCANNERS ---

export interface FirebaseStorageUsageResult {
  usedBytes: number;
  fileCount: number;
  mode?: 'bucket' | 'inline';
  bucketAvailable?: boolean;
  error?: string;
}

export async function fetchFirebaseStorageUsage(): Promise<FirebaseStorageUsageResult> {
  return {
    usedBytes: 0,
    fileCount: 0,
    mode: 'inline',
    bucketAvailable: false,
  };
}

export interface FirestoreUsageClientResult {
  usedBytes: number;
  docCount: number;
  embeddedMediaBytes: number;
  embeddedMediaCount: number;
  error?: string;
}

/**
 * Measures real UTF-8 byte size and embedded media across the active Shared Ward Workspace
 * (works without Google sign-in!) plus any legacy collections if signed in.
 */
export async function measureFirestoreUsageClient(
  extraWardIds: string[] = []
): Promise<FirestoreUsageClientResult> {
  const encoder = new TextEncoder();
  const calcDocBytes = (docPath: string, data: Record<string, any>) => {
    const jsonBytes = encoder.encode(JSON.stringify(data || {})).length;
    const pathBytes = encoder.encode(docPath).length;
    return jsonBytes + pathBytes + 32;
  };
  const countMediaInDoc = (data: Record<string, any>): { count: number; bytes: number } => {
    let count = 0;
    let bytes = 0;
    for (const field of ['img', 'avatar', 'signature']) {
      const val = data?.[field];
      if (typeof val === 'string') {
        const trimmed = val.trim();
        if (
          trimmed.startsWith('data:image/') ||
          trimmed.startsWith('http://') ||
          trimmed.startsWith('https://')
        ) {
          count += 1;
          bytes += encoder.encode(trimmed).length;
        }
      }
    }
    return { count, bytes };
  };

  let usedBytes = 0;
  let docCount = 0;
  let embeddedMediaBytes = 0;
  let embeddedMediaCount = 0;
  const wardIds = new Set<string>([
    DEFAULT_WARD_ID,
    getActiveWardIdFromStorage(),
    ...extraWardIds.map((w) => resolveWardId(w)),
  ]);

  try {
    const subCollections = [
      'drugs',
      'equipment',
      'inspection_records',
      'restock_requisitions',
      'audit_logs',
      'admin_config',
      'trash',
      'ai_memory',
    ];
    for (const wardId of wardIds) {
      try {
        const wardSnap = await getDoc(doc(db, 'wards', wardId));
        if (wardSnap.exists()) {
          docCount += 1;
          const data = wardSnap.data() || {};
          usedBytes += calcDocBytes(wardSnap.ref.path, data);
          const media = countMediaInDoc(data);
          embeddedMediaCount += media.count;
          embeddedMediaBytes += media.bytes;
        }
      } catch {
        // Ignore missing ward doc
      }

      await Promise.all(
        subCollections.map(async (subName) => {
          try {
            const subSnap = await getDocs(
              query(collection(db, 'wards', wardId, subName), where('wardId', '==', wardId))
            );
            subSnap.forEach((docSnap) => {
              docCount += 1;
              const data = docSnap.data() || {};
              usedBytes += calcDocBytes(docSnap.ref.path, data);
              const media = countMediaInDoc(data);
              embeddedMediaCount += media.count;
              embeddedMediaBytes += media.bytes;
            });
          } catch {
            // Skip inaccessible subcollection
          }
        })
      );
    }

    return { usedBytes, docCount, embeddedMediaBytes, embeddedMediaCount };
  } catch (err: any) {
    return {
      usedBytes: 0,
      docCount: 0,
      embeddedMediaBytes: 0,
      embeddedMediaCount: 0,
      error: err?.message || 'ไม่สามารถคำนวณขนาดข้อมูล Firestore ได้',
    };
  }
}
