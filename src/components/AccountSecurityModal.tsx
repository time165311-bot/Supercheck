import React, { useState } from 'react';
import { Key, LogOut, X, CheckCircle2 } from 'lucide-react';
import { User } from '../types';
import { PasswordModal } from './PasswordModal';
import { AnimatedModal } from './AnimatedModal';

interface AccountSecurityModalProps {
  isOpen: boolean;
  currentUser: User | null;
  onClose: () => void;
  onLogout: () => void;
  onChangePasswordSubmit: (oldPw: string, newPw: string) => Promise<{ success: boolean; message: string }>;
}

export const AccountSecurityModal: React.FC<AccountSecurityModalProps> = ({
  isOpen,
  currentUser,
  onClose,
  onLogout,
  onChangePasswordSubmit,
}) => {
  const [showPasswordChange, setShowPasswordChange] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');

  if (!currentUser) return null;

  const handlePasswordSubmit = async (oldPw: string, newPw: string) => {
    const res = await onChangePasswordSubmit(oldPw, newPw);
    if (res.success) {
      setSuccessMsg('เปลี่ยนรหัสผ่านสำเร็จเรียบร้อยแล้ว');
      setShowPasswordChange(false);
      setTimeout(() => setSuccessMsg(''), 4000);
    }
    return res;
  };

  return (
    <>
      <AnimatedModal
        isOpen={isOpen}
        onClose={onClose}
        zIndexClass="z-50"
        ariaLabel="บัญชีและความปลอดภัย"
        backdropClassName="items-center justify-center p-4 bg-black/60 backdrop-blur-[2px]"
        panelClassName="bg-white dark:bg-[#242526] rounded-2xl md:rounded-3xl w-full max-w-md p-6 shadow-2xl border border-[#e4e6eb] dark:border-[#3a3b3c]"
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-[#e4e6eb] dark:border-[#3a3b3c] mb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-blue-600/10 dark:bg-blue-500/20 text-blue-600 dark:text-blue-400 flex items-center justify-center text-xl">
              <Key className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                บัญชีและความปลอดภัย
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Account & Security Management
              </p>
            </div>
          </div>

          <button
            type="button"
            aria-label="ปิดหน้าต่าง"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-900 dark:text-slate-100 flex items-center justify-center tap-press cursor-pointer"
            title="ปิดหน้าต่าง"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {successMsg && (
          <div
            role="status"
            aria-live="polite"
            className="mb-4 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center gap-2 toast-enter"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* Current User Card */}
        <div className="p-4 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 mb-4">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-full bg-blue-600 text-white flex items-center justify-center font-bold text-lg shadow-sm">
              {currentUser.name ? currentUser.name.charAt(0).toUpperCase() : 'U'}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <h4 className="font-bold text-sm text-slate-900 dark:text-slate-100 truncate">
                  {currentUser.name}
                </h4>
                {currentUser.role === 'admin' ? (
                  <span className="px-2 py-0.5 rounded-full bg-purple-600 text-white font-bold text-[10px] tracking-wide">
                    Admin
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-900 dark:text-slate-100 font-semibold text-[10px]">
                    Staff
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                @{currentUser.username} {(currentUser as any).department ? `• ${(currentUser as any).department}` : ''}
              </p>
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="space-y-2.5">
          <button
            type="button"
            onClick={() => setShowPasswordChange(true)}
            className="w-full p-3.5 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-left flex items-center justify-between tap-press cursor-pointer group"
          >
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                <Key className="w-4 h-4" />
              </div>
              <div>
                <p className="text-xs font-bold text-slate-900 dark:text-slate-100 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                  เปลี่ยนรหัสผ่าน
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  ปรับเปลี่ยนรหัสผ่านเพื่อความปลอดภัยของบัญชี
                </p>
              </div>
            </div>
            <span className="text-slate-500 dark:text-slate-400 font-bold text-lg">›</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              onLogout();
            }}
            className="w-full p-3.5 rounded-xl bg-red-50 dark:bg-red-950/30 hover:bg-red-100 dark:hover:bg-red-950/50 border border-red-200 dark:border-red-900/50 text-left flex items-center justify-between tap-press cursor-pointer group"
          >
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-full bg-red-100 dark:bg-red-900/60 text-red-600 dark:text-red-400 flex items-center justify-center">
                <LogOut className="w-4 h-4" />
              </div>
              <div>
                <p className="text-xs font-bold text-red-600 dark:text-red-400">
                  ออกจากระบบ
                </p>
                <p className="text-[11px] text-red-500/80 dark:text-red-400/70">
                  ลงชื่อออกจากบัญชีผู้ใช้งานนี้
                </p>
              </div>
            </div>
            <span className="text-red-500 font-bold text-lg">›</span>
          </button>
        </div>
      </AnimatedModal>

      {/* Password Change Sub-modal */}
      <PasswordModal
        isOpen={showPasswordChange}
        onClose={() => setShowPasswordChange(false)}
        onSubmit={handlePasswordSubmit}
      />
    </>
  );
};
