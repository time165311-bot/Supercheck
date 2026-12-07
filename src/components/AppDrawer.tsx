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
  FileSpreadsheet,
  FolderDown,
  FolderUp,
  ExternalLink,
  RefreshCw,
  Lock,
  Check,
  Download,
  Settings,
} from 'lucide-react';
import { User as UserType, WardMemberRecord } from '../types';
import { formatWardMemberPresence } from '../utils/timeFormat';
import { UserAvatarBadge } from './UserAvatarBadge';
import { WardMembersPanel } from './WardMembersPanel';
import { useHistoryLayer } from '../hooks/useNavigationHistory';
import { downloadBackupFile, importFullBackup } from '../services/storage';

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
  const [menuView, setMenuView] = useState<'main' | 'friends' | 'settings' | 'security' | 'firebase'>('main');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Settings View States
  const [localApiUrl, setLocalApiUrl] = useState(apiUrl || '');
  const [localSheetUrl, setLocalSheetUrl] = useState(sheetUrl || '');
  const [isSettingsSaving, setIsSettingsSaving] = useState(false);
  const [backupStatus, setBackupStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Security View States
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isPasswordChanging, setIsPasswordChanging] = useState(false);
  const [passwordStatus, setPasswordStatus] = useState<{ ok: boolean; msg: string } | null>(null);

  // Firebase View States
  const [isTestingFirebase, setIsTestingFirebase] = useState(false);
  const [firebaseStatus, setFirebaseStatus] = useState<{ ok: boolean; msg: string } | null>(null);

  // Sync local settings states when props change
  useEffect(() => {
    if (apiUrl) setLocalApiUrl(apiUrl);
    if (sheetUrl) setLocalSheetUrl(sheetUrl);
  }, [apiUrl, sheetUrl, isOpen]);

  // Reset drawer sub-view when closing drawer & tick presence every 30s while open
  useEffect(() => {
    if (!isOpen) {
      setMenuView('main');
      return;
    }
    setNowMs(Date.now());
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, [isOpen]);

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
    <>
      {/* Backdrop */}
      <div
        className={`fixed inset-0 z-50 flex items-end justify-center md:items-stretch md:justify-end bg-black/55 transition-opacity duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${
          isOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
        onClick={onClose}
      >
        {/* Bottom Sheet on Mobile (< md), Slide-over Right Side Drawer on Tablet & Desktop (md:+) */}
        <aside
          onClick={(e) => e.stopPropagation()}
          className={`w-full max-w-lg md:max-w-[380px] md:w-[360px] max-h-[85dvh] md:max-h-full md:h-full rounded-t-[2rem] md:rounded-t-none md:rounded-l-3xl bg-white dark:bg-[#18191a] border-t border-x md:border-t-0 md:border-y-0 md:border-l border-[#E4E6EB] dark:border-[#3a3b3c] shadow-2xl flex flex-col overflow-hidden transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] will-change-transform select-none ${
            isOpen
              ? 'translate-y-0 md:translate-x-0'
              : 'translate-y-full md:translate-y-0 md:translate-x-full'
          }`}
        >
          {/* Mobile Drag Indicator */}
          <div className="md:hidden w-full pt-2.5 pb-0.5 flex justify-center shrink-0">
            <div className="w-11 h-1.5 rounded-full bg-slate-300 dark:bg-[#3a3b3c]" />
          </div>

          {/* VIEW 1: MAIN MENU */}
          {menuView === 'main' && (
            <div className="flex flex-col h-full animate-in fade-in slide-in-from-left-4 duration-250">
              {/* Drawer Header */}
              <div className="px-4 py-3.5 border-b border-[#e4e6eb] dark:border-[#3a3b3c] flex items-center justify-between bg-[#f0f2f5] dark:bg-[#18191a]">
                <span className="font-extrabold text-sm text-[#050505] dark:text-white flex items-center gap-2">
                  <Menu className="w-4 h-4 text-[#1877f2]" />
                  <span>เมนูระบบ (Menu)</span>
                </span>
                <button
                  type="button"
                  onClick={onClose}
                  className="w-8 h-8 rounded-full bg-[#e4e6eb] hover:bg-[#d8dadf] dark:bg-[#3a3b3c] dark:hover:bg-[#4e4f50] text-[#050505] dark:text-white flex items-center justify-center cursor-pointer transition"
                  title="ปิดเมนู"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

            {/* Drawer Content */}
            <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
              {/* 1) Profile Card */}
              {currentUser && (
                <div
                  onClick={() => {
                    if (onOpenProfile) onOpenProfile();
                  }}
                  className="p-3 bg-gradient-to-r from-blue-50/80 to-indigo-50/80 dark:from-[#1877f2]/15 dark:to-purple-950/30 hover:bg-blue-100/70 dark:hover:bg-[#1877f2]/25 rounded-2xl border border-blue-100 dark:border-[#1877f2]/30 flex items-center justify-between gap-3 cursor-pointer transition group"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <UserAvatarBadge user={currentUser} size="md" />
                    <div className="min-w-0">
                      <div className="font-extrabold text-xs sm:text-sm text-[#050505] dark:text-white truncate group-hover:text-[#1877f2] transition-colors">
                        {currentUser.name}
                      </div>
                      <p className="text-[11px] text-[#65676b] dark:text-[#b0b3b8] truncate mt-0.5">
                        @{currentUser.username} ({currentUser.role === 'admin' ? 'Admin' : 'Staff'})
                      </p>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-xl bg-[#1877f2] text-white font-bold text-[11px] shrink-0 hover:bg-[#166fe5] transition shadow-2xs">
                    แก้ไขโปรไฟล์
                  </span>
                </div>
              )}

              {/* 2) เพื่อนในวอร์ด (Ward Members & Online Presence) */}
              <button
                type="button"
                onClick={() => setMenuView('friends')}
                className="w-full px-3 py-3 rounded-2xl hover:bg-[#f0f2f5] dark:hover:bg-[#3a3b3c] flex items-center justify-between gap-3 text-left transition-colors duration-150 cursor-pointer group active:scale-[0.98]"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-9 h-9 rounded-full bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <Users className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <span className="font-bold text-sm text-[#050505] dark:text-[#e4e6eb] group-hover:text-[#1877f2] transition-colors block truncate">
                      เพื่อนในวอร์ด
                    </span>
                    <span className="text-[11px] text-[#65676b] dark:text-[#b0b3b8] block truncate">
                      ดูผู้ใช้ออนไลน์และสมาชิกห้องวอร์ด
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 whitespace-nowrap shrink-0 tabular-nums">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    <span>ออนไลน์ {onlineCount} คน</span>
                  </span>
                  <ChevronRight className="w-4 h-4 text-[#65676b] dark:text-[#b0b3b8] group-hover:translate-x-1 transition-transform" />
                </div>
              </button>

              {/* 3) ตั้งค่าระบบ (Settings Trigger) */}
              <button
                type="button"
                onClick={() => setMenuView('settings')}
                className="w-full px-3 py-3 rounded-2xl hover:bg-[#f0f2f5] dark:hover:bg-[#3a3b3c] flex items-center justify-between gap-3 text-left transition-colors duration-150 cursor-pointer group active:scale-[0.98]"
              >
                <div className="flex items-center gap-3.5">
                  <div className="w-9 h-9 rounded-full bg-[#e4e6eb] dark:bg-[#3a3b3c] text-[#050505] dark:text-white flex items-center justify-center transition-colors group-hover:bg-[#d8dadf] dark:group-hover:bg-[#4e4f50]">
                    <Settings className="w-5 h-5" />
                  </div>
                  <div>
                    <span className="font-bold text-sm text-[#050505] dark:text-[#e4e6eb] group-hover:text-[#1877f2] transition-colors block">
                      ตั้งค่าระบบ
                    </span>
                    <span className="text-[11px] text-[#65676b] dark:text-[#b0b3b8]">
                      Google Sheet, API URL, สำรองข้อมูล
                    </span>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-[#65676b] dark:text-[#b0b3b8] group-hover:translate-x-1 transition-transform" />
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
              <div className="px-3 py-2.5 rounded-2xl bg-[#f0f2f5] dark:bg-[#242526] flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-white dark:bg-[#3a3b3c] flex items-center justify-center text-[#050505] dark:text-white shadow-2xs">
                    {theme === 'dark' ? <Moon className="w-4 h-4 text-sky-400" /> : <Sun className="w-4 h-4 text-amber-500" />}
                  </div>
                  <span className="text-xs font-bold text-[#050505] dark:text-[#e4e6eb]">
                    {theme === 'dark' ? 'โหมดกลางคืน (Dark)' : 'โหมดสว่าง (Light)'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onToggleTheme}
                  className="px-3 py-1 rounded-xl bg-white dark:bg-[#3a3b3c] text-[11px] font-bold text-[#050505] dark:text-white shadow-2xs hover:bg-slate-100 dark:hover:bg-[#4e4f50] transition cursor-pointer"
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
          <div className="flex flex-col h-full animate-in fade-in slide-in-from-right-4 duration-250">
            <div className="px-4 py-3.5 border-b border-[#e4e6eb] dark:border-[#3a3b3c] flex items-center justify-between bg-[#f0f2f5] dark:bg-[#18191a]">
              <button
                type="button"
                onClick={() => setMenuView('main')}
                className="w-8 h-8 rounded-full bg-[#e4e6eb] hover:bg-[#d8dadf] dark:bg-[#3a3b3c] text-[#050505] dark:text-white flex items-center justify-center cursor-pointer transition"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <span className="font-extrabold text-sm text-[#050505] dark:text-white">
                เพื่อนในวอร์ด ({resolvedMembers.length})
              </span>
              <button
                type="button"
                onClick={onClose}
                className="w-8 h-8 rounded-full bg-[#e4e6eb] hover:bg-[#d8dadf] dark:bg-[#3a3b3c] text-[#050505] dark:text-white flex items-center justify-center cursor-pointer transition"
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

        {/* VIEW 3: SETTINGS SUB-PANEL */}
        {menuView === 'settings' && (
          <div className="flex flex-col h-full animate-in fade-in slide-in-from-right-4 duration-250">
            <div className="px-4 py-3.5 border-b border-[#e4e6eb] dark:border-[#3a3b3c] flex items-center justify-between bg-[#f0f2f5] dark:bg-[#18191a]">
              <button
                type="button"
                onClick={() => setMenuView('main')}
                className="w-8 h-8 rounded-full bg-[#e4e6eb] hover:bg-[#d8dadf] dark:bg-[#3a3b3c] text-[#050505] dark:text-white flex items-center justify-center cursor-pointer transition"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <span className="font-extrabold text-sm text-[#050505] dark:text-white">
                ตั้งค่าระบบ
              </span>
              <button
                type="button"
                onClick={onClose}
                className="w-8 h-8 rounded-full bg-[#e4e6eb] hover:bg-[#d8dadf] dark:bg-[#3a3b3c] text-[#050505] dark:text-white flex items-center justify-center cursor-pointer transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
              <div>
                <label className="font-bold text-[#050505] dark:text-white block mb-1">
                  Google Sheet URL
                </label>
                <input
                  type="text"
                  value={localSheetUrl}
                  onChange={(e) => setLocalSheetUrl(e.target.value)}
                  placeholder="https://docs.google.com/spreadsheets/d/..."
                  className="w-full px-3 py-2 bg-[#f0f2f5] dark:bg-[#242526] text-xs rounded-xl border border-[#e4e6eb] dark:border-[#3a3b3c] outline-none focus:border-[#1877f2]"
                />
              </div>

              <div>
                <label className="font-bold text-[#050505] dark:text-white block mb-1">
                  Google Apps Script (Web App URL)
                </label>
                <input
                  type="text"
                  value={localApiUrl}
                  onChange={(e) => setLocalApiUrl(e.target.value)}
                  placeholder="https://script.google.com/macros/s/..."
                  className="w-full px-3 py-2 bg-[#f0f2f5] dark:bg-[#242526] text-xs rounded-xl border border-[#e4e6eb] dark:border-[#3a3b3c] outline-none focus:border-[#1877f2]"
                />
              </div>

              <button
                type="button"
                onClick={() => {
                  setIsSettingsSaving(true);
                  if (onSaveSettings) onSaveSettings(localApiUrl, localSheetUrl, theme);
                  setTimeout(() => {
                    setIsSettingsSaving(false);
                    setMenuView('main');
                  }, 600);
                }}
                className="w-full py-2.5 rounded-xl bg-[#1877f2] hover:bg-[#166fe5] text-white font-bold text-xs transition cursor-pointer flex items-center justify-center gap-1.5 shadow-xs"
              >
                <Check className="w-4 h-4" />
                <span>{isSettingsSaving ? 'กำลังบันทึก...' : 'บันทึกการตั้งค่า'}</span>
              </button>

              <hr className="border-[#e4e6eb] dark:border-[#3a3b3c]" />

              {/* สำรองข้อมูล JSON */}
              <div className="space-y-2">
                <label className="font-bold text-[#050505] dark:text-white block">
                  สำรองและกู้คืนข้อมูล
                </label>
                <button
                  type="button"
                  onClick={() => downloadBackupFile()}
                  className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-[#242526] hover:bg-slate-200 text-[#050505] dark:text-white font-semibold text-xs flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>ดาวน์โหลดไฟล์สำรองข้อมูล (JSON)</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* VIEW 4: SECURITY SUB-PANEL */}
        {menuView === 'security' && (
          <div className="flex flex-col h-full animate-in fade-in slide-in-from-right-4 duration-250">
            <div className="px-4 py-3.5 border-b border-[#e4e6eb] dark:border-[#3a3b3c] flex items-center justify-between bg-[#f0f2f5] dark:bg-[#18191a]">
              <button
                type="button"
                onClick={() => setMenuView('main')}
                className="w-8 h-8 rounded-full bg-[#e4e6eb] hover:bg-[#d8dadf] dark:bg-[#3a3b3c] text-[#050505] dark:text-white flex items-center justify-center cursor-pointer transition"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <span className="font-extrabold text-sm text-[#050505] dark:text-white">
                ความปลอดภัย & รหัสผ่าน
              </span>
              <button
                type="button"
                onClick={onClose}
                className="w-8 h-8 rounded-full bg-[#e4e6eb] hover:bg-[#d8dadf] dark:bg-[#3a3b3c] text-[#050505] dark:text-white flex items-center justify-center cursor-pointer transition"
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
          <div className="flex flex-col h-full animate-in fade-in slide-in-from-right-4 duration-250">
            <div className="px-4 py-3.5 border-b border-[#e4e6eb] dark:border-[#3a3b3c] flex items-center justify-between bg-[#f0f2f5] dark:bg-[#18191a]">
              <button
                type="button"
                onClick={() => setMenuView('main')}
                className="w-8 h-8 rounded-full bg-[#e4e6eb] hover:bg-[#d8dadf] dark:bg-[#3a3b3c] text-[#050505] dark:text-white flex items-center justify-center cursor-pointer transition"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <span className="font-extrabold text-sm text-[#050505] dark:text-white">
                Firebase Cloud Sync
              </span>
              <button
                type="button"
                onClick={onClose}
                className="w-8 h-8 rounded-full bg-[#e4e6eb] hover:bg-[#d8dadf] dark:bg-[#3a3b3c] text-[#050505] dark:text-white flex items-center justify-center cursor-pointer transition"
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
    </>
  );
};
