import React, { useState, useEffect, useRef, useMemo } from 'react';
import * as XLSX from 'xlsx';
import {
  Activity,
  AlertCircle,
  ArrowRightLeft,
  Check,
  Cloud,
  Copy,
  Database,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileSpreadsheet,
  History,
  Image as ImageIcon,
  Layers,
  ListPlus,
  Loader2,
  Megaphone,
  Plus,
  RotateCcw,
  Save,
  Search,
  Shield,
  Sliders,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { AnimatedModal } from './AnimatedModal';
import {
  WardDataSnapshot,
  CheckItemState,
  DrugItem,
  EquipmentItem,
  HaAuditLogEntry,
  ListConfig,
  Role,
  TrashItemRecord,
  User,
  WardAppRules,
  WardChannel,
  WardMemberRecord,
  WardMemberRole,
  WardPermissionLocks,
  WardSystemSnapshot,
} from '../types';
import {
  checkFirestoreConnectionHealth,
  subscribeHaAuditLogs,
  uploadOptimizedImageToFirebaseStorage,
} from '../services/firebase';
import { testGasConnection } from '../services/api';
import { PinProtectionState } from '../context/DataContext';
import {
  DEFAULT_EQUIPMENT_MASTER_SEED_TEXT,
  GAS_SCRIPT_V5,
  ROOMS,
  getActiveDefaultEquipmentMasterText,
  parsePipeEquipmentMasterText,
  buildDefaultEquipmentMasterItems,
  saveCustomDefaultEquipmentMasterText,
} from '../constants/initialData';
import { INITIAL_DRUGS_DATA } from '../constants/initialDrugs';
import { formatAnyExpDisplayBE } from '../utils/dateUtils';
import { compressImageForFirestore } from '../utils/helpers';
import {
  DEFAULT_WARD_ID,
  isPersonalScopeId,
  isValidWardCodeInput,
  resolveWardId,
} from '../utils/wardUtils';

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

export type MasterDataCategoryFilter = 'all' | 'bag' | 'cart' | 'drugs' | 'room';

export interface MasterDataRowEdit {
  uidKey: string;
  categoryType: 'bag' | 'cart' | 'drugs' | 'room';
  groupOrRoom: string;
  targetGroupOrRoom?: string;
  itemId: string;
  name: string;
  qtyText: string;
  expText: string;
  img?: string;
  // Shared / Bag & Cart Preview Fields
  spec?: string;
  unitText?: string;
  checkType?: 'single' | 'sub_items';
  subItems?: string[];
  subItemQuantities?: number[];
  subExps?: Array<{ label?: string; exp?: string; qty?: number; hasNoExp?: boolean }>;
  note?: string;
  // Drugs Preview Fields
  drugCategory?: 'monthly' | 'quarterly' | 'adhoc';
  receivedDate?: string;
  receivedQty?: number;
  minStock?: number;
  batchRequest?: string;
  unit?: string;
  lotNumber?: string;
  // Room Equipment Preview Fields (14 columns)
  orderNo?: string;
  assetCode?: string;
  sapCode?: string;
  source?: string;
  date?: string;
  tax?: string;
  price?: string;
  location?: string;
  status?: string;
  statusNote?: string;
  originalItem: DrugItem | EquipmentItem;
}

export interface MasterDataBulkImportInput {
  categoryType: 'bag' | 'cart' | 'drugs' | 'room';
  groupOrRoom: string;
  items: Array<{
    name: string;
    qty: string;
    exp: string;
    orderNo?: string;
    assetCode?: string;
    sapCode?: string;
    spec?: string;
    price?: string;
    location?: string;
    statusNote?: string;
    status?: string;
    roomId?: string;
    source?: string;
    date?: string;
    tax?: string;
    receivedDate?: string;
    receivedQty?: number;
    minStock?: number;
    batchRequest?: string;
    unit?: string;
    lotNumber?: string;
    note?: string;
    unitText?: string;
    checkType?: 'single' | 'sub_items';
    subItems?: string[];
    subItemQuantities?: number[];
    subExps?: Array<{ label?: string; exp?: string; qty?: number; hasNoExp?: boolean }>;
  }>;
}

interface AdminCenterModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: AdminTab;
  theme?: 'light' | 'dark';
  wardId: string;
  activeChannel: WardChannel;
  channels?: WardChannel[];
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
  wardAppRules: WardAppRules;
  onUpdateWardAppRules: (
    patch: Partial<WardAppRules>,
    operatorName?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  wardSnapshots: WardSystemSnapshot[];
  onCaptureSnapshot: (label: string) => Promise<WardSystemSnapshot | void> | void;
  onRestoreSnapshot: (snapshot: WardDataSnapshot) => Promise<boolean>;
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
  onCreateWard?: (input: {
    name: string;
    wardCode: string;
    duplicateFromMaster: boolean;
    switchToNew?: boolean;
  }) => Promise<{ ok: boolean; wardId?: string; channel?: WardChannel; error?: string }>;
  onUpdateWardCode?: (
    oldWardCode: string,
    newWardCode: string
  ) => Promise<{ ok: boolean; wardId: string; name?: string; error?: string }>;
  onDeleteWard?: (wardId: string) => void;
  drugs: DrugItem[];
  equipment: Record<string, EquipmentItem[]>;
  lists: Record<string, ListConfig>;
  globalChecks: Record<string, Record<string, CheckItemState>>;
  emergencyWeekDates: Record<string, Record<number, string>>;
  onImportBackupJson: (payload: WardBackupPayload) => Promise<{ ok: boolean; message: string }>;
  onResetBagToStandard22?: () => Promise<{ ok: boolean; error?: string; deletedCount?: number; writtenCount?: number; offlineFallback?: boolean }>;
  onResetCartToStandard44?: () => Promise<{ ok: boolean; error?: string; deletedCount?: number; writtenCount?: number; offlineFallback?: boolean }>;
  onResetDrugsToStandard47?: () => Promise<{ ok: boolean; error?: string; deletedCount?: number; writtenCount?: number; offlineFallback?: boolean }>;
  onResetEquipmentToStandard?: (
    customMasterText?: string
  ) => Promise<{ ok: boolean; error?: string; deletedCount?: number; writtenCount?: number; offlineFallback?: boolean }>;
  onUsersChange?: (updatedUsers: User[]) => void;
  onUpdateRole?: (userId: string, role: Role, targetUser?: User) => void;
  wardMembers?: WardMemberRecord[];
  canAccessAdmin?: boolean;
  onUpdateWardMemberRole?: (
    targetUid: string,
    role: WardMemberRole,
    member?: WardMemberRecord
  ) => Promise<boolean> | void;
  onRemoveWardMember?: (targetUid: string) => Promise<{ ok: boolean; error?: string }>;
  onBatchSaveMasterData?: (
    edits: MasterDataRowEdit[]
  ) => Promise<{ ok: boolean; count: number; message?: string }>;
  onBulkImportMasterData?: (
    input: MasterDataBulkImportInput
  ) => Promise<{ ok: boolean; count: number; message?: string }>;
  onQuickDeleteMasterItem?: (
    row: MasterDataRowEdit
  ) => Promise<{ ok: boolean; message?: string }>;
  onClearOperatorSession?: (operator: User) => void;
  onClearAllOperatorSessions?: () => void;
}

type AdminTab = 'master' | 'rules' | 'access' | 'backup';

const ADMIN_TAB_ORDER: AdminTab[] = ['master', 'rules', 'access', 'backup'];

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
  });
}

function parseBulkLines(
  rawText: string
): MasterDataBulkImportInput['items'] {
  if (rawText.includes('|')) {
    return parsePipeEquipmentMasterText(rawText).map((item) => ({
      name: item.name,
      qty: String(item.qty || '1'),
      exp: String(item.exp || ''),
      orderNo: item.orderNo,
      assetCode: item.assetCode,
      sapCode: item.sapCode,
      spec: item.spec,
      price: item.price,
      location: item.location,
      statusNote: item.statusNote,
      status: item.status,
      roomId: item.roomId,
    }));
  }
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  return lines
    .map((line) => {
      const sep = line.includes('\t') ? '\t' : ',';
      const parts = line.split(sep).map((p) => p.trim());
      const name = parts[0] || '';
      const qty = parts[1] || '1';
      const exp = parts[2] || '';
      return { name, qty, exp };
    })
    .filter((it) => Boolean(it.name));
}

