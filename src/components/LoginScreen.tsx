import React, { useState } from 'react';
import type { User as FirebaseAuthUser } from 'firebase/auth';
import { Activity, Loader2, LogOut, Moon, ShieldCheck, Sun } from 'lucide-react';
import type { User } from '../types';
import { sanitizeWardCode } from '../utils/wardUtils';

interface LoginScreenProps {
  theme: 'light' | 'dark';
  onToggleTheme?: () => void;
  firebaseUser: FirebaseAuthUser | null;
  authReady: boolean;
  isAdmin?: boolean;
  initialWardCode?: string;
  knownOperators?: User[];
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
  authReady,
  isAdmin = false,
  onGoogleSignIn,
  onConfirmWorkspace,
  onSwitchGoogleAccount,
  authLoading = false,
  authError = null,
}) => {
  const isDark = theme === 'dark';

  // Step 2 input: Ward Code only (strictly empty by default, no hints, no chips)
  const [wardCode, setWardCode] = useState('');
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent, forcePersonal = false) => {
    e.preventDefault();
    setFormError('');

    if (!firebaseUser) return;

    const trimmed = wardCode.trim();
    const isPersonal = forcePersonal || !trimmed;

    let resolvedWard = '';
    if (!isPersonal) {
      if (!/^[A-Za-z0-9_-]{2,48}$/.test(trimmed)) {
        setFormError('รหัสห้องวอร์ดต้องเป็นตัวอักษรภาษาอังกฤษ ตัวเลข หรือขีด (-) ตั้งแต่ 2 ตัวอักษรขึ้นไป');
        return;
      }
      resolvedWard = sanitizeWardCode(trimmed);
    }

    const defaultName =
      firebaseUser.displayName?.trim() ||
      firebaseUser.email?.split('@')[0] ||
      'เจ้าหน้าที่วิสัญญี';
    const defaultPosition = isAdmin ? 'หัวหน้าพยาบาลวิสัญญี' : 'พยาบาลวิสัญญี';

    setSubmitting(true);
    try {
      await onConfirmWorkspace({
        name: defaultName,
        position: defaultPosition,
        mode: isPersonal ? 'personal' : 'ward',
        wardCode: resolvedWard,
      });
    } catch (err: any) {
      setFormError(err?.message || 'ไม่สามารถเข้าสู่ระบบได้ กรุณาลองใหม่อีกครั้ง');
    } finally {
      setSubmitting(false);
    }
  };

  const shellCls = isDark ? 'bg-[#131314] text-[#E3E3E3]' : 'bg-slate-50 text-slate-900';
  const cardCls = isDark
    ? 'bg-[#1E1F20] border-white/10 shadow-2xl'
    : 'bg-white border-slate-200 shadow-xl';
  const inputCls = isDark
    ? 'bg-[#282A2C] border-white/10 text-[#E3E3E3] placeholder:text-[#8E918F] focus:border-[#A8C7FA]'
    : 'bg-slate-50 border-slate-300 text-slate-900 placeholder:text-slate-400 focus:border-blue-500';
  const mutedCls = isDark ? 'text-[#8E918F]' : 'text-slate-500';

  return (
    <div
      className={`min-h-dvh w-full flex flex-col items-center justify-center p-4 sm:p-6 font-['TH_Sarabun_New','Sarabun',sans-serif] transition-colors ${shellCls}`}
    >
      {/* Top-right Theme Switcher */}
      {onToggleTheme && (
        <div className="fixed top-4 right-4 z-10">
          <button
            type="button"
            onClick={onToggleTheme}
            className={`w-10 h-10 rounded-xl border flex items-center justify-center transition cursor-pointer ${
              isDark
                ? 'bg-[#1E1F20] border-white/10 text-[#E3E3E3] hover:bg-[#282A2C]'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
            }`}
            title={isDark ? 'สลับเป็นโหมดสว่าง' : 'สลับเป็นโหมดมืด'}
            aria-label="สลับธีม"
          >
            {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-indigo-600" />}
          </button>
        </div>
      )}

      <div className={`w-full max-w-sm rounded-3xl border p-6 sm:p-8 space-y-6 ${cardCls}`}>
        {/* Brand Header */}
        <div className="space-y-2 text-center">
          <div
            className={`w-12 h-12 rounded-2xl mx-auto flex items-center justify-center border ${
              isDark
                ? 'bg-[#282A2C] border-white/10 text-[#A8C7FA]'
                : 'bg-blue-50 border-blue-200 text-blue-600'
            }`}
          >
            <Activity className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight">Anesthesia Care</h1>
        </div>

        {!authReady ? (
          <div className="py-6 flex flex-col items-center justify-center gap-3 text-center">
            <Loader2 className={`w-6 h-6 animate-spin ${isDark ? 'text-[#A8C7FA]' : 'text-blue-600'}`} />
          </div>
        ) : !firebaseUser ? (
          /* STEP 1: GOOGLE SIGN-IN ONLY */
          <div className="space-y-4 pt-2">
            {authError && (
              <div
                className={`px-3.5 py-2.5 rounded-xl border text-xs ${
                  isDark
                    ? 'bg-rose-500/10 border-rose-500/25 text-[#F28B82]'
                    : 'bg-rose-50 border-rose-200 text-rose-700'
                }`}
              >
                {authError}
              </div>
            )}

            <button
              type="button"
              disabled={authLoading}
              onClick={() => void onGoogleSignIn()}
              className={`w-full min-h-[48px] py-3 px-4 rounded-xl border font-semibold text-sm transition flex items-center justify-center gap-3 cursor-pointer disabled:opacity-50 ${
                isDark
                  ? 'bg-white text-slate-900 border-white hover:bg-slate-100 shadow-lg'
                  : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-50 shadow-sm'
              }`}
            >
              {authLoading ? (
                <Loader2 className="w-5 h-5 animate-spin text-blue-600 shrink-0" />
              ) : (
                <GoogleGLogo className="w-5 h-5 shrink-0" />
              )}
              <span>{authLoading ? 'กำลังเชื่อมต่อ...' : 'เข้าสู่ระบบด้วย Google'}</span>
            </button>
          </div>
        ) : (
          /* STEP 2: ACCOUNT STRIP + WARD CODE ONLY */
          <form onSubmit={(e) => handleSubmit(e, false)} className="space-y-5">
            {/* Signed-in Google Account Strip */}
            <div
              className={`flex items-center justify-between gap-3 p-3 rounded-2xl border ${
                isDark ? 'bg-[#282A2C] border-white/10' : 'bg-slate-50 border-slate-200'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                {firebaseUser.photoURL ? (
                  <img
                    src={firebaseUser.photoURL}
                    alt={firebaseUser.displayName || 'Google Avatar'}
                    className="w-10 h-10 rounded-full object-cover border border-white/10 shrink-0"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div
                    className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold shrink-0 ${
                      isDark ? 'bg-[#A8C7FA]/20 text-[#A8C7FA]' : 'bg-blue-100 text-blue-700'
                    }`}
                  >
                    {(firebaseUser.displayName || firebaseUser.email || 'U').slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <p className="text-sm font-semibold truncate">
                      {firebaseUser.displayName || firebaseUser.email?.split('@')[0]}
                    </p>
                    {isAdmin && (
                      <span
                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                          isDark
                            ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                            : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        }`}
                      >
                        <ShieldCheck className="w-3 h-3" />
                        Admin
                      </span>
                    )}
                  </div>
                  <p className={`text-xs truncate ${mutedCls}`}>{firebaseUser.email}</p>
                </div>
              </div>

              <button
                type="button"
                disabled={authLoading || submitting}
                onClick={() => void onSwitchGoogleAccount()}
                className={`px-2 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1 shrink-0 transition cursor-pointer hover:opacity-80 ${
                  isDark ? 'text-[#8E918F] hover:text-[#E3E3E3]' : 'text-slate-500 hover:text-slate-800'
                }`}
                title="ออกจากระบบหรือเลือกบัญชีอื่น"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>เปลี่ยนบัญชี</span>
              </button>
            </div>

            {/* Single Input: Ward Code (strictly empty, no hints, no chips) */}
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold">
                รหัสห้องวอร์ด (Ward Code)
              </label>
              <input
                type="text"
                autoFocus
                value={wardCode}
                onChange={(e) => {
                  setWardCode(e.target.value.toUpperCase());
                  if (formError) setFormError('');
                }}
                className={`w-full px-3.5 py-2.5 rounded-xl border font-mono text-sm outline-none transition ${inputCls}`}
              />
              <div className="text-right pt-0.5">
                <button
                  type="button"
                  onClick={(e) => handleSubmit(e, true)}
                  disabled={submitting}
                  className={`text-[11px] hover:underline cursor-pointer transition ${
                    isDark ? 'text-[#8E918F] hover:text-[#A8C7FA]' : 'text-slate-500 hover:text-blue-600'
                  }`}
                >
                  หรือเข้าใช้งานพื้นที่ส่วนตัว
                </button>
              </div>
            </div>

            {(formError || authError) && (
              <div
                className={`px-3.5 py-2 rounded-xl border text-xs ${
                  isDark
                    ? 'bg-rose-500/10 border-rose-500/25 text-[#F28B82]'
                    : 'bg-rose-50 border-rose-200 text-rose-700'
                }`}
              >
                {formError || authError}
              </div>
            )}

            {/* Single Primary Button */}
            <button
              type="submit"
              disabled={submitting || authLoading}
              className="w-full min-h-[46px] py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 whitespace-nowrap"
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
