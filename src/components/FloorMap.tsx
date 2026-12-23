import React, { useState, useRef, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  RotateCcw,
  Search,
  ZoomIn,
  ZoomOut,
  Check,
  X,
  AlertTriangle,
  CheckCircle2,
  CheckCheck,
  CloudUpload,
  RefreshCw,
  ArrowLeft,
  Pencil,
  Trash2,
  Save,
  FileText,
  FileSpreadsheet,
  Plus,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  List,
  Loader2,
  HelpCircle,
  MoreVertical,
  Eraser,
} from 'lucide-react';
import { EquipmentItem, RoomDef, CheckItemState } from '../types';
import {
  CORRIDORS,
  CORRIDOR_LABELS,
  buildDefaultEquipmentMasterItems,
} from '../constants/initialData';
import { EquipmentDetailModal } from './EquipmentDetailModal';
import { ItemContextMenu } from './ItemContextMenu';
import { FloatingActionMenu } from './FloatingActionMenu';
import { isValidInventoryItem } from '../utils/inventoryStats';
import { formatAnyExpDisplayBE } from '../utils/dateUtils';
import { useHistoryLayer } from '../hooks/useNavigationHistory';
import { generateSafeId } from '../utils/safeUtils';

const FLOOR_ORIGIN_X = 64;
const FLOOR_ORIGIN_Y = 465;
const FLOOR_WORLD_W = 1156;
const FLOOR_WORLD_H = 1365;

interface FloorMapProps {
  rooms: RoomDef[];
  equipment: Record<string, EquipmentItem[]>;
  globalChecks: Record<string, Record<string, CheckItemState>>;
  selectedRoomId?: string | null;
  onSelectRoom: (roomId: string) => void;
  theme?: 'light' | 'dark';
  onToggleCheck?: (
    categoryOrRoomId: string,
    itemKey: string,
    result: 'ปกติ' | 'ผิดปกติ' | '',
    itemName: string,
    week?: number,
    isMassAction?: boolean,
    customValue?: string
  ) => void;
  onUpdateNote?: (categoryOrRoomId: string, itemKey: string, note: string) => void;
  onZoomImage?: (url: string) => void;
  onOpenReport?: () => Promise<void> | void;
  onPreviewAndReset?: () => Promise<void> | void;
  isDrawerOpen?: boolean;
  onDrawerOpenChange?: (open: boolean) => void;
  onEditEquipment?: (roomId: string, updatedItem: EquipmentItem) => void;
  onSaveItemToDb?: (roomId: string, item: EquipmentItem) => Promise<boolean>;
  onSaveAllToDb?: () => Promise<boolean>;
  onDeleteEquipment?: (roomId: string, itemId: string) => void;
  onClearAllEquipment?: () => void;
  onPassAllEquipment?: () => void;
  onClearAllEquipmentChecks?: () => void;
  onResetEquipmentToStandard?: () => Promise<{
    ok: boolean;
    error?: string;
    deletedCount?: number;
    writtenCount?: number;
    offlineFallback?: boolean;
  }>;
  canEditStructure?: boolean;
}

