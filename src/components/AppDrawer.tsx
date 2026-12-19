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


export const AppDrawer: React.FC<AppDrawerProps> = React.memo(({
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
  const asideRef = useRef<HTMLElement | null>(null);
  const isDraggingSheetRef = useRef<boolean>(false);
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

  const resetDrawerTransform = React.useCallback(() => {
    dragOffsetRef.current = 0;
    if (asideRef.current) {
      asideRef.current.style.transition = '';
      asideRef.current.style.transform = '';
    }
  }, []);

  // Reset drawer sub-view & snap height when closing drawer; tick presence every 30s while open
  useEffect(() => {
    if (!isOpen) {
      isDraggingSheetRef.current = false;
      const t = window.setTimeout(() => {
        setMenuView('main');
        resetDrawerTransform();
      }, 210);
      return () => window.clearTimeout(t);
    }
    resetDrawerTransform();
    setNowMs(Date.now());
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, [isOpen, resetDrawerTransform]);

  const applyDrawerDragTransform = React.useCallback((diff: number) => {
    if (asideRef.current) {
      asideRef.current.style.transition = 'none';
      asideRef.current.style.transform = `translate3d(0, ${Math.max(0, Math.round(diff))}px, 0)`;
    }
  }, []);

  const finishSheetDrag = React.useCallback((diff: number, elapsedMs: number) => {
    const velocity = diff / Math.max(1, elapsedMs);
    lastDragEndRef.current = performance.now();
    isDraggingSheetRef.current = false;
    resetDrawerTransform();
    if (diff > 80 || velocity > 0.45) {
      onClose();
    }
  }, [onClose, resetDrawerTransform]);

  const handleTouchStartSheet = (e: React.TouchEvent) => {
    if ((e.target as HTMLElement)?.closest('button, a, input, select, textarea, label')) return;
    dragStartYRef.current = e.touches[0].clientY;
    dragStartTimeRef.current = performance.now();
    dragOffsetRef.current = 0;
    isDraggingSheetRef.current = true;
  };

  const handleTouchMoveSheet = (e: React.TouchEvent) => {
    if (!isDraggingSheetRef.current) return;
    const rawDiff = e.touches[0].clientY - dragStartYRef.current;
    const diff = rawDiff > 0 ? rawDiff : 0;
    dragOffsetRef.current = diff;
    applyDrawerDragTransform(diff);
  };

  const handleTouchEndSheet = () => {
    if (!isDraggingSheetRef.current) return;
    finishSheetDrag(dragOffsetRef.current, performance.now() - dragStartTimeRef.current);
  };

  const handleMouseDownSheet = (e: React.MouseEvent) => {
    if (typeof window !== 'undefined' && window.innerWidth >= 768) return;
    if ((e.target as HTMLElement)?.closest('button, a, input, select, textarea, label')) return;
    dragStartYRef.current = e.clientY;
    dragStartTimeRef.current = performance.now();
    dragOffsetRef.current = 0;
    isDraggingSheetRef.current = true;
    const onMove = (moveEvt: MouseEvent) => {
      if (!isDraggingSheetRef.current) return;
      const rawDiff = moveEvt.clientY - dragStartYRef.current;
      const diff = rawDiff > 0 ? rawDiff : 0;
      dragOffsetRef.current = diff;
      applyDrawerDragTransform(diff);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      if (!isDraggingSheetRef.current) return;
      finishSheetDrag(dragOffsetRef.current, performance.now() - dragStartTimeRef.current);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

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
        ref={asideRef}
        onClick={(e) => e.stopPropagation()}
        className={`relative z-10 pointer-events-auto w-full max-w-lg md:max-w-[380px] md:w-[360px] h-[88dvh] max-h-[88dvh] md:max-h-full md:h-full rounded-t-[2rem] md:rounded-t-none md:rounded-l-2xl bg-white dark:bg-[#141416] border-t border-x md:border-t-0 md:border-y-0 md:border-l border-slate-200 dark:border-white/[0.08] shadow-2xl flex flex-col overflow-hidden transition-transform duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform ${
          isOpen
            ? 'translate-y-0 md:translate-x-0'
            : 'translate-y-full md:translate-y-0 md:translate-x-full'
        }`}
      >
        {/* Mobile Drag Handle Area (Interactive Swipe Down) */}
        <div
          className="md:hidden w-full pt-3 pb-1 flex justify-center shrink-0 cursor-grab active:cursor-grabbing touch-none bg-white dark:bg-[#141416]"
          onTouchStart={handleTouchStartSheet}
          onTouchMove={handleTouchMoveSheet}
          onTouchEnd={handleTouchEndSheet}
          onMouseDown={handleMouseDownSheet}
        >
          <div className="w-11 h-1 rounded-full bg-slate-300 dark:bg-white/20" />
        </div>

        {/* VIEW 1: MAIN MENU */}
        {menuView === 'main' && (
          <div key="drawer-main" className="tab-content-enter flex flex-col flex-1 min-h-0 bg-white dark:bg-[#141416]">
            {/* Drawer Header */}
            <div
              className="px-5 py-3.5 border-b border-slate-200/80 dark:border-white/[0.07] flex items-center justify-between bg-white dark:bg-[#141416] md:cursor-default cursor-grab active:cursor-grabbing flex-none"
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
                className="hidden md:flex w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.06] dark:hover:bg-white/[0.12] text-slate-600 dark:text-zinc-300 items-center justify-center cursor-pointer transition-colors"
                title="ปิดเมนู"
                aria-label="ปิดเมนู"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

          {/* Drawer Content */}
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y p-4 space-y-2 bg-white dark:bg-[#141416]">
            {/* 1) Profile Card */}
            {currentUser && (
              <div
                onClick={(e) => {
                  e.stopPropagation();
                  if (onOpenProfile) onOpenProfile();
                }}
                className="p-3 bg-slate-50 hover:bg-slate-100 dark:bg-[#1C1D1F] dark:hover:bg-[#232427] rounded-2xl border border-slate-200/80 dark:border-white/[0.07] flex items-center justify-between gap-3 cursor-pointer transition-colors tap-press"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <UserAvatarBadge user={currentUser} size="md" />
                  <div className="min-w-0">
                    <div className="font-semibold text-[13px] sm:text-sm text-slate-900 dark:text-[#E3E3E3] truncate">
                      {currentUser.name}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-zinc-300 truncate mt-0.5">
                      {currentUser.position || (currentUser.role === 'admin' ? 'ผู้ดูแลระบบ' : 'เจ้าหน้าที่')}
                    </p>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-lg bg-neutral-900 text-white dark:bg-[#282A2C] dark:border dark:border-white/15 dark:text-[#E3E3E3] font-semibold text-xs shrink-0">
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
              className="w-full px-3.5 py-3 rounded-2xl bg-slate-50 hover:bg-slate-100 dark:bg-[#1C1D1F] dark:hover:bg-[#232427] border border-slate-200/80 dark:border-white/[0.07] flex items-center justify-between gap-3 text-left transition-colors cursor-pointer tap-press"
            >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-white dark:bg-white/[0.05] border border-slate-200/80 dark:border-white/[0.06] text-slate-700 dark:text-zinc-300 flex items-center justify-center shrink-0">
                    <Users className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <span className="font-semibold text-sm text-slate-900 dark:text-[#E3E3E3] block truncate">
                      เพื่อนในวอร์ด
                    </span>
                    <span className="text-xs text-slate-500 dark:text-zinc-300 block truncate">
                      ดูผู้ใช้ออนไลน์และสมาชิกห้องวอร์ด
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs font-medium text-slate-500 dark:text-zinc-300 whitespace-nowrap shrink-0 tabular-nums">
                    ออนไลน์ {onlineCount}
                  </span>
                  <ChevronRight className="w-4 h-4 text-slate-400 dark:text-zinc-400" />
                </div>
              </button>

              {/* สถานะการเชื่อมต่อระบบ (แสดงเฉพาะผู้ดูแลระบบ) */}
              {currentUser?.role === 'admin' && (
                <button
                  type="button"
                  onClick={() => setMenuView('firebase')}
                  className="w-full px-3.5 py-3 rounded-2xl bg-slate-50 hover:bg-slate-100 dark:bg-[#1C1D1F] dark:hover:bg-[#232427] border border-slate-200/80 dark:border-white/[0.07] flex items-center justify-between gap-3 text-left transition-colors cursor-pointer tap-press"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-white dark:bg-white/[0.05] border border-slate-200/80 dark:border-white/[0.06] text-slate-700 dark:text-zinc-300 flex items-center justify-center shrink-0">
                      <RefreshCw className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <span className="font-semibold text-sm text-slate-900 dark:text-[#E3E3E3] block truncate">
                        สถานะการซิงค์ข้อมูล (ผู้ดูแล)
                      </span>
                      <span className="text-xs text-slate-500 dark:text-zinc-300 block truncate">
                        ตรวจสอบการเชื่อมต่อฐานข้อมูล
                      </span>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400 dark:text-zinc-400 shrink-0" />
                </button>
              )}


              {/* 6) สลับโหมดกลางวัน/กลางคืน */}
              <div className="px-3.5 py-2.5 rounded-2xl bg-slate-50 dark:bg-[#1C1D1F] border border-slate-200/80 dark:border-white/[0.07] flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-white dark:bg-white/[0.05] border border-slate-200/80 dark:border-white/[0.06] flex items-center justify-center text-slate-700 dark:text-zinc-200">
                    {theme === 'dark' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
                  </div>
                  <span className="text-[13px] font-semibold text-slate-900 dark:text-[#E3E3E3]">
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
                  className="px-3 py-1.5 rounded-lg bg-white dark:bg-white/[0.08] border border-slate-200/80 dark:border-white/[0.1] text-xs font-semibold text-slate-800 dark:text-zinc-100 hover:bg-slate-100 dark:hover:bg-white/[0.14] transition-colors cursor-pointer tap-press"
                >
                  สลับ
                </button>
              </div>

              {/* 7) ปุ่มออกจากระบบ */}
              {onLogout && (
                <div className="pt-2 mt-2 border-t border-slate-200/70 dark:border-white/[0.06]">
                  <button
                    type="button"
                    onClick={() => {
                      onLogout();
                      onClose();
                    }}
                    className="w-full px-3 py-2.5 rounded-xl bg-transparent hover:bg-rose-50 dark:hover:bg-rose-500/10 text-rose-600 dark:text-[#F28B82] font-semibold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer tap-press border border-slate-200/80 dark:border-white/[0.08] hover:border-rose-200 dark:hover:border-rose-500/25"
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
          <div key="drawer-friends" className="tab-content-enter flex flex-col flex-1 min-h-0 bg-white dark:bg-[#141416]">
            <div
              className="px-5 py-3 border-b border-slate-200/80 dark:border-white/[0.07] flex items-center justify-between bg-white dark:bg-[#141416] md:cursor-default cursor-grab active:cursor-grabbing flex-none"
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
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.06] dark:hover:bg-white/[0.12] border border-slate-200/80 dark:border-white/[0.08] text-slate-700 dark:text-zinc-200 text-xs font-semibold transition-colors cursor-pointer tap-press"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>ย้อนกลับ</span>
              </button>
              <span className="font-bold text-sm text-slate-900 dark:text-[#E3E3E3]">
                เพื่อนในวอร์ด ({resolvedMembers.length})
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onClose();
                }}
                aria-label="ปิดเมนู"
                className="hidden md:flex w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.06] dark:hover:bg-white/[0.12] text-slate-700 dark:text-zinc-300 items-center justify-center cursor-pointer transition-colors"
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
          <div key="drawer-security" className="tab-content-enter flex flex-col flex-1 min-h-0 bg-white dark:bg-[#141416]">
            <div className="px-4 py-3.5 border-b border-slate-200/80 dark:border-white/[0.07] flex items-center justify-between bg-white dark:bg-[#141416]">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setMenuView('main');
                }}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.06] dark:hover:bg-white/[0.12] text-slate-700 dark:text-zinc-200 flex items-center justify-center cursor-pointer transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <span className="font-bold text-sm text-slate-900 dark:text-[#E3E3E3]">
                ความปลอดภัย & รหัสผ่าน
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onClose();
                }}
                aria-label="ปิดเมนู"
                className="hidden md:flex w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.06] dark:hover:bg-white/[0.12] text-slate-700 dark:text-zinc-200 items-center justify-center cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y p-4 space-y-3.5">
              {passwordStatus && (
                <div
                  className={`p-3 rounded-xl text-xs font-semibold ${
                    passwordStatus.ok
                      ? 'bg-emerald-500/12 text-emerald-700 dark:text-[#81C995]'
                      : 'bg-rose-500/12 text-rose-700 dark:text-[#F28B82]'
                  }`}
                >
                  {passwordStatus.msg}
                </div>
              )}

              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-zinc-300 block mb-1">
                  รหัสผ่านเดิม
                </label>
                <input
                  type="password"
                  value={oldPassword}
                  onChange={(e) => setOldPassword(e.target.value)}
                  placeholder="รหัสผ่านปัจจุบัน"
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-[#1C1D1F] text-xs rounded-xl border border-slate-200 dark:border-white/[0.09] outline-none focus:border-slate-500 dark:focus:border-white/30"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-zinc-300 block mb-1">
                  รหัสผ่านใหม่
                </label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="รหัสผ่านใหม่ (อย่างน้อย 4 ตัว)"
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-[#1C1D1F] text-xs rounded-xl border border-slate-200 dark:border-white/[0.09] outline-none focus:border-slate-500 dark:focus:border-white/30"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-zinc-300 block mb-1">
                  ยืนยันรหัสผ่านใหม่
                </label>
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="กรอกรหัสผ่านใหม่อีกครั้ง"
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-[#1C1D1F] text-xs rounded-xl border border-slate-200 dark:border-white/[0.09] outline-none focus:border-slate-500 dark:focus:border-white/30"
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
                className="w-full py-2.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 dark:bg-[#282A2C] dark:hover:bg-[#333538] dark:border dark:border-white/15 text-white dark:text-[#E3E3E3] font-semibold text-xs transition-colors cursor-pointer flex items-center justify-center gap-1.5 tap-press disabled:opacity-50"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{isPasswordChanging ? 'กำลังตรวจสอบ...' : 'เปลี่ยนรหัสผ่าน'}</span>
              </button>
            </div>
          </div>
        )}

        {/* VIEW 5: FIREBASE SUB-PANEL */}
        {menuView === 'firebase' && (
          <div key="drawer-firebase" className="tab-content-enter flex flex-col flex-1 min-h-0 bg-white dark:bg-[#141416]">
            <div className="px-4 py-3.5 border-b border-slate-200/80 dark:border-white/[0.07] flex items-center justify-between bg-white dark:bg-[#141416]">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setMenuView('main');
                }}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.06] dark:hover:bg-white/[0.12] text-slate-700 dark:text-zinc-200 flex items-center justify-center cursor-pointer transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <span className="font-bold text-sm text-slate-900 dark:text-[#E3E3E3]">
                สถานะการซิงค์ข้อมูล
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onClose();
                }}
                aria-label="ปิดเมนู"
                className="hidden md:flex w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.06] dark:hover:bg-white/[0.12] text-slate-700 dark:text-zinc-200 items-center justify-center cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y p-4 space-y-4 text-xs">
              <div className="p-4 bg-slate-50 dark:bg-[#1C1D1F] rounded-2xl border border-slate-200/80 dark:border-white/[0.07] text-center space-y-2.5">
                <div className="w-11 h-11 bg-white dark:bg-white/[0.06] border border-slate-200/80 dark:border-white/[0.08] rounded-xl mx-auto flex items-center justify-center">
                  <RefreshCw className={`w-5 h-5 text-slate-700 dark:text-zinc-200 ${isTestingFirebase ? 'animate-spin' : ''}`} />
                </div>
                <div className="space-y-0.5">
                  <p className="font-semibold text-slate-900 dark:text-[#E3E3E3]">สถานะการเชื่อมต่อฐานข้อมูล</p>
                  <p className="text-xs text-slate-500 dark:text-zinc-300">ซิงค์ข้อมูลแบบเรียลไทม์อัตโนมัติ</p>
                </div>
              </div>

              {firebaseStatus && (
                <div className={`p-3 rounded-xl font-semibold flex items-center gap-2 ${firebaseStatus.ok ? 'bg-emerald-500/12 text-emerald-700 dark:text-[#81C995]' : 'bg-rose-500/12 text-rose-700 dark:text-[#F28B82]'}`}>
                  {firebaseStatus.ok ? <Check className="w-4 h-4" /> : <X className="w-4 h-4" />}
                  <span>{firebaseStatus.msg}</span>
                </div>
              )}

              <div className="space-y-2">
                <p className="font-semibold text-slate-500 dark:text-zinc-300 text-xs">ข้อมูลโครงการ</p>
                <div className="p-3 bg-slate-50 dark:bg-[#1C1D1F] rounded-xl border border-slate-200/80 dark:border-white/[0.07] space-y-2">
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500 dark:text-zinc-400">Project ID</span>
                    <span className="font-semibold text-slate-900 dark:text-[#E3E3E3] truncate">{firebaseProjectId || 'N/A'}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500 dark:text-zinc-400">Database</span>
                    <span className="font-semibold text-slate-900 dark:text-[#E3E3E3] truncate max-w-[160px]">{firebaseDatabaseId || '(default)'}</span>
                  </div>
                </div>
              </div>

              <div className="space-y-2.5 pt-1">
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
                  className="w-full py-2.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 dark:bg-[#282A2C] dark:hover:bg-[#333538] dark:border dark:border-white/15 text-white dark:text-[#E3E3E3] font-semibold transition-colors flex items-center justify-center gap-2 tap-press disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw className={`w-4 h-4 ${isTestingFirebase ? 'animate-spin' : ''}`} />
                  <span>{isTestingFirebase ? 'กำลังทดสอบ...' : 'ทดสอบการเชื่อมต่อใหม่'}</span>
                </button>

                {firebaseProjectId && (
                  <a
                    href={`https://console.firebase.google.com/project/${firebaseProjectId}/firestore/databases/${firebaseDatabaseId || '(default)'}/data`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full py-2.5 rounded-xl bg-slate-100 dark:bg-white/[0.06] hover:bg-slate-200 dark:hover:bg-white/[0.11] text-slate-800 dark:text-zinc-200 font-semibold transition-colors flex items-center justify-center gap-2 border border-slate-200/80 dark:border-white/[0.08]"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>เปิด Firebase Console</span>
                  </a>
                )}
              </div>

              <p className="text-xs text-slate-500 dark:text-zinc-300 leading-relaxed pt-1">
                ระบบจะซิงค์ข้อมูลอัตโนมัติเมื่อมีการเปลี่ยนแปลง หากพบสถานะผิดปกติ กรุณาตรวจสอบการเชื่อมต่ออินเทอร์เน็ต
              </p>
            </div>
          </div>
        )}

      </aside>
    </div>
  );
});
