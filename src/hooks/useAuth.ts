import { useEffect, useState, useCallback, useRef } from 'react';
import { onAuthStateChanged, type User as FirebaseAuthUser } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db, signInWithGooglePopup, signOutFirebase, saveUserToFirebase } from '../services/firebase';
import { clearCachedApiSessionToken } from '../services/api';
import { STORAGE_KEYS, getStored, setStored } from '../services/storage';
import {
  ACTIVE_SESSION_UID_KEY,
  DEFAULT_WARD_ID,
  getActiveWardIdFromStorage,
  getKnownWardsForUid,
  getLastWorkspaceForUid,
  isPersonalScopeId,
  makePersonalScopeId,
  resolveWardId,
  saveKnownWardsForUid,
  saveLastWorkspaceForUid,
} from '../utils/wardUtils';
import type { User } from '../types';

const BOOTSTRAPPED_ADMIN_EMAIL = 'time165311@gmail.com';

export const OPERATOR_NAME_KEY = 'operatorName';
export const OPERATOR_ROLE_KEY = 'operatorRole';
export const ADMIN_UNLOCKED_KEY = 'isAdminUnlocked';

export function clearOperatorAuthStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(ACTIVE_SESSION_UID_KEY);
    localStorage.removeItem(OPERATOR_NAME_KEY);
    localStorage.removeItem(OPERATOR_ROLE_KEY);
    localStorage.removeItem(ADMIN_UNLOCKED_KEY);
    localStorage.removeItem(STORAGE_KEYS.SESSION);
    localStorage.removeItem('user_display_name');
    localStorage.removeItem('user_display_position');
    localStorage.removeItem('user_name_default');
    localStorage.removeItem('user_position_default');
    localStorage.removeItem('super_admin_token');
    sessionStorage.removeItem('super_admin_token');
  } catch {
    // Ignore storage access errors
  }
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

  const [firebaseUser, setFirebaseUser] = useState<FirebaseAuthUser | null>(() => auth.currentUser);
  const [authReady, setAuthReady] = useState<boolean>(() => Boolean(auth.currentUser));
  const [workspaceConfirmed, setWorkspaceConfirmed] = useState<boolean>(() =>
    hasConfirmedWorkspace(auth.currentUser?.uid)
  );
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [authLoading, setAuthLoading] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const isAuthenticated = Boolean(firebaseUser && workspaceConfirmed);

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

  // Clean up any legacy leftover token keys
  useEffect(() => {
    try {
      if (typeof window !== 'undefined') {
        localStorage.removeItem('super_admin_token');
        sessionStorage.removeItem('super_admin_token');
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
    }, 1500);

    const unsubscribe = onAuthStateChanged(
      auth,
      async (fbUser) => {
        window.clearTimeout(safetyTimer);
        clearCachedApiSessionToken();
        setFirebaseUser(fbUser);

        if (fbUser) {
          const emailLower = (fbUser.email || '').toLowerCase().trim();
          let resolvedAdmin = emailLower === BOOTSTRAPPED_ADMIN_EMAIL && Boolean(fbUser.emailVerified);

          if (!resolvedAdmin) {
            try {
              const adminSnap = await getDoc(doc(db, 'admins', fbUser.uid));
              if (adminSnap.exists()) {
                resolvedAdmin = true;
              }
            } catch {
              // Ignore admin lookup failure if offline or unpermitted
            }
          }

          setIsAdmin(resolvedAdmin);

          const confirmed = hasConfirmedWorkspace(fbUser.uid);
          setWorkspaceConfirmed(confirmed);

          const savedOperatorName =
            typeof window !== 'undefined'
              ? (localStorage.getItem(OPERATOR_NAME_KEY) || localStorage.getItem('user_display_name'))
              : null;
          const savedOperatorRole =
            typeof window !== 'undefined'
              ? (localStorage.getItem(OPERATOR_ROLE_KEY) || localStorage.getItem('user_display_position'))
              : null;
          const nowIso = new Date().toISOString();
          const finalName = savedOperatorName || fbUser.displayName || fbUser.email?.split('@')[0] || 'เจ้าหน้าที่วิสัญญี';
          const finalRole = savedOperatorRole || (resolvedAdmin ? 'หัวหน้าพยาบาลวิสัญญี' : 'พยาบาลวิสัญญี');

          const existingSession = getStored<User | null>(STORAGE_KEYS.SESSION, null);
          const cleanUser: User = {
            ...(existingSession && existingSession.uid === fbUser.uid ? existingSession : {}),
            id: fbUser.uid,
            uid: fbUser.uid,
            email: fbUser.email || undefined,
            username: (fbUser.email || fbUser.uid).split('@')[0],
            name: finalName,
            role: resolvedAdmin ? 'admin' : 'user',
            position: finalRole,
            avatar: existingSession?.uid === fbUser.uid && existingSession.avatar ? existingSession.avatar : fbUser.photoURL || undefined,
            active: true,
            must: false,
            created: fbUser.metadata?.creationTime || nowIso,
            last: nowIso,
          };

          if (confirmed) {
            setStored(STORAGE_KEYS.SESSION, cleanUser);
            onUserSyncedRef.current?.(cleanUser);
          }
        } else {
          setIsAdmin(false);
          setWorkspaceConfirmed(false);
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
      if (!fbUser) {
        setAuthError('กรุณาเข้าสู่ระบบด้วยบัญชี Google ก่อนเลือกห้องปฏิบัติงาน');
        return null;
      }

      setAuthError(null);
      const nowIso = new Date().toISOString();
      const cleanName =
        name.trim() ||
        fbUser.displayName ||
        fbUser.email?.split('@')[0] ||
        'เจ้าหน้าที่วิสัญญี';
      const cleanPosition =
        position.trim() || (isAdmin ? 'หัวหน้าพยาบาลวิสัญญี' : 'พยาบาลวิสัญญี');

      const scopeId =
        mode === 'personal'
          ? makePersonalScopeId(fbUser.uid)
          : resolveWardId(wardCode) || DEFAULT_WARD_ID;

      const label =
        mode === 'personal' ? 'พื้นที่ส่วนตัว (Personal)' : scopeId;

      try {
        localStorage.setItem(ACTIVE_SESSION_UID_KEY, fbUser.uid);
        localStorage.setItem(OPERATOR_NAME_KEY, cleanName);
        localStorage.setItem(OPERATOR_ROLE_KEY, cleanPosition);
        localStorage.setItem('user_display_name', cleanName);
        localStorage.setItem('user_display_position', cleanPosition);
        localStorage.setItem('user_name_default', cleanName);
        localStorage.setItem('user_position_default', cleanPosition);
      } catch {
        // Ignore storage errors
      }

      saveLastWorkspaceForUid(fbUser.uid, {
        mode,
        scopeId,
        ...(mode === 'ward' ? { wardCode: scopeId } : {}),
        label,
        updatedAt: nowIso,
      });

      if (mode === 'ward' && !isPersonalScopeId(scopeId)) {
        const currentKnown = getKnownWardsForUid(fbUser.uid);
        if (!currentKnown.some((w) => resolveWardId(w.id) === scopeId)) {
          saveKnownWardsForUid(fbUser.uid, [
            ...currentKnown,
            {
              id: scopeId,
              name:
                scopeId === DEFAULT_WARD_ID
                  ? 'ห้องวิสัญญี (ANES-MASTER)'
                  : `ห้องวอร์ด ${scopeId}`,
              isDefault: scopeId === DEFAULT_WARD_ID,
              createdAt: nowIso,
            },
          ]);
        }
      }

      const existingSession = getStored<User | null>(STORAGE_KEYS.SESSION, null);
      const cleanUser: User = {
        ...(existingSession && existingSession.uid === fbUser.uid ? existingSession : {}),
        id: fbUser.uid,
        uid: fbUser.uid,
        email: fbUser.email || undefined,
        username: (fbUser.email || fbUser.uid).split('@')[0],
        name: cleanName,
        role: isAdmin ? 'admin' : 'user',
        position: cleanPosition,
        avatar:
          existingSession?.uid === fbUser.uid && existingSession.avatar
            ? existingSession.avatar
            : fbUser.photoURL || undefined,
        active: true,
        must: false,
        created: fbUser.metadata?.creationTime || existingSession?.created || nowIso,
        last: nowIso,
      };

      setStored(STORAGE_KEYS.SESSION, cleanUser);
      setWorkspaceConfirmed(true);
      void saveUserToFirebase(cleanUser).catch((err) =>
        console.warn('Firebase user profile sync:', err)
      );
      onUserSyncedRef.current?.(cleanUser);
      return cleanUser;
    },
    [firebaseUser, isAdmin]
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

      const adminUser: User = {
        id: firebaseUser?.uid || `op_admin_${Date.now()}`,
        uid: firebaseUser?.uid,
        email: firebaseUser?.email || undefined,
        username: 'admin',
        name: cleanName,
        role: 'admin',
        position: cleanPosition,
        avatar: firebaseUser?.photoURL || undefined,
        active: true,
        must: false,
        created: nowIso,
        last: nowIso,
      };

      setStored(STORAGE_KEYS.SESSION, adminUser);
      onUserSyncedRef.current?.(adminUser);
      return { ...res, user: adminUser };
    },
    [firebaseUser, setupMasterPasscode, verifyMasterPasscode]
  );

  const signInWithGoogle = useCallback(async (): Promise<FirebaseAuthUser | null> => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const fbUser = await signInWithGooglePopup();
      clearCachedApiSessionToken();
      setFirebaseUser(fbUser);

      const emailLower = (fbUser.email || '').toLowerCase().trim();
      let resolvedAdmin = emailLower === BOOTSTRAPPED_ADMIN_EMAIL && Boolean(fbUser.emailVerified);
      if (!resolvedAdmin) {
        try {
          const adminSnap = await getDoc(doc(db, 'admins', fbUser.uid));
          if (adminSnap.exists()) {
            resolvedAdmin = true;
          }
        } catch {
          // Ignore admin lookup failure
        }
      }
      setIsAdmin(resolvedAdmin);

      // Keep workspace confirmed only if already confirmed for this exact UID; otherwise proceed to Step 2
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

  const signOut = useCallback(async () => {
    setAuthLoading(true);
    setAuthError(null);
    // Synchronously clear session & storage immediately so UI switches to LoginScreen Step 1 without waiting or refreshing
    clearOperatorAuthStorage();
    clearCachedApiSessionToken();
    lockSuperAdmin();
    setWorkspaceConfirmed(false);
    setIsAdmin(false);
    setFirebaseUser(null);
    try {
      if (auth.currentUser) {
        await signOutFirebase();
      }
    } catch (err: any) {
      setAuthError(err?.message || 'ออกจากระบบไม่สำเร็จ');
    } finally {
      setAuthLoading(false);
    }
  }, [lockSuperAdmin]);

  return {
    firebaseUser,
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
    signOut,
    fetchAdminPasscodeStatus,
    setupMasterPasscode,
    verifyMasterPasscode,
    changeMasterPasscode,
    lockSuperAdmin,
  };
}

