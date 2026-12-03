import React, { useState, useEffect, useRef } from 'react';
import {
  Activity,
  Download,
  History,
  Search,
  Sliders,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { AnimatedModal } from './AnimatedModal';
import {
  CheckItemState,
  DrugItem,
  EquipmentItem,
  HaAuditLogEntry,
  ListConfig,
  Role,
  TrashItemRecord,
  User,
  WardChannel,
  WardMemberRecord,
  WardMemberRole,
  WardPermissionLocks,
} from '../types';
import {
  subscribeHaAuditLogs,
  type CloudConnectivityResult,
  type FirestoreUsageClientResult,
} from '../services/firebase';
import { testGasConnection } from '../services/api';
import { GAS_SCRIPT_V5 } from '../constants/initialData';
import { PinProtectionState } from '../context/DataContext';

export interface WardBackupPayload {
  version: number;
  wardId: string;
  exportedAt: string;
  lists: Record<string, ListConfig>;
  drugs: DrugItem[];
  equipment: Record<string, EquipmentItem[]>;
  globalChecks: Record<string, Record<string, CheckItemState>>;
  emergencyWeekDates: Record<string, Record<number, string>>;
}

interface AdminCenterModalProps {
  isOpen: boolean;
  onClose: () => void;
  theme?: 'light' | 'dark';
  wardId: string;
  activeChannel: WardChannel;
  currentUser: User;
  allUsers: User[];
  hasAdminAccess: boolean;
  isAdmin: boolean;
  isSuperAdminUnlocked: boolean;
  adminPasscodeConfigured: boolean | null;
  fetchAdminPasscodeStatus: () => Promise<boolean | null>;
  onVerifyPasscode: (passcode: string) => Promise<any>;
  onSetupPasscode: (passcode: string) => Promise<any>;
  onChangePasscode: (newPasscode: string, currentPasscode?: string) => Promise<any>;
  onLockSuperAdmin: () => void;
  onGoogleSignIn: () => Promise<unknown>;
  authLoading?: boolean;
  authError?: string | null;
  wardPermissionLocks: WardPermissionLocks;
  onUpdatePermissionLocks: (
    patch: Partial<WardPermissionLocks>,
    options?: { superAdminToken?: string | null; operatorName?: string }
  ) => Promise<{ ok: boolean; error?: string }>;
  superAdminToken: string | null;
  pinConfig: PinProtectionState;
  trashItems: TrashItemRecord[];
  onRestoreTrashItem: (
    trashItem: TrashItemRecord,
    linkedAuditLogId?: string
  ) => Promise<{ ok: boolean; message: string }>;
  onDeleteAuditLog: (logId: string) => Promise<{ ok: boolean; permissionDenied?: boolean }>;
  sheetUrl: string;
  apiUrl: string;
  onSaveSheetsConfig: (newApiUrl: string, newSheetUrl: string) => void;
  onSwitchWard: (
    wardCode: string,
    options?: { name?: string; duplicateFromMaster?: boolean }
  ) => Promise<{ ok: boolean; wardId: string; error?: string }>;
  drugs: DrugItem[];
  equipment: Record<string, EquipmentItem[]>;
  lists: Record<string, ListConfig>;
  globalChecks: Record<string, Record<string, CheckItemState>>;
  emergencyWeekDates: Record<string, Record<number, string>>;
  onImportBackupJson: (payload: WardBackupPayload) => Promise<{ ok: boolean; message: string }>;
  onResetBagToStandard22?: () => Promise<{ ok: boolean; error?: string; deletedCount?: number; writtenCount?: number }>;
  onUsersChange?: (updatedUsers: User[]) => void;
  onUpdateRole?: (userId: string, role: Role, targetUser?: User) => void;
  wardMembers?: WardMemberRecord[];
  canAccessAdmin?: boolean;
  onUpdateWardMemberRole?: (
    targetUid: string,
    role: WardMemberRole,
    member?: WardMemberRecord
  ) => Promise<boolean> | void;
  onClearOperatorSession?: (operator: User) => void;
  onClearAllOperatorSessions?: () => void;
}

type AdminTab = 'permissions' | 'audit' | 'system';

function formatThaiTimestamp(iso?: string): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('th-TH', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export const AdminCenterModal: React.FC<AdminCenterModalProps> = ({
  isOpen,
  onClose,
  theme = 'dark',
  wardId,
  activeChannel,
  currentUser,
  allUsers,
  hasAdminAccess,
  wardPermissionLocks,
  onUpdatePermissionLocks,
  trashItems,
  onRestoreTrashItem,
  onDeleteAuditLog,
  sheetUrl,
  apiUrl,
  onSaveSheetsConfig,
  onImportBackupJson,
  drugs,
  equipment,
  lists,
  globalChecks,
  emergencyWeekDates,
  onResetBagToStandard22,
  onUsersChange,
  onUpdateRole,
  wardMembers = [],
  canAccessAdmin = false,
  onUpdateWardMemberRole,
}) => {
  const isDark = theme === 'dark';
  const [activeTab, setActiveTab] = useState<AdminTab>('permissions');

  const [lockSavingKey, setLockSavingKey] = useState<string | null>(null);
  const [permBanner, setPermBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [auditLogs, setAuditLogs] = useState<HaAuditLogEntry[]>([]);
  const [auditSearch, setAuditSearch] = useState('');
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [deletingLogId, setDeletingLogId] = useState<string | null>(null);

  const [editSheetUrl, setEditSheetUrl] = useState(sheetUrl);
  const [editApiUrl, setEditApiUrl] = useState(apiUrl);
  const [systemBanner, setSystemBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [resettingBag, setResettingBag] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen && wardId) {
      const unsub = subscribeHaAuditLogs((logs: HaAuditLogEntry[]) => {
        setAuditLogs(logs);
      }, 100, wardId);
      return () => unsub?.();
    }
  }, [isOpen, wardId]);

  useEffect(() => {
    if (isOpen) {
      setEditSheetUrl(sheetUrl);
      setEditApiUrl(apiUrl);
      setPermBanner(null);
      setSystemBanner(null);
    }
  }, [isOpen, sheetUrl, apiUrl]);

  const handleToggleLock = async (key: keyof WardPermissionLocks, currentVal: boolean) => {
    setLockSavingKey(key);
    setPermBanner(null);
    try {
      const res = await onUpdatePermissionLocks(
        { [key]: !currentVal },
        { operatorName: currentUser?.name || 'Admin' }
      );
      if (res.ok) {
        setPermBanner({ type: 'ok', text: 'บันทึกการตั้งค่าสิทธิ์เรียบร้อยแล้ว' });
      } else {
        setPermBanner({ type: 'err', text: res.error || 'ไม่สามารถบันทึกสิทธิ์ได้' });
      }
    } catch (err: any) {
      setPermBanner({ type: 'err', text: err?.message || 'เกิดข้อผิดพลาด' });
    } finally {
      setLockSavingKey(null);
    }
  };

  const handleResetBagClick = async () => {
    if (!onResetBagToStandard22 || resettingBag) return;
    if (!window.confirm('ยืนยันรีเซ็ตกระเป๋าฉุกเฉินเป็นชุดมาตรฐาน 22 รายการตรงตามตารางจริง?')) return;
    setResettingBag(true);
    setSystemBanner(null);
    try {
      const res = await onResetBagToStandard22();
      if (res.ok) {
        setSystemBanner({
          type: 'ok',
          text: `รีเซ็ตกระเป๋าฉุกเฉิน 22 รายการเรียบร้อยแล้ว (ลบชุดเก่า ${res.deletedCount ?? 0} รายการ)`,
        });
      } else {
        setSystemBanner({ type: 'err', text: res.error || 'ไม่สามารถรีเซ็ตได้' });
      }
    } finally {
      setResettingBag(false);
    }
  };

  const unRestoredTrash = trashItems.filter((t) => !t.restoredAt);

  return (
    <AnimatedModal
      isOpen={isOpen}
      onClose={onClose}
      zIndexClass="z-[9999]"
      backdropClassName="items-center justify-center p-3 sm:p-4 bg-black/40"
      panelClassName={`w-full max-w-4xl h-[90vh] sm:h-[85vh] rounded-2xl border flex flex-col overflow-hidden shadow-2xl ${
        isDark ? 'bg-[#131314] border-white/10 text-[#E3E3E3]' : 'bg-white border-slate-200 text-slate-900'
      }`}
    >
        {/* Minimal Header */}
        <div className={`px-5 py-4 border-b flex items-center justify-between shrink-0 ${isDark ? 'border-white/10' : 'border-slate-100'}`}>
          <div className="flex items-center gap-2.5">
            <h2 className="text-sm font-bold">หลังบ้าน (Admin)</h2>
            <span className={`text-[11px] font-mono px-2 py-0.5 rounded ${isDark ? 'bg-white/10 text-slate-300' : 'bg-slate-100 text-slate-600'}`}>
              {wardId} ({activeChannel.name})
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-slate-100 dark:hover:bg-white/10 text-slate-500 transition cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        {/* 3 Ultra-Minimalist Tabs */}
        <div className={`flex items-center border-b px-5 shrink-0 ${isDark ? 'border-white/10' : 'border-slate-100'}`}>
          {[
            { key: 'permissions', label: 'สิทธิ์ & ผู้ใช้', icon: Sliders },
            { key: 'audit', label: `ถังขยะ & ประวัติ (${unRestoredTrash.length})`, icon: History },
            { key: 'system', label: 'ระบบ & สำรองข้อมูล', icon: Activity },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key as AdminTab)}
                className={`flex items-center gap-2 py-3 px-4 text-xs font-semibold border-b-2 transition cursor-pointer ${
                  isActive
                    ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                    : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-slate-300'
                }`}
              >
                <Icon size={14} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6">
          {/* TAB 1: สิทธิ์ & ผู้ใช้ */}
          {activeTab === 'permissions' && (
            <div className="space-y-6">
              {permBanner && (
                <div
                  className={`px-3.5 py-2 rounded-xl text-xs ${
                    permBanner.type === 'ok'
                      ? isDark
                        ? 'bg-emerald-500/10 text-emerald-300'
                        : 'bg-emerald-50 text-emerald-700'
                      : isDark
                      ? 'bg-rose-500/10 text-rose-300'
                      : 'bg-rose-50 text-rose-700'
                  }`}
                >
                  {permBanner.text}
                </div>
              )}

              {/* Ward Locks */}
              <div className={`border rounded-xl p-4 divide-y ${isDark ? 'border-white/10 divide-white/10' : 'border-slate-200 divide-slate-100'}`}>
                <div className="pb-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    ควบคุมสิทธิ์การทำงานของเจ้าหน้าที่ในวอร์ด
                  </h3>
                </div>

                {[
                  {
                    key: 'lockStaffDeleteItems' as const,
                    title: 'ล็อกการลบรายการอุปกรณ์และยาของเจ้าหน้าที่',
                    desc: 'ซ่อนปุ่มลบรายการและบล็อกคำสั่งลบบน Aura Assistant',
                    value: wardPermissionLocks.lockStaffDeleteItems,
                  },
                  {
                    key: 'lockStaffEditStructure' as const,
                    title: 'ล็อกการเพิ่มรายการใหม่และแก้ไขโครงสร้าง',
                    desc: 'ไม่อนุญาตให้เพิ่ม/ลบรายการโครงสร้างหลัก แต่ยังติ๊กตรวจเช็กและอัปเดต EXP ได้',
                    value: wardPermissionLocks.lockStaffEditStructure,
                  },
                  {
                    key: 'lockGoogleSheetsExport' as const,
                    title: 'ล็อกการตั้งค่าและส่งออก Google Sheets',
                    desc: 'จำกัดสิทธิ์เฉพาะผู้ดูแลระบบในการตั้งค่า Google Sheets',
                    value: wardPermissionLocks.lockGoogleSheetsExport,
                  },
                ].map((row) => (
                  <div key={row.key} className="py-3.5 first:pt-3 last:pb-0 flex items-center justify-between gap-4">
                    <div>
                      <p className="text-xs font-semibold">{row.title}</p>
                      <p className={`text-[11px] mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>{row.desc}</p>
                    </div>
                    <button
                      type="button"
                      disabled={lockSavingKey === row.key}
                      onClick={() => void handleToggleLock(row.key, row.value)}
                      className={`w-11 h-6 rounded-full transition relative cursor-pointer p-0.5 shrink-0 ${
                        row.value ? 'bg-blue-600' : isDark ? 'bg-white/20' : 'bg-slate-300'
                      }`}
                    >
                      <div
                        className={`w-5 h-5 rounded-full bg-white transition-transform ${
                          row.value ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>
                ))}
              </div>

              {/* User Management list (synced via wards/{wardId}/members/{uid}) */}
              <div className={`border rounded-xl p-4 space-y-3 ${isDark ? 'border-white/10' : 'border-slate-200'}`}>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  รายชื่อผู้ปฏิบัติงานในห้องวอร์ด ({wardMembers.length > 0 ? wardMembers.length : allUsers.length})
                </h3>
                <div className="space-y-2">
                  {(() => {
                    const effectiveMembers: WardMemberRecord[] =
                      wardMembers.length > 0
                        ? wardMembers
                        : allUsers.map((u) => ({
                            uid: u.uid || u.id,
                            wardId,
                            role: (u.role === 'admin' ? 'admin' : 'staff') as WardMemberRole,
                            displayName: u.displayName || u.name,
                            email: u.email || null,
                            avatarUrl: u.avatarUrl ?? u.avatar ?? null,
                          }));

                    return effectiveMembers.map((member) => {
                      const displayName = member.displayName || member.email || member.uid;
                      const isSelf = member.uid === (currentUser.uid || currentUser.id);
                      const isOwnerMember =
                        (member.email || '').toLowerCase().trim() === 'time165311@gmail.com';
                      return (
                        <div
                          key={member.uid}
                          className={`flex items-center justify-between p-3 rounded-xl border ${
                            isDark ? 'border-white/10 bg-white/5' : 'border-slate-200 bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            {member.avatarUrl ? (
                              <img
                                src={member.avatarUrl}
                                alt={displayName}
                                className="w-8 h-8 rounded-full object-cover shrink-0"
                                referrerPolicy="no-referrer"
                              />
                            ) : (
                              <div className="w-8 h-8 rounded-full bg-blue-600 text-white flex items-center justify-center text-xs font-bold shrink-0">
                                {displayName.slice(0, 1).toUpperCase()}
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="text-xs font-semibold truncate">
                                {displayName}
                                {isSelf ? ' (คุณ)' : ''}
                              </p>
                              <p className={`text-[10px] truncate ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                {member.email || (member.role === 'admin' ? 'ผู้ดูแลระบบ (Admin)' : 'เจ้าหน้าที่ (Staff)')}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <select
                              value={member.role || 'staff'}
                              disabled={isOwnerMember}
                              onChange={async (e) => {
                                const newRole = (e.target.value === 'admin' ? 'admin' : 'staff') as WardMemberRole;
                                setPermBanner(null);
                                if (onUpdateWardMemberRole) {
                                  const ok = await onUpdateWardMemberRole(member.uid, newRole, member);
                                  if (ok === false) {
                                    setPermBanner({
                                      type: 'err',
                                      text: 'ไม่สามารถอัปเดตสิทธิ์สมาชิกบน Firestore ได้',
                                    });
                                  } else {
                                    setPermBanner({
                                      type: 'ok',
                                      text: `ปรับสิทธิ์ ${displayName} เป็น ${newRole === 'admin' ? 'Admin' : 'Staff'} แล้ว`,
                                    });
                                  }
                                } else {
                                  onUpdateRole?.(
                                    member.uid,
                                    newRole === 'admin' ? 'admin' : 'user'
                                  );
                                }
                              }}
                              className={`px-2.5 py-1 rounded-lg text-xs font-medium border outline-none cursor-pointer disabled:opacity-60 ${
                                isDark ? 'bg-black/30 border-white/20 text-white' : 'bg-white border-slate-300 text-slate-800'
                              }`}
                            >
                              <option value="staff">Staff</option>
                              <option value="admin">Admin</option>
                            </select>

                            {wardMembers.length === 0 && allUsers.length > 1 && !isSelf && (
                              <button
                                type="button"
                                onClick={() => {
                                  const next = allUsers.filter((x) => x.id !== member.uid);
                                  onUsersChange?.(next);
                                }}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 transition cursor-pointer"
                                title="นำออกจากห้อง"
                              >
                                <Trash2 size={14} />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    });
                  })()}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: ถังขยะ & ประวัติ */}
          {activeTab === 'audit' && (
            <div className="space-y-6">
              {/* Trash Items Section */}
              <div className={`border rounded-xl p-4 space-y-3 ${isDark ? 'border-white/10' : 'border-slate-200'}`}>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  รายการรอกู้คืนจากถังขยะ ({unRestoredTrash.length})
                </h3>
                {unRestoredTrash.length === 0 ? (
                  <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>ไม่มีรายการในถังขยะ</p>
                ) : (
                  <div className="space-y-2">
                    {unRestoredTrash.map((t) => (
                      <div
                        key={t.id}
                        className={`flex items-center justify-between p-3 rounded-xl border ${
                          isDark ? 'border-white/10 bg-white/5' : 'border-slate-200 bg-slate-50'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold truncate">{t.itemName || t.id}</p>
                          <p className={`text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                            ลบโดย {t.deletedBy || 'ไม่ระบุ'} เมื่อ {formatThaiTimestamp(t.deletedAt)}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={restoringId === t.id}
                          onClick={async () => {
                            setRestoringId(t.id);
                            await onRestoreTrashItem(t);
                            setRestoringId(null);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer transition shrink-0"
                        >
                          {restoringId === t.id ? 'กำลังกู้คืน...' : 'กู้คืน'}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Audit Logs Section */}
              <div className={`border rounded-xl p-4 space-y-3 ${isDark ? 'border-white/10' : 'border-slate-200'}`}>
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    ประวัติความเคลื่อนไหว ({auditLogs.length})
                  </h3>
                  <div className="relative w-48">
                    <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={auditSearch}
                      onChange={(e) => setAuditSearch(e.target.value)}
                      placeholder="ค้นหาประวัติ..."
                      className={`w-full pl-8 pr-3 py-1.5 rounded-lg border text-xs outline-none ${
                        isDark ? 'bg-black/30 border-white/15 text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
                      }`}
                    />
                  </div>
                </div>

                <div className="space-y-2 max-h-80 overflow-y-auto">
                  {auditLogs
                    .filter((l) =>
                      auditSearch
                        ? JSON.stringify(l).toLowerCase().includes(auditSearch.toLowerCase())
                        : true
                    )
                    .slice(0, 50)
                    .map((log) => (
                      <div
                        key={log.id}
                        className={`p-3 rounded-xl border flex items-center justify-between gap-3 text-xs ${
                          isDark ? 'border-white/10 bg-white/5' : 'border-slate-200 bg-slate-50'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="font-semibold truncate">
                            {typeof log.details === 'string'
                              ? log.details
                              : log.details
                              ? JSON.stringify(log.details)
                              : log.action}
                          </p>
                          <p className={`text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                            {log.operatorName || 'ระบบ'} · {formatThaiTimestamp(log.timestamp)}
                          </p>
                        </div>
                        {(hasAdminAccess || canAccessAdmin) && (
                          <button
                            type="button"
                            onClick={async () => {
                              setDeletingLogId(log.id || '');
                              await onDeleteAuditLog(log.id || '');
                              setDeletingLogId(null);
                            }}
                            className="p-1 rounded text-slate-400 hover:text-rose-600 cursor-pointer"
                            title="ลบประวัติ"
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: ระบบ & สำรองข้อมูล */}
          {activeTab === 'system' && (
            <div className="space-y-6">
              {systemBanner && (
                <div
                  className={`px-3.5 py-2 rounded-xl text-xs ${
                    systemBanner.type === 'ok'
                      ? isDark
                        ? 'bg-emerald-500/10 text-emerald-300'
                        : 'bg-emerald-50 text-emerald-700'
                      : isDark
                      ? 'bg-rose-500/10 text-rose-300'
                      : 'bg-rose-50 text-rose-700'
                  }`}
                >
                  {systemBanner.text}
                </div>
              )}

              {/* Emergency Bag Reset */}
              <div className={`border rounded-xl p-4 flex items-center justify-between gap-4 ${isDark ? 'border-white/10 bg-white/5' : 'border-slate-200 bg-slate-50'}`}>
                <div>
                  <p className="text-xs font-bold">รีเซ็ตกระเป๋าฉุกเฉินมาตรฐาน 22 รายการ</p>
                  <p className={`text-[11px] mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    ล้างชุดเก่าที่ซ้ำซ้อนและเขียนทับด้วยชุดมาตรฐาน 22 รายการตรงตามตารางตรวจเช็กจริง
                  </p>
                </div>
                <button
                  type="button"
                  disabled={resettingBag || !onResetBagToStandard22}
                  onClick={() => void handleResetBagClick()}
                  className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap cursor-pointer transition shrink-0"
                >
                  {resettingBag ? 'กำลังเขียน...' : 'รีเซ็ต 22 รายการ'}
                </button>
              </div>

              {/* Google Sheets & API Settings */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  onSaveSheetsConfig(editApiUrl.trim(), editSheetUrl.trim());
                  setSystemBanner({ type: 'ok', text: 'บันทึกการตั้งค่า Google Sheets เรียบร้อยแล้ว' });
                }}
                className={`border rounded-xl p-4 space-y-3 ${isDark ? 'border-white/10' : 'border-slate-200'}`}
              >
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  ตั้งค่า Google Sheets & Apps Script
                </h3>
                <div className="space-y-2">
                  <div>
                    <label className="block text-[11px] font-semibold mb-1">Google Sheets URL</label>
                    <input
                      type="text"
                      value={editSheetUrl}
                      onChange={(e) => setEditSheetUrl(e.target.value)}
                      placeholder="https://docs.google.com/spreadsheets/d/..."
                      className={`w-full px-3 py-2 rounded-xl border text-xs outline-none ${
                        isDark ? 'bg-black/30 border-white/20 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                      }`}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold mb-1">Apps Script Web App URL</label>
                    <input
                      type="text"
                      value={editApiUrl}
                      onChange={(e) => setEditApiUrl(e.target.value)}
                      placeholder="https://script.google.com/macros/s/.../exec"
                      className={`w-full px-3 py-2 rounded-xl border text-xs outline-none ${
                        isDark ? 'bg-black/30 border-white/20 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                      }`}
                    />
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
                  >
                    บันทึกการตั้งค่า
                  </button>
                </div>
              </form>

              {/* Backup / Restore */}
              <div className={`border rounded-xl p-4 space-y-3 ${isDark ? 'border-white/10' : 'border-slate-200'}`}>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  สำรองและกู้คืนข้อมูล (JSON / Excel)
                </h3>
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => {
                      const backupPayload: WardBackupPayload = {
                        version: 1,
                        wardId,
                        exportedAt: new Date().toISOString(),
                        lists: lists || {},
                        drugs: drugs || [],
                        equipment: equipment || {},
                        globalChecks: globalChecks || {},
                        emergencyWeekDates: emergencyWeekDates || {},
                      };
                      const blob = new Blob([JSON.stringify(backupPayload, null, 2)], { type: 'application/json' });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `backup-${wardId}-${new Date().toISOString().slice(0, 10)}.json`;
                      a.click();
                      URL.revokeObjectURL(url);
                    }}
                    className="px-4 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer hover:bg-slate-100 dark:hover:bg-white/10 transition"
                  >
                    <Download size={14} />
                    <span>สำรองข้อมูล JSON</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-4 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer hover:bg-slate-100 dark:hover:bg-white/10 transition"
                  >
                    <Upload size={14} />
                    <span>นำเข้าข้อมูล JSON</span>
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".json"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      try {
                        const text = await file.text();
                        const data = JSON.parse(text);
                        const res = await onImportBackupJson(data);
                        setSystemBanner({ type: res.ok ? 'ok' : 'err', text: res.message });
                      } catch (err: any) {
                        setSystemBanner({ type: 'err', text: 'ไฟล์ JSON ไม่ถูกต้อง: ' + err?.message });
                      }
                      e.target.value = '';
                    }}
                  />
                </div>
              </div>
            </div>
          )}
        </div>
    </AnimatedModal>
  );
};
