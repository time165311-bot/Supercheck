import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Activity,
  ArchiveRestore,
  Building2,
  Check,
  CheckCircle2,
  Cloud,
  Code2,
  Copy,
  Database,
  Download,
  ExternalLink,
  FileJson,
  FileSpreadsheet,
  History,
  KeyRound,
  Lock,
  LogOut,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Trash2,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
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
  WardPermissionLocks,
} from '../types';
import {
  deleteTrashItemInFirebase,
  measureFirestoreUsageClient,
  subscribeHaAuditLogs,
  testCloudConnectivity,
  type CloudConnectivityResult,
  type FirestoreUsageClientResult,
} from '../services/firebase';
import { testGasConnection } from '../services/api';
import { GAS_SCRIPT_V5 } from '../constants/initialData';
import { AdminPasscodeActionResult } from '../hooks/useAuth';
import { PinProtectionState } from '../context/DataContext';
import { UserManagement } from './UserManagement';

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
  onVerifyPasscode: (passcode: string) => Promise<AdminPasscodeActionResult>;
  onSetupPasscode: (passcode: string) => Promise<AdminPasscodeActionResult>;
  onChangePasscode: (newPasscode: string, currentPasscode?: string) => Promise<AdminPasscodeActionResult>;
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
  onClearOperatorSession?: (operator: User) => void;
  onClearAllOperatorSessions?: () => void;
}

type AdminTab = 'permissions' | 'audit' | 'system';

type AuditFilterKey =
  | 'ALL'
  | 'ADD'
  | 'UPDATE'
  | 'DELETE'
  | 'CHECK'
  | 'AURA_ACTION'
  | 'RESTORE'
  | 'PERMISSION_CHANGE'
  | 'SHEETS_SYNC';

const ACTION_FILTER_LABELS: Array<{ key: AuditFilterKey; label: string }> = [
  { key: 'ALL', label: 'ทั้งหมด' },
  { key: 'ADD', label: 'เพิ่มรายการ' },
  { key: 'UPDATE', label: 'แก้ไข/สต็อก' },
  { key: 'DELETE', label: 'ลบรายการ' },
  { key: 'CHECK', label: 'ตรวจเช็ก' },
  { key: 'AURA_ACTION', label: 'Aura AI' },
  { key: 'RESTORE', label: 'กู้คืนข้อมูล' },
  { key: 'PERMISSION_CHANGE', label: 'สิทธิ์วอร์ด' },
  { key: 'SHEETS_SYNC', label: 'Google Sheets' },
];

function matchesActionFilter(action: string, filter: AuditFilterKey): boolean {
  if (filter === 'ALL') return true;
  const norm = String(action || '').toUpperCase();
  if (filter === 'ADD') return norm === 'ADD' || norm === 'ADD_EQUIPMENT';
  if (filter === 'UPDATE') {
    return norm === 'UPDATE' || norm === 'EDIT_EQUIPMENT' || norm === 'UPDATE_DRUG_STOCK';
  }
  if (filter === 'DELETE') {
    return (
      norm === 'DELETE' ||
      norm === 'DELETE_EQUIPMENT' ||
      norm === 'DELETE_SPECIFIC_ITEMS' ||
      norm.startsWith('CLEAR_')
    );
  }
  if (filter === 'CHECK') {
    return norm === 'CHECK' || norm === 'DEFECTIVE_FLAG' || action === 'เช็คของ';
  }
  if (filter === 'AURA_ACTION') {
    return norm === 'AURA_ACTION' || norm === 'AURA_UNDO_RESTORE';
  }
  if (filter === 'RESTORE') return norm === 'RESTORE' || norm === 'AURA_UNDO_RESTORE';
  if (filter === 'PERMISSION_CHANGE') return norm === 'PERMISSION_CHANGE' || norm === 'ROLE_CHANGE';
  if (filter === 'SHEETS_SYNC') return norm === 'SHEETS_SYNC';
  return norm === filter;
}

function getActionLabel(action: string): string {
  const norm = String(action || '').toUpperCase();
  switch (norm) {
    case 'ADD':
    case 'ADD_EQUIPMENT':
      return 'เพิ่มรายการ';
    case 'UPDATE':
    case 'EDIT_EQUIPMENT':
    case 'UPDATE_DRUG_STOCK':
      return 'แก้ไขข้อมูล';
    case 'DELETE':
    case 'DELETE_EQUIPMENT':
    case 'DELETE_SPECIFIC_ITEMS':
      return 'ลบรายการ';
    case 'CHECK':
    case 'DEFECTIVE_FLAG':
      return 'ตรวจเช็ก';
    case 'AURA_ACTION':
      return 'คำสั่ง Aura AI';
    case 'RESTORE':
    case 'AURA_UNDO_RESTORE':
      return 'กู้คืนข้อมูล';
    case 'PERMISSION_CHANGE':
      return 'เปลี่ยนสิทธิ์วอร์ด';
    case 'SHEETS_SYNC':
      return 'ตั้งค่า/ซิงค์ Sheets';
    default:
      if (norm.startsWith('CLEAR_')) return 'ล้างหมวดหมู่';
      return action || 'กิจกรรม';
  }
}

function getActionTextTone(action: string, isDark: boolean): string {
  const norm = String(action || '').toUpperCase();
  if (norm === 'DELETE' || norm === 'DELETE_EQUIPMENT' || norm === 'DELETE_SPECIFIC_ITEMS' || norm.startsWith('CLEAR_')) {
    return isDark ? 'text-rose-400' : 'text-rose-600';
  }
  if (norm === 'RESTORE' || norm === 'AURA_UNDO_RESTORE' || norm === 'ADD' || norm === 'ADD_EQUIPMENT') {
    return isDark ? 'text-emerald-400' : 'text-emerald-600';
  }
  if (norm === 'PERMISSION_CHANGE' || norm === 'AURA_ACTION') {
    return isDark ? 'text-amber-300' : 'text-amber-600';
  }
  return isDark ? 'text-blue-400' : 'text-blue-600';
}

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

