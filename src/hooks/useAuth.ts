import { useEffect, useState, useCallback, useRef } from 'react';
import {
  onAuthStateChanged,
  signInAnonymously,
  type User as FirebaseAuthUser,
} from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import {
  auth,
  db,
  signInWithGooglePopup,
  signInWithLineAndFirebase,
  signOutFirebase,
  saveUserToFirebase,
  fetchUserProfileFromFirebase,
  markWardMemberOffline,
  getStoredLineProfile,
  clearStoredLineProfile,
  resolveCanonicalUid,
  isAuthorizedMemberSession,
  type FirestoreUserProfileResult,
  type LineProfilePayload,
} from '../services/firebase';
import { clearCachedApiSessionToken } from '../services/api';
import { STORAGE_KEYS, setStored } from '../services/storage';
import {
  ACTIVE_SESSION_UID_KEY,
  DEFAULT_WARD_ID,
  clearGlobalProfileAndWardLeaks,
  getActiveWardIdFromStorage,
  getCachedUserProfileForUid,
  getKnownWardsForUid,
  getLastWorkspaceForUid,
  isPersonalScopeId,
  makePersonalScopeId,
  resolveWardId,
  saveActiveWardIdToStorage,
  saveCachedUserProfileForUid,
  saveKnownWardsForUid,
  saveLastWorkspaceForUid,
} from '../utils/wardUtils';
import type { User, WardChannel } from '../types';

const BOOTSTRAPPED_ADMIN_EMAIL = 'time165311@gmail.com';

export const ADMIN_UNLOCKED_KEY = 'isAdminUnlocked';

export function clearOperatorAuthStorage(): void {
  clearGlobalProfileAndWardLeaks();
}

function hasConfirmedWorkspace(uid?: string | null): boolean {
  if (typeof window === 'undefined' || !uid) return false;
  try {
    if (localStorage.getItem(ACTIVE_SESSION_UID_KEY) !== uid) return false;
    return Boolean(getLastWorkspaceForUid(uid) || getActiveWardIdFromStorage());
  } catch {
    return false;
  }
}

function buildUserFromProfileSource(params: {
  fbUser: FirebaseAuthUser;
  canonicalUid?: string;
  lineProfile?: LineProfilePayload | null;
  isAdmin: boolean;
  fsProfile: FirestoreUserProfileResult | null;
  cachedProfile: User | null;
  overrideName?: string;
  overridePosition?: string;
  joinedWardsOverride?: WardChannel[];
}): User {
  const {
    fbUser,
    canonicalUid,
    lineProfile,
    isAdmin,
    fsProfile,
    cachedProfile,
    overrideName,
    overridePosition,
    joinedWardsOverride,
  } = params;
  const nowIso = new Date().toISOString();
  const hasFirestoreRecord = Boolean(fsProfile?.exists);
  const isLineSession = Boolean(fbUser.isAnonymous && lineProfile?.userId);
  const resolvedUid = canonicalUid || (isLineSession ? lineProfile!.userId : fbUser.uid);

  const fallbackAccountName = isLineSession
    ? lineProfile?.displayName || 'เจ้าหน้าที่วิสัญญี'
    : fbUser.displayName || fbUser.email?.split('@')[0] || 'เจ้าหน้าที่วิสัญญี';

  const resolvedName =
    (overrideName && overrideName.trim()) ||
    (hasFirestoreRecord ? fsProfile?.displayName : undefined) ||
    cachedProfile?.displayName ||
    cachedProfile?.name ||
    fallbackAccountName;

  const defaultPos = isAdmin ? 'หัวหน้าพยาบาลวิสัญญี' : 'พยาบาลวิสัญญี';
  const resolvedPosition =
    (overridePosition && overridePosition.trim()) ||
    (hasFirestoreRecord ? fsProfile?.position : undefined) ||
    cachedProfile?.position ||
    defaultPos;

  const resolvedAvatar: string | null = hasFirestoreRecord
    ? fsProfile?.avatarUrl ?? null
    : cachedProfile
    ? cachedProfile.avatarUrl ?? cachedProfile.avatar ?? null
    : lineProfile?.pictureUrl || fbUser.photoURL || null;

  const resolvedSignature: string | null = hasFirestoreRecord
    ? fsProfile?.signatureDataUrl ?? null
    : cachedProfile
    ? cachedProfile.signatureDataUrl ?? cachedProfile.signature ?? null
    : null;

  const resolvedWards: WardChannel[] =
    joinedWardsOverride ??
    (hasFirestoreRecord
      ? fsProfile?.joinedWards || []
      : cachedProfile?.joinedWards || []);

  return {
    id: resolvedUid,
    uid: resolvedUid,
    ...(isLineSession ? { lineUserId: lineProfile?.userId } : {}),
    firebaseUid: fbUser.uid,
    authProvider: isLineSession ? 'line' : 'google',
    email: isLineSession ? undefined : fbUser.email || undefined,
    username: isLineSession ? resolvedUid : (fbUser.email || resolvedUid).split('@')[0],
    name: resolvedName,
    displayName: resolvedName,
    role: !isLineSession && (isAdmin || fsProfile?.role === 'admin') ? 'admin' : 'user',
    position: resolvedPosition,
    avatar: resolvedAvatar || undefined,
    avatarUrl: resolvedAvatar,
    ...(isLineSession && (lineProfile?.pictureUrl || resolvedAvatar)
      ? { pictureUrl: lineProfile?.pictureUrl || resolvedAvatar || undefined }
      : {}),
    signature: resolvedSignature || undefined,
    signatureDataUrl: resolvedSignature,
    joinedWards: resolvedWards,
    ringColor: fsProfile?.ringColor || cachedProfile?.ringColor,
    active: true,
    must: false,
    created:
      fsProfile?.created ||
      cachedProfile?.created ||
      fbUser.metadata?.creationTime ||
      nowIso,
    last: nowIso,
  };
}

