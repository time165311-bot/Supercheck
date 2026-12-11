import React, { useEffect, useRef, useState } from 'react';
import type { User as FirebaseAuthUser } from 'firebase/auth';
import { Loader2, Moon, Sun } from 'lucide-react';
import type { LineProfilePayload } from '../services/firebase';
import { sanitizeWardCode } from '../utils/wardUtils';

interface LoginScreenProps {
  theme: 'light' | 'dark';
  onToggleTheme?: () => void;
  firebaseUser: FirebaseAuthUser | null;
  lineProfile?: LineProfilePayload | null;
  savedProfile?: {
    displayName?: string;
    position?: string;
    avatarUrl?: string | null;
  } | null;
  authReady: boolean;
  isAdmin?: boolean;
  initialWardCode?: string;
  onGoogleSignIn: () => Promise<FirebaseAuthUser | null>;
  onLineSignIn?: (profile: LineProfilePayload) => Promise<FirebaseAuthUser | null>;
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

const LineLogo: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path
      fill="#FFFFFF"
      d="M19.365 9.863c.349 0 .63.285.63.631 0 .345-.281.63-.63.63H17.61v1.125h1.755c.349 0 .63.283.63.63 0 .344-.281.629-.63.629h-2.386c-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.63-.63h2.386c.346 0 .627.285.627.63 0 .349-.281.63-.63.63H17.61v1.125h1.755zm-3.855 3.016c0 .27-.174.51-.432.596-.064.021-.133.031-.199.031-.211 0-.391-.09-.51-.25l-2.443-3.317v2.94c0 .344-.279.629-.631.629-.346 0-.626-.285-.626-.629V8.108c0-.27.173-.51.43-.595.06-.023.136-.033.194-.033.195 0 .375.104.495.254l2.462 3.33V8.108c0-.345.282-.63.63-.63.345 0 .63.285.63.63v4.771zm-5.741 0c0 .344-.282.629-.631.629-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.63-.63.346 0 .628.285.628.63v4.771zm-2.466.629H4.917c-.345 0-.63-.285-.63-.629V8.108c0-.345.285-.63.63-.63.348 0 .63.285.63.63v4.141h1.756c.348 0 .629.283.629.63 0 .344-.282.629-.629.629M24 10.314C24 4.943 18.615.572 12 .572S0 4.943 0 10.314c0 4.811 4.27 8.842 10.035 9.608.391.082.923.258 1.058.59.12.301.079.766.038 1.08l-.164 1.02c-.045.301-.24 1.186 1.049.645 1.291-.539 6.916-4.078 9.436-6.975C23.176 14.393 24 12.458 24 10.314"
    />
  </svg>
);

