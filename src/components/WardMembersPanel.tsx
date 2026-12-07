import React, { useEffect, useMemo, useState } from 'react';
import { Search, ShieldCheck, Users } from 'lucide-react';
import { WardMemberRecord } from '../types';
import { formatWardMemberPresence, WardMemberPresenceInfo } from '../utils/timeFormat';

interface WardMembersPanelProps {
  members: WardMemberRecord[];
  currentUserUid?: string | null;
  wardName?: string;
  wardId?: string;
  isDark?: boolean;
}

interface EnrichedWardMember {
  member: WardMemberRecord;
  presence: WardMemberPresenceInfo;
  isSelf: boolean;
  resolvedName: string;
  resolvedPosition: string;
}

export const WardMembersPanel: React.FC<WardMembersPanelProps> = ({
  members,
  currentUserUid,
  wardName,
  wardId,
  isDark = false,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [filterTab, setFilterTab] = useState<'all' | 'online' | 'admin'>('all');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Re-evaluate 2-minute online cutoff smoothly while panel is visible
  useEffect(() => {
    setNowMs(Date.now());
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const enrichedMembers = useMemo<EnrichedWardMember[]>(() => {
    const mapped = members.map((member) => {
      const presence = formatWardMemberPresence(member, currentUserUid, nowMs);
      const isSelf = Boolean(currentUserUid && member.uid === currentUserUid);
      const resolvedName =
        (member.displayName || '').trim() ||
        (member.email ? member.email.split('@')[0] : '') ||
        'เจ้าหน้าที่วิสัญญี';
      const resolvedPosition =
        (member.position || '').trim() ||
        (member.role === 'admin' ? 'ผู้ดูแลห้องวอร์ด' : 'พยาบาลวิสัญญี');

      return {
        member,
        presence,
        isSelf,
        resolvedName,
        resolvedPosition,
      };
    });

    // Sort: Online members first, then most recently active offline members, then Thai name
    mapped.sort((a, b) => {
      if (a.presence.isOnline !== b.presence.isOnline) {
        return a.presence.isOnline ? -1 : 1;
      }
      const aTime = a.presence.lastSeenMs ?? 0;
      const bTime = b.presence.lastSeenMs ?? 0;
      if (aTime !== bTime) {
        return bTime - aTime;
      }
      return a.resolvedName.localeCompare(b.resolvedName, 'th');
    });

    return mapped;
  }, [members, currentUserUid, nowMs]);

  const onlineTotal = useMemo(
    () => enrichedMembers.filter((m) => m.presence.isOnline).length,
    [enrichedMembers]
  );

  const adminTotal = useMemo(
    () => enrichedMembers.filter((m) => m.member.role === 'admin').length,
    [enrichedMembers]
  );

  const filteredMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return enrichedMembers.filter((entry) => {
      if (filterTab === 'online' && !entry.presence.isOnline) return false;
      if (filterTab === 'admin' && entry.member.role !== 'admin') return false;
      if (!q) return true;
      return (
        entry.resolvedName.toLowerCase().includes(q) ||
        entry.resolvedPosition.toLowerCase().includes(q) ||
        (entry.member.email || '').toLowerCase().includes(q)
      );
    });
  }, [enrichedMembers, filterTab, searchQuery]);

  return (
    <div className="flex flex-col flex-1 min-h-0">
      {/* Top Ward Summary + Search & Filter */}
      <div
        className={`px-5 pt-4 pb-3 border-b space-y-3 flex-none ${
          isDark ? 'border-slate-800 bg-[#181A20]' : 'border-slate-200/80 bg-white'
        }`}
      >
        <div
          className={`px-3.5 py-2.5 rounded-2xl border flex items-center justify-between gap-3 ${
            isDark
              ? 'bg-slate-900/70 border-slate-800 text-slate-200'
              : 'bg-slate-50 border-slate-200/80 text-slate-700'
          }`}
        >
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 truncate">
              ห้องวอร์ดปัจจุบัน
            </p>
            <p className="text-xs font-extrabold truncate text-slate-900 dark:text-white">
              {wardName || wardId || 'ANES-MASTER'}
            </p>
          </div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-emerald-500/12 border border-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold whitespace-nowrap shrink-0 tabular-nums">
            <span className="relative flex h-2 w-2">
              {onlineTotal > 0 && (
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              )}
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
            </span>
            <span>ออนไลน์ {onlineTotal} คน</span>
          </div>
        </div>

        {/* Search Input */}
        <div className="relative">
          <Search
            size={15}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ค้นหาชื่อ หรือตำแหน่ง..."
            className={`w-full pl-9 pr-3 py-2 text-xs rounded-xl border outline-none transition-colors ${
              isDark
                ? 'bg-slate-900/90 border-slate-800 text-white placeholder:text-slate-500 focus:border-blue-500'
                : 'bg-slate-100/80 border-slate-200/80 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-blue-500'
            }`}
          />
        </div>

        {/* Flat Segmented Tabs */}
        <div
          className={`grid grid-cols-3 gap-1 p-1 rounded-xl border ${
            isDark ? 'bg-slate-900 border-slate-800' : 'bg-slate-100 border-slate-200/70'
          }`}
        >
          {(
            [
              { id: 'all', label: `ทั้งหมด (${enrichedMembers.length})` },
              { id: 'online', label: `ออนไลน์ (${onlineTotal})` },
              { id: 'admin', label: `Admin (${adminTotal})` },
            ] as const
          ).map((tab) => {
            const active = filterTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterTab(tab.id)}
                className={`py-1.5 px-2 rounded-lg text-[11px] font-bold transition-all cursor-pointer whitespace-nowrap truncate tabular-nums ${
                  active
                    ? isDark
                      ? 'bg-slate-800 text-white shadow-2xs'
                      : 'bg-white text-slate-900 shadow-2xs'
                    : isDark
                    ? 'text-slate-400 hover:text-slate-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable Member List */}
      <div className="flex-1 overflow-y-auto overscroll-contain p-4 space-y-2">
        {filteredMembers.length === 0 ? (
          <div className="py-12 px-4 text-center space-y-2">
            <div
              className={`w-12 h-12 rounded-2xl mx-auto flex items-center justify-center ${
                isDark ? 'bg-slate-800 text-slate-500' : 'bg-slate-100 text-slate-400'
              }`}
            >
              <Users size={22} />
            </div>
            <p className="text-xs font-bold text-slate-600 dark:text-slate-300">
              {enrichedMembers.length === 0
                ? 'ยังไม่มีสมาชิกคนอื่นในวอร์ดนี้'
                : 'ไม่พบรายชื่อที่ตรงกับคำค้นหา'}
            </p>
            <p className="text-[11px] text-slate-400 dark:text-slate-500">
              {enrichedMembers.length === 0
                ? 'เมื่อเจ้าหน้าที่เข้าใช้งานรหัสวอร์ดเดียวกัน รายชื่อจะปรากฏที่นี่อัตโนมัติ'
                : 'ลองเปลี่ยนคำค้นหาหรือสลับแท็บตัวกรอง'}
            </p>
          </div>
        ) : (
          filteredMembers.map((entry) => {
            const { member, presence, isSelf, resolvedName, resolvedPosition } = entry;
            const isAdmin = member.role === 'admin';
            const initialChar = resolvedName.charAt(0).toUpperCase() || 'A';

            return (
              <div
                key={member.uid}
                className={`p-3 rounded-2xl border flex items-center justify-between gap-3 transition-all duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                  presence.isOnline
                    ? isDark
                      ? 'bg-slate-800/70 border-slate-700/80'
                      : 'bg-white border-slate-200/90 shadow-2xs'
                    : isDark
                    ? 'bg-slate-900/50 border-slate-800/70 opacity-85'
                    : 'bg-slate-50/70 border-slate-200/60 opacity-90'
                }`}
              >
                {/* Left: Avatar + Live Presence Dot + Identity */}
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div className="relative shrink-0">
                    <div
                      className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold overflow-hidden border ${
                        isDark
                          ? 'bg-slate-800 border-slate-700 text-white'
                          : 'bg-blue-500/10 border-blue-200/70 text-blue-700'
                      }`}
                    >
                      {member.avatarUrl ? (
                        <img
                          src={member.avatarUrl}
                          alt={resolvedName}
                          className="w-full h-full object-cover"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <span>{initialChar}</span>
                      )}
                    </div>
                    {presence.isOnline ? (
                      <span
                        className={`absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-emerald-500 border-2 shadow-[0_0_8px_rgba(16,185,129,0.7)] ${
                          isDark ? 'border-[#181A20]' : 'border-white'
                        }`}
                        title="ออนไลน์อยู่"
                      />
                    ) : (
                      <span
                        className={`absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-slate-400 dark:bg-slate-600 border-2 ${
                          isDark ? 'border-[#181A20]' : 'border-white'
                        }`}
                        title={presence.label}
                      />
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <p className="text-[13px] font-bold text-slate-900 dark:text-white truncate">
                        {resolvedName}
                      </p>
                      {isSelf && (
                        <span className="px-1.5 py-0.5 rounded-md bg-blue-500/12 text-blue-600 dark:text-blue-300 text-[9px] font-bold shrink-0">
                          คุณ
                        </span>
                      )}
                      {isAdmin && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 border border-indigo-400/25 text-[9px] font-bold shrink-0 whitespace-nowrap">
                          <ShieldCheck size={10} />
                          <span>Admin</span>
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {resolvedPosition}
                    </p>
                  </div>
                </div>

                {/* Right: Live Presence / Relative Offline Status */}
                <div className="shrink-0 text-right">
                  {presence.isOnline ? (
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.85)]" />
                      <span>{presence.label}</span>
                    </span>
                  ) : (
                    <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                      {presence.label}
                    </span>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
