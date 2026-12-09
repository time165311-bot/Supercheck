import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Check,
  CheckCheck,
  CheckCircle2,
  ClipboardList,
  Eraser,
  FileText,
  ImagePlus,
  Minus,
  MoreVertical,
  Pencil,
  Pin,
  Plus,
  QrCode,
  Save,
  Trash2,
  X,
  Package,
  ShieldCheck,
  RefreshCw,
} from 'lucide-react';
import {
  CheckItemState,
  DrugCategory,
  DrugItem,
  DrugLotBatch,
  RestockRequisition,
  User,
} from '../types';
import { INITIAL_DRUGS_DATA } from '../constants/initialDrugs';
import { recomputeDrugFromLots, sanitizeItemName } from '../utils/itemUtils';
import { isValidInventoryItem } from '../utils/inventoryStats';
import {
  diffDaysFromBangkokToday,
  formatAnyExpDisplayBE,
  getBangkokTodayIso,
  isCurrentYearExpBangkok,
  normalizeExpDateToIso,
} from '../utils/dateUtils';
import { getWednesdaysInfoForMonth } from '../utils/wednesdayUtils';
import {
  canApproveRequisition,
  subscribeRestockRequisitions,
  saveRestockRequisitionWorkflow,
  transitionRestockRequisitionStatus,
  receiveRestockRequisitionTransaction,
} from '../services/firestoreService';
import { useDataContext } from '../context/DataContext';
import { DrugItemCard } from './ItemCard';
import { resolveWardId } from '../utils/wardUtils';
import { MinimalExpiryDatePicker, formatDisplayDmy } from './MinimalExpiryDatePicker';
import { useHistoryLayer } from '../hooks/useNavigationHistory';
import { compressImageForFirestore } from '../utils/helpers';