function decodeBase64UrlUtf8(input: string): string {
  const b64 = input.replace(/-/g, '+').replace(/_/g, '/');
  const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
  const binary = atob(b64 + pad);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  theme,
  onToggleTheme,
  firebaseUser,
  lineProfile = null,
  savedProfile = null,
  authReady,
  isAdmin = false,
  onGoogleSignIn,
  onLineSignIn,
  onConfirmWorkspace,
  onSwitchGoogleAccount,
  authLoading = false,
  authError = null,
}) => {
  const isDark = theme === 'dark';
  const [wardCode, setWardCode] = useState('');
  const [formError, setFormError] = useState('');
  const [lineError, setLineError] = useState('');
  const [lineLoading, setLineLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const isLineActive = Boolean(firebaseUser?.isAnonymous && lineProfile?.userId);
  const hasAuthenticatedAccount = Boolean(
    firebaseUser && (!firebaseUser.isAnonymous || Boolean(lineProfile?.userId))
  );

  const effectiveDisplayName =
    savedProfile?.displayName?.trim() ||
    (isLineActive ? lineProfile?.displayName?.trim() : undefined) ||
    firebaseUser?.displayName?.trim() ||
    firebaseUser?.email?.split('@')[0] ||
    'เจ้าหน้าที่วิสัญญี';
  const effectivePosition =
    savedProfile?.position?.trim() ||
    (!isLineActive && isAdmin ? 'หัวหน้าพยาบาลวิสัญญี' : 'พยาบาลวิสัญญี');
  const effectiveAvatar =
    savedProfile?.avatarUrl !== undefined
      ? savedProfile.avatarUrl
      : (isLineActive ? lineProfile?.pictureUrl : undefined) || firebaseUser?.photoURL || null;

  const stopPopupPoll = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    popupRef.current = null;
  };

  const completeLineProfileSignIn = async (profile: LineProfilePayload) => {
    setLineError('');
    setLineLoading(true);
    try {
      if (onLineSignIn) {
        await onLineSignIn(profile);
      }
    } catch (err: any) {
      setLineError(err?.message || 'ไม่สามารถเชื่อมต่อ LINE กับระบบได้');
    } finally {
      setLineLoading(false);
    }
  };

  // Handle redirect-mode URL hash (#line_profile=... or #line_auth_error=...) on mount
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const rawHash = window.location.hash || '';
    if (!rawHash.includes('line_profile=') && !rawHash.includes('line_auth_error=')) {
      return;
    }

    const params = new URLSearchParams(rawHash.replace(/^#/, ''));
    const encodedProfile = params.get('line_profile');
    const hashErr = params.get('line_auth_error');

    const cleanUrl = `${window.location.pathname}${window.location.search}`;
    window.history.replaceState(null, '', cleanUrl);

    if (hashErr) {
      setLineError(hashErr);
      return;
    }

    if (encodedProfile) {
      try {
        const parsed = JSON.parse(decodeBase64UrlUtf8(encodedProfile)) as LineProfilePayload;
        if (parsed?.userId) {
          void completeLineProfileSignIn(parsed);
        } else {
          setLineError('ข้อมูลโปรไฟล์ LINE ไม่สมบูรณ์');
        }
      } catch {
        setLineError('ไม่สามารถอ่านข้อมูลการเข้าสู่ระบบจาก LINE ได้');
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Listen to postMessage from LINE OAuth popup window
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as
        | { type?: string; profile?: LineProfilePayload; message?: string }
        | undefined;
      if (!data || typeof data !== 'object') return;

      if (data.type === 'LINE_AUTH_SUCCESS' && data.profile?.userId) {
        stopPopupPoll();
        void completeLineProfileSignIn(data.profile);
      } else if (data.type === 'LINE_AUTH_ERROR') {
        stopPopupPoll();
        setLineLoading(false);
        setLineError(data.message || 'การเข้าสู่ระบบด้วย LINE ถูกยกเลิกหรือไม่สำเร็จ');
      }
    };

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPopupPoll();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onLineSignIn]);

  const handleLineLoginClick = () => {
    setLineError('');
    setFormError('');
    setLineLoading(true);

    const width = 460;
    const height = 680;
    const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - width) / 2));
    const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - height) / 2));

    const popup = window.open(
      '/api/auth/line/login?mode=popup',
      'line_oauth_login',
      `width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes`
    );

    if (!popup || popup.closed || typeof popup.closed === 'undefined') {
      // Redirect fallback when popup is blocked (e.g. mobile in-app browser)
      window.location.assign('/api/auth/line/login?mode=redirect');
      return;
    }

    popupRef.current = popup;
    stopPopupPoll();
    popupRef.current = popup;

    pollTimerRef.current = window.setInterval(() => {
      if (!popupRef.current || popupRef.current.closed) {
        stopPopupPoll();
        void fetch('/api/auth/line/me', { credentials: 'include' })
          .then((r) => (r.ok ? r.json() : null))
          .then((json) => {
            if (json?.authenticated && json?.profile?.userId) {
              void completeLineProfileSignIn(json.profile as LineProfilePayload);
            } else {
              setLineLoading(false);
            }
          })
          .catch(() => {
            setLineLoading(false);
          });
      }
    }, 450);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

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
    }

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

  const shellCls = isDark ? 'bg-[#131314] text-[#E3E3E3]' : 'bg-white text-slate-900';
  const inputCls = isDark
    ? 'bg-transparent border-white/20 text-[#E3E3E3] focus:border-white'
    : 'bg-transparent border-slate-300 text-slate-900 focus:border-slate-900';
  const primaryBtnCls =
    'keep-white-surface bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 font-semibold';
  const isBusy = authLoading || lineLoading;
  const visibleError = lineError || authError;

  return (
    <div
      className={`min-h-dvh w-full flex flex-col items-center justify-center p-6 font-['TH_Sarabun_New','Sarabun',sans-serif] transition-colors relative ${shellCls}`}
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
          /* STEP 1: LINE LOGIN (PRIMARY) + GOOGLE SIGN-IN */
          <div className="w-full space-y-3.5 pt-2">
            {visibleError && (
              <div
                className={`px-3.5 py-2.5 rounded-xl text-xs text-center ${
                  isDark ? 'bg-rose-500/10 text-rose-300' : 'bg-rose-50 text-rose-700'
                }`}
              >
                {visibleError}
              </div>
            )}

            <button
              type="button"
              disabled={isBusy}
              onClick={handleLineLoginClick}
              className="w-full min-h-[50px] py-3 px-6 rounded-full font-semibold text-sm transition flex items-center justify-center gap-3 cursor-pointer disabled:opacity-50 bg-[#06C755] hover:bg-[#05B34C] text-white shadow-sm"
            >
              {lineLoading ? (
                <Loader2 className="w-5 h-5 animate-spin shrink-0 text-white" />
              ) : (
                <LineLogo className="w-5 h-5 shrink-0" />
              )}
              <span>{lineLoading ? 'กำลังเชื่อมต่อ LINE...' : 'เข้าสู่ระบบด้วย LINE'}</span>
            </button>

            <div className="flex items-center gap-3 py-1">
              <div className={`h-px flex-1 ${isDark ? 'bg-white/10' : 'bg-slate-200'}`} />
              <span className={`text-xs ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>หรือ</span>
              <div className={`h-px flex-1 ${isDark ? 'bg-white/10' : 'bg-slate-200'}`} />
            </div>

            <button
              type="button"
              disabled={isBusy}
              onClick={() => void onGoogleSignIn()}
              className={`w-full min-h-[50px] py-3 px-6 rounded-full font-semibold text-sm transition flex items-center justify-center gap-3 cursor-pointer disabled:opacity-50 border ${
                isDark
                  ? 'border-white/20 bg-transparent text-white hover:bg-white/5'
                  : 'border-slate-300 bg-transparent text-slate-800 hover:bg-slate-50'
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
                    {isLineActive ? 'เข้าสู่ระบบด้วย LINE' : firebaseUser?.email}
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={isBusy || submitting}
                onClick={() => void onSwitchGoogleAccount()}
                className={`text-xs font-medium transition cursor-pointer hover:underline shrink-0 ${
                  isDark ? 'text-slate-400 hover:text-white' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                เปลี่ยนบัญชี
              </button>
            </div>

            {/* Flat Room Code Input */}
            <div className="space-y-2">
              <label className={`block text-xs font-semibold ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                รหัสห้องวอร์ด (เว้นว่างเพื่อเข้าพื้นที่ส่วนตัว)
              </label>
              <input
                type="text"
                autoFocus
                value={wardCode}
                onChange={(e) => {
                  setWardCode(e.target.value.toUpperCase());
                  if (formError) setFormError('');
                }}
                className={`w-full px-4 py-3 rounded-xl border font-mono text-sm outline-none transition ${inputCls}`}
              />
            </div>

            {(formError || visibleError) && (
              <div
                className={`px-3 py-2 rounded-xl text-xs text-center ${
                  isDark ? 'bg-rose-500/10 text-rose-300' : 'bg-rose-50 text-rose-700'
                }`}
              >
                {formError || visibleError}
              </div>
            )}

            {/* Theme-based Primary Button */}
            <button
              type="submit"
              disabled={submitting || isBusy}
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
