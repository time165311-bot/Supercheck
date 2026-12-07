import React, { useState, useRef, useEffect, useMemo } from 'react';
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
  RefreshCw,
  ArrowLeft,
  Pencil,
  Trash2,
  Save,
  Eye,
  FileText,
  FileSpreadsheet,
  Plus,
  MapPin,
  ChevronDown,
  ChevronRight,
  LayoutGrid,
  List,
} from 'lucide-react';
import { EquipmentItem, RoomDef, CheckItemState } from '../types';
import { CORRIDORS, CORRIDOR_LABELS } from '../constants/initialData';
import { EquipmentDetailModal } from './EquipmentDetailModal';
import { isValidInventoryItem } from '../utils/inventoryStats';
import { useHistoryLayer } from '../hooks/useNavigationHistory';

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
  onDeleteEquipment?: (roomId: string, itemId: string) => void;
  onClearAllEquipment?: () => void;
  canEditStructure?: boolean;
}

export const FloorMap: React.FC<FloorMapProps> = ({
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
  onDeleteEquipment,
  onClearAllEquipment: _onClearAllEquipment,
  canEditStructure = true,
}) => {
  const isDark = theme === 'dark';
  const [searchTerm, setSearchTerm] = useState('');
  const [zoomScale, setZoomScale] = useState<number>(1.0);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [roomFilterMode, setRoomFilterMode] = useState<'pending' | 'defective' | 'all'>('all');
  const [viewMode, setViewMode] = useState<'map' | 'list'>('map');
  const [collapsedRoomIds, setCollapsedRoomIds] = useState<Record<string, boolean>>({});
  const [fitScale, setFitScale] = useState<number>(0.55);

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
  const [editEqStatus, setEditEqStatus] = useState('ปกติ');
  const [editEqError, setEditEqError] = useState('');
  const [eqToDelete, setEqToDelete] = useState<{ item: EquipmentItem; key: string } | null>(null);

  // Equipment Detail Modal state
  const [viewingDetailItem, setViewingDetailItem] = useState<{
    item: EquipmentItem;
    result?: string;
    note?: string;
  } | null>(null);

  // Drawer Search Term
  const [drawerSearchTerm, setDrawerSearchTerm] = useState('');

  // Add Missing Sequence Mode
  const [isAddingMissing, setIsAddingMissing] = useState(false);

  // 100% Completion alert modal state
  const [showCompletionModal, setShowCompletionModal] = useState(false);
  const [isConfirmingPreview, setIsConfirmingPreview] = useState(false);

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

  // Notify App.tsx when any FloorMap drawer or modal is active so floating bars and header hide cleanly
  useEffect(() => {
    const anyModal = Boolean(
      isInspectionDrawerOpen || editingEq || eqToDelete || viewingDetailItem || showCompletionModal
    );
    window.dispatchEvent(new CustomEvent('modal_state_change', { detail: { open: anyModal } }));
  }, [isInspectionDrawerOpen, editingEq, eqToDelete, viewingDetailItem, showCompletionModal]);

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
    setEditEqNo(item.no || item.orderNumber || '');
    setEditEqCode(item.code || item.assetCode || '');
    setEditEqSap(item.sap || item.sapCode || '');
    setEditEqSpec(item.spec || '');
    setEditEqSource(item.source || '');
    setEditEqDate(item.date || '');
    setEditEqQty(String(item.qty || '1'));
    setEditEqTax(String(item.tax || ''));
    setEditEqPrice(String(item.price || ''));
    setEditEqRoomId(item.roomId || activeRoomId);

    const itemKey = item.id || `${activeRoomId}_${item.no || ''}`;
    const altKey = `${currentRoomDef?.n || activeRoomId}|${item.name}|${item.code || ''}`;
    const check = currentRoomChecks[itemKey] || currentRoomChecks[altKey];
    setEditEqStatus(check?.result || item.status || 'ปกติ');
    setEditEqError('');
  };

  const openAddMissingModal = (prefillOrderNum?: number) => {
    const orderStr = prefillOrderNum ? String(prefillOrderNum) : '';
    const defaultRoom = rooms.find((r) => r.m && r.id === activeRoomId)?.id || rooms.find((r) => r.m)?.id || 'anes';
    setIsAddingMissing(true);
    setEditingEq({
      id: orderStr ? `eq_reg_${orderStr.padStart(4, '0')}` : `eq_manual_${Date.now()}`,
      name: '',
      no: orderStr,
      orderNumber: orderStr,
      code: '',
      sap: '',
      spec: '',
      source: 'เงินบำรุง',
      date: '',
      qty: '1',
      tax: '7',
      price: '',
      roomId: defaultRoom,
      type: 'room',
      status: 'ปกติ',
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
    setEditEqStatus('ปกติ');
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
    const targetRoomId = structureLocked ? (editingEq.roomId || activeRoomId) : (editEqRoomId || activeRoomId);
    const targetRoomDef = rooms.find((r) => r.id === targetRoomId) || currentRoomDef;
    const numericOrder = parseInt(editEqNo.trim().replace(/\D/g, ''), 10);
    const resolvedId = isAddingMissing
      ? !isNaN(numericOrder)
        ? `eq_reg_${String(numericOrder).padStart(4, '0')}`
        : `eq_manual_${Date.now()}`
      : editingEq.id || `${targetRoomId}_${editEqNo.trim() || Date.now()}`;

    const updated: EquipmentItem = structureLocked
      ? {
          ...editingEq,
          id: resolvedId,
          status: editEqStatus,
          type: 'room',
        }
      : {
          ...editingEq,
          id: resolvedId,
          name: resolvedName,
          no: editEqNo.trim(),
          orderNumber: editEqNo.trim(),
          code: editEqCode.trim(),
          assetCode: editEqCode.trim(),
          sap: editEqSap.trim(),
          sapCode: editEqSap.trim(),
          spec: editEqSpec.trim(),
          source: editEqSource.trim(),
          date: editEqDate.trim(),
          qty: editEqQty.trim() || '1',
          tax: editEqTax.trim(),
          price: editEqPrice.trim(),
          roomId: targetRoomId,
          location: targetRoomDef?.n || targetRoomId,
          status: editEqStatus,
          type: 'room',
        };
    onEditEquipment?.(isAddingMissing ? targetRoomId : activeRoomId, updated);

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
    onDeleteEquipment?.(activeRoomId, eqToDelete.key);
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
    if (!activeRoomId) return null;
    return rooms.find((r) => r.id === activeRoomId) || null;
  }, [rooms, activeRoomId]);

  const currentRoomItems = useMemo(() => {
    if (!activeRoomId) return [];
    const seen = new Set<string>();
    return (equipment[activeRoomId] || []).filter((it) => {
      if (!isValidInventoryItem(it)) return false;
      if (it.id) {
        if (seen.has(it.id)) return false;
        seen.add(it.id);
      }
      return true;
    });
  }, [equipment, activeRoomId]);

  const currentRoomChecks = useMemo(() => {
    if (!activeRoomId) return {};
    return globalChecks[activeRoomId] || {};
  }, [globalChecks, activeRoomId]);

  const currentRoomStat = activeRoomId ? roomStatsMap[activeRoomId] : undefined;

  // Quick action: 3-State Toggle Mark All Items in Active Room (Toggle between All Normal and Reset)
  const isRoomAllPassed = useMemo(() => {
    if (currentRoomItems.length === 0) return false;
    return currentRoomItems.every((item, idx) => {
      const itemKey = item.id || `${activeRoomId}_${idx}`;
      const altKey = `${currentRoomDef?.n || activeRoomId}|${item.name}|${item.code || ''}`;
      const check = currentRoomChecks[itemKey] || currentRoomChecks[altKey];
      return check?.result === 'ปกติ';
    });
  }, [currentRoomItems, currentRoomChecks, activeRoomId, currentRoomDef]);

  const handleToggleMarkAllRoom = () => {
    if (!onToggleCheck) return;
    if (isRoomAllPassed) {
      currentRoomItems.forEach((eq, idx) => {
        const itemKey = eq.id || `${activeRoomId}_${idx}`;
        onToggleCheck(activeRoomId, itemKey, '', eq.name, undefined, true, '');
      });
    } else {
      currentRoomItems.forEach((eq, idx) => {
        const itemKey = eq.id || `${activeRoomId}_${idx}`;
        onToggleCheck(activeRoomId, itemKey, 'ปกติ', eq.name, undefined, true);
      });
    }
  };

  // Detect 100% completion across all interactive rooms and prompt for Preview
  const overallEquipmentStats = useMemo(() => {
    let total = 0;
    let checked = 0;
    interactiveRooms.forEach((r) => {
      const st = roomStatsMap[r.id];
      if (st) {
        total += st.total;
        checked += st.checked;
      }
    });
    return { total, checked };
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
        const raw = String(it.orderNumber || it.no || '').trim();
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
      const no = String(it.no || it.orderNumber || '').toLowerCase();
      const code = (it.code || it.assetCode || '').toLowerCase();
      const sap = (it.sap || it.sapCode || '').toLowerCase();
      const spec = (it.spec || '').toLowerCase();
      return name.includes(q) || no.includes(q) || code.includes(q) || sap.includes(q) || spec.includes(q);
    });
  }, [currentRoomItems, drawerSearchTerm]);

  const isRoomGroupedView = viewMode === 'list' || roomFilterMode !== 'all';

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
          const no = String(it.no || it.orderNumber || '').toLowerCase();
          const code = (it.code || it.assetCode || '').toLowerCase();
          const sap = (it.sap || it.sapCode || '').toLowerCase();
          const spec = (it.spec || '').toLowerCase();
          const roomN = (r.n || r.id).toLowerCase();
          if (
            !name.includes(q) &&
            !no.includes(q) &&
            !code.includes(q) &&
            !sap.includes(q) &&
            !spec.includes(q) &&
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
      const maxDesktopHeightScale = w >= 768 ? 720 / FLOOR_WORLD_H : 620 / FLOOR_WORLD_H;
      const next = Math.min(widthScale, maxDesktopHeightScale, 0.78);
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
  }, [roomFilterMode, viewMode]);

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
        const no = String(it.no || it.orderNumber || '').toLowerCase();
        const code = (it.code || it.assetCode || '').toLowerCase();
        const sap = (it.sap || it.sapCode || '').toLowerCase();
        const spec = (it.spec || '').toLowerCase();
        if (
          name.includes(q) ||
          no.includes(q) ||
          code.includes(q) ||
          sap.includes(q) ||
          spec.includes(q)
        ) {
          matches.push({ room: r, item: it });
          hitRooms[r.id] = true;
        }
      });
    });
  }

  const handleRoomClick = (roomId: string) => {
    if (dragMovedRef.current) return;
    handleOpenRoomDrawer(roomId);
  };

  const renderSpatialRoom = (r: RoomDef) => {
    const left = r.x - FLOOR_ORIGIN_X;
    const top = r.y - FLOOR_ORIGIN_Y;

    if (!r.m) {
      return (
        <div
          key={r.id}
          style={{ left, top, width: r.w, height: r.h }}
          className="absolute rounded-md border border-slate-200/80 dark:border-white/10 bg-slate-100/85 dark:bg-[#131314]/80 flex items-center justify-center p-1 text-center select-none pointer-events-none"
        >
          <span className="font-sans text-[13px] font-medium text-slate-400 dark:text-[#8E918F] leading-tight whitespace-pre-line">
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
    const isSelected = isInspectionDrawerOpen && activeRoomId === r.id;
    const isDimmedByFilter =
      (roomFilterMode === 'pending' && isFullyChecked) ||
      (roomFilterMode === 'defective' && !hasDefect);

    const toneClass = isSelected
      ? 'border-blue-600 dark:border-[#A8C7FA] ring-4 ring-blue-500/25 bg-blue-50/90 dark:bg-[#A8C7FA]/15 shadow-lg z-20'
      : hasDefect
      ? 'border-rose-400 dark:border-rose-400/70 bg-rose-50/90 dark:bg-rose-950/35 hover:border-rose-500'
      : isFullyChecked
      ? 'border-emerald-400 dark:border-emerald-400/60 bg-emerald-50/85 dark:bg-emerald-950/30 hover:border-emerald-500'
      : checked > 0
      ? 'border-amber-400 dark:border-amber-400/60 bg-amber-50/85 dark:bg-amber-950/25 hover:border-amber-500'
      : isHit
      ? 'border-blue-500 dark:border-[#A8C7FA] ring-4 ring-blue-400/30 bg-blue-50/85 dark:bg-[#A8C7FA]/15 z-10'
      : 'border-slate-300 dark:border-white/20 bg-white dark:bg-[#282A2C] hover:border-blue-400 dark:hover:border-[#A8C7FA]/70 shadow-xs';

    const badgeTone = hasDefect
      ? 'bg-rose-600 text-white'
      : isFullyChecked
      ? 'bg-emerald-600 text-white'
      : checked > 0
      ? 'bg-amber-500 text-white'
      : total > 0
      ? 'bg-slate-200 dark:bg-[#131314] text-slate-700 dark:text-[#C4C7C5]'
      : 'bg-slate-100 dark:bg-[#131314]/80 text-slate-400 dark:text-[#8E918F]';

    const compactHeight = r.h < 90;

    return (
      <button
        key={r.id}
        type="button"
        onClick={() => handleRoomClick(r.id)}
        style={{ left, top, width: r.w, height: r.h }}
        className={`absolute rounded-lg border-2 transition-[border-color,box-shadow,background-color,opacity,transform] duration-150 cursor-pointer flex flex-col items-center justify-center p-1.5 text-center select-none ${toneClass} ${
          isDimmedByFilter ? 'opacity-40 hover:opacity-90' : 'opacity-100'
        }`}
        title={`${r.n || r.l.replace(/\|/g, ' ')} (${checked}/${total})`}
      >
        <div
          className={`w-full flex items-center justify-center ${
            compactHeight ? 'flex-row gap-1.5' : 'flex-col gap-1.5'
          }`}
        >
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/60 dark:border-black/30"
            style={{ backgroundColor: r.c || '#0ea5e9' }}
            aria-hidden="true"
          />
          <span className="font-sans font-extrabold text-[17px] leading-[1.15] text-slate-900 dark:text-[#E3E3E3] whitespace-pre-line">
            {r.l.replace(/\|/g, '\n')}
          </span>
          {total > 0 && (
            <span
              className={`px-2 py-0.5 rounded-md font-sans text-[13px] font-bold tabular-nums whitespace-nowrap shrink-0 ${badgeTone}`}
            >
              {checked}/{total}
            </span>
          )}
        </div>
      </button>
    );
  };

  return (
    <div className="relative space-y-2.5 font-['TH_Sarabun_New'] pb-8 text-slate-900 dark:text-[#E3E3E3]">
      {/* Compact 1-Line Summary Bar (ค้างตรวจ / พบชำรุด / ทั้งหมด) */}
      <div className="px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1E1F20] flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 text-xs font-bold tabular-nums whitespace-nowrap font-sans">
          <span className="text-slate-900 dark:text-[#E3E3E3]">
            ตรวจแล้ว {overallEquipmentStats.checked}/{overallEquipmentStats.total}
          </span>
          {missingSequenceInfo.missingNumbers.length > 0 && onEditEquipment && canEditStructure && (
            <button
              type="button"
              onClick={() => openAddMissingModal(missingSequenceInfo.missingNumbers[0])}
              className="text-amber-700 dark:text-[#FDD663] hover:underline cursor-pointer flex items-center gap-0.5"
              title={`เพิ่มครุภัณฑ์ลำดับที่ขาด (#${missingSequenceInfo.missingNumbers[0]})`}
            >
              <span>· ขาด {missingSequenceInfo.missingNumbers.length} ลำดับ</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap font-sans">
          <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-[#131314] border border-slate-200/80 dark:border-white/10 text-xs shrink-0">
            <button
              type="button"
              onClick={() => setViewMode('map')}
              className={`px-2.5 py-1 rounded-md font-bold transition cursor-pointer whitespace-nowrap inline-flex items-center gap-1 ${
                viewMode === 'map' && roomFilterMode === 'all'
                  ? 'bg-white dark:bg-[#282A2C] text-blue-700 dark:text-[#A8C7FA] shadow-2xs'
                  : 'text-slate-600 dark:text-[#C4C7C5] hover:text-slate-900 dark:hover:text-[#E3E3E3]'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>แผนผังห้อง</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`px-2.5 py-1 rounded-md font-bold transition cursor-pointer whitespace-nowrap inline-flex items-center gap-1 ${
                viewMode === 'list'
                  ? 'bg-white dark:bg-[#282A2C] text-blue-700 dark:text-[#A8C7FA] shadow-2xs'
                  : 'text-slate-600 dark:text-[#C4C7C5] hover:text-slate-900 dark:hover:text-[#E3E3E3]'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span>รายการตรวจตามห้อง</span>
            </button>
          </div>

          <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-[#131314] border border-slate-200/80 dark:border-white/10 text-xs shrink-0">
            <button
              type="button"
              onClick={() => setRoomFilterMode('pending')}
              className={`px-2.5 py-1 rounded-md font-bold transition cursor-pointer whitespace-nowrap tabular-nums ${
                roomFilterMode === 'pending'
                  ? 'bg-white dark:bg-[#282A2C] text-blue-700 dark:text-[#A8C7FA] shadow-2xs'
                  : 'text-slate-600 dark:text-[#C4C7C5] hover:text-slate-900 dark:hover:text-[#E3E3E3]'
              }`}
            >
              ค้างตรวจ {pendingRooms.length}
            </button>
            <button
              type="button"
              onClick={() => setRoomFilterMode('defective')}
              className={`px-2.5 py-1 rounded-md font-bold transition cursor-pointer whitespace-nowrap tabular-nums ${
                roomFilterMode === 'defective'
                  ? 'bg-rose-500/15 text-rose-700 dark:text-[#F28B82] shadow-2xs'
                  : 'text-slate-600 dark:text-[#C4C7C5] hover:text-slate-900 dark:hover:text-[#E3E3E3]'
              }`}
            >
              พบชำรุด {defectiveRooms.length}
            </button>
            <button
              type="button"
              onClick={() => setRoomFilterMode('all')}
              className={`px-2.5 py-1 rounded-md font-bold transition cursor-pointer whitespace-nowrap tabular-nums ${
                roomFilterMode === 'all'
                  ? 'bg-white dark:bg-[#282A2C] text-slate-900 dark:text-[#E3E3E3] shadow-2xs'
                  : 'text-slate-600 dark:text-[#C4C7C5] hover:text-slate-900 dark:hover:text-[#E3E3E3]'
              }`}
            >
              ทั้งหมด {interactiveRooms.length}
            </button>
          </div>
        </div>
      </div>

      {/* Interactive Search Bar & Zoom Controls Header */}
      <div className="space-y-2.5">
        <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-[#8E918F]" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="ค้นหาเลขครุภัณฑ์, SAP, ห้อง, หรือชื่อเครื่องมือ..."
              className="w-full h-8.5 pl-8 pr-7 bg-white dark:bg-[#1E1F20] text-slate-900 dark:text-[#E3E3E3] rounded-xl border border-slate-200 dark:border-white/10 focus:border-blue-500 dark:focus:border-[#A8C7FA] text-xs outline-none transition font-sans placeholder:text-slate-400 dark:placeholder:text-[#8E918F]"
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

          {!isRoomGroupedView && (
            <div className="flex items-center gap-1 bg-white dark:bg-[#1E1F20] p-0.5 rounded-xl border border-slate-200 dark:border-white/10 text-xs shrink-0">
              <button
                type="button"
                onClick={handleZoomOut}
                title="ย่อผังห้อง"
                className="p-1.5 rounded-lg text-slate-600 dark:text-[#C4C7C5] hover:bg-slate-100 dark:hover:bg-[#282A2C] transition cursor-pointer"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>

              <span className="text-[11px] font-mono font-bold text-slate-800 dark:text-[#E3E3E3] w-11 text-center select-none tabular-nums">
                {Math.round(zoomScale * 100)}%
              </span>

              <button
                type="button"
                onClick={handleZoomIn}
                title="ขยายผังห้อง"
                className="p-1.5 rounded-lg text-slate-600 dark:text-[#C4C7C5] hover:bg-slate-100 dark:hover:bg-[#282A2C] transition cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>

              {(zoomScale !== 1.0 || pan.x !== 0 || pan.y !== 0) && (
                <button
                  type="button"
                  onClick={handleResetZoom}
                  title="รีเซ็ตผัง"
                  className="p-1.5 rounded-lg text-blue-600 dark:text-[#A8C7FA] hover:bg-blue-50 dark:hover:bg-[#282A2C] transition cursor-pointer flex items-center gap-1 text-[11px] font-bold active:scale-95"
                >
                  <RotateCcw className="w-3 h-3" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Room-Grouped Collapsible Accordion Panel ('รายการตรวจตามห้อง' OR active pending/defective filter) */}
        {isRoomGroupedView && (
          <div className="space-y-2.5 font-sans">
            <div className="bg-white dark:bg-[#1E1F20] rounded-2xl border border-slate-200 dark:border-white/10 px-3.5 py-2.5 flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 text-xs sm:text-sm font-bold">
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    roomFilterMode === 'defective'
                      ? 'bg-rose-500 dark:bg-[#F28B82]'
                      : roomFilterMode === 'pending'
                      ? 'bg-amber-500 dark:bg-[#FDD663]'
                      : 'bg-blue-500 dark:bg-[#A8C7FA]'
                  }`}
                  aria-hidden="true"
                />
                <span className="text-slate-900 dark:text-[#E3E3E3]">
                  {roomFilterMode === 'defective'
                    ? 'รายการพบชำรุดแยกตามห้อง'
                    : roomFilterMode === 'pending'
                    ? 'รายการค้างตรวจแยกตามห้อง'
                    : 'รายการตรวจเช็กแยกตามห้อง'}
                </span>
                <span className="text-slate-500 dark:text-[#8E918F] tabular-nums font-normal">
                  · {roomGroupedSections.length} ห้อง · {totalGroupedItemsCount} รายการ
                </span>
              </div>

              <div className="flex items-center gap-2">
                {roomFilterMode !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setRoomFilterMode('all')}
                    className="text-xs font-bold text-slate-600 dark:text-[#C4C7C5] hover:underline cursor-pointer"
                  >
                    แสดงทุกสถานะ
                  </button>
                )}
                {viewMode === 'list' && (
                  <button
                    type="button"
                    onClick={() => {
                      setRoomFilterMode('all');
                      setViewMode('map');
                    }}
                    className="text-xs font-bold text-blue-600 dark:text-[#A8C7FA] hover:underline cursor-pointer"
                  >
                    สลับไปแผนผังห้อง
                  </button>
                )}
              </div>
            </div>

            {roomGroupedSections.length === 0 ? (
              <div className="bg-white dark:bg-[#1E1F20] rounded-2xl border border-slate-200 dark:border-white/10 p-8 text-center text-xs sm:text-sm text-slate-500 dark:text-[#8E918F]">
                {roomFilterMode === 'defective'
                  ? 'ไม่พบรายการครุภัณฑ์ที่ชำรุดในทุกห้อง'
                  : roomFilterMode === 'pending'
                  ? 'ตรวจเช็กครุภัณฑ์ครบทุกรายการในทุกห้องแล้ว'
                  : 'ไม่พบรายการครุภัณฑ์ที่ตรงตามคำค้นหา'}
              </div>
            ) : (
              <div className="space-y-2.5">
                {roomGroupedSections.map(({ room, stat, items: roomItems }) => {
                  const isCollapsed = Boolean(collapsedRoomIds[room.id]);
                  const isRoomAllNormal = stat.total > 0 && stat.normal === stat.total;

                  return (
                    <div
                      key={room.id}
                      className="bg-white dark:bg-[#1E1F20] rounded-2xl border border-slate-200 dark:border-white/10 overflow-hidden"
                    >
                      {/* Room Accordion Header */}
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() =>
                          setCollapsedRoomIds((prev) => ({
                            ...prev,
                            [room.id]: !prev[room.id],
                          }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setCollapsedRoomIds((prev) => ({
                              ...prev,
                              [room.id]: !prev[room.id],
                            }));
                          }
                        }}
                        className="px-3.5 py-2.5 bg-slate-50/80 dark:bg-[#18191B] border-b border-slate-200/80 dark:border-white/10 flex items-center justify-between gap-2 flex-wrap cursor-pointer select-none hover:bg-slate-100/80 dark:hover:bg-[#222426] transition-colors"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {isCollapsed ? (
                            <ChevronRight className="w-4 h-4 text-slate-500 dark:text-[#8E918F] shrink-0" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-slate-500 dark:text-[#8E918F] shrink-0" />
                          )}
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: room.c || '#0ea5e9' }}
                            aria-hidden="true"
                          />
                          <span className="font-bold text-xs sm:text-sm text-slate-900 dark:text-[#E3E3E3] truncate">
                            {room.n}
                          </span>
                          <span className="px-2 py-0.5 rounded-md text-[11px] font-bold tabular-nums bg-slate-200/70 dark:bg-[#282A2C] text-slate-700 dark:text-[#C4C7C5] shrink-0">
                            {stat.checked}/{stat.total}
                          </span>
                          {stat.defective > 0 && (
                            <span className="px-2 py-0.5 rounded-md text-[11px] font-bold tabular-nums bg-rose-500/15 text-rose-700 dark:text-[#F28B82] shrink-0">
                              ชำรุด {stat.defective}
                            </span>
                          )}
                          {roomFilterMode !== 'all' && (
                            <span className="text-[11px] text-slate-500 dark:text-[#8E918F] tabular-nums">
                              (แสดง {roomItems.length})
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => handleMarkRoomAllNormal(room.id)}
                            className={`px-2.5 py-1 rounded-lg text-xs font-bold inline-flex items-center gap-1 border transition-colors cursor-pointer active:scale-95 whitespace-nowrap ${
                              isRoomAllNormal
                                ? 'bg-emerald-500/15 text-emerald-700 border-emerald-500/35 dark:text-[#81C995]'
                                : 'bg-white dark:bg-[#282A2C] text-slate-700 dark:text-[#E3E3E3] border-slate-200 dark:border-white/10 hover:border-emerald-500/50 hover:text-emerald-700 dark:hover:text-[#81C995]'
                            }`}
                            title={isRoomAllNormal ? 'ยกเลิกผลตรวจทั้งห้องนี้' : 'ติ๊กผ่านปกติทุกรายการในห้องนี้'}
                          >
                            <Check className="w-3.5 h-3.5" strokeWidth={2.5} />
                            <span>{isRoomAllNormal ? 'ผ่านทั้งห้องแล้ว' : 'ผ่านทั้งห้องนี้'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleOpenRoomDrawer(room.id)}
                            className="px-2.5 py-1 rounded-lg text-xs font-bold bg-slate-100 dark:bg-[#282A2C] text-slate-700 dark:text-[#C4C7C5] hover:text-blue-600 dark:hover:text-[#A8C7FA] border border-slate-200 dark:border-white/10 cursor-pointer whitespace-nowrap"
                          >
                            แผงห้อง
                          </button>
                        </div>
                      </div>

                      {/* Room Items Grid */}
                      {!isCollapsed && (
                        <div className="p-3 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
                          {roomItems.map(({ item, itemKey, check, idx }) => {
                            const isOk = check?.result === 'ปกติ';
                            const isBad = check?.result === 'ผิดปกติ';
                            return (
                              <div
                                key={`${room.id}__${itemKey}__${idx}`}
                                className={`p-2.5 rounded-xl border transition-colors space-y-2 bg-white dark:bg-[#1a1b1e] ${
                                  isBad
                                    ? 'border-rose-300 dark:border-rose-500/45'
                                    : isOk
                                    ? 'border-emerald-400/70 dark:border-emerald-500/45'
                                    : 'border-slate-200 dark:border-white/10'
                                }`}
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0 flex-1 space-y-0.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setViewingDetailItem({
                                          item,
                                          result: check?.result,
                                          note: check?.note,
                                        })
                                      }
                                      className="text-left font-bold text-xs sm:text-sm text-slate-900 dark:text-[#E3E3E3] hover:text-blue-600 dark:hover:text-[#A8C7FA] leading-snug line-clamp-2 cursor-pointer"
                                    >
                                      {item.no ? `${item.no}. ` : `${idx + 1}. `}{item.name}
                                    </button>
                                    {item.code && (
                                      <div className="text-[10px] font-mono text-slate-400 dark:text-[#8E918F] truncate">
                                        {item.code}
                                      </div>
                                    )}
                                  </div>

                                  <div className="flex items-center gap-1 shrink-0">
                                    {item.img && (
                                      <button
                                        type="button"
                                        onClick={() => onZoomImage?.(item.img!)}
                                        className="w-8 h-8 rounded-lg overflow-hidden border border-slate-200 dark:border-white/10 shrink-0 cursor-pointer"
                                        title="ดูรูปภาพ"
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
                                    {onEditEquipment && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          onSelectRoom(room.id);
                                          openEditEqModal(item);
                                        }}
                                        className="p-1.5 rounded-lg bg-slate-100 hover:bg-blue-50 text-slate-500 hover:text-blue-600 dark:bg-[#282A2C] dark:text-[#C4C7C5] dark:hover:text-[#A8C7FA] transition cursor-pointer"
                                        title="แก้ไข"
                                      >
                                        <Pencil size={13} />
                                      </button>
                                    )}
                                    {onDeleteEquipment && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          onSelectRoom(room.id);
                                          setEqToDelete({ item, key: itemKey });
                                        }}
                                        className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-500 dark:bg-rose-500/15 dark:text-[#F28B82] transition cursor-pointer"
                                        title="ลบรายการ"
                                      >
                                        <Trash2 size={13} />
                                      </button>
                                    )}
                                  </div>
                                </div>

                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onToggleCheck?.(room.id, itemKey, 'ปกติ', item.name);
                                    }}
                                    className={`flex-1 py-1.5 px-2.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1 border transition-colors duration-100 cursor-pointer select-none touch-manipulation ${
                                      isOk
                                        ? 'bg-emerald-500/12 text-emerald-700 border-emerald-500/35 dark:text-[#81C995]'
                                        : 'bg-slate-50 dark:bg-[#282A2C] text-slate-600 dark:text-[#C4C7C5] border-slate-200 dark:border-white/10 hover:text-emerald-700 dark:hover:text-[#81C995]'
                                    }`}
                                  >
                                    <Check size={13} strokeWidth={2.5} className="pointer-events-none" />
                                    <span className="pointer-events-none">ปกติ</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onToggleCheck?.(room.id, itemKey, 'ผิดปกติ', item.name);
                                    }}
                                    className={`flex-1 py-1.5 px-2.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1 border transition-colors duration-100 cursor-pointer select-none touch-manipulation ${
                                      isBad
                                        ? 'bg-rose-500/12 text-rose-700 border-rose-500/35 dark:text-[#F28B82]'
                                        : 'bg-slate-50 dark:bg-[#282A2C] text-slate-600 dark:text-[#C4C7C5] border-slate-200 dark:border-white/10 hover:text-rose-700 dark:hover:text-[#F28B82]'
                                    }`}
                                  >
                                    <X size={13} strokeWidth={2.5} className="pointer-events-none" />
                                    <span className="pointer-events-none">มีปัญหา</span>
                                  </button>
                                </div>

                                {isBad && (
                                  <input
                                    type="text"
                                    value={check?.note || ''}
                                    onChange={(e) => onUpdateNote?.(room.id, itemKey, e.target.value)}
                                    placeholder="ระบุอาการเสีย หรือปัญหาที่พบ..."
                                    className="w-full px-2.5 py-1 text-xs rounded-lg bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 outline-none text-rose-900 dark:text-[#F28B82] placeholder:text-rose-400"
                                  />
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Search Results Dropdown */}
        {searchTerm.trim() && !isRoomGroupedView && (
          <div className="bg-white dark:bg-[#1E1F20] rounded-2xl border border-slate-200 dark:border-white/10 p-2 max-h-48 overflow-y-auto space-y-1 text-xs shadow-lg font-sans">
            {matches.length === 0 ? (
              <div className="p-3 text-center text-slate-400 dark:text-[#8E918F] text-xs">
                ไม่พบครุภัณฑ์ที่ค้นหา
              </div>
            ) : (
              matches.map((m, idx) => (
                <button
                  key={idx}
                  onClick={() => handleOpenRoomDrawer(m.room.id)}
                  className="w-full text-left p-2 rounded-xl hover:bg-slate-50 dark:hover:bg-[#282A2C] flex items-center justify-between gap-2 transition cursor-pointer border border-transparent hover:border-slate-200 dark:hover:border-white/10"
                >
                  <div>
                    <div className="font-bold text-slate-900 dark:text-[#E3E3E3]">
                      {m.item.no && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-50 dark:bg-[#A8C7FA]/15 text-blue-600 dark:text-[#A8C7FA] mr-1.5 font-mono border border-blue-100 dark:border-[#A8C7FA]/25">
                          #{m.item.no}
                        </span>
                      )}
                      {m.item.name}
                    </div>
                  </div>
                  <span className="text-xs font-bold text-blue-600 dark:text-[#A8C7FA] shrink-0">
                    📍 {m.room.n}
                  </span>
                </button>
              ))
            )}
          </div>
        )}

        {/* Original Spatial Architectural OR Floor Plan Canvas */}
        {!isRoomGroupedView && (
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
            className="bg-slate-50 dark:bg-[#18191B] rounded-2xl p-2 sm:p-3 border border-slate-200 dark:border-white/10 overflow-hidden relative flex items-start justify-center"
          >
          {/* Status Legend Pill Bar (Top-Left Overlay) */}
          <div className="absolute top-3 left-3 z-20 hidden sm:flex items-center gap-3 px-2.5 py-1.5 rounded-lg bg-white/90 dark:bg-[#1E1F20]/90 backdrop-blur-xs border border-slate-200 dark:border-white/10 text-[11px] font-sans font-medium text-slate-600 dark:text-[#C4C7C5] pointer-events-none">
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-emerald-500" /> ตรวจครบ
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-amber-500" /> กำลังตรวจ
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-rose-500" /> ชำรุด
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-slate-400" /> รอตรวจ
            </span>
          </div>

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
                className="absolute bg-slate-200/55 dark:bg-[#232527]/75 border border-dashed border-slate-300/60 dark:border-white/5 rounded-xs pointer-events-none"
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
                className="absolute -translate-x-1/2 -translate-y-1/2 font-sans text-[14px] font-bold tracking-wide text-slate-500/80 dark:text-[#8E918F] pointer-events-none whitespace-nowrap select-none"
              >
                {label}
              </div>
            ))}

            {/* Architectural Rooms (Decorative + Interactive) */}
            {rooms.map(renderSpatialRoom)}
          </div>
        </div>
        )}
      </div>

      {/* 📱 3. RIGHT SLIDE-OVER INSPECTION PANEL (Side Sheet Drawer - Elevated above top header) */}
      {/* Backdrop */}
      <div
        className={`fixed inset-0 z-[70] bg-slate-900/60 backdrop-blur-xs transition-opacity duration-300 ${
          isInspectionDrawerOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
        onClick={handleCloseRoomDrawer}
      />

      {/* Slide-Over Side Sheet Container */}
      <div
        className={`fixed inset-y-0 right-0 z-[70] w-full sm:max-w-xl md:max-w-2xl bg-white dark:bg-[#1E1F20] text-slate-900 dark:text-[#E3E3E3] shadow-2xl flex flex-col transition-transform duration-300 ease-out transform ${
          isInspectionDrawerOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
        style={{
          boxShadow: '-8px 0 32px rgba(0, 0, 0, 0.3)',
        }}
      >
        {/* Drawer Header with Single Back Button & Quick Pass All */}
        <div className="p-3.5 sm:p-4 border-b border-slate-200 dark:border-white/10 bg-white dark:bg-[#1E1F20] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={handleCloseRoomDrawer}
              className="px-3 py-2 rounded-2xl bg-slate-100 dark:bg-[#282A2C] text-slate-700 dark:text-[#E3E3E3] border border-slate-200 dark:border-white/10 text-xs font-bold hover:bg-slate-200 dark:hover:bg-[#333537] transition flex items-center gap-1 cursor-pointer active:scale-95 shrink-0"
              title="กลับไปผังห้องผ่าตัด"
            >
              <ArrowLeft className="w-4 h-4 text-blue-600 dark:text-[#A8C7FA]" />
              <span className="hidden xs:inline">ผังห้อง</span>
            </button>

            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-[#E3E3E3] truncate flex items-center gap-1.5">
                <span>📍 {currentRoomDef?.n || activeRoomId}</span>
                <span className="text-xs font-normal text-slate-500 dark:text-[#8E918F]">
                  ({currentRoomItems.length})
                </span>
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-[#8E918F] truncate tabular-nums">
                ตรวจแล้ว {currentRoomStat?.checked || 0}/{currentRoomItems.length} รายการ
                {currentRoomStat?.hasDefect && (
                  <span className="text-rose-600 dark:text-[#F28B82] font-bold ml-1.5">
                    (⚠️ ชำรุด {currentRoomStat.defective})
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleToggleMarkAllRoom}
              className={`px-2.5 sm:px-3 py-2 rounded-xl font-bold text-xs shadow-xs transition cursor-pointer active:scale-95 flex items-center gap-1 border ${
                isRoomAllPassed
                  ? 'bg-amber-500/12 hover:bg-amber-500/20 text-amber-700 dark:text-[#FDD663] border-amber-500/25 dark:border-amber-500/35'
                  : 'bg-emerald-500/12 hover:bg-emerald-500/20 text-emerald-700 dark:text-[#81C995] border-emerald-500/25 dark:border-emerald-500/35'
              }`}
              title={
                isRoomAllPassed
                  ? 'ยกเลิกการตรวจทั้งหมดในห้องนี้ (รีเซ็ตกลับเป็นยังไม่ตรวจ)'
                  : 'ทำเครื่องหมายปกติทุกรายการในห้องนี้'
              }
            >
              {isRoomAllPassed ? <RotateCcw size={15} /> : <CheckCheck size={15} />}
              <span>{isRoomAllPassed ? 'ยกเลิกตรวจ' : 'ผ่านหมด'}</span>
            </button>

            <button
              type="button"
              onClick={handleCloseRoomDrawer}
              className="p-2 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-[#282A2C] dark:hover:bg-[#333537] text-slate-600 dark:text-[#C4C7C5] transition cursor-pointer active:scale-90"
              title="ปิดแผงตรวจเช็ก"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 🔍 Search Input inside Room Drawer */}
        <div className="p-3 border-b border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#131314] shrink-0">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400 dark:text-[#8E918F]" />
            <input
              type="text"
              value={drawerSearchTerm}
              onChange={(e) => setDrawerSearchTerm(e.target.value)}
              placeholder="ค้นหาชื่อเครื่อง, ลำดับ (#), หรือรหัสพัสดุในห้องนี้..."
              className="w-full pl-9 pr-8 py-2 bg-white dark:bg-[#282A2C] text-slate-900 dark:text-[#E3E3E3] rounded-xl border border-slate-200 dark:border-white/10 text-xs outline-none focus:border-blue-500 dark:focus:border-[#A8C7FA] shadow-xs placeholder:text-slate-400 dark:placeholder:text-[#8E918F]"
            />
            {drawerSearchTerm && (
              <button
                type="button"
                onClick={() => setDrawerSearchTerm('')}
                className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600 dark:hover:text-[#E3E3E3] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Drawer Body - Equipment List Immediately Visible */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-5 space-y-3 pb-24 bg-slate-50 dark:bg-[#131314]">
          {displayedDrawerItems.length === 0 ? (
            <div className="p-8 text-center text-slate-400 dark:text-[#8E918F] text-xs">
              {drawerSearchTerm.trim()
                ? `ไม่พบรายการครุภัณฑ์ที่ตรงกับ "${drawerSearchTerm}"`
                : 'ไม่พบรายการครุภัณฑ์ในห้องนี้'}
            </div>
          ) : (
            displayedDrawerItems.map((item, idx) => {
              const itemKey = item.id || `${activeRoomId}_${idx}`;
              const altKey = `${currentRoomDef?.n || activeRoomId}|${item.name}|${item.code || ''}`;
              const check = currentRoomChecks[itemKey] || currentRoomChecks[altKey];

              const isOk = check?.result === 'ปกติ';
              const isBad = check?.result === 'ผิดปกติ';

              return (
                <div
                  key={`${itemKey}__${idx}`}
                  className={`p-3.5 rounded-2xl border transition-colors duration-150 card-perf flex flex-col justify-between space-y-2.5 bg-white dark:bg-[#1E1F20] text-slate-900 dark:text-[#E3E3E3] shadow-xs ${
                    isBad
                      ? 'border-rose-300 dark:border-rose-500/40'
                      : isOk
                      ? 'border-emerald-200 dark:border-emerald-500/30'
                      : 'border-slate-200 dark:border-white/10 hover:border-slate-300 dark:hover:border-white/25'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div
                      className="min-w-0 flex-1 cursor-pointer"
                      onClick={() =>
                        setViewingDetailItem({
                          item,
                          result: check?.result,
                          note: check?.note,
                        })
                      }
                    >
                      <h4 className="font-bold text-sm text-slate-900 dark:text-[#E3E3E3] leading-snug hover:text-blue-600 dark:hover:text-[#A8C7FA] transition-colors">
                        {item.no ? `${item.no}. ` : `${idx + 1}. `}{item.name}
                      </h4>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {item.code && (
                        <span className="text-[10px] px-2 py-0.5 rounded-md bg-slate-100 dark:bg-[#282A2C] text-slate-600 dark:text-[#C4C7C5] border border-slate-200 dark:border-white/10 font-mono whitespace-nowrap">
                          {item.code}
                        </span>
                      )}

                      {item.img && (
                        <div
                          onClick={() => onZoomImage && onZoomImage(item.img!)}
                          className="w-8 h-8 rounded-lg overflow-hidden border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-[#282A2C] shrink-0 cursor-pointer hover:opacity-85 transition relative"
                        >
                          <img
                            src={item.img}
                            alt={item.name}
                            loading="lazy"
                            decoding="async"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setViewingDetailItem({
                            item,
                            result: check?.result,
                            note: check?.note,
                          });
                        }}
                        className="p-1.5 rounded-lg bg-slate-100 hover:bg-blue-50 text-slate-500 hover:text-blue-600 dark:bg-[#282A2C] dark:text-[#C4C7C5] dark:hover:text-[#A8C7FA] transition cursor-pointer active:scale-90"
                        title="ดูรายละเอียดทะเบียนครุภัณฑ์"
                      >
                        <Eye size={14} />
                      </button>

                      {onEditEquipment && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openEditEqModal(item);
                          }}
                          className="p-1.5 rounded-lg bg-slate-100 hover:bg-blue-50 text-slate-500 hover:text-blue-600 dark:bg-[#282A2C] dark:text-[#C4C7C5] dark:hover:text-[#A8C7FA] transition cursor-pointer active:scale-90"
                          title="แก้ไขครุภัณฑ์"
                        >
                          <Pencil size={14} />
                        </button>
                      )}

                      {onDeleteEquipment && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEqToDelete({ item, key: itemKey });
                          }}
                          className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-500 hover:text-rose-600 dark:bg-rose-500/15 dark:text-[#F28B82] dark:hover:bg-rose-500/25 transition cursor-pointer active:scale-90"
                          title="ลบครุภัณฑ์รายการนี้"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Inspection Status Buttons (Soft Muted Tint) */}
                  <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-white/10">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (onToggleCheck) {
                            onToggleCheck(activeRoomId, itemKey, 'ปกติ', item.name);
                          }
                        }}
                        className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors duration-100 cursor-pointer select-none touch-manipulation border ${
                          isOk
                            ? 'bg-emerald-500/12 text-emerald-700 border-emerald-500/25 dark:bg-emerald-500/15 dark:text-[#81C995] dark:border-emerald-500/30'
                            : 'bg-slate-100 dark:bg-[#282A2C] text-slate-600 dark:text-[#C4C7C5] hover:bg-emerald-500/10 dark:hover:bg-emerald-500/15 hover:text-emerald-700 dark:hover:text-[#81C995] border-slate-200 dark:border-white/10'
                        }`}
                      >
                        <Check size={14} strokeWidth={2.5} className="pointer-events-none" />
                        <span className="pointer-events-none">ปกติ</span>
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (onToggleCheck) {
                            onToggleCheck(activeRoomId, itemKey, 'ผิดปกติ', item.name);
                          }
                        }}
                        className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors duration-100 cursor-pointer select-none touch-manipulation border ${
                          isBad
                            ? 'bg-rose-500/12 text-rose-700 border-rose-500/30 dark:bg-rose-500/15 dark:text-[#F28B82] dark:border-rose-500/35'
                            : 'bg-slate-100 dark:bg-[#282A2C] text-slate-600 dark:text-[#C4C7C5] hover:bg-rose-500/10 dark:hover:bg-rose-500/15 hover:text-rose-700 dark:hover:text-[#F28B82] border-slate-200 dark:border-white/10'
                        }`}
                      >
                        <X size={14} strokeWidth={2.5} className="pointer-events-none" />
                        <span className="pointer-events-none">มีปัญหา</span>
                      </button>
                    </div>

                    {/* Defect Note Input */}
                    {isBad && (
                      <input
                        type="text"
                        value={check?.note || ''}
                        onChange={(e) =>
                          onUpdateNote && onUpdateNote(activeRoomId, itemKey, e.target.value)
                        }
                        placeholder="ระบุอาการเสีย หรือปัญหาที่พบ..."
                        className="w-full px-3 py-1.5 text-xs rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 outline-none text-rose-900 dark:text-[#F28B82] placeholder:text-rose-400 dark:placeholder:text-rose-300/60 focus:ring-1 focus:ring-rose-500 shadow-xs"
                      />
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Drawer Footer Sticky Save Button */}
        {onOpenReport && (
          <div className="p-4 border-t border-slate-200 dark:border-white/10 bg-white dark:bg-[#1E1F20] shrink-0">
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
              className="w-full py-3.5 rounded-2xl bg-slate-900 hover:bg-slate-800 dark:bg-[#A8C7FA] dark:hover:bg-[#8FB8F8] text-white dark:text-[#131314] font-bold text-sm shadow-xs transition cursor-pointer active:scale-95 flex items-center justify-center gap-2.5 disabled:opacity-60"
            >
              {isSubmitting ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>กำลังบันทึกข้อมูลเข้า Google Sheets...</span>
                </>
              ) : (
                <>
                  <FileSpreadsheet size={18} />
                  <span>💾 บันทึกเข้า Sheets & พรีวิวรายงาน A4</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {/* Edit / Add 12-Field Room Equipment Modal */}
      {editingEq && (
        <div
          className="fixed inset-0 z-[80] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in"
          onClick={() => {
            setEditingEq(null);
            setIsAddingMissing(false);
          }}
        >
          <div
            className="w-full max-w-lg max-h-[88vh] flex flex-col bg-white dark:bg-[#1E1F20] rounded-3xl shadow-2xl border border-slate-200 dark:border-white/10 font-sans text-xs overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between p-4 sm:p-5 border-b border-slate-100 dark:border-white/10 shrink-0">
              <h3 className="text-base font-bold text-slate-900 dark:text-[#E3E3E3] flex items-center gap-2">
                {isAddingMissing ? (
                  <Plus className="w-4 h-4 text-amber-600 dark:text-[#FDD663]" />
                ) : (
                  <Pencil className="w-4 h-4 text-blue-600 dark:text-[#A8C7FA]" />
                )}
                <span>
                  {isAddingMissing
                    ? `เพิ่มครุภัณฑ์แทรกตามลำดับ ${editEqNo ? `(#${editEqNo})` : ''}`
                    : `แก้ไขครุภัณฑ์ (${currentRoomDef?.n || activeRoomId})`}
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
                    สถานที่ตั้ง / ห้อง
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
                  className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-[#A8C7FA] dark:hover:bg-[#8FB8F8] text-white dark:text-[#131314] font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{isAddingMissing ? 'เพิ่มรายการ' : 'บันทึก'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Room Equipment Confirmation Modal */}
      {eqToDelete && (
        <div
          className="fixed inset-0 z-[80] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in"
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
              คุณต้องการลบรายการ <b>"{eqToDelete.item.name}"</b> ออกจากห้อง {currentRoomDef?.n || activeRoomId} ใช่หรือไม่?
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
        </div>
      )}

      {/* 12-Field Equipment Detail Modal */}
      <EquipmentDetailModal
        isOpen={Boolean(viewingDetailItem)}
        item={viewingDetailItem?.item || null}
        result={viewingDetailItem?.result}
        note={viewingDetailItem?.note}
        onClose={() => setViewingDetailItem(null)}
        onEdit={(it) => openEditEqModal(it)}
        onZoomImage={onZoomImage}
      />

      {/* 🎉 100% Inspection Complete Centered Popup (Preview Only, No Auto GAS Submit) */}
      {showCompletionModal && (
        <div
          className="fixed inset-0 z-[80] bg-black/65 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in"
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
        </div>
      )}
    </div>
  );
};