export const AdminCenterModal: React.FC<AdminCenterModalProps> = ({
  isOpen,
  onClose,
  theme = 'dark',
  wardId,
  activeChannel,
  channels = [],
  currentUser,
  allUsers,
  hasAdminAccess,
  wardPermissionLocks,
  onUpdatePermissionLocks,
  wardAppRules,
  onUpdateWardAppRules,
  wardSnapshots,
  onCaptureSnapshot,
  onRestoreSnapshot,
  trashItems,
  onRestoreTrashItem,
  onDeleteAuditLog,
  sheetUrl,
  apiUrl,
  onSaveSheetsConfig,
  onSwitchWard,
  onCreateWard,
  onUpdateWardCode,
  onDeleteWard,
  onImportBackupJson,
  drugs,
  equipment,
  lists,
  globalChecks,
  emergencyWeekDates,
  onResetBagToStandard22,
  onResetCartToStandard44,
  onResetDrugsToStandard47,
  onResetEquipmentToStandard,
  onUsersChange,
  onUpdateRole,
  wardMembers = [],
  canAccessAdmin = false,
  onUpdateWardMemberRole,
  onRemoveWardMember,
  onBatchSaveMasterData,
  onBulkImportMasterData,
  initialTab = 'master',
  onQuickDeleteMasterItem,
}) => {
  const isDark = theme === 'dark';
  const [activeTab, setActiveTab] = useState<AdminTab>(initialTab);
  const canDeleteMaster =
    hasAdminAccess || canAccessAdmin || !wardPermissionLocks.lockStaffDeleteItems;
  const canEditMasterStructure =
    hasAdminAccess || canAccessAdmin || !wardPermissionLocks.lockStaffEditStructure;

  const bodyContainerRef = useRef<HTMLDivElement>(null);
  const tabButtonRefs = useRef<Record<AdminTab, HTMLButtonElement | null>>({
    master: null,
    rules: null,
    access: null,
    backup: null,
  });
  const touchSwipeRef = useRef<{
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    blocked: boolean;
  } | null>(null);

  // --- TAB 1: MASTER DATA STATE ---
  const [masterCatFilter, setMasterCatFilter] = useState<MasterDataCategoryFilter>('all');
  const [masterSearch, setMasterSearch] = useState('');
  const [masterVisibleLimit, setMasterVisibleLimit] = useState(60);
  const [dirtyRows, setDirtyRows] = useState<Record<string, Partial<MasterDataRowEdit>>>({});
  const [confirmDiscardDirty, setConfirmDiscardDirty] = useState(false);
  const [masterSaving, setMasterSaving] = useState(false);
  const [uploadingRowKey, setUploadingRowKey] = useState<string | null>(null);
  const [confirmDeleteRowKey, setConfirmDeleteRowKey] = useState<string | null>(null);
  const [masterBanner, setMasterBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Bulk Import State
  const [showBulkImport, setShowBulkImport] = useState(false);
  const [bulkCategory, setBulkCategory] = useState<'bag' | 'cart' | 'drugs' | 'room'>('bag');
  const [bulkGroupOrRoom, setBulkGroupOrRoom] = useState<string>('');
  const [bulkCustomGroup, setBulkCustomGroup] = useState<string>('');
  const [bulkRawText, setBulkRawText] = useState<string>('');
  const [bulkImporting, setBulkImporting] = useState(false);

  // --- TAB 2: APP RULES STATE ---
  const [draftExpiryDays, setDraftExpiryDays] = useState<15 | 30 | 60 | 90>(
    wardAppRules.expiryAlertDays || 90
  );
  const [draftHospitalName, setDraftHospitalName] = useState(
    wardAppRules.hospitalName || 'คลินิกงานบริการผู้ป่วยในวิสัญญี'
  );
  const [draftInspectorPos, setDraftInspectorPos] = useState(
    wardAppRules.defaultInspectorPosition || 'พยาบาลวิสัญญี'
  );
  const [draftNoticeEnabled, setDraftNoticeEnabled] = useState(Boolean(wardAppRules.noticeEnabled));
  const [draftNoticeText, setDraftNoticeText] = useState(wardAppRules.noticeText || '');
  const [rulesSaving, setRulesSaving] = useState(false);
  const [rulesBanner, setRulesBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // --- TAB 3: ACCESS & WARD STATE ---
  const [showWardCode, setShowWardCode] = useState(false);
  const [copiedWardCode, setCopiedWardCode] = useState(false);
  const [isEditingRoomCode, setIsEditingRoomCode] = useState(false);
  const [draftRoomCode, setDraftRoomCode] = useState('');
  const [savingRoomCode, setSavingRoomCode] = useState(false);
  const [roomCodeError, setRoomCodeError] = useState<string | null>(null);

  const [showCreateWardForm, setShowCreateWardForm] = useState(false);
  const [newWardName, setNewWardName] = useState('');
  const [newWardCodeInput, setNewWardCodeInput] = useState('');
  const [newWardDuplicateMaster, setNewWardDuplicateMaster] = useState(true);
  const [creatingWard, setCreatingWard] = useState(false);
  const [createWardError, setCreateWardError] = useState<string | null>(null);
  const [switchingWardId, setSwitchingWardId] = useState<string | null>(null);
  const [confirmDeleteWardId, setConfirmDeleteWardId] = useState<string | null>(null);

  const [lockSavingKey, setLockSavingKey] = useState<string | null>(null);
  const [confirmRemoveMemberUid, setConfirmRemoveMemberUid] = useState<string | null>(null);
  const [removingMemberUid, setRemovingMemberUid] = useState<string | null>(null);
  const [permBanner, setPermBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // --- TAB 4: BACKUP, SNAPSHOTS & SYSTEM STATE ---
  const [auditLogs, setAuditLogs] = useState<HaAuditLogEntry[]>([]);
  const [auditSearch, setAuditSearch] = useState('');
  const [restoringTrashId, setRestoringTrashId] = useState<string | null>(null);
  const [locallyRestoredTrashIds, setLocallyRestoredTrashIds] = useState<Record<string, boolean>>({});
  const [deletingLogId, setDeletingLogId] = useState<string | null>(null);
  const [confirmRestoreSnapId, setConfirmRestoreSnapId] = useState<string | null>(null);
  const [restoringSnapId, setRestoringSnapId] = useState<string | null>(null);
  const [capturingSnap, setCapturingSnap] = useState(false);

  const [editSheetUrl, setEditSheetUrl] = useState(sheetUrl);
  const [editApiUrl, setEditApiUrl] = useState(apiUrl);
  const [firebaseHealth, setFirebaseHealth] = useState<{
    checking: boolean;
    ok?: boolean;
    latencyMs?: number;
    error?: string;
  }>({ checking: false });
  const [gasTesting, setGasTesting] = useState(false);
  const [gasTestFeedback, setGasTestFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [showGasScript, setShowGasScript] = useState(false);
  const [gasScriptCopied, setGasScriptCopied] = useState(false);
  const [confirmResetBag, setConfirmResetBag] = useState(false);
  const [resettingBag, setResettingBag] = useState(false);
  const [bagResetFeedback, setBagResetFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [confirmResetCart, setConfirmResetCart] = useState(false);
  const [resettingCart, setResettingCart] = useState(false);
  const [cartResetFeedback, setCartResetFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [confirmResetDrugs, setConfirmResetDrugs] = useState(false);
  const [resettingDrugs, setResettingDrugs] = useState(false);
  const [drugsResetFeedback, setDrugsResetFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [confirmResetEquipment, setConfirmResetEquipment] = useState(false);
  const [resettingEquipment, setResettingEquipment] = useState(false);
  const [eqResetFeedback, setEqResetFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [showMasterEqEditor, setShowMasterEqEditor] = useState(false);
  const [draftMasterEqText, setDraftMasterEqText] = useState<string>(() =>
    getActiveDefaultEquipmentMasterText()
  );
  const [systemBanner, setSystemBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [editingItemModalDraft, setEditingItemModalDraft] = useState<MasterDataRowEdit | null>(null);
  const [savingItemModal, setSavingItemModal] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setDraftMasterEqText(getActiveDefaultEquipmentMasterText());
      if (initialTab) {
        setActiveTab(initialTab);
      }
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (!isOpen) return;
    const btn = tabButtonRefs.current[activeTab];
    if (btn && typeof btn.scrollIntoView === 'function') {
      btn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }, [activeTab, isOpen]);

  useEffect(() => {
    if (!canEditMasterStructure && showBulkImport) {
      setShowBulkImport(false);
    }
  }, [canEditMasterStructure, showBulkImport]);

  useEffect(() => {
    if (!editingItemModalDraft) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !savingItemModal) {
        e.stopPropagation();
        setEditingItemModalDraft(null);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [editingItemModalDraft, savingItemModal]);

  const jsonInputRef = useRef<HTMLInputElement>(null);
  const excelInputRef = useRef<HTMLInputElement>(null);

  // Live module counts for unified standard loader summary
  const moduleCounts = useMemo(() => {
    const bagCount = Object.values(lists?.bag?.groups || {}).reduce(
      (s, arr) => s + (Array.isArray(arr) ? arr.length : 0),
      0
    );
    const cartCount = Object.values(lists?.cart?.groups || {}).reduce(
      (s, arr) => s + (Array.isArray(arr) ? arr.length : 0),
      0
    );
    const drugCount = Array.isArray(drugs) ? drugs.length : 0;
    const eqCount = Object.values(equipment || {}).reduce(
      (s, arr) => s + (Array.isArray(arr) ? arr.length : 0),
      0
    );
    return { bagCount, cartCount, drugCount, eqCount };
  }, [lists, drugs, equipment]);

  // Build flat Master Data list across Bag, Cart, Drugs, Room Equipment
  const allMasterRows = useMemo<MasterDataRowEdit[]>(() => {
    const rows: MasterDataRowEdit[] = [];

    // 1. Bag
    const bagGroups = lists?.bag?.groups || {};
    Object.entries(bagGroups).forEach(([gName, items]) => {
      (items || []).forEach((it, idx) => {
        const itemId = it.id || `bag_${gName}_${idx}`;
        rows.push({
          uidKey: `bag|${gName}|${itemId}`,
          categoryType: 'bag',
          groupOrRoom: gName,
          targetGroupOrRoom: gName,
          itemId,
          name: it.name || '',
          qtyText: String(it.qty ?? it.initialQtyText ?? it.unitText ?? '1'),
          expText: String(it.exp ?? ''),
          img: it.img || undefined,
          spec: it.spec || '',
          unitText: it.unitText || '',
          checkType: it.checkType === 'sub_items' ? 'sub_items' : 'single',
          subItems: Array.isArray(it.subItems) ? [...it.subItems] : [],
          subItemQuantities: Array.isArray(it.subItemQuantities) ? [...it.subItemQuantities] : [],
          subExps: Array.isArray(it.subExps) ? it.subExps.map((s) => ({ ...s })) : [],
          note: it.note || '',
          originalItem: it,
        });
      });
    });

    // 2. Cart
    const cartGroups = lists?.cart?.groups || {};
    Object.entries(cartGroups).forEach(([gName, items]) => {
      (items || []).forEach((it, idx) => {
        const itemId = it.id || `cart_${gName}_${idx}`;
        rows.push({
          uidKey: `cart|${gName}|${itemId}`,
          categoryType: 'cart',
          groupOrRoom: gName,
          targetGroupOrRoom: gName,
          itemId,
          name: it.name || '',
          qtyText: String(it.qty ?? it.initialQtyText ?? it.unitText ?? '1'),
          expText: String(it.exp ?? ''),
          img: it.img || undefined,
          spec: it.spec || '',
          unitText: it.unitText || '',
          checkType: it.checkType === 'sub_items' ? 'sub_items' : 'single',
          subItems: Array.isArray(it.subItems) ? [...it.subItems] : [],
          subItemQuantities: Array.isArray(it.subItemQuantities) ? [...it.subItemQuantities] : [],
          subExps: Array.isArray(it.subExps) ? it.subExps.map((s) => ({ ...s })) : [],
          note: it.note || '',
          originalItem: it,
        });
      });
    });

    // 3. Drugs
    (drugs || []).forEach((d, idx) => {
      const itemId = d.id || `drug_${idx}`;
      const cat = d.category || 'monthly';
      rows.push({
        uidKey: `drugs|${cat}|${itemId}`,
        categoryType: 'drugs',
        groupOrRoom: cat,
        targetGroupOrRoom: cat,
        drugCategory: cat,
        itemId,
        name: d.name || '',
        qtyText: String(d.remaining ?? 0),
        expText: String(d.expDate || d.exp || ''),
        img: d.img || undefined,
        receivedDate: d.receivedDate || '',
        receivedQty: Number(d.receivedQty ?? 0),
        minStock: Number(d.minStock ?? 0),
        batchRequest: d.batchRequest || '',
        unit: d.unit || '',
        lotNumber: d.lotNumber || '',
        note: d.note || '',
        originalItem: d,
      });
    });

    // 4. Room Equipment
    Object.entries(equipment || {}).forEach(([roomId, items]) => {
      (items || []).forEach((it, idx) => {
        const itemId = it.id || `room_${roomId}_${idx}`;
        rows.push({
          uidKey: `room|${roomId}|${itemId}`,
          categoryType: 'room',
          groupOrRoom: roomId,
          targetGroupOrRoom: it.roomId || roomId,
          itemId,
          name: it.name || '',
          qtyText: String(it.qty ?? it.unitText ?? '1'),
          expText: String(it.exp ?? ''),
          img: it.img || undefined,
          orderNo: it.orderNo || it.orderNumber || it.no || '',
          assetCode: it.assetCode || it.code || '',
          sapCode: it.sapCode || it.sap || '',
          spec: it.spec || '',
          source: it.source || '',
          date: it.date || '',
          unitText: it.unitText || '',
          tax: String(it.tax ?? ''),
          price: String(it.price ?? ''),
          location: it.location || '',
          status: it.status || 'ปกติ',
          statusNote: it.statusNote || it.note || '',
          originalItem: it,
        });
      });
    });

    return rows;
  }, [lists, drugs, equipment]);

  const filteredMasterRows = useMemo(() => {
    const q = masterSearch.trim().toLowerCase();
    return allMasterRows.filter((row) => {
      if (masterCatFilter !== 'all' && row.categoryType !== masterCatFilter) return false;
      if (q) {
        const roomLabel =
          row.categoryType === 'room'
            ? ROOMS.find((r) => r.id === row.groupOrRoom)?.n || row.groupOrRoom
            : row.groupOrRoom;
        return (
          row.name.toLowerCase().includes(q) ||
          roomLabel.toLowerCase().includes(q) ||
          row.expText.toLowerCase().includes(q) ||
          (row.orderNo || '').toLowerCase().includes(q) ||
          (row.assetCode || '').toLowerCase().includes(q) ||
          (row.sapCode || '').toLowerCase().includes(q) ||
          (row.spec || '').toLowerCase().includes(q) ||
          (row.location || '').toLowerCase().includes(q) ||
          (row.statusNote || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [allMasterRows, masterCatFilter, masterSearch]);

  const groupChoicesForBulk = useMemo<Array<{ value: string; label: string }>>(() => {
    if (bulkCategory === 'drugs') {
      return [
        { value: 'monthly', label: 'ยาเบิกประจำเดือน (Monthly)' },
        { value: 'quarterly', label: 'ยาความเสี่ยงสูง / 3 เดือน (Quarterly)' },
        { value: 'adhoc', label: 'ยาฉุกเฉิน / เบิกเป็นครั้งๆ (Ad-hoc)' },
      ];
    }
    if (bulkCategory === 'room') {
      return ROOMS.filter((r) => r.n).map((r) => ({ value: r.id, label: r.n }));
    }
    const groups = Object.keys(lists?.[bulkCategory]?.groups || {});
    const list = groups.length > 0 ? groups : ['ทั่วไป'];
    return list.map((g) => ({ value: g, label: g }));
  }, [bulkCategory, lists]);

  useEffect(() => {
    if (groupChoicesForBulk.length > 0) {
      const stillValid = groupChoicesForBulk.some((c) => c.value === bulkGroupOrRoom);
      if (!stillValid) {
        setBulkGroupOrRoom(groupChoicesForBulk[0].value);
      }
    }
  }, [groupChoicesForBulk, bulkGroupOrRoom]);

  const parsedBulkItems = useMemo(() => parseBulkLines(bulkRawText), [bulkRawText]);

  // Reset pagination when filter/search changes
  useEffect(() => {
    setMasterVisibleLimit(60);
  }, [masterCatFilter, masterSearch]);

  // Sync Tab 2 drafts when modal opens or wardAppRules updates
  useEffect(() => {
    if (isOpen) {
      setDraftExpiryDays(wardAppRules.expiryAlertDays || 90);
      setDraftHospitalName(wardAppRules.hospitalName || 'คลินิกงานบริการผู้ป่วยในวิสัญญี');
      setDraftInspectorPos(wardAppRules.defaultInspectorPosition || 'พยาบาลวิสัญญี');
      setDraftNoticeEnabled(Boolean(wardAppRules.noticeEnabled));
      setDraftNoticeText(wardAppRules.noticeText || '');
      setEditSheetUrl(sheetUrl);
      setEditApiUrl(apiUrl);
      setMasterBanner(null);
      setRulesBanner(null);
      setPermBanner(null);
      setSystemBanner(null);
      setDirtyRows({});
      setShowWardCode(false);
      setCopiedWardCode(false);
      setIsEditingRoomCode(false);
      setDraftRoomCode('');
      setRoomCodeError(null);
      setShowCreateWardForm(false);
      setNewWardName('');
      setNewWardCodeInput('');
      setNewWardDuplicateMaster(true);
      setCreateWardError(null);
      setConfirmDeleteWardId(null);
      setConfirmDeleteRowKey(null);
      setConfirmRemoveMemberUid(null);
      setConfirmRestoreSnapId(null);
      setConfirmResetBag(false);
      setConfirmResetCart(false);
      setConfirmResetDrugs(false);
      setConfirmResetEquipment(false);
      setEditingItemModalDraft(null);
      setDraftMasterEqText(getActiveDefaultEquipmentMasterText());
    }
  }, [isOpen, wardAppRules, sheetUrl, apiUrl]);

  // Subscribe audit logs and run Firestore health check when modal opens
  useEffect(() => {
    if (isOpen && wardId) {
      const unsub = subscribeHaAuditLogs(
        (logs: HaAuditLogEntry[]) => {
          setAuditLogs(logs);
        },
        100,
        wardId
      );
      void handleRunFirebaseHealthCheck();
      return () => unsub?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, wardId]);

  const handleRunFirebaseHealthCheck = async () => {
    setFirebaseHealth({ checking: true });
    const res = await checkFirestoreConnectionHealth(wardId);
    setFirebaseHealth({
      checking: false,
      ok: res.ok,
      latencyMs: res.latencyMs,
      error: res.error,
    });
  };

  // --- MASTER DATA HANDLERS ---
  const mergeRowWithPatch = (
    row: MasterDataRowEdit,
    patch: Partial<MasterDataRowEdit> = {}
  ): MasterDataRowEdit => ({
    ...row,
    ...patch,
    name: patch.name !== undefined ? patch.name : row.name,
    qtyText: patch.qtyText !== undefined ? patch.qtyText : row.qtyText,
    expText: patch.expText !== undefined ? patch.expText : row.expText,
    img: patch.img !== undefined ? patch.img : row.img,
  });

  const stageRowEdit = (row: MasterDataRowEdit, patch: Partial<MasterDataRowEdit>) => {
    setDirtyRows((prev) => {
      const merged = { ...(prev[row.uidKey] || {}), ...patch };
      const trackedKeys: Array<keyof MasterDataRowEdit> = [
        'name',
        'qtyText',
        'expText',
        'img',
        'targetGroupOrRoom',
        'spec',
        'unitText',
        'checkType',
        'note',
        'drugCategory',
        'receivedDate',
        'receivedQty',
        'minStock',
        'batchRequest',
        'unit',
        'lotNumber',
        'orderNo',
        'assetCode',
        'sapCode',
        'source',
        'date',
        'tax',
        'price',
        'location',
        'status',
        'statusNote',
      ];
      const hasAnyFieldDiff =
        trackedKeys.some((k) => merged[k] !== undefined && merged[k] !== row[k]) ||
        merged.subItems !== undefined ||
        merged.subItemQuantities !== undefined ||
        merged.subExps !== undefined;

      if (!hasAnyFieldDiff) {
        const next = { ...prev };
        delete next[row.uidKey];
        return next;
      }
      return { ...prev, [row.uidKey]: merged };
    });
  };

  const dirtyCount = Object.keys(dirtyRows).length;

  const handleSaveDirtyRows = async () => {
    if (!onBatchSaveMasterData || dirtyCount === 0 || masterSaving) return;
    const editsToSave: MasterDataRowEdit[] = [];
    allMasterRows.forEach((row) => {
      const patch = dirtyRows[row.uidKey];
      if (!patch) return;
      const merged = mergeRowWithPatch(row, patch);
      editsToSave.push({
        ...merged,
        name: merged.name.trim() || row.name,
      });
    });
    if (editsToSave.length === 0) return;

    setMasterSaving(true);
    setMasterBanner(null);
    try {
      const res = await onBatchSaveMasterData(editsToSave);
      if (res.ok) {
        setDirtyRows({});
        setMasterBanner({
          type: 'ok',
          text: res.message || `บันทึกการแก้ไข ${res.count} รายการลงระบบเรียบร้อยแล้ว`,
        });
      } else {
        setMasterBanner({
          type: 'err',
          text: res.message || 'ไม่สามารถบันทึกการแก้ไขได้',
        });
      }
    } catch (err: any) {
      setMasterBanner({ type: 'err', text: err?.message || 'เกิดข้อผิดพลาดระหว่างบันทึก' });
    } finally {
      setMasterSaving(false);
    }
  };

  const openAddNewItemModal = (catOverride?: 'bag' | 'cart' | 'drugs' | 'room') => {
    const cat: 'bag' | 'cart' | 'drugs' | 'room' =
      catOverride || (masterCatFilter === 'all' ? 'bag' : masterCatFilter);
    const defaultGroup =
      cat === 'drugs'
        ? 'monthly'
        : cat === 'room'
        ? ROOMS.find((r) => r.m)?.id || 'or1'
        : Object.keys(lists?.[cat]?.groups || {})[0] || 'ทั่วไป';
    setEditingItemModalDraft({
      uidKey: `__NEW__${cat}`,
      categoryType: cat,
      groupOrRoom: defaultGroup,
      targetGroupOrRoom: defaultGroup,
      itemId: '__NEW__',
      name: '',
      qtyText: '1',
      expText: '',
      spec: '',
      unitText: '',
      checkType: 'single',
      subItems: [],
      subItemQuantities: [],
      subExps: [],
      note: '',
      drugCategory: 'monthly',
      receivedDate: new Date().toISOString().split('T')[0],
      receivedQty: 1,
      minStock: 5,
      batchRequest: '',
      unit: 'amp',
      lotNumber: '',
      orderNo: '',
      assetCode: '',
      sapCode: '',
      source: '',
      date: '',
      tax: '',
      price: '',
      location: '',
      status: 'ปกติ',
      statusNote: '',
      originalItem: { id: '__NEW__', name: '', type: cat } as any,
    });
  };

  const handleSaveSingleItemModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItemModalDraft || savingItemModal) return;
    const cleanName = editingItemModalDraft.name.trim();
    if (!cleanName) {
      setMasterBanner({ type: 'err', text: 'กรุณาระบุชื่อรายการก่อนบันทึก' });
      return;
    }

    // Create new item path
    if (editingItemModalDraft.itemId === '__NEW__') {
      if (!onBulkImportMasterData) return;
      setSavingItemModal(true);
      setMasterBanner(null);
      try {
        const cat = editingItemModalDraft.categoryType;
        const targetGroup =
          editingItemModalDraft.targetGroupOrRoom || editingItemModalDraft.groupOrRoom || (cat === 'drugs' ? 'monthly' : cat === 'room' ? 'or1' : 'ทั่วไป');
        const res = await onBulkImportMasterData({
          categoryType: cat,
          groupOrRoom: targetGroup,
          items: [
            {
              name: cleanName,
              qty: editingItemModalDraft.qtyText.trim() || '1',
              exp: editingItemModalDraft.expText.trim(),
              orderNo: editingItemModalDraft.orderNo,
              assetCode: editingItemModalDraft.assetCode,
              sapCode: editingItemModalDraft.sapCode,
              spec: editingItemModalDraft.spec,
              source: editingItemModalDraft.source,
              date: editingItemModalDraft.date,
              tax: editingItemModalDraft.tax,
              price: editingItemModalDraft.price,
              location: editingItemModalDraft.location,
              status: editingItemModalDraft.status,
              statusNote: editingItemModalDraft.statusNote,
              roomId: cat === 'room' ? targetGroup : undefined,
              receivedDate: editingItemModalDraft.receivedDate,
              receivedQty: editingItemModalDraft.receivedQty,
              minStock: editingItemModalDraft.minStock,
              batchRequest: editingItemModalDraft.batchRequest,
              unit: editingItemModalDraft.unit,
              lotNumber: editingItemModalDraft.lotNumber,
              note: editingItemModalDraft.note,
              unitText: editingItemModalDraft.unitText,
              checkType: editingItemModalDraft.checkType,
              subItems: editingItemModalDraft.subItems,
              subItemQuantities: editingItemModalDraft.subItemQuantities,
              subExps: editingItemModalDraft.subExps,
            },
          ],
        });
        if (res.ok) {
          setEditingItemModalDraft(null);
          setMasterBanner({
            type: 'ok',
            text: `เพิ่มรายการ "${cleanName}" เรียบร้อยแล้ว`,
          });
        } else {
          setMasterBanner({
            type: 'err',
            text: res.message || 'ไม่สามารถเพิ่มรายการได้',
          });
        }
      } catch (err: any) {
        setMasterBanner({ type: 'err', text: err?.message || 'เกิดข้อผิดพลาดระหว่างบันทึก' });
      } finally {
        setSavingItemModal(false);
      }
      return;
    }

    if (!onBatchSaveMasterData) return;
    setSavingItemModal(true);
    setMasterBanner(null);
    try {
      const payload: MasterDataRowEdit = {
        ...editingItemModalDraft,
        name: cleanName,
      };
      const res = await onBatchSaveMasterData([payload]);
      if (res.ok) {
        setDirtyRows((prev) => {
          const next = { ...prev };
          delete next[payload.uidKey];
          return next;
        });
        setEditingItemModalDraft(null);
        setMasterBanner({
          type: 'ok',
          text: res.message || `บันทึก "${cleanName}" เรียบร้อยแล้ว`,
        });
      } else {
        setMasterBanner({
          type: 'err',
          text: res.message || 'ไม่สามารถบันทึกการแก้ไขได้',
        });
      }
    } catch (err: any) {
      setMasterBanner({ type: 'err', text: err?.message || 'เกิดข้อผิดพลาดระหว่างบันทึก' });
    } finally {
      setSavingItemModal(false);
    }
  };

  const handleRowImageSelect = async (row: MasterDataRowEdit, file: File) => {
    setUploadingRowKey(row.uidKey);
    setMasterBanner(null);
    try {
      const compressed = await compressImageForFirestore(file, 900, 0.75);
      const url = await uploadOptimizedImageToFirebaseStorage(compressed, {
        wardId,
        folder: row.categoryType === 'drugs' ? 'drugs' : 'equipment',
        itemId: row.itemId,
      });
      stageRowEdit(row, { img: url || compressed });
    } catch (err: any) {
      setMasterBanner({
        type: 'err',
        text: err?.message || 'อัปโหลดรูปภาพไม่สำเร็จ',
      });
    } finally {
      setUploadingRowKey(null);
    }
  };

  const handleBulkImportSubmit = async () => {
    if (!onBulkImportMasterData || parsedBulkItems.length === 0 || bulkImporting) return;
    const targetGroup =
      (bulkCategory === 'bag' || bulkCategory === 'cart') && bulkCustomGroup.trim()
        ? bulkCustomGroup.trim()
        : bulkGroupOrRoom;
    if (!targetGroup) {
      setMasterBanner({ type: 'err', text: 'กรุณาเลือกหมวดหมู่ย่อยหรือห้องปลายทาง' });
      return;
    }

    setBulkImporting(true);
    setMasterBanner(null);
    try {
      const res = await onBulkImportMasterData({
        categoryType: bulkCategory,
        groupOrRoom: targetGroup,
        items: parsedBulkItems,
      });
      if (res.ok) {
        setBulkRawText('');
        setBulkCustomGroup('');
        setShowBulkImport(false);
        setMasterBanner({
          type: 'ok',
          text: res.message || `นำเข้าข้อมูลสำเร็จ ${res.count} รายการ`,
        });
      } else {
        setMasterBanner({ type: 'err', text: res.message || 'นำเข้าข้อมูลไม่สำเร็จ' });
      }
    } catch (err: any) {
      setMasterBanner({ type: 'err', text: err?.message || 'เกิดข้อผิดพลาดในการนำเข้า' });
    } finally {
      setBulkImporting(false);
    }
  };

  // --- TAB 2: SAVE APP RULES ---
  const handleSaveRules = async (e: React.FormEvent) => {
    e.preventDefault();
    if (rulesSaving) return;
    setRulesSaving(true);
    setRulesBanner(null);
    try {
      const res = await onUpdateWardAppRules(
        {
          expiryAlertDays: draftExpiryDays,
          hospitalName: draftHospitalName.trim() || 'คลินิกงานบริการผู้ป่วยในวิสัญญี',
          defaultInspectorPosition: draftInspectorPos.trim() || 'พยาบาลวิสัญญี',
          noticeEnabled: draftNoticeEnabled,
          noticeText: draftNoticeText.trim(),
        },
        currentUser?.name || 'Admin'
      );
      if (res.ok) {
        setRulesBanner({ type: 'ok', text: 'บันทึกกฎการทำงานหน้าบ้านและประกาศวอร์ดแล้ว' });
      } else {
        setRulesBanner({ type: 'err', text: res.error || 'ไม่สามารถบันทึกการตั้งค่าได้' });
      }
    } finally {
      setRulesSaving(false);
    }
  };

  // --- TAB 3: LOCKS & MEMBERS ---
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

  const handleCopyInviteCode = async () => {
    try {
      await navigator.clipboard.writeText(wardId);
      setCopiedWardCode(true);
      setTimeout(() => setCopiedWardCode(false), 2000);
    } catch {
      // ignore clipboard fallback
    }
  };

  const handleSaveRoomCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onUpdateWardCode || savingRoomCode) return;
    const cleaned = draftRoomCode.trim().toUpperCase().replace(/\s+/g, '-');
    if (!cleaned || !isValidWardCodeInput(cleaned)) {
      setRoomCodeError('รหัสห้องต้องมี 2–48 ตัวอักษร (ใช้ A-Z, 0-9, _ หรือ - เท่านั้น)');
      return;
    }
    if (cleaned === resolveWardId(wardId)) {
      setRoomCodeError('รหัสห้องใหม่ซ้ำกับรหัสเดิม');
      return;
    }

    setSavingRoomCode(true);
    setRoomCodeError(null);
    setPermBanner(null);
    try {
      const res = await new Promise<{ ok: boolean; wardId: string; name?: string; error?: string }>(
        (resolve, reject) => {
          const timer = window.setTimeout(() => {
            reject(new Error('หมดเวลาเชื่อมต่อเซิร์ฟเวอร์ (18 วินาที) กรุณาตรวจสอบอินเทอร์เน็ตหรือโควตา Firestore แล้วลองใหม่'));
          }, 18000);
          onUpdateWardCode(wardId, cleaned).then(
            (r) => {
              window.clearTimeout(timer);
              resolve(r);
            },
            (err) => {
              window.clearTimeout(timer);
              reject(err);
            }
          );
        }
      );
      if (res.ok) {
        setIsEditingRoomCode(false);
        setShowWardCode(true);
        setPermBanner({
          type: 'ok',
          text: `อัปเดตรหัสเข้าห้องวอร์ดเป็น "${res.wardId}" เรียบร้อยแล้ว`,
        });
      } else {
        setRoomCodeError(res.error || 'ไม่สามารถเปลี่ยนรหัสห้องได้');
      }
    } catch (err: any) {
      setRoomCodeError(err?.message || 'เกิดข้อผิดพลาดในการเปลี่ยนรหัสห้อง');
    } finally {
      setSavingRoomCode(false);
    }
  };

  const handleCreateNewWardSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creatingWard) return;
    const trimmedName = newWardName.trim();
    const cleanedCode = newWardCodeInput.trim().toUpperCase().replace(/\s+/g, '-');

    if (!trimmedName) {
      setCreateWardError('กรุณาระบุชื่อห้องวอร์ด');
      return;
    }
    if (!cleanedCode || !isValidWardCodeInput(cleanedCode)) {
      setCreateWardError('รหัสเข้าห้องต้องมี 2–48 ตัวอักษร (ใช้ A-Z, 0-9, _ หรือ - เท่านั้น)');
      return;
    }

    setCreatingWard(true);
    setCreateWardError(null);
    setPermBanner(null);
    try {
      const res = onCreateWard
        ? await onCreateWard({
            name: trimmedName,
            wardCode: cleanedCode,
            duplicateFromMaster: newWardDuplicateMaster,
            switchToNew: true,
          })
        : await onSwitchWard(cleanedCode, {
            name: trimmedName,
            duplicateFromMaster: newWardDuplicateMaster,
          });

      if (res.ok) {
        const createdId = res.wardId || cleanedCode;
        setNewWardName('');
        setNewWardCodeInput('');
        setNewWardDuplicateMaster(true);
        setShowCreateWardForm(false);
        setShowWardCode(true);
        setPermBanner({
          type: 'ok',
          text: `สร้างห้องวอร์ด "${trimmedName}" (${createdId}) และสลับเข้าใช้งานเรียบร้อยแล้ว`,
        });
      } else {
        setCreateWardError(res.error || 'ไม่สามารถสร้างห้องวอร์ดใหม่ได้');
      }
    } catch (err: any) {
      setCreateWardError(err?.message || 'เกิดข้อผิดพลาดในการสร้างห้องวอร์ด');
    } finally {
      setCreatingWard(false);
    }
  };

  // --- HORIZONTAL SWIPE TAB SWITCHING ---
  const isInsideHorizontallyScrollable = (
    target: EventTarget | null,
    boundary: HTMLElement | null
  ): boolean => {
    let el = target as HTMLElement | null;
    while (el && el !== boundary) {
      const tag = el.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'OPTION') {
        return true;
      }
      if (el.scrollWidth > el.clientWidth + 4) {
        const overflowX = window.getComputedStyle(el).overflowX;
        if (overflowX === 'auto' || overflowX === 'scroll') {
          return true;
        }
      }
      el = el.parentElement;
    }
    return false;
  };

  const handleBodyTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) {
      touchSwipeRef.current = null;
      return;
    }
    const t = e.touches[0];
    const blocked = isInsideHorizontallyScrollable(e.target, bodyContainerRef.current);
    touchSwipeRef.current = {
      startX: t.clientX,
      startY: t.clientY,
      lastX: t.clientX,
      lastY: t.clientY,
      blocked,
    };
  };

  const handleBodyTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!touchSwipeRef.current || e.touches.length !== 1) return;
    const t = e.touches[0];
    touchSwipeRef.current.lastX = t.clientX;
    touchSwipeRef.current.lastY = t.clientY;
  };

  const handleBodyTouchEnd = () => {
    const state = touchSwipeRef.current;
    touchSwipeRef.current = null;
    if (!state || state.blocked) return;

    const dx = state.lastX - state.startX;
    const dy = state.lastY - state.startY;
    if (Math.abs(dx) < 60 || Math.abs(dx) <= Math.abs(dy) * 1.25) return;

    const currentIdx = ADMIN_TAB_ORDER.indexOf(activeTab);
    if (currentIdx === -1) return;

    if (dx < 0 && currentIdx < ADMIN_TAB_ORDER.length - 1) {
      setActiveTab(ADMIN_TAB_ORDER[currentIdx + 1]);
      bodyContainerRef.current?.scrollTo({ top: 0, behavior: 'auto' });
    } else if (dx > 0 && currentIdx > 0) {
      setActiveTab(ADMIN_TAB_ORDER[currentIdx - 1]);
      bodyContainerRef.current?.scrollTo({ top: 0, behavior: 'auto' });
    }
  };

  // --- TAB 4: BACKUP, EXCEL, RESET & SNAPSHOTS ---
  const handleExportExcel = () => {
    try {
      const wb = XLSX.utils.book_new();

      const drugRows = (drugs || []).map((d, idx) => {
        const rawExp = d.expDate || d.exp || '';
        return {
          ลำดับ: idx + 1,
          ID: d.id,
          ชื่อยา: d.name,
          หมวดหมู่: d.category,
          คงเหลือ: Number(d.remaining ?? 0),
          ขั้นต่ำ: Number(d.minStock ?? 0),
          หน่วย: d.unit || 'ชิ้น',
          EXP: formatAnyExpDisplayBE(rawExp) || rawExp,
          หมายเหตุ: d.note || '',
        };
      });
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(drugRows), 'คลังยา');

      (['bag', 'cart'] as const).forEach((cat) => {
        const sheetName = cat === 'bag' ? 'กระเป๋าฉุกเฉิน' : 'รถฉุกเฉิน';
        const rows: any[] = [];
        Object.entries(lists?.[cat]?.groups || {}).forEach(([gName, items]) => {
          (items || []).forEach((it) => {
            rows.push({
              ID: it.id || '',
              กลุ่ม: gName,
              ชื่อรายการ: it.name,
              จำนวน: it.qty ?? it.unitText ?? '1',
              EXP: formatAnyExpDisplayBE(it.exp) || it.exp || '',
              หมายเหตุ: it.note || '',
            });
          });
        });
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), sheetName);
      });

      const roomRows: any[] = [];
      Object.entries(equipment || {}).forEach(([roomId, items]) => {
        (items || []).forEach((it) => {
          roomRows.push({
            ลำดับ: it.orderNo || it.orderNumber || it.no || '',
            ID: it.id || '',
            ห้อง: roomId,
            หมายเลขพัสดุ: it.assetCode || it.code || '',
            รหัสSAP: it.sapCode || it.sap || '',
            ชื่อครุภัณฑ์: it.name,
            สเปก: it.spec || '',
            ราคา: it.price || '',
            สถานที่ตั้งจริง: it.location || '',
            สถานะสำรวจ: it.statusNote || it.note || it.status || '',
            จำนวน: it.qty ?? it.unitText ?? '1',
            EXP: formatAnyExpDisplayBE(it.exp) || it.exp || '',
          });
        });
      });
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(roomRows), 'ครุภัณฑ์ประจำห้อง');

      XLSX.writeFile(wb, `backup-${wardId}-${new Date().toISOString().slice(0, 10)}.xlsx`);
      setSystemBanner({ type: 'ok', text: 'ส่งออกไฟล์ Excel (.xlsx) สำเร็จแล้ว' });
    } catch (err: any) {
      setSystemBanner({ type: 'err', text: 'ส่งออก Excel ไม่สำเร็จ: ' + (err?.message || '') });
    }
  };

  const handleImportExcelFile = async (file: File) => {
    setSystemBanner(null);
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });

      const nextDrugs: DrugItem[] = [...(drugs || [])];
      const nextLists: Record<string, ListConfig> = JSON.parse(JSON.stringify(lists || {}));
      const nextEquipment: Record<string, EquipmentItem[]> = JSON.parse(
        JSON.stringify(equipment || {})
      );

      let importedCount = 0;

      // Sheet: คลังยา
      const drugSheetName = wb.SheetNames.find((n) => n.includes('ยา') || n.toLowerCase().includes('drug'));
      if (drugSheetName) {
        const rows = XLSX.utils.sheet_to_json<Record<string, any>>(wb.Sheets[drugSheetName]);
        if (rows.length > 0) {
          const parsedDrugs: DrugItem[] = rows
            .map((r, idx) => {
              const name = String(r['ชื่อยา'] || r['name'] || r['ชื่อรายการ'] || '').trim();
              if (!name) return null;
              const rawCat = String(r['หมวดหมู่'] || r['category'] || 'monthly').trim();
              const category: DrugItem['category'] =
                rawCat === 'quarterly' || rawCat === 'adhoc' ? rawCat : 'monthly';
              importedCount++;
              return {
                id: String(r['ID'] || r['id'] || `drug_xlsx_${Date.now()}_${idx}`),
                name,
                category,
                remaining: Number(r['คงเหลือ'] ?? r['remaining'] ?? r['จำนวน'] ?? 0) || 0,
                minStock: Number(r['ขั้นต่ำ'] ?? r['minStock'] ?? 5) || 5,
                unit: String(r['หน่วย'] || r['unit'] || 'amp'),
                expDate: String(r['EXP'] || r['expDate'] || r['exp'] || '').trim() || undefined,
                note: String(r['หมายเหตุ'] || r['note'] || '').trim() || undefined,
              } as DrugItem;
            })
            .filter(Boolean) as DrugItem[];
          if (parsedDrugs.length > 0) {
            nextDrugs.splice(0, nextDrugs.length, ...parsedDrugs);
          }
        }
      }

      // Bag & Cart sheets
      const mapListSheet = (cat: 'bag' | 'cart', matcher: (s: string) => boolean) => {
        const sName = wb.SheetNames.find(matcher);
        if (!sName) return;
        const rows = XLSX.utils.sheet_to_json<Record<string, any>>(wb.Sheets[sName]);
        if (rows.length === 0) return;
        const groups: Record<string, EquipmentItem[]> = {};
        rows.forEach((r, idx) => {
          const name = String(r['ชื่อรายการ'] || r['name'] || '').trim();
          if (!name) return;
          const gName = String(r['กลุ่ม'] || r['group'] || 'ทั่วไป').trim() || 'ทั่วไป';
          if (!groups[gName]) groups[gName] = [];
          importedCount++;
          groups[gName].push({
            id: String(r['ID'] || r['id'] || `${cat}_xlsx_${Date.now()}_${idx}`),
            name,
            qty: String(r['จำนวน'] ?? r['qty'] ?? '1'),
            exp: String(r['EXP'] || r['exp'] || '').trim() || undefined,
            note: String(r['หมายเหตุ'] || r['note'] || '').trim() || undefined,
            category: gName,
            location: gName,
            type: cat,
          });
        });
        if (Object.keys(groups).length > 0) {
          nextLists[cat] = {
            title: nextLists[cat]?.title || (cat === 'bag' ? 'กระเป๋าฉุกเฉิน' : 'รถฉุกเฉิน'),
            sheet: nextLists[cat]?.sheet || (cat === 'bag' ? 'กระเป๋า Emergency' : 'รถ Emergency'),
            groups,
          };
        }
      };

      mapListSheet('bag', (n) => n.includes('กระเป๋า') || n.toLowerCase().includes('bag'));
      mapListSheet('cart', (n) => n.includes('รถ') || n.toLowerCase().includes('cart'));

      // Sheet: ครุภัณฑ์ประจำห้อง
      const roomSheetName = wb.SheetNames.find((n) => n.includes('ครุภัณฑ์') || n.toLowerCase().includes('room'));
      if (roomSheetName) {
        const rows = XLSX.utils.sheet_to_json<Record<string, any>>(wb.Sheets[roomSheetName]);
        if (rows.length > 0) {
          const groupedRooms: Record<string, EquipmentItem[]> = {};
          rows.forEach((r, idx) => {
            const name = String(r['ชื่อครุภัณฑ์'] || r['ชื่อรายการ'] || r['name'] || '').trim();
            if (!name) return;
            const roomId = String(r['ห้อง'] || r['roomId'] || 'or1').trim() || 'or1';
            if (!groupedRooms[roomId]) groupedRooms[roomId] = [];
            importedCount++;
            groupedRooms[roomId].push({
              id: String(r['ID'] || r['id'] || `eq_${roomId}_xlsx_${Date.now()}_${idx}`),
              name,
              qty: String(r['จำนวน'] ?? r['qty'] ?? '1'),
              exp: String(r['EXP'] || r['exp'] || '').trim() || undefined,
              code: String(r['รหัสครุภัณฑ์'] || r['code'] || '').trim() || undefined,
              roomId,
              type: 'room',
            });
          });
          Object.entries(groupedRooms).forEach(([rId, arr]) => {
            nextEquipment[rId] = arr;
          });
        }
      }

      if (importedCount === 0) {
        setSystemBanner({
          type: 'err',
          text: 'ไม่พบข้อมูลที่รองรับในไฟล์ Excel (กรุณาใช้เทมเพลตจากการส่งออก Excel ของระบบ)',
        });
        return;
      }

      const payload: WardBackupPayload = {
        version: 1,
        wardId,
        exportedAt: new Date().toISOString(),
        lists: nextLists,
        drugs: nextDrugs,
        equipment: nextEquipment,
        globalChecks: globalChecks || {},
        emergencyWeekDates: emergencyWeekDates || {},
      };
      const res = await onImportBackupJson(payload);
      setSystemBanner({
        type: res.ok ? 'ok' : 'err',
        text: res.ok
          ? `นำเข้าไฟล์ Excel สำเร็จ (${importedCount} รายการ)`
          : res.message,
      });
    } catch (err: any) {
      setSystemBanner({
        type: 'err',
        text: 'ไม่สามารถอ่านไฟล์ Excel ได้: ' + (err?.message || ''),
      });
    }
  };

  const unRestoredTrash = trashItems.filter(
    (t) => !t.restoredAt && !locallyRestoredTrashIds[t.id]
  );

  const handleRequestClose = () => {
    if (dirtyCount > 0) {
      setConfirmDiscardDirty(true);
      return;
    }
    onClose();
  };

  return (
    <AnimatedModal
      isOpen={isOpen}
      onClose={handleRequestClose}
      zIndexClass="z-[9999]"
      backdropClassName="items-center justify-center p-2 sm:p-4 bg-black/50"
      panelClassName={`w-full max-w-5xl h-[92vh] sm:h-[88vh] rounded-2xl border flex flex-col overflow-hidden shadow-2xl ${
        isDark ? 'bg-[#131314] border-white/10 text-[#E3E3E3]' : 'bg-white border-slate-200 text-slate-900'
      }`}
    >
      {/* Ultra-Minimalist Header */}
      <div
        className={`px-4 sm:px-5 py-3.5 border-b flex items-center justify-between gap-2 shrink-0 ${
          isDark ? 'border-white/10' : 'border-slate-100'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-slate-900/10 text-slate-700 dark:bg-white/10 dark:text-zinc-200 flex items-center justify-center shrink-0">
            <Shield size={15} />
          </div>
          <h2 className="text-sm font-bold truncate">ศูนย์บัญชาการหลังบ้าน</h2>
          <span
            className={`hidden sm:inline-block text-xs px-2 py-0.5 rounded font-medium truncate max-w-[180px] ${
              isDark ? 'bg-white/10 text-slate-300' : 'bg-slate-100 text-slate-600'
            }`}
          >
            {activeChannel.name}
          </span>
        </div>
        <button
          type="button"
          onClick={handleRequestClose}
          className="p-1.5 rounded-full hover:bg-slate-100 dark:hover:bg-white/10 text-slate-500 transition cursor-pointer shrink-0"
          aria-label="ปิดหน้าต่าง Admin Center"
        >
          <X size={16} />
        </button>
      </div>

      {/* 4 Ultra-Minimalist Flat Navigation Tabs */}
      <div
        className={`flex items-center overflow-x-auto no-scrollbar border-b px-3 sm:px-5 shrink-0 ${
          isDark ? 'border-white/10' : 'border-slate-100'
        }`}
      >
        {[
          { key: 'master', label: 'จัดการข้อมูลกลาง', icon: Database },
          { key: 'rules', label: 'กฎการทำงานหน้าบ้าน', icon: Sliders },
          { key: 'access', label: 'สิทธิ์ & ห้องวอร์ด', icon: Shield },
          {
            key: 'backup',
            label: `ย้อนเวลา & สำรองข้อมูล${unRestoredTrash.length > 0 ? ` (${unRestoredTrash.length})` : ''}`,
            icon: History,
          },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              ref={(el) => {
                tabButtonRefs.current[tab.key as AdminTab] = el;
              }}
              type="button"
              onClick={() => setActiveTab(tab.key as AdminTab)}
              className={`flex items-center gap-1.5 py-3 px-3 sm:px-4 text-xs font-semibold border-b-2 transition cursor-pointer whitespace-nowrap shrink-0 ${
                isActive
                  ? 'border-slate-900 text-slate-900 dark:border-white dark:text-white'
                  : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-slate-300'
              }`}
            >
              <Icon size={14} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Modal Body (supports left/right horizontal swipe between tabs) */}
      <div
        ref={bodyContainerRef}
        onTouchStart={handleBodyTouchStart}
        onTouchMove={handleBodyTouchMove}
        onTouchEnd={handleBodyTouchEnd}
        className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5"
      >
        {/* ================= TAB 1: MASTER DATA ================= */}
        {activeTab === 'master' && (
          <div className="space-y-4">
            {masterBanner && (
              <div
                className={`px-3.5 py-2 rounded-xl text-xs flex items-center gap-2 ${
                  masterBanner.type === 'ok'
                    ? isDark
                      ? 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/20'
                      : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : isDark
                    ? 'bg-rose-500/10 text-rose-300 border border-rose-500/20'
                    : 'bg-rose-50 text-rose-700 border border-rose-200'
                }`}
              >
                <AlertCircle size={14} className="shrink-0" />
                <span>{masterBanner.text}</span>
              </div>
            )}

            {/* Filter Bar + Search + Add Item / Bulk Import */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {[
                  { key: 'all', label: `ทั้งหมด (${allMasterRows.length})` },
                  { key: 'bag', label: `กระเป๋าฉุกเฉิน (${moduleCounts.bagCount})` },
                  { key: 'cart', label: `รถฉุกเฉิน (${moduleCounts.cartCount})` },
                  { key: 'drugs', label: `คลังยา (${moduleCounts.drugCount})` },
                  { key: 'room', label: `ครุภัณฑ์ (${moduleCounts.eqCount})` },
                ].map((cat) => (
                  <button
                    key={cat.key}
                    type="button"
                    onClick={() => setMasterCatFilter(cat.key as MasterDataCategoryFilter)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 border ${
                      masterCatFilter === cat.key
                        ? isDark
                          ? 'bg-zinc-100 text-zinc-900 border-zinc-100'
                          : 'bg-slate-900 text-white border-slate-900'
                        : isDark
                        ? 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
                <div className="relative flex-1 sm:w-52">
                  <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={masterSearch}
                    onChange={(e) => setMasterSearch(e.target.value)}
                    placeholder="ค้นหาชื่อรายการ, ห้อง..."
                    className={`w-full pl-8 pr-3 py-1.5 rounded-lg border text-xs outline-none ${
                      isDark
                        ? 'bg-black/30 border-white/15 text-white focus:border-zinc-400'
                        : 'bg-slate-50 border-slate-200 text-slate-900 focus:border-slate-500'
                    }`}
                  />
                </div>
                {canEditMasterStructure && onBulkImportMasterData && (
                  <button
                    type="button"
                    onClick={() => openAddNewItemModal()}
                    className={`flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition ${
                      isDark
                        ? 'bg-zinc-100 hover:bg-white text-zinc-900'
                        : 'bg-slate-900 hover:bg-slate-800 text-white'
                    }`}
                  >
                    <Plus size={14} />
                    <span>เพิ่มรายการ</span>
                  </button>
                )}
                {canEditMasterStructure && (
                  <button
                    type="button"
                    onClick={() => setShowBulkImport((prev) => !prev)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition ${
                      showBulkImport
                        ? isDark
                          ? 'bg-white/15 border-white/30 text-white'
                          : 'bg-slate-200 border-slate-300 text-slate-900'
                        : isDark
                        ? 'bg-white/5 border-white/15 text-slate-200 hover:bg-white/10'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <ListPlus size={14} />
                    <span>เพิ่มหลายรายการ</span>
                  </button>
                )}
              </div>
            </div>

            {/* Collapsible Bulk Import Panel */}
            {showBulkImport && canEditMasterStructure && (
              <div
                className={`border rounded-xl p-4 space-y-3 ${
                  isDark ? 'border-white/10 bg-white/[0.03]' : 'border-slate-200 bg-slate-50/70'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold">นำเข้าหลายรายการรวดเดียว (Bulk Import)</span>
                  <span className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    รูปแบบ: ชื่อรายการ, จำนวน, วันหมดอายุ (1 บรรทัดต่อ 1 รายการ)
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-semibold mb-1 text-slate-400">
                      หมวดหมู่ปลายทาง
                    </label>
                    <select
                      value={bulkCategory}
                      onChange={(e) => setBulkCategory(e.target.value as any)}
                      className={`w-full px-3 py-1.5 rounded-lg border text-xs outline-none ${
                        isDark
                          ? 'bg-black/40 border-white/15 text-white'
                          : 'bg-white border-slate-300 text-slate-900'
                      }`}
                    >
                      <option value="bag">กระเป๋าฉุกเฉิน</option>
                      <option value="cart">รถฉุกเฉิน</option>
                      <option value="drugs">คลังยาและสารน้ำ</option>
                      <option value="room">ครุภัณฑ์ประจำห้อง</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold mb-1 text-slate-400">
                      กลุ่ม / ห้องผ่าตัด
                    </label>
                    <select
                      value={bulkGroupOrRoom}
                      onChange={(e) => setBulkGroupOrRoom(e.target.value)}
                      className={`w-full px-3 py-1.5 rounded-lg border text-xs outline-none ${
                        isDark
                          ? 'bg-black/40 border-white/15 text-white'
                          : 'bg-white border-slate-300 text-slate-900'
                      }`}
                    >
                      {groupChoicesForBulk.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {(bulkCategory === 'bag' || bulkCategory === 'cart') && (
                  <input
                    type="text"
                    value={bulkCustomGroup}
                    onChange={(e) => setBulkCustomGroup(e.target.value)}
                    placeholder="หรือพิมพ์ชื่อกลุ่มใหม่ (ไม่บังคับ เช่น ชั้น 1 ยาฉุกเฉิน)"
                    className={`w-full px-3 py-1.5 rounded-lg border text-xs outline-none ${
                      isDark
                        ? 'bg-black/40 border-white/15 text-white'
                        : 'bg-white border-slate-300 text-slate-900'
                    }`}
                  />
                )}

                <textarea
                  rows={5}
                  value={bulkRawText}
                  onChange={(e) => setBulkRawText(e.target.value)}
                  placeholder={
                    'รองรับทั้ง Excel/CSV (ชื่อ, จำนวน, วันหมดอายุ)\nหรือรูปแบบครุภัณฑ์ 91 รายการ:\n1. เครื่องดมยาครบชุด | พัสดุ: ... | SAP: - | สเปก: ... | ราคา: ... | ที่ตั้ง: OR1 | สถานะ: ใช้งานได้'
                  }
                  className={`w-full px-3 py-2 rounded-lg border text-xs font-mono outline-none ${
                    isDark
                      ? 'bg-black/40 border-white/15 text-white focus:border-blue-500'
                      : 'bg-white border-slate-300 text-slate-900 focus:border-blue-500'
                  }`}
                />

                <div className="flex items-center justify-between gap-2">
                  <span className={`text-xs tabular-nums ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    ตรวจพบ {parsedBulkItems.length} รายการพร้อมนำเข้า (ระบบจะบันทึก Snapshot ให้ก่อนอัตโนมัติ)
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowBulkImport(false)}
                      className="px-3 py-1.5 rounded-lg text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                    >
                      ปิด
                    </button>
                    <button
                      type="button"
                      disabled={parsedBulkItems.length === 0 || bulkImporting || !onBulkImportMasterData}
                      onClick={() => void handleBulkImportSubmit()}
                      className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-900 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer transition-colors"
                    >
                      {bulkImporting ? <Loader2 size={13} className="animate-spin" /> : <ListPlus size={13} />}
                      <span>{bulkImporting ? 'กำลังนำเข้า...' : `นำเข้า ${parsedBulkItems.length} รายการ`}</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Dirty Rows Sticky Save Bar */}
            {dirtyCount > 0 && (
              <div
                className={`sticky top-0 z-10 px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-3 shadow-sm ${
                  isDark
                    ? 'bg-[#282A2C] text-zinc-100'
                    : 'bg-slate-100 text-slate-900'
                }`}
              >
                <span className="text-xs font-semibold">
                  มีการแก้ไขที่ยังไม่บันทึก {dirtyCount} รายการ
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setDirtyRows({})}
                    className="px-2.5 py-1 rounded-lg text-xs font-medium hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="button"
                    disabled={masterSaving || !onBatchSaveMasterData}
                    onClick={() => void handleSaveDirtyRows()}
                    className="flex items-center gap-1.5 px-3.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-900 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer transition-colors"
                  >
                    {masterSaving ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
                    <span>{masterSaving ? 'กำลังบันทึก...' : `บันทึกทั้งหมด (${dirtyCount})`}</span>
                  </button>
                </div>
              </div>
            )}

            {/* Category-Aware Master Table */}
            <div className={`border rounded-xl overflow-hidden ${isDark ? 'border-white/10' : 'border-slate-200'}`}>
              <div className="overflow-x-auto table-horizontal-scrollbar">
                <table className="w-full min-w-[820px] text-left border-collapse text-xs">
                  <thead>
                    <tr
                      className={`border-b text-xs font-semibold tracking-normal ${
                        isDark ? 'bg-white/5 border-white/10 text-slate-400' : 'bg-slate-50 border-slate-200 text-slate-500'
                      }`}
                    >
                      <th className="py-2.5 px-2.5 w-14 min-w-[56px] text-center whitespace-nowrap">รูป</th>
                      {masterCatFilter === 'drugs' ? (
                        <>
                          <th className="py-2.5 px-2.5 min-w-[190px] whitespace-nowrap">ชนิดยา / สารน้ำ</th>
                          <th className="py-2.5 px-2.5 min-w-[125px] whitespace-nowrap">คลังย่อย</th>
                          <th className="py-2.5 px-2.5 w-24 min-w-[88px] whitespace-nowrap">คงเหลือ</th>
                          <th className="py-2.5 px-2.5 w-28 min-w-[105px] whitespace-nowrap">รับเพิ่ม / รวม</th>
                          <th className="py-2.5 px-2.5 w-32 min-w-[120px] whitespace-nowrap">ยอดขั้นต่ำ</th>
                          <th className="py-2.5 px-2.5 min-w-[140px] whitespace-nowrap">EXP / หมายเหตุ</th>
                        </>
                      ) : masterCatFilter === 'room' ? (
                        <>
                          <th className="py-2.5 px-2.5 w-16 min-w-[60px] whitespace-nowrap">ลำดับ</th>
                          <th className="py-2.5 px-2.5 min-w-[190px] whitespace-nowrap">รายการ / สเปก</th>
                          <th className="py-2.5 px-2.5 min-w-[145px] whitespace-nowrap">พัสดุ / SAP</th>
                          <th className="py-2.5 px-2.5 min-w-[145px] whitespace-nowrap">ห้อง / ที่ตั้งจริง</th>
                          <th className="py-2.5 px-2.5 w-28 min-w-[110px] whitespace-nowrap">จำนวน / ราคา</th>
                          <th className="py-2.5 px-2.5 min-w-[140px] whitespace-nowrap">ผลสำรวจ / หมายเหตุ</th>
                        </>
                      ) : (
                        <>
                          <th className="py-2.5 px-2.5 min-w-[210px] whitespace-nowrap">
                            {masterCatFilter === 'bag' || masterCatFilter === 'cart'
                              ? 'รายการ (ตรงตามรายงาน W1–W5)'
                              : 'ชื่อรายการ'}
                          </th>
                          <th className="py-2.5 px-2.5 min-w-[165px] whitespace-nowrap">หมวด / ตำแหน่ง</th>
                          <th className="py-2.5 px-2.5 w-28 min-w-[100px] whitespace-nowrap">จำนวน</th>
                          <th className="py-2.5 px-2.5 w-40 min-w-[155px] whitespace-nowrap">EXP / หมายเหตุ</th>
                        </>
                      )}
                      <th
                        className={`py-2.5 px-2.5 w-28 min-w-[116px] text-right whitespace-nowrap sticky right-0 z-10 border-l ${
                          isDark
                            ? 'bg-[#1a1b1e] border-white/10'
                            : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        จัดการ
                      </th>
                    </tr>
                  </thead>
                  <tbody className={`divide-y ${isDark ? 'divide-white/5' : 'divide-slate-100'}`}>
                    {filteredMasterRows.slice(0, masterVisibleLimit).map((row) => {
                      const merged = mergeRowWithPatch(row, dirtyRows[row.uidKey]);
                      const isDirty = Boolean(dirtyRows[row.uidKey]);
                      const isUploading = uploadingRowKey === row.uidKey;
                      const catLabel =
                        row.categoryType === 'bag'
                          ? 'กระเป๋า'
                          : row.categoryType === 'cart'
                          ? 'รถฉุกเฉิน'
                          : row.categoryType === 'drugs'
                          ? 'คลังยา'
                          : 'ครุภัณฑ์';
                      const groupLabel =
                        row.categoryType === 'room'
                          ? ROOMS.find((r) => r.id === (merged.targetGroupOrRoom || row.groupOrRoom))?.n ||
                            row.groupOrRoom
                          : row.categoryType === 'drugs'
                          ? (merged.targetGroupOrRoom || row.groupOrRoom) === 'quarterly'
                            ? 'รายไตรมาส'
                            : (merged.targetGroupOrRoom || row.groupOrRoom) === 'adhoc'
                            ? 'เบิกฉุกเฉิน'
                            : 'รายเดือน'
                          : merged.targetGroupOrRoom || row.groupOrRoom;

                      const drugTotal =
                        (Number(String(merged.qtyText).replace(/[^\d.-]/g, '')) || 0) +
                        (Number(merged.receivedQty ?? 0) || 0);

                      return (
                        <tr
                          key={row.uidKey}
                          className={`group row-perf transition-colors ${
                            isDirty
                              ? isDark
                                ? 'bg-amber-500/10'
                                : 'bg-amber-50/70'
                              : isDark
                              ? 'hover:bg-white/[0.03]'
                              : 'hover:bg-slate-50/80'
                          }`}
                        >
                          {/* Image upload cell */}
                          <td className="py-1.5 px-2 text-center whitespace-nowrap">
                            <label
                              className={`relative inline-flex items-center justify-center w-8 h-8 rounded-lg border overflow-hidden cursor-pointer ${
                                isDark
                                  ? 'border-white/15 bg-black/30 hover:border-blue-400'
                                  : 'border-slate-200 bg-slate-50 hover:border-blue-500'
                              }`}
                              title="เปลี่ยนรูปภาพ"
                            >
                              {isUploading ? (
                                <Loader2 size={13} className="animate-spin text-blue-500" />
                              ) : merged.img ? (
                                <img
                                  src={merged.img}
                                  alt={merged.name}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <ImageIcon size={13} className="text-slate-400" />
                              )}
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  if (f) void handleRowImageSelect(row, f);
                                  e.target.value = '';
                                }}
                              />
                            </label>
                          </td>

                          {/* DRUGS-SPECIFIC COLUMNS (matching DrugInventoryReportPreview 8 columns) */}
                          {masterCatFilter === 'drugs' ? (
                            <>
                              <td className="py-1.5 px-2">
                                <input
                                  type="text"
                                  disabled={!canEditMasterStructure}
                                  value={merged.name}
                                  onChange={(e) => stageRowEdit(row, { name: e.target.value })}
                                  className={`w-full min-w-[170px] px-2 py-1 rounded border text-xs outline-none disabled:opacity-70 ${
                                    isDark
                                      ? 'bg-black/20 border-white/10 focus:border-zinc-400 focus:bg-black/40 text-white'
                                      : 'bg-white border-slate-200 focus:border-slate-500 text-slate-900'
                                  }`}
                                />
                                {merged.unit && (
                                  <div className={`px-2 text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                    หน่วย: {merged.unit}
                                    {merged.receivedDate ? ` · รับล่าสุด ${merged.receivedDate}` : ''}
                                  </div>
                                )}
                              </td>
                              <td className="py-1.5 px-2 whitespace-nowrap">
                                <span className={`text-xs font-medium ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                                  {groupLabel}
                                </span>
                              </td>
                              <td className="py-1.5 px-2">
                                <input
                                  type="number"
                                  min={0}
                                  disabled={!canEditMasterStructure}
                                  value={merged.qtyText}
                                  onChange={(e) => stageRowEdit(row, { qtyText: e.target.value })}
                                  className={`w-20 px-2 py-1 rounded border text-xs tabular-nums outline-none disabled:opacity-70 ${
                                    isDark
                                      ? 'bg-black/20 border-white/10 focus:border-blue-500 text-white'
                                      : 'bg-white border-slate-200 focus:border-blue-500 text-slate-900'
                                  }`}
                                />
                              </td>
                              <td className="py-1.5 px-2">
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="number"
                                    min={0}
                                    disabled={!canEditMasterStructure}
                                    value={merged.receivedQty ?? 0}
                                    onChange={(e) =>
                                      stageRowEdit(row, { receivedQty: Math.max(0, Number(e.target.value) || 0) })
                                    }
                                    className={`w-16 px-2 py-1 rounded border text-xs tabular-nums outline-none disabled:opacity-70 ${
                                      isDark
                                        ? 'bg-black/20 border-white/10 focus:border-blue-500 text-white'
                                        : 'bg-white border-slate-200 focus:border-blue-500 text-slate-900'
                                    }`}
                                    title="จำนวนที่รับ"
                                  />
                                  <span className={`text-xs tabular-nums whitespace-nowrap ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                    = {drugTotal}
                                  </span>
                                </div>
                              </td>
                              <td className="py-1.5 px-2">
                                <input
                                  type="number"
                                  min={0}
                                  disabled={!canEditMasterStructure}
                                  value={merged.minStock ?? 0}
                                  onChange={(e) =>
                                    stageRowEdit(row, { minStock: Math.max(0, Number(e.target.value) || 0) })
                                  }
                                  className={`w-16 px-2 py-1 rounded border text-xs tabular-nums outline-none disabled:opacity-70 ${
                                    isDark
                                      ? 'bg-black/20 border-white/10 focus:border-blue-500 text-white'
                                      : 'bg-white border-slate-200 focus:border-blue-500 text-slate-900'
                                  }`}
                                  title="ยอดต่ำสุด"
                                />
                              </td>
                              <td className="py-1.5 px-2">
                                <input
                                  type="text"
                                  value={merged.expText}
                                  placeholder="YYYY-MM-DD"
                                  onChange={(e) => stageRowEdit(row, { expText: e.target.value })}
                                  className={`w-full min-w-[115px] px-2 py-1 rounded border text-xs tabular-nums outline-none ${
                                    isDark
                                      ? 'bg-black/20 border-white/10 focus:border-blue-500 text-white'
                                      : 'bg-white border-slate-200 focus:border-blue-500 text-slate-900'
                                  }`}
                                />
                                {merged.note && (
                                  <div className={`text-xs truncate max-w-[130px] mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                    {merged.note}
                                  </div>
                                )}
                              </td>
                            </>
                          ) : masterCatFilter === 'room' ? (
                            /* ROOM EQUIPMENT-SPECIFIC COLUMNS (matching EquipmentReportPreview) */
                            <>
                              <td className="py-1.5 px-2">
                                <input
                                  type="text"
                                  disabled={!canEditMasterStructure}
                                  value={merged.orderNo || ''}
                                  onChange={(e) => stageRowEdit(row, { orderNo: e.target.value })}
                                  placeholder="#"
                                  className={`w-14 px-2 py-1 rounded border text-xs tabular-nums outline-none disabled:opacity-70 ${
                                    isDark
                                      ? 'bg-black/20 border-white/10 focus:border-blue-500 text-white'
                                      : 'bg-white border-slate-200 focus:border-blue-500 text-slate-900'
                                  }`}
                                />
                              </td>
                              <td className="py-1.5 px-2">
                                <input
                                  type="text"
                                  disabled={!canEditMasterStructure}
                                  value={merged.name}
                                  onChange={(e) => stageRowEdit(row, { name: e.target.value })}
                                  className={`w-full min-w-[175px] px-2 py-1 rounded border text-xs outline-none disabled:opacity-70 ${
                                    isDark
                                      ? 'bg-black/20 border-white/10 focus:border-zinc-400 focus:bg-black/40 text-white'
                                      : 'bg-white border-slate-200 focus:border-slate-500 text-slate-900'
                                  }`}
                                />
                                {merged.spec && (
                                  <div className={`px-2 text-xs truncate max-w-[220px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                    {merged.spec}
                                  </div>
                                )}
                              </td>
                              <td className="py-1.5 px-2">
                                <div className="space-y-1">
                                  <input
                                    type="text"
                                    disabled={!canEditMasterStructure}
                                    value={merged.assetCode || ''}
                                    placeholder="หมายเลขพัสดุ"
                                    onChange={(e) => stageRowEdit(row, { assetCode: e.target.value })}
                                    className={`w-full min-w-[125px] px-2 py-0.5 rounded border text-xs font-mono tabular-nums outline-none disabled:opacity-70 ${
                                      isDark
                                        ? 'bg-black/20 border-white/10 focus:border-blue-500 text-white'
                                        : 'bg-white border-slate-200 focus:border-blue-500 text-slate-900'
                                    }`}
                                  />
                                  <div className={`px-1 text-xs font-mono truncate max-w-[130px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                    SAP: {merged.sapCode || '-'}
                                  </div>
                                </div>
                              </td>
                              <td className="py-1.5 px-2">
                                <div className={`text-xs font-medium truncate max-w-[135px] ${isDark ? 'text-slate-200' : 'text-slate-700'}`}>
                                  {groupLabel}
                                </div>
                                <input
                                  type="text"
                                  disabled={!canEditMasterStructure}
                                  value={merged.location || ''}
                                  placeholder="สถานที่ตั้ง"
                                  onChange={(e) => stageRowEdit(row, { location: e.target.value })}
                                  className={`mt-0.5 w-full min-w-[125px] px-1.5 py-0.5 rounded border text-xs outline-none disabled:opacity-70 ${
                                    isDark
                                      ? 'bg-black/20 border-white/10 focus:border-blue-500 text-slate-300'
                                      : 'bg-white border-slate-200 focus:border-blue-500 text-slate-600'
                                  }`}
                                />
                              </td>
                              <td className="py-1.5 px-2">
                                <input
                                  type="text"
                                  disabled={!canEditMasterStructure}
                                  value={merged.price || ''}
                                  placeholder="ราคา"
                                  onChange={(e) => stageRowEdit(row, { price: e.target.value })}
                                  className={`w-24 px-2 py-1 rounded border text-xs tabular-nums outline-none disabled:opacity-70 ${
                                    isDark
                                      ? 'bg-black/20 border-white/10 focus:border-blue-500 text-white'
                                      : 'bg-white border-slate-200 focus:border-blue-500 text-slate-900'
                                  }`}
                                />
                                <div className={`text-xs px-1 mt-0.5 tabular-nums ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                  จำนวน {merged.qtyText}
                                </div>
                              </td>
                              <td className="py-1.5 px-2">
                                <input
                                  type="text"
                                  value={merged.statusNote || ''}
                                  placeholder="ผลสำรวจ / หมายเหตุ"
                                  onChange={(e) => stageRowEdit(row, { statusNote: e.target.value })}
                                  className={`w-full min-w-[125px] px-2 py-1 rounded border text-xs outline-none ${
                                    isDark
                                      ? 'bg-black/20 border-white/10 focus:border-blue-500 text-white'
                                      : 'bg-white border-slate-200 focus:border-blue-500 text-slate-900'
                                  }`}
                                />
                              </td>
                            </>
                          ) : (
                            /* ALL / BAG / CART SUMMARY COLUMNS */
                            <>
                              <td className="py-1.5 px-2">
                                <input
                                  type="text"
                                  disabled={!canEditMasterStructure}
                                  value={merged.name}
                                  onChange={(e) => stageRowEdit(row, { name: e.target.value })}
                                  className={`w-full min-w-[180px] px-2 py-1 rounded border text-xs outline-none disabled:opacity-70 disabled:cursor-not-allowed ${
                                    isDark
                                      ? 'bg-black/20 border-white/10 focus:border-zinc-400 focus:bg-black/40 text-white'
                                      : 'bg-white border-slate-200 focus:border-slate-500 text-slate-900'
                                  }`}
                                />
                                {row.categoryType === 'room' &&
                                  (merged.orderNo || merged.assetCode || merged.sapCode || merged.location || merged.statusNote) && (
                                    <div className={`px-2 text-xs truncate max-w-[260px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                      {[
                                        merged.orderNo ? `#${merged.orderNo}` : null,
                                        merged.assetCode && merged.assetCode !== '-' ? merged.assetCode : null,
                                        merged.sapCode && merged.sapCode !== '-' ? `SAP:${merged.sapCode}` : null,
                                        merged.location,
                                        merged.statusNote,
                                      ]
                                        .filter(Boolean)
                                        .join(' · ')}
                                    </div>
                                  )}
                                {(row.categoryType === 'bag' || row.categoryType === 'cart') &&
                                  Array.isArray(merged.subItems) &&
                                  merged.subItems.length > 0 && (
                                    <div className={`px-2 text-xs ${isDark ? 'text-blue-300' : 'text-blue-600'}`}>
                                      มีรายการย่อย {merged.subItems.length} รายการ
                                    </div>
                                  )}
                                {row.categoryType === 'drugs' && (
                                  <div className={`px-2 text-xs tabular-nums ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                    รับ {merged.receivedQty ?? 0} · ขั้นต่ำ {merged.minStock ?? 0}
                                  </div>
                                )}
                              </td>

                              <td className="py-1.5 px-2 whitespace-nowrap">
                                <span className={`text-xs font-medium ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                                  {catLabel}
                                </span>
                                <span className={`mx-1 ${isDark ? 'text-slate-600' : 'text-slate-300'}`}>·</span>
                                <span className={`truncate max-w-[120px] inline-block align-bottom text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                  {groupLabel}
                                </span>
                              </td>

                              <td className="py-1.5 px-2">
                                <input
                                  type="text"
                                  disabled={!canEditMasterStructure}
                                  value={merged.qtyText}
                                  onChange={(e) => stageRowEdit(row, { qtyText: e.target.value })}
                                  className={`w-full min-w-[80px] px-2 py-1 rounded border text-xs tabular-nums outline-none disabled:opacity-70 disabled:cursor-not-allowed ${
                                    isDark
                                      ? 'bg-black/20 border-white/10 focus:border-blue-500 text-white'
                                      : 'bg-white border-slate-200 focus:border-blue-500 text-slate-900'
                                  }`}
                                />
                              </td>

                              <td className="py-1.5 px-2">
                                <input
                                  type="text"
                                  value={merged.expText}
                                  placeholder="วว/ดด/พ.ศ."
                                  onChange={(e) => stageRowEdit(row, { expText: e.target.value })}
                                  className={`w-full min-w-[122px] px-2 py-1 rounded border text-xs tabular-nums outline-none ${
                                    isDark
                                      ? 'bg-black/20 border-white/10 focus:border-blue-500 text-white'
                                      : 'bg-white border-slate-200 focus:border-blue-500 text-slate-900'
                                  }`}
                                />
                                {merged.expText && (
                                  <div className={`text-xs px-1 mt-0.5 tabular-nums ${isDark ? 'text-blue-300' : 'text-blue-600'}`}>
                                    พ.ศ.: {formatAnyExpDisplayBE(merged.expText) || merged.expText}
                                  </div>
                                )}
                              </td>
                            </>
                          )}

                          {/* Category-Specific Full Edit + Quick Delete Actions (Always sticky-visible on right) */}
                          <td
                            className={`py-1.5 px-2 text-right whitespace-nowrap sticky right-0 z-10 border-l ${
                              isDirty
                                ? isDark
                                  ? 'bg-[#252118] border-white/10'
                                  : 'bg-amber-50 border-slate-200'
                                : isDark
                                ? 'bg-[#131314] group-hover:bg-[#191a1d] border-white/10'
                                : 'bg-white group-hover:bg-slate-50 border-slate-200'
                            }`}
                          >
                            <div className="inline-flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  setEditingItemModalDraft({
                                    ...merged,
                                    subItems: merged.subItems ? [...merged.subItems] : [],
                                    subItemQuantities: merged.subItemQuantities
                                      ? [...merged.subItemQuantities]
                                      : [],
                                    subExps: merged.subExps
                                      ? merged.subExps.map((s) => ({ ...s }))
                                      : [],
                                  })
                                }
                                className={`px-2.5 py-1 rounded-lg border text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition whitespace-nowrap ${
                                  isDark
                                    ? 'border-white/20 bg-white/10 hover:bg-white/20 text-white'
                                    : 'border-slate-300 bg-slate-900 hover:bg-slate-800 text-white'
                                }`}
                                title={`แก้ไขรายละเอียดแบบเจาะจง (${catLabel})`}
                              >
                                <Edit3 size={11} />
                                <span>แก้ไข</span>
                              </button>

                              {!canDeleteMaster ? (
                                <span className="text-xs text-slate-400 dark:text-zinc-600 select-none px-1 whitespace-nowrap" title="ถูกล็อกการลบ">
                                  ล็อก
                                </span>
                              ) : confirmDeleteRowKey === row.uidKey ? (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      if (!onQuickDeleteMasterItem) return;
                                      const res = await onQuickDeleteMasterItem(row);
                                      setConfirmDeleteRowKey(null);
                                      setMasterBanner({
                                        type: res.ok ? 'ok' : 'err',
                                        text: res.message || (res.ok ? 'ลบรายการแล้ว' : 'ลบไม่สำเร็จ'),
                                      });
                                    }}
                                    className="px-2 py-0.5 rounded bg-rose-600 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                                  >
                                    ลบ
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteRowKey(null)}
                                    className="px-1.5 py-0.5 rounded text-xs text-slate-400 hover:text-slate-200 cursor-pointer whitespace-nowrap"
                                  >
                                    ไม่
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  disabled={!onQuickDeleteMasterItem}
                                  onClick={() => setConfirmDeleteRowKey(row.uidKey)}
                                  className="p-1.5 rounded text-slate-400 hover:text-rose-500 transition cursor-pointer"
                                  title="ย้ายรายการไปถังขยะ"
                                >
                                  <Trash2 size={13} />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {filteredMasterRows.length === 0 && (
                      <tr>
                        <td colSpan={8} className="py-8 text-center text-xs text-slate-400">
                          ไม่พบรายการที่ตรงกับคำค้นหา
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {filteredMasterRows.length > masterVisibleLimit && (
                <div
                  className={`p-2.5 border-t flex items-center justify-between text-xs ${
                    isDark ? 'border-white/10 bg-white/[0.02]' : 'border-slate-100 bg-slate-50'
                  }`}
                >
                  <span className={isDark ? 'text-slate-400' : 'text-slate-500'}>
                    แสดง {masterVisibleLimit} จากทั้งหมด {filteredMasterRows.length} รายการ
                  </span>
                  <button
                    type="button"
                    onClick={() => setMasterVisibleLimit((n) => n + 100)}
                    className="px-3 py-1 rounded-lg bg-blue-600/15 text-blue-500 font-semibold hover:bg-blue-600/25 cursor-pointer"
                  >
                    โหลดเพิ่ม (+100)
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ================= TAB 2: APP RULES & UI ================= */}
        {activeTab === 'rules' && (
          <form onSubmit={handleSaveRules} className="space-y-5">
            {rulesBanner && (
              <div
                className={`px-3.5 py-2 rounded-xl text-xs flex items-center gap-2 ${
                  rulesBanner.type === 'ok'
                    ? isDark
                      ? 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/20'
                      : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : isDark
                    ? 'bg-rose-500/10 text-rose-300 border border-rose-500/20'
                    : 'bg-rose-50 text-rose-700 border border-rose-200'
                }`}
              >
                <Check size={14} className="shrink-0" />
                <span>{rulesBanner.text}</span>
              </div>
            )}

            {/* Expiry Alert Threshold */}
            <div className={`rounded-2xl p-4 space-y-3 ${isDark ? 'bg-white/[0.03]' : 'bg-slate-50/80'}`}>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                แจ้งเตือนวันหมดอายุล่วงหน้า
              </h3>
              <div className="grid grid-cols-4 gap-2">
                {([15, 30, 60, 90] as const).map((days) => (
                  <button
                    key={days}
                    type="button"
                    onClick={() => setDraftExpiryDays(days)}
                    className={`py-2 px-3 rounded-xl text-xs font-semibold tabular-nums transition cursor-pointer ${
                      draftExpiryDays === days
                        ? isDark
                          ? 'bg-zinc-100 text-zinc-900'
                          : 'bg-slate-900 text-white'
                        : isDark
                        ? 'bg-white/5 text-slate-300 hover:bg-white/10'
                        : 'bg-white text-slate-700 hover:bg-slate-100 shadow-2xs'
                    }`}
                  >
                    {days} วัน
                  </button>
                ))}
              </div>
            </div>

            {/* PDF Report Header & Default Position */}
            <div className={`border rounded-xl p-4 space-y-3 ${isDark ? 'border-white/10' : 'border-slate-200'}`}>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                หัวกระดาษรายงาน PDF และตำแหน่งผู้ตรวจเริ่มต้น
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    ชื่อหน่วยงาน / โรงพยาบาล (แสดงในรายงาน PDF)
                  </label>
                  <input
                    type="text"
                    value={draftHospitalName}
                    onChange={(e) => setDraftHospitalName(e.target.value)}
                    placeholder="คลินิกงานบริการผู้ป่วยในวิสัญญี"
                    className={`w-full px-3 py-2 rounded-xl border text-xs outline-none ${
                      isDark
                        ? 'bg-black/30 border-white/15 text-white focus:border-blue-500'
                        : 'bg-slate-50 border-slate-300 text-slate-900 focus:border-blue-500'
                    }`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    ตำแหน่งผู้ตรวจสอบเริ่มต้น
                  </label>
                  <input
                    type="text"
                    value={draftInspectorPos}
                    onChange={(e) => setDraftInspectorPos(e.target.value)}
                    placeholder="พยาบาลวิสัญญี"
                    className={`w-full px-3 py-2 rounded-xl border text-xs outline-none ${
                      isDark
                        ? 'bg-black/30 border-white/15 text-white focus:border-blue-500'
                        : 'bg-slate-50 border-slate-300 text-slate-900 focus:border-blue-500'
                    }`}
                  />
                </div>
              </div>
            </div>

            {/* Ward Notice Banner */}
            <div className={`rounded-2xl p-4 space-y-3 ${isDark ? 'bg-white/[0.03]' : 'bg-slate-50/80'}`}>
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-2.5">
                  <Megaphone size={16} className="text-amber-500 shrink-0" />
                  <p className="text-xs font-bold">ป้ายประกาศหน้าวอร์ด</p>
                </div>
                <button
                  type="button"
                  onClick={() => setDraftNoticeEnabled((v) => !v)}
                  className={`w-11 h-6 rounded-full transition relative cursor-pointer p-0.5 shrink-0 ${
                    draftNoticeEnabled ? 'bg-emerald-600' : isDark ? 'bg-white/20' : 'bg-slate-300'
                  }`}
                >
                  <div
                    className={`w-5 h-5 rounded-full bg-white transition-transform ${
                      draftNoticeEnabled ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              <textarea
                rows={2}
                value={draftNoticeText}
                onChange={(e) => setDraftNoticeText(e.target.value)}
                placeholder="พิมพ์ข้อความประกาศ..."
                className={`w-full px-3 py-2 rounded-xl border text-xs outline-none ${
                  isDark
                    ? 'bg-black/30 border-white/15 text-white focus:border-zinc-400'
                    : 'bg-white border-slate-200 text-slate-900 focus:border-slate-500'
                }`}
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={rulesSaving}
                className={`flex items-center gap-2 px-5 py-2 rounded-xl disabled:opacity-50 text-xs font-semibold cursor-pointer transition ${
                  isDark
                    ? 'bg-zinc-100 hover:bg-white text-zinc-900'
                    : 'bg-slate-900 hover:bg-slate-800 text-white'
                }`}
              >
                {rulesSaving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                <span>{rulesSaving ? 'กำลังบันทึก...' : 'บันทึกการตั้งค่า'}</span>
              </button>
            </div>
          </form>
        )}

        {/* ================= TAB 3: ACCESS & WARD ================= */}
        {activeTab === 'access' && (
          <div className="space-y-5">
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

            {/* Current Ward Info & Private Ward Code Reveal / Copy / Edit */}
            <div
              className={`border rounded-xl p-4 space-y-3 ${
                isDark ? 'border-white/10 bg-white/[0.03]' : 'border-slate-200 bg-slate-50/70'
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    ห้องวอร์ดปัจจุบัน & รหัสเชิญเจ้าหน้าที่
                  </p>
                  <p className="text-sm font-bold truncate">{activeChannel.name}</p>
                  <div className="flex items-center gap-2">
                    <span className={`text-xs font-mono tabular-nums ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                      รหัสห้อง: {showWardCode ? wardId : '••••••••••'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowWardCode((v) => !v)}
                      className="p-1 rounded hover:bg-black/10 dark:hover:bg-white/10 text-slate-400 hover:text-blue-500 cursor-pointer"
                      title={showWardCode ? 'ซ่อนรหัสห้อง' : 'แสดงรหัสห้อง'}
                    >
                      {showWardCode ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap shrink-0">
                  {onUpdateWardCode && !isPersonalScopeId(wardId) && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsEditingRoomCode((v) => !v);
                        setDraftRoomCode(wardId || '');
                        setRoomCodeError(null);
                      }}
                      className={`flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl border text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition ${
                        isEditingRoomCode
                          ? 'bg-blue-600/15 border-blue-500/40 text-blue-600 dark:text-blue-400'
                          : isDark
                          ? 'bg-white/5 border-white/15 text-slate-200 hover:bg-white/10'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <Edit3 size={14} />
                      <span>แก้ไขรหัส</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => void handleCopyInviteCode()}
                    className={`flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl border text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition ${
                      copiedWardCode
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : isDark
                        ? 'bg-white/5 border-white/15 text-slate-200 hover:bg-white/10'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {copiedWardCode ? <Check size={14} /> : <Copy size={14} />}
                    <span>{copiedWardCode ? 'คัดลอกรหัสเชิญแล้ว' : 'คัดลอกรหัสเชิญเจ้าหน้าที่'}</span>
                  </button>
                </div>
              </div>

              {isEditingRoomCode && (
                <form
                  onSubmit={(e) => void handleSaveRoomCode(e)}
                  className={`pt-3 border-t space-y-2.5 ${
                    isDark ? 'border-white/10' : 'border-slate-200'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                    <div className="flex-1 space-y-1">
                      <label className={`block text-xs font-semibold ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                        รหัสเข้าห้องใหม่ (A-Z, 0-9, _ หรือ - เช่น ANES-2026)
                      </label>
                      <input
                        type="text"
                        value={draftRoomCode}
                        onChange={(e) => {
                          setDraftRoomCode(e.target.value.toUpperCase().replace(/\s+/g, '-'));
                          setRoomCodeError(null);
                        }}
                        placeholder="เช่น ANES-2026"
                        autoFocus
                        className={`w-full px-3 py-2 rounded-xl border font-mono text-xs font-semibold uppercase outline-none ${
                          isDark
                            ? 'bg-black/40 border-white/15 text-white focus:border-blue-500'
                            : 'bg-white border-slate-300 text-slate-900 focus:border-blue-500'
                        }`}
                      />
                    </div>

                    <div className="flex items-center gap-2 sm:pt-5 shrink-0">
                      <button
                        type="submit"
                        disabled={savingRoomCode}
                        className="flex items-center justify-center gap-1.5 px-4 py-2 min-h-[40px] rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition"
                      >
                        {savingRoomCode ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                        <span>{savingRoomCode ? 'กำลังบันทึก...' : 'บันทึกรหัส'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={savingRoomCode}
                        onClick={() => {
                          setIsEditingRoomCode(false);
                          setRoomCodeError(null);
                        }}
                        className={`px-3 py-2 min-h-[40px] rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                          isDark
                            ? 'text-slate-300 hover:bg-white/10'
                            : 'text-slate-600 hover:bg-slate-200/70'
                        }`}
                      >
                        ยกเลิก
                      </button>
                    </div>
                  </div>
                  {roomCodeError && (
                    <p className="text-xs font-medium text-rose-500 flex items-center gap-1.5">
                      <AlertCircle size={13} className="shrink-0" />
                      <span>{roomCodeError}</span>
                    </p>
                  )}
                  {resolveWardId(wardId) === DEFAULT_WARD_ID && (
                    <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      หมายเหตุ: การเปลี่ยนรหัสวอร์ดหลักจะคัดลอกข้อมูลไปยังห้องรหัสใหม่ โดยรหัสเดิมยังถูกสำรองไว้เพื่อความปลอดภัย
                    </p>
                  )}
                </form>
              )}
            </div>

            {/* Manage All Wards & Create New Ward Section */}
            <div
              className={`rounded-2xl p-4 space-y-3 ${
                isDark ? 'bg-white/[0.03]' : 'bg-slate-50/80'
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  รายชื่อห้องวอร์ด ({channels.length})
                </h3>

                <button
                  type="button"
                  onClick={() => {
                    setShowCreateWardForm((v) => !v);
                    setCreateWardError(null);
                  }}
                  className={`flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition ${
                    showCreateWardForm
                      ? isDark
                        ? 'bg-white/10 text-slate-200'
                        : 'bg-slate-200 text-slate-800'
                      : isDark
                      ? 'bg-zinc-100 hover:bg-white text-zinc-900'
                      : 'bg-slate-900 hover:bg-slate-800 text-white'
                  }`}
                >
                  <Plus size={14} />
                  <span>{showCreateWardForm ? 'ปิดฟอร์ม' : 'เพิ่มห้องวอร์ดใหม่'}</span>
                </button>
              </div>

              {showCreateWardForm && (
                <form
                  onSubmit={(e) => void handleCreateNewWardSubmit(e)}
                  className={`p-3.5 rounded-xl border space-y-3 ${
                    isDark ? 'border-white/10 bg-white/[0.03]' : 'border-slate-200 bg-slate-50/70'
                  }`}
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold mb-1">
                        ชื่อห้องวอร์ด
                      </label>
                      <input
                        type="text"
                        value={newWardName}
                        onChange={(e) => {
                          setNewWardName(e.target.value);
                          setCreateWardError(null);
                        }}
                        placeholder="เช่น ห้องผ่าตัด 1, ห้องฉุกเฉิน ER"
                        autoFocus
                        className={`w-full px-3 py-2 rounded-xl border text-xs outline-none ${
                          isDark
                            ? 'bg-black/40 border-white/15 text-white focus:border-blue-500'
                            : 'bg-white border-slate-300 text-slate-900 focus:border-blue-500'
                        }`}
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold mb-1">
                        รหัสเข้าห้อง (Room Code)
                      </label>
                      <input
                        type="text"
                        value={newWardCodeInput}
                        onChange={(e) => {
                          setNewWardCodeInput(e.target.value.toUpperCase().replace(/\s+/g, '-'));
                          setCreateWardError(null);
                        }}
                        placeholder="เช่น OR-01"
                        className={`w-full px-3 py-2 rounded-xl border font-mono text-xs uppercase outline-none ${
                          isDark
                            ? 'bg-black/40 border-white/15 text-white focus:border-blue-500'
                            : 'bg-white border-slate-300 text-slate-900 focus:border-blue-500'
                        }`}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-4 pt-1">
                    <p className="text-xs font-semibold">
                      นำเข้าข้อมูลมาตรฐานเริ่มต้น (กระเป๋า + รถฉุกเฉิน)
                    </p>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={newWardDuplicateMaster}
                      onClick={() => setNewWardDuplicateMaster((v) => !v)}
                      className={`w-11 h-6 rounded-full transition relative cursor-pointer p-0.5 shrink-0 ${
                        newWardDuplicateMaster ? 'bg-emerald-600' : isDark ? 'bg-white/20' : 'bg-slate-300'
                      }`}
                    >
                      <div
                        className={`w-5 h-5 rounded-full bg-white transition-transform ${
                          newWardDuplicateMaster ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  {createWardError && (
                    <p className="text-xs font-medium text-rose-500 flex items-center gap-1.5">
                      <AlertCircle size={13} className="shrink-0" />
                      <span>{createWardError}</span>
                    </p>
                  )}

                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      disabled={creatingWard}
                      onClick={() => {
                        setShowCreateWardForm(false);
                        setCreateWardError(null);
                      }}
                      className={`px-3 py-2 min-h-[40px] rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                        isDark ? 'text-slate-300 hover:bg-white/10' : 'text-slate-600 hover:bg-slate-200/70'
                      }`}
                    >
                      ยกเลิก
                    </button>
                    <button
                      type="submit"
                      disabled={creatingWard}
                      className={`flex items-center justify-center gap-1.5 px-4 py-2 min-h-[40px] rounded-xl disabled:opacity-50 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition ${
                        isDark
                          ? 'bg-zinc-100 hover:bg-white text-zinc-900'
                          : 'bg-slate-900 hover:bg-slate-800 text-white'
                      }`}
                    >
                      {creatingWard ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                      <span>{creatingWard ? 'กำลังสร้างห้อง...' : 'สร้างห้องวอร์ด'}</span>
                    </button>
                  </div>
                </form>
              )}

              {/* All Wards Directory */}
              <div className={`divide-y border-t ${isDark ? 'divide-white/10 border-white/10' : 'divide-slate-100 border-slate-100'}`}>
                {(() => {
                  const list =
                    channels.length > 0
                      ? channels
                      : !isPersonalScopeId(wardId) && wardId
                      ? [{ id: wardId, name: activeChannel.name, isDefault: wardId === DEFAULT_WARD_ID, createdAt: '' }]
                      : [];
                  if (list.length === 0) {
                    return (
                      <p className={`py-3 text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                        ยังไม่มีรายชื่อห้องวอร์ด กด &ldquo;+ เพิ่มห้องวอร์ดใหม่&rdquo; ด้านบนเพื่อสร้างห้องแรก
                      </p>
                    );
                  }
                  return list.map((ch) => {
                    const resolvedId = resolveWardId(ch.id);
                    const isActiveWard = resolvedId === resolveWardId(wardId);
                    const isMasterWard = Boolean(ch.isDefault || resolvedId === DEFAULT_WARD_ID);
                    return (
                      <div
                        key={resolvedId}
                        className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold truncate">{ch.name}</p>
                          <div
                            className={`flex items-center gap-1.5 text-xs mt-0.5 flex-wrap ${
                              isDark ? 'text-slate-400' : 'text-slate-500'
                            }`}
                          >
                            <span className="font-mono tabular-nums">รหัส: {resolvedId}</span>
                            {isMasterWard && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>วอร์ดหลัก</span>
                              </>
                            )}
                            {isActiveWard && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-emerald-500 font-semibold">กำลังใช้งาน</span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {isActiveWard ? (
                            <span
                              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 ${
                                isDark
                                  ? 'bg-emerald-500/15 text-emerald-300'
                                  : 'bg-emerald-50 text-emerald-700'
                              }`}
                            >
                              <Check size={13} />
                              <span>ใช้งานอยู่</span>
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={switchingWardId === resolvedId}
                              onClick={async () => {
                                setSwitchingWardId(resolvedId);
                                setPermBanner(null);
                                try {
                                  const res = await onSwitchWard(resolvedId);
                                  if (res.ok) {
                                    setPermBanner({
                                      type: 'ok',
                                      text: `สลับเข้าห้องวอร์ด "${ch.name}" (${res.wardId}) แล้ว`,
                                    });
                                  } else {
                                    setPermBanner({
                                      type: 'err',
                                      text: res.error || 'ไม่สามารถสลับห้องวอร์ดได้',
                                    });
                                  }
                                } finally {
                                  setSwitchingWardId(null);
                                }
                              }}
                              className={`flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-xl border text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition ${
                                isDark
                                  ? 'border-white/15 bg-white/5 hover:bg-white/10 text-slate-200'
                                  : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                              }`}
                            >
                              {switchingWardId === resolvedId ? (
                                <Loader2 size={13} className="animate-spin" />
                              ) : (
                                <ArrowRightLeft size={13} />
                              )}
                              <span>สลับเข้าห้องนี้</span>
                            </button>
                          )}

                          {onDeleteWard && !isMasterWard && (
                            confirmDeleteWardId === resolvedId ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    onDeleteWard(resolvedId);
                                    setConfirmDeleteWardId(null);
                                    setPermBanner({
                                      type: 'ok',
                                      text: `ลบห้องวอร์ด "${ch.name}" (${resolvedId}) ออกจากรายการแล้ว`,
                                    });
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                                >
                                  ยืนยันลบ
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteWardId(null)}
                                  className="px-2 py-1.5 rounded-lg text-xs text-slate-400 hover:text-slate-200 cursor-pointer whitespace-nowrap shrink-0"
                                >
                                  ยกเลิก
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteWardId(resolvedId)}
                                className="p-2 rounded-lg text-slate-400 hover:text-rose-500 transition cursor-pointer"
                                title="ลบห้องวอร์ด"
                              >
                                <Trash2 size={14} />
                              </button>
                            )
                          )}
                        </div>
                      </div>
                    );
                  });
                })()}
              </div>
            </div>

            {/* 3 Permission Lock Switches */}
            <div
              className={`rounded-2xl p-4 divide-y ${
                isDark ? 'bg-white/[0.03] divide-white/10' : 'bg-slate-50/80 divide-slate-200/70'
              }`}
            >
              <div className="pb-3 space-y-1">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  สิทธิ์การทำงานของเจ้าหน้าที่
                </h3>
                {(hasAdminAccess || canAccessAdmin) && (
                  <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    หมายเหตุ: สวิตช์ด้านล่างมีผลเฉพาะบัญชีเจ้าหน้าที่ (Staff) เท่านั้น บัญชีแอดมินของคุณจะยังลบ/แก้ไข/ส่งออกได้ตามปกติ
                  </p>
                )}
              </div>

              {[
                {
                  key: 'lockStaffDeleteItems' as const,
                  title: 'ล็อกการลบรายการของเจ้าหน้าที่',
                  desc: 'ซ่อนและบล็อกปุ่มลบทุกหมวดสำหรับบัญชี Staff',
                  value: wardPermissionLocks.lockStaffDeleteItems,
                },
                {
                  key: 'lockStaffEditStructure' as const,
                  title: 'ล็อกการเพิ่ม/แก้ไขโครงสร้างหลัก',
                  desc: 'บล็อกการเพิ่ม/แก้ไขหมวดหมู่และโครงสร้างหลักสำหรับบัญชี Staff',
                  value: wardPermissionLocks.lockStaffEditStructure,
                },
                {
                  key: 'lockGoogleSheetsExport' as const,
                  title: 'ล็อกการตั้งค่าและส่งออก Google Sheets',
                  desc: 'บล็อกการแก้ไขลิงก์และการส่งออกชีตสำหรับบัญชี Staff',
                  value: wardPermissionLocks.lockGoogleSheetsExport,
                },
              ].map((row) => (
                <div
                  key={row.key}
                  className="py-3.5 first:pt-3 last:pb-0 flex items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold">{row.title}</p>
                    <p className={`text-xs mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      {row.desc} ·{' '}
                      <span className={row.value ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : ''}>
                        {row.value ? 'กำลังล็อก Staff' : 'Staff ใช้งานได้'}
                      </span>
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={row.value}
                    disabled={lockSavingKey === row.key}
                    onClick={() => void handleToggleLock(row.key, row.value)}
                    className={`w-11 h-6 rounded-full transition relative cursor-pointer p-0.5 shrink-0 disabled:opacity-60 ${
                      row.value ? 'bg-emerald-600' : isDark ? 'bg-white/20' : 'bg-slate-300'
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

            {/* Ward Members List with Admin/Staff Role + Remove Member */}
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
                    const canRemoveThisMember = !isSelf && !isOwnerMember;

                    return (
                      <div
                        key={member.uid}
                        className={`flex items-center justify-between gap-2 p-3 rounded-xl border ${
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
                              {isOwnerMember ? ' · Owner' : ''}
                            </p>
                            <p className={`text-xs truncate ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                              {member.email ||
                                (member.role === 'admin' ? 'ผู้ดูแลระบบ (Admin)' : 'เจ้าหน้าที่ (Staff)')}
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
                                onUpdateRole?.(member.uid, newRole === 'admin' ? 'admin' : 'user');
                                setPermBanner({
                                  type: 'err',
                                  text: 'ยังไม่ได้เชื่อมต่อรายการสมาชิกบนฐานข้อมูล — เปลี่ยนสิทธิ์เฉพาะในเครื่องนี้เท่านั้น',
                                });
                              }
                            }}
                            className={`px-2.5 py-1 rounded-lg text-xs font-medium border outline-none cursor-pointer disabled:opacity-60 ${
                              isDark
                                ? 'bg-black/30 border-white/20 text-white'
                                : 'bg-white border-slate-300 text-slate-800'
                            }`}
                          >
                            <option value="staff">Staff</option>
                            <option value="admin">Admin</option>
                          </select>

                          {canRemoveThisMember && (
                            confirmRemoveMemberUid === member.uid ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={removingMemberUid === member.uid}
                                  onClick={async () => {
                                    setRemovingMemberUid(member.uid);
                                    if (wardMembers.length > 0 && onRemoveWardMember) {
                                      const res = await onRemoveWardMember(member.uid);
                                      setPermBanner({
                                        type: res.ok ? 'ok' : 'err',
                                        text: res.ok
                                          ? `นำ ${displayName} ออกจากห้องวอร์ดแล้ว`
                                          : res.error || 'ไม่สามารถลบสมาชิกได้',
                                      });
                                    } else {
                                      onUsersChange?.(allUsers.filter((x) => x.id !== member.uid));
                                      setPermBanner({
                                        type: 'err',
                                        text: 'ยังไม่ได้เชื่อมต่อรายการสมาชิกบนฐานข้อมูล — นำออกเฉพาะในเครื่องนี้เท่านั้น',
                                      });
                                    }
                                    setRemovingMemberUid(null);
                                    setConfirmRemoveMemberUid(null);
                                  }}
                                  className="px-2 py-1 rounded-lg bg-rose-600 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                                >
                                  {removingMemberUid === member.uid ? 'กำลังลบ...' : 'นำออก'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmRemoveMemberUid(null)}
                                  className="px-2 py-1 rounded-lg text-xs text-slate-400 hover:text-slate-200 cursor-pointer whitespace-nowrap"
                                >
                                  ยกเลิก
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmRemoveMemberUid(member.uid)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 transition cursor-pointer"
                                title="นำออกจากห้องวอร์ด"
                              >
                                <Trash2 size={14} />
                              </button>
                            )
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

        {/* ================= TAB 4: RESTORE & BACKUP ================= */}
        {activeTab === 'backup' && (
          <div className="space-y-5">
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

            {/* 1. System Snapshots (5 Latest Checkpoints) */}
            <div className={`rounded-2xl p-4 space-y-3 ${isDark ? 'bg-white/[0.03]' : 'bg-slate-50/80'}`}>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <Layers size={13} className="text-slate-400" />
                  <span>จุดย้อนเวลา (ล่าสุด 5 จุด)</span>
                </h3>
                <button
                  type="button"
                  disabled={capturingSnap}
                  onClick={async () => {
                    setCapturingSnap(true);
                    setSystemBanner(null);
                    try {
                      await onCaptureSnapshot(`จุดบันทึกโดย ${currentUser?.name || 'Admin'}`);
                      setSystemBanner({ type: 'ok', text: 'สร้างจุดย้อนเวลา (Snapshot) สำเร็จแล้ว' });
                    } catch (err: any) {
                      setSystemBanner({
                        type: 'err',
                        text: err?.message || 'ไม่สามารถสร้างจุดย้อนเวลาได้',
                      });
                    } finally {
                      setCapturingSnap(false);
                    }
                  }}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg disabled:opacity-50 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition ${
                    isDark
                      ? 'bg-zinc-100 hover:bg-white text-zinc-900'
                      : 'bg-slate-900 hover:bg-slate-800 text-white'
                  }`}
                >
                  {capturingSnap ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
                  <span>สร้างจุดย้อนเวลา</span>
                </button>
              </div>

              {wardSnapshots.length === 0 ? (
                <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  ยังไม่มีจุดย้อนเวลา กด "สร้างจุดย้อนเวลาตอนนี้" เพื่อสำรองสถานะปัจจุบันของวอร์ด
                </p>
              ) : (
                <div className="space-y-2">
                  {wardSnapshots.map((snapMeta) => (
                    <div
                      key={snapMeta.id}
                      className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                        isDark ? 'border-white/10 bg-white/5' : 'border-slate-200 bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold truncate">{snapMeta.label}</p>
                        <p className={`text-xs mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                          {formatThaiTimestamp(snapMeta.createdAt)} · โดย {snapMeta.createdBy || 'ระบบ'}
                          {typeof snapMeta.drugCount === 'number' &&
                            ` · ยา ${snapMeta.drugCount} · อุปกรณ์ ${snapMeta.equipmentCount ?? 0}`}
                        </p>
                      </div>

                      {confirmRestoreSnapId === snapMeta.id ? (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={restoringSnapId === snapMeta.id}
                            onClick={async () => {
                              setRestoringSnapId(snapMeta.id);
                              setSystemBanner(null);
                              try {
                                const ok = await onRestoreSnapshot(snapMeta.snapshot);
                                setSystemBanner({
                                  type: ok ? 'ok' : 'err',
                                  text: ok
                                    ? `ย้อนเวลากลับไปยัง "${snapMeta.label}" เรียบร้อยแล้ว`
                                    : 'ไม่สามารถย้อนเวลากลับไปยังจุดนี้ได้',
                                });
                              } catch (err: any) {
                                setSystemBanner({
                                  type: 'err',
                                  text: err?.message || 'เกิดข้อผิดพลาดระหว่างย้อนเวลา',
                                });
                              } finally {
                                setRestoringSnapId(null);
                                setConfirmRestoreSnapId(null);
                              }
                            }}
                            className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                          >
                            {restoringSnapId === snapMeta.id ? 'กำลังย้อนเวลา...' : 'ยืนยันย้อนเวลา'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmRestoreSnapId(null)}
                            className="px-2.5 py-1.5 rounded-lg text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
                          >
                            ยกเลิก
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmRestoreSnapId(snapMeta.id)}
                          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition ${
                            isDark
                              ? 'border-white/15 hover:bg-white/10 text-blue-300'
                              : 'border-slate-300 bg-white hover:bg-slate-100 text-blue-600'
                          }`}
                        >
                          <RotateCcw size={13} />
                          <span>ย้อนเวลากลับไปจุดนี้</span>
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 2. Trash & Audit Log */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Trash Items */}
              <div className={`border rounded-xl p-4 space-y-3 ${isDark ? 'border-white/10' : 'border-slate-200'}`}>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  ถังขยะรอกู้คืนรายชิ้น ({unRestoredTrash.length})
                </h3>
                {unRestoredTrash.length === 0 ? (
                  <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    ไม่มีรายการในถังขยะ
                  </p>
                ) : (
                  <div className="space-y-2 max-h-64 overflow-y-auto">
                    {unRestoredTrash.map((t) => (
                      <div
                        key={t.id}
                        className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border ${
                          isDark ? 'border-white/10 bg-white/5' : 'border-slate-200 bg-slate-50'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold truncate">{t.itemName || t.id}</p>
                          <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                            ลบโดย {t.deletedBy || 'ไม่ระบุ'} · {formatThaiTimestamp(t.deletedAt)}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={restoringTrashId === t.id}
                          onClick={async () => {
                            setRestoringTrashId(t.id);
                            setSystemBanner(null);
                            try {
                              const res = await onRestoreTrashItem(t);
                              if (res?.ok) {
                                setLocallyRestoredTrashIds((prev) => ({ ...prev, [t.id]: true }));
                                setSystemBanner({
                                  type: 'ok',
                                  text: res.message || `กู้คืน "${t.itemName || t.id}" สำเร็จ`,
                                });
                              } else {
                                setSystemBanner({
                                  type: 'err',
                                  text: res?.message || 'ไม่สามารถกู้คืนรายการได้',
                                });
                              }
                            } catch (err: any) {
                              setSystemBanner({
                                type: 'err',
                                text: err?.message || 'เกิดข้อผิดพลาดระหว่างกู้คืนรายการ',
                              });
                            } finally {
                              setRestoringTrashId(null);
                            }
                          }}
                          className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer shrink-0 whitespace-nowrap"
                        >
                          {restoringTrashId === t.id ? 'กำลังกู้คืน...' : 'กู้คืน'}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Audit Logs */}
              <div className={`border rounded-xl p-4 space-y-3 ${isDark ? 'border-white/10' : 'border-slate-200'}`}>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    ประวัติความเคลื่อนไหว ({auditLogs.length})
                  </h3>
                  <div className="relative w-40">
                    <Search className="w-3 h-3 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={auditSearch}
                      onChange={(e) => setAuditSearch(e.target.value)}
                      placeholder="ค้นหา..."
                      className={`w-full pl-7 pr-2.5 py-1 rounded-lg border text-xs outline-none ${
                        isDark
                          ? 'bg-black/30 border-white/15 text-white'
                          : 'bg-slate-50 border-slate-200 text-slate-900'
                      }`}
                    />
                  </div>
                </div>
                <div className="space-y-2 max-h-64 overflow-y-auto">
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
                        className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 text-xs ${
                          isDark ? 'border-white/10 bg-white/5' : 'border-slate-200 bg-slate-50'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="font-semibold truncate text-xs">
                            {log.itemName ||
                              (typeof log.details === 'string'
                                ? log.details
                                : log.action)}
                          </p>
                          <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                            {log.operatorName || log.userName || 'ระบบ'} · {formatThaiTimestamp(log.timestamp)}
                          </p>
                        </div>
                        {(hasAdminAccess || canAccessAdmin) && log.id && (
                          <button
                            type="button"
                            disabled={deletingLogId === log.id}
                            onClick={async () => {
                              const targetId = log.id || '';
                              setDeletingLogId(targetId);
                              setSystemBanner(null);
                              try {
                                const res = await onDeleteAuditLog(targetId);
                                if (res?.ok) {
                                  setAuditLogs((prev) => prev.filter((item) => item.id !== targetId));
                                  setSystemBanner({
                                    type: 'ok',
                                    text: 'ลบรายการประวัติความเคลื่อนไหวเรียบร้อยแล้ว',
                                  });
                                } else {
                                  setSystemBanner({
                                    type: 'err',
                                    text: res?.permissionDenied
                                      ? 'ไม่มีสิทธิ์ลบประวัติ (ต้องใช้บัญชีแอดมินของห้องวอร์ด)'
                                      : 'ไม่สามารถลบรายการประวัติบนเซิร์ฟเวอร์ได้',
                                  });
                                }
                              } catch (err: any) {
                                setSystemBanner({
                                  type: 'err',
                                  text: err?.message || 'เกิดข้อผิดพลาดระหว่างลบประวัติ',
                                });
                              } finally {
                                setDeletingLogId(null);
                              }
                            }}
                            className="p-1 rounded text-slate-400 hover:text-rose-500 disabled:opacity-50 cursor-pointer shrink-0"
                            title="ลบประวัติ"
                          >
                            {deletingLogId === log.id ? (
                              <Loader2 size={12} className="animate-spin" />
                            ) : (
                              <Trash2 size={12} />
                            )}
                          </button>
                        )}
                      </div>
                    ))}
                </div>
              </div>
            </div>

            {/* 3. Cloud Status & Google Sheets */}
            <div className={`border rounded-xl p-4 space-y-4 ${isDark ? 'border-white/10' : 'border-slate-200'}`}>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200/60 dark:border-white/10">
                <div className="flex items-center gap-2.5">
                  <Cloud size={16} className="text-blue-500 shrink-0" />
                  <div>
                    <p className="text-xs font-bold">สถานะการเชื่อมต่อ Cloud Firestore</p>
                    <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      {firebaseHealth.checking
                        ? 'กำลังตรวจสอบการเชื่อมต่อ...'
                        : firebaseHealth.ok
                        ? `เชื่อมต่อปกติ (ความหน่วง ${firebaseHealth.latencyMs} ms)`
                        : firebaseHealth.error || 'ยังไม่ตรวจสอบ'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={firebaseHealth.checking}
                  onClick={() => void handleRunFirebaseHealthCheck()}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                    firebaseHealth.ok
                      ? isDark
                        ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                        : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      : isDark
                      ? 'border-white/15 hover:bg-white/10'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {firebaseHealth.checking ? 'กำลังทดสอบ...' : 'ทดสอบ Firebase'}
                </button>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  onSaveSheetsConfig(editApiUrl.trim(), editSheetUrl.trim());
                  setSystemBanner({ type: 'ok', text: 'บันทึกการตั้งค่า Google Sheets เรียบร้อยแล้ว' });
                }}
                className="space-y-3"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Google Sheets URL</label>
                    <input
                      type="text"
                      value={editSheetUrl}
                      onChange={(e) => setEditSheetUrl(e.target.value)}
                      placeholder="https://docs.google.com/spreadsheets/d/..."
                      className={`w-full px-3 py-1.5 rounded-xl border text-xs outline-none ${
                        isDark
                          ? 'bg-black/30 border-white/15 text-white'
                          : 'bg-slate-50 border-slate-300 text-slate-900'
                      }`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Apps Script Web App URL</label>
                    <input
                      type="text"
                      value={editApiUrl}
                      onChange={(e) => {
                        setEditApiUrl(e.target.value);
                        setGasTestFeedback(null);
                      }}
                      placeholder="https://script.google.com/macros/s/.../exec"
                      className={`w-full px-3 py-1.5 rounded-xl border text-xs outline-none ${
                        isDark
                          ? 'bg-black/30 border-white/15 text-white'
                          : 'bg-slate-50 border-slate-300 text-slate-900'
                      }`}
                    />
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={gasTesting}
                    onClick={async () => {
                      const targetUrl = editApiUrl.trim();
                      if (!targetUrl) {
                        const msg = '✕ เชื่อมต่อไม่สำเร็จ: กรุณากรอก Apps Script Web App URL ก่อนทดสอบ';
                        setGasTestFeedback({ ok: false, text: msg });
                        setSystemBanner({ type: 'err', text: msg });
                        return;
                      }
                      setGasTesting(true);
                      setGasTestFeedback(null);
                      try {
                        const res = await testGasConnection(targetUrl);
                        const formattedText = res.ok
                          ? `✓ ${res.message || 'เชื่อมต่อ Google Sheets สำเร็จ'}`
                          : res.message.startsWith('✕')
                          ? res.message
                          : `✕ ${res.message || 'เชื่อมต่อไม่สำเร็จ: กรุณาตรวจสอบ URL หรือสิทธิ์การเข้าถึงของ Apps Script'}`;
                        setGasTestFeedback({ ok: res.ok, text: formattedText });
                        setSystemBanner({ type: res.ok ? 'ok' : 'err', text: formattedText });
                      } finally {
                        setGasTesting(false);
                      }
                    }}
                    className={`px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer disabled:opacity-50 flex items-center gap-1.5 ${
                      isDark ? 'border-white/15 hover:bg-white/10' : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {gasTesting && <Loader2 size={12} className="animate-spin" />}
                    <span>{gasTesting ? 'กำลังทดสอบ...' : 'ทดสอบ Google Sheets'}</span>
                  </button>
                  <button
                    type="submit"
                    className={`px-4 py-1.5 rounded-xl text-xs font-semibold cursor-pointer transition ${
                      isDark
                        ? 'bg-zinc-100 hover:bg-white text-zinc-900'
                        : 'bg-slate-900 hover:bg-slate-800 text-white'
                    }`}
                  >
                    บันทึก URL
                  </button>
                </div>
                {gasTestFeedback && (
                  <div
                    role="status"
                    className={`px-3 py-2 rounded-xl border text-xs font-medium flex items-start gap-2 ${
                      gasTestFeedback.ok
                        ? isDark
                          ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-300'
                          : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : isDark
                        ? 'bg-rose-500/10 border-rose-500/35 text-rose-300'
                        : 'bg-rose-50 border-rose-200 text-rose-800'
                    }`}
                  >
                    {gasTestFeedback.ok ? (
                      <Check size={14} className="shrink-0 mt-0.5" />
                    ) : (
                      <AlertCircle size={14} className="shrink-0 mt-0.5" />
                    )}
                    <span className="leading-relaxed">{gasTestFeedback.text}</span>
                  </div>
                )}

                {/* Collapsible Google Apps Script V5 Code Viewer */}
                <div
                  className={`mt-2 rounded-xl border overflow-hidden ${
                    isDark ? 'border-white/10 bg-black/25' : 'border-slate-200 bg-slate-50/70'
                  }`}
                >
                  <div className="px-3 py-2 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setShowGasScript((prev) => !prev)}
                      className="flex items-center gap-1.5 text-xs font-semibold cursor-pointer text-left"
                    >
                      {showGasScript ? <EyeOff size={13} /> : <Eye size={13} />}
                      <span>{showGasScript ? 'ซ่อนโค้ด Apps Script V5' : 'ดูโค้ด Apps Script V5 (สำหรับติดตั้งลง Google Sheet)'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(GAS_SCRIPT_V5);
                          setGasScriptCopied(true);
                          setSystemBanner({ type: 'ok', text: '✓ คัดลอกโค้ด Apps Script V5 ลงคลิปบอร์ดแล้ว' });
                          window.setTimeout(() => setGasScriptCopied(false), 2500);
                        } catch {
                          setSystemBanner({ type: 'err', text: '✕ ไม่สามารถคัดลอกอัตโนมัติได้ กรุณากดเปิดดูแล้วคัดลอก' });
                        }
                      }}
                      className={`px-2.5 py-1 rounded-lg border text-xs font-semibold flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap ${
                        gasScriptCopied
                          ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-600 dark:text-emerald-300'
                          : isDark
                          ? 'border-white/15 bg-white/5 hover:bg-white/10 text-zinc-200'
                          : 'border-slate-300 bg-white hover:bg-slate-100 text-slate-700'
                      }`}
                    >
                      {gasScriptCopied ? <Check size={12} /> : <Copy size={12} />}
                      <span>{gasScriptCopied ? 'คัดลอกแล้ว' : 'คัดลอกโค้ด V5'}</span>
                    </button>
                  </div>
                  {showGasScript && (
                    <pre
                      className={`px-3 py-2.5 text-xs leading-relaxed font-mono overflow-x-auto max-h-64 overflow-y-auto border-t select-all ${
                        isDark
                          ? 'border-white/10 bg-[#0d0e11] text-zinc-200'
                          : 'border-slate-200 bg-white text-slate-800'
                      }`}
                    >
                      {GAS_SCRIPT_V5}
                    </pre>
                  )}
                </div>
              </form>
            </div>

            {/* 4. Unified 2x2 Standard Master Data Loaders (Bag 22 · Cart 38 · Drugs 47 · Equipment 91) */}
            {(() => {
              const parsedMasterEqItems = buildDefaultEquipmentMasterItems(draftMasterEqText);
              const standardDrugCount = INITIAL_DRUGS_DATA.length;

              const standardModules = [
                {
                  key: 'bag' as const,
                  title: 'กระเป๋าฉุกเฉิน',
                  subtitle: 'Emergency Bag Checklist',
                  standardCount: 22,
                  currentCount: moduleCounts.bagCount,
                  accentText: 'text-amber-600 dark:text-[#FDD663]',
                  btnClass: 'bg-amber-600 hover:bg-amber-500 text-white',
                  isConfirming: confirmResetBag,
                  setConfirming: setConfirmResetBag,
                  isRunning: resettingBag,
                  disabled: !onResetBagToStandard22,
                  feedback: bagResetFeedback,
                  onExecute: async () => {
                    if (!onResetBagToStandard22) return;
                    setResettingBag(true);
                    setBagResetFeedback(null);
                    setSystemBanner(null);
                    try {
                      const res = await onResetBagToStandard22();
                      const msg = res.ok
                        ? res.offlineFallback
                          ? 'โหลดชุดมาตรฐานกระเป๋าฉุกเฉิน 22 รายการลงหน่วยความจำในเครื่องแล้ว'
                          : `โหลดชุดมาตรฐานกระเป๋าฉุกเฉิน 22 รายการแล้ว (ลบเดิม ${res.deletedCount ?? 0} รายการ)`
                        : res.error || 'ไม่สามารถโหลดข้อมูลได้';
                      setBagResetFeedback({ type: res.ok ? 'ok' : 'err', text: msg });
                      setSystemBanner({ type: res.ok ? 'ok' : 'err', text: msg });
                    } catch (err: any) {
                      const msg = err?.message || 'เกิดข้อผิดพลาดในการโหลดกระเป๋าฉุกเฉิน';
                      setBagResetFeedback({ type: 'err', text: msg });
                      setSystemBanner({ type: 'err', text: msg });
                    } finally {
                      setResettingBag(false);
                      setConfirmResetBag(false);
                    }
                  },
                },
                {
                  key: 'cart' as const,
                  title: 'รถฉุกเฉิน',
                  subtitle: 'Emergency Crash Cart',
                  standardCount: 38,
                  currentCount: moduleCounts.cartCount,
                  accentText: 'text-blue-600 dark:text-[#A8C7FA]',
                  btnClass: 'bg-blue-600 hover:bg-blue-500 text-white',
                  isConfirming: confirmResetCart,
                  setConfirming: setConfirmResetCart,
                  isRunning: resettingCart,
                  disabled: !onResetCartToStandard44,
                  feedback: cartResetFeedback,
                  onExecute: async () => {
                    if (!onResetCartToStandard44) return;
                    setResettingCart(true);
                    setCartResetFeedback(null);
                    setSystemBanner(null);
                    try {
                      const res = await onResetCartToStandard44();
                      const msg = res.ok
                        ? res.offlineFallback
                          ? 'โหลดชุดมาตรฐานรถฉุกเฉิน 38 รายการลงหน่วยความจำในเครื่องแล้ว'
                          : `โหลดชุดมาตรฐานรถฉุกเฉิน 38 รายการแล้ว (ลบเดิม ${res.deletedCount ?? 0} รายการ)`
                        : res.error || 'ไม่สามารถโหลดข้อมูลได้';
                      setCartResetFeedback({ type: res.ok ? 'ok' : 'err', text: msg });
                      setSystemBanner({ type: res.ok ? 'ok' : 'err', text: msg });
                    } catch (err: any) {
                      const msg = err?.message || 'เกิดข้อผิดพลาดในการโหลดรถฉุกเฉิน';
                      setCartResetFeedback({ type: 'err', text: msg });
                      setSystemBanner({ type: 'err', text: msg });
                    } finally {
                      setResettingCart(false);
                      setConfirmResetCart(false);
                    }
                  },
                },
                {
                  key: 'drugs' as const,
                  title: 'คลังยาและสารน้ำ',
                  subtitle: 'รายเดือน · ไตรมาส · เบิกฉุกเฉิน',
                  standardCount: standardDrugCount,
                  currentCount: moduleCounts.drugCount,
                  accentText: 'text-emerald-600 dark:text-[#81C995]',
                  btnClass: 'bg-emerald-600 hover:bg-emerald-500 text-white',
                  isConfirming: confirmResetDrugs,
                  setConfirming: setConfirmResetDrugs,
                  isRunning: resettingDrugs,
                  disabled: !onResetDrugsToStandard47,
                  feedback: drugsResetFeedback,
                  onExecute: async () => {
                    if (!onResetDrugsToStandard47) return;
                    setResettingDrugs(true);
                    setDrugsResetFeedback(null);
                    setSystemBanner(null);
                    try {
                      const res = await onResetDrugsToStandard47();
                      const msg = res.ok
                        ? res.offlineFallback
                          ? `โหลดชุดมาตรฐานคลังยา ${res.writtenCount ?? standardDrugCount} รายการลงหน่วยความจำในเครื่องแล้ว`
                          : `โหลดชุดมาตรฐานคลังยา ${res.writtenCount ?? standardDrugCount} รายการแล้ว (ลบเดิม ${res.deletedCount ?? 0} รายการ)`
                        : res.error || 'ไม่สามารถโหลดข้อมูลคลังยาได้';
                      setDrugsResetFeedback({ type: res.ok ? 'ok' : 'err', text: msg });
                      setSystemBanner({ type: res.ok ? 'ok' : 'err', text: msg });
                    } catch (err: any) {
                      const msg = err?.message || 'เกิดข้อผิดพลาดในการโหลดคลังยา';
                      setDrugsResetFeedback({ type: 'err', text: msg });
                      setSystemBanner({ type: 'err', text: msg });
                    } finally {
                      setResettingDrugs(false);
                      setConfirmResetDrugs(false);
                    }
                  },
                },
                {
                  key: 'room' as const,
                  title: 'ครุภัณฑ์ประจำห้อง',
                  subtitle: 'Equipment Master',
                  standardCount: parsedMasterEqItems.length,
                  currentCount: moduleCounts.eqCount,
                  accentText: 'text-indigo-600 dark:text-indigo-300',
                  btnClass: 'bg-indigo-600 hover:bg-indigo-500 text-white',
                  isConfirming: confirmResetEquipment,
                  setConfirming: setConfirmResetEquipment,
                  isRunning: resettingEquipment,
                  disabled: !onResetEquipmentToStandard || parsedMasterEqItems.length === 0,
                  feedback: eqResetFeedback,
                  onExecute: async () => {
                    if (!onResetEquipmentToStandard) return;
                    setResettingEquipment(true);
                    setEqResetFeedback(null);
                    setSystemBanner(null);
                    try {
                      const res = await onResetEquipmentToStandard(draftMasterEqText);
                      const msg = res.ok
                        ? res.offlineFallback
                          ? `โหลดชุดมาตรฐานครุภัณฑ์ ${res.writtenCount ?? parsedMasterEqItems.length} รายการลงหน่วยความจำในเครื่องแล้ว`
                          : `โหลดชุดมาตรฐานครุภัณฑ์ ${res.writtenCount ?? parsedMasterEqItems.length} รายการแล้ว (ลบเดิม ${res.deletedCount ?? 0} รายการ)`
                        : res.error || 'ไม่สามารถโหลดข้อมูลครุภัณฑ์มาตรฐานได้';
                      setEqResetFeedback({ type: res.ok ? 'ok' : 'err', text: msg });
                      setSystemBanner({ type: res.ok ? 'ok' : 'err', text: msg });
                    } catch (err: any) {
                      const msg = err?.message || 'เกิดข้อผิดพลาดในการโหลดครุภัณฑ์';
                      setEqResetFeedback({ type: 'err', text: msg });
                      setSystemBanner({ type: 'err', text: msg });
                    } finally {
                      setResettingEquipment(false);
                      setConfirmResetEquipment(false);
                    }
                  },
                },
              ];

              return (
                <div className="space-y-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    ชุดข้อมูลมาตรฐาน ({wardId})
                  </h3>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {standardModules.map((mod) => (
                      <div
                        key={mod.key}
                        className={`rounded-xl border p-4 flex flex-col justify-between gap-3 ${
                          isDark ? 'border-white/10 bg-white/[0.03]' : 'border-slate-200 bg-white'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className={`text-xs font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                              {mod.title} ({mod.standardCount} รายการ)
                            </p>
                            <p className={`text-xs mt-0.5 tabular-nums ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                              {mod.subtitle} · ปัจจุบัน {mod.currentCount} รายการ
                            </p>
                          </div>
                          {mod.key === 'room' && (
                            <button
                              type="button"
                              onClick={() => setShowMasterEqEditor((prev) => !prev)}
                              className={`text-xs font-medium underline underline-offset-2 cursor-pointer whitespace-nowrap shrink-0 ${
                                isDark ? 'text-slate-400 hover:text-white' : 'text-slate-500 hover:text-slate-900'
                              }`}
                            >
                              {showMasterEqEditor ? 'ซ่อนไฟล์ชุด 91' : 'แก้ข้อความชุด 91'}
                            </button>
                          )}
                        </div>

                        <div className="flex items-center justify-between gap-2 flex-wrap pt-1 border-t border-slate-100 dark:border-white/10">
                          <button
                            type="button"
                            onClick={() => {
                              setMasterCatFilter(mod.key);
                              setMasterSearch('');
                              setActiveTab('master');
                              bodyContainerRef.current?.scrollTo({ top: 0, behavior: 'auto' });
                            }}
                            className={`px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition ${
                              isDark
                                ? 'border-white/15 bg-white/5 hover:bg-white/15 text-zinc-100'
                                : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800'
                            }`}
                          >
                            <Edit3 size={12} />
                            <span>แก้ไขรายการ ({mod.currentCount})</span>
                          </button>

                          {mod.isConfirming ? (
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                disabled={mod.isRunning || mod.disabled}
                                onClick={() => void mod.onExecute()}
                                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50 ${
                                  isDark
                                    ? 'bg-zinc-100 hover:bg-white text-zinc-900'
                                    : 'bg-slate-900 hover:bg-slate-800 text-white'
                                }`}
                              >
                                {mod.isRunning ? 'กำลังโหลด...' : `ยืนยันโหลด ${mod.standardCount}`}
                              </button>
                              <button
                                type="button"
                                disabled={mod.isRunning}
                                onClick={() => mod.setConfirming(false)}
                                className="px-2 py-1.5 text-xs text-slate-400 hover:text-slate-200 cursor-pointer whitespace-nowrap shrink-0"
                              >
                                ยกเลิก
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={mod.disabled}
                              onClick={() => mod.setConfirming(true)}
                              className={`px-3 py-1.5 rounded-lg border disabled:opacity-50 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition ${
                                isDark
                                  ? 'border-white/15 bg-transparent hover:bg-white/10 text-zinc-200'
                                  : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                              }`}
                            >
                              โหลดชุดมาตรฐาน ({mod.standardCount})
                            </button>
                          )}
                        </div>

                        {mod.feedback && (
                          <p
                            className={`text-xs font-medium px-2.5 py-1.5 rounded-lg ${
                              mod.feedback.type === 'ok'
                                ? isDark
                                  ? 'bg-emerald-500/15 text-emerald-300'
                                  : 'bg-emerald-50 text-emerald-700'
                                : isDark
                                ? 'bg-rose-500/15 text-rose-300'
                                : 'bg-rose-50 text-rose-700'
                            }`}
                          >
                            {mod.feedback.text}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>

                  {showMasterEqEditor && (
                    <div
                      className={`border rounded-xl p-3.5 space-y-2 ${
                        isDark ? 'border-white/10 bg-white/[0.02]' : 'border-slate-200 bg-slate-50/70'
                      }`}
                    >
                      <textarea
                        rows={6}
                        value={draftMasterEqText}
                        onChange={(e) => setDraftMasterEqText(e.target.value)}
                        placeholder="1. เครื่องดมยาครบชุด | พัสดุ: ... | SAP: - | สเปก: ... | ราคา: ... | ที่ตั้ง: ตึก 15 ชั้น 3 ห้อง 320-2 | สถานะ: ส่งคืน 25/8/66"
                        className={`w-full px-3 py-2 rounded-xl border text-xs font-mono outline-none ${
                          isDark
                            ? 'bg-black/40 border-white/15 text-white focus:border-indigo-400'
                            : 'bg-white border-slate-300 text-slate-900 focus:border-indigo-500'
                        }`}
                      />
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <p className={`text-xs tabular-nums ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                          ตรวจพบ <b>{parsedMasterEqItems.length}</b> รายการจากข้อความด้านบน
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            saveCustomDefaultEquipmentMasterText('');
                            setDraftMasterEqText(DEFAULT_EQUIPMENT_MASTER_SEED_TEXT);
                          }}
                          className={`px-2.5 py-1 rounded-lg border text-xs font-semibold cursor-pointer ${
                            isDark
                              ? 'border-white/15 bg-white/5 hover:bg-white/10 text-slate-200'
                              : 'border-slate-300 bg-white hover:bg-slate-50 text-slate-700'
                          }`}
                        >
                          คืนค่ามาตรฐาน 91 รายการ
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}

            <div className="grid grid-cols-1 gap-4">

              {/* JSON & Excel Export / Import */}
              <div className={`border rounded-xl p-4 space-y-2.5 ${isDark ? 'border-white/10' : 'border-slate-200'}`}>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  ส่งออก / นำเข้าไฟล์สำรอง (JSON & Excel .xlsx)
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
                      const blob = new Blob([JSON.stringify(backupPayload, null, 2)], {
                        type: 'application/json',
                      });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `backup-${wardId}-${new Date().toISOString().slice(0, 10)}.json`;
                      a.click();
                      URL.revokeObjectURL(url);
                    }}
                    className="px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer hover:bg-slate-100 dark:hover:bg-white/10 transition"
                  >
                    <Download size={13} />
                    <span>ส่งออก JSON</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => jsonInputRef.current?.click()}
                    className="px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer hover:bg-slate-100 dark:hover:bg-white/10 transition"
                  >
                    <Upload size={13} />
                    <span>นำเข้า JSON</span>
                  </button>
                  <input
                    ref={jsonInputRef}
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
                        setSystemBanner({
                          type: 'err',
                          text: 'ไฟล์ JSON ไม่ถูกต้อง: ' + (err?.message || ''),
                        });
                      }
                      e.target.value = '';
                    }}
                  />

                  <button
                    type="button"
                    onClick={handleExportExcel}
                    className="px-3 py-1.5 rounded-xl border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 text-xs font-semibold flex items-center gap-1.5 cursor-pointer hover:bg-emerald-500/10 transition"
                  >
                    <FileSpreadsheet size={13} />
                    <span>ส่งออก Excel</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => excelInputRef.current?.click()}
                    className="px-3 py-1.5 rounded-xl border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 text-xs font-semibold flex items-center gap-1.5 cursor-pointer hover:bg-emerald-500/10 transition"
                  >
                    <Upload size={13} />
                    <span>นำเข้า Excel</span>
                  </button>
                  <input
                    ref={excelInputRef}
                    type="file"
                    accept=".xlsx,.xls"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (file) await handleImportExcelFile(file);
                      e.target.value = '';
                    }}
                  />
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Category-Specific Per-Item Detail Editor Modal */}
      {editingItemModalDraft && (
        <div
          className="fixed inset-0 z-[10050] bg-black/65 flex items-center justify-center p-3 sm:p-4 animate-in fade-in"
          onClick={() => !savingItemModal && setEditingItemModalDraft(null)}
        >
          <div
            className={`w-full max-w-2xl max-h-[88vh] flex flex-col rounded-2xl border shadow-2xl overflow-hidden text-xs ${
              isDark
                ? 'bg-[#1E1F20] border-white/10 text-[#E3E3E3]'
                : 'bg-white border-slate-200 text-slate-900'
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div
              className={`px-4 sm:px-5 py-3.5 border-b flex items-center justify-between gap-2 shrink-0 ${
                isDark ? 'border-white/10' : 'border-slate-100'
              }`}
            >
              <div className="min-w-0">
                <h3 className="text-sm font-bold truncate">
                  {editingItemModalDraft.itemId === '__NEW__' ? (
                    <>
                      {editingItemModalDraft.categoryType === 'bag' && 'เพิ่มรายการกระเป๋าฉุกเฉิน'}
                      {editingItemModalDraft.categoryType === 'cart' && 'เพิ่มรายการรถฉุกเฉิน'}
                      {editingItemModalDraft.categoryType === 'drugs' && 'เพิ่มรายการคลังยาและสารน้ำ'}
                      {editingItemModalDraft.categoryType === 'room' && 'เพิ่มรายการครุภัณฑ์ประจำห้อง'}
                    </>
                  ) : (
                    <>
                      {editingItemModalDraft.categoryType === 'bag' && 'แก้ไขรายการกระเป๋าฉุกเฉิน'}
                      {editingItemModalDraft.categoryType === 'cart' && 'แก้ไขรายการรถฉุกเฉิน'}
                      {editingItemModalDraft.categoryType === 'drugs' && 'แก้ไขข้อมูลคลังยาและสารน้ำ'}
                      {editingItemModalDraft.categoryType === 'room' && 'แก้ไขข้อมูลครุภัณฑ์ประจำห้อง'}
                    </>
                  )}
                </h3>
              </div>
              <button
                type="button"
                disabled={savingItemModal}
                onClick={() => setEditingItemModalDraft(null)}
                className="p-1.5 rounded-full hover:bg-slate-100 dark:hover:bg-white/10 text-slate-400 cursor-pointer shrink-0"
              >
                <X size={16} />
              </button>
            </div>

            {/* Category-Specific Form Body */}
            <form onSubmit={handleSaveSingleItemModal} className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3.5">
              {editingItemModalDraft.itemId === '__NEW__' && (
                <div className="flex items-center gap-1.5 flex-wrap pb-2 border-b border-slate-100 dark:border-white/10">
                  {([
                    { k: 'bag', l: 'กระเป๋าฉุกเฉิน' },
                    { k: 'cart', l: 'รถฉุกเฉิน' },
                    { k: 'drugs', l: 'คลังยา' },
                    { k: 'room', l: 'ครุภัณฑ์' },
                  ] as const).map((opt) => (
                    <button
                      key={opt.k}
                      type="button"
                      onClick={() => openAddNewItemModal(opt.k)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer transition ${
                        editingItemModalDraft.categoryType === opt.k
                          ? isDark
                            ? 'bg-zinc-100 text-zinc-900 border-zinc-100'
                            : 'bg-slate-900 text-white border-slate-900'
                          : isDark
                          ? 'border-white/10 text-slate-300 hover:bg-white/10'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {opt.l}
                    </button>
                  ))}
                </div>
              )}
              {!canEditMasterStructure && (
                <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-[#FDD663] text-xs font-medium">
                  สิทธิ์แก้ไขโครงสร้างถูกล็อก — สามารถปรับแก้ไขวันหมดอายุ หมายเหตุ และผลตรวจเช็กได้
                </div>
              )}

              {/* === CASE 1: BAG & CART (EmergencyChecklistReportPreview) === */}
              {(editingItemModalDraft.categoryType === 'bag' ||
                editingItemModalDraft.categoryType === 'cart') && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold mb-1">ชื่อรายการ *</label>
                      <input
                        type="text"
                        required
                        disabled={!canEditMasterStructure}
                        value={editingItemModalDraft.name}
                        onChange={(e) =>
                          setEditingItemModalDraft((d) => (d ? { ...d, name: e.target.value } : d))
                        }
                        className={`w-full px-3 py-2 rounded-xl border outline-none disabled:opacity-60 ${
                          isDark
                            ? 'bg-black/30 border-white/15 text-white focus:border-blue-500'
                            : 'bg-slate-50 border-slate-200 text-slate-900 focus:border-blue-500'
                        }`}
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">กลุ่ม / ตำแหน่งจัดเก็บ</label>
                      <input
                        type="text"
                        disabled={!canEditMasterStructure}
                        value={editingItemModalDraft.targetGroupOrRoom || editingItemModalDraft.groupOrRoom}
                        onChange={(e) =>
                          setEditingItemModalDraft((d) =>
                            d ? { ...d, targetGroupOrRoom: e.target.value } : d
                          )
                        }
                        list={`groups-${editingItemModalDraft.categoryType}`}
                        className={`w-full px-3 py-2 rounded-xl border outline-none disabled:opacity-60 ${
                          isDark
                            ? 'bg-black/30 border-white/15 text-white focus:border-blue-500'
                            : 'bg-slate-50 border-slate-200 text-slate-900 focus:border-blue-500'
                        }`}
                      />
                      <datalist id={`groups-${editingItemModalDraft.categoryType}`}>
                        {Object.keys(lists?.[editingItemModalDraft.categoryType]?.groups || {}).map(
                          (g) => (
                            <option key={g} value={g} />
                          )
                        )}
                      </datalist>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-semibold mb-1">จำนวนมาตรฐาน</label>
                      <input
                        type="text"
                        disabled={!canEditMasterStructure}
                        value={editingItemModalDraft.qtyText}
                        onChange={(e) =>
                          setEditingItemModalDraft((d) => (d ? { ...d, qtyText: e.target.value } : d))
                        }
                        className={`w-full px-3 py-2 rounded-xl border tabular-nums outline-none disabled:opacity-60 ${
                          isDark
                            ? 'bg-black/30 border-white/15 text-white focus:border-blue-500'
                            : 'bg-slate-50 border-slate-200 text-slate-900 focus:border-blue-500'
                        }`}
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">หน่วยนับ / ข้อความจำนวน</label>
                      <input
                        type="text"
                        disabled={!canEditMasterStructure}
                        value={editingItemModalDraft.unitText || ''}
                        placeholder="เช่น amp, ชิ้น, 1 กล่อง"
                        onChange={(e) =>
                          setEditingItemModalDraft((d) => (d ? { ...d, unitText: e.target.value } : d))
                        }
                        className={`w-full px-3 py-2 rounded-xl border outline-none disabled:opacity-60 ${
                          isDark
                            ? 'bg-black/30 border-white/15 text-white focus:border-blue-500'
                            : 'bg-slate-50 border-slate-200 text-slate-900 focus:border-blue-500'
                        }`}
                      />
                    </div>
                    <div className="col-span-2 sm:col-span-1">
                      <label className="block font-semibold mb-1">ขนาด / สเปก (Spec)</label>
                      <input
                        type="text"
                        disabled={!canEditMasterStructure}
                        value={editingItemModalDraft.spec || ''}
                        placeholder="เช่น No. 7.0"
                        onChange={(e) =>
                          setEditingItemModalDraft((d) => (d ? { ...d, spec: e.target.value } : d))
                        }
                        className={`w-full px-3 py-2 rounded-xl border outline-none disabled:opacity-60 ${
                          isDark
                            ? 'bg-black/30 border-white/15 text-white focus:border-blue-500'
                            : 'bg-slate-50 border-slate-200 text-slate-900 focus:border-blue-500'
                        }`}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold mb-1">รูปแบบการตรวจเช็ก</label>
                      <select
                        disabled={!canEditMasterStructure}
                        value={editingItemModalDraft.checkType || 'single'}
                        onChange={(e) => {
                          const nextType = e.target.value as 'single' | 'sub_items';
                          setEditingItemModalDraft((d) =>
                            d ? { ...d, checkType: nextType } : d
                          );
                        }}
                        className={`w-full px-3 py-2 rounded-xl border outline-none disabled:opacity-60 ${
                          isDark
                            ? 'bg-black/30 border-white/15 text-white focus:border-blue-500'
                            : 'bg-slate-50 border-slate-200 text-slate-900 focus:border-blue-500'
                        }`}
                      >
                        <option value="single">รายการเดี่ยว</option>
                        <option value="sub_items">มีรายการย่อย (Sub-items)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">วันหมดอายุ (EXP รายการหลัก)</label>
                      <input
                        type="text"
                        value={editingItemModalDraft.expText}
                        placeholder="เช่น 15/08/2570 หรือ - "
                        onChange={(e) =>
                          setEditingItemModalDraft((d) => (d ? { ...d, expText: e.target.value } : d))
                        }
                        className={`w-full px-3 py-2 rounded-xl border tabular-nums outline-none ${
                          isDark
                            ? 'bg-black/30 border-white/15 text-white focus:border-blue-500'
                            : 'bg-slate-50 border-slate-200 text-slate-900 focus:border-blue-500'
                        }`}
                      />
                    </div>
                  </div>

                  {/* Sub-items editor when sub_items or existing subItems */}
                  {(editingItemModalDraft.checkType === 'sub_items' ||
                    (editingItemModalDraft.subItems && editingItemModalDraft.subItems.length > 0)) && (
                    <div
                      className={`p-3 rounded-xl border space-y-2 ${
                        isDark ? 'border-white/10 bg-white/[0.02]' : 'border-slate-200 bg-slate-50/70'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-xs">รายการย่อยในรายงาน ({(editingItemModalDraft.subItems || []).length})</span>
                        {canEditMasterStructure && (
                          <button
                            type="button"
                            onClick={() =>
                              setEditingItemModalDraft((d) => {
                                if (!d) return d;
                                const nextNames = [...(d.subItems || []), 'รายการย่อยใหม่'];
                                const nextQtys = [...(d.subItemQuantities || []), 1];
                                const nextExps = [
                                  ...(d.subExps || []),
                                  { label: 'รายการย่อยใหม่', qty: 1, exp: '', hasNoExp: false },
                                ];
                                return {
                                  ...d,
                                  checkType: 'sub_items',
                                  subItems: nextNames,
                                  subItemQuantities: nextQtys,
                                  subExps: nextExps,
                                };
                              })
                            }
                            className="px-2.5 py-1 rounded-lg bg-blue-600/15 text-blue-600 dark:text-blue-400 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Plus size={12} />
                            <span>เพิ่มรายการย่อย</span>
                          </button>
                        )}
                      </div>

                      <div className="space-y-2">
                        {(editingItemModalDraft.subItems || []).map((subName, idx) => {
                          const subQty = editingItemModalDraft.subItemQuantities?.[idx] ?? 1;
                          const subExpObj = editingItemModalDraft.subExps?.[idx] || {
                            label: subName,
                            qty: subQty,
                            exp: '',
                            hasNoExp: false,
                          };
                          return (
                            <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                              <input
                                type="text"
                                disabled={!canEditMasterStructure}
                                value={subName}
                                placeholder="ชื่อรายการย่อย"
                                onChange={(e) =>
                                  setEditingItemModalDraft((d) => {
                                    if (!d) return d;
                                    const nextNames = [...(d.subItems || [])];
                                    nextNames[idx] = e.target.value;
                                    const nextExps = [...(d.subExps || [])];
                                    nextExps[idx] = {
                                      ...(nextExps[idx] || {}),
                                      label: e.target.value,
                                    };
                                    return { ...d, subItems: nextNames, subExps: nextExps };
                                  })
                                }
                                className={`col-span-5 px-2.5 py-1.5 rounded-lg border text-xs outline-none ${
                                  isDark
                                    ? 'bg-black/30 border-white/10 text-white'
                                    : 'bg-white border-slate-200 text-slate-900'
                                }`}
                              />
                              <input
                                type="number"
                                min={1}
                                disabled={!canEditMasterStructure}
                                value={subQty}
                                onChange={(e) =>
                                  setEditingItemModalDraft((d) => {
                                    if (!d) return d;
                                    const val = Math.max(1, Number(e.target.value) || 1);
                                    const nextQtys = [...(d.subItemQuantities || [])];
                                    nextQtys[idx] = val;
                                    const nextExps = [...(d.subExps || [])];
                                    nextExps[idx] = { ...(nextExps[idx] || {}), qty: val };
                                    return {
                                      ...d,
                                      subItemQuantities: nextQtys,
                                      subExps: nextExps,
                                    };
                                  })
                                }
                                className={`col-span-2 px-2 py-1.5 rounded-lg border text-xs tabular-nums outline-none ${
                                  isDark
                                    ? 'bg-black/30 border-white/10 text-white'
                                    : 'bg-white border-slate-200 text-slate-900'
                                }`}
                              />
                              <input
                                type="text"
                                value={subExpObj.exp || ''}
                                placeholder="EXP"
                                onChange={(e) =>
                                  setEditingItemModalDraft((d) => {
                                    if (!d) return d;
                                    const nextExps = [...(d.subExps || [])];
                                    nextExps[idx] = {
                                      ...(nextExps[idx] || { label: subName, qty: subQty }),
                                      exp: e.target.value,
                                    };
                                    return { ...d, subExps: nextExps };
                                  })
                                }
                                className={`col-span-4 px-2 py-1.5 rounded-lg border text-xs tabular-nums outline-none ${
                                  isDark
                                    ? 'bg-black/30 border-white/10 text-white'
                                    : 'bg-white border-slate-200 text-slate-900'
                                }`}
                              />
                              {canEditMasterStructure && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditingItemModalDraft((d) => {
                                      if (!d) return d;
                                      return {
                                        ...d,
                                        subItems: (d.subItems || []).filter((_, i) => i !== idx),
                                        subItemQuantities: (d.subItemQuantities || []).filter(
                                          (_, i) => i !== idx
                                        ),
                                        subExps: (d.subExps || []).filter((_, i) => i !== idx),
                                      };
                                    })
                                  }
                                  className="col-span-1 p-1 text-slate-400 hover:text-rose-500 cursor-pointer flex justify-center"
                                  title="ลบรายการย่อย"
                                >
                                  <Trash2 size={13} />
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block font-semibold mb-1">หมายเหตุ (แสดงท้ายช่อง EXP ในพรีวิว)</label>
                    <input
                      type="text"
                      value={editingItemModalDraft.note || ''}
                      onChange={(e) =>
                        setEditingItemModalDraft((d) => (d ? { ...d, note: e.target.value } : d))
                      }
                      className={`w-full px-3 py-2 rounded-xl border outline-none ${
                        isDark
                          ? 'bg-black/30 border-white/15 text-white focus:border-blue-500'
                          : 'bg-slate-50 border-slate-200 text-slate-900 focus:border-blue-500'
                      }`}
                    />
                  </div>
                </>
              )}

              {/* === CASE 2: DRUGS (DrugInventoryReportPreview 8 columns) === */}
              {editingItemModalDraft.categoryType === 'drugs' && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold mb-1">ชื่อยา / สารน้ำ *</label>
                      <input
                        type="text"
                        required
                        disabled={!canEditMasterStructure}
                        value={editingItemModalDraft.name}
                        onChange={(e) =>
                          setEditingItemModalDraft((d) => (d ? { ...d, name: e.target.value } : d))
                        }
                        className={`w-full px-3 py-2 rounded-xl border outline-none disabled:opacity-60 ${
                          isDark
                            ? 'bg-black/30 border-white/15 text-white focus:border-blue-500'
                            : 'bg-slate-50 border-slate-200 text-slate-900 focus:border-blue-500'
                        }`}
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">หมวดคลังยา (หน้าตารางรายงาน)</label>
                      <select
                        disabled={!canEditMasterStructure}
                        value={editingItemModalDraft.targetGroupOrRoom || editingItemModalDraft.groupOrRoom}
                        onChange={(e) =>
                          setEditingItemModalDraft((d) =>
                            d
                              ? {
                                  ...d,
                                  targetGroupOrRoom: e.target.value,
                                  drugCategory: e.target.value as 'monthly' | 'quarterly' | 'adhoc',
                                }
                              : d
                          )
                        }
                        className={`w-full px-3 py-2 rounded-xl border outline-none disabled:opacity-60 ${
                          isDark
                            ? 'bg-black/30 border-white/15 text-white focus:border-blue-500'
                            : 'bg-slate-50 border-slate-200 text-slate-900 focus:border-blue-500'
                        }`}
                      >
                        <option value="monthly">เบิกรายเดือน (Monthly)</option>
                        <option value="quarterly">เบิกรายไตรมาส (Quarterly)</option>
                        <option value="adhoc">เบิกฉุกเฉิน / นอกรอบ (Adhoc)</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="block font-semibold mb-1">คงเหลือ</label>
                      <input
                        type="number"
                        min={0}
                        disabled={!canEditMasterStructure}
                        value={editingItemModalDraft.qtyText}
                        onChange={(e) =>
                          setEditingItemModalDraft((d) => (d ? { ...d, qtyText: e.target.value } : d))
                        }
                        className={`w-full px-3 py-2 rounded-xl border tabular-nums outline-none disabled:opacity-60 ${
                          isDark
                            ? 'bg-black/30 border-white/15 text-white focus:border-blue-500'
                            : 'bg-slate-50 border-slate-200 text-slate-900 focus:border-blue-500'
                        }`}
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">จำนวนที่รับ</label>
                      <input
                        type="number"
                        min={0}
                        disabled={!canEditMasterStructure}
                        value={editingItemModalDraft.receivedQty ?? 0}
                        onChange={(e) =>
                          setEditingItemModalDraft((d) =>
                            d
                              ? { ...d, receivedQty: Math.max(0, Number(e.target.value) || 0) }
                              : d
                          )
                        }
                        className={`w-full px-3 py-2 rounded-xl border tabular-nums outline-none disabled:opacity-60 ${
                          isDark
                            ? 'bg-black/30 border-white/15 text-white focus:border-blue-500'
                            : 'bg-slate-50 border-slate-200 text-slate-900 focus:border-blue-500'
                        }`}
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">รวมในรายงาน</label>
                      <div
                        className={`px-3 py-2 rounded-xl border font-bold tabular-nums ${
                          isDark
                            ? 'bg-white/5 border-white/10 text-emerald-300'
                            : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                        }`}
                      >
                        {(Number(String(editingItemModalDraft.qtyText).replace(/[^\d.-]/g, '')) || 0) +
                          (Number(editingItemModalDraft.receivedQty ?? 0) || 0)}
                      </div>
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">หน่วยนับ</label>
                      <input
                        type="text"
                        disabled={!canEditMasterStructure}
                        value={editingItemModalDraft.unit || ''}
                        placeholder="amp / vial / ขวด"
                        onChange={(e) =>
                          setEditingItemModalDraft((d) => (d ? { ...d, unit: e.target.value } : d))
                        }
                        className={`w-full px-3 py-2 rounded-xl border outline-none disabled:opacity-60 ${
                          isDark
                            ? 'bg-black/30 border-white/15 text-white focus:border-blue-500'
                            : 'bg-slate-50 border-slate-200 text-slate-900 focus:border-blue-500'
                        }`}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-semibold mb-1">วันที่รับล่าสุด</label>
                      <input
                        type="text"
                        disabled={!canEditMasterStructure}
                        value={editingItemModalDraft.receivedDate || ''}
                        placeholder="YYYY-MM-DD"
                        onChange={(e) =>
                          setEditingItemModalDraft((d) =>
                            d ? { ...d, receivedDate: e.target.value } : d
                          )
                        }
                        className={`w-full px-3 py-2 rounded-xl border tabular-nums outline-none disabled:opacity-60 ${
                          isDark
                            ? 'bg-black/30 border-white/15 text-white focus:border-blue-500'
                            : 'bg-slate-50 border-slate-200 text-slate-900 focus:border-blue-500'
                        }`}
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">ยอดต่ำสุด (ขั้นต่ำ)</label>
                      <input
                        type="number"
                        min={0}
                        disabled={!canEditMasterStructure}
                        value={editingItemModalDraft.minStock ?? 0}
                        onChange={(e) =>
                          setEditingItemModalDraft((d) =>
                            d ? { ...d, minStock: Math.max(0, Number(e.target.value) || 0) } : d
                          )
                        }
                        className={`w-full px-3 py-2 rounded-xl border tabular-nums outline-none disabled:opacity-60 ${
                          isDark
                            ? 'bg-black/30 border-white/15 text-white focus:border-blue-500'
                            : 'bg-slate-50 border-slate-200 text-slate-900 focus:border-blue-500'
                        }`}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold mb-1">วันหมดอายุ (EXP)</label>
                      <input
                        type="text"
                        value={editingItemModalDraft.expText}
                        placeholder="YYYY-MM-DD"
                        onChange={(e) =>
                          setEditingItemModalDraft((d) => (d ? { ...d, expText: e.target.value } : d))
                        }
                        className={`w-full px-3 py-2 rounded-xl border tabular-nums outline-none ${
                          isDark
                            ? 'bg-black/30 border-white/15 text-white focus:border-blue-500'
                            : 'bg-slate-50 border-slate-200 text-slate-900 focus:border-blue-500'
                        }`}
                      />
                      {editingItemModalDraft.expText && (
                        <p className={`text-xs mt-1 tabular-nums ${isDark ? 'text-blue-300' : 'text-blue-600'}`}>
                          แสดงในรายงาน: Exp: {formatAnyExpDisplayBE(editingItemModalDraft.expText) || editingItemModalDraft.expText}
                        </p>
                      )}
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Lot Number</label>
                      <input
                        type="text"
                        disabled={!canEditMasterStructure}
                        value={editingItemModalDraft.lotNumber || ''}
                        onChange={(e) =>
                          setEditingItemModalDraft((d) => (d ? { ...d, lotNumber: e.target.value } : d))
                        }
                        className={`w-full px-3 py-2 rounded-xl border outline-none disabled:opacity-60 ${
                          isDark
                            ? 'bg-black/30 border-white/15 text-white focus:border-blue-500'
                            : 'bg-slate-50 border-slate-200 text-slate-900 focus:border-blue-500'
                        }`}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block font-semibold mb-1">หมายเหตุในรายงาน</label>
                    <input
                      type="text"
                      value={editingItemModalDraft.note || ''}
                      onChange={(e) =>
                        setEditingItemModalDraft((d) => (d ? { ...d, note: e.target.value } : d))
                      }
                      className={`w-full px-3 py-2 rounded-xl border outline-none ${
                        isDark
                          ? 'bg-black/30 border-white/15 text-white focus:border-blue-500'
                          : 'bg-slate-50 border-slate-200 text-slate-900 focus:border-blue-500'
                      }`}
                    />
                  </div>
                </>
              )}

              {/* === CASE 3: ROOM EQUIPMENT (EquipmentReportPreview 14 columns) === */}
              {editingItemModalDraft.categoryType === 'room' && (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="block font-semibold mb-1">ลำดับ (#)</label>
                      <input
                        type="text"
                        disabled={!canEditMasterStructure}
                        value={editingItemModalDraft.orderNo || ''}
                        onChange={(e) =>
                          setEditingItemModalDraft((d) => (d ? { ...d, orderNo: e.target.value } : d))
                        }
                        className={`w-full px-3 py-2 rounded-xl border tabular-nums outline-none disabled:opacity-60 ${
                          isDark
                            ? 'bg-black/30 border-white/15 text-white focus:border-blue-500'
                            : 'bg-slate-50 border-slate-200 text-slate-900 focus:border-blue-500'
                        }`}
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">จำนวน</label>
                      <input
                        type="text"
                        disabled={!canEditMasterStructure}
                        value={editingItemModalDraft.qtyText}
                        onChange={(e) =>
                          setEditingItemModalDraft((d) => (d ? { ...d, qtyText: e.target.value } : d))
                        }
                        className={`w-full px-3 py-2 rounded-xl border tabular-nums outline-none disabled:opacity-60 ${
                          isDark
                            ? 'bg-black/30 border-white/15 text-white focus:border-blue-500'
                            : 'bg-slate-50 border-slate-200 text-slate-900 focus:border-blue-500'
                        }`}
                      />
                    </div>
                    <div className="col-span-2">
                      <label className="block font-semibold mb-1">ห้องผ่าตัด / โซนบนผัง</label>
                      <select
                        disabled={!canEditMasterStructure}
                        value={editingItemModalDraft.targetGroupOrRoom || editingItemModalDraft.groupOrRoom}
                        onChange={(e) =>
                          setEditingItemModalDraft((d) =>
                            d ? { ...d, targetGroupOrRoom: e.target.value } : d
                          )
                        }
                        className={`w-full px-3 py-2 rounded-xl border outline-none disabled:opacity-60 ${
                          isDark
                            ? 'bg-black/30 border-white/15 text-white focus:border-blue-500'
                            : 'bg-slate-50 border-slate-200 text-slate-900 focus:border-blue-500'
                        }`}
                      >
                        {ROOMS.filter((r) => r.m).map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.n}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block font-semibold mb-1">ชื่อรายการครุภัณฑ์ *</label>
                    <input
                      type="text"
                      required
                      disabled={!canEditMasterStructure}
                      value={editingItemModalDraft.name}
                      onChange={(e) =>
                        setEditingItemModalDraft((d) => (d ? { ...d, name: e.target.value } : d))
                      }
                      className={`w-full px-3 py-2 rounded-xl border outline-none disabled:opacity-60 ${
                        isDark
                          ? 'bg-black/30 border-white/15 text-white focus:border-blue-500'
                          : 'bg-slate-50 border-slate-200 text-slate-900 focus:border-blue-500'
                      }`}
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold mb-1">หมายเลขพัสดุ</label>
                      <input
                        type="text"
                        disabled={!canEditMasterStructure}
                        value={editingItemModalDraft.assetCode || ''}
                        onChange={(e) =>
                          setEditingItemModalDraft((d) =>
                            d ? { ...d, assetCode: e.target.value } : d
                          )
                        }
                        className={`w-full px-3 py-2 rounded-xl border font-mono tabular-nums outline-none disabled:opacity-60 ${
                          isDark
                            ? 'bg-black/30 border-white/15 text-white focus:border-blue-500'
                            : 'bg-slate-50 border-slate-200 text-slate-900 focus:border-blue-500'
                        }`}
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">รหัส SAP</label>
                      <input
                        type="text"
                        disabled={!canEditMasterStructure}
                        value={editingItemModalDraft.sapCode || ''}
                        onChange={(e) =>
                          setEditingItemModalDraft((d) => (d ? { ...d, sapCode: e.target.value } : d))
                        }
                        className={`w-full px-3 py-2 rounded-xl border font-mono tabular-nums outline-none disabled:opacity-60 ${
                          isDark
                            ? 'bg-black/30 border-white/15 text-white focus:border-blue-500'
                            : 'bg-slate-50 border-slate-200 text-slate-900 focus:border-blue-500'
                        }`}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block font-semibold mb-1">มาตรฐาน / สเปก</label>
                    <input
                      type="text"
                      disabled={!canEditMasterStructure}
                      value={editingItemModalDraft.spec || ''}
                      onChange={(e) =>
                        setEditingItemModalDraft((d) => (d ? { ...d, spec: e.target.value } : d))
                      }
                      className={`w-full px-3 py-2 rounded-xl border outline-none disabled:opacity-60 ${
                        isDark
                          ? 'bg-black/30 border-white/15 text-white focus:border-blue-500'
                          : 'bg-slate-50 border-slate-200 text-slate-900 focus:border-blue-500'
                      }`}
                    />
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="block font-semibold mb-1">แหล่งเงิน</label>
                      <input
                        type="text"
                        disabled={!canEditMasterStructure}
                        value={editingItemModalDraft.source || ''}
                        placeholder="เงินบำรุง"
                        onChange={(e) =>
                          setEditingItemModalDraft((d) => (d ? { ...d, source: e.target.value } : d))
                        }
                        className={`w-full px-3 py-2 rounded-xl border outline-none disabled:opacity-60 ${
                          isDark
                            ? 'bg-black/30 border-white/15 text-white focus:border-blue-500'
                            : 'bg-slate-50 border-slate-200 text-slate-900 focus:border-blue-500'
                        }`}
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">ว/ด/ป ได้มา</label>
                      <input
                        type="text"
                        disabled={!canEditMasterStructure}
                        value={editingItemModalDraft.date || ''}
                        placeholder="วว/ดด/ปปปป"
                        onChange={(e) =>
                          setEditingItemModalDraft((d) => (d ? { ...d, date: e.target.value } : d))
                        }
                        className={`w-full px-3 py-2 rounded-xl border tabular-nums outline-none disabled:opacity-60 ${
                          isDark
                            ? 'bg-black/30 border-white/15 text-white focus:border-blue-500'
                            : 'bg-slate-50 border-slate-200 text-slate-900 focus:border-blue-500'
                        }`}
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">ภาษี (%)</label>
                      <input
                        type="text"
                        disabled={!canEditMasterStructure}
                        value={editingItemModalDraft.tax || ''}
                        placeholder="7"
                        onChange={(e) =>
                          setEditingItemModalDraft((d) => (d ? { ...d, tax: e.target.value } : d))
                        }
                        className={`w-full px-3 py-2 rounded-xl border tabular-nums outline-none disabled:opacity-60 ${
                          isDark
                            ? 'bg-black/30 border-white/15 text-white focus:border-blue-500'
                            : 'bg-slate-50 border-slate-200 text-slate-900 focus:border-blue-500'
                        }`}
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">ราคา</label>
                      <input
                        type="text"
                        disabled={!canEditMasterStructure}
                        value={editingItemModalDraft.price || ''}
                        onChange={(e) =>
                          setEditingItemModalDraft((d) => (d ? { ...d, price: e.target.value } : d))
                        }
                        className={`w-full px-3 py-2 rounded-xl border tabular-nums outline-none disabled:opacity-60 ${
                          isDark
                            ? 'bg-black/30 border-white/15 text-white focus:border-blue-500'
                            : 'bg-slate-50 border-slate-200 text-slate-900 focus:border-blue-500'
                        }`}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-semibold mb-1">สถานที่ตั้ง (Location)</label>
                      <input
                        type="text"
                        disabled={!canEditMasterStructure}
                        value={editingItemModalDraft.location || ''}
                        onChange={(e) =>
                          setEditingItemModalDraft((d) =>
                            d ? { ...d, location: e.target.value } : d
                          )
                        }
                        className={`w-full px-3 py-2 rounded-xl border outline-none disabled:opacity-60 ${
                          isDark
                            ? 'bg-black/30 border-white/15 text-white focus:border-blue-500'
                            : 'bg-slate-50 border-slate-200 text-slate-900 focus:border-blue-500'
                        }`}
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">ผลการตรวจสอบพัสดุ</label>
                      <select
                        value={editingItemModalDraft.status || 'ปกติ'}
                        onChange={(e) =>
                          setEditingItemModalDraft((d) => (d ? { ...d, status: e.target.value } : d))
                        }
                        className={`w-full px-3 py-2 rounded-xl border outline-none ${
                          isDark
                            ? 'bg-black/30 border-white/15 text-white focus:border-blue-500'
                            : 'bg-slate-50 border-slate-200 text-slate-900 focus:border-blue-500'
                        }`}
                      >
                        <option value="ปกติ">ใช้งานได้ (ปกติ)</option>
                        <option value="ผิดปกติ">ใช้งานไม่ได้ (ชำรุด)</option>
                        <option value="ไม่พบรายการ">ไม่พบรายการ</option>
                        <option value="ส่งคืน">ส่งคืน</option>
                        <option value="เก็บสำรอง">เก็บสำรอง</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">หมายเหตุผลสำรวจ</label>
                      <input
                        type="text"
                        value={editingItemModalDraft.statusNote || ''}
                        onChange={(e) =>
                          setEditingItemModalDraft((d) =>
                            d ? { ...d, statusNote: e.target.value } : d
                          )
                        }
                        className={`w-full px-3 py-2 rounded-xl border outline-none ${
                          isDark
                            ? 'bg-black/30 border-white/15 text-white focus:border-blue-500'
                            : 'bg-slate-50 border-slate-200 text-slate-900 focus:border-blue-500'
                        }`}
                      />
                    </div>
                  </div>
                </>
              )}

              {/* Footer */}
              <div
                className={`flex items-center justify-end gap-2 pt-3 border-t ${
                  isDark ? 'border-white/10' : 'border-slate-100'
                }`}
              >
                <button
                  type="button"
                  disabled={savingItemModal}
                  onClick={() => setEditingItemModalDraft(null)}
                  className={`px-4 py-2 rounded-xl font-semibold cursor-pointer ${
                    isDark ? 'bg-white/10 text-slate-200 hover:bg-white/15' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={
                    savingItemModal ||
                    (editingItemModalDraft.itemId === '__NEW__'
                      ? !onBulkImportMasterData
                      : !onBatchSaveMasterData)
                  }
                  className={`px-4 py-2 rounded-xl disabled:opacity-50 font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                    isDark
                      ? 'bg-zinc-100 hover:bg-white text-zinc-900'
                      : 'bg-slate-900 hover:bg-slate-800 text-white'
                  }`}
                >
                  {savingItemModal ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
                  <span>
                    {savingItemModal
                      ? 'กำลังบันทึก...'
                      : editingItemModalDraft.itemId === '__NEW__'
                      ? 'เพิ่มรายการ'
                      : 'บันทึกการแก้ไข'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {confirmDiscardDirty && (
        <div
          className="fixed inset-0 z-[10050] bg-black/65 flex items-center justify-center p-4 animate-in fade-in"
          onClick={() => setConfirmDiscardDirty(false)}
        >
          <div
            className={`w-full max-w-sm rounded-2xl p-5 shadow-2xl border space-y-4 ${
              isDark ? 'bg-[#1E1F20] border-white/10 text-[#E3E3E3]' : 'bg-white border-slate-200 text-slate-900'
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1.5">
              <h3 className="text-base font-bold">มีการแก้ไขที่ยังไม่บันทึก ({dirtyCount} รายการ)</h3>
              <p className={`text-xs leading-relaxed ${isDark ? 'text-[#C4C7C5]' : 'text-slate-600'}`}>
                หากปิดหน้าต่างนี้ การเปลี่ยนแปลงที่คุณแก้ไขในตารางข้อมูลกลางจะไม่ถูกบันทึก
              </p>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-white/10">
              <button
                type="button"
                onClick={() => setConfirmDiscardDirty(false)}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                  isDark ? 'bg-[#282A2C] text-[#E3E3E3] hover:bg-[#333538]' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                กลับไปแก้ไข
              </button>
              <button
                type="button"
                onClick={() => {
                  setDirtyRows({});
                  setConfirmDiscardDirty(false);
                  onClose();
                }}
                className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
              >
                ทิ้งการแก้ไขและปิด
              </button>
            </div>
          </div>
        </div>
      )}
    </AnimatedModal>
  );
};