function normalizeTrashTargetLabel(targetType?: string): string {
  switch (targetType) {
    case 'drug':
      return 'คลังยา & สารน้ำ';
    case 'bag':
      return 'กระเป๋าฉุกเฉิน';
    case 'cart':
      return 'รถฉุกเฉิน';
    case 'ambulance':
      return 'รถพยาบาลฉุกเฉิน';
    case 'room':
      return 'ครุภัณฑ์ห้องผ่าตัด';
    default:
      return targetType || 'รายการระบบ';
  }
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
  isAdmin,
  isSuperAdminUnlocked,
  adminPasscodeConfigured,
  fetchAdminPasscodeStatus,
  onVerifyPasscode,
  onSetupPasscode,
  onChangePasscode,
  onLockSuperAdmin,
  onGoogleSignIn,
  authLoading = false,
  authError = null,
  wardPermissionLocks,
  onUpdatePermissionLocks,
  superAdminToken,
  pinConfig,
  trashItems,
  onRestoreTrashItem,
  onDeleteAuditLog,
  sheetUrl,
  apiUrl,
  onSaveSheetsConfig,
  onSwitchWard,
  drugs,
  equipment,
  lists,
  globalChecks,
  emergencyWeekDates,
  onImportBackupJson,
  onResetBagToStandard22,
  onUsersChange,
  onUpdateRole,
  onClearOperatorSession,
  onClearAllOperatorSessions,
}) => {
  const isDark = theme === 'dark';
  const [activeTab, setActiveTab] = useState<AdminTab>('permissions');

  // Gate States
  const [passcodeInput, setPasscodeInput] = useState('');
  const [setupPasscode, setSetupPasscode] = useState('');
  const [setupConfirm, setSetupConfirm] = useState('');
  const [gateBusy, setGateBusy] = useState(false);
  const [gateError, setGateError] = useState('');
  const [cooldownSec, setCooldownSec] = useState(0);

  // Tab 1: Locks & PIN
  const [lockSavingKey, setLockSavingKey] = useState<string | null>(null);
  const [permBanner, setPermBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [pinCurrent, setPinCurrent] = useState('');
  const [pinNew, setPinNew] = useState('');
  const [pinBusy, setPinBusy] = useState(false);

  // Tab 2: Audit Log & Trash Restore
  const [auditLogs, setAuditLogs] = useState<HaAuditLogEntry[]>([]);
  const [auditSearch, setAuditSearch] = useState('');
  const [auditFilter, setAuditFilter] = useState<AuditFilterKey>('ALL');
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [deletingLogId, setDeletingLogId] = useState<string | null>(null);
  const [auditBanner, setAuditBanner] = useState<{
    type: 'ok' | 'err' | 'warn';
    text: string;
    offerGoogle?: boolean;
  } | null>(null);
  const [showTrashSection, setShowTrashSection] = useState(true);

  // Tab 3: System, Connectivity, Ward Switch, Passcode Change, Backup/Restore
  const [cloudCheck, setCloudCheck] = useState<CloudConnectivityResult | null>(null);
  const [usageStats, setUsageStats] = useState<FirestoreUsageClientResult | null>(null);
  const [gasCheck, setGasCheck] = useState<{ ok: boolean; msg: string } | null>(null);
  const [checkingHealth, setCheckingHealth] = useState(false);

  const [editSheetUrl, setEditSheetUrl] = useState(sheetUrl);
  const [editApiUrl, setEditApiUrl] = useState(apiUrl);
  const [targetWardCode, setTargetWardCode] = useState('');
  const [targetWardName, setTargetWardName] = useState('');
  const [currentMasterInput, setCurrentMasterInput] = useState('');
  const [newMasterInput, setNewMasterInput] = useState('');
  const [confirmMasterInput, setConfirmMasterInput] = useState('');
  const [passcodeBusy, setPasscodeBusy] = useState(false);
  const [passcodeFeedback, setPasscodeFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [systemBanner, setSystemBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [showGasCode, setShowGasCode] = useState(false);
  const [copiedGasCode, setCopiedGasCode] = useState(false);
  const [testingGas, setTestingGas] = useState(false);
  const [gasTestResult, setGasTestResult] = useState<{ ok: boolean; msg: string } | null>(null);

  const handleTestGasEndpoint = async () => {
    if (!editApiUrl.trim()) return;
    setTestingGas(true);
    setGasTestResult(null);
    try {
      const ok = await testGasConnection(editApiUrl.trim());
      setGasTestResult(ok ? { ok: true, msg: 'เชื่อมต่อสำเร็จ' } : { ok: false, msg: 'เชื่อมต่อไม่สำเร็จ' });
    } catch {
      setGasTestResult({ ok: false, msg: 'เชื่อมต่อไม่สำเร็จ' });
    } finally {
      setTestingGas(false);
    }
  };

  const handleCopyGasCode = () => {
    navigator.clipboard.writeText(GAS_SCRIPT_V5);
    setCopiedGasCode(true);
    window.setTimeout(() => setCopiedGasCode(false), 2000);
  };

  const [pendingImportPayload, setPendingImportPayload] = useState<WardBackupPayload | null>(null);
  const [importFileName, setImportFileName] = useState('');
  const [importingBackup, setImportingBackup] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [showResetBagConfirm, setShowResetBagConfirm] = useState(false);
  const [resettingBag, setResettingBag] = useState(false);

  const handleConfirmResetBag22 = async () => {
    if (!onResetBagToStandard22 || resettingBag) return;
    setResettingBag(true);
    setSystemBanner(null);
    try {
      const res = await onResetBagToStandard22();
      if (res.ok) {
        setShowResetBagConfirm(false);
        setSystemBanner({
          type: 'ok',
          text: `รีเซ็ตกระเป๋าฉุกเฉินเป็นชุดมาตรฐาน 22 รายการเรียบร้อยแล้ว (ลบชุดเก่า ${res.deletedCount ?? 0} รายการ)`,
        });
      } else {
        setSystemBanner({
          type: 'err',
          text: res.error || 'ไม่สามารถรีเซ็ตกระเป๋าฉุกเฉินได้',
        });
      }
    } finally {
      setResettingBag(false);
    }
  };

  // Sync Sheets inputs when props change
  useEffect(() => {
    setEditSheetUrl(sheetUrl);
    setEditApiUrl(apiUrl);
  }, [sheetUrl, apiUrl, isOpen]);

  // Query server passcode configuration whenever modal opens
  useEffect(() => {
    if (!isOpen) return;
    setGateError('');
    setPermBanner(null);
    setAuditBanner(null);
    setSystemBanner(null);
    setPasscodeFeedback(null);
    void fetchAdminPasscodeStatus();
  }, [isOpen, fetchAdminPasscodeStatus]);

  // Rate-limit countdown ticker
  useEffect(() => {
    if (cooldownSec <= 0) return;
    const t = window.setTimeout(() => setCooldownSec((prev) => Math.max(0, prev - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [cooldownSec]);

  // Subscribe real-time Audit Logs when unlocked
  useEffect(() => {
    if (!isOpen || !hasAdminAccess) return;
    const unsub = subscribeHaAuditLogs(
      (logs) => {
        setAuditLogs(logs);
      },
      200,
      wardId
    );
    return () => unsub();
  }, [isOpen, hasAdminAccess, wardId]);

  const unRestoredTrash = useMemo(
    () => (trashItems || []).filter((t) => !t.restoredAt),
    [trashItems]
  );

  const trashById = useMemo(() => {
    const map = new Map<string, TrashItemRecord>();
    (trashItems || []).forEach((t) => {
      if (t.id) map.set(t.id, t);
    });
    return map;
  }, [trashItems]);

  const filteredLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return auditLogs.filter((log) => {
      if (!matchesActionFilter(log.action, auditFilter)) return false;
      if (!q) return true;
      const haystack = [
        log.operatorName,
        log.userName,
        log.itemName,
        log.category,
        log.action,
        log.oldValue,
        log.newValue,
        log.details?.name,
        log.details?.itemName,
        log.details?.note,
        log.details?.reason,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [auditLogs, auditFilter, auditSearch]);

  // Combine persisted operators with unique operator names discovered in this ward's audit logs
  const activeOperators = useMemo<User[]>(() => {
    const map = new Map<string, User>();
    const upsert = (u: User) => {
      const cleanName = (u?.name || '').trim();
      if (!cleanName) return;
      const key = cleanName.toLowerCase();
      const existing = map.get(key);
      if (!existing) {
        map.set(key, u);
        return;
      }
      const existingTs = existing.last ? new Date(existing.last).getTime() : 0;
      const nextTs = u.last ? new Date(u.last).getTime() : 0;
      map.set(key, {
        ...existing,
        ...u,
        id: existing.id && !existing.id.startsWith('audit_') ? existing.id : u.id,
        role: existing.role === 'admin' || u.role === 'admin' ? 'admin' : 'user',
        position:
          existing.position && existing.position !== 'ผู้ปฏิบัติงานในวอร์ด'
            ? existing.position
            : u.position || 'พยาบาลวิสัญญี',
        last: nextTs >= existingTs ? u.last : existing.last,
      });
    };

    (allUsers || []).forEach(upsert);
    if (currentUser?.name?.trim()) {
      upsert(currentUser);
    }
    (auditLogs || []).forEach((log) => {
      const opName = (log.operatorName || log.userName || '').trim();
      if (!opName || opName === 'ระบบ') return;
      upsert({
        id: `audit_${opName.toLowerCase()}`,
        username: 'staff',
        name: opName,
        role: 'user',
        position: 'ผู้ปฏิบัติงานในวอร์ด',
        active: true,
        must: false,
        created: log.timestamp || new Date().toISOString(),
        last: log.timestamp || '',
      });
    });

    return Array.from(map.values()).sort((a, b) => {
      const tA = a.last ? new Date(a.last).getTime() : 0;
      const tB = b.last ? new Date(b.last).getTime() : 0;
      return tB - tA;
    });
  }, [allUsers, auditLogs, currentUser]);

  if (!isOpen) return null;

  const handleGateVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setGateError('');
    const clean = passcodeInput.replace(/\D/g, '');
    if (!/^\d{6}$/.test(clean)) {
      setGateError('กรุณากรอกรหัสผ่าน Admin ตัวเลข 6 หลัก');
      return;
    }
    setGateBusy(true);
    const res = await onVerifyPasscode(clean);
    setGateBusy(false);
    if (!res.ok) {
      if (res.retryAfterSec) setCooldownSec(res.retryAfterSec);
      setGateError(res.message || 'รหัสผ่าน Admin 6 หลักไม่ถูกต้อง');
      return;
    }
    setPasscodeInput('');
  };

  const handleGateSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setGateError('');
    const p1 = setupPasscode.replace(/\D/g, '');
    const p2 = setupConfirm.replace(/\D/g, '');
    if (!/^\d{6}$/.test(p1)) {
      setGateError('กรุณากำหนดรหัสผ่าน Master 6 หลักเป็นตัวเลขเท่านั้น');
      return;
    }
    if (p1 !== p2) {
      setGateError('รหัสผ่านยืนยัน 6 หลักไม่ตรงกัน');
      return;
    }
    setGateBusy(true);
    const res = await onSetupPasscode(p1);
    setGateBusy(false);
    if (!res.ok) {
      setGateError(res.message || 'ตั้งค่ารหัส Master 6 หลักไม่สำเร็จ');
      return;
    }
    setSetupPasscode('');
    setSetupConfirm('');
  };

  const handleToggleLock = async (
    key: 'lockStaffDeleteItems' | 'lockStaffEditStructure' | 'lockGoogleSheetsExport',
    nextVal: boolean
  ) => {
    setLockSavingKey(key);
    setPermBanner(null);
    const res = await onUpdatePermissionLocks(
      { [key]: nextVal },
      {
        superAdminToken,
        operatorName: currentUser.name,
      }
    );
    setLockSavingKey(null);
    if (res.ok) {
      setPermBanner({ type: 'ok', text: 'บันทึกสิทธิ์วอร์ดและซิงค์ทุกเครื่องเรียบร้อย' });
    } else {
      setPermBanner({
        type: 'err',
        text: res.error || 'บันทึกสิทธิ์วอร์ดไม่สำเร็จ',
      });
    }
  };

  const handleSaveWardPin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPermBanner(null);
    setPinBusy(true);
    const res = await pinConfig.enableOrChangePin(pinNew.trim(), pinCurrent.trim());
    setPinBusy(false);
    if (!res.ok) {
      setPermBanner({ type: 'err', text: res.error || 'ตั้งค่ารหัส PIN 4 หลักไม่สำเร็จ' });
      return;
    }
    setPinNew('');
    setPinCurrent('');
    setPermBanner({ type: 'ok', text: 'อัปเดตรหัส PIN แก้ไขรายการ 4 หลักเรียบร้อยแล้ว' });
  };

  const handleDisableWardPin = async () => {
    setPermBanner(null);
    setPinBusy(true);
    const res = await pinConfig.disablePin(pinCurrent.trim());
    setPinBusy(false);
    if (!res.ok) {
      setPermBanner({ type: 'err', text: res.error || 'ปิดใช้งาน PIN ไม่สำเร็จ' });
      return;
    }
    setPinCurrent('');
    setPermBanner({ type: 'ok', text: 'ปิดการใช้งานรหัส PIN แก้ไขรายการแล้ว' });
  };

  const handleRestoreFromTrashOrLog = async (
    trashItem: TrashItemRecord,
    linkedAuditLogId?: string
  ) => {
    setRestoringId(trashItem.id);
    setAuditBanner(null);
    const res = await onRestoreTrashItem(trashItem, linkedAuditLogId);
    setRestoringId(null);
    setAuditBanner({
      type: res.ok ? 'ok' : 'err',
      text: res.message,
    });
  };

  const handleBuildSyntheticTrashFromLog = (log: HaAuditLogEntry): TrashItemRecord | null => {
    if (log.trashId && trashById.has(log.trashId)) {
      return trashById.get(log.trashId)!;
    }
    const payload = log.restorablePayload || log.details?.restorablePayload;
    if (!payload || typeof payload !== 'object') return null;
    const rawType = String(payload.targetType || log.targetCollection || '').toLowerCase();
    const targetType =
      rawType.includes('drug') || rawType.includes('medicine')
        ? 'drug'
        : rawType.includes('bag')
        ? 'bag'
        : rawType.includes('cart')
        ? 'cart'
        : rawType.includes('ambulance')
        ? 'ambulance'
        : 'room';
    return {
      id: log.trashId || `synthetic_${log.id || Date.now()}`,
      wardId,
      targetType,
      category: log.category || targetType,
      groupOrRoomId: payload.roomId || payload.category || log.details?.roomId || '',
      itemName: log.itemName || payload.name || log.details?.name || 'รายการที่ถูกลบ',
      payload,
      deletedBy: log.operatorName || log.userName,
      deletedAt: log.timestamp,
      restoredAt: log.restoredAt,
      restoredBy: log.restoredBy,
    };
  };

  const handleDeleteLogEntry = async (logId: string) => {
    setDeletingLogId(logId);
    setAuditBanner(null);
    const res = await onDeleteAuditLog(logId);
    setDeletingLogId(null);
    if (res.ok) {
      setAuditLogs((prev) => prev.filter((l) => l.id !== logId));
      setAuditBanner({ type: 'ok', text: 'ลบประวัติกิจกรรมที่เลือกเรียบร้อย' });
    } else if (res.permissionDenied) {
      setAuditBanner({
        type: 'warn',
        text: 'การลบบันทึกถาวรบน Firestore ต้องยืนยันสิทธิ์บัญชี Google Owner ด้วย',
        offerGoogle: true,
      });
    } else {
      setAuditBanner({ type: 'err', text: 'ไม่สามารถลบประวัติรายการนี้ได้' });
    }
  };

  const handleDismissTrashRecord = async (trashId: string) => {
    setAuditBanner(null);
    const res = await deleteTrashItemInFirebase(wardId, trashId);
    if (!res.ok && res.permissionDenied) {
      setAuditBanner({
        type: 'warn',
        text: 'การลบถังขยะถาวรบน Firestore ต้องยืนยันสิทธิ์บัญชี Google Owner ด้วย',
        offerGoogle: true,
      });
    }
  };

  const handleRunSystemHealthCheck = async () => {
    setCheckingHealth(true);
    setSystemBanner(null);
    try {
      const [fbRes, usageRes, gRes] = await Promise.all([
        testCloudConnectivity(wardId),
        measureFirestoreUsageClient([wardId]),
        editApiUrl.trim()
          ? testGasConnection(editApiUrl.trim())
          : Promise.resolve({ ok: false, message: 'ยังไม่ได้กำหนด Apps Script Web App URL' }),
      ]);
      setCloudCheck(fbRes);
      setUsageStats(usageRes);
      setGasCheck({ ok: gRes.ok, msg: gRes.message });
    } catch (err: any) {
      setSystemBanner({
        type: 'err',
        text: err?.message || 'ตรวจสอบสถานะระบบไม่สำเร็จ',
      });
    } finally {
      setCheckingHealth(false);
    }
  };

  const handleSaveSheetsSettings = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveSheetsConfig(editApiUrl.trim(), editSheetUrl.trim());
    setSystemBanner({ type: 'ok', text: 'บันทึกการเชื่อมต่อ Google Sheets & Apps Script แล้ว' });
  };

  const handleSwitchWardSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSystemBanner(null);
    const res = await onSwitchWard(targetWardCode.trim(), {
      name: targetWardName.trim() || undefined,
      duplicateFromMaster: true,
    });
    if (!res.ok) {
      setSystemBanner({ type: 'err', text: res.error || 'สลับวอร์ดไม่สำเร็จ' });
      return;
    }
    setTargetWardCode('');
    setTargetWardName('');
    setSystemBanner({ type: 'ok', text: `เชื่อมต่อห้องวอร์ด ${res.wardId} แล้ว` });
  };

  const handleChangeMasterPasscodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSystemBanner(null);
    setPasscodeFeedback(null);
    const pNew = newMasterInput.replace(/\D/g, '');
    const pConf = confirmMasterInput.replace(/\D/g, '');
    if (!/^\d{6}$/.test(pNew)) {
      const msg = 'รหัส Master ใหม่ต้องเป็นตัวเลข 6 หลักเท่านั้น';
      setPasscodeFeedback({ type: 'err', text: msg });
      setSystemBanner({ type: 'err', text: msg });
      return;
    }
    if (pNew !== pConf) {
      const msg = 'รหัสยืนยัน 6 หลักไม่ตรงกัน';
      setPasscodeFeedback({ type: 'err', text: msg });
      setSystemBanner({ type: 'err', text: msg });
      return;
    }

    setPasscodeBusy(true);
    const res =
      adminPasscodeConfigured === false
        ? await onSetupPasscode(pNew)
        : await onChangePasscode(pNew, currentMasterInput.replace(/\D/g, '') || undefined);
    setPasscodeBusy(false);

    if (!res.ok) {
      const msg = res.message || 'เปลี่ยนรหัส Master ไม่สำเร็จ';
      setPasscodeFeedback({ type: 'err', text: msg });
      setSystemBanner({ type: 'err', text: msg });
      return;
    }
    setCurrentMasterInput('');
    setNewMasterInput('');
    setConfirmMasterInput('');
    const okMsg =
      adminPasscodeConfigured === false
        ? 'ตั้งรหัส Master 6 หลักเรียบร้อยแล้ว'
        : 'เปลี่ยนรหัส Master 6 หลักเรียบร้อยแล้ว';
    setPasscodeFeedback({ type: 'ok', text: okMsg });
    setSystemBanner({ type: 'ok', text: okMsg });
  };

  const handleExportJsonBackup = () => {
    const payload: WardBackupPayload = {
      version: 1,
      wardId,
      exportedAt: new Date().toISOString(),
      lists,
      drugs,
      equipment,
      globalChecks,
      emergencyWeekDates,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `anesthesia_${wardId}_backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setSystemBanner({ type: 'ok', text: `ดาวน์โหลดไฟล์สำรอง JSON วอร์ด ${wardId} แล้ว` });
  };

  const handleExportExcelBackup = () => {
    try {
      const wb = XLSX.utils.book_new();

      const drugRows = drugs.map((d, idx) => ({
        '#': idx + 1,
        ID: d.id,
        ชื่อยา: d.name,
        หมวด: d.category,
        คงเหลือ: d.remaining,
        หน่วย: d.unit || '',
        MinStock: d.minStock,
        EXP: d.expDate || d.exp || '-',
        Lot: d.lotNumber || '',
        หมายเหตุ: d.note || '',
      }));
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(drugRows), 'คลังยาและสารน้ำ');

      const eqRows: Array<Record<string, any>> = [];
      Object.entries(equipment || {}).forEach(([roomId, items]) => {
        (items || []).forEach((it, idx) => {
          eqRows.push({
            ห้อง: roomId.toUpperCase(),
            ลำดับ: it.orderNumber || it.no || idx + 1,
            ชื่อครุภัณฑ์: it.name,
            รหัส: it.code || it.assetCode || '',
            สเปก: it.spec || '',
            จำนวน: it.qty || '1',
            สถานะ: it.status || 'ปกติ',
            สถานที่: it.location || '',
            หมายเหตุ: it.note || '',
          });
        });
      });
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(eqRows), 'ครุภัณฑ์ห้องผ่าตัด');

      (['bag', 'cart', 'ambulance'] as const).forEach((cat) => {
        const sheetName =
          cat === 'bag' ? 'กระเป๋าฉุกเฉิน' : cat === 'cart' ? 'รถฉุกเฉิน' : 'รถพยาบาลฉุกเฉิน';
        const catRows: Array<Record<string, any>> = [];
        const groups = lists?.[cat]?.groups || {};
        Object.entries(groups).forEach(([groupName, groupItems]) => {
          (groupItems || []).forEach((it, idx) => {
            catRows.push({
              กลุ่ม: groupName,
              ลำดับ: idx + 1,
              ชื่อรายการ: it.name,
              จำนวน: it.unitText || it.qty || '1',
              EXP: it.exp || '-',
              สเปก: it.spec || '',
              หมายเหตุ: it.note || '',
            });
          });
        });
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(catRows), sheetName);
      });

      const auditRows = auditLogs.slice(0, 500).map((l) => ({
        เวลา: formatThaiTimestamp(l.timestamp),
        ผู้ดำเนินการ: l.operatorName || l.userName,
        กิจกรรม: getActionLabel(l.action),
        รายการ: l.itemName || l.details?.itemName || l.details?.name || l.targetId,
        หมวดหมู่: l.category || l.targetCollection,
        ค่าเดิม: l.oldValue || '',
        ค่าใหม่: l.newValue || '',
      }));
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(auditRows), 'Audit_Log');

      XLSX.writeFile(
        wb,
        `anesthesia_${wardId}_export_${new Date().toISOString().slice(0, 10)}.xlsx`
      );
      setSystemBanner({ type: 'ok', text: `ส่งออกไฟล์ Excel (.xlsx) สำเร็จ` });
    } catch (err: any) {
      setSystemBanner({ type: 'err', text: err?.message || 'ส่งออก Excel ไม่สำเร็จ' });
    }
  };

  const handleSelectBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setSystemBanner(null);
    setPendingImportPayload(null);
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (
        !parsed ||
        typeof parsed !== 'object' ||
        (!parsed.lists && !Array.isArray(parsed.drugs) && !parsed.equipment)
      ) {
        setSystemBanner({
          type: 'err',
          text: 'โครงสร้างไฟล์สำรอง JSON ไม่ถูกต้อง (ไม่พบ lists, drugs หรือ equipment)',
        });
        return;
      }
      setPendingImportPayload({
        version: Number(parsed.version || 1),
        wardId: String(parsed.wardId || wardId),
        exportedAt: String(parsed.exportedAt || ''),
        lists: parsed.lists && typeof parsed.lists === 'object' ? parsed.lists : lists,
        drugs: Array.isArray(parsed.drugs) ? parsed.drugs : [],
        equipment: parsed.equipment && typeof parsed.equipment === 'object' ? parsed.equipment : {},
        globalChecks:
          parsed.globalChecks && typeof parsed.globalChecks === 'object' ? parsed.globalChecks : {},
        emergencyWeekDates:
          parsed.emergencyWeekDates && typeof parsed.emergencyWeekDates === 'object'
            ? parsed.emergencyWeekDates
            : {},
      });
      setImportFileName(file.name);
    } catch {
      setSystemBanner({ type: 'err', text: 'ไม่สามารถอ่านไฟล์ JSON ได้ กรุณาตรวจสอบไฟล์' });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleConfirmImportBackup = async () => {
    if (!pendingImportPayload) return;
    setImportingBackup(true);
    setSystemBanner(null);
    const res = await onImportBackupJson(pendingImportPayload);
    setImportingBackup(false);
    setSystemBanner({ type: res.ok ? 'ok' : 'err', text: res.message });
    if (res.ok) {
      setPendingImportPayload(null);
      setImportFileName('');
    }
  };

  const pendingEqCount = pendingImportPayload
    ? Object.values(pendingImportPayload.equipment || {}).reduce(
        (acc, arr) => acc + (Array.isArray(arr) ? arr.length : 0),
        0
      )
    : 0;
  const pendingListItemCount = pendingImportPayload
    ? (['bag', 'cart', 'ambulance'] as const).reduce((acc, cat) => {
        const groups = pendingImportPayload.lists?.[cat]?.groups || {};
        return (
          acc +
          Object.values(groups).reduce((s, arr) => s + (Array.isArray(arr) ? arr.length : 0), 0)
        );
      }, 0)
    : 0;

  const shellCls = isDark
    ? 'bg-[#131314] text-[#E3E3E3] border-white/10'
    : 'bg-slate-50 text-slate-900 border-slate-200';
  const headerCls = isDark ? 'bg-[#1E1F20] border-white/10' : 'bg-white border-slate-200';
  const navCls = isDark ? 'bg-[#131314] border-white/10' : 'bg-white/90 border-slate-200';
  const cardCls = isDark
    ? 'bg-[#1E1F20] border-white/10'
    : 'bg-white border-slate-200 shadow-xs';
  const subCardCls = isDark
    ? 'bg-[#131314] border-white/10'
    : 'bg-slate-50 border-slate-200';
  const inputCls = isDark
    ? 'bg-[#131314] border-white/15 text-[#E3E3E3] placeholder:text-zinc-500'
    : 'bg-slate-50 border-slate-300 text-slate-900 placeholder:text-slate-400';
  const titleCls = isDark ? 'text-[#E3E3E3]' : 'text-slate-900';
  const mutedCls = isDark ? 'text-zinc-400' : 'text-slate-500';
  const subtleCls = isDark ? 'text-zinc-500' : 'text-slate-400';
  const dividerCls = isDark ? 'divide-white/10' : 'divide-slate-200';
  const borderCls = isDark ? 'border-white/10' : 'border-slate-200';
  const ghostBtnCls = isDark
    ? 'bg-white/5 hover:bg-white/10 text-zinc-300 border-white/10'
    : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200';
  const secBtnCls = isDark
    ? 'bg-[#131314] hover:bg-white/5 text-[#E3E3E3] border-white/15'
    : 'bg-white hover:bg-slate-50 text-slate-800 border-slate-300';

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center p-0 sm:p-4 bg-black/75 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className={`w-full h-full sm:h-auto sm:max-h-[92vh] sm:max-w-5xl sm:rounded-2xl border shadow-2xl flex flex-col overflow-hidden ${shellCls}`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Bar */}
        <header className={`flex items-center justify-between gap-4 px-5 py-4 border-b shrink-0 ${headerCls}`}>
          <div className="min-w-0">
            <h2 className={`text-base sm:text-lg font-semibold tracking-tight truncate ${titleCls}`}>
              ศูนย์ควบคุมหลังบ้าน (Admin Control Center)
            </h2>
            <div className={`flex items-center gap-2 text-xs mt-0.5 truncate ${mutedCls}`}>
              <span className="font-mono tabular-nums">{wardId}</span>
              <span aria-hidden="true">·</span>
              <span className="truncate">{activeChannel?.name || 'ห้องวิสัญญี'}</span>
              {hasAdminAccess && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className={isDark ? 'text-emerald-400' : 'text-emerald-600 font-medium'}>
                    {isAdmin ? 'Google Owner' : 'Master Passcode'}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {hasAdminAccess && (
              <button
                type="button"
                onClick={() => {
                  onLockSuperAdmin();
                  onClose();
                }}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium transition cursor-pointer whitespace-nowrap shrink-0 ${
                  isDark
                    ? 'bg-white/5 hover:bg-rose-500/15 text-zinc-200 hover:text-rose-300 border-white/10'
                    : 'bg-slate-100 hover:bg-rose-50 text-slate-700 hover:text-rose-600 border-slate-200'
                }`}
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>ล็อกออก (กลับสู่โหมดปกติ)</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className={`p-2 rounded-lg transition cursor-pointer shrink-0 ${
                isDark
                  ? 'bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-[#E3E3E3]'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-900'
              }`}
              aria-label="ปิดหน้าต่าง"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {!hasAdminAccess ? (
          /* LOCK GATE SCREEN */
          <div className="flex-1 overflow-y-auto p-6 sm:p-10 flex items-center justify-center">
            <div className={`w-full max-w-md border rounded-2xl p-6 sm:p-7 space-y-5 ${cardCls}`}>
              <div className="flex items-start gap-3">
                <div
                  className={`p-2.5 rounded-xl border shrink-0 ${
                    isDark
                      ? 'bg-white/5 border-white/10 text-blue-400'
                      : 'bg-blue-50 border-blue-200 text-blue-600'
                  }`}
                >
                  <Shield className="w-5 h-5" />
                </div>
                <div>
                  <h3 className={`text-base font-semibold ${titleCls}`}>
                    {adminPasscodeConfigured === false
                      ? 'ตั้งรหัสผ่าน Master 6 หลักครั้งแรก'
                      : 'ปลดล็อกสิทธิ์ผู้ดูแลระบบ (Super Admin)'}
                  </h3>
                  <p className={`text-xs mt-1 leading-relaxed ${mutedCls}`}>
                    {adminPasscodeConfigured === false
                      ? 'ยังไม่มีรหัสผ่าน Master บนเซิร์ฟเวอร์ กรุณากำหนดตัวเลข 6 หลักสำหรับปลดล็อกบนอุปกรณ์ที่ไม่ได้ล็อกอิน Google'
                      : 'กรอกรหัสผ่าน Master 6 หลัก หรือเข้าสู่ระบบด้วยบัญชี Google Owner เพื่อเข้าถึงการตั้งค่าสิทธิ์และกู้คืนข้อมูล'}
                  </p>
                </div>
              </div>

              {gateError && (
                <div
                  className={`px-3.5 py-2.5 rounded-xl border text-xs ${
                    isDark
                      ? 'bg-rose-500/10 border-rose-500/25 text-rose-300'
                      : 'bg-rose-50 border-rose-200 text-rose-700'
                  }`}
                >
                  {gateError}
                </div>
              )}

              {adminPasscodeConfigured === false ? (
                <form onSubmit={handleGateSetup} className="space-y-3.5">
                  <div>
                    <label className={`block text-xs font-medium mb-1.5 ${mutedCls}`}>
                      กำหนดรหัส Master 6 หลัก
                    </label>
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      value={setupPasscode}
                      onChange={(e) => setSetupPasscode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="••••••"
                      className={`w-full px-3.5 py-2.5 rounded-xl border font-mono text-base tracking-[0.35em] text-center outline-none focus:border-blue-500 ${inputCls}`}
                      autoFocus
                    />
                  </div>
                  <div>
                    <label className={`block text-xs font-medium mb-1.5 ${mutedCls}`}>
                      ยืนยันรหัส Master 6 หลักอีกครั้ง
                    </label>
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      value={setupConfirm}
                      onChange={(e) => setSetupConfirm(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="••••••"
                      className={`w-full px-3.5 py-2.5 rounded-xl border font-mono text-base tracking-[0.35em] text-center outline-none focus:border-blue-500 ${inputCls}`}
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={gateBusy}
                    className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition cursor-pointer disabled:opacity-50"
                  >
                    {gateBusy ? 'กำลังบันทึกและปลดล็อก...' : 'ตั้งรหัส Master และเข้าสู่ระบบหลังบ้าน'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleGateVerify} className="space-y-3.5">
                  <div>
                    <label className={`block text-xs font-medium mb-1.5 ${mutedCls}`}>
                      รหัสผ่าน Master 6 หลัก
                    </label>
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      value={passcodeInput}
                      onChange={(e) => setPasscodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="••••••"
                      className={`w-full px-3.5 py-2.5 rounded-xl border font-mono text-base tracking-[0.35em] text-center outline-none focus:border-blue-500 ${inputCls}`}
                      autoFocus
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={gateBusy || cooldownSec > 0}
                    className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition cursor-pointer disabled:opacity-50"
                  >
                    {cooldownSec > 0
                      ? `กรุณารอสักครู่ (${cooldownSec} วินาที)`
                      : gateBusy
                      ? 'กำลังตรวจสอบ...'
                      : 'ปลดล็อกด้วยรหัส 6 หลัก'}
                  </button>
                </form>
              )}

              <div className={`pt-4 border-t space-y-2.5 ${borderCls}`}>
                <button
                  type="button"
                  disabled={authLoading}
                  onClick={() => void onGoogleSignIn()}
                  className={`w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border text-xs font-medium transition cursor-pointer disabled:opacity-50 ${secBtnCls}`}
                >
                  <ShieldCheck className={`w-4 h-4 ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`} />
                  <span>{authLoading ? 'กำลังเข้าสู่ระบบ...' : 'เข้าสู่ระบบด้วย Google Owner'}</span>
                </button>
                {authError && (
                  <p className={`text-xs text-center ${isDark ? 'text-rose-400' : 'text-rose-600'}`}>
                    {authError}
                  </p>
                )}
                <p className={`text-[11px] text-center leading-relaxed ${subtleCls}`}>
                  สถานะปลดล็อกเก็บไว้ในหน่วยความจำชั่วคราวเท่านั้น และจะล็อกกลับอัตโนมัติเมื่อรีเฟรชหน้าเว็บ
                </p>
              </div>
            </div>
          </div>
        ) : (
          /* UNLOCKED ADMIN WORKSPACE */
          <>
            {/* Navigation Tabs */}
            <nav className={`flex items-center gap-1.5 px-5 py-2.5 border-b overflow-x-auto no-scrollbar shrink-0 ${navCls}`}>
              <button
                type="button"
                onClick={() => setActiveTab('permissions')}
                className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium transition whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'permissions'
                    ? isDark
                      ? 'bg-[#1E1F20] text-[#E3E3E3] border border-white/15'
                      : 'bg-blue-50 text-blue-700 border border-blue-200'
                    : isDark
                    ? 'text-zinc-400 hover:text-[#E3E3E3] hover:bg-white/5 border border-transparent'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-transparent'
                }`}
              >
                <Sliders className="w-3.5 h-3.5" />
                <span>สิทธิ์วอร์ด & ผู้ใช้</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('audit')}
                className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium transition whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'audit'
                    ? isDark
                      ? 'bg-[#1E1F20] text-[#E3E3E3] border border-white/15'
                      : 'bg-blue-50 text-blue-700 border border-blue-200'
                    : isDark
                    ? 'text-zinc-400 hover:text-[#E3E3E3] hover:bg-white/5 border border-transparent'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-transparent'
                }`}
              >
                <History className="w-3.5 h-3.5" />
                <span>
                  ประวัติความเคลื่อนไหว & กู้คืนข้อมูล ({unRestoredTrash.length > 0 ? `${unRestoredTrash.length} รอกู้คืน` : auditLogs.length})
                </span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('system')}
                className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium transition whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'system'
                    ? isDark
                      ? 'bg-[#1E1F20] text-[#E3E3E3] border border-white/15'
                      : 'bg-blue-50 text-blue-700 border border-blue-200'
                    : isDark
                    ? 'text-zinc-400 hover:text-[#E3E3E3] hover:bg-white/5 border border-transparent'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-transparent'
                }`}
              >
                <Activity className="w-3.5 h-3.5" />
                <span>สุขภาพระบบ, การเชื่อมต่อ & สำรองข้อมูล</span>
              </button>
            </nav>

            <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6">
              {/* TAB 1: WARD PERMISSION LOCKS, PIN & USERS */}
              {activeTab === 'permissions' && (
                <div className="space-y-6">
                  {permBanner && (
                    <div
                      className={`px-4 py-2.5 rounded-xl text-xs border ${
                        permBanner.type === 'ok'
                          ? isDark
                            ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
                            : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                          : isDark
                          ? 'bg-rose-500/10 border-rose-500/25 text-rose-300'
                          : 'bg-rose-50 border-rose-200 text-rose-700'
                      }`}
                    >
                      {permBanner.text}
                    </div>
                  )}

                  {/* Ward Permission Locks */}
                  <section className={`border rounded-xl p-5 space-y-4 ${cardCls}`}>
                    <div className={`flex flex-wrap items-center justify-between gap-2 pb-3 border-b ${borderCls}`}>
                      <div>
                        <h3 className={`text-sm font-semibold ${titleCls}`}>
                          ควบคุมสิทธิ์การทำงานของเจ้าหน้าที่ในวอร์ด {wardId}
                        </h3>
                        <p className={`text-xs mt-0.5 ${mutedCls}`}>
                          มีผลบังคับใช้ทันทีกับผู้ปฏิบัติงานทุกคนในวอร์ด
                        </p>
                      </div>
                      {wardPermissionLocks.updatedAt && (
                        <span className={`text-[11px] tabular-nums ${subtleCls}`}>
                          อัปเดตล่าสุด {formatThaiTimestamp(wardPermissionLocks.updatedAt)}
                          {wardPermissionLocks.updatedBy ? ` · ${wardPermissionLocks.updatedBy}` : ''}
                        </span>
                      )}
                    </div>

                    <div className={`divide-y ${dividerCls}`}>
                      {[
                        {
                          key: 'lockStaffDeleteItems' as const,
                          title: 'ล็อกการลบรายการอุปกรณ์และยาของเจ้าหน้าที่',
                          desc: 'ซ่อนปุ่มลบรายการ ล้างทั้งหมด และบล็อกคำสั่งลบบน Aura Assistant สำหรับผู้ใช้งานทั่วไป',
                          value: wardPermissionLocks.lockStaffDeleteItems,
                        },
                        {
                          key: 'lockStaffEditStructure' as const,
                          title: 'ล็อกการเพิ่มรายการใหม่และแก้ไขโครงสร้างชื่อ/จำนวน',
                          desc: 'เจ้าหน้าที่ยังสามารถติ๊กตรวจเช็ก อัปเดตวันหมดอายุ (EXP) และสเปกได้ แต่เพิ่ม/เปลี่ยนชื่อ/จำนวนตั้งต้นไม่ได้',
                          value: wardPermissionLocks.lockStaffEditStructure,
                        },
                        {
                          key: 'lockGoogleSheetsExport' as const,
                          title: 'ล็อกการตั้งค่าและส่งออก Google Sheets',
                          desc: 'จำกัดสิทธิ์การแก้ไข URL และเปิด Google Sheets จากแถบนำทางสำหรับเจ้าหน้าที่ทั่วไป',
                          value: wardPermissionLocks.lockGoogleSheetsExport,
                        },
                      ].map((row) => (
                        <div
                          key={row.key}
                          className="py-3.5 first:pt-1 last:pb-1 flex items-center justify-between gap-4"
                        >
                          <div className="min-w-0">
                            <p className={`text-sm font-medium ${titleCls}`}>{row.title}</p>
                            <p className={`text-xs mt-0.5 ${mutedCls}`}>{row.desc}</p>
                          </div>
                          <button
                            type="button"
                            disabled={lockSavingKey === row.key}
                            onClick={() => void handleToggleLock(row.key, !row.value)}
                            className={`px-3.5 py-2 rounded-lg text-xs font-medium border transition cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5 disabled:opacity-50 ${
                              row.value
                                ? isDark
                                  ? 'bg-amber-500/15 border-amber-500/35 text-amber-300 hover:bg-amber-500/25'
                                  : 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100'
                                : secBtnCls
                            }`}
                          >
                            {row.value ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                            <span>{row.value ? 'ล็อกอยู่ (Staff ห้ามใช้)' : 'เปิดใช้งานปกติ'}</span>
                          </button>
                        </div>
                      ))}
                    </div>
                  </section>

                  {/* 4-digit Edit Guard PIN */}
                  <section className={`border rounded-xl p-5 space-y-4 ${cardCls}`}>
                    <div className={`flex flex-wrap items-center justify-between gap-2 pb-3 border-b ${borderCls}`}>
                      <div>
                        <h3 className={`text-sm font-semibold ${titleCls}`}>
                          รหัส PIN 4 หลักสำหรับป้องกันการแก้ไขรายการ (Edit PIN)
                        </h3>
                        <p className={`text-xs mt-0.5 ${mutedCls}`}>
                          สถานะปัจจุบัน: {pinConfig.pinEnabled ? 'เปิดใช้งานการล็อก PIN 4 หลัก' : 'ปิดใช้งานอยู่'}
                        </p>
                      </div>
                    </div>

                    <form onSubmit={handleSaveWardPin} className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                      {pinConfig.pinEnabled && (
                        <div>
                          <label className={`block text-xs mb-1 ${mutedCls}`}>PIN เดิม 4 หลัก</label>
                          <input
                            type="password"
                            inputMode="numeric"
                            maxLength={4}
                            value={pinCurrent}
                            onChange={(e) => setPinCurrent(e.target.value.replace(/\D/g, '').slice(0, 4))}
                            placeholder="••••"
                            className={`w-full px-3 py-2 rounded-lg border font-mono text-sm outline-none focus:border-blue-500 ${inputCls}`}
                          />
                        </div>
                      )}
                      <div>
                        <label className={`block text-xs mb-1 ${mutedCls}`}>
                          {pinConfig.pinEnabled ? 'PIN ใหม่ 4 หลัก' : 'กำหนด PIN 4 หลัก'}
                        </label>
                        <input
                          type="password"
                          inputMode="numeric"
                          maxLength={4}
                          value={pinNew}
                          onChange={(e) => setPinNew(e.target.value.replace(/\D/g, '').slice(0, 4))}
                          placeholder="••••"
                          className={`w-full px-3 py-2 rounded-lg border font-mono text-sm outline-none focus:border-blue-500 ${inputCls}`}
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="submit"
                          disabled={pinBusy}
                          className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium transition cursor-pointer disabled:opacity-50 whitespace-nowrap"
                        >
                          {pinConfig.pinEnabled ? 'เปลี่ยนรหัส PIN' : 'เปิดใช้ PIN 4 หลัก'}
                        </button>
                        {pinConfig.pinEnabled && (
                          <button
                            type="button"
                            disabled={pinBusy}
                            onClick={() => void handleDisableWardPin()}
                            className={`px-3.5 py-2 rounded-lg border text-xs font-medium transition cursor-pointer disabled:opacity-50 whitespace-nowrap ${
                              isDark
                                ? 'bg-[#131314] hover:bg-rose-500/15 text-rose-300 border-white/15'
                                : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'
                            }`}
                          >
                            ปิด PIN
                          </button>
                        )}
                      </div>
                    </form>
                  </section>

                  {/* Active Operators Management */}
                  <UserManagement
                    darkSurface={isDark}
                    currentUser={currentUser}
                    users={activeOperators}
                    wardId={wardId}
                    onUsersChange={onUsersChange}
                    onUpdateRole={onUpdateRole}
                    onClearOperatorSession={onClearOperatorSession}
                    onClearAllOperatorSessions={onClearAllOperatorSessions}
                  />

                  {/* Change Master 6-digit Passcode */}
                  <form
                    onSubmit={handleChangeMasterPasscodeSubmit}
                    className={`border rounded-xl p-5 space-y-3.5 ${cardCls}`}
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2">
                        <KeyRound className={`w-4 h-4 ${mutedCls}`} />
                        <h3 className={`text-sm font-semibold ${titleCls}`}>
                          {adminPasscodeConfigured === false
                            ? 'ตั้งรหัส Master Admin 6 หลัก'
                            : 'เปลี่ยนรหัส Master Admin 6 หลัก'}
                        </h3>
                      </div>
                      <span className={`text-[11px] ${subtleCls}`}>
                        {adminPasscodeConfigured === false ? 'ยังไม่ได้ตั้งค่ารหัส' : 'เปิดใช้งานแล้ว'}
                      </span>
                    </div>

                    {passcodeFeedback && (
                      <div
                        className={`px-3.5 py-2 rounded-lg text-xs border ${
                          passcodeFeedback.type === 'ok'
                            ? isDark
                              ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
                              : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                            : isDark
                            ? 'bg-rose-500/10 border-rose-500/25 text-rose-300'
                            : 'bg-rose-50 border-rose-200 text-rose-700'
                        }`}
                      >
                        {passcodeFeedback.text}
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {!isSuperAdminUnlocked && isAdmin && adminPasscodeConfigured !== false && (
                        <div>
                          <label className={`block text-xs mb-1 ${mutedCls}`}>
                            รหัสเดิม 6 หลัก (ถ้ามี)
                          </label>
                          <input
                            type="password"
                            inputMode="numeric"
                            maxLength={6}
                            value={currentMasterInput}
                            onChange={(e) =>
                              setCurrentMasterInput(e.target.value.replace(/\D/g, '').slice(0, 6))
                            }
                            placeholder="••••••"
                            className={`w-full px-3 py-2 rounded-lg border text-xs font-mono outline-none focus:border-blue-500 ${inputCls}`}
                          />
                        </div>
                      )}
                      <div>
                        <label className={`block text-xs mb-1 ${mutedCls}`}>รหัสใหม่ 6 หลัก</label>
                        <input
                          type="password"
                          inputMode="numeric"
                          maxLength={6}
                          value={newMasterInput}
                          onChange={(e) => setNewMasterInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                          placeholder="••••••"
                          className={`w-full px-3 py-2 rounded-lg border text-xs font-mono outline-none focus:border-blue-500 ${inputCls}`}
                        />
                      </div>
                      <div>
                        <label className={`block text-xs mb-1 ${mutedCls}`}>ยืนยันรหัสใหม่ 6 หลัก</label>
                        <input
                          type="password"
                          inputMode="numeric"
                          maxLength={6}
                          value={confirmMasterInput}
                          onChange={(e) =>
                            setConfirmMasterInput(e.target.value.replace(/\D/g, '').slice(0, 6))
                          }
                          placeholder="••••••"
                          className={`w-full px-3 py-2 rounded-lg border text-xs font-mono outline-none focus:border-blue-500 ${inputCls}`}
                        />
                      </div>
                    </div>
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="submit"
                        disabled={passcodeBusy}
                        className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium transition cursor-pointer disabled:opacity-50 whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>
                          {passcodeBusy
                            ? 'กำลังบันทึก...'
                            : adminPasscodeConfigured === false
                            ? 'ตั้งรหัส Master 6 หลัก'
                            : 'เปลี่ยนรหัส Master Admin 6 หลัก'}
                        </span>
                      </button>
                    </div>
                  </form>
                </div>
              )}

              {/* TAB 2: AUDIT LOG & TRASH RESTORE */}
              {activeTab === 'audit' && (
                <div className="space-y-5">
                  {auditBanner && (
                    <div
                      className={`px-4 py-3 rounded-xl text-xs border flex flex-wrap items-center justify-between gap-3 ${
                        auditBanner.type === 'ok'
                          ? isDark
                            ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
                            : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                          : auditBanner.type === 'warn'
                          ? isDark
                            ? 'bg-amber-500/10 border-amber-500/25 text-amber-200'
                            : 'bg-amber-50 border-amber-200 text-amber-800'
                          : isDark
                          ? 'bg-rose-500/10 border-rose-500/25 text-rose-300'
                          : 'bg-rose-50 border-rose-200 text-rose-700'
                      }`}
                    >
                      <span>{auditBanner.text}</span>
                      {auditBanner.offerGoogle && !isAdmin && (
                        <button
                          type="button"
                          disabled={authLoading}
                          onClick={() => void onGoogleSignIn()}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer shrink-0 ${ghostBtnCls} border`}
                        >
                          เข้าสู่ระบบ Google Owner
                        </button>
                      )}
                    </div>
                  )}

                  {/* Restorable Trash Queue */}
                  <section className={`border rounded-xl p-5 space-y-3 ${cardCls}`}>
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <h3 className={`text-sm font-semibold ${titleCls}`}>
                          ถังขยะที่สามารถกู้คืนได้ทันที ({unRestoredTrash.length})
                        </h3>
                        <p className={`text-xs mt-0.5 ${mutedCls}`}>
                          ทุกรายการที่ถูกลบจากคลังยา ครุภัณฑ์ กระเป๋า รถฉุกเฉิน และ Aura จะถูกสำรองไว้ที่นี่
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowTrashSection((p) => !p)}
                        className={`px-3 py-1.5 rounded-lg border text-xs cursor-pointer shrink-0 ${secBtnCls}`}
                      >
                        {showTrashSection ? 'ซ่อนรายการ' : 'แสดงรายการ'}
                      </button>
                    </div>

                    {showTrashSection && (
                      unRestoredTrash.length === 0 ? (
                        <p className={`text-xs py-2 ${subtleCls}`}>
                          ยังไม่มีรายการที่รอการกู้คืนในขณะนี้
                        </p>
                      ) : (
                        <div className={`divide-y max-h-64 overflow-y-auto ${dividerCls}`}>
                          {unRestoredTrash.map((trash) => (
                            <div
                              key={trash.id}
                              className="py-3 flex flex-wrap items-center justify-between gap-3"
                            >
                              <div className="min-w-0">
                                <p className={`text-sm font-medium truncate ${titleCls}`}>
                                  {trash.itemName}
                                </p>
                                <div className={`flex flex-wrap items-center gap-2 text-xs mt-0.5 ${mutedCls}`}>
                                  <span>{normalizeTrashTargetLabel(trash.targetType)}</span>
                                  {trash.groupOrRoomId && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span>{trash.groupOrRoomId}</span>
                                    </>
                                  )}
                                  <span aria-hidden="true">·</span>
                                  <span>ลบโดย {trash.deletedBy}</span>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono tabular-nums">
                                    {formatThaiTimestamp(trash.deletedAt)}
                                  </span>
                                </div>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  disabled={restoringId === trash.id}
                                  onClick={() => void handleRestoreFromTrashOrLog(trash)}
                                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition cursor-pointer disabled:opacity-50 whitespace-nowrap ${
                                    isDark
                                      ? 'bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border-emerald-500/30'
                                      : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200'
                                  }`}
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                  <span>{restoringId === trash.id ? 'กำลังกู้คืน...' : 'กู้คืนรายการ'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleDismissTrashRecord(trash.id)}
                                  className={`p-1.5 rounded-lg border transition cursor-pointer ${
                                    isDark
                                      ? 'bg-[#131314] hover:bg-rose-500/15 text-zinc-400 hover:text-rose-300 border-white/10'
                                      : 'bg-white hover:bg-rose-50 text-slate-400 hover:text-rose-600 border-slate-200'
                                  }`}
                                  title="ลบออกจากถังขยะถาวร"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )
                    )}
                  </section>

                  {/* Search & Action Filters */}
                  <section className={`border rounded-xl p-5 space-y-4 ${cardCls}`}>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <h3 className={`text-sm font-semibold ${titleCls}`}>
                        ประวัติความเคลื่อนไหวแบบ Real-time ({filteredLogs.length})
                      </h3>
                      <div className="relative w-full sm:w-72">
                        <Search className={`w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 ${subtleCls}`} />
                        <input
                          type="text"
                          value={auditSearch}
                          onChange={(e) => setAuditSearch(e.target.value)}
                          placeholder="ค้นหาชื่อผู้ทำรายการ หรือชื่ออุปกรณ์..."
                          className={`w-full pl-9 pr-3 py-2 rounded-lg border text-xs outline-none focus:border-blue-500 ${inputCls}`}
                        />
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      {ACTION_FILTER_LABELS.map((tab) => (
                        <button
                          key={tab.key}
                          type="button"
                          onClick={() => setAuditFilter(tab.key)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer whitespace-nowrap ${
                            auditFilter === tab.key
                              ? 'bg-blue-600 text-white'
                              : isDark
                              ? 'bg-[#131314] text-zinc-400 hover:text-[#E3E3E3] border border-white/10'
                              : 'bg-slate-100 text-slate-600 hover:text-slate-900 border border-slate-200'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    {filteredLogs.length === 0 ? (
                      <div className={`py-10 text-center text-xs ${subtleCls}`}>
                        ไม่พบประวัติกิจกรรมที่ตรงกับเงื่อนไขการค้นหา
                      </div>
                    ) : (
                      <div className={`divide-y ${dividerCls}`}>
                        {filteredLogs.map((log) => {
                          const syntheticTrash = handleBuildSyntheticTrashFromLog(log);
                          const isRestored = Boolean(log.restoredAt || syntheticTrash?.restoredAt);
                          const displayItem =
                            log.itemName ||
                            log.details?.itemName ||
                            log.details?.name ||
                            log.targetId ||
                            '-';
                          const displayCat = log.category || log.details?.category || log.targetCollection;
                          const displayOld = log.oldValue ?? log.details?.oldValue;
                          const displayNew = log.newValue ?? log.details?.newValue;
                          const actor = log.operatorName || log.userName || 'เจ้าหน้าที่';

                          return (
                            <div
                              key={log.id || `${log.timestamp}_${log.targetId}`}
                              className="py-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                            >
                              <div className="min-w-0 space-y-1">
                                <div className="flex flex-wrap items-center gap-2 text-xs">
                                  <span className={`font-semibold ${getActionTextTone(log.action, isDark)}`}>
                                    {getActionLabel(log.action)}
                                  </span>
                                  <span aria-hidden="true" className={subtleCls}>·</span>
                                  <span className={`font-medium truncate ${titleCls}`}>
                                    {displayItem}
                                  </span>
                                  {displayCat && (
                                    <>
                                      <span aria-hidden="true" className={subtleCls}>·</span>
                                      <span className={mutedCls}>{displayCat}</span>
                                    </>
                                  )}
                                </div>

                                {(displayOld !== undefined || displayNew !== undefined) && (
                                  <div className={`text-xs flex flex-wrap items-center gap-2 ${mutedCls}`}>
                                    {displayOld !== undefined && displayOld !== '' && (
                                      <span className={`line-through ${isDark ? 'text-rose-300/90' : 'text-rose-600'}`}>
                                        {typeof displayOld === 'string'
                                          ? displayOld
                                          : JSON.stringify(displayOld)}
                                      </span>
                                    )}
                                    {displayOld !== undefined && displayNew !== undefined && (
                                      <span aria-hidden="true" className={subtleCls}>→</span>
                                    )}
                                    {displayNew !== undefined && displayNew !== '' && (
                                      <span className={isDark ? 'text-emerald-300' : 'text-emerald-700'}>
                                        {typeof displayNew === 'string'
                                          ? displayNew
                                          : JSON.stringify(displayNew)}
                                      </span>
                                    )}
                                  </div>
                                )}

                                {log.details?.note && (
                                  <p className={`text-xs ${mutedCls}`}>{String(log.details.note)}</p>
                                )}

                                <div className={`flex flex-wrap items-center gap-2 text-[11px] ${subtleCls}`}>
                                  <span>โดย {actor}</span>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono tabular-nums">
                                    {formatThaiTimestamp(log.timestamp)}
                                  </span>
                                  {isRestored && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className={isDark ? 'text-emerald-400' : 'text-emerald-600'}>
                                        กู้คืนแล้ว {log.restoredBy || syntheticTrash?.restoredBy || ''}
                                      </span>
                                    </>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                {syntheticTrash && !isRestored && (
                                  <button
                                    type="button"
                                    disabled={restoringId === syntheticTrash.id}
                                    onClick={() => void handleRestoreFromTrashOrLog(syntheticTrash, log.id)}
                                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition cursor-pointer disabled:opacity-50 whitespace-nowrap ${
                                      isDark
                                        ? 'bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border-emerald-500/30'
                                        : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200'
                                    }`}
                                  >
                                    <ArchiveRestore className="w-3.5 h-3.5" />
                                    <span>
                                      {restoringId === syntheticTrash.id ? 'กำลังกู้คืน...' : 'กู้คืนรายการ'}
                                    </span>
                                  </button>
                                )}

                                {log.id && (
                                  <button
                                    type="button"
                                    disabled={deletingLogId === log.id}
                                    onClick={() => void handleDeleteLogEntry(log.id!)}
                                    className={`p-1.5 rounded-lg border transition cursor-pointer disabled:opacity-50 ${
                                      isDark
                                        ? 'bg-[#131314] hover:bg-rose-500/15 text-zinc-500 hover:text-rose-300 border-white/10'
                                        : 'bg-white hover:bg-rose-50 text-slate-400 hover:text-rose-600 border-slate-200'
                                    }`}
                                    title="ลบบันทึกประวัติ"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>
                </div>
              )}

              {/* TAB 3: SYSTEM HEALTH, SHEETS CONFIG, WARD SWITCH, PASSCODE & BACKUP */}
              {activeTab === 'system' && (
                <div className="space-y-6">
                  {systemBanner && (
                    <div
                      className={`px-4 py-2.5 rounded-xl text-xs border ${
                        systemBanner.type === 'ok'
                          ? isDark
                            ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
                            : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                          : isDark
                          ? 'bg-rose-500/10 border-rose-500/25 text-rose-300'
                          : 'bg-rose-50 border-rose-200 text-rose-700'
                      }`}
                    >
                      {systemBanner.text}
                    </div>
                  )}

                  {/* Health Check */}
                  <section className={`border rounded-xl p-5 space-y-4 ${cardCls}`}>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className={`text-sm font-semibold ${titleCls}`}>
                          ตรวจสอบสุขภาพระบบและการเชื่อมต่อ Cloud
                        </h3>
                        <p className={`text-xs mt-0.5 ${mutedCls}`}>
                          ทดสอบการเชื่อมต่อ Firestore, ขนาดฐานข้อมูล และ Google Apps Script Endpoint แบบสด
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={checkingHealth}
                        onClick={() => void handleRunSystemHealthCheck()}
                        className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium transition cursor-pointer disabled:opacity-50 whitespace-nowrap"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${checkingHealth ? 'animate-spin' : ''}`} />
                        <span>{checkingHealth ? 'กำลังทดสอบ...' : 'ทดสอบการเชื่อมต่อทั้งหมด'}</span>
                      </button>
                    </div>

                    {(cloudCheck || gasCheck || usageStats) && (
                      <div className={`grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t text-xs ${borderCls}`}>
                        <div className={`p-3.5 rounded-lg border space-y-1 ${subCardCls}`}>
                          <div className={`flex items-center justify-between ${mutedCls}`}>
                            <span>Firebase Cloud</span>
                            <Cloud className="w-3.5 h-3.5" />
                          </div>
                          <p
                            className={
                              cloudCheck?.ok
                                ? isDark
                                  ? 'text-emerald-400 font-medium'
                                  : 'text-emerald-600 font-medium'
                                : isDark
                                ? 'text-rose-400 font-medium'
                                : 'text-rose-600 font-medium'
                            }
                          >
                            {cloudCheck ? (cloudCheck.ok ? `Online (${cloudCheck.latencyMs ?? 0} ms)` : 'Offline / Error') : '-'}
                          </p>
                          <p className={`text-[11px] truncate ${subtleCls}`}>{cloudCheck?.msg || ''}</p>
                        </div>

                        <div className={`p-3.5 rounded-lg border space-y-1 ${subCardCls}`}>
                          <div className={`flex items-center justify-between ${mutedCls}`}>
                            <span>Firestore Documents</span>
                            <Database className="w-3.5 h-3.5" />
                          </div>
                          <p className={`font-medium font-mono tabular-nums ${titleCls}`}>
                            {usageStats ? `${usageStats.docCount} เอกสาร · ${(usageStats.usedBytes / 1024).toFixed(1)} KB` : '-'}
                          </p>
                          <p className={`text-[11px] font-mono tabular-nums ${subtleCls}`}>
                            {usageStats ? `สื่อมีเดีย ${usageStats.embeddedMediaCount} รายการ` : ''}
                          </p>
                        </div>

                        <div className={`p-3.5 rounded-lg border space-y-1 ${subCardCls}`}>
                          <div className={`flex items-center justify-between ${mutedCls}`}>
                            <span>Google Apps Script</span>
                            <FileSpreadsheet className="w-3.5 h-3.5" />
                          </div>
                          <p
                            className={
                              gasCheck?.ok
                                ? isDark
                                  ? 'text-emerald-400 font-medium'
                                  : 'text-emerald-600 font-medium'
                                : isDark
                                ? 'text-amber-300 font-medium'
                                : 'text-amber-600 font-medium'
                            }
                          >
                            {gasCheck ? (gasCheck.ok ? 'เชื่อมต่อสำเร็จ' : 'ไม่พร้อมใช้งาน') : '-'}
                          </p>
                          <p className={`text-[11px] truncate ${subtleCls}`}>{gasCheck?.msg || ''}</p>
                        </div>
                      </div>
                    )}
                  </section>

                  {/* Standard 22-item Emergency Bag Reset */}
                  {onResetBagToStandard22 && (
                    <section className={`border rounded-xl p-5 space-y-3 ${cardCls}`}>
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <h3 className={`text-sm font-semibold ${titleCls}`}>
                            จัดการข้อมูลมาตรฐานกระเป๋าฉุกเฉิน (วอร์ด {wardId})
                          </h3>
                          <p className={`text-xs mt-0.5 ${mutedCls}`}>
                            ล้างรายการกระเป๋าฉุกเฉินชุดเก่า/ซ้ำซ้อนบน Cloud และเขียนทับด้วยชุดมาตรฐาน 22 รายการตรงตามตารางจริง (ไม่กระทบรถฉุกเฉิน รถพยาบาล ครุภัณฑ์ และคลังยา)
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={resettingBag}
                          onClick={() => setShowResetBagConfirm(true)}
                          className={`flex items-center gap-2 px-4 py-2 rounded-lg border text-xs font-semibold transition cursor-pointer disabled:opacity-50 whitespace-nowrap ${
                            isDark
                              ? 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border-amber-500/35'
                              : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-300'
                          }`}
                        >
                          <RotateCcw className={`w-3.5 h-3.5 ${resettingBag ? 'animate-spin' : ''}`} />
                          <span>รีเซ็ตกระเป๋าฉุกเฉินให้ตรงตามตารางจริง (22 รายการ)</span>
                        </button>
                      </div>
                    </section>
                  )}

                  {/* Backup & Restore */}
                  <section className={`border rounded-xl p-5 space-y-4 ${cardCls}`}>
                    <div>
                      <h3 className={`text-sm font-semibold ${titleCls}`}>
                        สำรองข้อมูล (Backup) และนำเข้าข้อมูล (Restore)
                      </h3>
                      <p className={`text-xs mt-0.5 ${mutedCls}`}>
                        ส่งออกข้อมูลทั้งหมดของวอร์ด {wardId} เป็นไฟล์ JSON (สำหรับกู้คืนทั้งระบบ) หรือ Excel (.xlsx)
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={handleExportJsonBackup}
                        className={`flex items-center gap-2 px-4 py-2 rounded-lg border text-xs font-medium transition cursor-pointer ${secBtnCls}`}
                      >
                        <FileJson className={`w-4 h-4 ${isDark ? 'text-blue-400' : 'text-blue-600'}`} />
                        <span>ดาวน์โหลด Backup (.json)</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleExportExcelBackup}
                        className={`flex items-center gap-2 px-4 py-2 rounded-lg border text-xs font-medium transition cursor-pointer ${secBtnCls}`}
                      >
                        <Download className={`w-4 h-4 ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`} />
                        <span>ส่งออกรายงาน Excel (.xlsx)</span>
                      </button>

                      <label
                        className={`flex items-center gap-2 px-4 py-2 rounded-lg border text-xs font-medium transition cursor-pointer ${
                          isDark
                            ? 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border-amber-500/30'
                            : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200'
                        }`}
                      >
                        <Upload className="w-4 h-4" />
                        <span>นำเข้าไฟล์สำรอง (.json)</span>
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept=".json,application/json"
                          onChange={handleSelectBackupFile}
                          className="hidden"
                        />
                      </label>
                    </div>

                    {pendingImportPayload && (
                      <div
                        className={`p-4 rounded-xl border space-y-3 text-xs ${
                          isDark
                            ? 'bg-[#131314] border-amber-500/30'
                            : 'bg-amber-50/70 border-amber-300'
                        }`}
                      >
                        <div className={`flex items-start gap-2.5 ${isDark ? 'text-amber-200' : 'text-amber-900'}`}>
                          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                          <div>
                            <p className="font-semibold">ตรวจสอบไฟล์สำรอง: {importFileName}</p>
                            <p className={`mt-1 tabular-nums ${mutedCls}`}>
                              คลังยา {pendingImportPayload.drugs.length} รายการ · ครุภัณฑ์ห้องผ่าตัด {pendingEqCount} รายการ · กระเป๋า/รถ {pendingListItemCount} รายการ
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={importingBackup}
                            onClick={() => void handleConfirmImportBackup()}
                            className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-medium transition cursor-pointer disabled:opacity-50"
                          >
                            {importingBackup ? 'กำลังนำเข้าข้อมูล...' : 'ยืนยันนำเข้าและเขียนทับข้อมูลวอร์ด'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPendingImportPayload(null);
                              setImportFileName('');
                            }}
                            className={`px-3.5 py-2 rounded-lg transition cursor-pointer border ${ghostBtnCls}`}
                          >
                            ยกเลิก
                          </button>
                        </div>
                      </div>
                    )}
                  </section>

                  {/* Google Sheets URLs & Ward Switch */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                    <form
                      onSubmit={handleSaveSheetsSettings}
                      className={`border rounded-xl p-5 space-y-3.5 ${cardCls}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <h3 className={`text-sm font-semibold ${titleCls}`}>
                          ตั้งค่าการเชื่อมต่อ Google Sheets & GAS
                        </h3>
                        <a
                          href="https://console.firebase.google.com/project/exemplary-scion-7wh4c/firestore/databases/ai-studio-anesthesiacare-980ed80f-6020-4ed3-a9ce-1f56075434f1/data"
                          target="_blank"
                          rel="noreferrer"
                          className="text-xs font-medium text-blue-500 hover:underline inline-flex items-center gap-1"
                        >
                          <span>Firebase Console</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className={`block text-xs ${mutedCls}`}>Google Sheets URL</label>
                          {editSheetUrl && (
                            <a
                              href={editSheetUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="text-xs text-blue-500 hover:underline inline-flex items-center gap-1"
                            >
                              <span>เปิดชีต</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                        <input
                          type="url"
                          value={editSheetUrl}
                          onChange={(e) => setEditSheetUrl(e.target.value)}
                          placeholder="https://docs.google.com/spreadsheets/d/..."
                          className={`w-full px-3 py-2 rounded-lg border text-xs outline-none focus:border-blue-500 ${inputCls}`}
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className={`block text-xs ${mutedCls}`}>Apps Script Web App URL</label>
                          <div className="flex items-center gap-2">
                            {gasTestResult && (
                              <span
                                className={`text-[11px] font-medium ${
                                  gasTestResult.ok ? 'text-emerald-500' : 'text-amber-500'
                                }`}
                              >
                                {gasTestResult.msg}
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={handleTestGasEndpoint}
                              disabled={testingGas || !editApiUrl.trim()}
                              className="text-xs text-blue-500 hover:underline disabled:opacity-40 cursor-pointer"
                            >
                              {testingGas ? 'กำลังทดสอบ...' : 'ทดสอบ'}
                            </button>
                            <span className="text-zinc-300 dark:text-white/10">|</span>
                            <button
                              type="button"
                              onClick={() => setShowGasCode((prev) => !prev)}
                              className="text-xs text-slate-500 dark:text-zinc-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Code2 className="w-3 h-3" />
                              <span>{showGasCode ? 'ซ่อนโค้ด GAS' : 'โค้ด GAS'}</span>
                            </button>
                          </div>
                        </div>
                        <input
                          type="url"
                          value={editApiUrl}
                          onChange={(e) => setEditApiUrl(e.target.value)}
                          placeholder="https://script.google.com/macros/s/..."
                          className={`w-full px-3 py-2 rounded-lg border text-xs outline-none focus:border-blue-500 ${inputCls}`}
                        />
                      </div>

                      {showGasCode && (
                        <div className="p-3 rounded-lg bg-slate-900 text-slate-200 text-[10px] font-mono space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-slate-400">Google Apps Script (V5)</span>
                            <button
                              type="button"
                              onClick={handleCopyGasCode}
                              className="inline-flex items-center gap-1 text-blue-400 hover:underline cursor-pointer"
                            >
                              <Copy className="w-3 h-3" />
                              <span>{copiedGasCode ? 'คัดลอกแล้ว' : 'คัดลอกโค้ด'}</span>
                            </button>
                          </div>
                          <pre className="max-h-36 overflow-x-auto whitespace-pre">
                            {GAS_SCRIPT_V5}
                          </pre>
                        </div>
                      )}

                      <button
                        type="submit"
                        className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium transition cursor-pointer"
                      >
                        บันทึกการเชื่อมต่อ Sheets
                      </button>
                    </form>

                    <form
                      onSubmit={handleSwitchWardSubmit}
                      className={`border rounded-xl p-5 space-y-3.5 ${cardCls}`}
                    >
                      <div className="flex items-center gap-2">
                        <Building2 className={`w-4 h-4 ${mutedCls}`} />
                        <h3 className={`text-sm font-semibold ${titleCls}`}>
                          สลับหรือสร้างห้องวอร์ดใหม่
                        </h3>
                      </div>
                      <div>
                        <label className={`block text-xs mb-1 ${mutedCls}`}>รหัสห้องวอร์ด (Ward Code)</label>
                        <input
                          type="text"
                          value={targetWardCode}
                          onChange={(e) => setTargetWardCode(e.target.value.toUpperCase())}
                          placeholder="เช่น ANES-OR2 หรือ WARD-ICU"
                          className={`w-full px-3 py-2 rounded-lg border text-xs font-mono outline-none focus:border-blue-500 ${inputCls}`}
                        />
                      </div>
                      <div>
                        <label className={`block text-xs mb-1 ${mutedCls}`}>ชื่อวอร์ด (ไม่บังคับ)</label>
                        <input
                          type="text"
                          value={targetWardName}
                          onChange={(e) => setTargetWardName(e.target.value)}
                          placeholder="เช่น ห้องผ่าตัดอาคารใหม่"
                          className={`w-full px-3 py-2 rounded-lg border text-xs outline-none focus:border-blue-500 ${inputCls}`}
                        />
                      </div>
                      <button
                        type="submit"
                        className={`px-4 py-2 rounded-lg border text-xs font-medium transition cursor-pointer ${secBtnCls}`}
                      >
                        เชื่อมต่อ / สร้างวอร์ด
                      </button>
                    </form>
                  </div>
                </div>
              )}
            </div>
          </>
        )}

        {/* Styled Confirmation Modal for 22-item Emergency Bag Reset */}
        {showResetBagConfirm && (
          <div
            className="fixed inset-0 z-[12500] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in"
            onClick={() => !resettingBag && setShowResetBagConfirm(false)}
          >
            <div
              className={`rounded-2xl p-5 sm:p-6 max-w-md w-full shadow-2xl border space-y-4 ${
                isDark ? 'bg-[#1E1F20] border-white/15 text-[#E3E3E3]' : 'bg-white border-slate-200 text-slate-900'
              }`}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start gap-3">
                <div
                  className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
                    isDark ? 'bg-amber-500/15 text-amber-300' : 'bg-amber-50 text-amber-600'
                  }`}
                >
                  <RotateCcw className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-base font-bold">
                    ยืนยันรีเซ็ตกระเป๋าฉุกเฉิน (22 รายการ)?
                  </h4>
                  <p className={`text-xs mt-1 leading-relaxed ${mutedCls}`}>
                    ระบบจะลบรายการกระเป๋าฉุกเฉินชุดเก่าที่ซ้ำซ้อนในห้อง {wardId} บน Firestore และเขียนทับด้วยชุดมาตรฐาน 22 รายการตรงตามตารางตรวจเช็กจริง โดยไม่กระทบรถฉุกเฉิน รถพยาบาล ครุภัณฑ์ และคลังยา
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={resettingBag}
                  onClick={() => setShowResetBagConfirm(false)}
                  className={`flex-1 py-2.5 rounded-xl text-xs font-bold border transition cursor-pointer disabled:opacity-50 ${ghostBtnCls}`}
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  disabled={resettingBag}
                  onClick={() => void handleConfirmResetBag22()}
                  className="flex-1 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold transition cursor-pointer disabled:opacity-60 flex items-center justify-center gap-1.5"
                >
                  {resettingBag && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                  <span>{resettingBag ? 'กำลังเขียนข้อมูล 22 รายการ...' : 'ยืนยันรีเซ็ต 22 รายการ'}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