function getDeviceTodayDateStr(): string {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

const CANONICAL_DRUG_ORDER = new Map<string, number>(
  INITIAL_DRUGS_DATA.map((d, idx) => [d.id, idx])
);

interface DrugInventoryViewProps {
  currentUser: User | null;
  onBack: () => void;
  sheetUrl?: string;
  apiUrl?: string;
  onOpenPreview?: (category: DrugCategory) => void;
  drugs?: DrugItem[];
  onDrugsChange?: (drugs: DrugItem[]) => void;
  onCelebrate?: () => void;
  canDelete?: boolean;
  canEditStructure?: boolean;
  expiryAlertDays?: number;
  searchQuery?: string;
  onSearchQueryChange?: (q: string) => void;
  checks?: Record<string, CheckItemState>;
  onToggleCheck?: (
    itemKey: string,
    result: 'ปกติ' | 'ผิดปกติ' | '',
    itemName: string,
    week?: number,
    isMassAction?: boolean,
    customValue?: string
  ) => void;
  onUpdateNote?: (itemKey: string, note: string) => void;
  weekDates?: Record<number, string>;
  onWeekDatesChange?: (dates: Record<number, string>) => void;
  onClearWeekChecks?: (week: number) => void;
  onPassAllWeekChecks?: (week: number, itemTargets: Array<{ itemKey: string; passVal: string }>) => void;
  onOpenBarcodeScan?: () => void;
  onZoomImage?: (imgUrl: string) => void;
  filterHost?: HTMLElement | null;
  actionsHost?: HTMLElement | null;
}

export const DrugInventoryView: React.FC<DrugInventoryViewProps> = ({
  currentUser: _currentUser,
  onBack: _onBack,
  apiUrl: _apiUrl,
  onOpenPreview,
  drugs: externalDrugs,
  onDrugsChange,
  onCelebrate,
  canDelete = true,
  canEditStructure = true,
  expiryAlertDays = 90,
  searchQuery: controlledSearchQuery,
  onSearchQueryChange,
  checks: externalChecks,
  onToggleCheck: externalOnToggleCheck,
  weekDates: externalWeekDates,
  onWeekDatesChange: externalOnWeekDatesChange,
  onClearWeekChecks,
  onPassAllWeekChecks,
  onOpenBarcodeScan,
  onZoomImage,
  filterHost,
  actionsHost,
}) => {
  const { activeChannelId } = useDataContext();
  const canApprove = canApproveRequisition(_currentUser);

  // Unified single-bar dropdown filter: All | Monthly | High Risk (3m) | Emergency (adhoc) | Low Stock | Expiring | Expired
  type UnifiedDrugFilter = 'all' | 'low' | 'expiring' | 'expired' | 'quarterly' | 'adhoc' | 'monthly';
  const [drugFilter, setDrugFilter] = useState<UnifiedDrugFilter>('all');
  const activeTab: DrugCategory =
    drugFilter === 'quarterly' ? 'quarterly' : drugFilter === 'adhoc' ? 'adhoc' : 'monthly';
  const [isOverflowOpen, setIsOverflowOpen] = useState(false);
  const overflowRef = useRef<HTMLDivElement>(null);

  // Dynamic Wednesdays Per Current Month (4 or 5 weeks) matching EmergencyChecklistView
  const wedInfo = useMemo(() => getWednesdaysInfoForMonth(new Date()), []);
  const totalWeeksInMonth = wedInfo.totalWednesdays;
  const availableWeeks = wedInfo.weeks;
  const [selectedWeek, setSelectedWeek] = useState<number>(1);

  useEffect(() => {
    if (selectedWeek > totalWeeksInMonth) {
      setSelectedWeek(totalWeeksInMonth);
    }
  }, [totalWeeksInMonth, selectedWeek]);

  // Fallback local weekDates / checks if rendered standalone without App props
  const [internalWeekDates, setInternalWeekDates] = useState<Record<number, string>>({});
  const weekDates = externalWeekDates ?? internalWeekDates;
  const onWeekDatesChange = externalOnWeekDatesChange ?? setInternalWeekDates;
  const onWeekDatesChangeRef = useRef(onWeekDatesChange);
  onWeekDatesChangeRef.current = onWeekDatesChange;

  useEffect(() => {
    const todayStr = getDeviceTodayDateStr();
    let updated = false;
    const newDates = { ...(weekDates || {}) };
    if (!newDates[selectedWeek] || !newDates[selectedWeek].trim()) {
      newDates[selectedWeek] = todayStr;
      updated = true;
    }
    availableWeeks.forEach((wk) => {
      if (!newDates[wk] || !newDates[wk].trim()) {
        newDates[wk] = todayStr;
        updated = true;
      }
    });
    if (updated) {
      onWeekDatesChangeRef.current(newDates);
    }
  }, [selectedWeek, availableWeeks, weekDates]);

  const handleDateChange = (wk: number, dateVal: string) => {
    onWeekDatesChange({ ...weekDates, [wk]: dateVal });
  };

  const [internalChecks, setInternalChecks] = useState<Record<string, CheckItemState>>({});
  const checks = externalChecks ?? internalChecks;

  const toggleCheck = useCallback(
    (
      itemKey: string,
      result: 'ปกติ' | 'ผิดปกติ' | '',
      itemName: string,
      week?: number,
      isMassAction?: boolean,
      customValue?: string
    ) => {
      if (externalOnToggleCheck) {
        externalOnToggleCheck(itemKey, result, itemName, week, isMassAction, customValue);
        return;
      }
      const wk = week ?? selectedWeek;
      setInternalChecks((prev) => {
        const existing = prev[itemKey] || { result: '', weekVals: {} };
        const nextWeekVals = { ...(existing.weekVals || {}) };
        if (result === '' || (isMassAction && customValue === '')) {
          delete nextWeekVals[wk];
        } else {
          nextWeekVals[wk] = customValue ?? (result === 'ปกติ' ? '1' : '0');
        }
        const remainingVals = Object.values(nextWeekVals).filter((v) => String(v || '').trim() !== '');
        const nextResult: 'ปกติ' | 'ผิดปกติ' | '' =
          remainingVals.length === 0
            ? ''
            : remainingVals.some((v) => v === '0' || v === '✗')
            ? 'ผิดปกติ'
            : 'ปกติ';
        return {
          ...prev,
          [itemKey]: { ...existing, result: nextResult, weekVals: nextWeekVals },
        };
      });
    },
    [externalOnToggleCheck, selectedWeek]
  );

  // Internal drug state fallback (strict Fixed Stable Order independent of check status or Firestore doc snapshot order)
  const [internalDrugs, setInternalDrugs] = useState<DrugItem[]>(INITIAL_DRUGS_DATA);
  const drugs = useMemo(
    () =>
      (externalDrugs || internalDrugs)
        .filter((d) => isValidInventoryItem(d))
        .map((d) => ({
          ...d,
          category: (
            d.category === 'monthly' || d.category === 'quarterly' || d.category === 'adhoc'
              ? d.category
              : 'monthly'
          ) as DrugCategory,
        }))
        .sort((a, b) => {
          const idxA = CANONICAL_DRUG_ORDER.get(a.id);
          const idxB = CANONICAL_DRUG_ORDER.get(b.id);
          if (idxA !== undefined && idxB !== undefined) return idxA - idxB;
          if (idxA !== undefined) return -1;
          if (idxB !== undefined) return 1;
          const nameComp = sanitizeItemName(a.name).localeCompare(sanitizeItemName(b.name), 'th', {
            numeric: true,
            sensitivity: 'base',
          });
          if (nameComp !== 0) return nameComp;
          return String(a.id).localeCompare(String(b.id));
        }),
    [externalDrugs, internalDrugs]
  );

  // Search state (supports controlled top header search bar with internal fallback)
  const [internalSearchTerm, setInternalSearchTerm] = useState('');
  const searchTerm = controlledSearchQuery !== undefined ? controlledSearchQuery : internalSearchTerm;
  const _setSearchTerm = (val: string) => {
    if (onSearchQueryChange) onSearchQueryChange(val);
    else setInternalSearchTerm(val);
  };
  void _setSearchTerm;

  // Quick Detail Modal State (Mobile Pop-up Modal) + Desktop Split-Screen Selected Drug
  const [detailItem, setDetailItem] = useState<DrugItem | null>(null);
  const [selectedDrugId, setSelectedDrugId] = useState<string | null>(null);
  const [hoveredDrugId, setHoveredDrugId] = useState<string | null>(null);
  const [isInspectorLocked, setIsInspectorLocked] = useState<boolean>(false);
  const [editingExpDrugId, setEditingExpDrugId] = useState<string | null>(null);
  const [openItemMenuId, setOpenItemMenuId] = useState<string | null>(null);
  const [isUploadingDetailPhoto, setIsUploadingDetailPhoto] = useState(false);
  const detailPhotoInputRef = useRef<HTMLInputElement>(null);

  // Add / Edit Modal State
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingDrug, setEditingDrug] = useState<DrugItem | null>(null);
  const [itemToDelete, setItemToDelete] = useState<DrugItem | null>(null);
  const [pendingBulkAction, setPendingBulkAction] = useState<null | 'clear_all' | 'clear_checks' | 'pass_5_weeks'>(null);
  const [formError, setFormError] = useState<string>('');

  // Form State for Add / Edit
  const [formName, setFormName] = useState('');
  const [formCategory, setFormCategory] = useState<DrugCategory>('monthly');
  const [formRemaining, setFormRemaining] = useState<number>(10);
  const [formMinStock, setFormMinStock] = useState<number>(5);
  const [formBatchRequest, setFormBatchRequest] = useState('10');
  const [formUnit, setFormUnit] = useState('amp');
  const [formReceivedDate, setFormReceivedDate] = useState('');
  const [formReceivedQty, setFormReceivedQty] = useState<number>(0);
  const [formExpDate, setFormExpDate] = useState('');
  const [formNote, setFormNote] = useState('');
  const [formBarcode, setFormBarcode] = useState('');
  const [formTmtCode, setFormTmtCode] = useState('');
  const [formHospitalDrugCode, setFormHospitalDrugCode] = useState('');
  const [formLotNumber, setFormLotNumber] = useState('');
  const [formLots, setFormLots] = useState<DrugLotBatch[]>([]);

  // Right Inspector Panel All-in-One Edit Draft State
  const [inspName, setInspName] = useState('');
  const [inspCategory, setInspCategory] = useState<DrugCategory>('monthly');
  const [inspRemaining, setInspRemaining] = useState<number>(0);
  const [inspMinStock, setInspMinStock] = useState<number>(0);
  const [inspBatchRequest, setInspBatchRequest] = useState('10');
  const [inspUnit, setInspUnit] = useState('amp');
  const [inspExpDate, setInspExpDate] = useState('');
  const [inspSpec, setInspSpec] = useState('');
  const [inspNote, setInspNote] = useState('');
  const [inspImg, setInspImg] = useState('');
  const [inspTmtCode, setInspTmtCode] = useState('');
  const [inspHospitalDrugCode, setInspHospitalDrugCode] = useState('');
  const [inspLotNumber, setInspLotNumber] = useState('');
  const [inspLots, setInspLots] = useState<DrugLotBatch[]>([]);
  const [inspError, setInspError] = useState<string | null>(null);
  const [inspSavedMsg, setInspSavedMsg] = useState<string | null>(null);
  const [inspConfirmDelete, setInspConfirmDelete] = useState(false);

  // Restock Requisition Workflow Modal State
  const [showRequisitionsModal, setShowRequisitionsModal] = useState(false);
  const [requisitions, setRequisitions] = useState<RestockRequisition[]>([]);
  const [isReqBusy, setIsReqBusy] = useState(false);

  const handleSelectDrugCard = useCallback((drugId: string, keepExpId = false) => {
    setSelectedDrugId(drugId);
    setIsInspectorLocked(true);
    setOpenItemMenuId((prev) => (prev && prev !== drugId ? null : prev));
    if (!keepExpId) {
      setEditingExpDrugId((prev) => (prev && prev !== drugId ? null : prev));
    }
  }, []);

  // Outside click / Escape auto-close (matches EmergencyChecklistView)
  useEffect(() => {
    if (!isOverflowOpen && !openItemMenuId && !editingExpDrugId) return;

    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (target.closest('[data-exp-picker-portal="true"]')) return;

      if (isOverflowOpen && overflowRef.current && !overflowRef.current.contains(target)) {
        setIsOverflowOpen(false);
      }
      if (openItemMenuId && !target.closest('[data-item-menu-root="true"]')) {
        setOpenItemMenuId(null);
      }
      if (editingExpDrugId && !target.closest(`[data-exp-editor-key="${editingExpDrugId}"]`)) {
        setEditingExpDrugId(null);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOverflowOpen(false);
        setOpenItemMenuId(null);
        setEditingExpDrugId(null);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown, { passive: true });
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKey);
    };
  }, [isOverflowOpen, openItemMenuId, editingExpDrugId]);

  useHistoryLayer({
    id: 'drug-detail-modal',
    isOpen: Boolean(detailItem),
    priority: 2,
    onClose: () => setDetailItem(null),
  });

  useHistoryLayer({
    id: 'drug-add-edit-modal',
    isOpen: showAddModal,
    priority: 2,
    onClose: () => setShowAddModal(false),
  });

  useHistoryLayer({
    id: 'drug-requisitions-modal',
    isOpen: showRequisitionsModal,
    priority: 2,
    onClose: () => setShowRequisitionsModal(false),
  });

  useHistoryLayer({
    id: 'drug-confirm-delete',
    isOpen: Boolean(itemToDelete),
    priority: 1,
    onClose: () => setItemToDelete(null),
  });

  useHistoryLayer({
    id: 'drug-confirm-clear',
    isOpen: Boolean(pendingBulkAction),
    priority: 1,
    onClose: () => setPendingBulkAction(null),
  });

  // Toast Feedback state
  const [toastMsg, setToastMsg] = useState('');
  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 3500);
  };

  useEffect(() => {
    const unsub = subscribeRestockRequisitions(resolveWardId(activeChannelId), (items) => {
      setRequisitions(items);
    });
    return () => {
      try {
        unsub?.();
      } catch {}
    };
  }, [activeChannelId]);

  // Helper to update drugs list
  const updateDrugsList = useCallback(
    (nextList: DrugItem[]) => {
      if (onDrugsChange) {
        onDrugsChange(nextList);
      } else {
        setInternalDrugs(nextList);
      }
    },
    [onDrugsChange]
  );

  // Per-week inspection status helper (matches EmergencyChecklistView)
  const getDrugWeekStatus = useCallback(
    (drug: DrugItem): 'normal' | 'defective' | '' => {
      const c = checks[drug.id];
      const weekVal = c?.weekVals?.[selectedWeek];
      if (weekVal === undefined || String(weekVal).trim() === '') return '';
      const valStr = String(weekVal).trim();
      if (valStr === '0' || valStr === '✗') return 'defective';
      return 'normal';
    },
    [checks, selectedWeek]
  );

  // True Toggle handler for ✓ ปกติ and ✕ ชำรุด
  const handleToggleDrugWeekStatus = useCallback(
    (drug: DrugItem, target: 'normal' | 'defective') => {
      const currentStatus = getDrugWeekStatus(drug);
      const displayName = sanitizeItemName(drug.name);
      if ((target === 'normal' && currentStatus === 'normal') || (target === 'defective' && currentStatus === 'defective')) {
        toggleCheck(drug.id, '', displayName, selectedWeek, true, '');
        return;
      }
      if (target === 'normal') {
        toggleCheck(drug.id, 'ปกติ', displayName, selectedWeek, true, '1');
      } else {
        toggleCheck(drug.id, 'ผิดปกติ', displayName, selectedWeek, true, '0');
      }
    },
    [getDrugWeekStatus, selectedWeek, toggleCheck]
  );

  // Check if expiration date is in current year (Asia/Bangkok UTC+7)
  const isExpCurrentYear = (dateStr?: string) => isCurrentYearExpBangkok(dateStr);

  // Calculate expiration status with strict Asia/Bangkok (UTC+7) date diff & Buddhist Era normalization
  const getExpirationInfo = useCallback(
    (expDate?: string) => {
      if (!expDate || expDate === '-' || expDate === 'null') {
        return { text: 'ไม่ระบุวันหมดอายุ', status: 'none' as const };
      }
      const displayBE = formatAnyExpDisplayBE(expDate) || expDate;
      const diff = diffDaysFromBangkokToday(expDate);
      if (diff === null) return { text: displayBE, status: 'none' as const };
      if (diff < 0) return { text: 'หมดอายุแล้ว', status: 'expired' as const };
      if (diff <= expiryAlertDays) return { text: `เหลือ ${diff} วัน`, status: 'expiring' as const };
      return { text: displayBE, status: 'ok' as const };
    },
    [expiryAlertDays]
  );

  const filterCounts = useMemo(() => {
    let low = 0;
    let expiring = 0;
    let expired = 0;
    let monthly = 0;
    let quarterly = 0;
    let adhoc = 0;
    drugs.forEach((d) => {
      const expInfo = getExpirationInfo(d.expDate);
      if (Number(d.remaining) <= Number(d.minStock)) low++;
      if (expInfo.status === 'expiring') expiring++;
      if (expInfo.status === 'expired') expired++;
      if (d.category === 'quarterly') quarterly++;
      else if (d.category === 'adhoc') adhoc++;
      else monthly++;
    });
    return { all: drugs.length, low, expiring, expired, monthly, quarterly, adhoc };
  }, [drugs, getExpirationInfo]);

  // Filtered list of drugs using unified single-row dropdown + search
  const displayedDrugs = useMemo(() => {
    return drugs.filter((d) => {
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase().trim();
        const matchName = d.name.toLowerCase().includes(q) || sanitizeItemName(d.name).toLowerCase().includes(q);
        const matchBarcode = d.barcode?.toLowerCase().includes(q);
        const matchNote = d.note?.toLowerCase().includes(q);
        if (!matchName && !matchBarcode && !matchNote) return false;
      }

      const expInfo = getExpirationInfo(d.expDate);
      const isLowStock = Number(d.remaining) <= Number(d.minStock);

      if (drugFilter === 'low') return isLowStock;
      if (drugFilter === 'expiring') return expInfo.status === 'expiring';
      if (drugFilter === 'expired') return expInfo.status === 'expired';
      if (drugFilter === 'monthly') return d.category === 'monthly';
      if (drugFilter === 'quarterly') return d.category === 'quarterly';
      if (drugFilter === 'adhoc') return d.category === 'adhoc';

      return true;
    });
  }, [drugs, drugFilter, searchTerm, getExpirationInfo]);

  // Week summary stats across all drugs
  const totalCount = drugs.length;
  const normalCount = drugs.filter((d) => getDrugWeekStatus(d) === 'normal').length;
  const defectiveCount = drugs.filter((d) => getDrugWeekStatus(d) === 'defective').length;
  const readinessPct = totalCount > 0 ? Math.round((normalCount / totalCount) * 100) : 0;

  const areAllPassed = useMemo(() => {
    if (displayedDrugs.length === 0) return false;
    return displayedDrugs.every((d) => getDrugWeekStatus(d) === 'normal');
  }, [displayedDrugs, getDrugWeekStatus]);

  const handleTogglePassAll = () => {
    if (areAllPassed) {
      const isUnfiltered = drugFilter === 'all' && !searchTerm.trim();
      if (isUnfiltered && onClearWeekChecks) {
        onClearWeekChecks(selectedWeek);
      } else {
        displayedDrugs.forEach((d) => {
          toggleCheck(d.id, '', sanitizeItemName(d.name), selectedWeek, true, '');
        });
      }
    } else {
      if (onPassAllWeekChecks) {
        const targets = displayedDrugs.map((d) => ({
          itemKey: d.id,
          passVal: '1',
        }));
        onPassAllWeekChecks(selectedWeek, targets);
      } else {
        displayedDrugs.forEach((d) => {
          toggleCheck(d.id, 'ปกติ', sanitizeItemName(d.name), selectedWeek, true, '1');
        });
      }
      onCelebrate?.();
    }
  };

  const effectiveSelectedDrugId = isInspectorLocked
    ? selectedDrugId || hoveredDrugId
    : hoveredDrugId || selectedDrugId;

  const activeSelectedDrug = useMemo(() => {
    if (displayedDrugs.length === 0) return null;
    if (effectiveSelectedDrugId) {
      const found = displayedDrugs.find((d) => d.id === effectiveSelectedDrugId);
      if (found) return found;
    }
    return displayedDrugs[0];
  }, [displayedDrugs, effectiveSelectedDrugId]);

  const activeSelectedDrugClean = activeSelectedDrug
    ? sanitizeItemName(activeSelectedDrug.name)
    : '';

  // Sync Right Inspector Form whenever activeSelectedDrug changes or updates externally
  useEffect(() => {
    if (!activeSelectedDrug) return;
    setInspError(null);
    setInspConfirmDelete(false);
    setInspName(sanitizeItemName(activeSelectedDrug.name));
    setInspCategory(activeSelectedDrug.category);
    setInspRemaining(Number(activeSelectedDrug.remaining || 0));
    setInspMinStock(Number(activeSelectedDrug.minStock || 0));
    setInspBatchRequest(activeSelectedDrug.batchRequest || '10');
    setInspUnit(activeSelectedDrug.unit || 'amp');
    setInspExpDate(normalizeExpDateToIso(activeSelectedDrug.expDate || activeSelectedDrug.exp) || activeSelectedDrug.expDate || '');
    setInspSpec(activeSelectedDrug.spec || '');
    setInspNote(activeSelectedDrug.note || '');
    setInspImg(activeSelectedDrug.img || '');
    setInspTmtCode(activeSelectedDrug.tmtCode || '');
    setInspHospitalDrugCode(activeSelectedDrug.hospitalDrugCode || '');
    setInspLotNumber(activeSelectedDrug.lotNumber || '');
    setInspLots(Array.isArray(activeSelectedDrug.lots) ? activeSelectedDrug.lots : []);
  }, [
    activeSelectedDrug?.id,
    activeSelectedDrug?.name,
    activeSelectedDrug?.category,
    activeSelectedDrug?.remaining,
    activeSelectedDrug?.minStock,
    activeSelectedDrug?.batchRequest,
    activeSelectedDrug?.unit,
    activeSelectedDrug?.expDate,
    activeSelectedDrug?.exp,
    activeSelectedDrug?.spec,
    activeSelectedDrug?.note,
    activeSelectedDrug?.img,
    activeSelectedDrug?.lotNumber,
  ]);

  const showInspSaved = (msg: string) => {
    setInspSavedMsg(msg);
    setTimeout(() => setInspSavedMsg(null), 2600);
  };

  // Keep mobile modal item synced when drugs list updates (e.g., EXP / qty edit)
  const syncedDetailItem = useMemo(() => {
    if (!detailItem) return null;
    return drugs.find((d) => d.id === detailItem.id) || detailItem;
  }, [detailItem, drugs]);

  const handleUpdateDrugExp = useCallback(
    (drugId: string, val: string) => {
      const normalized = val ? normalizeExpDateToIso(val) || val : '';
      const nextList = drugs.map((d) =>
        d.id === drugId ? { ...d, expDate: normalized, exp: normalized } : d
      );
      updateDrugsList(nextList);
    },
    [drugs, updateDrugsList]
  );

  const handleDetailPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activeSelectedDrug) return;
    if (file.size > 10 * 1024 * 1024) {
      setInspError('ขนาดไฟล์รูปภาพเกิน 10MB กรุณาเลือกไฟล์ขนาดเล็กกว่านี้');
      return;
    }
    setInspError(null);
    setIsUploadingDetailPhoto(true);
    try {
      const compressedBase64 = await compressImageForFirestore(file, 1024, 0.72);
      if (compressedBase64) {
        setInspImg(compressedBase64);
        const nextList = drugs.map((d) =>
          d.id === activeSelectedDrug.id ? { ...d, img: compressedBase64 } : d
        );
        updateDrugsList(nextList);
        setDetailItem((prev) =>
          prev && prev.id === activeSelectedDrug.id ? { ...prev, img: compressedBase64 } : prev
        );
        showInspSaved('✓ อัปเดตรูปภาพเรียบร้อยแล้ว');
      }
    } finally {
      setIsUploadingDetailPhoto(false);
    }
  };

  const handleRemoveInspectorPhoto = () => {
    if (!activeSelectedDrug) return;
    setInspImg('');
    const nextList = drugs.map((d) =>
      d.id === activeSelectedDrug.id ? { ...d, img: '' } : d
    );
    updateDrugsList(nextList);
    showInspSaved('✓ ลบรูปภาพเรียบร้อยแล้ว');
  };

  const handleClearInspectorExpInline = () => {
    if (!activeSelectedDrug) return;
    setInspExpDate('');
    handleUpdateDrugExp(activeSelectedDrug.id, '');
    showInspSaved('✓ ล้างวันที่หมดอายุแล้ว');
  };

  const handleSaveInspectorExpInline = () => {
    if (!activeSelectedDrug) return;
    const normalized = inspExpDate ? normalizeExpDateToIso(inspExpDate) || inspExpDate.trim() : '';
    handleUpdateDrugExp(activeSelectedDrug.id, normalized);
    showInspSaved('✓ บันทึกวันหมดอายุ (EXP) แล้ว');
  };

  const handleSaveInspectorDrugAll = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSelectedDrug) return;
    if (!inspName.trim()) {
      setInspError('กรุณากรอกชื่อยา / สารน้ำ');
      return;
    }
    setInspError(null);
    const cleanedName = sanitizeItemName(inspName.trim());
    const normalizedExp = inspExpDate ? normalizeExpDateToIso(inspExpDate) || inspExpDate.trim() : '';
    const cleanedLots: DrugLotBatch[] = inspLots
      .filter((l) => l.lotNumber.trim() || l.expiryDate.trim() || l.quantity > 0)
      .map((l) => ({
        lotNumber: l.lotNumber.trim() || 'LOT-DEFAULT',
        expiryDate: normalizeExpDateToIso(l.expiryDate) || l.expiryDate.trim(),
        quantity: Math.max(0, Number(l.quantity) || 0),
        receivedDate: l.receivedDate || getBangkokTodayIso(),
      }));

    const nextList = drugs.map((d) => {
      if (d.id !== activeSelectedDrug.id) return d;
      const updatedBase: DrugItem = {
        ...d,
        name: canEditStructure ? cleanedName : d.name,
        category: canEditStructure ? inspCategory : d.category,
        remaining: Math.max(0, Number(inspRemaining) || 0),
        minStock: canEditStructure ? Math.max(0, Number(inspMinStock) || 0) : d.minStock,
        batchRequest: canEditStructure ? (inspBatchRequest.trim() || '10') : d.batchRequest,
        unit: canEditStructure ? (inspUnit.trim() || 'amp') : d.unit,
        expDate: normalizedExp,
        exp: normalizedExp,
        spec: inspSpec.trim() || undefined,
        note: inspNote.trim(),
        img: inspImg.trim() || undefined,
        tmtCode: inspTmtCode.trim() || undefined,
        hospitalDrugCode: inspHospitalDrugCode.trim() || undefined,
        lotNumber: inspLotNumber.trim() || undefined,
        lots: cleanedLots.length > 0 ? cleanedLots : undefined,
        batches: cleanedLots.length > 0 ? cleanedLots : undefined,
      };
      return cleanedLots.length > 0 ? recomputeDrugFromLots(updatedBase) : updatedBase;
    });
    updateDrugsList(nextList);
    showInspSaved('✓ บันทึกการเปลี่ยนแปลงเรียบร้อยแล้ว');
  };

  // Adjust stock count (+/-)
  const handleDeltaQty = useCallback(
    (drugId: string, delta: number) => {
      const nextList = drugs.map((d) => {
        if (d.id === drugId) {
          const nextRem = Math.max(0, Number(d.remaining || 0) + delta);
          return { ...d, remaining: nextRem };
        }
        return d;
      });
      updateDrugsList(nextList);
    },
    [drugs, updateDrugsList]
  );

  // Open Edit Modal
  const handleOpenEdit = useCallback((drug: DrugItem) => {
    setFormError('');
    setEditingDrug(drug);
    setFormName(sanitizeItemName(drug.name));
    setFormCategory(drug.category);
    setFormRemaining(drug.remaining);
    setFormMinStock(drug.minStock);
    setFormBatchRequest(drug.batchRequest || '10');
    setFormUnit(drug.unit || 'amp');
    setFormReceivedDate(drug.receivedDate || '');
    setFormReceivedQty(drug.receivedQty || 0);
    setFormExpDate(drug.expDate || '');
    setFormNote(drug.note || '');
    setFormBarcode(drug.barcode || '');
    setFormTmtCode(drug.tmtCode || '');
    setFormHospitalDrugCode(drug.hospitalDrugCode || '');
    setFormLotNumber(drug.lotNumber || '');
    setFormLots(Array.isArray(drug.lots) ? drug.lots : []);
    setShowAddModal(true);
  }, []);

  // Open Add Modal
  const handleOpenAdd = () => {
    if (!canEditStructure) return;
    setEditingDrug(null);
    setFormName('');
    setFormCategory(activeTab);
    setFormRemaining(10);
    setFormMinStock(5);
    setFormBatchRequest('10');
    setFormUnit('amp');
    setFormReceivedDate(getBangkokTodayIso());
    setFormReceivedQty(10);
    setFormExpDate('');
    setFormNote('');
    setFormBarcode('');
    setFormTmtCode('');
    setFormHospitalDrugCode('');
    setFormLotNumber('');
    setFormLots([]);
    setShowAddModal(true);
  };

  // Save Add / Edit
  const handleSaveDrugForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDrug && !canEditStructure) return;
    if (!formName.trim()) {
      setFormError('กรุณากรอกชื่อยา/สารน้ำ');
      return;
    }
    setFormError('');

    const cleanedName = sanitizeItemName(formName.trim());
    const normalizedExp = normalizeExpDateToIso(formExpDate) || formExpDate.trim();
    const cleanedLots: DrugLotBatch[] = formLots
      .filter((l) => l.lotNumber.trim() || l.expiryDate.trim() || l.quantity > 0)
      .map((l) => ({
        lotNumber: l.lotNumber.trim() || 'LOT-DEFAULT',
        expiryDate: normalizeExpDateToIso(l.expiryDate) || l.expiryDate.trim(),
        quantity: Math.max(0, Number(l.quantity) || 0),
        receivedDate: l.receivedDate || getBangkokTodayIso(),
      }));

    if (editingDrug) {
      const nextList = drugs.map((d) => {
        if (d.id === editingDrug.id) {
          const updatedBase: DrugItem = {
            ...d,
            name: canEditStructure ? cleanedName : d.name,
            category: canEditStructure ? formCategory : d.category,
            remaining: Number(formRemaining),
            minStock: canEditStructure ? Number(formMinStock) : d.minStock,
            batchRequest: canEditStructure ? formBatchRequest.trim() : d.batchRequest,
            unit: canEditStructure ? formUnit.trim() : d.unit,
            receivedDate: formReceivedDate,
            receivedQty: Number(formReceivedQty),
            expDate: normalizedExp,
            note: formNote.trim(),
            barcode: formBarcode.trim(),
            tmtCode: formTmtCode.trim() || undefined,
            hospitalDrugCode: formHospitalDrugCode.trim() || undefined,
            lotNumber: formLotNumber.trim() || undefined,
            lots: cleanedLots.length > 0 ? cleanedLots : undefined,
            batches: cleanedLots.length > 0 ? cleanedLots : undefined,
          };
          return cleanedLots.length > 0 ? recomputeDrugFromLots(updatedBase) : updatedBase;
        }
        return d;
      });
      updateDrugsList(nextList);
      showToast(`✓ แก้ไขข้อมูลยา "${canEditStructure ? cleanedName : editingDrug.name}" เรียบร้อยแล้ว`);
    } else {
      const baseDrug: DrugItem = {
        id: `drug_${Date.now()}`,
        name: cleanedName,
        category: formCategory,
        remaining: Number(formRemaining),
        minStock: Number(formMinStock),
        batchRequest: formBatchRequest.trim() || '10',
        unit: formUnit.trim() || 'amp',
        receivedDate: formReceivedDate,
        receivedQty: Number(formReceivedQty),
        expDate: normalizedExp,
        note: formNote.trim(),
        barcode: formBarcode.trim(),
        tmtCode: formTmtCode.trim() || undefined,
        hospitalDrugCode: formHospitalDrugCode.trim() || undefined,
        lotNumber: formLotNumber.trim() || undefined,
        lots: cleanedLots.length > 0 ? cleanedLots : undefined,
        batches: cleanedLots.length > 0 ? cleanedLots : undefined,
      };
      const newDrug = cleanedLots.length > 0 ? recomputeDrugFromLots(baseDrug) : baseDrug;
      updateDrugsList([...drugs, newDrug]);
      showToast(`✓ เพิ่มรายการยา "${cleanedName}" เรียบร้อยแล้ว`);
    }

    setShowAddModal(false);
  };

  // Requisition Workflow Helpers
  const handleCreateLowStockRequisition = async (submitNow: boolean) => {
    const lowDrugs = drugs.filter((d) => Number(d.remaining || 0) <= Number(d.minStock || 0));
    if (lowDrugs.length === 0) {
      showToast('ไม่มียาที่ต่ำกว่าเกณฑ์ Min Stock ในขณะนี้');
      return;
    }
    setIsReqBusy(true);
    try {
      const nowIso = new Date().toISOString();
      const newReq: RestockRequisition = {
        id: `REQ-${Date.now()}`,
        channelId: resolveWardId(activeChannelId),
        targetCategory: activeTab,
        requestedBy: _currentUser?.name || 'พยาบาลวิสัญญี',
        requestedById: _currentUser?.id,
        status: submitNow ? 'pending' : 'draft',
        notes: `ขอเบิกยาต่ำกว่า Min Stock (${lowDrugs.length} รายการ)`,
        items: lowDrugs.map((d, idx) => ({
          no: idx + 1,
          drugId: d.id,
          name: sanitizeItemName(d.name),
          neededQty: Math.max(1, Number(d.batchRequest || d.minStock || 5)),
          approvedQty: Math.max(1, Number(d.batchRequest || d.minStock || 5)),
          receivedQty: Math.max(1, Number(d.batchRequest || d.minStock || 5)),
          unit: d.unit || 'amp',
          reason: `คงเหลือ ${d.remaining} (Min: ${d.minStock})`,
        })),
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await saveRestockRequisitionWorkflow(newReq);
      showToast(submitNow ? `✓ ส่งใบเบิก ${newReq.id} รออนุมัติแล้ว` : `✓ บันทึกฉบับร่าง ${newReq.id} แล้ว`);
    } finally {
      setIsReqBusy(false);
    }
  };

  const handleTransitionReq = async (req: RestockRequisition, nextStatus: 'pending' | 'approved' | 'rejected') => {
    setIsReqBusy(true);
    try {
      const res = await transitionRestockRequisitionStatus({
        channelId: resolveWardId(activeChannelId),
        reqId: req.id,
        nextStatus,
        actor: _currentUser,
        rejectedReason: nextStatus === 'rejected' ? 'ไม่ผ่านเกณฑ์การอนุมัติคลังยา' : undefined,
      });
      if (!res.ok) {
        showToast(`⚠️ ${res.error || 'ไม่สามารถอัปเดตสถานะได้'}`);
      } else {
        showToast(`✓ อัปเดตใบเบิก ${req.id} เป็นสถานะ "${nextStatus}" เรียบร้อย`);
      }
    } finally {
      setIsReqBusy(false);
    }
  };

  const handleAtomicReceiveReq = async (req: RestockRequisition) => {
    setIsReqBusy(true);
    try {
      const res = await receiveRestockRequisitionTransaction({
        channelId: resolveWardId(activeChannelId),
        reqId: req.id,
        receivedItems: req.items,
        currentDrugs: drugs,
        actor: _currentUser,
      });
      if (!res.ok) {
        showToast(`⚠️ ${res.error || 'รับเข้าคลังไม่สำเร็จ'}`);
      } else {
        updateDrugsList(res.updatedDrugs);
        showToast(`✓ รับเข้าคลังใบเบิก ${req.id} และบันทึก Lot/Audit สำเร็จ`);
      }
    } finally {
      setIsReqBusy(false);
    }
  };

  // Confirm Delete
  const handleExecuteDelete = () => {
    if (!itemToDelete) return;
    const targetName = sanitizeItemName(itemToDelete.name);
    const nextList = drugs.filter((d) => d.id !== itemToDelete.id);
    updateDrugsList(nextList);
    setItemToDelete(null);
    if (detailItem?.id === itemToDelete.id) setDetailItem(null);
    showToast(`✓ ลบรายการยา "${targetName}" เรียบร้อยแล้ว`);
  };

  const pendingReqCount = requisitions.filter((r) => r.status === 'pending' || r.status === 'approved').length;

  const headerFilterDropdownNode = (
    <select
      aria-label="กรองหมวดหมู่ยา"
      value={drugFilter}
      onChange={(e) => setDrugFilter(e.target.value as UnifiedDrugFilter)}
      className="h-8 max-w-[140px] sm:max-w-[160px] px-2 rounded-xl bg-slate-100/90 dark:bg-[#282A2C] border border-slate-200 dark:border-white/10 text-slate-800 dark:text-[#E3E3E3] text-xs font-bold outline-none focus:border-blue-500 dark:focus:border-[#A8C7FA] cursor-pointer truncate"
    >
      <option value="all">ทั้งหมด ({filterCounts.all})</option>
      <option value="monthly">ประจำเดือน ({filterCounts.monthly})</option>
      <option value="quarterly">ความเสี่ยงสูง 3 เดือน ({filterCounts.quarterly})</option>
      <option value="adhoc">ยาฉุกเฉิน ({filterCounts.adhoc})</option>
      <option value="low">สต็อกต่ำ ({filterCounts.low})</option>
      <option value="expiring">ใกล้หมดอายุ ({filterCounts.expiring})</option>
      {filterCounts.expired > 0 && <option value="expired">หมดอายุ ({filterCounts.expired})</option>}
    </select>
  );

  const headerActionsNode = (
    <>
      <div
        role="tablist"
        aria-label="สัปดาห์ตรวจเช็กคลังยา"
        className="inline-flex items-center p-0.5 rounded-xl bg-slate-100 dark:bg-[#131314] border border-slate-200/80 dark:border-white/10 shrink-0"
      >
        {availableWeeks.map((wk) => (
          <button
            key={wk}
            type="button"
            role="tab"
            aria-selected={selectedWeek === wk}
            onClick={() => setSelectedWeek(wk)}
            className={`px-2 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer whitespace-nowrap tabular-nums ${
              selectedWeek === wk
                ? 'bg-white dark:bg-[#282A2C] text-blue-700 dark:text-[#A8C7FA] shadow-2xs'
                : 'text-slate-600 dark:text-[#C4C7C5] hover:text-slate-900 dark:hover:text-[#E3E3E3]'
            }`}
          >
            W{wk}
          </button>
        ))}
      </div>

      <input
        type="date"
        aria-label={`วันที่ตรวจเช็กสัปดาห์ที่ ${selectedWeek}`}
        value={weekDates?.[selectedWeek] || getDeviceTodayDateStr()}
        onChange={(e) => handleDateChange(selectedWeek, e.target.value)}
        className="h-8 px-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#282A2C] text-[11px] font-bold text-slate-800 dark:text-[#E3E3E3] focus:border-blue-500 dark:focus:border-[#A8C7FA] outline-none tabular-nums w-[118px] sm:w-[126px] shrink-0"
      />

      <div className="flex items-center gap-1.5 shrink-0">
        <span
          title={`ปกติ ${normalCount}/${totalCount} (${readinessPct}%)${defectiveCount > 0 ? ` · ชำรุด ${defectiveCount}` : ''}`}
          className={`px-2 h-8 rounded-xl border text-[11px] font-extrabold tabular-nums inline-flex items-center gap-1 whitespace-nowrap shrink-0 ${
            readinessPct === 100 && totalCount > 0
              ? 'bg-emerald-500/12 text-emerald-700 border-emerald-500/25 dark:text-[#81C995]'
              : defectiveCount > 0
              ? 'bg-rose-500/10 text-rose-700 border-rose-500/25 dark:text-[#F28B82]'
              : 'bg-slate-100 dark:bg-[#282A2C] text-slate-700 dark:text-[#E3E3E3] border-slate-200 dark:border-white/10'
          }`}
        >
          <span>{normalCount}/{totalCount}</span>
          {defectiveCount > 0 && <span className="text-rose-600 dark:text-[#F28B82]">· {defectiveCount}!</span>}
        </span>

        <button
          type="button"
          onClick={handleTogglePassAll}
          className={`h-8 px-2.5 rounded-xl font-bold text-xs transition flex items-center gap-1 cursor-pointer active:scale-95 whitespace-nowrap shrink-0 border ${
            areAllPassed
              ? 'bg-rose-500/12 hover:bg-rose-500/20 text-rose-700 dark:text-[#F28B82] border-rose-500/25 dark:border-rose-500/35'
              : 'bg-emerald-500/12 hover:bg-emerald-500/20 text-emerald-700 dark:text-[#81C995] border-emerald-500/25 dark:border-emerald-500/35'
          }`}
          title={areAllPassed ? `ยกเลิกการตรวจทั้งหมด (W${selectedWeek})` : `ตรวจผ่านทั้งหมด (W${selectedWeek})`}
        >
          {areAllPassed ? <X size={13} strokeWidth={2.5} /> : <Check size={13} strokeWidth={2.5} />}
          <span>{areAllPassed ? 'ยกเลิกตรวจ' : 'ตรวจผ่านทั้งหมด'}</span>
        </button>

        {onOpenPreview && (
          <button
            type="button"
            onClick={() => onOpenPreview(activeTab)}
            className="h-8 px-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-[#A8C7FA] dark:hover:bg-[#8FB8F8] text-white dark:text-[#131314] font-bold text-xs transition flex items-center gap-1 cursor-pointer active:scale-95 whitespace-nowrap shrink-0"
            title="บันทึกและพรีวิว PDF"
          >
            <FileText size={13} />
            <span>PDF</span>
          </button>
        )}

        <div className="relative shrink-0" ref={overflowRef}>
          <button
            type="button"
            onClick={() => setIsOverflowOpen((prev) => !prev)}
            aria-label="ตัวเลือกเพิ่มเติม"
            aria-expanded={isOverflowOpen}
            className="w-8 h-8 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#282A2C] hover:bg-slate-100 dark:hover:bg-[#333537] text-slate-600 dark:text-[#C4C7C5] flex items-center justify-center transition cursor-pointer active:scale-95"
            title="ตัวเลือกเพิ่มเติม"
          >
            <MoreVertical size={16} />
          </button>

          {isOverflowOpen && (
            <div className="absolute right-0 top-9 z-50 w-52 rounded-xl bg-white dark:bg-[#282A2C] border border-slate-200 dark:border-white/15 shadow-lg py-1 text-xs font-bold text-slate-800 dark:text-[#E3E3E3] animate-in fade-in duration-100">
              {canEditStructure && (
                <button
                  type="button"
                  onClick={() => {
                    setIsOverflowOpen(false);
                    setFormError('');
                    handleOpenAdd();
                  }}
                  className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-white/5 text-blue-700 dark:text-[#A8C7FA] cursor-pointer"
                >
                  <Plus size={14} />
                  <span>เพิ่มรายการยา</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setIsOverflowOpen(false);
                  setShowRequisitionsModal(true);
                }}
                className="w-full px-3 py-2 text-left flex items-center justify-between gap-2 hover:bg-slate-50 dark:hover:bg-white/5 text-amber-700 dark:text-[#FDD663] cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <ClipboardList size={14} />
                  <span>ระบบใบเบิกยา</span>
                </span>
                {pendingReqCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-[10px] tabular-nums">
                    {pendingReqCount}
                  </span>
                )}
              </button>

              {totalWeeksInMonth === 5 && (
                <button
                  type="button"
                  onClick={() => {
                    setIsOverflowOpen(false);
                    setPendingBulkAction('pass_5_weeks');
                  }}
                  className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer"
                >
                  <CheckCheck size={14} />
                  <span>ตรวจผ่าน 5 สัปดาห์</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setIsOverflowOpen(false);
                  setPendingBulkAction('clear_checks');
                }}
                className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer"
              >
                <Eraser size={14} />
                <span>ล้างค่า (W{selectedWeek})</span>
              </button>

              {onOpenBarcodeScan && (
                <button
                  type="button"
                  onClick={() => {
                    setIsOverflowOpen(false);
                    onOpenBarcodeScan();
                  }}
                  className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer"
                >
                  <QrCode size={14} />
                  <span>สแกนบาร์โค้ด</span>
                </button>
              )}

              {canDelete && (
                <button
                  type="button"
                  disabled={displayedDrugs.length === 0}
                  onClick={() => {
                    setIsOverflowOpen(false);
                    setPendingBulkAction('clear_all');
                  }}
                  className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-rose-50 dark:hover:bg-rose-500/15 text-rose-600 dark:text-[#F28B82] border-t border-slate-100 dark:border-white/10 mt-0.5 pt-2 disabled:opacity-40 cursor-pointer"
                >
                  <Trash2 size={14} />
                  <span>ลบรายการที่แสดงทั้งหมด</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </>
  );

  return (
    <div className="w-full pb-8 space-y-2.5 font-['TH_Sarabun_New','Sarabun',sans-serif]">
      {/* Portal Sub-category Dropdown & Week/Actions directly into the single App Top Bar */}
      {filterHost ? createPortal(headerFilterDropdownNode, filterHost) : null}
      {actionsHost ? createPortal(headerActionsNode, actionsHost) : null}

      {/* Toast Feedback Notification Banner */}
      {toastMsg && (
        <div className="fixed top-4 right-4 z-50 bg-emerald-600 text-white font-bold px-4 py-2 rounded-xl shadow-md text-xs flex items-center gap-2 border border-emerald-400">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Hidden photo picker for Desktop Detail Panel */}
      <input
        ref={detailPhotoInputRef}
        type="file"
        accept="image/*"
        onChange={handleDetailPhotoUpload}
        className="hidden"
      />

      {/* Responsive Split-Screen: 12-Col Master-Detail on Desktop (>= lg) */}
      <div className="flex flex-col lg:grid lg:grid-cols-12 lg:gap-4 lg:items-start gap-3">
        {/* RIGHT DEDICATED STICKY INSPECTOR PANEL (Desktop Minimalist Tonal, Synced with Checklist Inspector) */}
        <aside
          data-inspector-panel="true"
          className="hidden lg:block order-1 lg:order-2 lg:col-span-4 lg:sticky lg:top-[68px] min-w-0"
        >
          {activeSelectedDrug && (() => {
            const sel = activeSelectedDrug;
            const selExpInfo = getExpirationInfo(inspExpDate || sel.expDate);
            const selLowStock = Number(inspRemaining) <= Number(inspMinStock);
            const selIdx = displayedDrugs.findIndex((d) => d.id === sel.id);
            const selWeekStatus = getDrugWeekStatus(sel);
            const selIsOk = selWeekStatus === 'normal';
            const selIsBad = selWeekStatus === 'defective';
            const catLabel =
              sel.category === 'quarterly'
                ? 'ความเสี่ยงสูง (3 เดือน)'
                : sel.category === 'adhoc'
                ? 'ยาฉุกเฉิน'
                : 'ประจำเดือน';
            const structureLocked = !canEditStructure;

            return (
              <form
                key={sel.id}
                onSubmit={handleSaveInspectorDrugAll}
                className="inspector-tonal-panel rounded-2xl overflow-hidden font-sans bg-white border border-slate-200/80 border-l border-l-slate-200/80 shadow-[-8px_0_24px_-12px_rgba(0,0,0,0.08)] text-slate-800 dark:bg-[#1c1d20] dark:border-zinc-800/80 dark:border-l-zinc-800/80 dark:shadow-[-8px_0_24px_-12px_rgba(0,0,0,0.35)] dark:text-[#E3E3E3] lg:max-h-[calc(100vh-5.5rem)] flex flex-col animate-in fade-in slide-in-from-right-3 duration-150"
              >
                {/* Header Strip + Pin/Preview Mode Toggle */}
                <div className="inspector-tonal-header bg-slate-50/90 dark:bg-[#17181b] px-3.5 py-2.5 flex items-center justify-between gap-2 border-b border-slate-200/80 dark:border-zinc-800/80 shrink-0">
                  <div className="min-w-0 flex items-center gap-1.5">
                    <span className="text-xs font-extrabold tracking-tight text-slate-900 dark:text-white tabular-nums shrink-0">
                      #{selIdx >= 0 ? selIdx + 1 : 1}
                    </span>
                    <span className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400 truncate">
                      {catLabel}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        if (isInspectorLocked) {
                          setIsInspectorLocked(false);
                          setHoveredDrugId(sel.id);
                        } else {
                          setSelectedDrugId(sel.id);
                          setIsInspectorLocked(true);
                        }
                      }}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold inline-flex items-center gap-1 border transition-colors cursor-pointer whitespace-nowrap ${
                        isInspectorLocked
                          ? 'bg-blue-500/12 text-blue-700 border-blue-500/30 dark:bg-[#A8C7FA]/15 dark:text-[#A8C7FA] dark:border-[#A8C7FA]/35'
                          : 'bg-white text-slate-500 border-slate-200 hover:text-slate-800 dark:bg-[#24262a] dark:text-zinc-400 dark:border-zinc-700/80 dark:hover:text-zinc-200'
                      }`}
                      title={
                        isInspectorLocked
                          ? 'คลิกเพื่อปลดล็อกและพรีวิวตามเมาส์'
                          : 'คลิกการ์ดซ้ายหรือปุ่มนี้เพื่อล็อกรายการ'
                      }
                    >
                      <Pin size={10} className="shrink-0" />
                      <span>{isInspectorLocked ? 'ล็อกอยู่ · ปลดล็อก' : 'พรีวิวตามเมาส์'}</span>
                    </button>

                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold whitespace-nowrap shrink-0 border ${
                        selIsOk
                          ? 'bg-emerald-500/12 text-emerald-700 border-emerald-500/25 dark:bg-emerald-500/15 dark:text-[#81C995] dark:border-emerald-500/30'
                          : selIsBad
                          ? 'bg-rose-500/12 text-rose-700 border-rose-500/25 dark:bg-rose-500/15 dark:text-[#F28B82] dark:border-rose-500/30'
                          : 'bg-white text-slate-600 border-slate-200/80 dark:bg-[#24262a] dark:text-zinc-300 dark:border-zinc-700/80'
                      }`}
                    >
                      {selIsOk ? `ปกติ · W${selectedWeek}` : selIsBad ? `ชำรุด · W${selectedWeek}` : `รอตรวจ · W${selectedWeek}`}
                    </span>
                  </div>
                </div>

                {/* Scrollable Body (Top: Photo -> Middle: Core/Check -> Bottom: Metadata/FEFO) */}
                <div className="flex-1 overflow-y-auto p-3.5 space-y-3 min-h-0">
                  {inspSavedMsg && (
                    <div className="px-3 py-1.5 rounded-xl bg-emerald-500/12 border border-emerald-500/25 text-emerald-700 dark:text-[#81C995] text-xs font-bold animate-in fade-in duration-100">
                      {inspSavedMsg}
                    </div>
                  )}

                  {inspError && (
                    <div className="px-3 py-1.5 rounded-xl bg-rose-500/12 border border-rose-500/30 text-rose-700 dark:text-[#F28B82] text-xs font-bold flex items-center justify-between gap-2">
                      <span>{inspError}</span>
                      <button type="button" onClick={() => setInspError(null)} className="cursor-pointer">
                        <X size={13} className="pointer-events-none" />
                      </button>
                    </div>
                  )}

                  {/* 1. TOP: Large Photo Showcase + Photo Actions */}
                  <div className="space-y-2 pb-3 border-b border-slate-200/80 dark:border-zinc-800/80">
                    {inspImg ? (
                      <button
                        type="button"
                        onClick={() => onZoomImage?.(inspImg)}
                        className="w-full h-40 sm:h-44 rounded-xl overflow-hidden border border-slate-200 dark:border-zinc-800 cursor-pointer hover:opacity-95 bg-slate-50 dark:bg-[#141518] flex items-center justify-center"
                        title="คลิกเพื่อขยายรูปภาพ"
                      >
                        <img
                          src={inspImg}
                          alt={activeSelectedDrugClean}
                          className="w-full h-full object-contain pointer-events-none"
                          referrerPolicy="no-referrer"
                        />
                      </button>
                    ) : (
                      <div
                        onClick={() => detailPhotoInputRef.current?.click()}
                        className="w-full h-36 rounded-xl border border-dashed border-slate-300 dark:border-zinc-700 bg-slate-50/70 dark:bg-[#141518] flex flex-col items-center justify-center gap-1.5 text-slate-400 dark:text-zinc-500 cursor-pointer hover:border-blue-400 transition-colors"
                      >
                        <Package size={28} className="pointer-events-none opacity-70" />
                        <span className="text-[11px] font-semibold">คลิกเพื่ออัปโหลดรูปภาพยา / สารน้ำ</span>
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400">
                        รูปภาพอ้างอิงยา / บรรจุภัณฑ์
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isUploadingDetailPhoto}
                          onClick={() => detailPhotoInputRef.current?.click()}
                          className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 dark:bg-[#24262a] dark:hover:bg-zinc-800 dark:text-zinc-200 dark:border-zinc-700 font-bold text-[11px] flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <ImagePlus size={12} className="pointer-events-none" />
                          <span className="pointer-events-none">
                            {isUploadingDetailPhoto ? 'กำลังอัปโหลด...' : inspImg ? 'เปลี่ยนรูป' : 'อัปโหลดรูปใหม่'}
                          </span>
                        </button>
                        {inspImg && (
                          <button
                            type="button"
                            onClick={handleRemoveInspectorPhoto}
                            className="px-2.5 py-1 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-[#F28B82] border border-rose-500/25 font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 size={12} className="pointer-events-none" />
                            <span className="pointer-events-none">ลบรูป</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Admin Structure Lock Notice */}
                  {structureLocked && (
                    <div className="px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-700 dark:text-[#FDD663] text-[11px] font-semibold">
                      ผู้ดูแลระบบล็อกโครงสร้างหลัก — อัปเดตคงเหลือ วันหมดอายุ สเปก หมายเหตุ และรูปภาพได้ตามปกติ
                    </div>
                  )}

                  {/* 2. MIDDLE: Core Inspection & Action Block */}
                  <div className="space-y-2.5 text-xs pb-3 border-b border-slate-200/80 dark:border-zinc-800/80">
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <label className="text-slate-600 dark:text-zinc-300 font-bold">
                          ชื่อรายการยา / สารน้ำ <span className="text-rose-500">*</span>
                        </label>
                        <span
                          className={`text-[11px] font-bold ${
                            selExpInfo.status === 'expired'
                              ? 'text-rose-600 dark:text-[#F28B82]'
                              : selExpInfo.status === 'expiring' || selLowStock
                              ? 'text-amber-600 dark:text-[#FDD663]'
                              : 'text-emerald-600 dark:text-[#81C995]'
                          }`}
                        >
                          {selExpInfo.status === 'expired'
                            ? 'หมดอายุ'
                            : selExpInfo.status === 'expiring'
                            ? selExpInfo.text
                            : selLowStock
                            ? 'สต็อกต่ำกว่าเกณฑ์'
                            : 'พร้อมใช้'}
                        </span>
                      </div>
                      <input
                        type="text"
                        value={inspName}
                        disabled={structureLocked}
                        onChange={(e) => setInspName(e.target.value)}
                        placeholder="ชื่อยา / สารน้ำ..."
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50/70 dark:bg-[#24262a] text-slate-900 dark:text-white outline-none focus:border-blue-500 font-bold disabled:opacity-60 disabled:cursor-not-allowed"
                        required
                      />
                    </div>

                    {/* Stock Qty Quick Stepper */}
                    <div className="flex items-center justify-between gap-2 pt-0.5 text-xs">
                      <span className="font-bold text-slate-600 dark:text-zinc-300">
                        คงเหลือในคลัง ({inspUnit || sel.unit || 'ชิ้น'})
                      </span>
                      <div className="inline-flex items-center gap-1.5 bg-slate-100 dark:bg-[#24262a] rounded-lg p-1 border border-slate-200/80 dark:border-zinc-700/80">
                        <button
                          type="button"
                          onClick={() => {
                            const next = Math.max(0, Number(inspRemaining || 0) - 1);
                            setInspRemaining(next);
                            handleDeltaQty(sel.id, -1);
                          }}
                          className="w-6 h-6 rounded bg-white hover:bg-slate-200 text-slate-800 border border-slate-200 dark:bg-[#1c1d20] dark:hover:bg-zinc-700 dark:text-zinc-100 dark:border-zinc-700 font-bold flex items-center justify-center cursor-pointer select-none"
                          title="ลดจำนวน 1"
                        >
                          <Minus size={12} className="pointer-events-none" />
                        </button>
                        <input
                          type="number"
                          min={0}
                          value={inspRemaining}
                          onChange={(e) => setInspRemaining(Math.max(0, Number(e.target.value) || 0))}
                          className="w-12 px-1 py-0.5 text-center bg-transparent tabular-nums font-bold text-slate-900 dark:text-white outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const next = Number(inspRemaining || 0) + 1;
                            setInspRemaining(next);
                            handleDeltaQty(sel.id, 1);
                          }}
                          className="w-6 h-6 rounded bg-white hover:bg-slate-200 text-slate-800 border border-slate-200 dark:bg-[#1c1d20] dark:hover:bg-zinc-700 dark:text-zinc-100 dark:border-zinc-700 font-bold flex items-center justify-center cursor-pointer select-none"
                          title="เพิ่มจำนวน 1"
                        >
                          <Plus size={12} className="pointer-events-none" />
                        </button>
                      </div>
                    </div>

                    {/* Main Pass / Defect Toggle Buttons */}
                    <div className="flex items-center gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={() => handleToggleDrugWeekStatus(sel, 'normal')}
                        className={`flex-1 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border transition-colors duration-100 cursor-pointer select-none touch-manipulation ${
                          selIsOk
                            ? 'bg-emerald-500/15 text-emerald-700 border-emerald-500/40 dark:bg-emerald-500/20 dark:text-[#81C995] dark:border-emerald-500/40'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-emerald-400 hover:text-emerald-700 dark:bg-[#24262a] dark:text-zinc-200 dark:border-zinc-700/80 dark:hover:border-emerald-500/60 dark:hover:text-[#81C995]'
                        }`}
                      >
                        <Check size={14} strokeWidth={2.5} className="pointer-events-none" />
                        <span className="pointer-events-none">ปกติ (W{selectedWeek})</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleDrugWeekStatus(sel, 'defective')}
                        className={`flex-1 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border transition-colors duration-100 cursor-pointer select-none touch-manipulation ${
                          selIsBad
                            ? 'bg-rose-500/15 text-rose-700 border-rose-500/40 dark:bg-rose-500/20 dark:text-[#F28B82] dark:border-rose-500/40'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-rose-400 hover:text-rose-700 dark:bg-[#24262a] dark:text-zinc-200 dark:border-zinc-700/80 dark:hover:border-rose-500/60 dark:hover:text-[#F28B82]'
                        }`}
                      >
                        <X size={14} strokeWidth={2.5} className="pointer-events-none" />
                        <span className="pointer-events-none">ชำรุด</span>
                      </button>
                    </div>

                    {/* Inline EXP Quick Editor */}
                    <div className="space-y-1.5 pt-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-600 dark:text-zinc-300 font-bold">วันหมดอายุ (EXP)</span>
                        {inspExpDate && inspExpDate !== '-' && (
                          <span className="text-[11px] text-rose-600 dark:text-[#F28B82] font-bold tabular-nums">
                            {normalizeExpDateToIso(inspExpDate)
                              ? formatDisplayDmy(normalizeExpDateToIso(inspExpDate))
                              : inspExpDate}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <MinimalExpiryDatePicker
                          resetKey={sel.id}
                          value={normalizeExpDateToIso(inspExpDate)}
                          onChange={(val) => setInspExpDate(val)}
                          onClear={handleClearInspectorExpInline}
                          hideInlineClear={true}
                          compact={true}
                          showQuickPresets={false}
                          placeholder="เลือกวันหมดอายุ"
                          className="flex-1 min-w-0"
                        />
                        <button
                          type="button"
                          onClick={handleClearInspectorExpInline}
                          className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 hover:bg-rose-500/10 text-slate-600 hover:text-rose-600 dark:bg-[#24262a] dark:text-zinc-300 dark:hover:text-[#F28B82] font-bold text-[11px] shrink-0 cursor-pointer whitespace-nowrap"
                          title="ล้างวันที่หมดอายุ"
                        >
                          ล้าง
                        </button>
                        <button
                          type="button"
                          onClick={handleSaveInspectorExpInline}
                          className="h-8 px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-[#A8C7FA] dark:hover:bg-[#8FB8F8] text-white dark:text-[#131314] font-bold text-[11px] shrink-0 cursor-pointer whitespace-nowrap"
                          title="บันทึกวันหมดอายุ"
                        >
                          บันทึก
                        </button>
                      </div>
                    </div>

                    {/* Note Input */}
                    <div>
                      <label className="block text-slate-600 dark:text-zinc-300 font-bold mb-1">
                        หมายเหตุ / ตำแหน่งจัดเก็บ
                      </label>
                      <input
                        type="text"
                        value={inspNote}
                        onChange={(e) => setInspNote(e.target.value)}
                        placeholder="เช่น เก็บตู้เย็น 2-8°C หรืออาการชำรุด..."
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50/70 dark:bg-[#24262a] text-slate-900 dark:text-white outline-none focus:border-blue-500"
                      />
                    </div>
                  </div>

                  {/* 3. BOTTOM: Category, Min Stock, Unit & FEFO Lots */}
                  <div className="space-y-2.5 text-xs">
                    <div>
                      <label className="block text-slate-600 dark:text-zinc-300 font-bold mb-1">
                        หมวดหมู่ยา
                      </label>
                      <select
                        value={inspCategory}
                        disabled={structureLocked}
                        onChange={(e) => setInspCategory(e.target.value as DrugCategory)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50/70 dark:bg-[#24262a] text-slate-900 dark:text-white outline-none focus:border-blue-500 font-bold disabled:opacity-60 disabled:cursor-not-allowed"
                      >
                        <option value="monthly">ประจำเดือน (Monthly)</option>
                        <option value="quarterly">ความเสี่ยงสูง 3 เดือน (Quarterly)</option>
                        <option value="adhoc">ยาฉุกเฉิน (Ad-hoc)</option>
                      </select>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="block text-slate-600 dark:text-zinc-300 font-bold mb-1">
                          Min Stock
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={inspMinStock}
                          disabled={structureLocked}
                          onChange={(e) => setInspMinStock(Math.max(0, Number(e.target.value) || 0))}
                          className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50/70 dark:bg-[#24262a] text-slate-900 dark:text-white outline-none focus:border-blue-500 font-bold tabular-nums disabled:opacity-60 disabled:cursor-not-allowed"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-600 dark:text-zinc-300 font-bold mb-1">
                          หน่วยนับ
                        </label>
                        <input
                          type="text"
                          value={inspUnit}
                          disabled={structureLocked}
                          onChange={(e) => setInspUnit(e.target.value)}
                          placeholder="amp"
                          className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50/70 dark:bg-[#24262a] text-slate-900 dark:text-white outline-none focus:border-blue-500 font-bold disabled:opacity-60 disabled:cursor-not-allowed"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-600 dark:text-zinc-300 font-bold mb-1">
                          จำนวนเบิกชุด
                        </label>
                        <input
                          type="text"
                          value={inspBatchRequest}
                          disabled={structureLocked}
                          onChange={(e) => setInspBatchRequest(e.target.value)}
                          placeholder="10"
                          className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50/70 dark:bg-[#24262a] text-slate-900 dark:text-white outline-none focus:border-blue-500 font-bold tabular-nums disabled:opacity-60 disabled:cursor-not-allowed"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-slate-600 dark:text-zinc-300 font-bold mb-1">
                        สเปก / ความเข้มข้น
                      </label>
                      <input
                        type="text"
                        value={inspSpec}
                        onChange={(e) => setInspSpec(e.target.value)}
                        placeholder="เช่น 1 mg/ml, 50 mg/5ml"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50/70 dark:bg-[#24262a] text-slate-900 dark:text-white outline-none focus:border-blue-500"
                      />
                    </div>

                    {/* Lots FEFO (if multi-lot) */}
                    {sel.lots && sel.lots.length > 0 && (
                      <div className="space-y-1.5 pt-2 border-t border-slate-200/80 dark:border-zinc-800/80">
                        <span className="block font-bold text-slate-700 dark:text-zinc-200">
                          Lot / Batch (FEFO {sel.lots.length} ล็อต)
                        </span>
                        <div className="space-y-1 max-h-32 overflow-y-auto pr-0.5">
                          {sel.lots.map((l, lIdx) => (
                            <div
                              key={lIdx}
                              className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-slate-50/80 dark:bg-[#24262a] border border-slate-200/80 dark:border-zinc-700/80 text-[11px] tabular-nums"
                            >
                              <span className="font-mono font-bold text-slate-800 dark:text-zinc-100 truncate">
                                {l.lotNumber}
                              </span>
                              <span className="text-slate-500 dark:text-zinc-400 shrink-0">
                                EXP {formatAnyExpDisplayBE(l.expiryDate) || l.expiryDate || '-'}
                              </span>
                              <span className="font-bold text-blue-600 dark:text-[#A8C7FA] shrink-0">
                                {l.quantity} {sel.unit || ''}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Sticky Tonal Action Footer: Delete + Save Changes */}
                <div className="inspector-tonal-footer px-3.5 py-2.5 bg-slate-50/90 dark:bg-[#18191c] border-t border-slate-200/80 dark:border-zinc-800/80 flex items-center justify-between gap-2 shrink-0">
                  {canDelete ? (
                    inspConfirmDelete ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setInspConfirmDelete(false);
                            setItemToDelete(sel);
                          }}
                          className="px-2.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs cursor-pointer"
                        >
                          ยืนยันลบ
                        </button>
                        <button
                          type="button"
                          onClick={() => setInspConfirmDelete(false)}
                          className="px-2 py-2 rounded-xl bg-slate-200 dark:bg-zinc-700 text-slate-700 dark:text-zinc-200 font-bold text-xs cursor-pointer"
                        >
                          ยกเลิก
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setInspConfirmDelete(true)}
                        className="px-3 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-[#F28B82] border border-rose-500/25 font-bold text-xs flex items-center gap-1.5 cursor-pointer shrink-0"
                        title="ลบรายการนี้"
                      >
                        <Trash2 size={14} className="pointer-events-none" />
                        <span className="pointer-events-none">ลบรายการนี้</span>
                      </button>
                    )
                  ) : (
                    <span />
                  )}

                  <button
                    type="submit"
                    className="flex-1 py-2 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-xs cursor-pointer"
                  >
                    <Save size={14} className="pointer-events-none" />
                    <span className="pointer-events-none">บันทึกการเปลี่ยนแปลง</span>
                  </button>
                </div>
              </form>
            );
          })()}
        </aside>

        {/* LEFT MAIN CARDS GRID (Desktop 1..3 cols on bg-slate-50/70) / BOTTOM LIST (Mobile) */}
        <section className="order-2 lg:order-1 lg:col-span-8 min-w-0 bg-slate-50/70 dark:bg-[#131314] rounded-2xl p-2 sm:p-3 border border-slate-200/80 dark:border-white/10">
          {/* Card-Style Category Check Selector (หมวดหมู่ตรวจเช็กยาแบบการ์ด) */}
          <div className="space-y-1.5 mb-3">
            <div className="flex items-center justify-between px-1">
              <span className="text-[11px] font-bold text-slate-500 dark:text-[#8E918F] uppercase tracking-wider flex items-center gap-1.5">
                <span>หมวดหมู่ตรวจเช็กยา</span>
                <span className="px-1.5 py-0.2 rounded-md bg-slate-200 dark:bg-[#282A2C] text-[10px] font-bold">
                  {filterCounts.all} รายการ
                </span>
              </span>
              <span className="text-[11px] font-semibold text-slate-400 dark:text-[#8E918F] tabular-nums">
                แตะการ์ดเพื่อตรวจทีละหมวด
              </span>
            </div>

            <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none snap-x">
              {[
                { key: 'all' as const, label: 'ทั้งหมด', count: filterCounts.all, icon: '💊', variant: 'default' },
                { key: 'monthly' as const, label: 'ประจำเดือน', count: filterCounts.monthly, icon: '📅', variant: 'default' },
                { key: 'quarterly' as const, label: 'ความเสี่ยงสูง 3 เดือน', count: filterCounts.quarterly, icon: '🚨', variant: 'warning' },
                { key: 'adhoc' as const, label: 'ยาฉุกเฉิน', count: filterCounts.adhoc, icon: '⚡', variant: 'default' },
                { key: 'low' as const, label: 'สต็อกต่ำ', count: filterCounts.low, icon: '📉', variant: 'danger' },
                { key: 'expiring' as const, label: 'ใกล้หมดอายุ', count: filterCounts.expiring, icon: '⏳', variant: 'warning' },
                ...(filterCounts.expired > 0 ? [{ key: 'expired' as const, label: 'หมดอายุ', count: filterCounts.expired, icon: '🛑', variant: 'danger' }] : []),
              ].map((cat) => {
                const isSelected = drugFilter === cat.key;
                return (
                  <button
                    key={cat.key}
                    type="button"
                    onClick={() => setDrugFilter(cat.key)}
                    className={`snap-start shrink-0 min-w-[125px] sm:min-w-[145px] p-2.5 rounded-xl border text-left transition-colors duration-150 cursor-pointer active:scale-95 flex flex-col justify-between gap-1.5 ${
                      isSelected
                        ? 'bg-blue-600 text-white border-blue-600 shadow-md ring-2 ring-blue-400/40'
                        : cat.variant === 'danger' && cat.count > 0
                        ? 'bg-rose-50/70 dark:bg-rose-950/20 border-rose-200 dark:border-rose-800/40 text-slate-800 dark:text-[#E3E3E3] hover:border-blue-400'
                        : cat.variant === 'warning' && cat.count > 0
                        ? 'bg-amber-50/70 dark:bg-amber-950/20 border-amber-200 dark:border-amber-800/40 text-slate-800 dark:text-[#E3E3E3] hover:border-blue-400'
                        : 'bg-white dark:bg-[#1E1F20] border-slate-200 dark:border-white/10 text-slate-800 dark:text-[#E3E3E3] hover:border-blue-400'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 w-full">
                      <span className={`text-xs font-bold truncate flex items-center gap-1 ${isSelected ? 'text-white' : ''}`}>
                        <span>{cat.icon}</span>
                        <span>{cat.label}</span>
                      </span>
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded-md font-extrabold tabular-nums whitespace-nowrap shrink-0 ${
                          isSelected
                            ? 'bg-white/20 text-white'
                            : cat.variant === 'danger' && cat.count > 0
                            ? 'bg-rose-500/15 text-rose-700 dark:text-[#F28B82]'
                            : cat.variant === 'warning' && cat.count > 0
                            ? 'bg-amber-500/15 text-amber-700 dark:text-[#FDD663]'
                            : 'bg-slate-100 dark:bg-[#282A2C] text-slate-600 dark:text-[#C4C7C5]'
                        }`}
                      >
                        {cat.count}
                      </span>
                    </div>
                    <div className="w-full flex items-center justify-between text-[10px] opacity-80 tabular-nums">
                      <span>{isSelected ? 'กำลังดูหมวดนี้' : 'แตะเพื่อเลือก'}</span>
                      <span>{cat.count} รายการ</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {displayedDrugs.length === 0 ? (
            <div className="p-8 text-center bg-white dark:bg-[#1E1F20] rounded-2xl border border-dashed border-slate-200 dark:border-white/10 text-slate-400 dark:text-[#8E918F] text-xs md:text-sm">
              ไม่พบรายการยาที่ตรงกับเงื่อนไขการค้นหา
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5 items-start">
              {displayedDrugs.map((item, idx) => {
                const expInfo = getExpirationInfo(item.expDate);
                const isLowStock = Number(item.remaining) <= Number(item.minStock);
                const isExpired = expInfo.status === 'expired';
                const isExpiringSoon = expInfo.status === 'expiring';
                const isCurrentYear = isExpCurrentYear(item.expDate);
                const weekStatus = getDrugWeekStatus(item);

                return (
                  <DrugItemCard
                    key={item.id}
                    item={item}
                    index={idx}
                    isExpired={isExpired}
                    isExpiringSoon={isExpiringSoon}
                    isLowStock={isLowStock}
                    isCurrentYear={isCurrentYear}
                    isSelected={activeSelectedDrug?.id === item.id}
                    weekStatus={weekStatus}
                    isEditingExp={editingExpDrugId === item.id}
                    isMenuOpen={openItemMenuId === item.id}
                    onToggleExpEditor={(id) => {
                      if (id) handleSelectDrugCard(id, true);
                      setEditingExpDrugId(id);
                    }}
                    onUpdateExp={handleUpdateDrugExp}
                    onToggleMenu={(id) => setOpenItemMenuId(id)}
                    onSelectDetail={(d) => {
                      handleSelectDrugCard(d.id);
                      handleToggleDrugWeekStatus(d, 'normal');
                    }}
                    onOpenMobileDetail={(d) => {
                      handleSelectDrugCard(d.id);
                      setDetailItem(d);
                    }}
                    onSelectCardOnly={(d) => handleSelectDrugCard(d.id)}
                    onHover={() => {
                      if (!isInspectorLocked) {
                        setHoveredDrugId(item.id);
                      }
                    }}
                    onDeltaQty={handleDeltaQty}
                    onEdit={handleOpenEdit}
                    onDelete={setItemToDelete}
                    onZoomImage={onZoomImage}
                    canDelete={canDelete}
                  />
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Quick Detail Pop-up Modal (Mobile & Tablet) */}
      {syncedDetailItem && (() => {
        const modalStatus = getDrugWeekStatus(syncedDetailItem);
        const modalIsOk = modalStatus === 'normal';
        const modalIsBad = modalStatus === 'defective';
        const modalExpIso = normalizeExpDateToIso(syncedDetailItem.expDate || syncedDetailItem.exp);
        return (
          <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3 sm:p-4 animate-in fade-in" onClick={() => setDetailItem(null)}>
            <div
              className="bg-white dark:bg-[#1E1F20] text-slate-900 dark:text-[#E3E3E3] rounded-3xl max-w-lg w-full p-5 sm:p-6 shadow-2xl border border-slate-200 dark:border-white/10 space-y-4 max-h-[90vh] overflow-y-auto relative font-sans"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3 border-b border-slate-100 dark:border-white/10 pb-3">
                <div>
                  <span className="text-[10px] font-bold text-blue-600 dark:text-[#A8C7FA] uppercase tracking-wider">
                    รายละเอียดข้อมูลยาและสารน้ำ
                  </span>
                  <h3 className="text-base font-bold text-slate-900 dark:text-[#E3E3E3] mt-0.5">
                    {sanitizeItemName(syncedDetailItem.name)}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setDetailItem(null)}
                  className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-[#E3E3E3] transition cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* True Toggle Status Buttons on Mobile Modal */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleToggleDrugWeekStatus(syncedDetailItem, 'normal')}
                  className={`flex-1 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border transition-colors duration-100 cursor-pointer select-none touch-manipulation ${
                    modalIsOk
                      ? 'bg-emerald-500/15 text-emerald-700 border-emerald-500/40 dark:text-[#81C995]'
                      : 'bg-slate-50 dark:bg-[#282A2C] text-slate-700 dark:text-[#C4C7C5] border-slate-200 dark:border-white/10'
                  }`}
                >
                  <Check size={14} strokeWidth={2.5} className="pointer-events-none" />
                  <span className="pointer-events-none">ปกติ (W{selectedWeek})</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleDrugWeekStatus(syncedDetailItem, 'defective')}
                  className={`flex-1 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border transition-colors duration-100 cursor-pointer select-none touch-manipulation ${
                    modalIsBad
                      ? 'bg-rose-500/15 text-rose-700 border-rose-500/40 dark:text-[#F28B82]'
                      : 'bg-slate-50 dark:bg-[#282A2C] text-slate-700 dark:text-[#C4C7C5] border-slate-200 dark:border-white/10'
                  }`}
                >
                  <X size={14} strokeWidth={2.5} className="pointer-events-none" />
                  <span className="pointer-events-none">ชำรุด</span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-2xl bg-slate-50 dark:bg-[#131314] border border-slate-200 dark:border-white/10 flex items-center justify-between gap-2">
                  <div>
                    <span className="text-slate-500 dark:text-[#8E918F] block font-medium">คงเหลือ</span>
                    <span className="text-lg font-black text-blue-600 dark:text-[#A8C7FA] tabular-nums">
                      {syncedDetailItem.remaining} {syncedDetailItem.unit || ''}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleDeltaQty(syncedDetailItem.id, -1)}
                      className="w-7 h-7 rounded-lg bg-white dark:bg-[#282A2C] border border-slate-200 dark:border-white/10 flex items-center justify-center font-bold cursor-pointer"
                    >
                      -
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeltaQty(syncedDetailItem.id, 1)}
                      className="w-7 h-7 rounded-lg bg-white dark:bg-[#282A2C] border border-slate-200 dark:border-white/10 flex items-center justify-center font-bold cursor-pointer"
                    >
                      +
                    </button>
                  </div>
                </div>
                <div className="p-3 rounded-2xl bg-slate-50 dark:bg-[#131314] border border-slate-200 dark:border-white/10">
                  <span className="text-slate-500 dark:text-[#8E918F] block font-medium">ยอดขั้นต่ำ (Min Stock)</span>
                  <span className="text-lg font-black text-slate-700 dark:text-[#E3E3E3] tabular-nums">{syncedDetailItem.minStock} {syncedDetailItem.unit || ''}</span>
                </div>
              </div>

              <div className="space-y-1 text-xs">
                <span className="block font-bold text-slate-700 dark:text-[#C4C7C5]">วันหมดอายุ (EXP)</span>
                <MinimalExpiryDatePicker
                  resetKey={syncedDetailItem.id}
                  value={modalExpIso}
                  onChange={(val) => handleUpdateDrugExp(syncedDetailItem.id, val)}
                  onClear={() => handleUpdateDrugExp(syncedDetailItem.id, '')}
                  compact={true}
                  showQuickPresets={false}
                />
              </div>

              {syncedDetailItem.lots && syncedDetailItem.lots.length > 0 && (
                <div className="p-3 rounded-2xl bg-blue-50/70 dark:bg-[#282A2C] border border-blue-200 dark:border-white/10 space-y-1.5 text-xs">
                  <div className="font-bold text-blue-900 dark:text-[#A8C7FA]">รายการ Lot / Batch (FEFO)</div>
                  <div className="space-y-1">
                    {syncedDetailItem.lots.map((l, lIdx) => (
                      <div key={lIdx} className="flex items-center justify-between bg-white dark:bg-[#131314] px-2.5 py-1.5 rounded-xl border border-blue-100 dark:border-white/10 text-[11px]">
                        <span className="font-mono font-bold text-slate-800 dark:text-[#E3E3E3]">{l.lotNumber}</span>
                        <span className="text-slate-600 dark:text-[#8E918F] tabular-nums">
                          EXP: {normalizeExpDateToIso(l.expiryDate) ? formatDisplayDmy(l.expiryDate) : l.expiryDate || '-'}
                        </span>
                        <span className="font-bold text-blue-700 dark:text-[#A8C7FA] tabular-nums">{l.quantity} {syncedDetailItem.unit || ''}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {syncedDetailItem.note && (
                <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/25 text-xs text-amber-900 dark:text-[#FDD663]">
                  <b>หมายเหตุ:</b> {syncedDetailItem.note}
                </div>
              )}

              <div className="pt-2 flex justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const target = syncedDetailItem;
                    setDetailItem(null);
                    handleOpenEdit(target);
                  }}
                  className="px-4 py-2 rounded-xl bg-blue-50 dark:bg-[#A8C7FA]/15 text-blue-700 dark:text-[#A8C7FA] font-bold text-xs transition cursor-pointer"
                >
                  แก้ไขทั้งหมด
                </button>
                <button
                  type="button"
                  onClick={() => setDetailItem(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#282A2C] dark:hover:bg-[#333537] text-slate-700 dark:text-[#E3E3E3] font-bold text-xs transition cursor-pointer"
                >
                  ปิด
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Add / Edit Drug Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3 sm:p-4 animate-in fade-in">
          <div className="bg-white dark:bg-[#1E1F20] text-slate-900 dark:text-[#E3E3E3] rounded-3xl max-w-lg w-full p-5 sm:p-6 shadow-2xl border border-slate-200 dark:border-white/10 space-y-4 max-h-[90vh] overflow-y-auto relative font-sans">
            <div className="flex justify-between items-center pb-2.5 border-b border-slate-100 dark:border-white/10">
              <h3 className="text-base font-bold text-slate-900 dark:text-[#E3E3E3] flex items-center gap-2">
                <Package className="w-5 h-5 text-blue-600 dark:text-[#A8C7FA]" />
                <span>{editingDrug ? 'แก้ไขรายการยา/สารน้ำ' : 'เพิ่มรายการยา/สารน้ำใหม่'}</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-[#E3E3E3] transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveDrugForm} className="space-y-3 text-xs">
              {formError && (
                <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-[#F28B82] font-bold text-xs">
                  {formError}
                </div>
              )}
              {!canEditStructure && editingDrug && (
                <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-[#FDD663] font-semibold text-[11px]">
                  ล็อกโครงสร้างชื่อยา/หน่วยนับโดย Admin — สามารถอัปเดตจำนวนคงเหลือ, วันหมดอายุ (EXP) และ Lot ได้ตามปกติ
                </div>
              )}
              <div>
                <label className="block text-slate-700 dark:text-[#C4C7C5] font-bold mb-1">ชื่อยา / สารน้ำ <span className="text-rose-500">*</span></label>
                <input
                  type="text"
                  value={formName}
                  disabled={!canEditStructure && Boolean(editingDrug)}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="เช่น Atropine 0.6 mg/ml"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#282A2C] text-slate-900 dark:text-[#E3E3E3] outline-none focus:border-blue-500 dark:focus:border-[#A8C7FA] disabled:opacity-60 disabled:cursor-not-allowed"
                  required
                />
              </div>

              <div>
                <label className="block text-slate-700 dark:text-[#C4C7C5] font-bold mb-1">หมวดหมู่ยา</label>
                <select
                  value={formCategory}
                  disabled={!canEditStructure && Boolean(editingDrug)}
                  onChange={(e) => setFormCategory(e.target.value as DrugCategory)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#282A2C] text-slate-900 dark:text-[#E3E3E3] outline-none focus:border-blue-500 dark:focus:border-[#A8C7FA] disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  <option value="monthly">💊 ยาและสารน้ำประจำเดือน</option>
                  <option value="quarterly">🚨 ยาความเสี่ยงสูง/กู้ชีพ (3 เดือน)</option>
                  <option value="adhoc">📦 ยาฉุกเฉินเฉพาะกิจ (ครั้งคราว)</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-slate-700 dark:text-[#C4C7C5] font-bold mb-1">จำนวนคงเหลือ</label>
                  <input
                    type="number"
                    value={formRemaining}
                    onChange={(e) => setFormRemaining(Number(e.target.value))}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#282A2C] text-slate-900 dark:text-[#E3E3E3] outline-none focus:border-blue-500 dark:focus:border-[#A8C7FA]"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 dark:text-[#C4C7C5] font-bold mb-1">ยอดขั้นต่ำ (Min)</label>
                  <input
                    type="number"
                    value={formMinStock}
                    disabled={!canEditStructure && Boolean(editingDrug)}
                    onChange={(e) => setFormMinStock(Number(e.target.value))}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#282A2C] text-slate-900 dark:text-[#E3E3E3] outline-none focus:border-blue-500 dark:focus:border-[#A8C7FA] disabled:opacity-60 disabled:cursor-not-allowed"
                  />
                </div>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-slate-700 dark:text-[#C4C7C5] font-bold mb-1">หน่วยนับ</label>
                  <input
                    type="text"
                    value={formUnit}
                    disabled={!canEditStructure && Boolean(editingDrug)}
                    onChange={(e) => setFormUnit(e.target.value)}
                    placeholder="เช่น amp, vial, bottle"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#282A2C] text-slate-900 dark:text-[#E3E3E3] outline-none focus:border-blue-500 dark:focus:border-[#A8C7FA] disabled:opacity-60 disabled:cursor-not-allowed"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 dark:text-[#C4C7C5] font-bold mb-1">วันหมดอายุ (EXP)</label>
                  <MinimalExpiryDatePicker
                    value={normalizeExpDateToIso(formExpDate)}
                    onChange={setFormExpDate}
                    onClear={() => setFormExpDate('')}
                    showQuickPresets={true}
                  />
                </div>
              </div>

              {/* Standard Drug Codes & Lot */}
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-slate-700 dark:text-[#C4C7C5] font-bold mb-1">รหัส TMT</label>
                  <input
                    type="text"
                    value={formTmtCode}
                    onChange={(e) => setFormTmtCode(e.target.value)}
                    placeholder="TMT-..."
                    className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#282A2C] text-slate-900 dark:text-[#E3E3E3] outline-none focus:border-blue-500 dark:focus:border-[#A8C7FA] font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 dark:text-[#C4C7C5] font-bold mb-1">รหัส HIS</label>
                  <input
                    type="text"
                    value={formHospitalDrugCode}
                    onChange={(e) => setFormHospitalDrugCode(e.target.value)}
                    placeholder="HOS-..."
                    className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#282A2C] text-slate-900 dark:text-[#E3E3E3] outline-none focus:border-blue-500 dark:focus:border-[#A8C7FA] font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 dark:text-[#C4C7C5] font-bold mb-1">Lot ปัจจุบัน</label>
                  <input
                    type="text"
                    value={formLotNumber}
                    onChange={(e) => setFormLotNumber(e.target.value)}
                    placeholder="LOT-..."
                    className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#282A2C] text-slate-900 dark:text-[#E3E3E3] outline-none focus:border-blue-500 dark:focus:border-[#A8C7FA] font-mono"
                  />
                </div>
              </div>

              {/* Multi-Lot / Batch FEFO Section */}
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-[#131314] border border-slate-200 dark:border-white/10 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-700 dark:text-[#E3E3E3]">จัดการหลาย Lot (FEFO หมดอายุก่อนตัดก่อน)</span>
                  <button
                    type="button"
                    onClick={() =>
                      setFormLots((prev) => [
                        ...prev,
                        { lotNumber: '', expiryDate: formExpDate || '', quantity: 0, receivedDate: getBangkokTodayIso() },
                      ])
                    }
                    className="px-2 py-1 rounded-lg bg-blue-50 dark:bg-[#A8C7FA]/15 text-blue-700 dark:text-[#A8C7FA] border border-blue-200 dark:border-[#A8C7FA]/30 font-bold text-[11px] cursor-pointer"
                  >
                    + เพิ่ม Lot
                  </button>
                </div>
                {formLots.length === 0 ? (
                  <p className="text-[11px] text-slate-400 dark:text-[#8E918F]">ยังไม่มี Lot ย่อย (ระบบจะใช้ยอดคงเหลือและ EXP หลักด้านบน)</p>
                ) : (
                  <div className="space-y-1.5">
                    {formLots.map((lot, lIdx) => (
                      <div key={lIdx} className="grid grid-cols-12 gap-1.5 items-center">
                        <input
                          type="text"
                          value={lot.lotNumber}
                          onChange={(e) =>
                            setFormLots((prev) => prev.map((it, i) => (i === lIdx ? { ...it, lotNumber: e.target.value } : it)))
                          }
                          placeholder="Lot No."
                          className="col-span-4 px-2 py-1 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#282A2C] text-slate-900 dark:text-[#E3E3E3] font-mono text-[11px]"
                        />
                        <MinimalExpiryDatePicker
                          value={normalizeExpDateToIso(lot.expiryDate)}
                          onChange={(val) =>
                            setFormLots((prev) => prev.map((it, i) => (i === lIdx ? { ...it, expiryDate: val } : it)))
                          }
                          compact={true}
                          showQuickPresets={false}
                          placeholder="วันหมดอายุ"
                          className="col-span-5"
                        />
                        <input
                          type="number"
                          min={0}
                          value={lot.quantity}
                          onChange={(e) =>
                            setFormLots((prev) => prev.map((it, i) => (i === lIdx ? { ...it, quantity: Number(e.target.value) } : it)))
                          }
                          placeholder="จำนวน"
                          className="col-span-2 px-2 py-1 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#282A2C] text-slate-900 dark:text-[#E3E3E3] text-[11px]"
                        />
                        <button
                          type="button"
                          onClick={() => setFormLots((prev) => prev.filter((_, i) => i !== lIdx))}
                          className="col-span-1 text-rose-500 dark:text-[#F28B82] hover:text-rose-700 font-bold text-center cursor-pointer"
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-slate-700 dark:text-[#C4C7C5] font-bold mb-1">หมายเหตุเพิ่มเติม</label>
                <input
                  type="text"
                  value={formNote}
                  onChange={(e) => setFormNote(e.target.value)}
                  placeholder="เช่น เก็บในตู้เย็น 2-8°C"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#282A2C] text-slate-900 dark:text-[#E3E3E3] outline-none focus:border-blue-500 dark:focus:border-[#A8C7FA]"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-100 dark:border-white/10">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#282A2C] dark:hover:bg-[#333537] text-slate-700 dark:text-[#E3E3E3] font-bold transition cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-[#A8C7FA] dark:hover:bg-[#8FB8F8] text-white dark:text-[#131314] font-bold transition shadow-xs cursor-pointer"
                >
                  บันทึกรายการ
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {itemToDelete && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-white dark:bg-[#1E1F20] text-slate-900 dark:text-[#E3E3E3] rounded-3xl max-w-sm w-full p-5 space-y-3 border border-slate-200 dark:border-white/10 shadow-2xl font-sans text-xs">
            <h3 className="text-base font-bold text-rose-600 dark:text-[#F28B82] flex items-center gap-2">
              <AlertTriangle className="w-5 h-5" />
              <span>ยืนยันการลบรายการยา</span>
            </h3>
            <p className="text-slate-700 dark:text-[#C4C7C5]">
              คุณต้องการลบรายการยา <b>"{sanitizeItemName(itemToDelete.name)}"</b> ออกจากคลังใช่หรือไม่?
            </p>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-white/10">
              <button
                type="button"
                onClick={() => setItemToDelete(null)}
                className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#282A2C] dark:hover:bg-[#333537] text-slate-700 dark:text-[#E3E3E3] font-bold transition cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={handleExecuteDelete}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold transition shadow-xs cursor-pointer"
              >
                ลบรายการ
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Action Confirmation Modal */}
      {pendingBulkAction && (
        <div
          className="fixed inset-0 z-[1000] flex items-center justify-center p-4 bg-black/60 animate-in fade-in"
          onClick={() => setPendingBulkAction(null)}
        >
          <div
            className="bg-white dark:bg-[#1E1F20] rounded-3xl p-5 sm:p-6 max-w-sm w-full shadow-2xl border border-slate-200 dark:border-white/10 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3">
              <div
                className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
                  pendingBulkAction === 'pass_5_weeks'
                    ? 'bg-blue-50 dark:bg-[#A8C7FA]/15 text-blue-600 dark:text-[#A8C7FA]'
                    : 'bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-[#F28B82]'
                }`}
              >
                {pendingBulkAction === 'pass_5_weeks' ? <CheckCheck size={22} /> : <AlertTriangle size={22} />}
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-[#E3E3E3]">
                  {pendingBulkAction === 'clear_all'
                    ? 'ลบรายการยาที่แสดงทั้งหมด?'
                    : pendingBulkAction === 'clear_checks'
                    ? `ล้างผลตรวจสัปดาห์ที่ ${selectedWeek}?`
                    : 'ตรวจผ่านปกติครบ 5 สัปดาห์?'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-[#8E918F] mt-0.5">
                  {pendingBulkAction === 'clear_all'
                    ? `รายการยาที่แสดง (${displayedDrugs.length} รายการ) จะถูกลบออกจากคลัง`
                    : pendingBulkAction === 'clear_checks'
                    ? `ค่าผลการตรวจทั้งหมดในสัปดาห์ที่ ${selectedWeek} จะถูกรีเซ็ตเป็นยังไม่ตรวจ`
                    : 'ทุกรายการในสัปดาห์ที่ 1-5 จะถูกทำเครื่องหมายว่า "ปกติ"'}
                </p>
              </div>
            </div>

            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setPendingBulkAction(null)}
                className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#282A2C] dark:hover:bg-[#333537] text-slate-700 dark:text-[#E3E3E3] font-bold text-xs cursor-pointer transition"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={() => {
                  if (pendingBulkAction === 'clear_all') {
                    const displayedIds = new Set(displayedDrugs.map((d) => d.id));
                    const nextList = drugs.filter((d) => !displayedIds.has(d.id));
                    updateDrugsList(nextList);
                    showToast(`ลบรายการยา ${displayedDrugs.length} รายการเรียบร้อยแล้ว`);
                  } else if (pendingBulkAction === 'clear_checks') {
                    if (onClearWeekChecks) {
                      onClearWeekChecks(selectedWeek);
                    } else {
                      drugs.forEach((d) => {
                        toggleCheck(d.id, '', sanitizeItemName(d.name), selectedWeek, true, '');
                      });
                    }
                    showToast(`ล้างผลตรวจสัปดาห์ที่ ${selectedWeek} เรียบร้อยแล้ว`);
                  } else if (pendingBulkAction === 'pass_5_weeks') {
                    [1, 2, 3, 4, 5].forEach((wk) => {
                      drugs.forEach((d) => {
                        toggleCheck(d.id, 'ปกติ', sanitizeItemName(d.name), wk, true, '1');
                      });
                    });
                    onCelebrate?.();
                    showToast('ตรวจผ่านปกติครบ 5 สัปดาห์เรียบร้อยแล้ว');
                  }
                  setPendingBulkAction(null);
                }}
                className={`flex-1 py-2.5 rounded-xl text-white font-bold text-xs cursor-pointer transition active:scale-95 ${
                  pendingBulkAction === 'pass_5_weeks'
                    ? 'bg-indigo-600 hover:bg-indigo-700'
                    : 'bg-rose-600 hover:bg-rose-700'
                }`}
              >
                ยืนยันดำเนินการ
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Restock Requisition Workflow Modal (Draft -> Pending -> Approved -> Received Transaction) */}
      {showRequisitionsModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3 sm:p-4 animate-in fade-in">
          <div className="bg-white dark:bg-[#1E1F20] text-slate-900 dark:text-[#E3E3E3] rounded-3xl max-w-2xl w-full p-5 sm:p-6 shadow-2xl border border-slate-200 dark:border-white/10 space-y-4 max-h-[90vh] overflow-y-auto font-sans text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-white/10">
              <div className="flex items-center gap-2">
                <ClipboardList className="w-5 h-5 text-amber-600 dark:text-[#FDD663]" />
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-[#E3E3E3]">ระบบใบเบิกยาและรับเข้าคลัง (Requisition Workflow)</h3>
                  <p className="text-[11px] text-slate-500 dark:text-[#8E918F]">
                    สิทธิ์ปัจจุบัน: {_currentUser?.position || _currentUser?.role || 'เจ้าหน้าที่'} •{' '}
                    {canApprove ? 'สามารถอนุมัติใบเบิกได้' : 'ผู้ขอเบิก/รับของ (การอนุมัติต้องเป็นหัวหน้า/ผู้บริหาร)'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowRequisitionsModal(false)}
                className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-[#E3E3E3] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isReqBusy}
                onClick={() => handleCreateLowStockRequisition(false)}
                className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#282A2C] dark:hover:bg-[#333537] text-slate-800 dark:text-[#E3E3E3] border border-slate-200 dark:border-white/10 font-bold cursor-pointer disabled:opacity-50"
              >
                + สร้างฉบับร่าง (จากยาสต็อกต่ำ)
              </button>
              <button
                type="button"
                disabled={isReqBusy}
                onClick={() => handleCreateLowStockRequisition(true)}
                className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-[#A8C7FA] dark:hover:bg-[#8FB8F8] text-white dark:text-[#131314] font-bold cursor-pointer disabled:opacity-50"
              >
                + ส่งใบเบิกขออนุมัติทันที
              </button>
            </div>

            {requisitions.length === 0 ? (
              <div className="p-8 text-center rounded-2xl border border-dashed border-slate-200 dark:border-white/10 text-slate-400 dark:text-[#8E918F]">
                ยังไม่มีใบเบิกยาในแชนเนลนี้
              </div>
            ) : (
              <div className="space-y-2.5">
                {requisitions.map((req) => {
                  const statusTone =
                    req.status === 'received'
                      ? 'bg-emerald-500/12 text-emerald-700 dark:text-[#81C995] border-emerald-500/25'
                      : req.status === 'approved'
                      ? 'bg-blue-500/12 text-blue-700 dark:text-[#A8C7FA] border-blue-500/25'
                      : req.status === 'rejected'
                      ? 'bg-rose-500/12 text-rose-700 dark:text-[#F28B82] border-rose-500/25'
                      : req.status === 'pending'
                      ? 'bg-amber-500/12 text-amber-700 dark:text-[#FDD663] border-amber-500/25'
                      : 'bg-slate-100 dark:bg-[#282A2C] text-slate-700 dark:text-[#C4C7C5] border-slate-200 dark:border-white/10';

                  return (
                    <div key={req.id} className="p-3.5 rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#131314] space-y-2">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div>
                          <span className="font-mono font-bold text-slate-900 dark:text-[#E3E3E3]">{req.id}</span>
                          <span className="ml-2 text-slate-500 dark:text-[#8E918F]">ผู้ขอ: {req.requestedBy}</span>
                        </div>
                        <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border uppercase ${statusTone}`}>
                          {req.status}
                        </span>
                      </div>

                      {req.notes && <p className="text-[11px] text-slate-600 dark:text-[#C4C7C5]">{req.notes}</p>}

                      <div className="space-y-1">
                        {req.items.slice(0, 6).map((it, i) => (
                          <div key={i} className="flex items-center justify-between bg-white dark:bg-[#1E1F20] px-2.5 py-1 rounded-lg border border-slate-100 dark:border-white/10 text-[11px]">
                            <span className="truncate font-semibold text-slate-800 dark:text-[#E3E3E3]">{it.name}</span>
                            <span className="font-bold text-blue-700 dark:text-[#A8C7FA] shrink-0 ml-2 tabular-nums">
                              {it.neededQty} {it.unit || 'ชิ้น'}
                            </span>
                          </div>
                        ))}
                        {req.items.length > 6 && (
                          <div className="text-[10px] text-slate-400 dark:text-[#8E918F]">และอีก {req.items.length - 6} รายการ...</div>
                        )}
                      </div>

                      <div className="flex items-center justify-end gap-2 pt-1 flex-wrap">
                        {req.status === 'draft' && (
                          <button
                            type="button"
                            disabled={isReqBusy}
                            onClick={() => handleTransitionReq(req, 'pending')}
                            className="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-[#FDD663] border border-amber-500/30 font-bold cursor-pointer disabled:opacity-50"
                          >
                            ส่งรออนุมัติ
                          </button>
                        )}

                        {req.status === 'pending' && (
                          <>
                            <button
                              type="button"
                              disabled={isReqBusy || !canApprove}
                              onClick={() => handleTransitionReq(req, 'approved')}
                              title={canApprove ? 'อนุมัติใบเบิก' : 'สงวนสิทธิ์เฉพาะหัวหน้างาน / Admin / ผู้บริหาร'}
                              className="px-3 py-1.5 rounded-xl bg-blue-50 dark:bg-[#A8C7FA]/15 hover:bg-blue-100 dark:hover:bg-[#A8C7FA]/25 text-blue-700 dark:text-[#A8C7FA] border border-blue-200 dark:border-[#A8C7FA]/30 font-bold flex items-center gap-1 cursor-pointer disabled:opacity-40"
                            >
                              <ShieldCheck className="w-3.5 h-3.5" />
                              <span>อนุมัติ</span>
                            </button>
                            <button
                              type="button"
                              disabled={isReqBusy || !canApprove}
                              onClick={() => handleTransitionReq(req, 'rejected')}
                              title={canApprove ? 'ไม่อนุมัติ' : 'สงวนสิทธิ์เฉพาะหัวหน้างาน / Admin / ผู้บริหาร'}
                              className="px-3 py-1.5 rounded-xl bg-rose-500/12 hover:bg-rose-500/20 text-rose-700 dark:text-[#F28B82] border border-rose-500/25 font-bold cursor-pointer disabled:opacity-40"
                            >
                              ไม่อนุมัติ
                            </button>
                          </>
                        )}

                        {req.status === 'approved' && (
                          <button
                            type="button"
                            disabled={isReqBusy}
                            onClick={() => handleAtomicReceiveReq(req)}
                            className="px-3.5 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-700 dark:text-[#81C995] border border-emerald-500/30 font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            {isReqBusy ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                            <span>รับเข้าคลัง (Atomic Stock + Audit)</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
