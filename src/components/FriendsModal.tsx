import React, { useState } from 'react';
import { Search, Users, X, ShieldCheck } from 'lucide-react';
import { User } from '../types';
import { formatRelativeActiveTime } from '../utils/timeFormat';
import { getEffectiveAvatarRing, RING_CONFIGS } from '../utils/avatarRings';
import { AnimatedModal } from './AnimatedModal';

interface FriendsModalProps {
  isOpen: boolean;
  currentUser: User | null;
  users: User[];
  onClose: () => void;
}

export const FriendsModal: React.FC<FriendsModalProps> = ({
  isOpen,
  currentUser,
  users,
  onClose,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [activeTab, setActiveTab] = useState<'all' | 'online' | 'admin'>('all');

  const filteredUsers = users.filter((u) => {
    const dept = (u as any).department || '';
    const matchesSearch =
      u.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      u.username.toLowerCase().includes(searchTerm.toLowerCase()) ||
      dept.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (u.position && u.position.toLowerCase().includes(searchTerm.toLowerCase()));

    const isCurrent = Boolean(currentUser && currentUser.username === u.username);
    const status = formatRelativeActiveTime(u.last, isCurrent);

    if (activeTab === 'online') {
      return matchesSearch && status.isOnline;
    }
    if (activeTab === 'admin') {
      return matchesSearch && u.role === 'admin';
    }
    return matchesSearch;
  });

  const totalOnline = users.filter(
    (u) => formatRelativeActiveTime(u.last, Boolean(currentUser && currentUser.username === u.username)).isOnline
  ).length;

  return (
    <AnimatedModal
      isOpen={isOpen}
      onClose={onClose}
      zIndexClass="z-50"
      ariaLabel="เพื่อนในวอร์ด"
      backdropClassName="items-center justify-center p-4 bg-black/60 backdrop-blur-[2px]"
      panelClassName="keep-white-surface bg-white dark:bg-[#141416] rounded-2xl md:rounded-3xl w-full max-w-lg p-5 md:p-6 shadow-2xl border border-slate-200 dark:border-white/[0.06] flex flex-col max-h-[85dvh]"
    >
        {/* Modal Header */}
        <div className="flex items-center justify-between pb-3.5 border-b border-slate-200 dark:border-white/[0.06] shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-slate-100 dark:bg-white/[0.05] border border-slate-200 dark:border-white/[0.08] text-slate-700 dark:text-zinc-200 flex items-center justify-center">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  เพื่อนในวอร์ด
                </h3>
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-zinc-300 tabular-nums">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                  <span>ออนไลน์ {totalOnline}</span>
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                รายชื่อบุคลากรและสถานะการใช้งานปัจจุบัน
              </p>
            </div>
          </div>

          <button
            type="button"
            aria-label="ปิดหน้าต่าง"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.05] dark:hover:bg-white/[0.1] text-slate-700 dark:text-zinc-300 flex items-center justify-center tap-press cursor-pointer shrink-0"
            title="ปิดหน้าต่าง"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search & Tabs */}
        <div className="pt-3.5 pb-2 shrink-0 space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-zinc-500" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="ค้นหาชื่อ, สังกัด, หรือตำแหน่ง..."
              className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-100 dark:bg-white/[0.04] border border-slate-200 dark:border-white/[0.08] text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 text-xs outline-none focus:border-slate-400 dark:focus:border-white/25 transition-colors"
            />
          </div>

          <div
            role="tablist"
            aria-label="กรองรายชื่อบุคลากร"
            className="flex gap-1 p-1 bg-slate-100 dark:bg-white/[0.05] border border-slate-200/70 dark:border-white/[0.06] rounded-xl text-xs font-semibold"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'all'}
              onClick={() => setActiveTab('all')}
              className={`flex-1 py-1.5 rounded-lg tap-press cursor-pointer tabular-nums ${
                activeTab === 'all'
                  ? 'keep-white-surface bg-zinc-900 text-white dark:bg-white dark:text-zinc-950 shadow-2xs'
                  : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200'
              }`}
            >
              ทั้งหมด ({users.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'online'}
              onClick={() => setActiveTab('online')}
              className={`flex-1 py-1.5 rounded-lg tap-press cursor-pointer tabular-nums ${
                activeTab === 'online'
                  ? 'keep-white-surface bg-zinc-900 text-white dark:bg-white dark:text-zinc-950 shadow-2xs'
                  : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200'
              }`}
            >
              ออนไลน์ ({totalOnline})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'admin'}
              onClick={() => setActiveTab('admin')}
              className={`flex-1 py-1.5 rounded-lg tap-press cursor-pointer tabular-nums ${
                activeTab === 'admin'
                  ? 'keep-white-surface bg-zinc-900 text-white dark:bg-white dark:text-zinc-950 shadow-2xs'
                  : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200'
              }`}
            >
              Admin ({users.filter((u) => u.role === 'admin').length})
            </button>
          </div>
        </div>

        {/* User List */}
        <div className="flex-1 overflow-y-auto space-y-2 pr-1 my-1">
          {filteredUsers.length === 0 ? (
            <div className="py-10 text-center text-slate-500 dark:text-zinc-500 text-xs">
              ไม่พบบุคลากรตรงตามเงื่อนไขค้นหา
            </div>
          ) : (
            filteredUsers.map((u) => {
              const isCurrent = currentUser?.username === u.username;
              const status = formatRelativeActiveTime(u.last, isCurrent);
              const avatarKey = getEffectiveAvatarRing(u);
              const ringConfig = RING_CONFIGS[avatarKey];
              const storedAvatar = localStorage.getItem(`user_avatar_${u.username}`);

              return (
                <div
                  key={u.id || u.username}
                  className={`p-3 rounded-2xl bg-slate-50/80 hover:bg-slate-100/80 dark:bg-white/[0.03] dark:hover:bg-white/[0.06] border border-slate-200/80 dark:border-white/[0.06] flex items-center justify-between transition-colors gap-3 ${
                    status.isOnline ? '' : 'opacity-80'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="relative shrink-0">
                      <div className={`w-10 h-10 rounded-full p-0.5 ${ringConfig.ringClasses} flex items-center justify-center bg-white dark:bg-[#141416]`}>
                        {storedAvatar ? (
                          <img
                            src={storedAvatar}
                            alt={u.name}
                            className="w-full h-full rounded-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full rounded-full bg-zinc-200 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-100 flex items-center justify-center font-bold text-sm">
                            {u.name ? u.name.charAt(0).toUpperCase() : 'U'}
                          </div>
                        )}
                      </div>

                      <span
                        className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-white dark:border-[#141416] ${
                          status.isOnline ? 'bg-emerald-400' : 'bg-slate-400 dark:bg-zinc-600'
                        }`}
                        title={status.label}
                      />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-semibold text-[13px] text-slate-900 dark:text-zinc-100 truncate">
                          {u.name}
                        </span>
                        {isCurrent && (
                          <span className="text-xs font-medium text-slate-500 dark:text-zinc-300 shrink-0">
                            · คุณ
                          </span>
                        )}
                        {u.role === 'admin' && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-slate-200/70 dark:bg-white/[0.07] border border-slate-300/70 dark:border-white/[0.1] text-slate-700 dark:text-zinc-200 font-semibold text-[11px] shrink-0">
                            <ShieldCheck size={10} />
                            <span>Admin</span>
                          </span>
                        )}
                      </div>

                      <p className="text-xs text-slate-500 dark:text-zinc-300 truncate mt-0.5">
                        {u.position || 'เจ้าหน้าที่'} {(u as any).department ? `· ${(u as any).department}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="shrink-0 text-right">
                    {status.isOnline ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-zinc-200 whitespace-nowrap">
                        <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                        <span>{status.label}</span>
                      </span>
                    ) : (
                      <span className="text-xs font-medium text-slate-500 dark:text-zinc-400 whitespace-nowrap tabular-nums">
                        {status.label}
                      </span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="pt-3 border-t border-slate-200 dark:border-white/[0.06] flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.06] dark:hover:bg-white/[0.1] border border-transparent dark:border-white/[0.06] text-slate-800 dark:text-zinc-200 font-semibold text-xs transition-colors cursor-pointer"
          >
            ปิด
          </button>
        </div>
    </AnimatedModal>
  );
};