export interface AdminPasscodeActionResult {
  ok: boolean;
  error?: string;
  message?: string;
  retryAfterSec?: number;
}

export interface ConfirmWorkspaceParams {
  name: string;
  position: string;
  mode: 'ward' | 'personal';
  wardCode: string;
}

export interface UseAuthResult {
  firebaseUser: FirebaseAuthUser | null;
  lineProfile: LineProfilePayload | null;
  firestoreProfile: FirestoreUserProfileResult | null;
  authReady: boolean;
  workspaceConfirmed: boolean;
  isAuthenticated: boolean;
  isAdmin: boolean;
  isSuperAdminUnlocked: boolean;
  hasAdminAccess: boolean;
  superAdminToken: string | null;
  adminPasscodeConfigured: boolean | null;
  authLoading: boolean;
  authError: string | null;
  confirmWorkspaceSetup: (params: ConfirmWorkspaceParams) => User | null;
  loginAsOperator: (params: { name: string; position: string; wardCode?: string }) => User;
  loginAsAdminWithPasscode: (params: {
    passcode: string;
    operatorName?: string;
    isFirstSetup?: boolean;
  }) => Promise<AdminPasscodeActionResult & { user?: User }>;
  signInWithGoogle: () => Promise<FirebaseAuthUser | null>;
  signInWithLine: (profile: LineProfilePayload) => Promise<FirebaseAuthUser | null>;
  signOut: () => Promise<void>;
  fetchAdminPasscodeStatus: () => Promise<boolean | null>;
  setupMasterPasscode: (passcode: string) => Promise<AdminPasscodeActionResult>;
  verifyMasterPasscode: (passcode: string) => Promise<AdminPasscodeActionResult>;
  changeMasterPasscode: (
    newPasscode: string,
    currentPasscode?: string
  ) => Promise<AdminPasscodeActionResult>;
  lockSuperAdmin: () => void;
}

