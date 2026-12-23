import React, { useMemo, useState, useEffect } from 'react';
import type { User as FirebaseAuthUser } from 'firebase/auth';
import { Loader2, Moon, Sun } from 'lucide-react';
import { getKnownWardsForUid, sanitizeWardCode } from '../utils/wardUtils';
import { checkWardExistsInFirebase } from '../services/firebase';

interface LoginScreenProps {
  theme: 'light' | 'dark';
  onToggleTheme?: () => void;
  firebaseUser: FirebaseAuthUser | null;
  savedProfile?: {
    displayName?: string;
    position?: string;
    avatarUrl?: string | null;
  } | null;
  authReady: boolean;
  isAdmin?: boolean;
  initialWardCode?: string;
  onGoogleSignIn: () => Promise<FirebaseAuthUser | null>;
  onConfirmWorkspace: (params: {
    name: string;
    position: string;
    mode: 'ward' | 'personal';
    wardCode: string;
  }) => Promise<void> | void;
  onSwitchGoogleAccount: () => Promise<void> | void;
  authLoading?: boolean;
  authError?: string | null;
}

const GoogleGLogo: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47a5.54 5.54 0 0 1-2.4 3.63v3h3.88c2.27-2.09 3.54-5.17 3.54-8.87z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.07 7.94-2.91l-3.88-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.1A12 12 0 0 0 12 24z"
    />
    <path
      fill="#FBBC05"
      d="M5.28 14.29A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.29V6.61H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.39l4-3.1z"
    />
    <path
      fill="#EA4335"
      d="M12 4.76c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.61l4 3.1C6.23 6.87 8.88 4.76 12 4.76z"
    />
  </svg>
);

