import React, { useState, useEffect, useRef } from 'react';
import {
  Menu,
  X,
  ChevronRight,
  LogOut,
  ArrowLeft,
  Search,
  Users,
  Sun,
  Moon,
  Key,
  ShieldCheck,
  Link,
  QrCode,
  Share2,
  Smartphone,
  FolderDown,
  FolderUp,
  ExternalLink,
  RefreshCw,
  Lock,
  Check,
} from 'lucide-react';
import { User as UserType, WardMemberRecord } from '../types';
import { formatWardMemberPresence } from '../utils/timeFormat';
import { UserAvatarBadge } from './UserAvatarBadge';
import { WardMembersPanel } from './WardMembersPanel';
import { useHistoryLayer } from '../hooks/useNavigationHistory';

interface AppDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: UserType | null;
  allUsers?: UserType[];
  wardMembers?: WardMemberRecord[];
  wardId?: string;
  wardName?: string;
  theme?: 'light' | 'dark';
  onToggleTheme?: () => void;
  onGoHome: () => void;
  onOpenNotifications: () => void;
  onOpenProfile?: () => void;
  onOpenPasswordModal?: () => void;
  onLogout?: () => void;
  unreadCount?: number;
  isSyncing?: boolean;
  apiUrl?: string;
  sheetUrl?: string;
  accentColor?: string;
  onSaveSettings?: (newApiUrl: string, newSheetUrl: string, newTheme: 'light' | 'dark') => void;
  onSetAccentColor?: (color: string) => void;
  onManualSync?: () => Promise<boolean>;
  onPullFromGoogleSheets?: () => Promise<{ success: boolean; message: string }>;
  onRestoreBackup?: (backupData: any) => void;
  onChangePasswordSubmit?: (oldPw: string, newPw: string) => Promise<{ success: boolean; message: string }>;
  onNavigateToUsers?: () => void;
  firebaseProjectId?: string;
  firebaseDatabaseId?: string;
  onTestFirebaseConnection?: () => Promise<{ ok: boolean; msg: string }>;
  canAccessAdmin?: boolean;
  onOpenAdminCenter?: () => void;
}