export function useAuth(
  onUserSynced?: (user: User) => void
): UseAuthResult {
  const onUserSyncedRef = useRef(onUserSynced);
  onUserSyncedRef.current = onUserSynced;

  const [lineProfile, setLineProfile] = useState<LineProfilePayload | null>(() =>
    getStoredLineProfile()
  );
  const [firebaseUser, setFirebaseUser] = useState<FirebaseAuthUser | null>(() =>
    isAuthorizedMemberSession(auth.currentUser) ? auth.currentUser : null
  );
  const [firestoreProfile, setFirestoreProfile] = useState<FirestoreUserProfileResult | null>(null);
  const firestoreProfileRef = useRef<FirestoreUserProfileResult | null>(null);

  const initialCanonicalUid = isAuthorizedMemberSession(auth.currentUser)
    ? resolveCanonicalUid(auth.currentUser?.uid) || null
    : null;
  const lastUidRef = useRef<string | null>(initialCanonicalUid);
  const isSigningOutRef = useRef<boolean>(false);
  const restoringLineRef = useRef<boolean>(false);

  const [authReady, setAuthReady] = useState<boolean>(() =>
    Boolean(isAuthorizedMemberSession(auth.currentUser))
  );
  const [workspaceConfirmed, setWorkspaceConfirmed] = useState<boolean>(() =>
    hasConfirmedWorkspace(initialCanonicalUid)
  );
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [authLoading, setAuthLoading] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const isAuthenticated = Boolean(
    firebaseUser &&
      workspaceConfirmed &&
      (!firebaseUser.isAnonymous || Boolean(lineProfile?.userId))
  );

  // Super Admin passcode unlock state (token stays strictly in memory; isAdminUnlocked flag cleared on logout)
  const [isSuperAdminUnlocked, setIsSuperAdminUnlocked] = useState<boolean>(() => {
    try {
      return typeof window !== 'undefined' && localStorage.getItem(ADMIN_UNLOCKED_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [superAdminToken, setSuperAdminToken] = useState<string | null>(null);
  const [superAdminExpiresAt, setSuperAdminExpiresAt] = useState<number | null>(null);
  const [adminPasscodeConfigured, setAdminPasscodeConfigured] = useState<boolean | null>(null);

  // Clean up any legacy shared/global localStorage keys that could leak another account's data
  useEffect(() => {
    try {
      if (typeof window !== 'undefined') {
        localStorage.removeItem('super_admin_token');
        sessionStorage.removeItem('super_admin_token');
        localStorage.removeItem('user_signature_default');
        localStorage.removeItem('user_display_name');
        localStorage.removeItem('user_display_position');
        localStorage.removeItem('user_name_default');
        localStorage.removeItem('user_position_default');
        localStorage.removeItem('operatorName');
        localStorage.removeItem('operatorRole');
      }
    } catch {
      // Ignore storage access errors
    }
  }, []);

  // Auto-lock once server-issued expiry passes
  useEffect(() => {
    if (!isSuperAdminUnlocked || !superAdminExpiresAt) return;
    const msLeft = superAdminExpiresAt - Date.now();
    if (msLeft <= 0) {
      setIsSuperAdminUnlocked(false);
      setSuperAdminToken(null);
      setSuperAdminExpiresAt(null);
      try {
        localStorage.removeItem(ADMIN_UNLOCKED_KEY);
      } catch {}
      return;
    }
    const timer = window.setTimeout(() => {
      setIsSuperAdminUnlocked(false);
      setSuperAdminToken(null);
      setSuperAdminExpiresAt(null);
      try {
        localStorage.removeItem(ADMIN_UNLOCKED_KEY);
      } catch {}
    }, msLeft);
    return () => window.clearTimeout(timer);
  }, [isSuperAdminUnlocked, superAdminExpiresAt]);

  useEffect(() => {
    const safetyTimer = window.setTimeout(() => {
      setAuthReady(true);
    }, 1800);

    const unsubscribe = onAuthStateChanged(
      auth,
      async (fbUser) => {
        window.clearTimeout(safetyTimer);
        clearCachedApiSessionToken();

        const storedLine = getStoredLineProfile();

        if (!fbUser) {
          if (storedLine?.userId && !isSigningOutRef.current && !restoringLineRef.current) {
            restoringLineRef.current = true;
            try {
              await signInAnonymously(auth);
              return;
            } catch (err: any) {
              const code = String(err?.code || '');
              clearStoredLineProfile();
              setLineProfile(null);
              if (
                code === 'auth/operation-not-allowed' ||
                code === 'auth/admin-restricted-operation'
              ) {
                setAuthError(
                  'กรุณาเปิดใช้งาน Anonymous Auth ใน Firebase Console -> Authentication -> Sign-in method ก่อนใช้งาน LINE Login'
                );
              }
            } finally {
              restoringLineRef.current = false;
            }
          }

          lastUidRef.current = null;
          setLineProfile(null);
          setFirebaseUser(null);
          firestoreProfileRef.current = null;
          setFirestoreProfile(null);
          setIsAdmin(false);
          setWorkspaceConfirmed(false);
          clearGlobalProfileAndWardLeaks();
          setAuthReady(true);
          return;
        }

        const isLineSession = Boolean(fbUser.isAnonymous && storedLine?.userId);
        if (fbUser.isAnonymous && !isLineSession) {
          lastUidRef.current = null;
          setLineProfile(null);
          setFirebaseUser(null);
          firestoreProfileRef.current = null;
          setFirestoreProfile(null);
          setIsAdmin(false);
          setWorkspaceConfirmed(false);
          setAuthReady(true);
          void signOutFirebase().catch(() => {});
          return;
        }

        const canonicalUid = isLineSession ? storedLine!.userId : fbUser.uid;
        if (lastUidRef.current && lastUidRef.current !== canonicalUid) {
          clearGlobalProfileAndWardLeaks();
        }
        lastUidRef.current = canonicalUid;
        setLineProfile(isLineSession ? storedLine : null);
        setFirebaseUser(fbUser);

        const emailLower = (fbUser.email || '').toLowerCase().trim();
        let resolvedAdmin =
          !isLineSession &&
          emailLower === BOOTSTRAPPED_ADMIN_EMAIL &&
          Boolean(fbUser.emailVerified);

        const [adminDocResult, fsProfile] = await Promise.all([
          isLineSession || resolvedAdmin
            ? Promise.resolve(resolvedAdmin)
            : getDoc(doc(db, 'admins', canonicalUid))
                .then((snap) => snap.exists())
                .catch(() => false),
          fetchUserProfileFromFirebase(canonicalUid),
        ]);

        resolvedAdmin = isLineSession ? false : resolvedAdmin || adminDocResult;
        setIsAdmin(resolvedAdmin);

        firestoreProfileRef.current = fsProfile;
        setFirestoreProfile(fsProfile);

        const cachedProfile = getCachedUserProfileForUid(canonicalUid);
        const cleanUser = buildUserFromProfileSource({
          fbUser,
          canonicalUid,
          lineProfile: isLineSession ? storedLine : null,
          isAdmin: resolvedAdmin,
          fsProfile,
          cachedProfile,
        });

        // Sync UID-isolated ward list & cached profile strictly under this canonical UID
        const resolvedWards = cleanUser.joinedWards || [];
        saveKnownWardsForUid(canonicalUid, resolvedWards);
        saveCachedUserProfileForUid(canonicalUid, cleanUser);

        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('uid_wards_updated', {
              detail: { uid: canonicalUid, wards: resolvedWards },
            })
          );
        }

        const confirmed = hasConfirmedWorkspace(canonicalUid);
        setWorkspaceConfirmed(confirmed);

        if (confirmed) {
          setStored(STORAGE_KEYS.SESSION, cleanUser);
          onUserSyncedRef.current?.(cleanUser);
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('user_profile_updated', { detail: cleanUser }));
            window.dispatchEvent(new CustomEvent('user_avatar_ring_updated'));
          }
        }

        setAuthReady(true);
      },
      (err) => {
        window.clearTimeout(safetyTimer);
        console.warn('Auth state listener warning:', err);
        setAuthReady(true);
      }
    );

    return () => {
      window.clearTimeout(safetyTimer);
      unsubscribe();
    };
  }, []);

  const fetchAdminPasscodeStatus = useCallback(async (): Promise<boolean | null> => {
    try {
      const res = await fetch('/api/admin/status');
      const data = await res.json();
      if (res.ok && typeof data?.configured === 'boolean') {
        setAdminPasscodeConfigured(data.configured);
        return data.configured;
      }
    } catch {
      // Ignore transient network errors
    }
    return null;
  }, []);

  const setupMasterPasscode = useCallback(async (passcode: string): Promise<AdminPasscodeActionResult> => {
    try {
      const res = await fetch('/api/admin/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: passcode.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success || !data?.token) {
        return {
          ok: false,
          error: data?.error || 'SETUP_FAILED',
          message: data?.message || 'ตั้งรหัสผ่าน Master 6 หลักไม่สำเร็จ',
        };
      }
      setAdminPasscodeConfigured(true);
      setSuperAdminToken(data.token);
      setSuperAdminExpiresAt(typeof data.expiresAt === 'number' ? data.expiresAt : Date.now() + 3600_000);
      setIsSuperAdminUnlocked(true);
      try {
        localStorage.setItem(ADMIN_UNLOCKED_KEY, 'true');
      } catch {}
      return { ok: true, message: data.message };
    } catch (err: any) {
      return {
        ok: false,
        error: 'NETWORK_ERROR',
        message: err?.message || 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้',
      };
    }
  }, []);

  const verifyMasterPasscode = useCallback(async (passcode: string): Promise<AdminPasscodeActionResult> => {
    try {
      const res = await fetch('/api/admin/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: passcode.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success || !data?.token) {
        return {
          ok: false,
          error: data?.error || 'VERIFY_FAILED',
          retryAfterSec: typeof data?.retryAfterSec === 'number' ? data.retryAfterSec : undefined,
          message: data?.message || 'รหัสผ่าน 6 หลักไม่ถูกต้อง',
        };
      }
      setAdminPasscodeConfigured(true);
      setSuperAdminToken(data.token);
      setSuperAdminExpiresAt(typeof data.expiresAt === 'number' ? data.expiresAt : Date.now() + 3600_000);
      setIsSuperAdminUnlocked(true);
      try {
        localStorage.setItem(ADMIN_UNLOCKED_KEY, 'true');
      } catch {}
      return { ok: true };
    } catch (err: any) {
      return {
        ok: false,
        error: 'NETWORK_ERROR',
        message: err?.message || 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้',
      };
    }
  }, []);

  const changeMasterPasscode = useCallback(
    async (newPasscode: string, currentPasscode?: string): Promise<AdminPasscodeActionResult> => {
      try {
        const sendChangeRequest = async (bearerToken: string) => {
          const response = await fetch('/api/admin/change-passcode', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${bearerToken}`,
            },
            body: JSON.stringify({
              newPasscode: newPasscode.trim(),
              ...(currentPasscode ? { currentPasscode: currentPasscode.trim() } : {}),
            }),
          });
          const json = await response.json();
          return { response, json };
        };

        let bearer = superAdminToken;
        if (!bearer && firebaseUser) {
          bearer = await firebaseUser.getIdToken();
        }
        if (!bearer) {
          return {
            ok: false,
            error: 'UNAUTHORIZED',
            message: 'กรุณาปลดล็อกสิทธิ์ผู้ดูแลระบบด้วยรหัส 6 หลักก่อนเปลี่ยนรหัส',
          };
        }

        let { response: res, json: data } = await sendChangeRequest(bearer);

        // If stale superAdminToken got 401 and user is signed in with Google Owner, retry with fresh ID token
        if (res.status === 401 && data?.error === 'SUPER_ADMIN_UNAUTHORIZED' && firebaseUser && bearer === superAdminToken) {
          const freshIdToken = await firebaseUser.getIdToken(true).catch(() => '');
          if (freshIdToken) {
            const retried = await sendChangeRequest(freshIdToken);
            res = retried.response;
            data = retried.json;
          }
        }

        if (!res.ok || !data?.success) {
          if (res.status === 401 && data?.error === 'SUPER_ADMIN_UNAUTHORIZED') {
            setIsSuperAdminUnlocked(false);
            setSuperAdminToken(null);
            setSuperAdminExpiresAt(null);
          }
          return {
            ok: false,
            error: data?.error || 'CHANGE_FAILED',
            message: data?.message || 'เปลี่ยนรหัสผ่านไม่สำเร็จ',
          };
        }
        setAdminPasscodeConfigured(true);
        if (data.token) {
          setSuperAdminToken(data.token);
          setSuperAdminExpiresAt(
            typeof data.expiresAt === 'number' ? data.expiresAt : Date.now() + 3600_000
          );
          setIsSuperAdminUnlocked(true);
        }
        return { ok: true, message: data.message };
      } catch (err: any) {
        return {
          ok: false,
          error: 'NETWORK_ERROR',
          message: err?.message || 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้',
        };
      }
    },
    [superAdminToken, firebaseUser]
  );

  const lockSuperAdmin = useCallback(() => {
    setIsSuperAdminUnlocked(false);
    setSuperAdminToken(null);
    setSuperAdminExpiresAt(null);
    try {
      if (typeof window !== 'undefined') {
        localStorage.removeItem(ADMIN_UNLOCKED_KEY);
      }
    } catch {}
  }, []);

  const confirmWorkspaceSetup = useCallback(
    ({ name, position, mode, wardCode }: ConfirmWorkspaceParams): User | null => {
      const fbUser = auth.currentUser || firebaseUser;
      const storedLine = getStoredLineProfile() || lineProfile;
      const isLineSession = Boolean(fbUser?.isAnonymous && storedLine?.userId);
      const canonicalUid = fbUser
        ? isLineSession
          ? storedLine!.userId
          : fbUser.isAnonymous
          ? ''
          : fbUser.uid
        : '';

      if (!fbUser || !canonicalUid) {
        setAuthError('กรุณาเข้าสู่ระบบด้วยบัญชี LINE หรือ Google ก่อนเลือกห้องปฏิบัติงาน');
        return null;
      }

      setAuthError(null);
      const nowIso = new Date().toISOString();
      const fsProfile = firestoreProfileRef.current;
      const cachedProfile = getCachedUserProfileForUid(canonicalUid);
      const hasFirestoreRecord = Boolean(fsProfile?.exists);

      const scopeId =
        mode === 'personal'
          ? makePersonalScopeId(canonicalUid)
          : resolveWardId(wardCode) || DEFAULT_WARD_ID;

      const label = mode === 'personal' ? 'พื้นที่ส่วนตัว (Personal)' : scopeId;

      try {
        localStorage.setItem(ACTIVE_SESSION_UID_KEY, canonicalUid);
      } catch {
        // Ignore storage errors
      }

      saveActiveWardIdToStorage(scopeId);
      saveLastWorkspaceForUid(canonicalUid, {
        mode,
        scopeId,
        ...(mode === 'ward' ? { wardCode: scopeId } : {}),
        label,
        updatedAt: nowIso,
      });

      const baseWards = hasFirestoreRecord
        ? fsProfile?.joinedWards || []
        : getKnownWardsForUid(canonicalUid);
      let updatedWards: WardChannel[] = [...baseWards];

      if (mode === 'ward' && !isPersonalScopeId(scopeId)) {
        if (!updatedWards.some((w) => resolveWardId(w.id) === scopeId)) {
          updatedWards.push({
            id: scopeId,
            name:
              scopeId === DEFAULT_WARD_ID
                ? 'ห้องวิสัญญี (ANES-MASTER)'
                : `ห้องวอร์ด ${scopeId}`,
            isDefault: scopeId === DEFAULT_WARD_ID,
            createdAt: nowIso,
          });
        }
      }
      saveKnownWardsForUid(canonicalUid, updatedWards);

      // Preserve Firestore saved name/position if Step 2 submitted unaltered provider defaults
      const trimmedInputName = name.trim();
      const trimmedInputPos = position.trim();
      const accountDefaultName = (
        (isLineSession ? storedLine?.displayName : fbUser.displayName) ||
        fbUser.email?.split('@')[0] ||
        ''
      ).trim();
      const effectiveName =
        hasFirestoreRecord &&
        fsProfile?.displayName &&
        (!trimmedInputName || trimmedInputName === accountDefaultName)
          ? fsProfile.displayName
          : trimmedInputName || fsProfile?.displayName || accountDefaultName || 'เจ้าหน้าที่วิสัญญี';

      const defaultPos = !isLineSession && isAdmin ? 'หัวหน้าพยาบาลวิสัญญี' : 'พยาบาลวิสัญญี';
      const effectivePos =
        hasFirestoreRecord &&
        fsProfile?.position &&
        (!trimmedInputPos || trimmedInputPos === 'พยาบาลวิสัญญี')
          ? fsProfile.position
          : trimmedInputPos || fsProfile?.position || defaultPos;

      const cleanUser = buildUserFromProfileSource({
        fbUser,
        canonicalUid,
        lineProfile: isLineSession ? storedLine : null,
        isAdmin: isLineSession ? false : isAdmin,
        fsProfile,
        cachedProfile,
        overrideName: effectiveName,
        overridePosition: effectivePos,
        joinedWardsOverride: updatedWards,
      });

      firestoreProfileRef.current = {
        exists: true,
        displayName: cleanUser.displayName,
        position: cleanUser.position,
        role: cleanUser.role,
        avatarUrl: cleanUser.avatarUrl ?? null,
        signatureDataUrl: cleanUser.signatureDataUrl ?? null,
        joinedWards: updatedWards,
        ringColor: cleanUser.ringColor,
        lineUserId: cleanUser.lineUserId,
        pictureUrl: cleanUser.pictureUrl,
        firebaseUid: fbUser.uid,
        authProvider: cleanUser.authProvider,
        created: cleanUser.created,
        last: cleanUser.last,
      };
      setFirestoreProfile(firestoreProfileRef.current);

      saveCachedUserProfileForUid(canonicalUid, cleanUser);
      setStored(STORAGE_KEYS.SESSION, cleanUser);
      setWorkspaceConfirmed(true);

      void saveUserToFirebase(cleanUser, { joinedWards: updatedWards }).catch((err) =>
        console.warn('Firebase user profile sync:', err)
      );

      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('uid_wards_updated', {
            detail: { uid: canonicalUid, wards: updatedWards },
          })
        );
        window.dispatchEvent(new CustomEvent('user_profile_updated', { detail: cleanUser }));
        window.dispatchEvent(new CustomEvent('user_avatar_ring_updated'));
      }

      onUserSyncedRef.current?.(cleanUser);
      return cleanUser;
    },
    [firebaseUser, isAdmin, lineProfile]
  );

  const loginAsOperator = useCallback(
    ({ name, position, wardCode }: { name: string; position: string; wardCode?: string }): User => {
      const confirmed = confirmWorkspaceSetup({
        name,
        position,
        mode: 'ward',
        wardCode: wardCode || DEFAULT_WARD_ID,
      });
      if (confirmed) return confirmed;

      const cleanName = name.trim() || 'เจ้าหน้าที่วิสัญญี';
      const cleanPosition = position.trim() || 'พยาบาลวิสัญญี';
      const nowIso = new Date().toISOString();
      return {
        id: `op_${Date.now()}`,
        username: 'staff',
        name: cleanName,
        displayName: cleanName,
        role: 'user',
        position: cleanPosition,
        active: true,
        must: false,
        created: nowIso,
        last: nowIso,
      };
    },
    [confirmWorkspaceSetup]
  );

  const loginAsAdminWithPasscode = useCallback(
    async ({
      passcode,
      operatorName,
      isFirstSetup = false,
    }: {
      passcode: string;
      operatorName?: string;
      isFirstSetup?: boolean;
    }): Promise<AdminPasscodeActionResult & { user?: User }> => {
      setAuthError(null);
      const res = isFirstSetup
        ? await setupMasterPasscode(passcode)
        : await verifyMasterPasscode(passcode);

      if (!res.ok) {
        return res;
      }

      const cleanName = (operatorName || '').trim() || 'ผู้ดูแลระบบ (Admin)';
      const cleanPosition = 'ผู้ดูแลระบบ (Admin)';
      const nowIso = new Date().toISOString();
      const canonicalUid = resolveCanonicalUid(firebaseUser?.uid) || undefined;

      const adminUser: User = {
        id: canonicalUid || `op_admin_${Date.now()}`,
        uid: canonicalUid,
        email: firebaseUser?.isAnonymous ? undefined : firebaseUser?.email || undefined,
        username: 'admin',
        name: cleanName,
        displayName: cleanName,
        role: 'admin',
        position: cleanPosition,
        avatar: lineProfile?.pictureUrl || firebaseUser?.photoURL || undefined,
        avatarUrl: lineProfile?.pictureUrl || firebaseUser?.photoURL || null,
        active: true,
        must: false,
        created: nowIso,
        last: nowIso,
      };

      setStored(STORAGE_KEYS.SESSION, adminUser);
      onUserSyncedRef.current?.(adminUser);
      return { ...res, user: adminUser };
    },
    [firebaseUser, lineProfile?.pictureUrl, setupMasterPasscode, verifyMasterPasscode]
  );

  const signInWithGoogle = useCallback(async (): Promise<FirebaseAuthUser | null> => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      clearStoredLineProfile();
      setLineProfile(null);
      clearGlobalProfileAndWardLeaks();
      const fbUser = await signInWithGooglePopup();
      clearCachedApiSessionToken();
      lastUidRef.current = fbUser.uid;
      setFirebaseUser(fbUser);

      const emailLower = (fbUser.email || '').toLowerCase().trim();
      let resolvedAdmin = emailLower === BOOTSTRAPPED_ADMIN_EMAIL && Boolean(fbUser.emailVerified);

      const [adminDocResult, fsProfile] = await Promise.all([
        resolvedAdmin
          ? Promise.resolve(true)
          : getDoc(doc(db, 'admins', fbUser.uid))
              .then((snap) => snap.exists())
              .catch(() => false),
        fetchUserProfileFromFirebase(fbUser.uid),
      ]);

      resolvedAdmin = resolvedAdmin || adminDocResult;
      setIsAdmin(resolvedAdmin);

      firestoreProfileRef.current = fsProfile;
      setFirestoreProfile(fsProfile);

      if (fsProfile?.exists) {
        const cachedProfile = getCachedUserProfileForUid(fbUser.uid);
        const restoredUser = buildUserFromProfileSource({
          fbUser,
          canonicalUid: fbUser.uid,
          lineProfile: null,
          isAdmin: resolvedAdmin,
          fsProfile,
          cachedProfile,
        });
        saveKnownWardsForUid(fbUser.uid, restoredUser.joinedWards || []);
        saveCachedUserProfileForUid(fbUser.uid, restoredUser);
      }

      const alreadyConfirmed = hasConfirmedWorkspace(fbUser.uid);
      setWorkspaceConfirmed(alreadyConfirmed);
      setAuthReady(true);
      return fbUser;
    } catch (err: any) {
      const msg =
        err?.code === 'auth/popup-closed-by-user'
          ? 'ยกเลิกการเข้าสู่ระบบด้วย Google แล้ว'
          : err?.code === 'auth/popup-blocked'
          ? 'เบราว์เซอร์บล็อกหน้าต่างเข้าสู่ระบบ Google กรุณาอนุญาตป๊อปอัปแล้วลองใหม่'
          : err?.message || 'ไม่สามารถเข้าสู่ระบบด้วย Google ได้ กรุณาลองใหม่อีกครั้ง';
      setAuthError(msg);
      return null;
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const signInWithLine = useCallback(
    async (profile: LineProfilePayload): Promise<FirebaseAuthUser | null> => {
      setAuthLoading(true);
      setAuthError(null);
      try {
        clearGlobalProfileAndWardLeaks();
        const { fbUser, lineProfile: savedLine } = await signInWithLineAndFirebase(profile);
        clearCachedApiSessionToken();

        const canonicalUid = savedLine.userId;
        lastUidRef.current = canonicalUid;
        setLineProfile(savedLine);
        setFirebaseUser(fbUser);
        setIsAdmin(false);

        const fsProfile = await fetchUserProfileFromFirebase(canonicalUid);
        firestoreProfileRef.current = fsProfile;
        setFirestoreProfile(fsProfile);

        const cachedProfile = getCachedUserProfileForUid(canonicalUid);
        const restoredUser = buildUserFromProfileSource({
          fbUser,
          canonicalUid,
          lineProfile: savedLine,
          isAdmin: false,
          fsProfile,
          cachedProfile,
        });
        saveKnownWardsForUid(canonicalUid, restoredUser.joinedWards || []);
        saveCachedUserProfileForUid(canonicalUid, restoredUser);

        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('line_auth_updated', { detail: savedLine })
          );
          window.dispatchEvent(
            new CustomEvent('uid_wards_updated', {
              detail: { uid: canonicalUid, wards: restoredUser.joinedWards || [] },
            })
          );
        }

        const alreadyConfirmed = hasConfirmedWorkspace(canonicalUid);
        setWorkspaceConfirmed(alreadyConfirmed);
        if (alreadyConfirmed) {
          setStored(STORAGE_KEYS.SESSION, restoredUser);
          onUserSyncedRef.current?.(restoredUser);
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('user_profile_updated', { detail: restoredUser }));
            window.dispatchEvent(new CustomEvent('user_avatar_ring_updated'));
          }
        }
        setAuthReady(true);
        return fbUser;
      } catch (err: any) {
        clearStoredLineProfile();
        setLineProfile(null);
        const code = String(err?.code || '');
        const msg =
          code === 'auth/operation-not-allowed' || code === 'auth/admin-restricted-operation'
            ? 'กรุณาเปิดใช้งาน Anonymous Auth ใน Firebase Console -> Authentication -> Sign-in method ก่อนใช้งาน LINE Login'
            : err?.message || 'ไม่สามารถเข้าสู่ระบบด้วย LINE ได้ กรุณาลองใหม่อีกครั้ง';
        setAuthError(msg);
        return null;
      } finally {
        setAuthLoading(false);
      }
    },
    []
  );

  const signOut = useCallback(async () => {
    isSigningOutRef.current = true;
    setAuthLoading(true);
    setAuthError(null);
    const activeWardId = resolveWardId(getActiveWardIdFromStorage());
    const currentUid = resolveCanonicalUid(auth.currentUser?.uid) || lastUidRef.current;
    if (activeWardId && currentUid && isAuthorizedMemberSession(auth.currentUser)) {
      await Promise.race([
        markWardMemberOffline(activeWardId, currentUid),
        new Promise((resolve) => setTimeout(resolve, 700)),
      ]).catch(() => {});
    }
    lastUidRef.current = null;
    firestoreProfileRef.current = null;
    setFirestoreProfile(null);
    clearStoredLineProfile();
    setLineProfile(null);
    clearOperatorAuthStorage();
    clearCachedApiSessionToken();
    lockSuperAdmin();
    setWorkspaceConfirmed(false);
    setIsAdmin(false);
    setFirebaseUser(null);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('uid_wards_updated', { detail: { uid: null, wards: [] } })
      );
      window.dispatchEvent(new CustomEvent('user_profile_updated', { detail: null }));
    }
    try {
      void fetch('/api/auth/line/logout', { method: 'POST', credentials: 'include' }).catch(
        () => {}
      );
      if (auth.currentUser) {
        await signOutFirebase();
      }
    } catch (err: any) {
      setAuthError(err?.message || 'ออกจากระบบไม่สำเร็จ');
    } finally {
      isSigningOutRef.current = false;
      setAuthLoading(false);
    }
  }, [lockSuperAdmin]);

  return {
    firebaseUser,
    lineProfile,
    firestoreProfile,
    authReady,
    workspaceConfirmed,
    isAuthenticated,
    isAdmin,
    isSuperAdminUnlocked,
    hasAdminAccess: isAdmin || isSuperAdminUnlocked,
    superAdminToken,
    adminPasscodeConfigured,
    authLoading,
    authError,
    confirmWorkspaceSetup,
    loginAsOperator,
    loginAsAdminWithPasscode,
    signInWithGoogle,
    signInWithLine,
    signOut,
    fetchAdminPasscodeStatus,
    setupMasterPasscode,
    verifyMasterPasscode,
    changeMasterPasscode,
    lockSuperAdmin,
  };
}
