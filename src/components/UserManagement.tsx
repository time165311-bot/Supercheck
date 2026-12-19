import React, { useState } from 'react';
import {
  ArrowLeft,
  Check,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users as UsersIcon,
} from 'lucide-react';
import { Role, User } from '../types';
import { UserAvatarBadge } from './UserAvatarBadge';
import { logAuditEvent } from '../services/auditLogger';

interface UserManagementProps {
  currentUser: User;
  users: User[];
  wardId?: string;
  onBack?: () => void;
  onUsersChange?: (updatedUsers: User[]) => void;
  onUpdateRole?: (userId: string, role: Role, targetUser?: User) => void;
  onClearOperatorSession?: (operator: User) => void;
  onClearAllOperatorSessions?: () => void;
  darkSurface?: boolean;
}

function formatOperatorLastSeen(iso?: string): string {
  if (!iso) return 'บันทึกจากการใช้งานในวอร์ด';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('th-TH', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const UserManagement: React.FC<UserManagementProps> = ({
  currentUser,
  users,
  wardId,
  onBack,
  onUsersChange,
  onUpdateRole,
  onClearOperatorSession,
  onClearAllOperatorSessions,
  darkSurface = false,
}) => {
  const [success, setSuccess] = useState('');
  const [confirmClearId, setConfirmClearId] = useState<string | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [clearingIds, setClearingIds] = useState<string[]>([]);

  const cardBg = darkSurface
    ? 'bg-[#1E1F20] border-white/10 text-[#E3E3E3]'
    : 'bg-white dark:bg-[#242526] border-[#e4e6eb] dark:border-[#3a3b3c] text-[#050505] dark:text-[#e4e6eb]';
  const inputBg = darkSurface
    ? 'bg-[#131314] border-white/15 text-[#E3E3E3] placeholder:text-zinc-500'
    : 'bg-slate-100 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100';
  const mutedText = darkSurface ? 'text-zinc-400' : 'text-[#65676b] dark:text-[#b0b3b8]';
  const headingText = darkSurface ? 'text-[#E3E3E3]' : 'text-[#050505] dark:text-[#e4e6eb]';

  const handleClearSingle = (u: User) => {
    if (confirmClearId !== u.id) {
      setConfirmClearId(u.id);
      window.setTimeout(() => setConfirmClearId((prev) => (prev === u.id ? null : prev)), 3000);
      return;
    }

    setClearingIds((prev) => (prev.includes(u.id) ? prev : [...prev, u.id]));
    setConfirmClearId(null);

    window.setTimeout(() => {
      if (onClearOperatorSession) {
        onClearOperatorSession(u);
      } else if (onUsersChange) {
        onUsersChange(users.filter((x) => x.id !== u.id));
      }
      setClearingIds((prev) => prev.filter((id) => id !== u.id));
      setSuccess(`ล้าง Session ของ ${u.name} เรียบร้อยแล้ว`);
      window.setTimeout(() => setSuccess(''), 3000);
    }, 320);
  };

  const handleClearAllClick = () => {
    if (!confirmClearAll) {
      setConfirmClearAll(true);
      window.setTimeout(() => setConfirmClearAll(false), 3000);
      return;
    }
    const otherUserIds = users
      .filter(
        (x) =>
          x.id !== currentUser.id &&
          x.name?.trim().toLowerCase() !== currentUser.name?.trim().toLowerCase()
      )
      .map((x) => x.id);
    setClearingIds(otherUserIds);
    setConfirmClearAll(false);

    window.setTimeout(() => {
      onClearAllOperatorSessions?.();
      setClearingIds([]);
      setSuccess('ล้าง Session ผู้ปฏิบัติงานอื่นในห้องวอร์ดเรียบร้อยแล้ว');
      window.setTimeout(() => setSuccess(''), 3000);
    }, 320);
  };

  return (
    <div className="space-y-4 leading-normal">
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-bold text-accent transition shadow-2xs cursor-pointer active:scale-95 ${
            darkSurface
              ? 'bg-[#1E1F20] border-white/10 hover:bg-white/5'
              : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
          }`}
        >
          <ArrowLeft className="w-4 h-4" />
          <span>กลับหน้าหลัก</span>
        </button>
      )}

      {/* Header Card */}
      <div
        className={`p-4 sm:p-5 rounded-2xl border shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${cardBg}`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-full bg-indigo-500/15 text-indigo-400 flex items-center justify-center shrink-0">
            <UsersIcon className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className={`text-sm sm:text-base font-bold ${headingText}`}>
              รายชื่อผู้ปฏิบัติงานที่เคยเข้าใช้งานในห้องวอร์ด (Active Operators)
            </h2>
            <p className={`text-xs mt-0.5 ${mutedText}`}>
              กำหนดสิทธิ์ Staff / Admin และล้าง Session ของผู้ปฏิบัติงานในห้อง{wardId ? ` ${wardId}` : 'วอร์ด'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <span
            className={`text-xs px-3 py-1.5 rounded-lg font-bold whitespace-nowrap ${
              darkSurface
                ? 'bg-white/10 text-zinc-200'
                : 'bg-slate-100 dark:bg-slate-700 text-slate-900 dark:text-slate-100'
            }`}
          >
            {users.length} รายชื่อ
          </span>
          {onClearAllOperatorSessions && users.length > 1 && (
            <button
              type="button"
              onClick={handleClearAllClick}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer whitespace-nowrap ${
                confirmClearAll
                  ? 'bg-rose-600 border-rose-500 text-white'
                  : darkSurface
                  ? 'bg-white/5 hover:bg-rose-500/15 text-zinc-300 hover:text-rose-300 border-white/10'
                  : 'bg-slate-100 hover:bg-rose-50 text-slate-700 hover:text-rose-600 border-slate-200'
              }`}
            >
              <Trash2 className="w-3.5 h-3.5 shrink-0" />
              <span>{confirmClearAll ? 'ยืนยันล้างทั้งหมด?' : 'ล้าง Session ทั้งหมด'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Feedback Banner */}
      {success && (
        <div className="px-4 py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-xs font-semibold flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {/* Active Operators List */}
      {users.length === 0 ? (
        <div className={`p-6 rounded-2xl border text-center text-xs ${cardBg} ${mutedText}`}>
          ยังไม่มีรายชื่อผู้ปฏิบัติงานในห้องวอร์ดนี้
        </div>
      ) : (
        <div className="space-y-2.5">
          {users.map((u) => {
            const isMe =
              u.id === currentUser.id ||
              (Boolean(u.name) &&
                Boolean(currentUser.name) &&
                u.name.trim().toLowerCase() === currentUser.name.trim().toLowerCase());
            const isClearing = clearingIds.includes(u.id);
            return (
              <div
                key={u.id}
                className={`border shadow-2xs text-xs transition-[opacity,transform,max-height] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] ${cardBg} ${
                  isClearing
                    ? 'opacity-0 max-h-0 -my-1 py-0 px-4 scale-95 overflow-hidden border-transparent pointer-events-none'
                    : 'max-h-96 p-4 rounded-2xl'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <UserAvatarBadge user={u} size="md" showBadge={true} />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`font-extrabold text-sm truncate ${headingText}`}>
                          {u.name || 'เจ้าหน้าที่'}
                        </span>
                        {isMe && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-500/20 text-indigo-300 font-bold text-[11px] whitespace-nowrap">
                            <UserCheck className="w-3 h-3" />
                            <span>กำลังใช้งาน</span>
                          </span>
                        )}
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-bold text-[11px] whitespace-nowrap ${
                            u.role === 'admin'
                              ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                              : darkSurface
                              ? 'bg-white/10 text-zinc-300'
                              : 'bg-slate-100 text-slate-900 dark:bg-slate-700 dark:text-slate-100'
                          }`}
                        >
                          {u.role === 'admin' && <ShieldCheck className="w-3 h-3" />}
                          <span>{u.role === 'admin' ? 'Admin' : 'Staff'}</span>
                        </span>
                      </div>

                      <div className={`text-xs mt-0.5 truncate ${mutedText}`}>
                        {u.position || 'พยาบาลวิสัญญี'} · เข้าใช้งานล่าสุด: {formatOperatorLastSeen(u.last)}
                      </div>
                    </div>
                  </div>

                  {/* Operator Role & Clear Session Controls */}
                  <div className="flex items-center gap-2 flex-wrap shrink-0">
                    <select
                      aria-label={`กำหนดสิทธิ์ของ ${u.name}`}
                      value={u.role}
                      onChange={(e) => {
                        const newRole = e.target.value as Role;
                        void logAuditEvent({
                          action: 'ROLE_CHANGE',
                          targetCollection: 'users',
                          targetId: u.id,
                          itemName: u.name,
                          category: 'สิทธิ์ผู้ปฏิบัติงาน',
                          oldValue: u.role,
                          newValue: newRole,
                          details: {
                            userName: u.name,
                            oldRole: u.role,
                            newRole,
                          },
                          currentUser,
                        });
                        if (onUpdateRole) {
                          onUpdateRole(u.id, newRole, u);
                        } else if (onUsersChange) {
                          onUsersChange(users.map((x) => (x.id === u.id ? { ...x, role: newRole } : x)));
                        }
                        setSuccess(`อัปเดตสิทธิ์ของ ${u.name} เป็น ${newRole === 'admin' ? 'Admin' : 'Staff'} แล้ว`);
                        window.setTimeout(() => setSuccess(''), 2500);
                      }}
                      className={`px-3 py-2 min-h-[38px] rounded-xl border font-semibold text-xs outline-none cursor-pointer ${inputBg}`}
                    >
                      <option value="user">เจ้าหน้าที่ (Staff)</option>
                      <option value="admin">ผู้ดูแลระบบ (Admin)</option>
                    </select>

                    <button
                      type="button"
                      onClick={() => handleClearSingle(u)}
                      className={`inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-xl border transition font-bold cursor-pointer whitespace-nowrap ${
                        confirmClearId === u.id
                          ? 'bg-rose-600 border-rose-500 text-white'
                          : darkSurface
                          ? 'bg-white/5 hover:bg-rose-500/15 text-rose-300 border-white/10'
                          : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'
                      }`}
                    >
                      <Trash2 className="w-3.5 h-3.5 shrink-0" />
                      <span>{confirmClearId === u.id ? 'ยืนยันล้าง Session?' : 'ล้าง Session'}</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
