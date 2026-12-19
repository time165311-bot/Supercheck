import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CloudUpload,
  Eraser,
  FileText,
  ImagePlus,
  Loader2,
  Minus,
  MoreVertical,
  Pin,
  Plus,
  QrCode,
  Save,
  Trash2,
  X,
  Package,
} from 'lucide-react';
import {
  CheckItemState,
  DrugCategory,
  DrugItem,
  DrugLotBatch,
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
import { DrugItemCard } from './ItemCard';
import { MinimalExpiryDatePicker, formatDisplayDmy } from './MinimalExpiryDatePicker';
import { ItemContextMenu } from './ItemContextMenu';
import { useHistoryLayer } from '../hooks/useNavigationHistory';
import { compressImageForFirestore } from '../utils/helpers';
import { generateSafeId } from '../utils/safeUtils';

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
  onSaveItemToDb?: (item: DrugItem) => Promise<boolean>;
  onSaveAllToDb?: () => Promise<boolean>;
  filterHost?: HTMLElement | null;
  actionsHost?: HTMLElement | null;
}

export const DrugInventoryView: React.FC<DrugInventoryViewProps> = React.memo(({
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
  onSaveItemToDb,
  onSaveAllToDb,
  filterHost: _filterHost,
  actionsHost,
}) => {
  void _filterHost;

  // Unified single-bar dropdown filter: All | Monthly | High Risk (3m) | Emergency (adhoc) | Low Stock | Expiring | Expired
  type UnifiedDrugFilter = 'all' | 'low' | 'expiring' | 'expired' | 'quarterly' | 'adhoc' | 'monthly';
  const [drugFilter, setDrugFilter] = useState<UnifiedDrugFilter>('all');
  const activeTab: DrugCategory =
    drugFilter === 'quarterly' ? 'quarterly' : drugFilter === 'adhoc' ? 'adhoc' : 'monthly';
  const [isOverflowOpen, setIsOverflowOpen] = useState(false);
  const [isSavingAllToDb, setIsSavingAllToDb] = useState(false);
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

  const effectiveWeekDates = useMemo(() => {
    const todayStr = getDeviceTodayDateStr();
    const next: Record<number, string> = { ...(weekDates || {}) };
    if (!next[selectedWeek] || !next[selectedWeek].trim()) {
      next[selectedWeek] = todayStr;
    }
    return next;
  }, [selectedWeek, weekDates]);

  const handleDateChange = (wk: number, dateVal: string) => {
    onWeekDatesChange({ ...effectiveWeekDates, [wk]: dateVal });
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
      (externalDrugs ?? internalDrugs)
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
  const [previewMode, setPreviewMode] = useState<'hover' | 'click'>('hover');
  const [isInspectorEditing, setIsInspectorEditing] = useState<boolean>(false);
  const [showInspDetails, setShowInspDetails] = useState<boolean>(false);
  const hoverTimerRef = useRef<number | null>(null);
  const [editingExpDrugId, setEditingExpDrugId] = useState<string | null>(null);
  const [openItemMenuId, setOpenItemMenuId] = useState<string | null>(null);
  const [isUploadingDetailPhoto, setIsUploadingDetailPhoto] = useState(false);
  const detailPhotoInputRef = useRef<HTMLInputElement>(null);

  // Add / Edit Modal State
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingDrug, setEditingDrug] = useState<DrugItem | null>(null);
  const [itemToDelete, setItemToDelete] = useState<DrugItem | null>(null);
  const [contextMenuState, setContextMenuState] = useState<{ x: number; y: number; item: DrugItem } | null>(null);
  const [pendingBulkAction, setPendingBulkAction] = useState<null | 'clear_all' | 'clear_checks' | 'pass_5_weeks' | 'pass_all_week' | 'uncheck_all_week'>(null);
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
  const [formImg, setFormImg] = useState('');
  const [isUploadingFormPhoto, setIsUploadingFormPhoto] = useState(false);
  const formPhotoInputRef = useRef<HTMLInputElement | null>(null);

  // Right Inspector Directional Slide-Swap Transition State
  const [inspSlideDir, setInspSlideDir] = useState<'next' | 'prev'>('next');
  const prevDrugSnapRef = useRef<{ drug: DrugItem; idx: number } | null>(null);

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

  const clearHoverIntent = useCallback(() => {
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
  }, []);

  useEffect(() => () => clearHoverIntent(), [clearHoverIntent]);

  const scheduleHoverPreview = useCallback(
    (drugId: string) => {
      if (previewMode !== 'hover' || isInspectorEditing) return;
      clearHoverIntent();
      hoverTimerRef.current = window.setTimeout(() => {
        setHoveredDrugId(drugId);
        hoverTimerRef.current = null;
      }, 110);
    },
    [previewMode, isInspectorEditing, clearHoverIntent]
  );

  const handleSelectDrugCard = useCallback(
    (drugId: string, keepExpId = false) => {
      clearHoverIntent();
      setSelectedDrugId(drugId);
      setHoveredDrugId(drugId);
      setOpenItemMenuId((prev) => (prev && prev !== drugId ? null : prev));
      if (!keepExpId) {
        setEditingExpDrugId((prev) => (prev && prev !== drugId ? null : prev));
      }
    },
    [clearHoverIntent]
  );

  // Outside click / Escape auto-close (matches EmergencyChecklistView)
  useEffect(() => {
    if (!isOverflowOpen && !openItemMenuId && !editingExpDrugId) return;

    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (target.closest('[data-exp-picker-portal="true"]')) return;
      if (target.closest('[data-floating-action-menu="true"]')) return;

      if (isOverflowOpen && overflowRef.current && !overflowRef.current.contains(target)) {
        setIsOverflowOpen(false);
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

  // Toast Feedback state with cancellable timer and optional Undo callback
  const [toastMsg, setToastMsg] = useState('');
  const [toastUndoAction, setToastUndoAction] = useState<(() => void) | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showToast = useCallback((msg: string, onUndo?: () => void) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToastMsg(msg);
    setToastUndoAction(() => onUndo || null);
    toastTimerRef.current = setTimeout(() => {
      setToastMsg('');
      setToastUndoAction(null);
      toastTimerRef.current = null;
    }, onUndo ? 5000 : 3500);
  }, []);
  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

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

  const handleToggleExpEditorCard = useCallback(
    (id: string | null) => {
      if (id) handleSelectDrugCard(id, true);
      setEditingExpDrugId(id);
    },
    [handleSelectDrugCard]
  );

  const handleToggleMenuCard = useCallback((id: string | null) => {
    setOpenItemMenuId(id);
  }, []);

  const handlePassCard = useCallback(
    (d: DrugItem) => {
      handleToggleDrugWeekStatus(d, 'normal');
    },
    [handleToggleDrugWeekStatus]
  );

  const handleDefectCard = useCallback(
    (d: DrugItem) => {
      const prevStatus = getDrugWeekStatus(d);
      handleToggleDrugWeekStatus(d, 'defective');
      const label = sanitizeItemName(d.name);
      if (prevStatus === 'defective') {
        showToast(`✓ ยกเลิกสถานะชำรุด "${label}" แล้ว`);
      } else {
        showToast(`! แจ้งชำรุด "${label}" เรียบร้อยแล้ว`);
      }
    },
    [getDrugWeekStatus, handleToggleDrugWeekStatus]
  );

  const handleSaveSingleDrugToDb = useCallback(
    async (d: DrugItem) => {
      if (!onSaveItemToDb) return;
      const ok = await onSaveItemToDb(d);
      const label = sanitizeItemName(d.name);
      if (ok) showToast(`✓ บันทึก "${label}" ลงฐานข้อมูลแล้ว`);
      else showToast(`! ไม่สามารถบันทึก "${label}" ได้ กรุณาลองใหม่`);
    },
    [onSaveItemToDb]
  );

  const handleOpenMobileDetailCard = useCallback(
    (d: DrugItem) => {
      handleSelectDrugCard(d.id);
      setDetailItem(d);
    },
    [handleSelectDrugCard]
  );

  const handleSelectCardOnlyCard = useCallback(
    (d: DrugItem) => {
      handleSelectDrugCard(d.id);
    },
    [handleSelectDrugCard]
  );

  const handleCardContextMenu = useCallback(
    (e: React.MouseEvent, item: DrugItem) => {
      e.preventDefault();
      e.stopPropagation();
      handleSelectDrugCard(item.id);
      setContextMenuState({ x: e.clientX, y: e.clientY, item });
    },
    [handleSelectDrugCard]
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
        const matchTmt = (d as any).tmtCode?.toLowerCase?.().includes(q);
        const matchHospCode = (d as any).hospitalDrugCode?.toLowerCase?.().includes(q);
        const matchLot = (d as any).lotNumber?.toLowerCase?.().includes(q);
        const matchSpec = (d as any).spec?.toLowerCase?.().includes(q);
        const matchLotsArray = Array.isArray((d as any).lots)
          && (d as any).lots.some((l: any) => String(l?.lotNumber || l?.lot || '').toLowerCase().includes(q));
        if (!matchName && !matchBarcode && !matchNote && !matchTmt && !matchHospCode && !matchLot && !matchSpec && !matchLotsArray) {
          return false;
        }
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
    if (displayedDrugs.length === 0) return;
    if (areAllPassed) {
      setPendingBulkAction('uncheck_all_week');
    } else {
      setPendingBulkAction('pass_all_week');
    }
  };

  const effectiveSelectedDrugId =
    previewMode === 'click'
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

  const originalIndexMap = useMemo(() => {
    const map = new Map<string, number>();
    drugs.forEach((d, i) => {
      map.set(d.id, i);
    });
    return map;
  }, [drugs]);

  const drugsRef = useRef<DrugItem[]>(drugs);
  useEffect(() => {
    drugsRef.current = drugs;
  }, [drugs]);

  const activeSelectedDrugClean = activeSelectedDrug
    ? sanitizeItemName(activeSelectedDrug.name)
    : '';

  // Directional horizontal slide transition when switching inspected drug
  useEffect(() => {
    if (!activeSelectedDrug) return;
    const nextIdx = displayedDrugs.findIndex((d) => d.id === activeSelectedDrug.id);
    const prevSnap = prevDrugSnapRef.current;

    if (prevSnap && prevSnap.drug.id !== activeSelectedDrug.id) {
      const dir: 'next' | 'prev' = nextIdx >= prevSnap.idx ? 'next' : 'prev';
      setInspSlideDir(dir);
    }

    prevDrugSnapRef.current = { drug: activeSelectedDrug, idx: nextIdx >= 0 ? nextIdx : 0 };
  }, [activeSelectedDrug?.id, displayedDrugs]);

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

  // Adjust stock count (+/-) with instant Undo toast feedback
  const handleDeltaQty = useCallback(
    (drugId: string, delta: number) => {
      const target = drugsRef.current.find((d) => d.id === drugId);
      if (!target) return;
      const prevRem = Number(target.remaining || 0);
      const nextRem = Math.max(0, prevRem + delta);
      if (nextRem === prevRem) return;

      const nextList = drugsRef.current.map((d) =>
        d.id === drugId ? { ...d, remaining: nextRem } : d
      );
      updateDrugsList(nextList);

      const shortName = sanitizeItemName(target.name);
      const deltaLabel = delta > 0 ? `+${delta}` : `${delta}`;
      showToast(`${shortName}: ${prevRem} → ${nextRem} (${deltaLabel})`, () => {
        const restoredList = drugsRef.current.map((d) =>
          d.id === drugId ? { ...d, remaining: prevRem } : d
        );
        updateDrugsList(restoredList);
      });
    },
    [showToast, updateDrugsList]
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
    setFormImg(drug.img || '');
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
    setFormImg('');
    setFormError('');
    setShowAddModal(true);
  };

  const handleFormPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setFormError('ขนาดไฟล์รูปภาพเกิน 10MB กรุณาเลือกไฟล์ขนาดเล็กกว่านี้');
      return;
    }
    setFormError('');
    setIsUploadingFormPhoto(true);
    try {
      const compressedBase64 = await compressImageForFirestore(file, 1024, 0.72);
      if (compressedBase64) {
        setFormImg(compressedBase64);
      }
    } catch {
      setFormError('ไม่สามารถอัปโหลดรูปภาพได้ กรุณาลองใหม่อีกครั้ง');
    } finally {
      setIsUploadingFormPhoto(false);
    }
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
            img: formImg || '',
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
        id: generateSafeId('drug'),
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
        img: formImg || '',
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

  const headerActionsNode = (
    <>
      <div className="flex-1 xl:flex-none min-w-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
        <div
          role="tablist"
          aria-label="สัปดาห์ตรวจเช็กคลังยา"
          className="inline-flex items-center p-0.5 rounded-xl bg-slate-100 dark:bg-[#1E1F20] shrink-0"
        >
        {availableWeeks.map((wk) => (
          <button
            key={wk}
            type="button"
            role="tab"
            aria-selected={selectedWeek === wk}
            onClick={() => setSelectedWeek(wk)}
            className={`px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap tabular-nums ${
              selectedWeek === wk
                ? 'bg-white dark:bg-[#282A2C] text-slate-900 dark:text-[#E3E3E3] shadow-2xs'
                : 'text-slate-500 dark:text-[#B4BAC2] hover:text-slate-800 dark:hover:text-[#E3E3E3]'
            }`}
          >
            W{wk}
          </button>
        ))}
      </div>

      <input
        type="date"
        aria-label={`วันที่ตรวจเช็กสัปดาห์ที่ ${selectedWeek}`}
        value={effectiveWeekDates[selectedWeek] || getDeviceTodayDateStr()}
        onChange={(e) => handleDateChange(selectedWeek, e.target.value)}
        className="h-8 px-2 rounded-xl border border-slate-200 dark:border-white/10 bg-transparent text-xs font-semibold text-slate-700 dark:text-[#E3E3E3] focus:border-blue-500 dark:focus:border-[#A8C7FA] outline-none tabular-nums w-[124px] sm:w-[132px] shrink-0"
      />

      <div className="flex items-center gap-2 shrink-0">
        <span
          title={`ปกติ ${normalCount}/${totalCount} (${readinessPct}%)${defectiveCount > 0 ? ` · ชำรุด ${defectiveCount}` : ''}`}
          className={`text-xs font-bold tabular-nums whitespace-nowrap shrink-0 px-1.5 ${
            readinessPct === 100 && totalCount > 0
              ? 'text-emerald-600 dark:text-[#81C995]'
              : defectiveCount > 0
              ? 'text-rose-600 dark:text-[#F28B82]'
              : 'text-slate-600 dark:text-[#C4C7C5]'
          }`}
        >
          {normalCount}/{totalCount}
          {defectiveCount > 0 && <span className="ml-1 text-rose-600 dark:text-[#F28B82]">· เสีย {defectiveCount}</span>}
        </span>

        <button
          type="button"
          onClick={handleTogglePassAll}
          className={`h-8 px-2.5 rounded-xl font-semibold text-xs transition flex items-center gap-1 cursor-pointer active:scale-95 whitespace-nowrap shrink-0 border ${
            areAllPassed
              ? 'border-rose-200 dark:border-rose-500/35 text-rose-600 dark:text-[#F28B82] hover:bg-rose-50 dark:hover:bg-rose-500/10'
              : 'border-slate-200 dark:border-white/15 text-slate-700 dark:text-[#E3E3E3] hover:border-emerald-400 hover:text-emerald-700 dark:hover:text-[#81C995]'
          }`}
          title={areAllPassed ? `ยกเลิกการตรวจทั้งหมด (W${selectedWeek})` : `ตรวจผ่านทั้งหมด (W${selectedWeek})`}
        >
          {areAllPassed ? <X size={13} strokeWidth={2.25} /> : <Check size={13} strokeWidth={2.25} />}
          <span>{areAllPassed ? 'ยกเลิกตรวจ' : 'ตรวจผ่านทั้งหมด'}</span>
        </button>

        {onOpenPreview && (
          <button
            type="button"
            onClick={() => onOpenPreview(activeTab)}
            className="h-8 px-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-[#282A2C] dark:hover:bg-[#333538] dark:border dark:border-white/15 text-white dark:text-[#E3E3E3] font-semibold text-xs transition flex items-center gap-1 cursor-pointer active:scale-95 whitespace-nowrap shrink-0"
            title="บันทึกและพรีวิว PDF"
          >
            <FileText size={13} />
            <span>PDF</span>
          </button>
        )}
        </div>
      </div>

      <div className="relative shrink-0" ref={overflowRef}>
          <button
            type="button"
            onClick={() => setIsOverflowOpen((prev) => !prev)}
            aria-label="ตัวเลือกเพิ่มเติม"
            aria-expanded={isOverflowOpen}
            className="w-8 h-8 rounded-xl border border-slate-200 dark:border-white/10 bg-transparent hover:bg-slate-100 dark:hover:bg-[#282A2C] text-slate-600 dark:text-[#C4C7C5] flex items-center justify-center transition cursor-pointer active:scale-95"
            title="ตัวเลือกเพิ่มเติม"
          >
            <MoreVertical size={16} />
          </button>

          {isOverflowOpen && (
            <div className="absolute right-0 top-9 z-50 w-56 rounded-xl bg-white dark:bg-[#23252a] border border-slate-200 dark:border-zinc-700 shadow-lg py-1 text-xs font-semibold text-slate-800 dark:text-[#E3E3E3] animate-in fade-in duration-100">
              {onSaveAllToDb && (
                <button
                  type="button"
                  disabled={isSavingAllToDb || drugs.length === 0}
                  onClick={async () => {
                    setIsOverflowOpen(false);
                    setIsSavingAllToDb(true);
                    try {
                      const ok = await onSaveAllToDb();
                      showToast(
                        ok
                          ? `✓ บันทึกคลังยาทั้งหมด (${drugs.length} รายการ) ลงฐานข้อมูลแล้ว`
                          : '! ไม่สามารถบันทึกข้อมูลทั้งหมดได้ กรุณาลองใหม่'
                      );
                    } finally {
                      setIsSavingAllToDb(false);
                    }
                  }}
                  className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-white/5 text-slate-900 dark:text-zinc-100 border-b border-slate-100 dark:border-white/10 mb-0.5 disabled:opacity-50 cursor-pointer"
                >
                  {isSavingAllToDb ? (
                    <Loader2 size={14} className="animate-spin shrink-0 text-slate-500" />
                  ) : (
                    <CloudUpload size={14} className="shrink-0 text-emerald-600 dark:text-[#81C995]" />
                  )}
                  <span>{isSavingAllToDb ? 'กำลังบันทึกทั้งหมด...' : 'บันทึกทั้งหมดเข้าฐานข้อมูล'}</span>
                </button>
              )}

              {canEditStructure && (
                <button
                  type="button"
                  onClick={() => {
                    setIsOverflowOpen(false);
                    setFormError('');
                    handleOpenAdd();
                  }}
                  className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-white/5 text-slate-800 dark:text-zinc-100 cursor-pointer"
                >
                  <Plus size={14} className="text-slate-400" />
                  <span>เพิ่มรายการยา</span>
                </button>
              )}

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
                  disabled={drugs.length === 0}
                  onClick={() => {
                    setIsOverflowOpen(false);
                    setPendingBulkAction('clear_all');
                  }}
                  className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-rose-50 dark:hover:bg-rose-500/15 text-rose-600 dark:text-[#F28B82] border-t border-slate-100 dark:border-white/10 mt-0.5 pt-2 disabled:opacity-40 cursor-pointer"
                >
                  <Trash2 size={14} />
                  <span>ลบรายการทั้งหมด</span>
                </button>
              )}
            </div>
          )}
        </div>
    </>
  );

  return (
    <div className="w-full pb-8 space-y-3 font-sans">
      {/* Portal Week/Actions directly into the single App Top Bar */}
      {actionsHost ? createPortal(headerActionsNode, actionsHost) : null}

      {/* Toast Feedback Notification Banner */}
      {toastMsg && typeof document !== 'undefined' && createPortal(
        <div
          role="status"
          aria-live="polite"
          className="toast-enter fixed top-4 right-4 z-[1100] bg-emerald-700 text-white font-bold px-3.5 py-2 rounded-xl shadow-lg text-xs flex items-center gap-2.5 border border-emerald-400/70 max-w-[calc(100vw-2rem)]"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span className="truncate">{toastMsg}</span>
          {toastUndoAction && (
            <button
              type="button"
              onClick={() => {
                const fn = toastUndoAction;
                if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
                setToastMsg('');
                setToastUndoAction(null);
                fn();
              }}
              className="shrink-0 px-2 py-0.5 rounded-lg bg-white/20 hover:bg-white/30 text-white font-bold underline underline-offset-2 transition cursor-pointer"
            >
              เลิกทำ
            </button>
          )}
        </div>,
        document.body
      )}

      {/* Hidden photo picker for Desktop Detail Panel */}
      <input
        ref={detailPhotoInputRef}
        type="file"
        accept="image/*"
        onChange={handleDetailPhotoUpload}
        className="hidden"
      />

      {/* Minimalist Split-Screen: 12-Col Master-Detail on Desktop */}
      <div className="flex flex-col lg:grid lg:grid-cols-12 lg:gap-5 lg:items-start gap-3">
        {/* Right Dedicated Sticky Inspector Panel on Desktop */}
        <aside
          data-inspector-panel="true"
          onMouseEnter={clearHoverIntent}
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
                onSubmit={handleSaveInspectorDrugAll}
                onFocusCapture={() => setIsInspectorEditing(true)}
                onBlurCapture={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                    setIsInspectorEditing(false);
                  }
                }}
                className="inspector-tonal-panel rounded-2xl overflow-hidden font-sans bg-white border border-slate-200/80 text-slate-800 dark:bg-[#18191b] dark:border-white/[0.08] dark:text-[#E3E3E3] lg:max-h-[calc(100dvh-5.5rem)] flex flex-col"
              >
                {/* Clean Header Strip + [ ตามเมาส์ | คลิกเลือก ] Toggle */}
                <div className="inspector-tonal-header px-4 py-2.5 flex items-center justify-between gap-2 border-b border-slate-100 dark:border-white/[0.07] shrink-0">
                  <div className="min-w-0 flex items-center gap-1.5 overflow-hidden">
                    <span
                      key={`hdr-${sel.id}`}
                      className={`inline-flex items-center gap-1.5 min-w-0 ${
                        inspSlideDir === 'next' ? 'inspector-in-next' : 'inspector-in-prev'
                      }`}
                    >
                      <span className="text-xs font-bold text-slate-500 dark:text-zinc-400 tabular-nums shrink-0">
                        #{selIdx >= 0 ? selIdx + 1 : 1}
                      </span>
                      <span className="text-xs font-medium text-slate-600 dark:text-zinc-300 truncate">
                        {catLabel}
                      </span>
                    </span>
                  </div>

                  <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-[#232428] shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewMode('hover');
                        setHoveredDrugId(sel.id);
                      }}
                      className={`px-2 py-0.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        previewMode === 'hover'
                          ? 'bg-white dark:bg-[#18191b] text-slate-900 dark:text-white shadow-2xs'
                          : 'text-slate-500 dark:text-zinc-300 hover:text-slate-800 dark:hover:text-zinc-100'
                      }`}
                      title="ชี้เมาส์ค้างสั้นๆ เพื่อพรีวิวแต่ละรายการอัตโนมัติ"
                    >
                      ตามเมาส์
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        clearHoverIntent();
                        setSelectedDrugId(sel.id);
                        setPreviewMode('click');
                      }}
                      className={`px-2 py-0.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1 ${
                        previewMode === 'click'
                          ? 'bg-white dark:bg-[#18191b] text-slate-900 dark:text-white shadow-2xs'
                          : 'text-slate-500 dark:text-zinc-300 hover:text-slate-800 dark:hover:text-zinc-100'
                      }`}
                      title="ปักหมุดค้างไว้ที่รายการที่เลือก"
                    >
                      <Pin size={11} className="shrink-0" />
                      <span>คลิกเลือก</span>
                    </button>
                  </div>
                </div>

                {/* Slide-Swap Viewport (Clean slide-in without ghost skeleton overlay) */}
                <div className="relative flex-1 overflow-hidden min-h-0 flex flex-col">
                  {/* Scrollable Active Body */}
                  <div
                    key={`in-${sel.id}`}
                    className={`flex-1 overflow-y-auto p-4 space-y-3.5 min-h-0 ${
                      inspSlideDir === 'next' ? 'inspector-in-next' : 'inspector-in-prev'
                    }`}
                  >
                    {inspSavedMsg && (
                      <div className="px-3 py-1.5 rounded-xl bg-emerald-500/12 text-emerald-700 dark:text-[#81C995] text-xs font-semibold">
                        {inspSavedMsg}
                      </div>
                    )}

                  {inspError && (
                    <div className="px-3 py-1.5 rounded-xl bg-rose-500/12 text-rose-700 dark:text-[#F28B82] text-xs font-semibold flex items-center justify-between gap-2">
                      <span>{inspError}</span>
                      <button type="button" onClick={() => setInspError(null)} className="cursor-pointer">
                        <X size={13} className="pointer-events-none" />
                      </button>
                    </div>
                  )}

                  {/* Readable Title & Compact Inline Media Action */}
                  <div className="space-y-2.5">
                    <div>
                      <h3 className="text-[15px] font-bold text-slate-900 dark:text-white leading-snug">
                        {sanitizeItemName(inspName || sel.name)}
                      </h3>
                      <div className="flex items-center justify-between gap-2 mt-1 text-[13px] tabular-nums">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-slate-500 dark:text-zinc-300">
                            Min {inspMinStock} {inspUnit || sel.unit || ''}
                          </span>
                          <span className="text-slate-300 dark:text-white/20" aria-hidden="true">·</span>
                          <span
                            className={`font-medium ${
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
                              ? 'สต็อกต่ำ'
                              : 'พร้อมใช้'}
                          </span>
                        </div>
                        {!inspImg && (
                          <button
                            type="button"
                            disabled={isUploadingDetailPhoto}
                            onClick={() => detailPhotoInputRef.current?.click()}
                            className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-white transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                          >
                            <ImagePlus size={12} className="pointer-events-none" />
                            <span>{isUploadingDetailPhoto ? 'กำลังอัปโหลด...' : '+ เพิ่มรูป'}</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {inspImg && (
                      <div>
                        <button
                          type="button"
                          onClick={() => onZoomImage?.(inspImg)}
                          className="w-full h-36 rounded-xl overflow-hidden border border-slate-200 dark:border-zinc-800 cursor-pointer hover:opacity-95 bg-slate-50 dark:bg-[#141518] flex items-center justify-center"
                          title="คลิกเพื่อขยายรูปภาพ"
                        >
                          <img
                            src={inspImg}
                            alt={activeSelectedDrugClean}
                            className="w-full h-full object-contain pointer-events-none"
                            referrerPolicy="no-referrer"
                          />
                        </button>
                        <div className="flex items-center justify-end gap-1.5 mt-1.5">
                          <button
                            type="button"
                            disabled={isUploadingDetailPhoto}
                            onClick={() => detailPhotoInputRef.current?.click()}
                            className="px-2 py-1 rounded-lg text-slate-600 hover:bg-slate-100 dark:text-zinc-300 dark:hover:bg-zinc-800 font-medium text-xs flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <ImagePlus size={12} className="pointer-events-none" />
                            <span>{isUploadingDetailPhoto ? 'กำลังอัปโหลด...' : 'เปลี่ยนรูป'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={handleRemoveInspectorPhoto}
                            className="px-2 py-1 rounded-lg text-rose-600 hover:bg-rose-50 dark:text-[#F28B82] dark:hover:bg-rose-500/10 font-medium text-xs flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 size={12} className="pointer-events-none" />
                            <span>ลบรูป</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Quick Inspection & Stock Controls */}
                  <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-zinc-800/80 text-xs">
                    {/* Stock Qty Quick Stepper */}
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-600 dark:text-zinc-300">
                        คงเหลือในคลัง ({inspUnit || sel.unit || 'ชิ้น'})
                      </span>
                      <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-zinc-700 divide-x divide-slate-200 dark:divide-zinc-700 overflow-hidden">
                        <button
                          type="button"
                          onClick={() => {
                            const next = Math.max(0, Number(inspRemaining || 0) - 1);
                            setInspRemaining(next);
                            handleDeltaQty(sel.id, -1);
                          }}
                          className="w-7 h-7 text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white flex items-center justify-center cursor-pointer select-none"
                          title="ลดจำนวน 1"
                        >
                          <Minus size={12} className="pointer-events-none" />
                        </button>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          aria-label="จำนวนยาคงเหลือ"
                          value={inspRemaining}
                          onChange={(e) => setInspRemaining(Math.max(0, Number(e.target.value) || 0))}
                          className="w-12 h-7 px-1 text-center bg-transparent tabular-nums font-semibold text-slate-900 dark:text-white outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const next = Number(inspRemaining || 0) + 1;
                            setInspRemaining(next);
                            handleDeltaQty(sel.id, 1);
                          }}
                          className="w-7 h-7 text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white flex items-center justify-center cursor-pointer select-none"
                          title="เพิ่มจำนวน 1"
                        >
                          <Plus size={12} className="pointer-events-none" />
                        </button>
                      </div>
                    </div>

                    {/* Unified 3-Way Segmented Status Track */}
                    <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100/90 dark:bg-[#24262a]">
                      <button
                        type="button"
                        onClick={() => handleToggleDrugWeekStatus(sel, 'normal')}
                        className={`py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer select-none touch-manipulation ${
                          selIsOk
                            ? 'bg-white dark:bg-[#1c1d20] text-emerald-600 dark:text-[#81C995] shadow-2xs'
                            : 'text-slate-600 dark:text-zinc-300 hover:text-emerald-600'
                        }`}
                      >
                        <Check size={13} strokeWidth={2.5} className="pointer-events-none" />
                        <span className="pointer-events-none">ปกติ (W{selectedWeek})</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleDrugWeekStatus(sel, 'defective')}
                        className={`py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer select-none touch-manipulation ${
                          selIsBad
                            ? 'bg-white dark:bg-[#1c1d20] text-rose-600 dark:text-[#F28B82] shadow-2xs'
                            : 'text-slate-600 dark:text-zinc-300 hover:text-rose-600'
                        }`}
                      >
                        <X size={13} strokeWidth={2.5} className="pointer-events-none" />
                        <span className="pointer-events-none">ชำรุด</span>
                      </button>
                      <button
                        type="button"
                        disabled={!selIsOk && !selIsBad}
                        onClick={() => toggleCheck(sel.id, '', activeSelectedDrugClean, selectedWeek, true, '')}
                        className="py-1.5 rounded-lg text-xs font-medium text-slate-500 dark:text-zinc-400 hover:text-slate-800 dark:hover:text-zinc-200 disabled:opacity-40 cursor-pointer transition-colors"
                      >
                        ล้างสถานะ
                      </button>
                    </div>

                    {/* Inline EXP Quick Editor */}
                    <div className="space-y-1.5 pt-1">
                      <label className="block text-slate-600 dark:text-zinc-300 font-semibold">
                        วันหมดอายุ (EXP)
                      </label>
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
                        {inspExpDate && inspExpDate !== '-' && (
                          <button
                            type="button"
                            onClick={handleClearInspectorExpInline}
                            className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white hover:bg-rose-50 text-slate-500 hover:text-rose-600 dark:bg-[#24262a] dark:text-zinc-300 dark:hover:text-[#F28B82] font-medium text-xs shrink-0 cursor-pointer whitespace-nowrap"
                            title="ล้างวันที่หมดอายุ"
                          >
                            ล้าง
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={handleSaveInspectorExpInline}
                          className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white hover:bg-slate-50 text-slate-700 dark:bg-[#24262a] dark:hover:bg-zinc-800 dark:text-zinc-200 font-medium text-xs shrink-0 cursor-pointer whitespace-nowrap inline-flex items-center gap-1"
                          title="อัปเดตวันหมดอายุทันที"
                        >
                          <Check size={12} className="pointer-events-none" />
                          <span>อัปเดต</span>
                        </button>
                      </div>
                    </div>

                    {/* Note Input */}
                    <div>
                      <label className="block text-slate-600 dark:text-zinc-300 font-semibold mb-1">
                        หมายเหตุ / ตำแหน่งจัดเก็บ
                      </label>
                      <input
                        type="text"
                        value={inspNote}
                        onChange={(e) => setInspNote(e.target.value)}
                        placeholder="เช่น เก็บตู้เย็น 2-8°C หรืออาการชำรุด..."
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-[#17181b] text-slate-900 dark:text-white outline-none focus:border-slate-500 dark:focus:border-zinc-400"
                      />
                    </div>
                  </div>

                  {/* Collapsible Details, Structure & Lots */}
                  <div className="pt-1 border-t border-slate-100 dark:border-zinc-800/80 text-xs">
                    <button
                      type="button"
                      onClick={() => setShowInspDetails((prev) => !prev)}
                      className="w-full py-1.5 flex items-center justify-between text-slate-600 dark:text-zinc-300 hover:text-slate-900 dark:hover:text-white font-semibold cursor-pointer"
                    >
                      <span>แก้ไขชื่อ หมวดหมู่ สเปก และ Lot</span>
                      {showInspDetails ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                    </button>

                    {showInspDetails && (
                      <div className="space-y-2.5 pt-2">
                        {structureLocked && (
                          <div className="px-2.5 py-1.5 rounded-lg bg-amber-500/10 text-amber-700 dark:text-[#FDD663] text-xs font-medium">
                            ล็อกโครงสร้างหลักโดยผู้ดูแล — แก้ไขสเปก วันหมดอายุ และหมายเหตุได้
                          </div>
                        )}

                        <div>
                          <label className="block text-slate-500 dark:text-zinc-400 font-medium mb-1">
                            ชื่อรายการยา / สารน้ำ
                          </label>
                          <input
                            type="text"
                            value={inspName}
                            disabled={structureLocked}
                            onChange={(e) => setInspName(e.target.value)}
                            placeholder="ชื่อยา / สารน้ำ..."
                            className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-transparent text-slate-900 dark:text-white outline-none focus:border-slate-500 dark:focus:border-zinc-400 font-semibold disabled:opacity-55"
                            required
                          />
                        </div>

                        <div>
                          <label className="block text-slate-500 dark:text-zinc-400 font-medium mb-1">
                            หมวดหมู่ยา
                          </label>
                          <select
                            value={inspCategory}
                            disabled={structureLocked}
                            onChange={(e) => setInspCategory(e.target.value as DrugCategory)}
                            className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-[#24262a] text-slate-900 dark:text-white outline-none focus:border-slate-500 dark:focus:border-zinc-400 font-semibold disabled:opacity-55"
                          >
                            <option value="monthly">ประจำเดือน (Monthly)</option>
                            <option value="quarterly">ความเสี่ยงสูง 3 เดือน (Quarterly)</option>
                            <option value="adhoc">ยาฉุกเฉิน (Ad-hoc)</option>
                          </select>
                        </div>

                        <div className="grid grid-cols-3 gap-2">
                          <div>
                            <label className="block text-slate-500 dark:text-zinc-400 font-medium mb-1">
                              Min Stock
                            </label>
                            <input
                              type="number"
                              inputMode="numeric"
                              min={0}
                              value={inspMinStock}
                              disabled={structureLocked}
                              onChange={(e) => setInspMinStock(Math.max(0, Number(e.target.value) || 0))}
                              className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-transparent text-slate-900 dark:text-white outline-none focus:border-slate-500 dark:focus:border-zinc-400 font-semibold tabular-nums disabled:opacity-55"
                            />
                          </div>
                          <div>
                            <label className="block text-slate-500 dark:text-zinc-400 font-medium mb-1">
                              หน่วยนับ
                            </label>
                            <input
                              type="text"
                              value={inspUnit}
                              disabled={structureLocked}
                              onChange={(e) => setInspUnit(e.target.value)}
                              placeholder="amp"
                              className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-transparent text-slate-900 dark:text-white outline-none focus:border-slate-500 dark:focus:border-zinc-400 font-semibold disabled:opacity-55"
                            />
                          </div>
                          <div>
                            <label className="block text-slate-500 dark:text-zinc-400 font-medium mb-1">
                              เบิกชุด
                            </label>
                            <input
                              type="text"
                              value={inspBatchRequest}
                              disabled={structureLocked}
                              onChange={(e) => setInspBatchRequest(e.target.value)}
                              placeholder="10"
                              className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-transparent text-slate-900 dark:text-white outline-none focus:border-slate-500 dark:focus:border-zinc-400 font-semibold tabular-nums disabled:opacity-55"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-slate-500 dark:text-zinc-400 font-medium mb-1">
                            สเปก / ความเข้มข้น
                          </label>
                          <input
                            type="text"
                            value={inspSpec}
                            onChange={(e) => setInspSpec(e.target.value)}
                            placeholder="เช่น 1 mg/ml, 50 mg/5ml"
                            className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-transparent text-slate-900 dark:text-white outline-none focus:border-slate-500 dark:focus:border-zinc-400"
                          />
                        </div>

                        {sel.lots && sel.lots.length > 0 && (
                          <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-zinc-800/80">
                            <span className="block font-bold text-slate-700 dark:text-zinc-200">
                              Lot / Batch (FEFO {sel.lots.length} ล็อต)
                            </span>
                            <div className="space-y-1 max-h-32 overflow-y-auto pr-0.5">
                              {sel.lots.map((l, lIdx) => (
                                <div
                                  key={lIdx}
                                  className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-slate-50/80 dark:bg-[#24262a] border border-slate-200/80 dark:border-zinc-700/80 text-xs tabular-nums"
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
                    )}
                  </div>
                  </div>
                </div>

                {/* Sticky Tonal Action Footer: Delete + Save Changes */}
                <div className="inspector-tonal-footer px-3.5 py-2.5 bg-slate-50/90 dark:bg-[#141517] border-t border-slate-200/80 dark:border-white/[0.07] flex items-center justify-between gap-2 shrink-0">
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
                        className="px-2.5 py-2 rounded-xl hover:bg-rose-50 text-slate-500 hover:text-rose-600 dark:text-zinc-400 dark:hover:text-[#F28B82] dark:hover:bg-rose-500/10 font-medium text-xs flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
                        title="ลบรายการนี้"
                      >
                        <Trash2 size={14} className="pointer-events-none" />
                        <span className="pointer-events-none">ลบรายการ</span>
                      </button>
                    )
                  ) : (
                    <span />
                  )}

                  <button
                    type="submit"
                    className="flex-1 py-2 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-[#282A2C] dark:hover:bg-[#333538] dark:border dark:border-white/15 text-white dark:text-[#E3E3E3] font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Save size={14} className="pointer-events-none" />
                    <span className="pointer-events-none">บันทึกการเปลี่ยนแปลง</span>
                  </button>
                </div>
              </form>
            );
          })()}
        </aside>

        {/* Left Open Canvas (No heavy container box) */}
        <section className="order-2 lg:order-1 lg:col-span-8 min-w-0">
          {/* Minimalist Single-Line Underline Tabs */}
          <div className="flex items-center gap-4 overflow-x-auto border-b border-slate-200/80 dark:border-white/10 mb-3 scrollbar-none touch-pan-x">
            {[
              { key: 'all' as const, label: 'ทั้งหมด', count: filterCounts.all },
              { key: 'monthly' as const, label: 'ประจำเดือน', count: filterCounts.monthly },
              { key: 'quarterly' as const, label: 'ความเสี่ยงสูง 3 เดือน', count: filterCounts.quarterly },
              { key: 'adhoc' as const, label: 'ยาฉุกเฉิน', count: filterCounts.adhoc },
              { key: 'low' as const, label: 'สต็อกต่ำ', count: filterCounts.low },
              { key: 'expiring' as const, label: 'ใกล้หมดอายุ', count: filterCounts.expiring },
              ...(filterCounts.expired > 0 ? [{ key: 'expired' as const, label: 'หมดอายุ', count: filterCounts.expired }] : []),
            ].map((cat) => {
              const isSelected = drugFilter === cat.key;
              return (
                <button
                  key={cat.key}
                  type="button"
                  onClick={() => setDrugFilter(cat.key)}
                  className={`shrink-0 pb-2.5 text-[13px] font-semibold border-b-2 transition-colors cursor-pointer whitespace-nowrap flex items-center gap-1.5 select-none ${
                    isSelected
                      ? 'border-slate-900 text-slate-900 dark:border-white dark:text-white'
                      : 'border-transparent text-slate-500 dark:text-[#A3A8AE] hover:text-slate-900 dark:hover:text-[#F1F3F5]'
                  }`}
                >
                  <span>{cat.label}</span>
                  <span
                    className={`text-xs tabular-nums ${
                      isSelected ? 'text-slate-500 dark:text-zinc-300' : 'text-slate-400 dark:text-zinc-400'
                    }`}
                  >
                    {cat.count}
                  </span>
                </button>
              );
            })}
          </div>

          {displayedDrugs.length === 0 ? (
            <div className="p-8 text-center bg-white dark:bg-[#1E1F20] rounded-2xl border border-dashed border-slate-200 dark:border-white/10 text-slate-500 dark:text-[#A3A8AE] text-sm">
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
                    index={originalIndexMap.get(item.id) ?? idx}
                    isExpired={isExpired}
                    isExpiringSoon={isExpiringSoon}
                    isLowStock={isLowStock}
                    isCurrentYear={isCurrentYear}
                    isSelected={activeSelectedDrug?.id === item.id}
                    weekStatus={weekStatus}
                    isEditingExp={editingExpDrugId === item.id}
                    isMenuOpen={openItemMenuId === item.id}
                    onToggleExpEditor={handleToggleExpEditorCard}
                    onUpdateExp={handleUpdateDrugExp}
                    onToggleMenu={handleToggleMenuCard}
                    onSelectDetail={handlePassCard}
                    onToggleDefect={handleDefectCard}
                    onOpenMobileDetail={handleOpenMobileDetailCard}
                    onSelectCardOnly={handleSelectCardOnlyCard}
                    onHover={scheduleHoverPreview}
                    onHoverLeave={clearHoverIntent}
                    onDeltaQty={handleDeltaQty}
                    onEdit={handleOpenEdit}
                    onSaveToDatabase={onSaveItemToDb ? handleSaveSingleDrugToDb : undefined}
                    onDelete={setItemToDelete}
                    onZoomImage={onZoomImage}
                    onContextMenu={handleCardContextMenu}
                    canDelete={canDelete}
                  />
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Quick Detail Pop-up Modal (Mobile & Tablet) */}
      {syncedDetailItem && typeof document !== 'undefined' && createPortal((() => {
        const modalStatus = getDrugWeekStatus(syncedDetailItem);
        const modalIsOk = modalStatus === 'normal';
        const modalIsBad = modalStatus === 'defective';
        const modalExpIso = normalizeExpDateToIso(syncedDetailItem.expDate || syncedDetailItem.exp);
        return (
          <div className="fixed inset-0 z-[1050] bg-black/60 flex items-center justify-center p-3 sm:p-4 animate-in fade-in" onClick={() => setDetailItem(null)}>
            <div
              className="bg-white dark:bg-[#1E1F20] text-slate-900 dark:text-[#E3E3E3] rounded-3xl max-w-lg w-full p-5 sm:p-6 shadow-2xl border border-slate-200 dark:border-white/10 space-y-4 max-h-[90dvh] overflow-y-auto relative font-sans"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3 border-b border-slate-100 dark:border-white/10 pb-3">
                <div>
                  <span className="text-xs font-bold text-blue-600 dark:text-[#A8C7FA]">
                    รายละเอียดข้อมูลยาและสารน้ำ
                  </span>
                  <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-[#F1F3F5] mt-0.5">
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
                  className={`flex-1 py-2.5 rounded-xl text-[13px] font-bold flex items-center justify-center gap-1.5 border transition-colors duration-100 cursor-pointer select-none touch-manipulation ${
                    modalIsOk
                      ? 'bg-emerald-500/15 text-emerald-700 border-emerald-500/40 dark:text-[#81C995]'
                      : 'bg-slate-50 dark:bg-[#282A2C] text-slate-700 dark:text-[#D1D5DB] border-slate-200 dark:border-white/10'
                  }`}
                >
                  <Check size={14} strokeWidth={2.5} className="pointer-events-none" />
                  <span className="pointer-events-none">ปกติ (W{selectedWeek})</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleDrugWeekStatus(syncedDetailItem, 'defective')}
                  className={`flex-1 py-2.5 rounded-xl text-[13px] font-bold flex items-center justify-center gap-1.5 border transition-colors duration-100 cursor-pointer select-none touch-manipulation ${
                    modalIsBad
                      ? 'bg-rose-500/15 text-rose-700 border-rose-500/40 dark:text-[#F28B82]'
                      : 'bg-slate-50 dark:bg-[#282A2C] text-slate-700 dark:text-[#D1D5DB] border-slate-200 dark:border-white/10'
                  }`}
                >
                  <X size={14} strokeWidth={2.5} className="pointer-events-none" />
                  <span className="pointer-events-none">ชำรุด</span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3 text-[13px]">
                <div className="p-3 rounded-2xl bg-slate-50 dark:bg-[#131314] border border-slate-200 dark:border-white/10 flex items-center justify-between gap-2">
                  <div>
                    <span className="text-slate-500 dark:text-[#A3A8AE] block text-xs font-medium">คงเหลือ</span>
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
                  <span className="text-slate-500 dark:text-[#A3A8AE] block text-xs font-medium">ยอดขั้นต่ำ (Min Stock)</span>
                  <span className="text-lg font-black text-slate-700 dark:text-[#F1F3F5] tabular-nums">{syncedDetailItem.minStock} {syncedDetailItem.unit || ''}</span>
                </div>
              </div>

              <div className="space-y-1 text-[13px]">
                <span className="block font-bold text-slate-700 dark:text-[#D1D5DB]">วันหมดอายุ (EXP)</span>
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
                <div className="p-3 rounded-2xl bg-blue-50/70 dark:bg-[#282A2C] border border-blue-200 dark:border-white/10 space-y-1.5 text-[13px]">
                  <div className="font-bold text-blue-900 dark:text-[#A8C7FA]">รายการ Lot / Batch (FEFO)</div>
                  <div className="space-y-1">
                    {syncedDetailItem.lots.map((l, lIdx) => (
                      <div key={lIdx} className="flex items-center justify-between bg-white dark:bg-[#131314] px-2.5 py-1.5 rounded-xl border border-blue-100 dark:border-white/10 text-xs">
                        <span className="font-mono font-bold text-slate-800 dark:text-[#F1F3F5]">{l.lotNumber}</span>
                        <span className="text-slate-600 dark:text-[#A3A8AE] tabular-nums">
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
      })(), document.body)}

      {/* Add / Edit Drug Modal */}
      {showAddModal && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[1050] bg-black/60 flex items-center justify-center p-3 sm:p-4 animate-in fade-in"
          onClick={() => setShowAddModal(false)}
        >
          <div
            className="bg-white dark:bg-[#1E1F20] text-slate-900 dark:text-[#E3E3E3] rounded-3xl max-w-lg w-full p-5 sm:p-6 shadow-2xl border border-slate-200 dark:border-white/10 space-y-4 max-h-[90dvh] overflow-y-auto relative font-sans"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-center pb-2.5 border-b border-slate-100 dark:border-white/10">
              <h3 className="text-base font-bold text-slate-900 dark:text-[#E3E3E3] flex items-center gap-2">
                <Package className="w-5 h-5 text-slate-500 dark:text-zinc-400" />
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
                <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-500/12 border border-amber-200 dark:border-amber-500/25 text-amber-800 dark:text-[#FDD663] font-semibold text-xs">
                  ล็อกโครงสร้างชื่อยา/หน่วยนับโดย Admin — สามารถอัปเดตจำนวนคงเหลือ, รูปภาพ, วันหมดอายุ (EXP) และ Lot ได้ตามปกติ
                </div>
              )}

              {/* Photo Upload / Change / Remove (Mobile & Desktop) */}
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-[#141517] border border-slate-200/80 dark:border-white/[0.08] space-y-2.5">
                <input
                  ref={formPhotoInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleFormPhotoUpload}
                  className="hidden"
                />
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-700 dark:text-[#E3E3E3]">รูปภาพยา / สารน้ำ</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isUploadingFormPhoto}
                      onClick={() => formPhotoInputRef.current?.click()}
                      className="tap-press px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#232428] border border-slate-200 dark:border-white/10 text-slate-700 dark:text-[#E3E3E3] hover:bg-slate-100 dark:hover:bg-[#2c2e33] font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <ImagePlus size={13} />
                      <span>{isUploadingFormPhoto ? 'กำลังอัปโหลด...' : formImg ? 'เปลี่ยนรูป' : 'เพิ่มรูปภาพ'}</span>
                    </button>
                    {formImg && (
                      <button
                        type="button"
                        onClick={() => setFormImg('')}
                        className="tap-press px-2.5 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-500/12 border border-rose-200/80 dark:border-rose-500/25 text-rose-600 dark:text-[#F28B82] hover:bg-rose-100 dark:hover:bg-rose-500/20 font-semibold text-xs inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 size={13} />
                        <span>ลบ</span>
                      </button>
                    )}
                  </div>
                </div>
                {formImg ? (
                  <button
                    type="button"
                    onClick={() => onZoomImage?.(formImg)}
                    className="w-full h-36 rounded-xl overflow-hidden border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#101113] flex items-center justify-center cursor-pointer"
                    title="แตะเพื่อขยายรูปภาพ"
                  >
                    <img
                      src={formImg}
                      alt={formName || 'รูปภาพยา'}
                      className="w-full h-full object-contain"
                      referrerPolicy="no-referrer"
                    />
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={isUploadingFormPhoto}
                    onClick={() => formPhotoInputRef.current?.click()}
                    className="w-full h-20 rounded-xl border border-dashed border-slate-300 dark:border-white/15 bg-white/60 dark:bg-white/[0.02] hover:bg-slate-100/70 dark:hover:bg-white/[0.05] text-slate-400 dark:text-zinc-400 flex flex-col items-center justify-center gap-1 transition cursor-pointer disabled:opacity-50"
                  >
                    <ImagePlus size={18} />
                    <span className="text-xs font-medium">แตะเพื่อเลือกรูปภาพจากเครื่องหรือกล้อง</span>
                  </button>
                )}
              </div>

              <div>
                <label className="block text-slate-700 dark:text-[#C4C7C5] font-bold mb-1">ชื่อยา / สารน้ำ <span className="text-rose-500">*</span></label>
                <input
                  type="text"
                  value={formName}
                  disabled={!canEditStructure && Boolean(editingDrug)}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="เช่น Atropine 0.6 mg/ml"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#232428] text-slate-900 dark:text-[#E3E3E3] outline-none focus:border-slate-500 dark:focus:border-white/30 disabled:opacity-60 disabled:cursor-not-allowed"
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
                    inputMode="numeric"
                    value={formRemaining}
                    onChange={(e) => setFormRemaining(Number(e.target.value))}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#282A2C] text-slate-900 dark:text-[#E3E3E3] outline-none focus:border-blue-500 dark:focus:border-[#A8C7FA] tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 dark:text-[#C4C7C5] font-bold mb-1">ยอดขั้นต่ำ (Min)</label>
                  <input
                    type="number"
                    inputMode="numeric"
                    value={formMinStock}
                    disabled={!canEditStructure && Boolean(editingDrug)}
                    onChange={(e) => setFormMinStock(Number(e.target.value))}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#282A2C] text-slate-900 dark:text-[#E3E3E3] outline-none focus:border-blue-500 dark:focus:border-[#A8C7FA] tabular-nums disabled:opacity-60 disabled:cursor-not-allowed"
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
                    className="px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-[#A8C7FA]/15 text-blue-700 dark:text-[#A8C7FA] border border-blue-200 dark:border-[#A8C7FA]/30 font-bold text-xs cursor-pointer"
                  >
                    + เพิ่ม Lot
                  </button>
                </div>
                {formLots.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-[#A3A8AE]">ยังไม่มี Lot ย่อย (ระบบจะใช้ยอดคงเหลือและ EXP หลักด้านบน)</p>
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
                          className="col-span-4 px-2 py-1 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#282A2C] text-slate-900 dark:text-[#E3E3E3] font-mono text-xs"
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
                          inputMode="numeric"
                          min={0}
                          value={lot.quantity}
                          onChange={(e) =>
                            setFormLots((prev) => prev.map((it, i) => (i === lIdx ? { ...it, quantity: Number(e.target.value) } : it)))
                          }
                          placeholder="จำนวน"
                          className="col-span-2 px-2 py-1 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#282A2C] text-slate-900 dark:text-[#E3E3E3] text-xs tabular-nums"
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
                  className="px-4 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 dark:bg-[#282A2C] dark:hover:bg-[#333538] dark:border dark:border-white/15 text-white dark:text-[#E3E3E3] font-semibold transition cursor-pointer"
                >
                  บันทึกรายการ
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Delete Confirmation Modal */}
      {itemToDelete && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[1050] bg-black/65 flex items-center justify-center p-4 animate-in fade-in"
          onClick={() => setItemToDelete(null)}
        >
          <div
            className="bg-white dark:bg-[#1E1F20] text-slate-900 dark:text-[#E3E3E3] rounded-3xl max-w-sm w-full p-5 space-y-3 border border-slate-200 dark:border-white/10 shadow-2xl font-sans text-xs"
            onClick={(e) => e.stopPropagation()}
          >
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
        </div>,
        document.body
      )}

      {/* Bulk Action Confirmation Modal */}
      {pendingBulkAction && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[1050] flex items-center justify-center p-4 bg-black/60 animate-in fade-in"
          onClick={() => setPendingBulkAction(null)}
        >
          <div
            className="bg-white dark:bg-[#1E1F20] rounded-3xl p-5 sm:p-6 max-w-sm w-full shadow-2xl border border-slate-200 dark:border-white/10 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3">
              <div
                className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
                  pendingBulkAction === 'pass_5_weeks' || pendingBulkAction === 'pass_all_week'
                    ? 'bg-neutral-100 dark:bg-[#282A2C] text-neutral-700 dark:text-[#E3E3E3]'
                    : 'bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-[#F28B82]'
                }`}
              >
                {pendingBulkAction === 'pass_5_weeks' || pendingBulkAction === 'pass_all_week' ? <CheckCheck size={22} /> : <AlertTriangle size={22} />}
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-[#E3E3E3]">
                  {pendingBulkAction === 'clear_all'
                    ? 'ลบรายการยาทั้งหมด?'
                    : pendingBulkAction === 'clear_checks' || pendingBulkAction === 'uncheck_all_week'
                    ? `ล้างผลตรวจสัปดาห์ที่ ${selectedWeek}?`
                    : pendingBulkAction === 'pass_all_week'
                    ? `ติ๊กผ่านทั้ง ${displayedDrugs.length} รายการ?`
                    : 'ตรวจผ่านปกติครบ 5 สัปดาห์?'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-[#A3A8AE] mt-0.5">
                  {pendingBulkAction === 'clear_all'
                    ? `รายการยาทั้งหมด (${drugs.length} รายการ) จะถูกลบออกจากคลัง`
                    : pendingBulkAction === 'clear_checks'
                    ? `ค่าผลการตรวจทั้งหมดในสัปดาห์ที่ ${selectedWeek} จะถูกรีเซ็ตเป็นยังไม่ตรวจ`
                    : pendingBulkAction === 'uncheck_all_week'
                    ? `ผลการตรวจทั้ง ${displayedDrugs.length} รายการที่แสดงอยู่ในสัปดาห์ที่ ${selectedWeek} จะถูกล้าง`
                    : pendingBulkAction === 'pass_all_week'
                    ? `รายการยาที่แสดงอยู่ทั้ง ${displayedDrugs.length} รายการในสัปดาห์ที่ ${selectedWeek} จะถูกทำเครื่องหมายว่า "ปกติ"`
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
                    const count = drugs.length;
                    updateDrugsList([]);
                    showToast(`ลบรายการยาทั้งหมด ${count} รายการเรียบร้อยแล้ว`);
                  } else if (pendingBulkAction === 'clear_checks') {
                    if (onClearWeekChecks) {
                      onClearWeekChecks(selectedWeek);
                    } else {
                      drugs.forEach((d) => {
                        toggleCheck(d.id, '', sanitizeItemName(d.name), selectedWeek, true, '');
                      });
                    }
                    showToast(`ล้างผลตรวจสัปดาห์ที่ ${selectedWeek} เรียบร้อยแล้ว`);
                  } else if (pendingBulkAction === 'uncheck_all_week') {
                    const isUnfiltered = drugFilter === 'all' && !searchTerm.trim();
                    if (isUnfiltered && onClearWeekChecks) {
                      onClearWeekChecks(selectedWeek);
                    } else {
                      displayedDrugs.forEach((d) => {
                        toggleCheck(d.id, '', sanitizeItemName(d.name), selectedWeek, true, '');
                      });
                    }
                    showToast(`ล้างผลตรวจสัปดาห์ที่ ${selectedWeek} เรียบร้อยแล้ว`);
                  } else if (pendingBulkAction === 'pass_all_week') {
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
                    showToast(`ติ๊กผ่านปกติ ${displayedDrugs.length} รายการเรียบร้อยแล้ว`);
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
                className={`flex-1 py-2.5 rounded-xl font-bold text-xs cursor-pointer transition active:scale-95 ${
                  pendingBulkAction === 'pass_5_weeks' || pendingBulkAction === 'pass_all_week'
                    ? 'bg-neutral-900 hover:bg-neutral-800 dark:bg-[#282A2C] dark:hover:bg-[#333538] dark:border dark:border-white/15 text-white dark:text-[#E3E3E3]'
                    : 'bg-rose-600 hover:bg-rose-700 text-white'
                }`}
              >
                ยืนยันดำเนินการ
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      <ItemContextMenu
        isOpen={Boolean(contextMenuState)}
        x={contextMenuState?.x ?? 0}
        y={contextMenuState?.y ?? 0}
        itemName={contextMenuState ? sanitizeItemName(contextMenuState.item.name) : ''}
        onClose={() => setContextMenuState(null)}
        onEdit={contextMenuState ? () => handleOpenEdit(contextMenuState.item) : undefined}
        onDelete={contextMenuState ? () => setItemToDelete(contextMenuState.item) : undefined}
        canDelete={canDelete}
      />
    </div>
  );
});