export const AppDrawer: React.FC<AppDrawerProps> = ({
  isOpen,
  onClose,
  currentUser,
  allUsers = [],
  wardMembers = [],
  wardId,
  wardName,
  theme = 'light',
  onToggleTheme,
  onGoHome,
  onOpenNotifications,
  onOpenProfile,
  onOpenPasswordModal,
  onLogout,
  unreadCount = 0,
  isSyncing = false,
  apiUrl,
  sheetUrl,
  accentColor,
  onSaveSettings,
  onSetAccentColor,
  onManualSync,
  onPullFromGoogleSheets,
  onRestoreBackup,
  onChangePasswordSubmit,
  onNavigateToUsers: _onNavigateToUsers,
  firebaseProjectId,
  firebaseDatabaseId,
  onTestFirebaseConnection,
  canAccessAdmin: _canAccessAdmin = false,
  onOpenAdminCenter: _onOpenAdminCenter,
}) => {
  void _canAccessAdmin;
  void _onOpenAdminCenter;
  void apiUrl;
  void sheetUrl;
  void accentColor;
  void onSaveSettings;
  void onSetAccentColor;
  void onManualSync;
  void onPullFromGoogleSheets;
  void onRestoreBackup;
  const [menuView, setMenuView] = useState<'main' | 'friends' | 'security' | 'firebase'>('main');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [dragOffset, setDragOffset] = useState<number>(0);
  const [isDraggingSheet, setIsDraggingSheet] = useState<boolean>(false);
  const dragStartYRef = useRef<number>(0);
  const dragStartTimeRef = useRef<number>(0);
  const dragOffsetRef = useRef<number>(0);
  const lastDragEndRef = useRef<number>(0);

  // Security View States
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isPasswordChanging, setIsPasswordChanging] = useState(false);
  const [passwordStatus, setPasswordStatus] = useState<{ ok: boolean; msg: string } | null>(null);

  // Firebase View States
  const [isTestingFirebase, setIsTestingFirebase] = useState(false);
  const [firebaseStatus, setFirebaseStatus] = useState<{ ok: boolean; msg: string } | null>(null);

  // Reset drawer sub-view & snap height when closing drawer; tick presence every 30s while open
  useEffect(() => {
    if (!isOpen) {
      setIsDraggingSheet(false);
      const t = window.setTimeout(() => {
        setMenuView('main');
        setDragOffset(0);
        dragOffsetRef.current = 0;
      }, 210);
      return () => window.clearTimeout(t);
    }
    setDragOffset(0);
    dragOffsetRef.current = 0;
    setNowMs(Date.now());
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, [isOpen]);

  const finishSheetDrag = React.useCallback((diff: number, elapsedMs: number) => {
    const velocity = diff / Math.max(1, elapsedMs);
    lastDragEndRef.current = performance.now();
    setIsDraggingSheet(false);
    if (diff > 80 || velocity > 0.45) {
      onClose();
    } else {
      setDragOffset(0);
      dragOffsetRef.current = 0;
    }
  }, [onClose]);

  const handleTouchStartSheet = (e: React.TouchEvent) => {
    if ((e.target as HTMLElement)?.closest('button, a, input, select, textarea, label')) return;
    dragStartYRef.current = e.touches[0].clientY;
    dragStartTimeRef.current = performance.now();
    dragOffsetRef.current = 0;
    setIsDraggingSheet(true);
  };

  const handleTouchMoveSheet = (e: React.TouchEvent) => {
    if (!isDraggingSheet) return;
    const rawDiff = e.touches[0].clientY - dragStartYRef.current;
    const diff = rawDiff > 0 ? rawDiff : 0;
    dragOffsetRef.current = diff;
    setDragOffset(diff);
  };

  const handleTouchEndSheet = () => {
    if (!isDraggingSheet) return;
    finishSheetDrag(dragOffsetRef.current, performance.now() - dragStartTimeRef.current);
  };

  const handleMouseDownSheet = (e: React.MouseEvent) => {
    if (typeof window !== 'undefined' && window.innerWidth >= 768) return;
    if ((e.target as HTMLElement)?.closest('button, a, input, select, textarea, label')) return;
    dragStartYRef.current = e.clientY;
    dragStartTimeRef.current = performance.now();
    dragOffsetRef.current = 0;
    setIsDraggingSheet(true);
  };

  useEffect(() => {
    if (!isDraggingSheet) return;
    const onMove = (e: MouseEvent) => {
      const rawDiff = e.clientY - dragStartYRef.current;
      const diff = rawDiff > 0 ? rawDiff : 0;
      dragOffsetRef.current = diff;
      setDragOffset(diff);
    };
    const onUp = () => {
      finishSheetDrag(dragOffsetRef.current, performance.now() - dragStartTimeRef.current);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [isDraggingSheet, finishSheetDrag]);

  // Layered Back Gesture (popstate): Back once returns from sub-view to main; back twice closes drawer
  useHistoryLayer({
    id: 'modal:app-drawer',
    isOpen,
    priority: 2,
    onClose: () => {
      setMenuView('main');
      onClose();
    },
  });
  useHistoryLayer({
    id: 'subview:app-drawer-panel',
    isOpen: isOpen && menuView !== 'main',
    priority: 1,
    onClose: () => setMenuView('main'),
  });

  const currentUid = currentUser?.uid || currentUser?.id || null;
  const resolvedMembers: WardMemberRecord[] = React.useMemo(() => {
    if (wardMembers.length > 0) return wardMembers;
    return allUsers.map((u) => ({
      uid: u.uid || u.id,
      wardId: wardId || 'ANES-MASTER',
      role: u.role === 'admin' ? 'admin' : 'staff',
      displayName: u.displayName || u.name,
      position: u.position,
      email: u.email ?? null,
      avatarUrl: u.avatarUrl ?? u.avatar ?? null,
      isOnline: u.id === currentUser?.id,
      lastSeen: u.last,
      updatedAt: u.last,
    }));
  }, [wardMembers, allUsers, wardId, currentUser?.id]);

  // Compute online colleagues count accurately (isOnline && lastSeen within 2 min)
  const onlineCount = resolvedMembers.filter(
    (m) => formatWardMemberPresence(m, currentUid, nowMs).isOnline
  ).length;

  const isMobileViewport = typeof window !== 'undefined' && window.innerWidth < 768;
  const mobileDragStyle: React.CSSProperties | undefined =
    isOpen && isMobileViewport && (isDraggingSheet || dragOffset > 0)
      ? {
          transform: `translate3d(0, ${Math.max(0, Math.round(dragOffset))}px, 0)`,
          ...(isDraggingSheet ? { transition: 'none' } : {}),
        }
      : undefined;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center md:items-stretch md:justify-end pointer-events-none">
      {/* Separate Dimming Backdrop */}
      <div
        aria-hidden="true"
        className={`fixed inset-0 bg-black/55 transition-opacity duration-200 ease-out ${
          isOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
        onClick={(e) => {
          if (e.target !== e.currentTarget) return;
          if (performance.now() - lastDragEndRef.current < 240) return;
          onClose();
        }}
      />
      {/* Interactive Bottom Sheet on Mobile (< md), Slide-over Right Side Drawer on Tablet & Desktop (md:+) */}
      <aside
        onClick={(e) => e.stopPropagation()}
        style={mobileDragStyle}
        className={`relative z-10 pointer-events-auto w-full max-w-lg md:max-w-[380px] md:w-[360px] max-h-[88dvh] md:max-h-full md:h-full rounded-t-[2rem] md:rounded-t-none md:rounded-l-3xl bg-white dark:bg-slate-900 border-t border-x md:border-t-0 md:border-y-0 md:border-l border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden transition-transform duration-200 ease-out will-change-transform select-none ${
          isOpen
            ? 'translate-y-0 md:translate-x-0'
            : 'translate-y-full md:translate-y-0 md:translate-x-full'
        }`}
      >
        {/* Mobile Drag Handle Area (Interactive Swipe Down) */}
        <div
          className="md:hidden w-full pt-3 pb-1 flex justify-center shrink-0 cursor-grab active:cursor-grabbing touch-none bg-white dark:bg-slate-900"
          onTouchStart={handleTouchStartSheet}
          onTouchMove={handleTouchMoveSheet}
          onTouchEnd={handleTouchEndSheet}
          onMouseDown={handleMouseDownSheet}
        >
          <div className="w-11 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>

        {/* VIEW 1: MAIN MENU */}
        {menuView === 'main' && (
          <div className="flex flex-col h-full min-h-0 bg-white dark:bg-slate-900">
            {/* Drawer Header */}
            <div
              className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-white dark:bg-slate-900 md:cursor-default cursor-grab active:cursor-grabbing flex-none"
              onTouchStart={handleTouchStartSheet}
              onTouchMove={handleTouchMoveSheet}
              onTouchEnd={handleTouchEndSheet}
              onMouseDown={handleMouseDownSheet}
            >
              <span className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                <Menu className="w-4 h-4 text-slate-600 dark:text-slate-300" />
                <span>เมนูระบบ</span>
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onClose();
                }}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 flex items-center justify-center cursor-pointer transition-colors"
                title="ปิดเมนู"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

          {/* Drawer Content */}
          <div className="flex-1 overflow-y-auto overscroll-contain p-4 space-y-2.5 bg-white dark:bg-slate-900">
            {/* 1) Profile Card */}
            {currentUser && (
              <div
                onClick={(e) => {
                  e.stopPropagation();
                  if (onOpenProfile) onOpenProfile();
                }}
                className="p-3 bg-slate-50 hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700/80 rounded-2xl border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-3 cursor-pointer transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <UserAvatarBadge user={currentUser} size="md" />
                  <div className="min-w-0">
                    <div className="font-bold text-xs sm:text-sm text-slate-900 dark:text-white truncate">
                      {currentUser.name}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      @{currentUser.username} ({currentUser.role === 'admin' ? 'Admin' : 'Staff'})
                    </p>
                  </div>
                </div>
                <span className="keep-white-surface px-2.5 py-1 rounded-xl bg-zinc-900 text-white dark:bg-white dark:text-zinc-950 font-semibold text-[11px] shrink-0">
                  แก้ไขโปรไฟล์
                </span>
              </div>
            )}

            {/* 2) เพื่อนในวอร์ด (Ward Members & Online Presence) */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setMenuView('friends');
              }}
              className="w-full px-3.5 py-3 rounded-2xl bg-slate-50 hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700/80 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer active:scale-[0.98]"
            >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-white/[0.05] border border-slate-200 dark:border-white/[0.06] text-slate-700 dark:text-zinc-200 flex items-center justify-center shrink-0">
                    <Users className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <span className="font-semibold text-sm text-slate-900 dark:text-zinc-100 block truncate">
                      เพื่อนในวอร์ด
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-zinc-400 block truncate">
                      ดูผู้ใช้ออนไลน์และสมาชิกห้องวอร์ด
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-700 dark:text-zinc-300 whitespace-nowrap shrink-0 tabular-nums">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                    <span>ออนไลน์ {onlineCount}</span>
                  </span>
                  <ChevronRight className="w-4 h-4 text-slate-400 dark:text-zinc-500" />
                </div>
              </button>

              {/* 5) ความปลอดภัย & รหัสผ่าน (Security Trigger) */}
              <button
                type="button"
                onClick={() => setMenuView('security')}
                className="w-full px-3 py-3 rounded-2xl hover:bg-[#f0f2f5] dark:hover:bg-[#3a3b3c] flex items-center justify-between gap-3 text-left transition-colors duration-150 cursor-pointer group active:scale-[0.98]"
              >
                <div className="flex items-center gap-3.5">
                  <div className="w-9 h-9 rounded-full bg-[#e4e6eb] dark:bg-[#3a3b3c] text-[#050505] dark:text-white flex items-center justify-center transition-colors group-hover:bg-[#d8dadf] dark:group-hover:bg-[#4e4f50]">
                    <Lock className="w-5 h-5" />
                  </div>
                  <div>
                    <span className="font-bold text-sm text-[#050505] dark:text-[#e4e6eb] group-hover:text-[#1877f2] transition-colors block">
                      ความปลอดภัย & รหัสผ่าน
                    </span>
                    <span className="text-[11px] text-[#65676b] dark:text-[#b0b3b8]">
                      เปลี่ยนรหัสผ่านส่วนตัว
                    </span>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-[#65676b] dark:text-[#b0b3b8] group-hover:translate-x-1 transition-transform" />
              </button>

              {/* 5.5) การเชื่อมต่อ Firebase (Firebase Connection Trigger) */}
              <button
                type="button"
                onClick={() => setMenuView('firebase')}
                className="w-full px-3 py-3 rounded-2xl hover:bg-[#f0f2f5] dark:hover:bg-[#3a3b3c] flex items-center justify-between gap-3 text-left transition-colors duration-150 cursor-pointer group active:scale-[0.98]"
              >
                <div className="flex items-center gap-3.5">
                  <div className="w-9 h-9 rounded-full bg-blue-50 dark:bg-blue-500/10 text-blue-500 flex items-center justify-center">
                    <RefreshCw className="w-5 h-5" />
                  </div>
                  <div>
                    <span className="font-bold text-sm text-[#050505] dark:text-[#e4e6eb] group-hover:text-blue-500 transition-colors block">
                      Firebase Cloud Sync
                    </span>
                    <span className="text-[11px] text-[#65676b] dark:text-[#b0b3b8]">
                      ตรวจสอบการเชื่อมต่อ และจัดการฐานข้อมูล
                    </span>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-[#65676b] dark:text-[#b0b3b8] group-hover:translate-x-1 transition-transform" />
              </button>


              {/* 6) สลับโหมดกลางวัน/กลางคืน */}
              <div className="px-3 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-white dark:bg-slate-700 flex items-center justify-center text-[#050505] dark:text-white shadow-2xs">
                    {theme === 'dark' ? <Moon className="w-4 h-4 text-sky-400" /> : <Sun className="w-4 h-4 text-amber-500" />}
                  </div>
                  <span className="text-xs font-bold text-[#050505] dark:text-[#e4e6eb]">
                    {theme === 'dark' ? 'โหมดกลางคืน (Dark)' : 'โหมดสว่าง (Light)'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    onToggleTheme?.();
                  }}
                  className="px-3 py-1 rounded-xl bg-white dark:bg-slate-700 text-[11px] font-bold text-[#050505] dark:text-white shadow-2xs hover:bg-slate-100 dark:hover:bg-slate-600 transition cursor-pointer"
                >
                  สลับ
                </button>
              </div>

              {/* 7) ปุ่มออกจากระบบ */}
              {onLogout && (
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      onLogout();
                      onClose();
                    }}
                    className="w-full px-3 py-3 rounded-2xl bg-rose-50 dark:bg-rose-950/30 text-rose-600 dark:text-rose-400 font-bold text-xs flex items-center justify-center gap-2 hover:bg-rose-100 dark:hover:bg-rose-900/40 transition active:scale-95 cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>ออกจากระบบ</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* VIEW 2: FRIENDS SUB-PANEL */}
        {menuView === 'friends' && (
          <div className="flex flex-col h-full min-h-0 bg-white dark:bg-slate-900">
            <div
              className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-white dark:bg-slate-900 md:cursor-default cursor-grab active:cursor-grabbing flex-none"
              onTouchStart={handleTouchStartSheet}
              onTouchMove={handleTouchMoveSheet}
              onTouchEnd={handleTouchEndSheet}
              onMouseDown={handleMouseDownSheet}
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setMenuView('main');
                }}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-zinc-200 text-xs font-semibold transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>ย้อนกลับ</span>
              </button>
              <span className="font-bold text-sm text-slate-900 dark:text-white">
                เพื่อนในวอร์ด ({resolvedMembers.length})
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onClose();
                }}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-zinc-300 flex items-center justify-center cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <WardMembersPanel
              members={resolvedMembers}
              currentUserUid={currentUid}
              wardName={wardName}
              wardId={wardId}
              isDark={theme === 'dark'}
            />
          </div>
        )}

        {/* VIEW 4: SECURITY SUB-PANEL */}
        {menuView === 'security' && (
          <div className="flex flex-col h-full bg-white dark:bg-slate-900">
            <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-900">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setMenuView('main');
                }}
                className="w-8 h-8 rounded-full bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 text-[#050505] dark:text-white flex items-center justify-center cursor-pointer transition"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <span className="font-extrabold text-sm text-[#050505] dark:text-white">
                ความปลอดภัย & รหัสผ่าน
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onClose();
                }}
                className="w-8 h-8 rounded-full bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 text-[#050505] dark:text-white flex items-center justify-center cursor-pointer transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
              {passwordStatus && (
                <div
                  className={`p-3 rounded-xl text-xs font-semibold ${
                    passwordStatus.ok
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-rose-100 text-rose-800'
                  }`}
                >
                  {passwordStatus.msg}
                </div>
              )}

              <div>
                <label className="text-xs font-bold text-[#050505] dark:text-white block mb-1">
                  รหัสผ่านเดิม
                </label>
                <input
                  type="password"
                  value={oldPassword}
                  onChange={(e) => setOldPassword(e.target.value)}
                  placeholder="รหัสผ่านปัจจุบัน"
                  className="w-full px-3 py-2 bg-[#f0f2f5] dark:bg-[#242526] text-xs rounded-xl border border-[#e4e6eb] dark:border-[#3a3b3c] outline-none focus:border-[#1877f2]"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-[#050505] dark:text-white block mb-1">
                  รหัสผ่านใหม่
                </label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="รหัสผ่านใหม่ (อย่างน้อย 4 ตัว)"
                  className="w-full px-3 py-2 bg-[#f0f2f5] dark:bg-[#242526] text-xs rounded-xl border border-[#e4e6eb] dark:border-[#3a3b3c] outline-none focus:border-[#1877f2]"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-[#050505] dark:text-white block mb-1">
                  ยืนยันรหัสผ่านใหม่
                </label>
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="กรอกรหัสผ่านใหม่อีกครั้ง"
                  className="w-full px-3 py-2 bg-[#f0f2f5] dark:bg-[#242526] text-xs rounded-xl border border-[#e4e6eb] dark:border-[#3a3b3c] outline-none focus:border-[#1877f2]"
                />
              </div>

              <button
                type="button"
                disabled={isPasswordChanging || !newPassword || newPassword !== confirmPassword}
                onClick={async () => {
                  if (!onChangePasswordSubmit) return;
                  setIsPasswordChanging(true);
                  setPasswordStatus(null);
                  try {
                    const res = await onChangePasswordSubmit(oldPassword, newPassword);
                    setPasswordStatus({ ok: res.success, msg: res.message });
                    if (res.success) {
                      setOldPassword('');
                      setNewPassword('');
                      setConfirmPassword('');
                      setTimeout(() => setMenuView('main'), 1500);
                    }
                  } catch (err: any) {
                    setPasswordStatus({ ok: false, msg: err.message || 'เกิดข้อผิดพลาด' });
                  } finally {
                    setIsPasswordChanging(false);
                  }
                }}
                className="w-full py-2.5 rounded-xl bg-[#1877f2] hover:bg-[#166fe5] text-white font-bold text-xs transition cursor-pointer flex items-center justify-center gap-1.5 shadow-xs disabled:opacity-50"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{isPasswordChanging ? 'กำลังตรวจสอบ...' : 'เปลี่ยนรหัสผ่าน'}</span>
              </button>
            </div>
          </div>
        )}

        {/* VIEW 5: FIREBASE SUB-PANEL */}
        {menuView === 'firebase' && (
          <div className="flex flex-col h-full bg-white dark:bg-slate-900">
            <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-900">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setMenuView('main');
                }}
                className="w-8 h-8 rounded-full bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 text-[#050505] dark:text-white flex items-center justify-center cursor-pointer transition"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <span className="font-extrabold text-sm text-[#050505] dark:text-white">
                Firebase Cloud Sync
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onClose();
                }}
                className="w-8 h-8 rounded-full bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 text-[#050505] dark:text-white flex items-center justify-center cursor-pointer transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
              <div className="p-4 bg-blue-50 dark:bg-blue-500/10 rounded-2xl border border-blue-100 dark:border-blue-500/20 text-center space-y-3">
                <div className="w-12 h-12 bg-white dark:bg-[#3a3b3c] rounded-full mx-auto flex items-center justify-center shadow-sm">
                  <RefreshCw className={`w-6 h-6 text-blue-500 ${isTestingFirebase ? 'animate-spin' : ''}`} />
                </div>
                <div className="space-y-1">
                  <p className="font-bold text-[#050505] dark:text-white">สถานะการเชื่อมต่อ</p>
                  <p className="text-[10px] text-slate-500">Firebase Firestore Real-time Database</p>
                </div>
              </div>

              {firebaseStatus && (
                <div className={`p-3 rounded-xl font-bold flex items-center gap-2 ${firebaseStatus.ok ? 'bg-emerald-50 text-emerald-600 border border-emerald-100' : 'bg-rose-50 text-rose-600 border border-rose-100'}`}>
                  {firebaseStatus.ok ? <Check className="w-4 h-4" /> : <X className="w-4 h-4" />}
                  <span>{firebaseStatus.msg}</span>
                </div>
              )}

              <div className="space-y-2">
                <p className="font-bold text-slate-400 uppercase tracking-widest text-[9px]">ข้อมูลโครงการ</p>
                <div className="p-3 bg-slate-50 dark:bg-[#242526] rounded-xl border border-slate-200 dark:border-[#3a3b3c] space-y-2">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Project ID:</span>
                    <span className="font-bold dark:text-white">{firebaseProjectId || 'N/A'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Database:</span>
                    <span className="font-bold dark:text-white truncate max-w-[150px]">{firebaseDatabaseId || '(default)'}</span>
                  </div>
                </div>
              </div>

              <div className="space-y-3 pt-2">
                <button
                  type="button"
                  disabled={isTestingFirebase}
                  onClick={async () => {
                    if (!onTestFirebaseConnection) return;
                    setIsTestingFirebase(true);
                    setFirebaseStatus(null);
                    try {
                      const res = await onTestFirebaseConnection();
                      setFirebaseStatus(res);
                    } catch (err: any) {
                      setFirebaseStatus({ ok: false, msg: err.message || 'เกิดข้อผิดพลาดในการทดสอบ' });
                    } finally {
                      setIsTestingFirebase(false);
                    }
                  }}
                  className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold transition flex items-center justify-center gap-2 shadow-lg shadow-blue-600/20 active:scale-95 disabled:opacity-50"
                >
                  <RefreshCw className={`w-4 h-4 ${isTestingFirebase ? 'animate-spin' : ''}`} />
                  <span>{isTestingFirebase ? 'กำลังทดสอบ...' : 'ทดสอบการเชื่อมต่อใหม่'}</span>
                </button>

                {firebaseProjectId && (
                  <a
                    href={`https://console.firebase.google.com/project/${firebaseProjectId}/firestore/databases/${firebaseDatabaseId || '(default)'}/data`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full py-3 rounded-xl bg-slate-100 dark:bg-[#3a3b3c] hover:bg-slate-200 dark:hover:bg-[#4e4f50] text-[#050505] dark:text-white font-bold transition flex items-center justify-center gap-2 border border-slate-200 dark:border-transparent"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>เปิด Firebase Console</span>
                  </a>
                )}
              </div>

              <div className="p-3 bg-amber-50 dark:bg-amber-500/10 rounded-xl border border-amber-100 dark:border-amber-500/20">
                <p className="text-amber-700 dark:text-amber-400 font-bold mb-1">หมายเหตุ:</p>
                <p className="text-[10px] text-amber-600/80 dark:text-amber-400/80 leading-relaxed">
                  ระบบจะซิงค์ข้อมูลกับระบบคลาวด์โดยอัตโนมัติเมื่อมีการเปลี่ยนแปลง หากสถานะขึ้นว่าผิดปกติ กรุณาตรวจสอบอินเทอร์เน็ตหรือการตั้งค่าสิทธิ์เข้าถึง
                </p>
              </div>
            </div>
          </div>
        )}

      </aside>
    </div>
  );
};