export const FloorMap: React.FC<FloorMapProps> = React.memo(({
  rooms,
  equipment,
  globalChecks,
  selectedRoomId = null,
  onSelectRoom,
  theme = 'light',
  onToggleCheck,
  onUpdateNote,
  onZoomImage,
  onOpenReport,
  onPreviewAndReset,
  isDrawerOpen: controlledDrawerOpen,
  onDrawerOpenChange,
  onEditEquipment,
  onSaveItemToDb,
  onSaveAllToDb,
  onDeleteEquipment,
  onClearAllEquipment,
  onPassAllEquipment,
  onClearAllEquipmentChecks,
  onResetEquipmentToStandard,
  canEditStructure = true,
}) => {
  const isDark = theme === 'dark';
  const [searchTerm, setSearchTerm] = useState('');
  const [zoomScale, setZoomScale] = useState<number>(1.0);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [isSavingAllToDb, setIsSavingAllToDb] = useState<boolean>(false);
  const [roomFilterMode, setRoomFilterMode] = useState<'pending' | 'defective' | 'all'>('all');
  const [rightStatusFilter, setRightStatusFilter] = useState<'all' | 'pending' | 'normal' | 'damaged' | 'missing'>('all');
  const [viewMode, setViewMode] = useState<'map' | 'list'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 1024 ? 'list' : 'map'
  );
  const [expandedRoomIds, setExpandedRoomIds] = useState<Record<string, boolean>>({});
  const [isOverflowMenuOpen, setIsOverflowMenuOpen] = useState(false);
  const [openEqMenuKey, setOpenEqMenuKey] = useState<string | null>(null);
  const [eqMenuAnchorEl, setEqMenuAnchorEl] = useState<HTMLElement | null>(null);
  const [pendingBulkAction, setPendingBulkAction] = useState<'pass_all' | 'clear_checks' | null>(null);
  const overflowMenuRef = useRef<HTMLDivElement>(null);
  const [fitScale, setFitScale] = useState<number>(0.55);
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : false
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(min-width: 1024px)');
    const sync = () => setIsDesktop(mq.matches);
    sync();
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', sync);
      return () => mq.removeEventListener('change', sync);
    }
    mq.addListener(sync);
    return () => mq.removeListener(sync);
  }, []);

  const containerRef = useRef<HTMLDivElement>(null);
  const checklistPanelRef = useRef<HTMLDivElement>(null);
  const initialTouchDistanceRef = useRef<number | null>(null);
  const initialScaleRef = useRef<number>(1.0);
  const dragStartRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const panStartRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragMovedRef = useRef<boolean>(false);

  const panRef = useRef(pan);
  panRef.current = pan;
  const zoomScaleRef = useRef(zoomScale);
  zoomScaleRef.current = zoomScale;
  const isDraggingRef = useRef(isDragging);
  isDraggingRef.current = isDragging;

  const activeRoomId = selectedRoomId || '';

  // Right Slide-Over Inspection Drawer State (supports controlled state for history Back navigation)
  const [internalDrawerOpen, setInternalDrawerOpen] = useState<boolean>(false);
  const isInspectionDrawerOpen =
    controlledDrawerOpen !== undefined ? controlledDrawerOpen : internalDrawerOpen;

  const setDrawerOpen = (open: boolean) => {
    if (onDrawerOpenChange) {
      onDrawerOpenChange(open);
    } else {
      setInternalDrawerOpen(open);
    }
  };

  // Room Equipment Edit & Delete Modals (all 12 fields supported)
  const [editingEq, setEditingEq] = useState<EquipmentItem | null>(null);
  const [editEqName, setEditEqName] = useState('');
  const [editEqNo, setEditEqNo] = useState('');
  const [editEqCode, setEditEqCode] = useState('');
  const [editEqSap, setEditEqSap] = useState('');
  const [editEqSpec, setEditEqSpec] = useState('');
  const [editEqSource, setEditEqSource] = useState('');
  const [editEqDate, setEditEqDate] = useState('');
  const [editEqQty, setEditEqQty] = useState('1');
  const [editEqTax, setEditEqTax] = useState('');
  const [editEqPrice, setEditEqPrice] = useState('');
  const [editEqRoomId, setEditEqRoomId] = useState('');
  const [editEqLocation, setEditEqLocation] = useState('');
  const [editEqStatus, setEditEqStatus] = useState('ปกติ');
  const [editEqStatusNote, setEditEqStatusNote] = useState('');
  const [editEqError, setEditEqError] = useState('');
  const [eqToDelete, setEqToDelete] = useState<{ item: EquipmentItem; key: string } | null>(null);

  // Equipment Detail Modal state
  const [viewingDetailItem, setViewingDetailItem] = useState<{
    item: EquipmentItem;
    result?: string;
    val?: string;
    note?: string;
  } | null>(null);

  // Drawer Search Term
  const [drawerSearchTerm, setDrawerSearchTerm] = useState('');

  // Add Missing Sequence Mode
  const [isAddingMissing, setIsAddingMissing] = useState(false);

  // Right-click Context Menu for Equipment Cards
  const [eqContextMenuState, setEqContextMenuState] = useState<{
    x: number;
    y: number;
    roomId: string;
    item: EquipmentItem;
    itemKey: string;
  } | null>(null);

  // 100% Completion alert modal state
  const [showCompletionModal, setShowCompletionModal] = useState(false);
  const [isConfirmingPreview, setIsConfirmingPreview] = useState(false);

  // Standard 91 Equipment Master Reset Modal & Feedback
  const [confirmResetEquipment, setConfirmResetEquipment] = useState(false);
  const [isResettingEquipment, setIsResettingEquipment] = useState(false);
  const [resetEquipmentFeedback, setResetEquipmentFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  useHistoryLayer({
    id: 'floormap-edit-eq',
    isOpen: Boolean(editingEq),
    priority: 2,
    onClose: () => {
      setEditingEq(null);
      setIsAddingMissing(false);
    },
  });

  useHistoryLayer({
    id: 'floormap-detail-eq',
    isOpen: Boolean(viewingDetailItem),
    priority: 2,
    onClose: () => setViewingDetailItem(null),
  });

  useHistoryLayer({
    id: 'floormap-completion-modal',
    isOpen: showCompletionModal,
    priority: 2,
    onClose: () => {
      if (!isConfirmingPreview) setShowCompletionModal(false);
    },
  });

  useHistoryLayer({
    id: 'floormap-confirm-delete',
    isOpen: Boolean(eqToDelete),
    priority: 1,
    onClose: () => setEqToDelete(null),
  });

  useHistoryLayer({
    id: 'floormap-reset-master',
    isOpen: confirmResetEquipment,
    priority: 2,
    onClose: () => {
      if (!isResettingEquipment) setConfirmResetEquipment(false);
    },
  });

  useHistoryLayer({
    id: 'floormap-bulk-action',
    isOpen: Boolean(pendingBulkAction),
    priority: 2,
    onClose: () => setPendingBulkAction(null),
  });

  // Close 3-dot overflow menu when clicking outside
  useEffect(() => {
    if (!isOverflowMenuOpen) return;
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      if (overflowMenuRef.current && !overflowMenuRef.current.contains(e.target as Node)) {
        setIsOverflowMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOverflowMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown, { passive: true });
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [isOverflowMenuOpen]);

  // Notify App.tsx when any FloorMap drawer or modal is active so floating bars and header hide cleanly
  useEffect(() => {
    const anyModal = Boolean(
      isInspectionDrawerOpen ||
        editingEq ||
        eqToDelete ||
        viewingDetailItem ||
        showCompletionModal ||
        confirmResetEquipment ||
        pendingBulkAction
    );
    window.dispatchEvent(new CustomEvent('modal_state_change', { detail: { open: anyModal } }));
  }, [
    isInspectionDrawerOpen,
    editingEq,
    eqToDelete,
    viewingDetailItem,
    showCompletionModal,
    confirmResetEquipment,
    pendingBulkAction,
  ]);

  // Clear lingering sub-modals and drawer search whenever the inspection drawer closes
  useEffect(() => {
    if (!isInspectionDrawerOpen) {
      setViewingDetailItem(null);
      setEditingEq(null);
      setEqToDelete(null);
      setIsAddingMissing(false);
      setDrawerSearchTerm('');
    }
  }, [isInspectionDrawerOpen]);

  const openEditEqModal = (item: EquipmentItem) => {
    setIsAddingMissing(false);
    setEditingEq(item);
    setEditEqName(item.name || '');
    setEditEqNo(item.orderNo || item.no || item.orderNumber || '');
    setEditEqCode(item.assetCode || item.code || '');
    setEditEqSap(item.sapCode || item.sap || '');
    setEditEqSpec(item.spec || '');
    setEditEqSource(item.source || '');
    setEditEqDate(item.date || '');
    setEditEqQty(String(item.qty || '1'));
    setEditEqTax(String(item.tax || ''));
    setEditEqPrice(String(item.price || ''));
    setEditEqRoomId(item.roomId || panelRoomId);
    setEditEqLocation(item.location || currentRoomDef?.n || panelRoomId);

    const itemKey = item.id || `${panelRoomId}_${item.orderNo || item.no || ''}`;
    const altKey = `${currentRoomDef?.n || panelRoomId}|${item.name}|${item.assetCode || item.code || ''}`;
    const check = currentRoomChecks[itemKey] || currentRoomChecks[altKey];
    setEditEqStatus(check?.result || item.status || 'ปกติ');
    setEditEqStatusNote(item.statusNote || item.note || check?.note || '');
    setEditEqError('');
  };

  const openAddMissingModal = (prefillOrderNum?: number) => {
    const orderStr = prefillOrderNum ? String(prefillOrderNum) : '';
    const defaultRoomObj =
      rooms.find((r) => r.m && r.id === panelRoomId) || rooms.find((r) => r.m);
    const defaultRoom = defaultRoomObj?.id || 'anes';
    const defaultLoc = defaultRoomObj?.n || defaultRoom;
    setIsAddingMissing(true);
    setEditingEq({
      id: orderStr ? `eq_reg_${orderStr.padStart(4, '0')}` : generateSafeId('eq_manual'),
      name: '',
      orderNo: orderStr,
      no: orderStr,
      orderNumber: orderStr,
      assetCode: '',
      code: '',
      sapCode: '',
      sap: '',
      spec: '',
      source: 'เงินบำรุง',
      date: '',
      qty: '1',
      tax: '7',
      price: '',
      roomId: defaultRoom,
      location: defaultLoc,
      type: 'room',
      status: 'ปกติ',
      statusNote: 'ใช้งานได้',
    });
    setEditEqName('');
    setEditEqNo(orderStr);
    setEditEqCode('');
    setEditEqSap('');
    setEditEqSpec('');
    setEditEqSource('เงินบำรุง');
    setEditEqDate('');
    setEditEqQty('1');
    setEditEqTax('7');
    setEditEqPrice('');
    setEditEqRoomId(defaultRoom);
    setEditEqLocation(defaultLoc);
    setEditEqStatus('ปกติ');
    setEditEqStatusNote('ใช้งานได้');
    setEditEqError('');
  };

  const handleSaveEqEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEq) return;
    if (isAddingMissing && !canEditStructure) return;
    const structureLocked = !canEditStructure && !isAddingMissing;
    const resolvedName = structureLocked ? editingEq.name : editEqName.trim();
    if (!resolvedName) {
      setEditEqError('กรุณากรอกชื่อครุภัณฑ์');
      return;
    }
    const targetRoomId = structureLocked ? (editingEq.roomId || panelRoomId) : (editEqRoomId || panelRoomId);
    const targetRoomDef = rooms.find((r) => r.id === targetRoomId) || currentRoomDef;
    const numericOrder = parseInt(editEqNo.trim().replace(/\D/g, ''), 10);
    const candidateRegId = !isNaN(numericOrder)
      ? `eq_reg_${String(numericOrder).padStart(4, '0')}`
      : '';
    const existingIds = new Set(
      Object.values(equipment || {}).flatMap((arr) =>
        (Array.isArray(arr) ? arr : []).map((it) => it.id).filter(Boolean)
      )
    );
    const resolvedId = isAddingMissing
      ? candidateRegId && !existingIds.has(candidateRegId)
        ? candidateRegId
        : generateSafeId('eq_manual')
      : editingEq.id || (editEqNo.trim() ? `${targetRoomId}_${editEqNo.trim()}` : generateSafeId(targetRoomId));

    const cleanNo = editEqNo.trim();
    const cleanCode = editEqCode.trim();
    const cleanSap = editEqSap.trim();
    const cleanLoc = editEqLocation.trim() || targetRoomDef?.n || targetRoomId;
    const cleanStatusNote = editEqStatusNote.trim();

    const updated: EquipmentItem = structureLocked
      ? {
          ...editingEq,
          id: resolvedId,
          status: editEqStatus,
          ...(cleanStatusNote ? { statusNote: cleanStatusNote, note: cleanStatusNote } : {}),
          type: 'room',
        }
      : {
          ...editingEq,
          id: resolvedId,
          name: resolvedName,
          orderNo: cleanNo,
          no: cleanNo,
          orderNumber: cleanNo,
          assetCode: cleanCode,
          code: cleanCode,
          sapCode: cleanSap,
          sap: cleanSap,
          spec: editEqSpec.trim(),
          source: editEqSource.trim(),
          date: editEqDate.trim(),
          qty: editEqQty.trim() || '1',
          tax: editEqTax.trim(),
          price: editEqPrice.trim(),
          roomId: targetRoomId,
          location: cleanLoc,
          status: editEqStatus,
          statusNote: cleanStatusNote,
          note: cleanStatusNote,
          type: 'room',
        };
    onEditEquipment?.(isAddingMissing ? targetRoomId : panelRoomId, updated);

    // Sync inspection check state if applicable
    if (onToggleCheck && editEqStatus && (editEqStatus === 'ปกติ' || editEqStatus === 'ผิดปกติ')) {
      onToggleCheck(
        targetRoomId,
        resolvedId,
        editEqStatus as 'ปกติ' | 'ผิดปกติ',
        updated.name,
        undefined,
        true
      );
    }

    setEditingEq(null);
    setIsAddingMissing(false);
  };

  const handleConfirmDeleteEq = () => {
    if (!eqToDelete) return;
    onDeleteEquipment?.(panelRoomId, eqToDelete.key);
    setEqToDelete(null);
  };

  const handleOpenRoomDrawer = (roomId: string) => {
    onSelectRoom(roomId);
    setDrawerOpen(true);
  };

  const handleCloseRoomDrawer = () => {
    setDrawerOpen(false);
  };

  const handleZoomIn = () => {
    setZoomScale((prev) => Math.min(Number((prev + 0.15).toFixed(2)), 3.5));
  };

  const handleZoomOut = () => {
    setZoomScale((prev) => Math.max(Number((prev - 0.15).toFixed(2)), 0.25));
  };

  const handleResetZoom = () => {
    setZoomScale(1.0);
    setPan({ x: 0, y: 0 });
  };

  const allOperationalRooms = useMemo(() => rooms.filter((r) => Boolean(r.m)), [rooms]);

  const interactiveRooms = useMemo(() => {
    return allOperationalRooms.filter((r) => {
      const list = (equipment[r.id] || []).filter((it) => isValidInventoryItem(it));
      return list.length > 0;
    });
  }, [allOperationalRooms, equipment]);

  const defaultRoomId = useMemo(() => {
    if (interactiveRooms.some((r) => r.id === 'or1')) return 'or1';
    return interactiveRooms[0]?.id || allOperationalRooms[0]?.id || 'anes';
  }, [interactiveRooms, allOperationalRooms]);

  const effectiveRoomId = activeRoomId || defaultRoomId;
  const panelRoomId = isDesktop ? effectiveRoomId : activeRoomId;

  useEffect(() => {
    setDrawerSearchTerm('');
  }, [panelRoomId]);

  const roomStatsMap = useMemo(() => {
    const stats: Record<
      string,
      {
        room: RoomDef;
        total: number;
        checked: number;
        normal: number;
        defective: number;
        remaining: number;
        isCompleted: boolean;
        hasDefect: boolean;
      }
    > = {};

    allOperationalRooms.forEach((r) => {
      const seenRoomIds = new Set<string>();
      const list = (equipment[r.id] || []).filter((it) => {
        if (!isValidInventoryItem(it)) return false;
        if (it.id) {
          if (seenRoomIds.has(it.id)) return false;
          seenRoomIds.add(it.id);
        }
        return true;
      });
      const rTotal = list.length;
      const rChecks = globalChecks[r.id] || {};
      let checked = 0;
      let normal = 0;
      let defective = 0;

      list.forEach((it, idx) => {
        const itemKey = it.id || `${r.id}_${idx}`;
        const altKey = `${r.n}|${it.name}|${it.code || ''}`;
        const st = rChecks[itemKey] || rChecks[altKey];

        if (st && st.result) {
          checked++;
          if (st.result === 'ปกติ') normal++;
          if (st.result === 'ผิดปกติ') defective++;
        }
      });

      const remaining = Math.max(0, rTotal - checked);
      const isCompleted = rTotal > 0 && remaining === 0;
      const hasDefect = defective > 0;

      stats[r.id] = {
        room: r,
        total: rTotal,
        checked,
        normal,
        defective,
        remaining,
        isCompleted,
        hasDefect,
      };
    });

    return stats;
  }, [allOperationalRooms, equipment, globalChecks]);

  // Rooms that miss or need inspection
  const pendingRooms = useMemo(() => {
    return interactiveRooms.filter((r) => {
      const st = roomStatsMap[r.id];
      return st && !st.isCompleted;
    });
  }, [interactiveRooms, roomStatsMap]);

  const defectiveRooms = useMemo(() => {
    return interactiveRooms.filter((r) => {
      const st = roomStatsMap[r.id];
      return st && st.hasDefect;
    });
  }, [interactiveRooms, roomStatsMap]);

  // Selected Room Data & Items
  const currentRoomDef = useMemo(() => {
    if (!panelRoomId) return null;
    return rooms.find((r) => r.id === panelRoomId) || null;
  }, [rooms, panelRoomId]);

  const currentRoomItems = useMemo(() => {
    if (!panelRoomId) return [];
    const seen = new Set<string>();
    return (equipment[panelRoomId] || []).filter((it) => {
      if (!isValidInventoryItem(it)) return false;
      if (it.id) {
        if (seen.has(it.id)) return false;
        seen.add(it.id);
      }
      return true;
    });
  }, [equipment, panelRoomId]);

  const currentRoomChecks = useMemo(() => {
    if (!panelRoomId) return {};
    return globalChecks[panelRoomId] || {};
  }, [globalChecks, panelRoomId]);

  const currentRoomStat = panelRoomId ? roomStatsMap[panelRoomId] : undefined;

  // Quick action: 3-State Toggle Mark All Items in Active Room (Toggle between All Normal and Reset)
  const isRoomAllPassed = useMemo(() => {
    if (currentRoomItems.length === 0) return false;
    return currentRoomItems.every((item, idx) => {
      const itemKey = item.id || `${panelRoomId}_${idx}`;
      const altKey = `${currentRoomDef?.n || panelRoomId}|${item.name}|${item.code || ''}`;
      const check = currentRoomChecks[itemKey] || currentRoomChecks[altKey];
      return check?.result === 'ปกติ';
    });
  }, [currentRoomItems, currentRoomChecks, panelRoomId, currentRoomDef]);

  const handleToggleMarkAllRoom = () => {
    if (!onToggleCheck || !panelRoomId) return;
    if (isRoomAllPassed) {
      currentRoomItems.forEach((eq, idx) => {
        const itemKey = eq.id || `${panelRoomId}_${idx}`;
        onToggleCheck(panelRoomId, itemKey, '', eq.name, undefined, true, '');
      });
    } else {
      currentRoomItems.forEach((eq, idx) => {
        const itemKey = eq.id || `${panelRoomId}_${idx}`;
        onToggleCheck(panelRoomId, itemKey, 'ปกติ', eq.name, undefined, true);
      });
    }
  };

  // Detect 100% completion across all interactive rooms and prompt for Preview
  const overallEquipmentStats = useMemo(() => {
    let total = 0;
    let checked = 0;
    let normal = 0;
    let defective = 0;
    interactiveRooms.forEach((r) => {
      const st = roomStatsMap[r.id];
      if (st) {
        total += st.total;
        checked += st.checked;
        normal += st.normal;
        defective += st.defective;
      }
    });
    const pending = Math.max(0, total - checked);
    return { total, checked, normal, defective, pending };
  }, [interactiveRooms, roomStatsMap]);

  const prevAllCheckedRef = useRef<boolean>(false);
  useEffect(() => {
    const isNowAllChecked =
      overallEquipmentStats.total > 0 &&
      overallEquipmentStats.checked === overallEquipmentStats.total;
    if (!prevAllCheckedRef.current && isNowAllChecked) {
      setShowCompletionModal(true);
    }
    prevAllCheckedRef.current = isNowAllChecked;
  }, [overallEquipmentStats.total, overallEquipmentStats.checked]);

  // Missing Sequence Detector across all equipment items
  const missingSequenceInfo = useMemo(() => {
    const nums: number[] = [];
    Object.values(equipment).forEach((roomList) => {
      if (!Array.isArray(roomList)) return;
      roomList.forEach((it) => {
        const raw = String(it.orderNo || it.orderNumber || it.no || '').trim();
        const parsed = parseInt(raw.replace(/\D/g, ''), 10);
        if (!isNaN(parsed) && parsed > 0 && parsed < 5000) {
          nums.push(parsed);
        }
      });
    });
    if (nums.length === 0) {
      return { maxOrder: 0, totalItems: 0, missingNumbers: [] as number[] };
    }
    const maxOrder = Math.max(...nums);
    const existingSet = new Set(nums);
    const missingNumbers: number[] = [];
    for (let i = 1; i <= maxOrder; i++) {
      if (!existingSet.has(i)) {
        missingNumbers.push(i);
      }
    }
    return { maxOrder, totalItems: nums.length, missingNumbers };
  }, [equipment]);

  const displayedDrawerItems = useMemo(() => {
    if (!drawerSearchTerm.trim()) return currentRoomItems;
    const q = drawerSearchTerm.trim().toLowerCase();
    return currentRoomItems.filter((it) => {
      const name = (it.name || '').toLowerCase();
      const no = String(it.orderNo || it.no || it.orderNumber || '').toLowerCase();
      const code = (it.assetCode || it.code || '').toLowerCase();
      const sap = (it.sapCode || it.sap || '').toLowerCase();
      const spec = (it.spec || '').toLowerCase();
      const brandModel = (it.brandModel || '').toLowerCase();
      const loc = (it.location || '').toLowerCase();
      const note = (it.statusNote || it.note || '').toLowerCase();
      return (
        name.includes(q) ||
        no.includes(q) ||
        code.includes(q) ||
        sap.includes(q) ||
        spec.includes(q) ||
        brandModel.includes(q) ||
        loc.includes(q) ||
        note.includes(q)
      );
    });
  }, [currentRoomItems, drawerSearchTerm]);

  const rightStatusCounts = useMemo(() => {
    let pending = 0;
    let normal = 0;
    let damaged = 0;
    let missing = 0;
    currentRoomItems.forEach((item, idx) => {
      const itemKey = item.id || `${panelRoomId}_${idx}`;
      const altKey = `${currentRoomDef?.n || panelRoomId}|${item.name}|${item.code || ''}`;
      const check = currentRoomChecks[itemKey] || currentRoomChecks[altKey];
      const res = check?.result || '';
      if (!res) {
        pending++;
      } else if (res === 'ปกติ') {
        normal++;
      } else if (res === 'ผิดปกติ') {
        if (check?.val === 'ไม่พบ' || (!check?.val && String(check?.note || '').trim().startsWith('ไม่พบ'))) {
          missing++;
        } else {
          damaged++;
        }
      }
    });
    return {
      all: currentRoomItems.length,
      pending,
      normal,
      damaged,
      missing,
    };
  }, [currentRoomItems, currentRoomChecks, panelRoomId, currentRoomDef]);

  const displayedRightItems = useMemo(() => {
    return displayedDrawerItems.filter((item, idx) => {
      if (rightStatusFilter === 'all') return true;
      const realIdx = currentRoomItems.indexOf(item);
      const resolvedIdx = realIdx >= 0 ? realIdx : idx;
      const itemKey = item.id || `${panelRoomId}_${resolvedIdx}`;
      const altKey = `${currentRoomDef?.n || panelRoomId}|${item.name}|${item.code || ''}`;
      const check = currentRoomChecks[itemKey] || currentRoomChecks[altKey];
      const res = check?.result || '';
      const isMissing =
        res === 'ผิดปกติ' &&
        (check?.val === 'ไม่พบ' || (!check?.val && String(check?.note || '').trim().startsWith('ไม่พบ')));
      if (rightStatusFilter === 'pending') return !res;
      if (rightStatusFilter === 'normal') return res === 'ปกติ';
      if (rightStatusFilter === 'missing') return isMissing;
      if (rightStatusFilter === 'damaged') return res === 'ผิดปกติ' && !isMissing;
      return true;
    });
  }, [displayedDrawerItems, rightStatusFilter, currentRoomItems, panelRoomId, currentRoomDef, currentRoomChecks]);

  const isRoomGroupedView = viewMode === 'list';

  // Room-Grouped Sections for List Mode and Filter Mode ('pending' / 'defective')
  const roomGroupedSections = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const sections: Array<{
      room: RoomDef;
      stat: (typeof roomStatsMap)[string];
      items: Array<{
        item: EquipmentItem;
        itemKey: string;
        check?: CheckItemState;
        idx: number;
      }>;
    }> = [];

    interactiveRooms.forEach((r) => {
      const seenRoomIds = new Set<string>();
      const list = (equipment[r.id] || []).filter((it) => {
        if (!isValidInventoryItem(it)) return false;
        if (it.id) {
          if (seenRoomIds.has(it.id)) return false;
          seenRoomIds.add(it.id);
        }
        return true;
      });
      const rChecks = globalChecks[r.id] || {};
      const matchedItems: Array<{
        item: EquipmentItem;
        itemKey: string;
        check?: CheckItemState;
        idx: number;
      }> = [];

      list.forEach((it, idx) => {
        const itemKey = it.id || `${r.id}_${idx}`;
        const altKey = `${r.n}|${it.name}|${it.code || ''}`;
        const chk = rChecks[itemKey] || rChecks[altKey];
        const result = chk?.result || '';

        if (roomFilterMode === 'pending' && result) return;
        if (roomFilterMode === 'defective' && result !== 'ผิดปกติ') return;

        if (q) {
          const name = (it.name || '').toLowerCase();
          const no = String(it.orderNo || it.no || it.orderNumber || '').toLowerCase();
          const code = (it.assetCode || it.code || '').toLowerCase();
          const sap = (it.sapCode || it.sap || '').toLowerCase();
          const spec = (it.spec || '').toLowerCase();
          const loc = (it.location || '').toLowerCase();
          const note = (it.statusNote || it.note || '').toLowerCase();
          const roomN = (r.n || r.id).toLowerCase();
          if (
            !name.includes(q) &&
            !no.includes(q) &&
            !code.includes(q) &&
            !sap.includes(q) &&
            !spec.includes(q) &&
            !loc.includes(q) &&
            !note.includes(q) &&
            !roomN.includes(q)
          ) {
            return;
          }
        }
        matchedItems.push({ item: it, itemKey, check: chk, idx });
      });

      if (matchedItems.length > 0) {
        const st = roomStatsMap[r.id] || {
          room: r,
          total: list.length,
          checked: 0,
          normal: 0,
          defective: 0,
          remaining: list.length,
          isCompleted: false,
          hasDefect: false,
        };
        sections.push({ room: r, stat: st, items: matchedItems });
      }
    });

    return sections;
  }, [interactiveRooms, equipment, globalChecks, roomFilterMode, searchTerm, roomStatsMap]);

  const totalGroupedItemsCount = useMemo(
    () => roomGroupedSections.reduce((sum, sec) => sum + sec.items.length, 0),
    [roomGroupedSections]
  );

  const handleMarkRoomAllNormal = (roomId: string) => {
    if (!onToggleCheck) return;
    const seen = new Set<string>();
    const list = (equipment[roomId] || []).filter((it) => {
      if (!isValidInventoryItem(it)) return false;
      if (it.id) {
        if (seen.has(it.id)) return false;
        seen.add(it.id);
      }
      return true;
    });
    if (list.length === 0) return;

    const rDef = rooms.find((rm) => rm.id === roomId);
    const rChecks = globalChecks[roomId] || {};
    const allNormal = list.every((it, idx) => {
      const itemKey = it.id || `${roomId}_${idx}`;
      const altKey = `${rDef?.n || roomId}|${it.name}|${it.code || ''}`;
      return (rChecks[itemKey] || rChecks[altKey])?.result === 'ปกติ';
    });

    list.forEach((eq, idx) => {
      const itemKey = eq.id || `${roomId}_${idx}`;
      if (allNormal) {
        onToggleCheck(roomId, itemKey, '', eq.name, undefined, true, '');
      } else {
        onToggleCheck(roomId, itemKey, 'ปกติ', eq.name, undefined, true, '1');
      }
    });
  };

  // Auto-fit spatial architectural canvas inside container width/height
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateScale = () => {
      const w = el.clientWidth;
      if (w <= 0) return;
      const widthScale = (w - 16) / FLOOR_WORLD_W;
      const isLgViewport = typeof window !== 'undefined' && window.innerWidth >= 1024;
      const maxDesktopHeightScale = isLgViewport
        ? 760 / FLOOR_WORLD_H
        : w >= 768
        ? 720 / FLOOR_WORLD_H
        : 620 / FLOOR_WORLD_H;
      const next = Math.min(widthScale, maxDesktopHeightScale, 0.88);
      setFitScale(Math.max(0.24, Number(next.toFixed(4))));
    };
    updateScale();
    if (typeof ResizeObserver !== 'undefined') {
      const obs = new ResizeObserver(updateScale);
      obs.observe(el);
      return () => obs.disconnect();
    }
    window.addEventListener('resize', updateScale);
    return () => window.removeEventListener('resize', updateScale);
  }, [roomFilterMode, viewMode, isDesktop]);

  // Keyboard shortcut support
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeEl = document.activeElement;
      if (activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA')) {
        return;
      }

      if (e.ctrlKey || e.metaKey) {
        if (e.key === '+' || e.key === '=' || e.key === 'Add') {
          e.preventDefault();
          handleZoomIn();
        } else if (e.key === '-' || e.key === '_' || e.key === 'Subtract') {
          e.preventDefault();
          handleZoomOut();
        } else if (e.key === '0') {
          e.preventDefault();
          handleResetZoom();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Map touch & wheel listeners (wheel zoom with Ctrl/Meta or pinch on touch; allow normal vertical page scroll when not dragging zoomed map)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const handleWheelEvent = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      e.stopPropagation();

      const delta = e.deltaY;
      setZoomScale((prev) => {
        const step = delta < 0 ? 0.12 : -0.12;
        return Number(Math.min(Math.max(prev + step, 0.25), 3.0).toFixed(2));
      });
    };

    const handleTouchStartNative = (e: TouchEvent) => {
      if (e.touches.length === 1) {
        const touch = e.touches[0];
        setIsDragging(true);
        dragMovedRef.current = false;
        dragStartRef.current = { x: touch.clientX, y: touch.clientY };
        panStartRef.current = { ...panRef.current };
        initialTouchDistanceRef.current = null;
      } else if (e.touches.length === 2) {
        setIsDragging(false);
        const touch1 = e.touches[0];
        const touch2 = e.touches[1];
        const dist = Math.hypot(
          touch1.clientX - touch2.clientX,
          touch1.clientY - touch2.clientY
        );
        initialTouchDistanceRef.current = dist;
        initialScaleRef.current = zoomScaleRef.current;
      }
    };

    const handleTouchMoveNative = (e: TouchEvent) => {
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();

      if (e.touches.length === 1 && isDraggingRef.current) {
        const touch = e.touches[0];
        const dx = touch.clientX - dragStartRef.current.x;
        const dy = touch.clientY - dragStartRef.current.y;
        if (Math.hypot(dx, dy) > 4) {
          dragMovedRef.current = true;
        }
        setPan({
          x: panStartRef.current.x + dx,
          y: panStartRef.current.y + dy,
        });
      } else if (e.touches.length === 2 && initialTouchDistanceRef.current !== null) {
        const touch1 = e.touches[0];
        const touch2 = e.touches[1];
        const dist = Math.hypot(
          touch1.clientX - touch2.clientX,
          touch1.clientY - touch2.clientY
        );
        if (initialTouchDistanceRef.current > 0) {
          const factor = dist / initialTouchDistanceRef.current;
          const newScale = Number((initialScaleRef.current * factor).toFixed(2));
          setZoomScale(Math.min(Math.max(newScale, 0.25), 3.0));
        }
      }
    };

    const handleTouchEndNative = () => {
      setIsDragging(false);
      initialTouchDistanceRef.current = null;
    };

    el.addEventListener('wheel', handleWheelEvent, { passive: false });
    el.addEventListener('touchstart', handleTouchStartNative, { passive: false });
    el.addEventListener('touchmove', handleTouchMoveNative, { passive: false });
    el.addEventListener('touchend', handleTouchEndNative, { passive: false });
    el.addEventListener('touchcancel', handleTouchEndNative, { passive: false });

    return () => {
      el.removeEventListener('wheel', handleWheelEvent);
      el.removeEventListener('touchstart', handleTouchStartNative);
      el.removeEventListener('touchmove', handleTouchMoveNative);
      el.removeEventListener('touchend', handleTouchEndNative);
      el.removeEventListener('touchcancel', handleTouchEndNative);
    };
  }, []);

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    setIsDragging(true);
    dragMovedRef.current = false;
    dragStartRef.current = { x: e.clientX, y: e.clientY };
    panStartRef.current = { ...pan };
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    if (Math.hypot(dx, dy) > 4) {
      dragMovedRef.current = true;
    }
    setPan({
      x: panStartRef.current.x + dx,
      y: panStartRef.current.y + dy,
    });
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  // Search matches
  const matches: Array<{ room: RoomDef; item: EquipmentItem }> = [];
  const hitRooms: Record<string, boolean> = {};

  if (searchTerm.trim()) {
    const q = searchTerm.trim().toLowerCase();
    rooms.forEach((r) => {
      if (!r.m) return;
      const rEq = equipment[r.id] || [];
      rEq.forEach((it) => {
        const name = (it.name || '').toLowerCase();
        const no = String(it.orderNo || it.no || it.orderNumber || '').toLowerCase();
        const code = (it.assetCode || it.code || '').toLowerCase();
        const sap = (it.sapCode || it.sap || '').toLowerCase();
        const spec = (it.spec || '').toLowerCase();
        const loc = (it.location || '').toLowerCase();
        const note = (it.statusNote || it.note || '').toLowerCase();
        if (
          name.includes(q) ||
          no.includes(q) ||
          code.includes(q) ||
          sap.includes(q) ||
          spec.includes(q) ||
          loc.includes(q) ||
          note.includes(q)
        ) {
          matches.push({ room: r, item: it });
          hitRooms[r.id] = true;
        }
      });
    });
  }

  const handleRoomClick = (roomId: string) => {
    if (dragMovedRef.current) return;
    if (isDesktop) {
      onSelectRoom(roomId);
      if (checklistPanelRef.current) {
        checklistPanelRef.current.scrollTop = 0;
      }
      return;
    }
    handleOpenRoomDrawer(roomId);
  };

  const renderMinimalEquipmentCard = (
    roomId: string,
    item: EquipmentItem,
    itemKey: string,
    resolvedIdx: number,
    check?: CheckItemState
  ) => {
    const isOk = check?.result === 'ปกติ';
    const isBad = check?.result === 'ผิดปกติ';
    const isNotFound =
      isBad && (check?.val === 'ไม่พบ' || (!check?.val && String(check?.note || '').trim().startsWith('ไม่พบ')));
    const isDamaged = isBad && !isNotFound;
    const displayAssetCode = (item.assetCode || item.code || '').trim();
    const displaySapCode = (item.sapCode || item.sap || '').trim();
    const displaySpec = (item.spec || item.brandModel || '').trim();
    const subParts: string[] = [];
    if (displayAssetCode && displayAssetCode !== '-') subParts.push(`พัสดุ: ${displayAssetCode}`);
    if (displaySapCode && displaySapCode !== '-') subParts.push(`SAP: ${displaySapCode}`);
    if (subParts.length === 0 && displaySpec && displaySpec !== '-') subParts.push(displaySpec);

    return (
      <div
        key={`${roomId}__${itemKey}__${resolvedIdx}`}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setEqContextMenuState({ x: e.clientX, y: e.clientY, roomId, item, itemKey });
        }}
        className={`p-3.5 rounded-2xl transition-[background-image,box-shadow,transform] duration-200 list-card-perf space-y-2.5 text-slate-900 dark:text-[#E3E3E3] ${
          isNotFound
            ? 'card-surface-missing'
            : isDamaged
            ? 'card-surface-bad'
            : isOk
            ? 'card-surface-ok'
            : 'card-surface-default'
        }`}
      >
        <div className="flex items-start justify-between gap-2.5">
          <button
            type="button"
            onClick={() =>
              setViewingDetailItem({
                item,
                result: check?.result,
                val: check?.val,
                note: check?.note,
              })
            }
            className="min-w-0 flex-1 text-left cursor-pointer group"
          >
            <h4 className="font-semibold text-sm sm:text-[15px] text-slate-900 dark:text-[#F1F3F5] leading-snug group-hover:text-slate-700 dark:group-hover:text-white transition-colors">
              <span className="text-slate-400 dark:text-[#A3A8AE] font-mono text-[13px] mr-1.5 tabular-nums">
                {item.orderNo || item.no ? `${item.orderNo || item.no}.` : `${resolvedIdx + 1}.`}
              </span>
              {item.name}
            </h4>
            {subParts.length > 0 && (
              <p className="text-[11px] font-mono text-slate-500 dark:text-[#A3A8AE] truncate mt-0.5 tabular-nums">
                {subParts.join(' · ')}
              </p>
            )}
          </button>

          <div className="flex items-center gap-0.5 shrink-0">
            {item.img && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onZoomImage?.(item.img!);
                }}
                className="w-7 h-7 mr-1 rounded-md overflow-hidden border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-[#282A2C] shrink-0 cursor-pointer hover:opacity-85 transition"
                title="ดูรูปภาพครุภัณฑ์"
              >
                <img
                  src={item.img}
                  alt={item.name}
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </button>
            )}

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                const uid = `${roomId}__${itemKey}`;
                if (openEqMenuKey === uid) {
                  setOpenEqMenuKey(null);
                  setEqMenuAnchorEl(null);
                } else {
                  setEqMenuAnchorEl(e.currentTarget);
                  setOpenEqMenuKey(uid);
                }
              }}
              aria-label={`ตัวเลือก: ${item.name}`}
              aria-expanded={openEqMenuKey === `${roomId}__${itemKey}`}
              className="w-8 h-8 rounded-lg hover:bg-black/5 dark:hover:bg-white/[0.08] text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-[#E3E3E3] flex items-center justify-center transition cursor-pointer touch-manipulation"
              title="ตัวเลือก"
            >
              <MoreVertical size={15} />
            </button>

            <FloatingActionMenu
              isOpen={openEqMenuKey === `${roomId}__${itemKey}`}
              anchorEl={openEqMenuKey === `${roomId}__${itemKey}` ? eqMenuAnchorEl : null}
              itemName={item.name}
              isDefective={isDamaged}
              canDelete={Boolean(onDeleteEquipment)}
              onClose={() => {
                setOpenEqMenuKey(null);
                setEqMenuAnchorEl(null);
              }}
              onEdit={() => {
                if (roomId !== panelRoomId) onSelectRoom(roomId);
                openEditEqModal(item);
              }}
              onToggleDefect={() => {
                if (isDamaged) {
                  onToggleCheck?.(roomId, itemKey, '', item.name, undefined, true, '');
                } else {
                  onToggleCheck?.(roomId, itemKey, 'ผิดปกติ', item.name, undefined, true, 'ชำรุด');
                }
              }}
              onDelete={
                onDeleteEquipment
                  ? () => {
                      if (roomId !== panelRoomId) onSelectRoom(roomId);
                      setEqToDelete({ item, key: itemKey });
                    }
                  : undefined
              }
            />
          </div>
        </div>

        {/* Unified 3-State Segmented Action Control */}
        <div className="space-y-2">
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-black/[0.045] dark:bg-black/25">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (isOk) {
                  onToggleCheck?.(roomId, itemKey, '', item.name, undefined, true, '');
                } else {
                  onToggleCheck?.(roomId, itemKey, 'ปกติ', item.name, undefined, true, '1');
                }
              }}
              className={`py-1.5 px-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1 transition-[transform,background-color,color,box-shadow] duration-150 active:scale-[0.98] cursor-pointer select-none touch-manipulation whitespace-nowrap ${
                isOk
                  ? 'bg-[#2B6E4E] text-white dark:bg-[#2D5440] dark:text-[#E1F5E9] shadow-xs'
                  : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200'
              }`}
            >
              <Check size={13} strokeWidth={2.5} className="pointer-events-none shrink-0" />
              <span className="pointer-events-none">ใช้งานได้</span>
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (isDamaged) {
                  onToggleCheck?.(roomId, itemKey, '', item.name, undefined, true, '');
                } else {
                  onToggleCheck?.(roomId, itemKey, 'ผิดปกติ', item.name, undefined, true, 'ชำรุด');
                }
              }}
              className={`py-1.5 px-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1 transition-[transform,background-color,color,box-shadow] duration-150 active:scale-[0.98] cursor-pointer select-none touch-manipulation whitespace-nowrap ${
                isDamaged
                  ? 'bg-[#9E3F47] text-white dark:bg-[#612B30] dark:text-[#FADFE2] shadow-xs'
                  : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200'
              }`}
            >
              <X size={13} strokeWidth={2.5} className="pointer-events-none shrink-0" />
              <span className="pointer-events-none">ชำรุด</span>
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (isNotFound) {
                  onToggleCheck?.(roomId, itemKey, '', item.name, undefined, true, '');
                } else {
                  onToggleCheck?.(roomId, itemKey, 'ผิดปกติ', item.name, undefined, true, 'ไม่พบ');
                }
              }}
              className={`py-1.5 px-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1 transition-[transform,background-color,color,box-shadow] duration-150 active:scale-[0.98] cursor-pointer select-none touch-manipulation whitespace-nowrap ${
                isNotFound
                  ? 'bg-[#9A6826] text-white dark:bg-[#5E4520] dark:text-[#F8E7CA] shadow-xs'
                  : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200'
              }`}
            >
              <HelpCircle size={13} strokeWidth={2.2} className="pointer-events-none shrink-0" />
              <span className="pointer-events-none">ไม่พบ</span>
            </button>
          </div>

          {isBad && (
            <input
              type="text"
              value={check?.note || ''}
              onChange={(e) => onUpdateNote?.(roomId, itemKey, e.target.value)}
              placeholder={
                isNotFound
                  ? 'ระบุหมายเหตุ (เช่น ย้ายไป OR2, ส่งสอบเทียบ...)'
                  : 'ระบุอาการเสีย หรือหมายเหตุเพิ่มเติม...'
              }
              className="w-full px-3 py-1.5 text-xs rounded-lg bg-white dark:bg-[#17181b] border border-slate-200 dark:border-zinc-700 outline-none text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:border-slate-500 dark:focus:border-zinc-400"
            />
          )}
        </div>
      </div>
    );
  };

  const renderSpatialRoom = (r: RoomDef) => {
    const left = r.x - FLOOR_ORIGIN_X;
    const top = r.y - FLOOR_ORIGIN_Y;

    if (!r.m) {
      return (
        <div
          key={r.id}
          style={{ left, top, width: r.w, height: r.h }}
          className="absolute rounded-md border border-slate-300/80 dark:border-slate-600/45 bg-slate-100/75 dark:bg-[#131314]/85 flex items-center justify-center p-1 text-center select-none pointer-events-none"
        >
          <span className="font-sans text-[13px] font-medium text-slate-500 dark:text-slate-400/75 leading-tight whitespace-pre-line">
            {r.l.replace(/\|/g, '\n')}
          </span>
        </div>
      );
    }

    const st = roomStatsMap[r.id];
    const total = st?.total || 0;
    const checked = st?.checked || 0;
    const isFullyChecked = Boolean(st?.isCompleted);
    const hasDefect = Boolean(st?.hasDefect);
    const isHit = Boolean(hitRooms[r.id]);
    const isSelected = isDesktop
      ? effectiveRoomId === r.id
      : isInspectionDrawerOpen && activeRoomId === r.id;
    const isDimmedByFilter =
      (roomFilterMode === 'pending' && isFullyChecked) ||
      (roomFilterMode === 'defective' && !hasDefect);

    const toneClass = isSelected
      ? 'border-slate-900 dark:border-white ring-1 ring-slate-900/15 dark:ring-white/25 bg-slate-50 dark:bg-[#27292d] z-20'
      : isHit
      ? 'border-slate-700 dark:border-zinc-300 ring-1 ring-slate-500/20 bg-slate-50 dark:bg-[#25272b] z-10'
      : hasDefect
      ? 'border-rose-300/90 dark:border-rose-500/45 bg-white dark:bg-[#1e1f21] hover:border-rose-400'
      : isFullyChecked
      ? 'border-emerald-300/80 dark:border-emerald-500/40 bg-white dark:bg-[#1e1f21] hover:border-emerald-400'
      : 'border-slate-300/80 dark:border-zinc-700 bg-white dark:bg-[#1e1f21] hover:border-slate-400 dark:hover:border-zinc-500';

    const counterTone = hasDefect
      ? 'text-rose-600 dark:text-[#F28B82]'
      : isFullyChecked
      ? 'text-emerald-600 dark:text-[#81C995]'
      : checked > 0
      ? 'text-amber-600 dark:text-[#FDD663]'
      : total > 0
      ? 'text-slate-500 dark:text-zinc-400'
      : 'text-slate-400 dark:text-zinc-500';

    const dotClass = hasDefect
      ? 'bg-rose-500'
      : isFullyChecked
      ? 'bg-emerald-500'
      : checked > 0
      ? 'bg-amber-400'
      : '';

    const compactHeight = r.h < 90;

    return (
      <button
        key={r.id}
        type="button"
        onClick={() => handleRoomClick(r.id)}
        style={{ left, top, width: r.w, height: r.h }}
        className={`relative absolute rounded-lg border-[1.5px] transition-[border-color,background-color,opacity] duration-150 cursor-pointer flex flex-col items-center justify-center p-1.5 text-center select-none ${toneClass} ${
          isDimmedByFilter ? 'opacity-40 hover:opacity-90' : 'opacity-100'
        }`}
        title={`${r.n || r.l.replace(/\|/g, ' ')} (${checked}/${total})`}
      >
        <div
          className={`w-full flex items-center justify-center ${
            compactHeight ? 'flex-row gap-2' : 'flex-col gap-1'
          }`}
        >
          <span className="font-sans font-bold text-[16px] leading-[1.15] text-slate-900 dark:text-[#E3E3E3] whitespace-pre-line">
            {r.l.replace(/\|/g, '\n')}
          </span>
          {total > 0 && (
            <span
              className={`font-mono text-[13px] font-bold tabular-nums whitespace-nowrap shrink-0 ${counterTone}`}
            >
              {checked}/{total}
            </span>
          )}
        </div>
      </button>
    );
  };

  const progressPct =
    overallEquipmentStats.total > 0
      ? Math.round((overallEquipmentStats.checked / overallEquipmentStats.total) * 100)
      : 0;

  return (
    <div className="relative space-y-3 font-sans pb-8 text-slate-900 dark:text-[#E3E3E3] overflow-x-clip">
      {/* Minimal Single-Row Header Bar */}
      <div className="px-4 py-3 rounded-2xl panel-surface-minimal flex items-center justify-between gap-3 flex-wrap">
        <div className="space-y-1.5 min-w-[200px]">
          <div className="flex items-center gap-2 text-xs sm:text-[13px] tabular-nums flex-wrap">
            <span className="font-bold text-slate-900 dark:text-[#E3E3E3]">
              ตรวจแล้ว {overallEquipmentStats.checked}/{overallEquipmentStats.total} ชิ้น
            </span>
            <span className="text-slate-300 dark:text-white/20" aria-hidden="true">
              ·
            </span>
            <span className="text-slate-500 dark:text-[#8E918F]">
              ค้างตรวจ {overallEquipmentStats.pending}
            </span>
            {overallEquipmentStats.defective > 0 && (
              <>
                <span className="text-slate-300 dark:text-white/20" aria-hidden="true">
                  ·
                </span>
                <span className="font-semibold text-rose-600 dark:text-[#F28B82]">
                  พบปัญหา {overallEquipmentStats.defective}
                </span>
              </>
            )}
            <span className="text-slate-300 dark:text-white/20" aria-hidden="true">
              ·
            </span>
            <span className="text-slate-500 dark:text-[#A3A8AE]">
              วันที่สำรวจ: {formatAnyExpDisplayBE(new Date().toISOString().split('T')[0])}
            </span>
            {missingSequenceInfo.missingNumbers.length > 0 && onEditEquipment && canEditStructure && (
              <>
                <span className="text-slate-300 dark:text-white/20" aria-hidden="true">
                  ·
                </span>
                <button
                  type="button"
                  onClick={() => openAddMissingModal(missingSequenceInfo.missingNumbers[0])}
                  className="text-amber-700 dark:text-[#FDD663] font-semibold hover:underline cursor-pointer"
                  title={`เพิ่มครุภัณฑ์ลำดับที่ขาด (#${missingSequenceInfo.missingNumbers[0]})`}
                >
                  + เพิ่มลำดับขาด ({missingSequenceInfo.missingNumbers.length})
                </button>
              </>
            )}
          </div>
          <div className="w-full max-w-xs h-1 bg-slate-100 dark:bg-white/10 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-[width] duration-300 ${
                overallEquipmentStats.defective > 0
                  ? 'bg-amber-500'
                  : progressPct === 100
                  ? 'bg-emerald-500'
                  : 'bg-slate-900 dark:bg-zinc-200'
              }`}
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-[#131314] border border-slate-200/70 dark:border-white/10 text-xs shrink-0">
            <button
              type="button"
              onClick={() => {
                setViewMode('map');
                setRoomFilterMode('all');
              }}
              className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5 ${
                viewMode === 'map'
                  ? 'bg-white dark:bg-[#282A2C] text-slate-900 dark:text-[#E3E3E3] shadow-2xs'
                  : 'text-slate-500 dark:text-[#8E918F] hover:text-slate-900 dark:hover:text-[#E3E3E3]'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>แผนผังห้อง</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setViewMode('list');
                setExpandedRoomIds({});
              }}
              className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5 ${
                viewMode === 'list'
                  ? 'bg-white dark:bg-[#282A2C] text-slate-900 dark:text-[#E3E3E3] shadow-2xs'
                  : 'text-slate-500 dark:text-[#8E918F] hover:text-slate-900 dark:hover:text-[#E3E3E3]'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span>รายการทั้งหมด</span>
            </button>
          </div>

          <div className="relative" ref={overflowMenuRef}>
            <button
              type="button"
              onClick={() => setIsOverflowMenuOpen((o) => !o)}
              className="w-8 h-8 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1E1F20] hover:bg-slate-50 dark:hover:bg-[#282A2C] text-slate-600 dark:text-[#C4C7C5] flex items-center justify-center cursor-pointer transition"
              title="เมนูจัดการครุภัณฑ์เพิ่มเติม"
              aria-label="เมนูจัดการครุภัณฑ์เพิ่มเติม"
              aria-expanded={isOverflowMenuOpen}
            >
              <MoreVertical className="w-4 h-4" />
            </button>

            {isOverflowMenuOpen && (
              <div className="absolute right-0 top-10 z-50 w-56 rounded-xl bg-white dark:bg-[#23252a] border border-slate-200 dark:border-zinc-700 shadow-lg py-1 text-xs font-semibold text-slate-800 dark:text-[#E3E3E3] animate-in fade-in duration-100">
                {onSaveAllToDb && (
                  <button
                    type="button"
                    disabled={isSavingAllToDb || overallEquipmentStats.total === 0}
                    onClick={async () => {
                      setIsOverflowMenuOpen(false);
                      setIsSavingAllToDb(true);
                      try {
                        const ok = await onSaveAllToDb();
                        setResetEquipmentFeedback({
                          type: ok ? 'ok' : 'err',
                          text: ok
                            ? `✓ บันทึกครุภัณฑ์ทั้งหมด (${overallEquipmentStats.total} รายการ) ลงฐานข้อมูลแล้ว`
                            : 'ไม่สามารถบันทึกครุภัณฑ์ทั้งหมดได้ กรุณาลองใหม่',
                        });
                        window.setTimeout(() => setResetEquipmentFeedback(null), 2800);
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
                      setIsOverflowMenuOpen(false);
                      openAddMissingModal();
                    }}
                    className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-white/5 text-slate-700 dark:text-zinc-200 cursor-pointer"
                  >
                    <Plus size={14} className="text-slate-400" />
                    <span>เพิ่มรายการครุภัณฑ์</span>
                  </button>
                )}

                {onPassAllEquipment && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsOverflowMenuOpen(false);
                      setPendingBulkAction('pass_all');
                    }}
                    className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-white/5 text-slate-700 dark:text-zinc-200 cursor-pointer"
                  >
                    <CheckCheck size={14} className="text-slate-400" />
                    <span>ตรวจผ่านทั้งเดือนนี้</span>
                  </button>
                )}

                {onClearAllEquipmentChecks && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsOverflowMenuOpen(false);
                      setPendingBulkAction('clear_checks');
                    }}
                    className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-white/5 text-slate-700 dark:text-zinc-200 cursor-pointer"
                  >
                    <Eraser size={14} className="text-slate-400" />
                    <span>ล้างค่าการตรวจ</span>
                  </button>
                )}

                {onClearAllEquipment && (
                  <>
                    <div className="my-1 border-t border-slate-100 dark:border-white/10" />
                    <button
                      type="button"
                      disabled={overallEquipmentStats.total === 0}
                      onClick={() => {
                        setIsOverflowMenuOpen(false);
                        onClearAllEquipment();
                      }}
                      className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-rose-50 dark:hover:bg-rose-500/10 text-rose-600 dark:text-[#F28B82] disabled:opacity-40 cursor-pointer"
                    >
                      <Trash2 size={14} />
                      <span>ลบรายการทั้งหมด</span>
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {resetEquipmentFeedback && (
        <div
          className={`px-3.5 py-2 rounded-xl border text-xs font-sans flex items-center justify-between gap-2 ${
            resetEquipmentFeedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/30 dark:border-emerald-500/30 dark:text-emerald-300'
              : 'bg-rose-50 border-rose-200 text-rose-800 dark:bg-rose-950/30 dark:border-rose-500/30 dark:text-rose-300'
          }`}
        >
          <span>{resetEquipmentFeedback.text}</span>
          <button
            type="button"
            onClick={() => setResetEquipmentFeedback(null)}
            className="text-current opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Interactive Search Bar & Content */}
      <div className="space-y-3">
        {isRoomGroupedView && (
          <div className="flex items-center justify-between gap-2.5 flex-wrap">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-[#8E918F]" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="ค้นหาครุภัณฑ์ข้ามทุกห้อง (ชื่อ, พัสดุ, SAP, ห้อง)..."
                className="w-full h-9 pl-8 pr-7 bg-white dark:bg-[#1E1F20] text-slate-900 dark:text-[#E3E3E3] rounded-xl border border-slate-200 dark:border-white/10 focus:border-slate-500 dark:focus:border-zinc-400 text-xs outline-none transition placeholder:text-slate-400 dark:placeholder:text-[#8E918F]"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-[#E3E3E3] cursor-pointer"
                  aria-label="ล้างคำค้นหา"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-[#1E1F20] border border-slate-200/80 dark:border-white/10 text-xs shrink-0">
              <button
                type="button"
                onClick={() => setRoomFilterMode('all')}
                className={`px-2.5 py-1 rounded-lg font-semibold transition cursor-pointer whitespace-nowrap tabular-nums ${
                  roomFilterMode === 'all'
                    ? 'bg-white dark:bg-[#282A2C] text-slate-900 dark:text-[#E3E3E3] shadow-2xs'
                    : 'text-slate-500 dark:text-[#8E918F] hover:text-slate-900 dark:hover:text-[#E3E3E3]'
                }`}
              >
                ทั้งหมด ({overallEquipmentStats.total})
              </button>
              <button
                type="button"
                onClick={() => setRoomFilterMode('pending')}
                className={`px-2.5 py-1 rounded-lg font-semibold transition cursor-pointer whitespace-nowrap tabular-nums ${
                  roomFilterMode === 'pending'
                    ? 'bg-white dark:bg-[#282A2C] text-slate-900 dark:text-[#E3E3E3] shadow-2xs'
                    : 'text-slate-500 dark:text-[#8E918F] hover:text-slate-900 dark:hover:text-[#E3E3E3]'
                }`}
              >
                ค้างตรวจ ({overallEquipmentStats.pending})
              </button>
              <button
                type="button"
                onClick={() => setRoomFilterMode('defective')}
                className={`px-2.5 py-1 rounded-lg font-semibold transition cursor-pointer whitespace-nowrap tabular-nums ${
                  roomFilterMode === 'defective'
                    ? 'bg-white dark:bg-[#282A2C] text-rose-600 dark:text-[#F28B82] shadow-2xs'
                    : 'text-slate-500 dark:text-[#8E918F] hover:text-slate-900 dark:hover:text-[#E3E3E3]'
                }`}
              >
                พบปัญหา ({overallEquipmentStats.defective})
              </button>
            </div>
          </div>
        )}

        {/* Room-Grouped Collapsible Accordion Panel (List Mode) */}
        {isRoomGroupedView && (
          <div className="space-y-3">
            {roomGroupedSections.length === 0 ? (
              <div className="bg-white dark:bg-[#1E1F20] rounded-2xl border border-slate-200 dark:border-white/10 p-10 text-center text-xs sm:text-sm text-slate-500 dark:text-[#8E918F]">
                {roomFilterMode === 'defective'
                  ? 'ไม่พบรายการครุภัณฑ์ที่มีปัญหาในทุกห้อง'
                  : roomFilterMode === 'pending'
                  ? 'ตรวจเช็กครุภัณฑ์ครบทุกรายการในทุกห้องแล้ว'
                  : 'ไม่พบรายการครุภัณฑ์ที่ตรงตามคำค้นหา'}
              </div>
            ) : (
              <div className="space-y-3">
                {roomGroupedSections.map(({ room, stat, items: roomItems }) => {
                  const isExpanded = searchTerm.trim().length > 0 || Boolean(expandedRoomIds[room.id]);
                  const isRoomAllNormal = stat.total > 0 && stat.normal === stat.total;

                  return (
                    <div
                      key={room.id}
                      className="panel-surface-minimal rounded-2xl overflow-hidden"
                    >
                      {/* Room Accordion Header */}
                      <div
                        role="button"
                        tabIndex={0}
                        aria-expanded={isExpanded}
                        onClick={() =>
                          setExpandedRoomIds((prev) => ({
                            ...prev,
                            [room.id]: !prev[room.id],
                          }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setExpandedRoomIds((prev) => ({
                              ...prev,
                              [room.id]: !prev[room.id],
                            }));
                          }
                        }}
                        className="px-4 py-3 bg-slate-50/70 dark:bg-[#18191B] flex items-center justify-between gap-2 flex-wrap cursor-pointer select-none hover:bg-slate-100/70 dark:hover:bg-[#222426] transition-colors"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <ChevronRight
                            className={`w-4 h-4 text-slate-400 dark:text-[#8E918F] shrink-0 transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${
                              isExpanded ? 'rotate-90' : 'rotate-0'
                            }`}
                          />
                          <span className="font-bold text-sm text-slate-900 dark:text-[#E3E3E3] truncate">
                            {room.n}
                          </span>
                          <span className="text-xs font-mono text-slate-500 dark:text-[#8E918F] tabular-nums shrink-0">
                            {stat.checked}/{stat.total}
                          </span>
                          {stat.defective > 0 && (
                            <span className="text-xs font-semibold text-rose-600 dark:text-[#F28B82] tabular-nums shrink-0">
                              · ปัญหา {stat.defective}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => handleMarkRoomAllNormal(room.id)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 border transition-colors cursor-pointer active:scale-95 whitespace-nowrap ${
                              isRoomAllNormal
                                ? 'bg-emerald-500/12 text-emerald-700 border-emerald-500/30 dark:text-[#81C995]'
                                : 'bg-white dark:bg-[#282A2C] text-slate-700 dark:text-[#E3E3E3] border-slate-200 dark:border-white/10 hover:border-emerald-500/50 hover:text-emerald-700 dark:hover:text-[#81C995]'
                            }`}
                          >
                            <Check className="w-3.5 h-3.5" strokeWidth={2.5} />
                            <span>{isRoomAllNormal ? 'ผ่านทั้งห้องแล้ว' : 'ผ่านทั้งห้อง'}</span>
                          </button>
                        </div>
                      </div>

                      {/* Room Items Grid (Smooth CSS Grid-Row Accordion Transition) */}
                      <div
                        className={`grid transition-[grid-template-rows,opacity] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${
                          isExpanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                        }`}
                      >
                        <div className="overflow-hidden">
                          <div className="p-3.5 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 min-[1720px]:grid-cols-4 gap-3 xl:gap-3.5 bg-slate-50/50 dark:bg-[#131416]/60">
                            {roomItems.map(({ item, itemKey, check, idx }) =>
                              renderMinimalEquipmentCard(room.id, item, itemKey, idx, check)
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Desktop Left-Right Split-Pane (44% Floor Map | 56% Selected Room Equipment Checklist) & Mobile Full-Width Map */}
        {!isRoomGroupedView && (
          <div className="flex flex-col lg:flex-row lg:gap-5 xl:gap-6 lg:items-start">
            {/* LEFT PANE: Balanced Floor Map Canvas + Single Global Search & Zoom */}
            <div className="w-full lg:w-[44%] xl:w-[42%] lg:max-w-[740px] space-y-2.5 lg:sticky lg:top-[72px] shrink-0">
              <div className="flex items-center gap-2">
                <div className="relative flex-1 min-w-0">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-[#8E918F]" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="ค้นหาครุภัณฑ์ข้ามทุกห้อง (ชื่อ, พัสดุ, SAP, ห้อง)..."
                    className="w-full h-9 pl-8 pr-7 bg-white dark:bg-[#1E1F20] text-slate-900 dark:text-[#E3E3E3] rounded-xl border border-slate-200 dark:border-white/10 focus:border-slate-500 dark:focus:border-zinc-400 text-xs outline-none transition placeholder:text-slate-400 dark:placeholder:text-[#8E918F]"
                  />
                  {searchTerm && (
                    <button
                      type="button"
                      onClick={() => setSearchTerm('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-[#E3E3E3] cursor-pointer"
                      aria-label="ล้างคำค้นหา"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-0.5 bg-white dark:bg-[#1E1F20] p-0.5 rounded-xl border border-slate-200 dark:border-white/10 text-xs shrink-0">
                  <button
                    type="button"
                    onClick={handleZoomOut}
                    title="ย่อผังห้อง"
                    className="p-1.5 rounded-lg text-slate-500 dark:text-[#C4C7C5] hover:bg-slate-100 dark:hover:bg-[#282A2C] transition cursor-pointer"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>

                  <span className="text-[11px] font-mono font-bold text-slate-700 dark:text-[#E3E3E3] w-10 text-center select-none tabular-nums">
                    {Math.round(zoomScale * 100)}%
                  </span>

                  <button
                    type="button"
                    onClick={handleZoomIn}
                    title="ขยายผังห้อง"
                    className="p-1.5 rounded-lg text-slate-500 dark:text-[#C4C7C5] hover:bg-slate-100 dark:hover:bg-[#282A2C] transition cursor-pointer"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>

                  {(zoomScale !== 1.0 || pan.x !== 0 || pan.y !== 0) && (
                    <button
                      type="button"
                      onClick={handleResetZoom}
                      title="รีเซ็ตผัง"
                      className="p-1.5 rounded-lg text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-[#282A2C] transition cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>

              {/* Search Results Dropdown */}
              {searchTerm.trim() && (
                <div className="bg-white dark:bg-[#1E1F20] rounded-xl border border-slate-200 dark:border-white/10 p-1.5 max-h-52 overflow-y-auto space-y-0.5 text-xs shadow-lg">
                  {matches.length === 0 ? (
                    <div className="p-3 text-center text-slate-400 dark:text-[#8E918F] text-xs">
                      ไม่พบครุภัณฑ์ที่ค้นหา
                    </div>
                  ) : (
                    matches.map((m, idx) => (
                      <button
                        type="button"
                        key={idx}
                        onClick={() => {
                          if (isDesktop) {
                            onSelectRoom(m.room.id);
                            setRightStatusFilter('all');
                            setDrawerSearchTerm(m.item.name || '');
                            setSearchTerm('');
                          } else {
                            handleOpenRoomDrawer(m.room.id);
                          }
                        }}
                        className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-slate-50 dark:hover:bg-[#282A2C] flex items-center justify-between gap-2 transition cursor-pointer"
                      >
                        <div className="min-w-0 font-medium text-slate-900 dark:text-[#E3E3E3] truncate">
                          {(m.item.orderNo || m.item.no) && (
                            <span className="text-slate-400 dark:text-[#8E918F] font-mono mr-1.5">
                              #{m.item.orderNo || m.item.no}
                            </span>
                          )}
                          {m.item.name}
                        </div>
                        <span className="text-xs font-semibold text-slate-600 dark:text-zinc-300 shrink-0">
                          {m.room.n}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}

              {/* Spatial Architectural OR Floor Plan Canvas */}
              <div
                ref={containerRef}
                onMouseDown={zoomScale > 1 ? handleMouseDown : undefined}
                onMouseMove={zoomScale > 1 ? handleMouseMove : undefined}
                onMouseUp={zoomScale > 1 ? handleMouseUp : undefined}
                onMouseLeave={zoomScale > 1 ? handleMouseUp : undefined}
                style={{
                  height: `${Math.max(360, Math.round(FLOOR_WORLD_H * fitScale + 28))}px`,
                  touchAction: zoomScale > 1 ? 'none' : 'pan-y',
                  overscrollBehavior: 'contain',
                  cursor: zoomScale > 1 ? (isDragging ? 'grabbing' : 'grab') : 'default',
                }}
                className="bg-slate-50/75 dark:bg-[#161719] rounded-2xl p-2.5 sm:p-3 border border-slate-200 dark:border-white/10 overflow-hidden relative flex items-start justify-center"
              >
                <div
                  className="relative shrink-0 origin-top transition-transform duration-75"
                  style={{
                    width: FLOOR_WORLD_W,
                    height: FLOOR_WORLD_H,
                    transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${Number(
                      (fitScale * zoomScale).toFixed(4)
                    )})`,
                  }}
                >
                  {/* Hallway / Corridor Architecture */}
                  {CORRIDORS.map(([cx, cy, cw, ch], idx) => (
                    <div
                      key={`corridor_${idx}`}
                      style={{
                        left: cx - FLOOR_ORIGIN_X,
                        top: cy - FLOOR_ORIGIN_Y,
                        width: cw,
                        height: ch,
                      }}
                      className="absolute bg-slate-200/45 dark:bg-[#212325]/70 border border-dashed border-slate-300/70 dark:border-slate-600/35 rounded-xs pointer-events-none"
                    />
                  ))}

                  {/* Corridor Typography Labels */}
                  {CORRIDOR_LABELS.map(([label, lx, ly], idx) => (
                    <div
                      key={`corridor_lbl_${idx}`}
                      style={{
                        left: lx - FLOOR_ORIGIN_X,
                        top: ly - FLOOR_ORIGIN_Y,
                      }}
                      className="absolute -translate-x-1/2 -translate-y-1/2 font-sans text-[14px] font-semibold tracking-wide text-slate-400 dark:text-slate-400/60 pointer-events-none whitespace-nowrap select-none"
                    >
                      {label}
                    </div>
                  ))}

                  {/* Architectural Rooms (Decorative + Interactive) */}
                  {rooms.map(renderSpatialRoom)}
                </div>
              </div>

              {/* Quiet Unboxed Legend Below Map */}
              <div className="flex items-center justify-between gap-2 px-1 text-xs text-slate-500 dark:text-[#A3A8AE] flex-wrap">
                <div className="flex items-center gap-3 flex-wrap">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-xs bg-slate-300 dark:bg-slate-500" />
                    รอตรวจ
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-xs bg-amber-400" />
                    กำลังตรวจ
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-xs bg-emerald-500" />
                    ครบแล้ว
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-xs bg-rose-500" />
                    พบปัญหา
                  </span>
                </div>
                <span className="hidden lg:inline text-slate-400 dark:text-[#A3A8AE]">
                  คลิกห้องบนผังเพื่อตรวจรายการทางขวา
                </span>
              </div>
            </div>

            {/* RIGHT PANE (Desktop lg+ Split View): 56% Room Equipment Checklist Inspector */}
            <div className="hidden lg:flex lg:w-[56%] flex-col bg-white dark:bg-[#1E1F20] rounded-2xl border border-slate-200 dark:border-white/10 overflow-hidden lg:h-[calc(100dvh-154px)] lg:min-h-[540px]">
              {/* Right Pane Sticky Room Header */}
              <div className="px-4 py-3.5 border-b border-slate-200/80 dark:border-white/10 bg-white dark:bg-[#1E1F20] flex items-center justify-between gap-3 shrink-0">
                <div className="min-w-0">
                  <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-[#F1F3F5] truncate">
                    {currentRoomDef?.n || panelRoomId}
                  </h3>
                  <p className="text-xs sm:text-[13px] text-slate-500 dark:text-[#A3A8AE] truncate tabular-nums mt-0.5">
                    ตรวจแล้ว {currentRoomStat?.checked || 0}/{currentRoomItems.length} รายการ
                    {currentRoomStat?.hasDefect && (
                      <span className="text-rose-600 dark:text-[#F28B82] font-semibold ml-1.5">
                        · ปัญหา {currentRoomStat.defective}
                      </span>
                    )}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleToggleMarkAllRoom}
                  disabled={currentRoomItems.length === 0}
                  className={`px-3.5 py-2 rounded-xl font-semibold text-xs transition-[transform,background-color,color] duration-150 active:scale-[0.98] cursor-pointer inline-flex items-center gap-1.5 border shrink-0 whitespace-nowrap disabled:opacity-50 ${
                    isRoomAllPassed
                      ? 'border-rose-200 dark:border-rose-500/35 text-rose-600 dark:text-[#F28B82] hover:bg-rose-50 dark:hover:bg-rose-500/10'
                      : 'border-slate-200 dark:border-zinc-700 text-slate-700 dark:text-zinc-200 hover:border-emerald-400 hover:text-emerald-700 dark:hover:text-[#81C995]'
                  }`}
                >
                  {isRoomAllPassed ? <RotateCcw size={14} /> : <CheckCheck size={14} />}
                  <span>{isRoomAllPassed ? 'ยกเลิกผ่านทั้งห้อง' : 'ผ่านทั้งห้อง'}</span>
                </button>
              </div>

              {/* Clean Underline Filter Tabs + Single Room Filter Input */}
              <div className="px-4 pt-1 pb-3 border-b border-slate-200/80 dark:border-white/10 bg-white dark:bg-[#1E1F20] space-y-2.5 shrink-0">
                <div className="flex items-center gap-4 border-b border-slate-100 dark:border-white/10 overflow-x-auto no-scrollbar">
                  {(
                    [
                      { id: 'all', label: 'ทั้งหมด', count: rightStatusCounts.all },
                      { id: 'pending', label: 'รอตรวจ', count: rightStatusCounts.pending },
                      { id: 'normal', label: 'ใช้งานได้', count: rightStatusCounts.normal },
                      { id: 'damaged', label: 'ชำรุด', count: rightStatusCounts.damaged },
                      { id: 'missing', label: 'ไม่พบ', count: rightStatusCounts.missing },
                    ] as const
                  ).map((tab) => {
                    const isActive = rightStatusFilter === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setRightStatusFilter(tab.id)}
                        className={`py-2 text-[13px] font-semibold transition-colors cursor-pointer tabular-nums whitespace-nowrap border-b-2 -mb-px ${
                          isActive
                            ? 'border-slate-900 text-slate-900 dark:border-white dark:text-white'
                            : 'border-transparent text-slate-500 dark:text-[#A3A8AE] hover:text-slate-900 dark:hover:text-[#F1F3F5]'
                        }`}
                      >
                        {tab.label}{' '}
                        <span className={`font-mono text-xs ${isActive ? 'text-slate-500 dark:text-zinc-300' : 'text-slate-400 dark:text-zinc-400'}`}>
                          {tab.count}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-[#A3A8AE]" />
                  <input
                    type="text"
                    value={drawerSearchTerm}
                    onChange={(e) => setDrawerSearchTerm(e.target.value)}
                    placeholder="กรองเฉพาะในห้องนี้..."
                    className="w-full h-9 pl-8.5 pr-7 bg-slate-50 dark:bg-[#131314] text-slate-900 dark:text-[#F1F3F5] rounded-xl border border-slate-200/80 dark:border-white/10 text-[13px] outline-none focus:border-slate-500 dark:focus:border-zinc-400 placeholder:text-slate-400 dark:placeholder:text-[#A3A8AE]"
                  />
                  {drawerSearchTerm && (
                    <button
                      type="button"
                      onClick={() => setDrawerSearchTerm('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-[#E3E3E3] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Right Pane Scrollable Equipment Cards */}
              <div
                ref={checklistPanelRef}
                className="flex-1 overflow-y-auto p-3.5 space-y-2.5 bg-slate-50/70 dark:bg-[#131314]"
              >
                {displayedRightItems.length === 0 ? (
                  <div className="p-10 text-center text-slate-400 dark:text-[#A3A8AE] text-sm">
                    {drawerSearchTerm.trim()
                      ? `ไม่พบรายการครุภัณฑ์ที่ตรงกับ "${drawerSearchTerm}"`
                      : rightStatusFilter !== 'all'
                      ? 'ไม่พบรายการในสถานะนี้'
                      : 'ไม่มีรายการครุภัณฑ์ในห้องนี้'}
                  </div>
                ) : (
                  displayedRightItems.map((item, idx) => {
                    const realIdx = currentRoomItems.indexOf(item);
                    const resolvedIdx = realIdx >= 0 ? realIdx : idx;
                    const itemKey = item.id || `${panelRoomId}_${resolvedIdx}`;
                    const altKey = `${currentRoomDef?.n || panelRoomId}|${item.name}|${item.code || ''}`;
                    const check = currentRoomChecks[itemKey] || currentRoomChecks[altKey];
                    return renderMinimalEquipmentCard(panelRoomId, item, itemKey, resolvedIdx, check);
                  })
                )}
              </div>

              {/* Right Pane Minimal Footer Action */}
              {onOpenReport && (
                <div className="p-3 border-t border-slate-200/80 dark:border-white/10 bg-white dark:bg-[#1E1F20] shrink-0">
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        setIsSubmitting(true);
                        await onOpenReport();
                      } finally {
                        setIsSubmitting(false);
                      }
                    }}
                    disabled={isSubmitting}
                    className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-[#282A2C] dark:hover:bg-[#333538] dark:border dark:border-white/15 text-white dark:text-[#E3E3E3] font-semibold text-xs transition cursor-pointer active:scale-[0.99] flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    {isSubmitting ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        <span>กำลังบันทึกรายงาน...</span>
                      </>
                    ) : (
                      <>
                        <FileSpreadsheet size={15} />
                        <span>บันทึก &amp; พรีวิวรายงาน A4</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* MOBILE SLIDE-OVER INSPECTION PANEL (< lg only) */}
      <div
        aria-hidden={!isInspectionDrawerOpen}
        className={`lg:hidden fixed inset-0 z-[70] bg-black/60 transition-opacity duration-200 ${
          isInspectionDrawerOpen ? 'opacity-100 pointer-events-auto visible' : 'opacity-0 pointer-events-none invisible'
        }`}
        onClick={handleCloseRoomDrawer}
      />

      <div
        aria-hidden={!isInspectionDrawerOpen}
        className={`lg:hidden fixed inset-y-0 right-0 z-[70] w-full sm:max-w-xl md:max-w-2xl bg-white dark:bg-[#141416] text-slate-900 dark:text-[#E3E3E3] flex flex-col transition-[transform,visibility] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] transform-gpu ${
          isInspectionDrawerOpen
            ? 'translate-x-0 shadow-2xl pointer-events-auto visible'
            : 'translate-x-full shadow-none pointer-events-none invisible'
        }`}
      >
        {/* Mobile Drawer Header */}
        <div className="p-3.5 border-b border-slate-200/80 dark:border-white/10 bg-white dark:bg-[#1E1F20] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={handleCloseRoomDrawer}
              className="p-2 rounded-xl bg-slate-100 dark:bg-[#282A2C] text-slate-700 dark:text-[#E3E3E3] hover:bg-slate-200 dark:hover:bg-[#333537] transition cursor-pointer active:scale-95 shrink-0"
              title="กลับไปผังห้อง"
              aria-label="กลับไปผังห้อง"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>

            <div className="min-w-0">
              <h3 className="text-base font-bold text-slate-900 dark:text-[#F1F3F5] truncate">
                {currentRoomDef?.n || panelRoomId}
              </h3>
              <p className="text-xs text-slate-500 dark:text-[#A3A8AE] truncate tabular-nums">
                ตรวจแล้ว {currentRoomStat?.checked || 0}/{currentRoomItems.length} รายการ
                {currentRoomStat?.hasDefect && (
                  <span className="text-rose-600 dark:text-[#F28B82] font-semibold ml-1.5">
                    · ปัญหา {currentRoomStat.defective}
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {interactiveRooms.length > 1 && (() => {
              const currIdx = interactiveRooms.findIndex((rm) => rm.id === panelRoomId);
              const prevRoom = currIdx > 0 ? interactiveRooms[currIdx - 1] : interactiveRooms[interactiveRooms.length - 1];
              const nextRoom = currIdx >= 0 && currIdx < interactiveRooms.length - 1 ? interactiveRooms[currIdx + 1] : interactiveRooms[0];
              return (
                <div className="inline-flex items-center rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#282A2C] p-0.5">
                  <button
                    type="button"
                    onClick={() => prevRoom && onSelectRoom(prevRoom.id)}
                    className="p-1.5 rounded-lg text-slate-600 dark:text-zinc-300 hover:bg-white dark:hover:bg-[#333538] transition cursor-pointer"
                    title={prevRoom ? `ห้องก่อนหน้า: ${prevRoom.n}` : 'ห้องก่อนหน้า'}
                    aria-label="ห้องก่อนหน้า"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => nextRoom && onSelectRoom(nextRoom.id)}
                    className="p-1.5 rounded-lg text-slate-600 dark:text-zinc-300 hover:bg-white dark:hover:bg-[#333538] transition cursor-pointer"
                    title={nextRoom ? `ห้องถัดไป: ${nextRoom.n}` : 'ห้องถัดไป'}
                    aria-label="ห้องถัดไป"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              );
            })()}

            <button
              type="button"
              onClick={handleToggleMarkAllRoom}
              disabled={currentRoomItems.length === 0}
              className={`px-2.5 py-2 rounded-xl font-semibold text-xs transition cursor-pointer active:scale-95 flex items-center gap-1 border shrink-0 whitespace-nowrap disabled:opacity-50 ${
                isRoomAllPassed
                  ? 'border-rose-200 dark:border-rose-500/35 text-rose-600 dark:text-[#F28B82]'
                  : 'border-slate-200 dark:border-zinc-700 text-slate-700 dark:text-zinc-200 hover:border-emerald-400 hover:text-emerald-700 dark:hover:text-[#81C995]'
              }`}
            >
              {isRoomAllPassed ? <RotateCcw size={14} /> : <CheckCheck size={14} />}
              <span>{isRoomAllPassed ? 'ยกเลิก' : 'ผ่านทั้งห้อง'}</span>
            </button>
          </div>
        </div>

        {/* Underline Filter Tabs + Room Filter Input */}
        <div className="px-3.5 pt-1 pb-2.5 border-b border-slate-200/80 dark:border-white/10 bg-white dark:bg-[#1E1F20] space-y-2 shrink-0">
          <div className="flex items-center gap-3.5 border-b border-slate-100 dark:border-white/10 overflow-x-auto no-scrollbar">
            {(
              [
                { id: 'all', label: 'ทั้งหมด', count: rightStatusCounts.all },
                { id: 'pending', label: 'รอตรวจ', count: rightStatusCounts.pending },
                { id: 'normal', label: 'ใช้งานได้', count: rightStatusCounts.normal },
                { id: 'damaged', label: 'ชำรุด', count: rightStatusCounts.damaged },
                { id: 'missing', label: 'ไม่พบ', count: rightStatusCounts.missing },
              ] as const
            ).map((tab) => {
              const isActive = rightStatusFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setRightStatusFilter(tab.id)}
                  className={`py-2 text-[13px] font-semibold transition-colors cursor-pointer tabular-nums whitespace-nowrap border-b-2 -mb-px ${
                    isActive
                      ? 'border-slate-900 text-slate-900 dark:border-white dark:text-white'
                      : 'border-transparent text-slate-500 dark:text-[#A3A8AE]'
                  }`}
                >
                  {tab.label}{' '}
                  <span className="font-mono text-xs opacity-80">{tab.count}</span>
                </button>
              );
            })}
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-[#A3A8AE]" />
            <input
              type="text"
              value={drawerSearchTerm}
              onChange={(e) => setDrawerSearchTerm(e.target.value)}
              placeholder="กรองเฉพาะในห้องนี้..."
              className="w-full h-9 pl-8.5 pr-7 bg-slate-50 dark:bg-[#131314] text-slate-900 dark:text-[#F1F3F5] rounded-xl border border-slate-200/80 dark:border-white/10 text-[13px] outline-none focus:border-slate-500 dark:focus:border-zinc-400 placeholder:text-slate-400 dark:placeholder:text-[#A3A8AE]"
            />
            {drawerSearchTerm && (
              <button
                type="button"
                onClick={() => setDrawerSearchTerm('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-[#E3E3E3] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5 pb-24 bg-slate-50/70 dark:bg-[#131314]">
          {displayedRightItems.length === 0 ? (
            <div className="p-8 text-center text-slate-400 dark:text-[#A3A8AE] text-sm">
              {drawerSearchTerm.trim()
                ? `ไม่พบรายการครุภัณฑ์ที่ตรงกับ "${drawerSearchTerm}"`
                : rightStatusFilter !== 'all'
                ? 'ไม่พบรายการในสถานะนี้'
                : 'ไม่มีรายการครุภัณฑ์ในห้องนี้'}
            </div>
          ) : (
            displayedRightItems.map((item, idx) => {
              const realIdx = currentRoomItems.indexOf(item);
              const resolvedIdx = realIdx >= 0 ? realIdx : idx;
              const itemKey = item.id || `${panelRoomId}_${resolvedIdx}`;
              const altKey = `${currentRoomDef?.n || panelRoomId}|${item.name}|${item.code || ''}`;
              const check = currentRoomChecks[itemKey] || currentRoomChecks[altKey];
              return renderMinimalEquipmentCard(panelRoomId, item, itemKey, resolvedIdx, check);
            })
          )}
        </div>

        {/* Drawer Footer */}
        {onOpenReport && (
          <div className="p-3.5 border-t border-slate-200/80 dark:border-white/10 bg-white dark:bg-[#1E1F20] shrink-0">
            <button
              type="button"
              onClick={async () => {
                try {
                  setIsSubmitting(true);
                  await onOpenReport();
                } finally {
                  setIsSubmitting(false);
                }
              }}
              disabled={isSubmitting}
              className="w-full py-3 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-[#282A2C] dark:hover:bg-[#333538] dark:border dark:border-white/15 text-white dark:text-[#E3E3E3] font-semibold text-xs transition cursor-pointer active:scale-95 flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {isSubmitting ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>กำลังบันทึกรายงาน...</span>
                </>
              ) : (
                <>
                  <FileSpreadsheet size={16} />
                  <span>บันทึก &amp; พรีวิวรายงาน A4</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {/* Edit / Add 12-Field Room Equipment Modal */}
      {editingEq && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[1050] bg-black/65 flex items-center justify-center p-4 animate-in fade-in"
          onClick={() => {
            setEditingEq(null);
            setIsAddingMissing(false);
          }}
        >
          <div
            className="w-full max-w-lg max-h-[90dvh] flex flex-col bg-white dark:bg-[#1E1F20] rounded-3xl shadow-2xl border border-slate-200 dark:border-white/10 font-sans text-xs overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between p-4 sm:p-5 border-b border-slate-100 dark:border-white/10 shrink-0">
              <h3 className="text-base font-bold text-slate-900 dark:text-[#E3E3E3] flex items-center gap-2">
                {isAddingMissing ? (
                  <Plus className="w-4 h-4 text-slate-500 dark:text-zinc-400" />
                ) : (
                  <Pencil className="w-4 h-4 text-slate-500 dark:text-zinc-400" />
                )}
                <span>
                  {isAddingMissing
                    ? editEqNo
                      ? `เพิ่มครุภัณฑ์แทรกตามลำดับ (#${editEqNo})`
                      : 'เพิ่มรายการครุภัณฑ์ใหม่'
                    : `แก้ไขครุภัณฑ์ (${currentRoomDef?.n || panelRoomId})`}
                </span>
              </h3>
              <button
                type="button"
                onClick={() => {
                  setEditingEq(null);
                  setIsAddingMissing(false);
                }}
                className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-[#E3E3E3] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEqEdit} className="flex-1 overflow-y-auto p-4 sm:p-5 pb-6 space-y-3">
              {editEqError && (
                <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-[#F28B82] font-bold">
                  {editEqError}
                </div>
              )}
              {!canEditStructure && !isAddingMissing && (
                <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-[#FDD663] font-semibold text-[11px]">
                  ผู้ดูแลระบบล็อกโครงสร้างครุภัณฑ์ — สามารถอัปเดตสถานะการตรวจสอบได้ตามปกติ
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-[#C4C7C5] mb-1">
                    ลำดับที่ (#)
                  </label>
                  <input
                    type="text"
                    value={editEqNo}
                    disabled={!canEditStructure && !isAddingMissing}
                    onChange={(e) => setEditEqNo(e.target.value)}
                    placeholder="เช่น 23"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#282A2C] text-slate-900 dark:text-[#E3E3E3] outline-none focus:border-blue-500 dark:focus:border-[#A8C7FA] disabled:opacity-60 disabled:cursor-not-allowed"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-[#C4C7C5] mb-1">
                    จำนวน
                  </label>
                  <input
                    type="text"
                    value={editEqQty}
                    disabled={!canEditStructure && !isAddingMissing}
                    onChange={(e) => setEditEqQty(e.target.value)}
                    placeholder="1"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#282A2C] text-slate-900 dark:text-[#E3E3E3] outline-none focus:border-blue-500 dark:focus:border-[#A8C7FA] disabled:opacity-60 disabled:cursor-not-allowed"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-[#C4C7C5] mb-1">
                  ชื่อรายการครุภัณฑ์ <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={editEqName}
                  disabled={!canEditStructure && !isAddingMissing}
                  onChange={(e) => setEditEqName(e.target.value)}
                  placeholder="ระบุชื่อครุภัณฑ์"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#282A2C] text-slate-900 dark:text-[#E3E3E3] outline-none focus:border-blue-500 dark:focus:border-[#A8C7FA] disabled:opacity-60 disabled:cursor-not-allowed"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-[#C4C7C5] mb-1">
                    หมายเลขพัสดุ
                  </label>
                  <input
                    type="text"
                    value={editEqCode}
                    disabled={!canEditStructure && !isAddingMissing}
                    onChange={(e) => setEditEqCode(e.target.value)}
                    placeholder="6515-xxx-xxxx"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#282A2C] text-slate-900 dark:text-[#E3E3E3] outline-none focus:border-blue-500 dark:focus:border-[#A8C7FA] disabled:opacity-60 disabled:cursor-not-allowed"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-[#C4C7C5] mb-1">
                    รหัส SAP
                  </label>
                  <input
                    type="text"
                    value={editEqSap}
                    disabled={!canEditStructure && !isAddingMissing}
                    onChange={(e) => setEditEqSap(e.target.value)}
                    placeholder="เช่น 10000xxxx"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#282A2C] text-slate-900 dark:text-[#E3E3E3] outline-none focus:border-blue-500 dark:focus:border-[#A8C7FA] disabled:opacity-60 disabled:cursor-not-allowed"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-[#C4C7C5] mb-1">
                  มาตรฐาน / รายละเอียด (Spec)
                </label>
                <input
                  type="text"
                  value={editEqSpec}
                  disabled={!canEditStructure && !isAddingMissing}
                  onChange={(e) => setEditEqSpec(e.target.value)}
                  placeholder="ยี่ห้อ / รุ่น / S/N"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#282A2C] text-slate-900 dark:text-[#E3E3E3] outline-none focus:border-blue-500 dark:focus:border-[#A8C7FA] disabled:opacity-60 disabled:cursor-not-allowed"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-[#C4C7C5] mb-1">
                    แหล่งเงินที่ได้มา
                  </label>
                  <input
                    type="text"
                    value={editEqSource}
                    disabled={!canEditStructure && !isAddingMissing}
                    onChange={(e) => setEditEqSource(e.target.value)}
                    placeholder="เช่น เงินบำรุง / งบประมาณ"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#282A2C] text-slate-900 dark:text-[#E3E3E3] outline-none focus:border-blue-500 dark:focus:border-[#A8C7FA] disabled:opacity-60 disabled:cursor-not-allowed"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-[#C4C7C5] mb-1">
                    ว/ด/ป ที่ได้มา
                  </label>
                  <input
                    type="text"
                    value={editEqDate}
                    disabled={!canEditStructure && !isAddingMissing}
                    onChange={(e) => setEditEqDate(e.target.value)}
                    placeholder="เช่น 15/05/2565"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#282A2C] text-slate-900 dark:text-[#E3E3E3] outline-none focus:border-blue-500 dark:focus:border-[#A8C7FA] disabled:opacity-60 disabled:cursor-not-allowed"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-[#C4C7C5] mb-1">
                    อัตราภาษี (%)
                  </label>
                  <input
                    type="text"
                    value={editEqTax}
                    disabled={!canEditStructure && !isAddingMissing}
                    onChange={(e) => setEditEqTax(e.target.value)}
                    placeholder="7"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#282A2C] text-slate-900 dark:text-[#E3E3E3] outline-none focus:border-blue-500 dark:focus:border-[#A8C7FA] disabled:opacity-60 disabled:cursor-not-allowed"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-[#C4C7C5] mb-1">
                    ราคา (รวมภาษี)
                  </label>
                  <input
                    type="text"
                    value={editEqPrice}
                    disabled={!canEditStructure && !isAddingMissing}
                    onChange={(e) => setEditEqPrice(e.target.value)}
                    placeholder="เช่น 125000"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#282A2C] text-slate-900 dark:text-[#E3E3E3] outline-none focus:border-blue-500 dark:focus:border-[#A8C7FA] disabled:opacity-60 disabled:cursor-not-allowed"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-[#C4C7C5] mb-1">
                    ห้องผ่าตัด / โซนบนผัง
                  </label>
                  <select
                    value={editEqRoomId}
                    disabled={!canEditStructure && !isAddingMissing}
                    onChange={(e) => setEditEqRoomId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#282A2C] text-slate-900 dark:text-[#E3E3E3] outline-none focus:border-blue-500 dark:focus:border-[#A8C7FA] disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    {rooms
                      .filter((r) => r.m)
                      .map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.n}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-[#C4C7C5] mb-1">
                    สถานะ / ผลการตรวจสอบ
                  </label>
                  <select
                    value={editEqStatus}
                    onChange={(e) => setEditEqStatus(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#282A2C] text-slate-900 dark:text-[#E3E3E3] outline-none focus:border-blue-500 dark:focus:border-[#A8C7FA]"
                  >
                    <option value="ปกติ">ปกติ (ใช้งานได้)</option>
                    <option value="ผิดปกติ">ชำรุด / ผิดปกติ</option>
                    <option value="ส่งคืน">ส่งคืน</option>
                    <option value="เก็บสำรอง">เก็บสำรอง</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-[#C4C7C5] mb-1">
                    สถานที่ตั้งปัจจุบัน (Location)
                  </label>
                  <input
                    type="text"
                    value={editEqLocation}
                    disabled={!canEditStructure && !isAddingMissing}
                    onChange={(e) => setEditEqLocation(e.target.value)}
                    placeholder="เช่น OR1, RR, ตึก 15 ชั้น 3..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#282A2C] text-slate-900 dark:text-[#E3E3E3] outline-none focus:border-blue-500 dark:focus:border-[#A8C7FA] disabled:opacity-60 disabled:cursor-not-allowed"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-[#C4C7C5] mb-1">
                    สถานะสำรวจ (Status Note)
                  </label>
                  <input
                    type="text"
                    value={editEqStatusNote}
                    onChange={(e) => setEditEqStatusNote(e.target.value)}
                    placeholder="เช่น ใช้งานได้, ส่งคืน 25/8/66"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#282A2C] text-slate-900 dark:text-[#E3E3E3] outline-none focus:border-blue-500 dark:focus:border-[#A8C7FA]"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 pb-2 border-t border-slate-100 dark:border-white/10">
                <button
                  type="button"
                  onClick={() => {
                    setEditingEq(null);
                    setIsAddingMissing(false);
                  }}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-[#282A2C] text-slate-700 dark:text-[#E3E3E3] font-bold cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 dark:bg-[#282A2C] dark:hover:bg-[#333538] dark:border dark:border-white/15 text-white dark:text-[#E3E3E3] font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{isAddingMissing ? 'เพิ่มรายการ' : 'บันทึก'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Delete Room Equipment Confirmation Modal */}
      {eqToDelete && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[1050] bg-black/65 flex items-center justify-center p-4 animate-in fade-in"
          onClick={() => setEqToDelete(null)}
        >
          <div
            className="w-full max-w-sm bg-white dark:bg-[#1E1F20] rounded-3xl p-5 pb-6 shadow-2xl border border-rose-200 dark:border-white/10 space-y-3 font-sans text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-bold text-rose-600 dark:text-[#F28B82] flex items-center gap-2">
              <AlertTriangle className="w-5 h-5" />
              <span>ยืนยันการลบครุภัณฑ์</span>
            </h3>
            <p className="text-slate-700 dark:text-[#C4C7C5]">
              คุณต้องการลบรายการ <b>"{eqToDelete.item.name}"</b> ออกจากห้อง {currentRoomDef?.n || panelRoomId} ใช่หรือไม่?
            </p>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-white/10">
              <button
                type="button"
                onClick={() => setEqToDelete(null)}
                className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-[#282A2C] text-slate-700 dark:text-[#E3E3E3] font-bold cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteEq}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer shadow-sm"
              >
                ยืนยันลบ
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* 12-Field Equipment Detail Modal */}
      <EquipmentDetailModal
        isOpen={Boolean(viewingDetailItem)}
        item={viewingDetailItem?.item || null}
        result={viewingDetailItem?.result}
        val={viewingDetailItem?.val}
        note={viewingDetailItem?.note}
        onClose={() => setViewingDetailItem(null)}
        onEdit={(it) => openEditEqModal(it)}
        onZoomImage={onZoomImage}
      />

      {/* 🎉 100% Inspection Complete Centered Popup (Preview Only, No Auto GAS Submit) */}
      {showCompletionModal && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[1050] bg-black/65 flex items-center justify-center p-4 animate-in fade-in"
          onClick={() => !isConfirmingPreview && setShowCompletionModal(false)}
        >
          <div
            className="w-full max-w-md bg-white dark:bg-[#1E1F20] rounded-3xl p-6 pb-7 shadow-2xl border border-emerald-200 dark:border-white/10 space-y-4 font-sans text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-14 h-14 mx-auto rounded-full bg-emerald-500/12 dark:bg-emerald-500/15 text-emerald-600 dark:text-[#81C995] flex items-center justify-center">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-lg font-extrabold text-slate-900 dark:text-[#E3E3E3]">
                ตรวจเช็กครุภัณฑ์ครบ 100% แล้ว
              </h3>
              <p className="text-sm text-slate-600 dark:text-[#C4C7C5] leading-relaxed">
                คุณตรวจเช็กครบทุกรายการแล้ว ต้องการกดยืนยันเพื่อส่งข้อมูลเข้าหน้ารายงาน (Preview) หรือไม่?
              </p>
              <p className="text-[11px] text-slate-400 dark:text-[#8E918F]">
                (ระบบจะเปิดหน้ารายงานตัวอย่างเพื่อตรวจสอบ/พิมพ์ PDF และรีเซ็ตการติ๊กเป็นรอบใหม่ โดยยังไม่ส่งเข้า Google Sheets อัตโนมัติ)
              </p>
            </div>
            <div className="flex gap-2.5 pt-2">
              <button
                type="button"
                disabled={isConfirmingPreview}
                onClick={() => setShowCompletionModal(false)}
                className="flex-1 py-2.5 px-4 rounded-xl bg-slate-100 dark:bg-[#282A2C] text-slate-700 dark:text-[#E3E3E3] font-bold text-xs cursor-pointer hover:bg-slate-200 dark:hover:bg-[#333537] transition"
              >
                ตรวจเช็กต่อ
              </button>
              <button
                type="button"
                disabled={isConfirmingPreview}
                onClick={async () => {
                  try {
                    setIsConfirmingPreview(true);
                    setShowCompletionModal(false);
                    if (onPreviewAndReset) {
                      await onPreviewAndReset();
                    } else if (onOpenReport) {
                      await onOpenReport();
                    }
                  } finally {
                    setIsConfirmingPreview(false);
                  }
                }}
                className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-700 dark:text-[#81C995] border border-emerald-500/30 font-bold text-xs shadow-xs flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition disabled:opacity-60"
              >
                <FileText className="w-4 h-4" />
                <span>ยืนยัน (Preview รายงาน)</span>
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Load Standard 91 Equipment Confirmation Modal */}
      {confirmResetEquipment && onResetEquipmentToStandard && typeof document !== 'undefined' && createPortal((() => {
        const masterCount = buildDefaultEquipmentMasterItems().length;
        return (
          <div
            className="fixed inset-0 z-[1050] bg-black/65 flex items-center justify-center p-4 animate-in fade-in"
            onClick={() => !isResettingEquipment && setConfirmResetEquipment(false)}
          >
            <div
              className="w-full max-w-md bg-white dark:bg-[#1E1F20] rounded-2xl p-5 shadow-2xl border border-slate-200 dark:border-white/10 space-y-4 font-sans text-xs"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="space-y-1.5">
                <h3 className="text-base font-bold text-slate-900 dark:text-[#E3E3E3]">
                  โหลดข้อมูลครุภัณฑ์มาตรฐาน ({masterCount} รายการ)
                </h3>
                <p className="text-slate-600 dark:text-[#C4C7C5] leading-relaxed">
                  ระบบจะสำรองข้อมูลเดิมอัตโนมัติก่อนนำเข้าชุดมาตรฐาน <b>{masterCount}</b> รายการลงระบบ
                </p>
              </div>
              {masterCount < 91 && (
                <p className="text-[11px] text-amber-700 dark:text-[#FDD663]">
                  พบในชุดตั้งต้น {masterCount} รายการ สามารถเพิ่มรายการที่เหลือได้ใน Admin Center
                </p>
              )}
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-white/10">
                <button
                  type="button"
                  disabled={isResettingEquipment}
                  onClick={() => setConfirmResetEquipment(false)}
                  className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-[#282A2C] text-slate-700 dark:text-[#E3E3E3] font-semibold cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  disabled={isResettingEquipment}
                  onClick={async () => {
                    setIsResettingEquipment(true);
                    setResetEquipmentFeedback(null);
                    try {
                      const res = await onResetEquipmentToStandard();
                      setConfirmResetEquipment(false);
                      setResetEquipmentFeedback({
                        type: res.ok ? 'ok' : 'err',
                        text: res.ok
                          ? res.offlineFallback
                            ? `โหลดครุภัณฑ์มาตรฐาน ${res.writtenCount ?? masterCount} รายการลงหน่วยความจำในเครื่องเรียบร้อยแล้ว${res.error ? ` (${res.error})` : ''}`
                            : `โหลดครุภัณฑ์มาตรฐาน ${res.writtenCount ?? masterCount} รายการลงฐานข้อมูลเรียบร้อยแล้ว`
                          : res.error || 'ไม่สามารถโหลดข้อมูลครุภัณฑ์มาตรฐานได้',
                      });
                    } catch (err: any) {
                      setConfirmResetEquipment(false);
                      setResetEquipmentFeedback({
                        type: 'err',
                        text: err?.message || 'เกิดข้อผิดพลาดในการโหลดข้อมูลครุภัณฑ์มาตรฐาน',
                      });
                    } finally {
                      setIsResettingEquipment(false);
                    }
                  }}
                  className="px-4 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 dark:bg-[#282A2C] dark:hover:bg-[#333538] dark:border dark:border-white/15 disabled:opacity-60 text-white dark:text-[#E3E3E3] font-semibold cursor-pointer inline-flex items-center gap-1.5"
                >
                  {isResettingEquipment && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                  <span>{isResettingEquipment ? 'กำลังโหลด...' : 'ยืนยันโหลดข้อมูล'}</span>
                </button>
              </div>
            </div>
          </div>
        );
      })(), document.body)}
      {/* Bulk Equipment Action Confirmation Modal (Pass All Month / Clear Checks) */}
      {pendingBulkAction && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[1050] bg-black/65 flex items-center justify-center p-4 animate-in fade-in"
          onClick={() => setPendingBulkAction(null)}
        >
          <div
            className="w-full max-w-md bg-white dark:bg-[#1E1F20] rounded-2xl p-5 shadow-2xl border border-slate-200 dark:border-white/10 space-y-4 font-sans text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1.5">
              <h3 className="text-base font-bold text-slate-900 dark:text-[#E3E3E3]">
                {pendingBulkAction === 'pass_all'
                  ? 'ยืนยันตรวจผ่านครุภัณฑ์ทั้งเดือนนี้?'
                  : 'ยืนยันล้างค่าผลการตรวจครุภัณฑ์?'}
              </h3>
              <p className="text-slate-600 dark:text-[#C4C7C5] leading-relaxed">
                {pendingBulkAction === 'pass_all'
                  ? `ระบบจะติ๊ก "ใช้งานได้ (ปกติ)" ให้ครุภัณฑ์ทุกห้องรวม ${overallEquipmentStats.total} รายการทันที`
                  : 'ระบบจะล้างเฉพาะผลการติ๊กตรวจเช็กทุกห้องกลับเป็นสถานะ "รอตรวจ" โดยยังคงรายการครุภัณฑ์ไว้ครบถ้วน'}
              </p>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-white/10">
              <button
                type="button"
                onClick={() => setPendingBulkAction(null)}
                className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-[#282A2C] text-slate-700 dark:text-[#E3E3E3] font-semibold cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={() => {
                  const action = pendingBulkAction;
                  setPendingBulkAction(null);
                  if (action === 'pass_all') {
                    onPassAllEquipment?.();
                  } else if (action === 'clear_checks') {
                    onClearAllEquipmentChecks?.();
                  }
                }}
                className={`px-4 py-2 rounded-xl font-bold cursor-pointer ${
                  pendingBulkAction === 'pass_all'
                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                    : 'bg-amber-600 hover:bg-amber-500 text-white'
                }`}
              >
                {pendingBulkAction === 'pass_all' ? 'ยืนยันตรวจผ่านทั้งหมด' : 'ยืนยันล้างค่า'}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      <ItemContextMenu
        isOpen={Boolean(eqContextMenuState)}
        x={eqContextMenuState?.x ?? 0}
        y={eqContextMenuState?.y ?? 0}
        itemName={eqContextMenuState?.item?.name || ''}
        onClose={() => setEqContextMenuState(null)}
        onEdit={
          eqContextMenuState && onEditEquipment
            ? () => {
                if (eqContextMenuState.roomId !== panelRoomId) {
                  onSelectRoom(eqContextMenuState.roomId);
                }
                openEditEqModal(eqContextMenuState.item);
              }
            : undefined
        }
        onDelete={
          eqContextMenuState && onDeleteEquipment
            ? () => {
                if (eqContextMenuState.roomId !== panelRoomId) {
                  onSelectRoom(eqContextMenuState.roomId);
                }
                setEqToDelete({
                  item: eqContextMenuState.item,
                  key: eqContextMenuState.itemKey,
                });
              }
            : undefined
        }
        canDelete={Boolean(onDeleteEquipment)}
      />
    </div>
  );
});