export const LoginScreen: React.FC<LoginScreenProps> = ({
  theme,
  onToggleTheme,
  firebaseUser,
  savedProfile = null,
  authReady,
  isAdmin = false,
  onGoogleSignIn,
  onConfirmWorkspace,
  onSwitchGoogleAccount,
  authLoading = false,
  authError = null,
}) => {
  const isDark = theme === 'dark';
  const [wardCode, setWardCode] = useState('');
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [pendingNewWardCode, setPendingNewWardCode] = useState<string | null>(null);

  const hasAuthenticatedAccount = Boolean(firebaseUser && !firebaseUser.isAnonymous);

  const effectiveDisplayName =
    savedProfile?.displayName?.trim() ||
    firebaseUser?.displayName?.trim() ||
    firebaseUser?.email?.split('@')[0] ||
    'เจ้าหน้าที่วิสัญญี';
  const defaultPosition =
    savedProfile?.position?.trim() ||
    (isAdmin ? 'หัวหน้าพยาบาลวิสัญญี' : 'พยาบาลวิสัญญี');
  const [customPosition, setCustomPosition] = useState(defaultPosition);
  useEffect(() => {
    setCustomPosition(defaultPosition);
  }, [defaultPosition]);

  const effectivePosition = customPosition.trim() || defaultPosition;

  const knownWards = useMemo(() => {
    if (!firebaseUser?.uid) return [];
    try {
      return getKnownWardsForUid(firebaseUser.uid).slice(0, 6);
    } catch {
      return [];
    }
  }, [firebaseUser?.uid]);

  const effectiveAvatar =
    savedProfile?.avatarUrl !== undefined
      ? savedProfile.avatarUrl
      : firebaseUser?.photoURL || null;

  const proceedToWorkspace = async (resolvedWard: string, isPersonal: boolean) => {
    setSubmitting(true);
    try {
      await onConfirmWorkspace({
        name: effectiveDisplayName,
        position: effectivePosition,
        mode: isPersonal ? 'personal' : 'ward',
        wardCode: resolvedWard,
      });
    } catch (err: any) {
      setFormError(err?.message || 'ไม่สามารถเข้าสู่ระบบได้ กรุณาลองใหม่อีกครั้ง');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setPendingNewWardCode(null);

    if (!hasAuthenticatedAccount) return;

    const trimmed = wardCode.trim();
    const isPersonal = !trimmed;

    let resolvedWard = '';
    if (!isPersonal) {
      if (!/^[A-Za-z0-9_-]{2,48}$/.test(trimmed)) {
        setFormError('รหัสห้องวอร์ดต้องเป็นตัวอักษรภาษาอังกฤษ ตัวเลข หรือขีด (-) ตั้งแต่ 2 ตัวอักษรขึ้นไป');
        return;
      }
      resolvedWard = sanitizeWardCode(trimmed);
      const isKnownWard = knownWards.some((w) => w.id.toUpperCase() === resolvedWard.toUpperCase());
      if (!isKnownWard) {
        setSubmitting(true);
        try {
          const check = await checkWardExistsInFirebase(resolvedWard);
          if (!check.exists && !check.offline) {
            setPendingNewWardCode(resolvedWard);
            setSubmitting(false);
            return;
          }
        } catch {
          // Allow falling through if check fails unexpectedly
        } finally {
          setSubmitting(false);
        }
      }
    }

    await proceedToWorkspace(resolvedWard, isPersonal);
  };

  const shellCls = isDark ? 'bg-[#131314] text-[#E3E3E3]' : 'bg-white text-slate-900';
  const inputCls = isDark
    ? 'bg-transparent border-white/20 text-[#E3E3E3] focus:border-white'
    : 'bg-transparent border-slate-300 text-slate-900 focus:border-slate-900';
  const primaryBtnCls =
    'bg-neutral-900 hover:bg-neutral-800 text-white dark:bg-[#282A2C] dark:hover:bg-[#333538] dark:border dark:border-white/15 dark:text-[#E3E3E3] font-semibold';

  return (
    <div
      className={`min-h-dvh w-full flex flex-col items-center justify-center p-6 font-sans transition-colors relative ${shellCls}`}
    >
      {/* Top-right Theme Switcher */}
      {onToggleTheme && (
        <div className="absolute top-5 right-5 z-10">
          <button
            type="button"
            onClick={onToggleTheme}
            className={`w-9 h-9 rounded-full flex items-center justify-center transition cursor-pointer ${
              isDark ? 'text-slate-300 hover:bg-white/10' : 'text-slate-600 hover:bg-slate-100'
            }`}
            title={isDark ? 'สลับเป็นโหมดสว่าง' : 'สลับเป็นโหมดมืด'}
            aria-label="สลับธีม"
          >
            {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-700" />}
          </button>
        </div>
      )}

      <div className="w-full max-w-sm flex flex-col items-center space-y-8">
        {/* Brand Header */}
        <div className="text-center space-y-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Anesthesia Care</h1>
        </div>

        {!authReady ? (
          <div className="py-8 flex items-center justify-center">
            <Loader2 className={`w-6 h-6 animate-spin ${isDark ? 'text-slate-400' : 'text-slate-600'}`} />
          </div>
        ) : !hasAuthenticatedAccount ? (
          /* STEP 1: GOOGLE SIGN-IN */
          <div className="w-full space-y-3.5 pt-2">
            {authError && (
              <div
                className={`px-3.5 py-2.5 rounded-xl text-xs text-center ${
                  isDark ? 'bg-rose-500/10 text-rose-300' : 'bg-rose-50 text-rose-700'
                }`}
              >
                {authError}
              </div>
            )}

            <button
              type="button"
              disabled={authLoading}
              onClick={() => void onGoogleSignIn()}
              className={`w-full min-h-[50px] py-3 px-6 rounded-full font-semibold text-sm transition flex items-center justify-center gap-3 cursor-pointer disabled:opacity-50 border ${
                isDark
                  ? 'border-white/20 bg-white/5 text-white hover:bg-white/10'
                  : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50 shadow-sm'
              }`}
            >
              {authLoading ? (
                <Loader2 className="w-5 h-5 animate-spin shrink-0" />
              ) : (
                <GoogleGLogo className="w-5 h-5 shrink-0" />
              )}
              <span>{authLoading ? 'กำลังเชื่อมต่อ...' : 'เข้าสู่ระบบด้วย Google'}</span>
            </button>
          </div>
        ) : (
          /* STEP 2: BORDERLESS PROFILE ROW + FLAT INPUT + THEME BUTTON */
          <form onSubmit={handleSubmit} className="w-full space-y-6">
            {/* Borderless Profile Row */}
            <div className="flex items-center justify-between py-2 border-b border-slate-200 dark:border-white/10">
              <div className="flex items-center gap-3 min-w-0">
                {effectiveAvatar ? (
                  <img
                    src={effectiveAvatar}
                    alt={effectiveDisplayName}
                    className="w-10 h-10 rounded-full object-cover shrink-0"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div
                    className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold shrink-0 ${
                      isDark ? 'bg-white/10 text-white' : 'bg-slate-200 text-slate-800'
                    }`}
                  >
                    {effectiveDisplayName.slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-sm font-semibold truncate">
                    {effectiveDisplayName}
                  </p>
                  <p className={`text-xs truncate ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    {firebaseUser?.email}
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={authLoading || submitting}
                onClick={() => void onSwitchGoogleAccount()}
                className={`text-xs font-medium transition cursor-pointer hover:underline shrink-0 ${
                  isDark ? 'text-slate-400 hover:text-white' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                เปลี่ยนบัญชี
              </button>
            </div>

            {/* Editable Position */}
            <div className="space-y-1.5">
              <label className={`block text-xs font-semibold ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                ตำแหน่งงาน
              </label>
              <input
                type="text"
                value={customPosition}
                onChange={(e) => setCustomPosition(e.target.value)}
                placeholder="เช่น พยาบาลวิสัญญี"
                className={`w-full px-4 py-2.5 rounded-xl border text-sm outline-none transition ${inputCls}`}
              />
            </div>

            {/* Flat Room Code Input */}
            <div className="space-y-2">
              <label className={`block text-xs font-semibold ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                รหัสวอร์ด (เว้นว่างเพื่อเข้าพื้นที่ส่วนตัว)
              </label>
              <input
                type="text"
                autoFocus
                placeholder="เช่น ANES-MASTER"
                value={wardCode}
                onChange={(e) => {
                  setWardCode(e.target.value);
                  if (formError) setFormError('');
                  if (pendingNewWardCode) setPendingNewWardCode(null);
                }}
                className={`w-full px-4 py-3 rounded-xl border font-mono uppercase text-sm outline-none transition placeholder:normal-case placeholder:font-sans ${inputCls}`}
              />
              {knownWards.length > 0 && (
                <div className="pt-1 flex flex-wrap gap-1.5 items-center">
                  <span className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    วอร์ดที่เคยเข้า:
                  </span>
                  {knownWards.map((w) => (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => {
                        setWardCode(w.id);
                        if (formError) setFormError('');
                      }}
                      className={`px-2.5 py-1 rounded-lg border text-xs font-mono transition cursor-pointer ${
                        wardCode.toUpperCase() === w.id.toUpperCase()
                          ? isDark
                            ? 'bg-blue-500/20 border-blue-400/50 text-[#A8C7FA]'
                            : 'bg-blue-50 border-blue-300 text-blue-700'
                          : isDark
                          ? 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {w.id}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {(formError || authError) && (
              <div
                className={`px-3 py-2 rounded-xl text-xs text-center ${
                  isDark ? 'bg-rose-500/10 text-rose-300' : 'bg-rose-50 text-rose-700'
                }`}
              >
                {formError || authError}
              </div>
            )}

            {pendingNewWardCode && (
              <div
                className={`p-3.5 rounded-xl border text-xs space-y-2.5 ${
                  isDark
                    ? 'bg-amber-500/10 border-amber-400/30 text-amber-200'
                    : 'bg-amber-50 border-amber-200 text-amber-900'
                }`}
              >
                <p className="leading-relaxed">
                  ไม่พบรหัสวอร์ด <span className="font-mono font-bold">{pendingNewWardCode}</span> ในระบบ — ต้องการสร้างวอร์ดใหม่หรือไม่?
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => setPendingNewWardCode(null)}
                    className={`flex-1 py-2 px-3 rounded-lg font-semibold cursor-pointer ${
                      isDark ? 'bg-white/10 hover:bg-white/15 text-[#E3E3E3]' : 'bg-white border border-amber-200 hover:bg-amber-100/50 text-amber-900'
                    }`}
                  >
                    แก้ไขรหัส
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => {
                      const code = pendingNewWardCode;
                      setPendingNewWardCode(null);
                      void proceedToWorkspace(code, false);
                    }}
                    className="flex-1 py-2 px-3 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold cursor-pointer"
                  >
                    สร้างวอร์ดใหม่
                  </button>
                </div>
              </div>
            )}

            {/* Theme-based Primary Button */}
            <button
              type="submit"
              disabled={submitting || authLoading}
              className={`w-full min-h-[50px] py-3 px-6 rounded-xl text-sm font-semibold transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 shadow-sm ${primaryBtnCls}`}
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin shrink-0" /> : null}
              <span>{submitting ? 'กำลังเข้าสู่ระบบ...' : 'เข้าสู่ระบบ'}</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
