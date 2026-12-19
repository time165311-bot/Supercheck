import {
  CheckCheck,
  AlertTriangle,
  MoreVertical,
  X,
  Plus,
  Minus,
  Check,
  Trash2,
  ChevronDown,
  ChevronUp,
  CloudUpload,
  RotateCcw,
  FileText,
  Pencil,
  QrCode,
  Eraser,
  ImagePlus,
  Package,
  Save,
  Layers,
  Hash,
  Pin,
  Truck,
  Loader2,
} from 'lucide-react';
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { CheckItemState, ListConfig, EquipmentItem } from '../types';
import { EditItemModal, SubExpField } from './EditItemModal';
import { MinimalExpiryDatePicker, formatDisplayDmy } from './MinimalExpiryDatePicker';
import { ItemContextMenu } from './ItemContextMenu';
import { FloatingActionMenu } from './FloatingActionMenu';
import { getWednesdaysInfoForMonth } from '../utils/wednesdayUtils';
import { formatAnyExpDisplayBE, normalizeExpDateToIso } from '../utils/dateUtils';
import { compressImageForFirestore } from '../utils/helpers';
import { useHistoryLayer } from '../hooks/useNavigationHistory';
import { DEFAULT_LISTS } from '../constants/initialData';
import { generateSafeId } from '../utils/safeUtils';

import {
  getItemSizes,
  parseSubExps,
  getItemSubItemsInfo,
  extractQuantityNumbers,
  getItemQuantityClassification,
  getRealTargetCheckValue,
  resolveItemUnitText,
  sanitizeItemName,
  sortItemsNaturally,
  matchMedicalItemName,
  findMatchingSubItemIndex,
} from '../utils/itemUtils';
import { isValidInventoryItem } from '../utils/inventoryStats';
export type { SubExpItemInfo as SubExpItem } from '../utils/itemUtils';
export { getItemSizes, parseSubExps, getRealTargetCheckValue, sanitizeItemName, sortItemsNaturally, matchMedicalItemName };

export function getDeviceTodayDateStr(): string {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseSubItemStatuses(weekVal: string | undefined, subQuantities: number[]): string[] {
  const subCount = subQuantities.length;
  if (subCount <= 1) {
    const target = String(subQuantities[0] || 1);
    return [weekVal === target || weekVal === '✓' ? target : weekVal === '0' || weekVal === '✗' ? '0' : ''];
  }
  if (!weekVal || weekVal === '-') {
    return Array(subCount).fill('');
  }
  if (weekVal === '1' || weekVal === '✓') {
    // If it's a bulk "1" or "✓", expand it using the actual target quantities!
    return subQuantities.map(q => String(q));
  }
  if (weekVal === '0' || weekVal === '✗') {
    return Array(subCount).fill('0');
  }
  if (weekVal.includes(',')) {
    const parts = weekVal.split(',').map((p) => p.trim());
    return Array.from({ length: subCount }, (_, i) => {
      if (parts[i] !== undefined && parts[i] !== '') return parts[i];
      // If a part is missing in a comma list, default to its target qty if the overall check is positive?
      // Actually, just return what's there or empty.
      return '';
    });
  }
  // Single value for multiple items? Treat as if all are that value or all are '1'
  return Array(subCount).fill(weekVal);
}

export interface EmergencyChecklistProps {
  type: 'bag' | 'cart' | string;
  title: string;
  subtitle: string;
  listConfig: ListConfig;
  checks: Record<string, CheckItemState>;
  onToggleCheck: (itemKey: string, result: 'ปกติ' | 'ผิดปกติ' | '', itemName: string, week?: number, isMassAction?: boolean, customValue?: string) => void;
  onUpdateNote: (itemKey: string, note: string) => void;
  onOpenBarcodeScan?: () => void;
  onZoomImage?: (imgUrl: string) => void;
  onBack: () => void;
  onAddItem?: (newItem: {
    name: string;
    groupName: string;
    spec?: string;
    qty?: string;
    exp?: string;
    img?: string;
    checkType?: 'single' | 'sub_items';
    subItems?: string[];
    subExps?: Array<{ label?: string; exp?: string; qty?: number; hasNoExp?: boolean }>;
    subItemQuantities?: number[];
  }) => void;
  onDeleteItem?: (type: 'bag' | 'cart' | string, itemKey: string) => void;
  onEditItem?: (item: EquipmentItem) => void;
  onSaveItemToDb?: (item: EquipmentItem) => Promise<boolean>;
  onSaveAllToDb?: () => Promise<boolean>;
  weekDates: Record<number, string>;
  onWeekDatesChange: (dates: Record<number, string>) => void;
  onSaveByWeek?: (week: number, weekDates: Record<number, string>) => Promise<void> | void;
  onClearWeekChecks?: (week: number) => void;
  onPassAllWeekChecks?: (week: number, itemTargets: Array<{ itemKey: string; passVal: string }>) => void;
  isSavingReport?: boolean;
  onClearAll?: (type: 'bag' | 'cart' | string) => void;
  onResetBagToStandard22?: () => Promise<{ ok: boolean; error?: string; deletedCount?: number; writtenCount?: number; offlineFallback?: boolean }>;
  onResetCartToStandard44?: () => Promise<{ ok: boolean; error?: string; deletedCount?: number; writtenCount?: number; offlineFallback?: boolean }>;
  isVisible?: boolean;
  canDelete?: boolean;
  canEditStructure?: boolean;
  focusItemRequest?: {
    category: 'bag' | 'cart';
    itemKey?: string;
    itemName: string;
    groupName?: string;
    nonce: number;
  } | null;
  onFocusItemHandled?: () => void;
  searchQuery?: string;
  onSearchQueryChange?: (q: string) => void;
  filterHost?: HTMLElement | null;
  actionsHost?: HTMLElement | null;
}

export const EmergencyChecklistView: React.FC<EmergencyChecklistProps> = React.memo(({
  type,
  title,
  subtitle,
  listConfig,
  checks,
  onToggleCheck,
  onUpdateNote,
  onOpenBarcodeScan,
  onZoomImage,
  onBack: _onBack,
  onAddItem,
  onDeleteItem,
  onEditItem,
  onSaveItemToDb,
  onSaveAllToDb,
  weekDates,
  onWeekDatesChange,
  onSaveByWeek,
  onClearWeekChecks,
  onPassAllWeekChecks,
  isSavingReport = false,
  onClearAll,
  onResetBagToStandard22,
  onResetCartToStandard44,
  isVisible = true,
  canDelete = true,
  canEditStructure = true,
  focusItemRequest = null,
  onFocusItemHandled,
  searchQuery: controlledSearchQuery,
  onSearchQueryChange,
  filterHost,
  actionsHost,
}) => {
  const [selectedGroup, setSelectedGroup] = useState<string>('all');
  const [internalSearchQuery, setInternalSearchQuery] = useState<string>('');
  const searchQuery = controlledSearchQuery !== undefined ? controlledSearchQuery : internalSearchQuery;
  const setSearchQuery = (val: string) => {
    if (onSearchQueryChange) onSearchQueryChange(val);
    else setInternalSearchQuery(val);
  };
  const [expandedMultiItems, setExpandedMultiItems] = useState<Record<string, boolean>>({});
  const [pendingBulkAction, setPendingBulkAction] = useState<null | 'clear_all' | 'clear_checks' | 'pass_5_weeks' | 'reset_bag_22' | 'reset_cart_44'>(null);
  const [isExecutingBulk, setIsExecutingBulk] = useState<boolean>(false);
  const [isLoadingCartStandard, setIsLoadingCartStandard] = useState<boolean>(false);
  const [isSavingAllToDb, setIsSavingAllToDb] = useState<boolean>(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const handleLoadCartStandard = async () => {
    if (!onResetCartToStandard44 || isLoadingCartStandard) return;
    setIsLoadingCartStandard(true);
    try {
      const res = await onResetCartToStandard44();
      if (!res.ok) {
        setActionNotice(res.error || 'ไม่สามารถโหลดข้อมูลมาตรฐานรถฉุกเฉินได้');
      } else {
        setActionNotice(
          res.offlineFallback
            ? 'โหลดข้อมูลมาตรฐานรถฉุกเฉิน 44 รายการลง Offline Cache ในเครื่องเรียบร้อยแล้ว'
            : 'โหลดข้อมูลมาตรฐานรถฉุกเฉิน 44 รายการเรียบร้อยแล้ว'
        );
      }
    } catch (err: any) {
      setActionNotice(err?.message || 'เกิดข้อผิดพลาดในการโหลดข้อมูลรถฉุกเฉิน');
    } finally {
      setIsLoadingCartStandard(false);
    }
  };
  const [isOverflowMenuOpen, setIsOverflowMenuOpen] = useState<boolean>(false);
  const [editingExpItemKey, setEditingExpItemKey] = useState<string | null>(null);
  const [openItemMenuKey, setOpenItemMenuKey] = useState<string | null>(null);
  const [menuAnchorEl, setMenuAnchorEl] = useState<HTMLElement | null>(null);
  const [selectedItemKey, setSelectedItemKey] = useState<string | null>(null);
  const [hoveredItemKey, setHoveredItemKey] = useState<string | null>(null);
  const [previewMode, setPreviewMode] = useState<'hover' | 'click'>('hover');
  const [isInspectorEditing, setIsInspectorEditing] = useState<boolean>(false);
  const [showInspectorDetails, setShowInspectorDetails] = useState<boolean>(false);
  const hoverIntentTimerRef = useRef<number | null>(null);

  // Right Inspector Directional Slide-Swap Transition State
  const [inspSlideDir, setInspSlideDir] = useState<'next' | 'prev'>('next');
  const prevEntrySnapRef = useRef<{ item: any; idx: number } | null>(null);
  const [isUploadingDetailPhoto, setIsUploadingDetailPhoto] = useState<boolean>(false);
  const [inspectorName, setInspectorName] = useState<string>('');
  const [inspectorCategory, setInspectorCategory] = useState<string>('');
  const [inspectorCustomCategory, setInspectorCustomCategory] = useState<string>('');
  const [inspectorSpec, setInspectorSpec] = useState<string>('');
  const [inspectorImg, setInspectorImg] = useState<string>('');
  const [inspectorUnitText, setInspectorUnitText] = useState<string>('');
  const [inspectorCheckType, setInspectorCheckType] = useState<'single' | 'sub_items'>('single');
  const [inspectorQty, setInspectorQty] = useState<string>('1');
  const [inspectorNoExp, setInspectorNoExp] = useState<boolean>(false);
  const [inspectorSingleExp, setInspectorSingleExp] = useState<string>('');
  const [inspectorSubExps, setInspectorSubExps] = useState<SubExpField[]>([]);
  const [inspectorError, setInspectorError] = useState<string | null>(null);
  const [inspectorSavedMsg, setInspectorSavedMsg] = useState<string | null>(null);
  const [inspectorConfirmDelete, setInspectorConfirmDelete] = useState<boolean>(false);
  const isSavingLocalRef = useRef<boolean>(false);
  const overflowMenuRef = useRef<HTMLDivElement>(null);
  const detailPhotoInputRef = useRef<HTMLInputElement>(null);

  const clearHoverIntent = () => {
    if (hoverIntentTimerRef.current !== null) {
      window.clearTimeout(hoverIntentTimerRef.current);
      hoverIntentTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      if (hoverIntentTimerRef.current !== null) {
        window.clearTimeout(hoverIntentTimerRef.current);
      }
    };
  }, []);

  const scheduleHoverPreview = (itemKey: string) => {
    if (previewMode !== 'hover' || isInspectorEditing) return;
    clearHoverIntent();
    hoverIntentTimerRef.current = window.setTimeout(() => {
      setHoveredItemKey(itemKey);
      hoverIntentTimerRef.current = null;
    }, 110);
  };

  const handleSelectCard = (itemKey: string, keepExpKey = false, keepExpanded = true, lockToClick = false) => {
    setSelectedItemKey(itemKey);
    if (lockToClick) {
      setPreviewMode('click');
    }
    setOpenItemMenuKey((prev) => (prev && prev !== itemKey ? null : prev));
    if (!keepExpKey) {
      setEditingExpItemKey((prev) => (prev && prev !== itemKey ? null : prev));
    }
    if (!keepExpanded) {
      setExpandedMultiItems((prev) => (prev[itemKey] ? { [itemKey]: true } : {}));
    }
  };

  useEffect(() => {
    const hasExpandedSub = Object.values(expandedMultiItems).some(Boolean);
    if (!isOverflowMenuOpen && !openItemMenuKey && !editingExpItemKey && !hasExpandedSub) return;

    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;

      // Keep open if clicking inside the MinimalExpiryDatePicker portal popover
      if (target.closest('[data-exp-picker-portal="true"]')) {
        return;
      }

      if (isOverflowMenuOpen && overflowMenuRef.current && !overflowMenuRef.current.contains(target)) {
        setIsOverflowMenuOpen(false);
      }
      if (editingExpItemKey && !target.closest(`[data-exp-editor-key="${editingExpItemKey}"]`)) {
        setEditingExpItemKey(null);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOverflowMenuOpen(false);
        setOpenItemMenuKey(null);
        setEditingExpItemKey(null);
        setExpandedMultiItems({});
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
  }, [isOverflowMenuOpen, openItemMenuKey, editingExpItemKey, expandedMultiItems]);

  useHistoryLayer({
    id: `checklist-bulk-confirm:${type}`,
    isOpen: Boolean(pendingBulkAction),
    priority: 1,
    onClose: () => {
      if (!isExecutingBulk) setPendingBulkAction(null);
    },
  });

  // 1. Dynamic Wednesdays Per Current Month (4 or 5 Wednesdays)
  const wedInfo = useMemo(() => {
    return getWednesdaysInfoForMonth(new Date());
  }, []);

  const totalWeeksInMonth = wedInfo.totalWednesdays;
  const availableWeeks = wedInfo.weeks;

  const [selectedWeek, setSelectedWeek] = useState<number>(1);

  // Ensure selectedWeek is within availableWeeks
  useEffect(() => {
    if (selectedWeek > totalWeeksInMonth) {
      setSelectedWeek(totalWeeksInMonth);
    }
  }, [totalWeeksInMonth, selectedWeek]);

  // Default only the active selected week to today (never stamp future unchecked weeks)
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

  const handleSaveAndPreview = async () => {
    if (!onSaveByWeek || isSavingReport || isSavingLocalRef.current) return;
    isSavingLocalRef.current = true;
    try {
      await onSaveByWeek(selectedWeek, effectiveWeekDates);
    } finally {
      setTimeout(() => {
        isSavingLocalRef.current = false;
      }, 600);
    }
  };

  // Add Item Modal State
  const [isAddItemModalOpen, setIsAddItemModalOpen] = useState<boolean>(false);
  const [newItemName, setNewItemName] = useState<string>('');
  const [newItemGroup, setNewItemGroup] = useState<string>('');
  const [customGroup, setCustomGroup] = useState<string>('');
  const [newItemSpec, setNewItemSpec] = useState<string>('');
  const [newItemQty, setNewItemQty] = useState<string>('1');
  const [newItemNoExp, setNewItemNoExp] = useState<boolean>(false);
  const [newItemExp, setNewItemExp] = useState<string>('');
  const [newItemExpParts, setNewItemExpParts] = useState<Record<string, string>>({});
  const [newItemImgUrl, setNewItemImgUrl] = useState<string>('');

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Edit Item Modal State
  const [isEditModalOpen, setIsEditModalOpen] = useState<boolean>(false);
  const [itemToEdit, setItemToEdit] = useState<EquipmentItem | null>(null);
  const [contextMenuState, setContextMenuState] = useState<{ x: number; y: number; item: any } | null>(null);

  const handleOpenEditModal = (item: EquipmentItem) => {
    const key = (item as any).itemKey || item.id;
    const liveExp = key ? checks[key]?.exp : undefined;
    const mergedExp = liveExp && liveExp !== '-' && liveExp !== 'null' ? liveExp : item.exp;
    setItemToEdit(mergedExp !== item.exp ? { ...item, exp: mergedExp } : item);
    setIsEditModalOpen(true);
  };

  const handleSaveEdit = (updatedItem: EquipmentItem) => {
    if (onEditItem) {
      onEditItem(updatedItem);
    }
    setIsEditModalOpen(false);
    setItemToEdit(null);
  };

  const handleAddNewItemFromModal = (newItem: EquipmentItem) => {
    if (onAddItem) {
      onAddItem({
        name: newItem.name,
        groupName: newItem.location || newItem.category || (groups[0] || 'ทั่วไป'),
        spec: newItem.spec,
        qty: newItem.qty,
        exp: newItem.exp,
        img: newItem.img,
        checkType: newItem.checkType,
        subItems: newItem.subItems,
        subItemQuantities: newItem.subItemQuantities,
        subExps: newItem.subExps,
      });
    }
    setIsAddItemModalOpen(false);
  };

  const handleDeleteItemInEdit = (itemId: string) => {
    if (onDeleteItem) {
      const resolvedKey = itemToEdit?.id || (itemToEdit as any)?.itemKey || itemId;
      onDeleteItem(type, resolvedKey);
    }
    setIsEditModalOpen(false);
    setItemToEdit(null);
  };

  const groups = useMemo(() => {
    if (!listConfig || !listConfig.groups) return [];
    const canonicalOrder = Object.keys((DEFAULT_LISTS as Record<string, ListConfig>)[type]?.groups || {});
    const canonicalIndex = new Map(canonicalOrder.map((name, idx) => [name, idx]));
    return Object.keys(listConfig.groups).sort((a, b) => {
      const idxA = canonicalIndex.get(a);
      const idxB = canonicalIndex.get(b);
      if (idxA !== undefined && idxB !== undefined) return idxA - idxB;
      if (idxA !== undefined) return -1;
      if (idxB !== undefined) return 1;
      return a.localeCompare(b, 'th', { numeric: true, sensitivity: 'base' });
    });
  }, [listConfig, type]);

  // Auto-reset group filter to 'all' if selected group no longer exists or items were freshly batch-added
  useEffect(() => {
    if (selectedGroup !== 'all' && !groups.includes(selectedGroup)) {
      setSelectedGroup('all');
    }
  }, [groups, selectedGroup]);

  // Flattened items list
  const allItems = useMemo(() => {
    const itemsList: Array<{
      itemKey: string;
      id: string;
      name: string;
      no?: string;
      code?: string;
      spec?: string;
      qty?: string;
      location?: string;
      exp?: string;
      img?: string;
      groupName: string;
      checkType?: 'single' | 'sub_items';
      subItems?: string[];
      subItemQuantities?: number[];
      subExps?: Array<{ label?: string; exp?: string; qty?: number; hasNoExp?: boolean }>;
      unitText?: string;
    }> = [];

    if (!listConfig || !listConfig.groups) return itemsList;

    const seenItemKeys = new Set<string>();
    Object.entries(listConfig.groups).forEach(([groupName, groupItems]) => {
      (groupItems || []).forEach((item) => {
        if (!isValidInventoryItem(item)) return;
        const rawId = item.id ? String(item.id).trim() : '';
        const itemKey = rawId || `${type}_${groupName}_${encodeURIComponent(item.name.trim())}`;
        if (seenItemKeys.has(itemKey)) return;
        seenItemKeys.add(itemKey);
        itemsList.push({
          itemKey,
          id: rawId || itemKey,
          name: item.name,
          no: item.no,
          code: item.code,
          spec: item.spec,
          qty: item.qty,
          location: item.location || groupName,
          exp: item.exp,
          img: item.img,
          unitText: item.unitText,
          groupName,
          checkType: item.checkType,
          subItems: item.subItems,
          subItemQuantities: item.subItemQuantities,
          subExps: item.subExps,
        });
      });
    });
    
    // Group and Sort Naturally
    const finalItems: typeof itemsList = [];
    const groupedByLocation: Record<string, typeof itemsList> = {};
    
    itemsList.forEach(item => {
      if (!groupedByLocation[item.groupName]) {
        groupedByLocation[item.groupName] = [];
      }
      groupedByLocation[item.groupName].push(item);
    });
    
    // Sort each group in canonical order and flatten (never dependent on check state)
    groups.forEach((groupName) => {
      const groupItems = groupedByLocation[groupName];
      if (!groupItems || groupItems.length === 0) return;
      const sortedGroup = sortItemsNaturally(groupItems).sort((a, b) => {
        const nameA = sanitizeItemName(a.name);
        const nameB = sanitizeItemName(b.name);
        const cmp = nameA.localeCompare(nameB, 'th', { numeric: true, sensitivity: 'base' });
        if (cmp !== 0) return cmp;
        return a.itemKey.localeCompare(b.itemKey);
      });
      finalItems.push(...sortedGroup);
    });

    return finalItems;
  }, [listConfig, type, groups]);

  const onFocusItemHandledRef = useRef(onFocusItemHandled);
  onFocusItemHandledRef.current = onFocusItemHandled;

  // Open Edit Modal directly when navigated from an Expiry Notification Card
  useEffect(() => {
    if (!focusItemRequest || focusItemRequest.category !== type) return;
    if (allItems.length === 0) return;
    const targetName = (focusItemRequest.itemName || '').trim().toLowerCase();
    const targetKey = (focusItemRequest.itemKey || '').trim();
    const targetGroup = (focusItemRequest.groupName || '').trim();

    const matched =
      allItems.find((it) => targetKey && (it.id === targetKey || it.itemKey === targetKey)) ||
      allItems.find(
        (it) =>
          it.name.trim().toLowerCase() === targetName &&
          (!targetGroup || it.groupName === targetGroup)
      ) ||
      allItems.find((it) => it.name.trim().toLowerCase() === targetName);

    if (matched) {
      if (matched.groupName && groups.includes(matched.groupName)) {
        setSelectedGroup(matched.groupName);
      } else {
        setSelectedGroup('all');
      }
      setSearchQuery('');
      const liveExp = checks[matched.itemKey]?.exp;
      const mergedExp = liveExp && liveExp !== '-' && liveExp !== 'null' ? liveExp : matched.exp;
      setItemToEdit((mergedExp !== matched.exp ? { ...matched, exp: mergedExp } : matched) as any);
      setIsEditModalOpen(true);
    }
    onFocusItemHandledRef.current?.();
  }, [focusItemRequest, type, allItems, groups]);

  // Filtered Items based on group filter and search query
  const filteredItems = useMemo(() => {
    return allItems.filter((item) => {
      const matchesGroup = selectedGroup === 'all' || item.groupName === selectedGroup;
      const q = searchQuery.trim().toLowerCase();
      const matchesSearch =
        !q ||
        item.name.toLowerCase().includes(q) ||
        (item.code && item.code.toLowerCase().includes(q)) ||
        (item.spec && item.spec.toLowerCase().includes(q)) ||
        item.groupName.toLowerCase().includes(q);

      return matchesGroup && matchesSearch;
    });
  }, [allItems, selectedGroup, searchQuery]);

  const activeSelectedEntry = useMemo(() => {
    if (filteredItems.length === 0) return null;
    const targetKey =
      previewMode === 'click'
        ? selectedItemKey || hoveredItemKey
        : hoveredItemKey || selectedItemKey;
    const foundIdx = targetKey
      ? filteredItems.findIndex((it) => it.itemKey === targetKey)
      : -1;
    const idx = foundIdx >= 0 ? foundIdx : 0;
    return { item: filteredItems[idx], idx };
  }, [filteredItems, selectedItemKey, hoveredItemKey, previewMode]);

  // Sync Right Inspector Edit Form whenever selected item or its persisted metadata updates
  const activeSelItem = activeSelectedEntry?.item || null;
  const activeSelCheckExp = activeSelItem ? checks[activeSelItem.itemKey]?.exp : undefined;

  // Directional horizontal slide transition when switching inspected equipment item
  useEffect(() => {
    if (!activeSelectedEntry) return;
    const prevSnap = prevEntrySnapRef.current;
    if (prevSnap && prevSnap.item.itemKey !== activeSelectedEntry.item.itemKey) {
      const dir: 'next' | 'prev' = activeSelectedEntry.idx >= prevSnap.idx ? 'next' : 'prev';
      setInspSlideDir(dir);
    }
    prevEntrySnapRef.current = activeSelectedEntry;
  }, [activeSelectedEntry?.item.itemKey, activeSelectedEntry?.idx]);
  useEffect(() => {
    if (!activeSelItem) return;
    setInspectorError(null);
    setInspectorConfirmDelete(false);
    setInspectorName(activeSelItem.name || '');
    setInspectorCategory(activeSelItem.location || activeSelItem.groupName || (groups[0] || 'ทั่วไป'));
    setInspectorCustomCategory('');
    setInspectorSpec(activeSelItem.spec || '');
    setInspectorImg(activeSelItem.img || '');
    setInspectorUnitText(resolveItemUnitText(activeSelItem as any));
    setInspectorQty(activeSelItem.qty !== undefined && activeSelItem.qty !== null ? String(activeSelItem.qty) : '1');

    let nextType: 'single' | 'sub_items' = 'single';
    if (
      (activeSelItem.subItems && activeSelItem.subItems.length > 1) ||
      (activeSelItem.subExps && activeSelItem.subExps.length > 1) ||
      (activeSelItem.subItemQuantities && activeSelItem.subItemQuantities.length > 1) ||
      getItemSizes(activeSelItem as any).length > 1
    ) {
      nextType = 'sub_items';
    } else if (activeSelItem.checkType) {
      nextType = activeSelItem.checkType;
    }
    setInspectorCheckType(nextType);

    const rawExp = String((activeSelCheckExp && activeSelCheckExp !== '-' && activeSelCheckExp !== 'null' ? activeSelCheckExp : activeSelItem.exp) || '').trim();
    const isoSingle = normalizeExpDateToIso(rawExp);
    const isExplicitNoExp = rawExp === '-' || rawExp.toLowerCase() === 'no exp' || /ไม่มี|ไม่ระบุ/i.test(rawExp);
    if (!rawExp || rawExp.includes(',') || rawExp.includes(':')) {
      setInspectorNoExp(false);
      setInspectorSingleExp('');
    } else {
      setInspectorNoExp(isExplicitNoExp || !isoSingle);
      setInspectorSingleExp(isExplicitNoExp ? (rawExp || '-') : (isoSingle || rawExp));
    }

    // Build subExps list
    const info = getItemSubItemsInfo({
      ...activeSelItem,
      exp: rawExp || activeSelItem.exp,
    } as any);
    if (info.isMulti) {
      setInspectorSubExps(
        info.subItems.map((se, idx) => {
          const rDate = (se.date || '').trim();
          const isoSub = normalizeExpDateToIso(rDate);
          const isExplicitSubNoExp =
            (se.hasNoExp === true && !isoSub && (rDate === '' || rDate === '-' || rDate.toLowerCase() === 'no exp' || /ไม่มี|ไม่ระบุ/i.test(rDate))) ||
            rDate === '-' ||
            rDate.toLowerCase() === 'no exp' ||
            /ไม่มี|ไม่ระบุ/i.test(rDate);
          const isCustomNonDate = Boolean(rDate && !isoSub && !isExplicitSubNoExp);
          return {
            id: `sub_${idx}_${activeSelItem.itemKey}`,
            label: se.label,
            date: isExplicitSubNoExp ? (rDate || '-') : isCustomNonDate ? rDate : isoSub,
            qty: se.qty,
            hasNoExp: isExplicitSubNoExp || isCustomNonDate,
          };
        })
      );
    } else {
      setInspectorSubExps([
        { id: `sub_1_${activeSelItem.itemKey}`, label: 'เบอร์ 1', date: '', qty: 1, hasNoExp: false },
        { id: `sub_2_${activeSelItem.itemKey}`, label: 'เบอร์ 2', date: '', qty: 1, hasNoExp: false },
      ]);
    }
  }, [
    activeSelItem?.itemKey,
    activeSelItem?.name,
    activeSelItem?.location,
    activeSelItem?.groupName,
    activeSelItem?.spec,
    activeSelItem?.img,
    activeSelItem?.qty,
    activeSelItem?.unitText,
    activeSelItem?.exp,
    activeSelItem?.checkType,
    activeSelItem?.subItems,
    activeSelItem?.subExps,
    activeSelItem?.subItemQuantities,
    activeSelCheckExp,
    groups,
  ]);

  const showInspectorSaved = (msg: string) => {
    setInspectorSavedMsg(msg);
    setTimeout(() => setInspectorSavedMsg(null), 2600);
  };

  const handleDetailPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activeSelectedEntry) return;
    if (file.size > 10 * 1024 * 1024) {
      setInspectorError('ขนาดไฟล์รูปภาพเกิน 10MB กรุณาเลือกไฟล์ขนาดเล็กกว่านี้');
      return;
    }
    setInspectorError(null);
    setIsUploadingDetailPhoto(true);
    try {
      const compressedBase64 = await compressImageForFirestore(file, 1024, 0.72);
      if (compressedBase64) {
        setInspectorImg(compressedBase64);
        if (onEditItem) {
          onEditItem({
            ...(activeSelectedEntry.item as any),
            img: compressedBase64,
          });
          showInspectorSaved('✓ อัปเดตรูปภาพเรียบร้อยแล้ว');
        }
      }
    } catch {
      setInspectorError('ไม่สามารถประมวลผลรูปภาพได้ กรุณาลองใหม่');
    } finally {
      setIsUploadingDetailPhoto(false);
    }
  };

  const handleRemoveInspectorPhoto = () => {
    if (!activeSelectedEntry) return;
    setInspectorImg('');
    if (onEditItem) {
      onEditItem({
        ...(activeSelectedEntry.item as any),
        img: '',
      });
      showInspectorSaved('✓ ลบรูปภาพเรียบร้อยแล้ว');
    }
  };

  const handleSaveInspectorExpInline = () => {
    if (!activeSelectedEntry) return;
    const sel = activeSelectedEntry.item;
    if (inspectorCheckType === 'single') {
      const finalExp = inspectorNoExp
        ? (inspectorSingleExp.trim() || '-')
        : (inspectorSingleExp ? inspectorSingleExp.trim() : '-');
      onUpdateNote(sel.itemKey, finalExp && finalExp !== '-' ? `EXP:${finalExp}` : 'EXP:-');
      if (onEditItem) {
        onEditItem({
          ...(sel as any),
          exp: finalExp,
        });
      }
      showInspectorSaved('✓ บันทึกวันหมดอายุ (EXP) แล้ว');
    } else {
      const cleanSubExps = (inspectorSubExps.length > 0 ? inspectorSubExps : [{ id: '1', label: 'ชิ้นที่ 1', date: '', qty: 1, hasNoExp: false }]).map((s, idx) => {
        const lbl = s.label.trim() || `ชิ้นที่ ${idx + 1}`;
        const isNo = !!s.hasNoExp || !s.date || s.date === '-' || s.date.toLowerCase() === 'no exp';
        const parsedQ = parseInt(String(s.qty || '1').replace(/\D/g, ''), 10) || 1;
        return { label: lbl, exp: isNo ? '-' : s.date.trim(), qty: parsedQ, hasNoExp: isNo };
      });
      const combinedExp = cleanSubExps.map((s) => `${s.label}: ${s.exp}`).join(', ');
      onUpdateNote(sel.itemKey, `EXP:${combinedExp}`);
      if (onEditItem) {
        onEditItem({
          ...(sel as any),
          exp: combinedExp,
          subExps: cleanSubExps,
        });
      }
      showInspectorSaved('✓ บันทึก EXP รายการย่อยแล้ว');
    }
  };

  const handleClearInspectorExpInline = () => {
    if (!activeSelectedEntry) return;
    const sel = activeSelectedEntry.item;
    setInspectorNoExp(false);
    setInspectorSingleExp('');
    onUpdateNote(sel.itemKey, 'EXP:-');
    if (onEditItem) {
      onEditItem({
        ...(sel as any),
        exp: '-',
      });
    }
    showInspectorSaved('✓ ล้างวันที่หมดอายุแล้ว');
  };

  const handleSaveInspectorAll = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSelectedEntry || !onEditItem) return;
    const sel = activeSelectedEntry.item;
    if (!inspectorName.trim()) {
      setInspectorError('กรุณากรอกชื่อรายการอุปกรณ์');
      return;
    }
    const finalCategory = inspectorCategory === '__custom__' ? inspectorCustomCategory.trim() : inspectorCategory;
    if (!finalCategory) {
      setInspectorError('กรุณาเลือกหรือระบุหมวดหมู่/ชั้นวาง');
      return;
    }
    setInspectorError(null);

    if (inspectorCheckType === 'single') {
      const finalQty = inspectorQty.trim() || '1';
      const finalExp = inspectorNoExp
        ? (inspectorSingleExp.trim() || '-')
        : (inspectorSingleExp ? inspectorSingleExp.trim() : '-');
      let finalUnitText = inspectorUnitText.trim();
      if (!finalUnitText || /^\d+$/.test(finalUnitText)) {
        finalUnitText = finalQty;
      }
      onUpdateNote(sel.itemKey, finalExp && finalExp !== '-' ? `EXP:${finalExp}` : 'EXP:-');
      onEditItem({
        ...(sel as any),
        name: inspectorName.trim(),
        location: finalCategory,
        category: finalCategory,
        spec: inspectorSpec.trim(),
        qty: finalQty,
        unitText: finalUnitText,
        initialQtyText: finalUnitText,
        exp: finalExp,
        img: inspectorImg.trim(),
        checkType: 'single',
        subItems: [],
        subExps: [],
        subItemQuantities: [],
      });
    } else {
      const validSubExps = inspectorSubExps.length > 0 ? inspectorSubExps : [{ id: '1', label: 'ชิ้นที่ 1', date: '', qty: 1, hasNoExp: false }];
      const cleanSubExps = validSubExps.map((s, idx) => {
        const lbl = s.label.trim() || `ชิ้นที่ ${idx + 1}`;
        const isNo = !!s.hasNoExp || !s.date || s.date === '-' || s.date.toLowerCase() === 'no exp';
        const parsedQ = parseInt(String(s.qty || '1').replace(/\D/g, ''), 10) || 1;
        return { label: lbl, exp: isNo ? '-' : s.date.trim(), qty: parsedQ, hasNoExp: isNo };
      });
      const subLabels = cleanSubExps.map((s) => s.label);
      const subQuantities = cleanSubExps.map((s) => s.qty);
      const combinedExp = cleanSubExps.map((s) => `${s.label}: ${s.exp}`).join(', ');
      const totalCount = subQuantities.reduce((a, b) => a + b, 0);
      const combinedQty = subQuantities.length > 1 ? subQuantities.join(', ') : String(totalCount);
      let finalUnitText = inspectorUnitText.trim();
      if (!finalUnitText || finalUnitText === combinedQty) {
        const allSame = subQuantities.length > 1 && subQuantities.every((q) => q === subQuantities[0]);
        finalUnitText = allSame ? `อย่างละ ${subQuantities[0]}` : combinedQty;
      }
      onUpdateNote(sel.itemKey, `EXP:${combinedExp}`);
      onEditItem({
        ...(sel as any),
        name: inspectorName.trim(),
        location: finalCategory,
        category: finalCategory,
        spec: inspectorSpec.trim(),
        qty: combinedQty,
        unitText: finalUnitText,
        initialQtyText: finalUnitText,
        exp: combinedExp,
        img: inspectorImg.trim(),
        checkType: 'sub_items',
        subItems: subLabels,
        subExps: cleanSubExps,
        subItemQuantities: subQuantities,
      });
    }
    showInspectorSaved('✓ บันทึกการเปลี่ยนแปลงเรียบร้อยแล้ว');
  };

  // Per-week status helper: uses weekVals[selectedWeek] so clearing W1 resets W1 stats/cards to 0 immediately
  const getItemWeekStatus = (item: (typeof allItems)[number]): 'normal' | 'defective' | '' => {
    const c = checks[item.itemKey];
    const weekVal = c?.weekVals?.[selectedWeek];
    const hasWeekVal = weekVal !== undefined && String(weekVal).trim() !== '';

    if (!hasWeekVal) {
      return '';
    }

    const classification = getItemQuantityClassification(item);
    const valStr = String(weekVal).trim();

    if (classification.isType2) {
      const subStatuses = parseSubItemStatuses(valStr, classification.subQuantities);
      const isSubAllOk = subStatuses.every((s, i) => s === String(classification.subQuantities[i] || 1));
      const isSubAnyBad = subStatuses.some((s, i) => s === '0' || s === '✗' || (s !== '' && s !== String(classification.subQuantities[i] || 1)));
      if (isSubAnyBad) return 'defective';
      if (isSubAllOk) return 'normal';
      return '';
    }

    if (classification.isType1) {
      const parsed = valStr.includes(',')
        ? valStr.split(',').map((p) => p.trim()).filter((p) => p === '1' || p === '✓' || parseInt(p, 10) > 0).length
        : parseInt(valStr.replace(/\D/g, ''), 10);
      if (valStr === '0' || valStr === '✗' || (!isNaN(parsed) && parsed < classification.totalQty)) {
        return 'defective';
      }
      if (!isNaN(parsed) && parsed >= classification.totalQty) {
        return 'normal';
      }
      return '';
    }

    // O2 Tank check (< 500 PSI on either tank is defective)
    const lowerName = item.name.toLowerCase();
    if ((lowerName.includes('o2') || lowerName.includes('oxygen') || item.name.includes('ออกซิเจน')) && (lowerName.includes('tank') || item.name.includes('ถัง'))) {
      const nums = valStr.split(',').map((p) => parseInt(p.replace(/\D/g, ''), 10)).filter((n) => !isNaN(n));
      if (nums.length > 0 && nums.some((n) => n < 500)) return 'defective';
      if (nums.length > 0) return 'normal';
    }

    if (valStr === '0' || valStr === '✗') return 'defective';
    return 'normal';
  };

  // Summary statistics for selectedWeek (readinessPct reflects normal/ready items strictly)
  const totalCount = allItems.length;
  const normalCount = allItems.filter((i) => getItemWeekStatus(i) === 'normal').length;
  const defectiveCount = allItems.filter((i) => getItemWeekStatus(i) === 'defective').length;
  const checkedCount = normalCount + defectiveCount;
  const readinessPct = totalCount > 0 ? Math.round((normalCount / totalCount) * 100) : 0;

  // Toggle Pass All / Cancel Check Logic (strictly checked against selectedWeek status)
  const areAllPassed = useMemo(() => {
    if (filteredItems.length === 0) return false;
    return filteredItems.every((item) => getItemWeekStatus(item) === 'normal');
  }, [filteredItems, checks, selectedWeek]);

  const handleTogglePassAll = () => {
    if (areAllPassed) {
      // Reset all items in current view/week back to unchecked (0%)
      const isUnfiltered = selectedGroup === 'all' && !searchQuery.trim();
      if (isUnfiltered && onClearWeekChecks) {
        onClearWeekChecks(selectedWeek);
      } else {
        filteredItems.forEach((item) => {
          onToggleCheck(item.itemKey, '', item.name, selectedWeek, true, '');
        });
      }
    } else {
      // Mark all items as passed instantly in a single atomic batch
      if (onPassAllWeekChecks) {
        const targets = filteredItems.map((item) => ({
          itemKey: item.itemKey,
          passVal: getRealTargetCheckValue(item),
        }));
        onPassAllWeekChecks(selectedWeek, targets);
      } else {
        filteredItems.forEach((item) => {
          const passVal = getRealTargetCheckValue(item);
          onToggleCheck(item.itemKey, 'ปกติ', item.name, selectedWeek, true, passVal);
        });
      }
    }
  };

  // Local File Upload Handler (auto-compressed <= 440k chars for Firestore safety)
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setActionNotice('ขนาดไฟล์รูปภาพเกิน 10MB กรุณาเลือกไฟล์ขนาดเล็กกว่านี้');
      setTimeout(() => setActionNotice(null), 3500);
      return;
    }
    try {
      const compressedBase64 = await compressImageForFirestore(file, 1024, 0.72);
      if (compressedBase64) {
        setNewItemImgUrl(compressedBase64);
      }
    } catch {
      const reader = new FileReader();
      reader.onload = (event) => {
        const base64Str = event.target?.result as string;
        if (base64Str) {
          setNewItemImgUrl(base64Str);
        }
      };
      reader.readAsDataURL(file);
    }
  };

  // Handle submit new item
  const handleCreateNewItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newItemName.trim()) {
      setActionNotice('กรุณากรอกชื่อรายการอุปกรณ์');
      setTimeout(() => setActionNotice(null), 3500);
      return;
    }

    const finalGroup = newItemGroup === '__custom__' ? customGroup.trim() : newItemGroup || (groups[0] || 'ทั่วไป');
    if (!finalGroup) {
      setActionNotice('กรุณาเลือกหรือกรอกหมวดหมู่/ตำแหน่ง');
      setTimeout(() => setActionNotice(null), 3500);
      return;
    }

    let combinedExp = '';
    if (newItemNoExp) {
      combinedExp = '-';
    } else if (modalSizes.length > 1) {
      combinedExp = modalSizes.filter((s: string) => newItemExpParts[s]).map((s: string) => `${s}:${newItemExpParts[s]}`).join(', ');
    } else {
      combinedExp = newItemExp.trim() || '-';
    }

    if (onAddItem) {
      onAddItem({
        name: newItemName.trim(),
        groupName: finalGroup,
        spec: newItemSpec.trim(),
        qty: newItemQty.trim() || '1',
        exp: combinedExp,
        img: newItemImgUrl.trim(),
      });
    }

    // Reset Form
    setNewItemName('');
    setNewItemSpec('');
    setNewItemQty('1');
    setNewItemNoExp(false);
    setNewItemExp('');
    setNewItemExpParts({});
    setNewItemImgUrl('');
    setIsAddItemModalOpen(false);
  };

  const modalSizes = useMemo(() => {
    return getItemSizes({ name: newItemName, spec: newItemSpec, qty: newItemQty });
  }, [newItemName, newItemSpec, newItemQty]);

  const headerActionsNode = (
    <>
      <div className="flex-1 xl:flex-none min-w-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
        <div
          role="tablist"
          aria-label={title}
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

        {totalCount === 0 && type === 'cart' && onResetCartToStandard44 && (
          <button
            type="button"
            disabled={isLoadingCartStandard}
            onClick={handleLoadCartStandard}
            className="h-8 px-2.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 dark:bg-[#282A2C] dark:hover:bg-[#333538] dark:border dark:border-white/15 text-white dark:text-[#E3E3E3] font-semibold text-xs transition flex items-center gap-1.5 cursor-pointer active:scale-95 whitespace-nowrap shrink-0 disabled:opacity-50"
            title="โหลดข้อมูลมาตรฐานรถฉุกเฉิน 44 รายการ"
          >
            {isLoadingCartStandard ? (
              <Loader2 size={13} className="animate-spin" />
            ) : (
              <RotateCcw size={13} />
            )}
            <span>โหลดมาตรฐาน 44 รายการ</span>
          </button>
        )}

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

        <button
          type="button"
          disabled={isSavingReport}
          onClick={handleSaveAndPreview}
          className="h-8 px-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-[#282A2C] dark:hover:bg-[#333538] dark:border dark:border-white/15 disabled:opacity-60 disabled:cursor-not-allowed text-white dark:text-[#E3E3E3] font-semibold text-xs transition flex items-center gap-1 cursor-pointer active:scale-95 whitespace-nowrap shrink-0"
          title="บันทึกและพรีวิว PDF"
        >
          {isSavingReport ? (
            <span className="inline-block w-3.5 h-3.5 rounded-full border-2 border-current border-t-transparent animate-spin" />
          ) : (
            <FileText size={13} />
          )}
          <span>PDF</span>
        </button>
        </div>
      </div>

      <div className="relative shrink-0" ref={overflowMenuRef}>
          <button
            type="button"
            onClick={() => setIsOverflowMenuOpen((prev) => !prev)}
            aria-label="เมนูเพิ่มเติม"
            aria-expanded={isOverflowMenuOpen}
            className="w-8 h-8 rounded-xl border border-slate-200 dark:border-white/10 bg-transparent hover:bg-slate-100 dark:hover:bg-[#282A2C] text-slate-600 dark:text-[#C4C7C5] flex items-center justify-center transition cursor-pointer active:scale-95"
            title="ตัวเลือกเพิ่มเติม"
          >
            <MoreVertical size={16} />
          </button>

          {isOverflowMenuOpen && (
            <div className="absolute right-0 top-9 z-50 w-56 rounded-xl bg-white dark:bg-[#23252a] border border-slate-200 dark:border-zinc-700 shadow-lg py-1 text-xs font-semibold text-slate-800 dark:text-[#E3E3E3] animate-in fade-in duration-100">
              {onSaveAllToDb && (
                <button
                  type="button"
                  disabled={isSavingAllToDb || allItems.length === 0}
                  onClick={async () => {
                    setIsOverflowMenuOpen(false);
                    setIsSavingAllToDb(true);
                    try {
                      const ok = await onSaveAllToDb();
                      setActionNotice(
                        ok
                          ? `✓ บันทึกทั้งหมด (${allItems.length} รายการ) ลงฐานข้อมูลแล้ว`
                          : 'ไม่สามารถบันทึกข้อมูลทั้งหมดได้ กรุณาลองใหม่'
                      );
                      window.setTimeout(() => setActionNotice(null), 2800);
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
                    setNewItemGroup(groups[0] || 'ทั่วไป');
                    setIsAddItemModalOpen(true);
                  }}
                  className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-white/5 text-slate-800 dark:text-zinc-100 cursor-pointer"
                >
                  <Plus size={14} className="text-slate-400" />
                  <span>เพิ่มรายการ</span>
                </button>
              )}

              {totalWeeksInMonth === 5 && (
                <button
                  type="button"
                  onClick={() => {
                    setIsOverflowMenuOpen(false);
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
                  setIsOverflowMenuOpen(false);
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
                    setIsOverflowMenuOpen(false);
                    onOpenBarcodeScan();
                  }}
                  className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer"
                >
                  <QrCode size={14} />
                  <span>สแกนบาร์โค้ด</span>
                </button>
              )}

              {canEditStructure && type === 'bag' && onResetBagToStandard22 && (
                <button
                  type="button"
                  onClick={() => {
                    setIsOverflowMenuOpen(false);
                    setPendingBulkAction('reset_bag_22');
                  }}
                  className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-white/5 text-slate-700 dark:text-zinc-200 cursor-pointer"
                >
                  <RotateCcw size={14} className="text-slate-400" />
                  <span>รีเซ็ตมาตรฐาน 22 รายการ</span>
                </button>
              )}

              {type === 'cart' && onResetCartToStandard44 && (
                <button
                  type="button"
                  onClick={() => {
                    setIsOverflowMenuOpen(false);
                    setPendingBulkAction('reset_cart_44');
                  }}
                  className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-white/5 text-slate-700 dark:text-zinc-200 cursor-pointer"
                >
                  <RotateCcw size={14} className="text-slate-400" />
                  <span>โหลดข้อมูลมาตรฐานรถฉุกเฉิน (44 รายการ)</span>
                </button>
              )}

              {canDelete && (
                <button
                  type="button"
                  disabled={allItems.length === 0}
                  onClick={() => {
                    setIsOverflowMenuOpen(false);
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
    <div className="space-y-3 font-sans pb-8 animate-in fade-in duration-200 text-slate-800 dark:text-[#E3E3E3] relative">
      {/* Portal Week/Actions directly into the single App Top Bar */}
      {actionsHost ? createPortal(headerActionsNode, actionsHost) : null}

      {/* Inline Warning / Notice Banner */}
      {actionNotice && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold shadow-lg flex items-center gap-2 animate-in fade-in">
          <AlertTriangle size={14} className="shrink-0" />
          <span>{actionNotice}</span>
          <button type="button" onClick={() => setActionNotice(null)} className="ml-1 opacity-80 hover:opacity-100 cursor-pointer">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Minimalist Split-Screen Master-Detail */}
      <div className="flex flex-col lg:grid lg:grid-cols-12 lg:gap-5 lg:items-start gap-3">
        {/* Right Dedicated Sticky Inspector Panel on Desktop */}
        <div
          data-inspector-panel="true"
          onMouseEnter={clearHoverIntent}
          className="hidden lg:block order-1 lg:order-2 lg:col-span-4 lg:sticky lg:top-[68px] min-w-0"
        >
          {activeSelectedEntry && (() => {
            const sel = activeSelectedEntry.item;
            const selIdx = activeSelectedEntry.idx;
            const selCheck = checks[sel.itemKey];
            const selWeekVal = selCheck?.weekVals?.[selectedWeek];
            const selClass = getItemQuantityClassification(sel);
            const selStatus = getItemWeekStatus(sel);
            const selIsOk = selStatus === 'normal';
            const selIsBad = selStatus === 'defective';
            const structureLocked = !canEditStructure;

            let selCount: number | null = null;
            if (selWeekVal !== undefined && String(selWeekVal).trim() !== '') {
              if (selWeekVal.includes(',')) {
                const parts = selWeekVal.split(',').map((p) => p.trim());
                selCount = parts.filter((p) => p === '1' || p === '✓' || parseInt(p, 10) > 0).length;
              } else {
                const parsed = parseInt(String(selWeekVal).replace(/\D/g, ''), 10);
                selCount = isNaN(parsed) ? (selWeekVal === '✗' ? 0 : null) : parsed;
              }
            }

            const selIsO2 =
              (sel.name.toLowerCase().includes('o2') ||
                sel.name.toLowerCase().includes('oxygen') ||
                sel.name.includes('ออกซิเจน')) &&
              (sel.name.toLowerCase().includes('tank') || sel.name.includes('ถัง'));

            return (
              <form
                onSubmit={handleSaveInspectorAll}
                onFocusCapture={() => setIsInspectorEditing(true)}
                onBlurCapture={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                    setIsInspectorEditing(false);
                  }
                }}
                className="inspector-tonal-panel rounded-2xl overflow-hidden font-sans bg-white border border-slate-200/80 text-slate-800 dark:bg-[#18191b] dark:border-white/[0.08] dark:text-[#E3E3E3] lg:max-h-[calc(100dvh-5.5rem)] flex flex-col"
              >
                <input
                  ref={detailPhotoInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleDetailPhotoUpload}
                />

                {/* Clean Header Strip + [ ตามเมาส์ | คลิกเลือก ] Toggle */}
                <div className="inspector-tonal-header px-4 py-2.5 flex items-center justify-between gap-2 border-b border-slate-100 dark:border-white/[0.07] shrink-0">
                  <div className="min-w-0 flex items-center gap-1.5 overflow-hidden">
                    <span
                      key={`hdr-${sel.itemKey}`}
                      className={`inline-flex items-center gap-1.5 min-w-0 ${
                        inspSlideDir === 'next' ? 'inspector-in-next' : 'inspector-in-prev'
                      }`}
                    >
                      <span className="text-xs font-bold text-slate-500 dark:text-zinc-400 tabular-nums shrink-0">
                        #{selIdx + 1}
                      </span>
                      <span className="text-xs font-medium text-slate-600 dark:text-zinc-300 truncate">
                        {sel.groupName}
                      </span>
                    </span>
                  </div>

                  <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-[#232428] shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewMode('hover');
                        setHoveredItemKey(sel.itemKey);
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
                        setSelectedItemKey(sel.itemKey);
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
                    key={`in-${sel.itemKey}`}
                    className={`flex-1 overflow-y-auto p-4 space-y-3.5 min-h-0 ${
                      inspSlideDir === 'next' ? 'inspector-in-next' : 'inspector-in-prev'
                    }`}
                  >
                    {inspectorSavedMsg && (
                      <div className="px-3 py-1.5 rounded-xl bg-emerald-500/12 text-emerald-700 dark:text-[#81C995] text-xs font-semibold">
                        {inspectorSavedMsg}
                      </div>
                    )}

                  {inspectorError && (
                    <div className="px-3 py-1.5 rounded-xl bg-rose-500/12 text-rose-700 dark:text-[#F28B82] text-xs font-semibold flex items-center justify-between gap-2">
                      <span>{inspectorError}</span>
                      <button type="button" onClick={() => setInspectorError(null)} className="cursor-pointer">
                        <X size={13} className="pointer-events-none" />
                      </button>
                    </div>
                  )}

                  {/* Readable Title & Compact Inline Media Action */}
                  <div className="space-y-2.5">
                    <div>
                      <h3 className="text-[15px] font-bold text-slate-900 dark:text-white leading-snug">
                        {sanitizeItemName(inspectorName || sel.name)}
                      </h3>
                      <div className="flex items-center justify-between gap-2 mt-1 text-[13px] tabular-nums">
                        <p className="text-slate-500 dark:text-zinc-300 truncate">
                          {inspectorUnitText || sel.unitText || sel.qty || '1 ชิ้น'}
                          {inspectorCheckType === 'sub_items' ? ` · ${inspectorSubExps.length} ชิ้นย่อย` : ''}
                        </p>
                        {!inspectorImg && (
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

                    {inspectorImg && (
                      <div className="relative group">
                        <button
                          type="button"
                          onClick={() => onZoomImage?.(inspectorImg)}
                          className="w-full h-36 rounded-xl overflow-hidden border border-slate-200 dark:border-zinc-800 cursor-pointer hover:opacity-95 bg-slate-50 dark:bg-[#141518] flex items-center justify-center"
                          title="คลิกเพื่อขยายรูปภาพ"
                        >
                          <img
                            src={inspectorImg}
                            alt={sanitizeItemName(inspectorName || sel.name)}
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

                  {/* Quick Inspection Controls */}
                  <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-zinc-800/80 text-xs">
                    {/* Type 1 Quick Count Stepper */}
                    {selClass.isType1 && (
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-600 dark:text-zinc-300">
                          จำนวนที่ตรวจนับ (W{selectedWeek})
                        </span>
                        <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-zinc-700 divide-x divide-slate-200 dark:divide-zinc-700 overflow-hidden">
                          <button
                            type="button"
                            disabled={selCount === 0}
                            onClick={() => {
                              const next = Math.max(0, (selCount ?? selClass.totalQty) - 1);
                              onToggleCheck(sel.itemKey, next >= selClass.totalQty ? 'ปกติ' : 'ผิดปกติ', sel.name, selectedWeek, true, String(next));
                            }}
                            className="w-7 h-7 text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white flex items-center justify-center cursor-pointer disabled:opacity-40 select-none"
                          >
                            <Minus size={12} className="pointer-events-none" />
                          </button>
                          <span className="px-2.5 tabular-nums font-semibold text-slate-900 dark:text-white">
                            {selCount !== null ? selCount : '-'} / {selClass.totalQty}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              const next = (selCount ?? 0) + 1;
                              onToggleCheck(sel.itemKey, next >= selClass.totalQty ? 'ปกติ' : 'ผิดปกติ', sel.name, selectedWeek, true, String(next));
                            }}
                            className="w-7 h-7 text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white flex items-center justify-center cursor-pointer select-none"
                          >
                            <Plus size={12} className="pointer-events-none" />
                          </button>
                        </div>
                      </div>
                    )}

                    {/* O2 Tank PSI */}
                    {selIsO2 && (() => {
                      const parts = (selWeekVal || '').split(',').map((p) => p.replace(/\D/g, ''));
                      const psi1 = parts[0] || '';
                      const psi2 = parts[1] || '';
                      const updateO2 = (p1: string, p2: string) => {
                        const c1 = p1.slice(0, 4);
                        const c2 = p2.slice(0, 4);
                        const n1 = parseInt(c1, 10);
                        const n2 = parseInt(c2, 10);
                        const hasProb = (c1 !== '' && n1 < 500) || (c2 !== '' && n2 < 500);
                        onToggleCheck(sel.itemKey, hasProb ? 'ผิดปกติ' : 'ปกติ', sel.name, selectedWeek, true, `${c1}, ${c2}`);
                      };
                      return (
                        <div className="grid grid-cols-2 gap-2 pt-0.5">
                          <input
                            type="number"
                            inputMode="numeric"
                            value={psi1}
                            onChange={(e) => updateO2(e.target.value.replace(/[^0-9]/g, ''), psi2)}
                            placeholder="ถัง 1 (PSI)"
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-[#17181b] text-slate-900 dark:text-white text-xs font-semibold text-center tabular-nums outline-none focus:border-slate-500 dark:focus:border-zinc-400"
                          />
                          <input
                            type="number"
                            inputMode="numeric"
                            value={psi2}
                            onChange={(e) => updateO2(psi1, e.target.value.replace(/[^0-9]/g, ''))}
                            placeholder="ถัง 2 (PSI)"
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-[#17181b] text-slate-900 dark:text-white text-xs font-semibold text-center tabular-nums outline-none focus:border-slate-500 dark:focus:border-zinc-400"
                          />
                        </div>
                      );
                    })()}

                    {/* Unified Segmented Status Track */}
                    <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100/90 dark:bg-[#24262a]">
                      <button
                        type="button"
                        onClick={() => {
                          if (selIsOk) {
                            onToggleCheck(sel.itemKey, '', sel.name, selectedWeek, true, '');
                            return;
                          }
                          if (selClass.isType2) {
                            const subInfo = getItemSubItemsInfo(sel);
                            onToggleCheck(sel.itemKey, 'ปกติ', sel.name, selectedWeek, true, subInfo.quantities.map((q) => String(q)).join(', '));
                          } else if (selClass.isType1) {
                            onToggleCheck(sel.itemKey, 'ปกติ', sel.name, selectedWeek, true, String(selClass.totalQty));
                          } else {
                            onToggleCheck(sel.itemKey, 'ปกติ', sel.name, selectedWeek);
                          }
                        }}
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
                        onClick={() => {
                          if (selIsBad) {
                            onToggleCheck(sel.itemKey, '', sel.name, selectedWeek, true, '');
                            return;
                          }
                          if (selClass.isType2) {
                            onToggleCheck(sel.itemKey, 'ผิดปกติ', sel.name, selectedWeek, true, Array(selClass.subItems.length).fill('0').join(', '));
                          } else if (selClass.isType1) {
                            onToggleCheck(sel.itemKey, 'ผิดปกติ', sel.name, selectedWeek, true, '0');
                          } else {
                            onToggleCheck(sel.itemKey, 'ผิดปกติ', sel.name, selectedWeek);
                          }
                        }}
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
                        onClick={() => onToggleCheck(sel.itemKey, '', sel.name, selectedWeek, true, '')}
                        className="py-1.5 rounded-lg text-xs font-medium text-slate-500 dark:text-zinc-400 hover:text-slate-800 dark:hover:text-zinc-200 disabled:opacity-40 cursor-pointer transition-colors"
                      >
                        ล้างสถานะ
                      </button>
                    </div>

                    {/* Single EXP Editor in Middle Block */}
                    {inspectorCheckType === 'single' && (
                      <div className="space-y-1.5 pt-1">
                        <div className="flex items-center justify-between gap-2">
                          <label className="text-slate-600 dark:text-zinc-300 font-semibold">
                            วันหมดอายุ (EXP)
                          </label>
                          <label className="flex items-center gap-1.5 cursor-pointer select-none text-xs font-medium text-slate-500 dark:text-zinc-300 hover:text-slate-900 dark:hover:text-white">
                            <input
                              type="checkbox"
                              checked={inspectorNoExp}
                              onChange={(e) => {
                                const checked = e.target.checked;
                                setInspectorNoExp(checked);
                                if (!checked && (inspectorSingleExp === '-' || /^no\s*exp$/i.test(inspectorSingleExp))) {
                                  setInspectorSingleExp('');
                                }
                              }}
                              className="w-3.5 h-3.5 rounded text-slate-900 dark:text-white cursor-pointer"
                            />
                            <span>No EXP</span>
                          </label>
                        </div>

                        <div className="flex items-center gap-1.5">
                          {inspectorNoExp ? (
                            <input
                              type="text"
                              value={inspectorSingleExp}
                              onChange={(e) => setInspectorSingleExp(e.target.value)}
                              placeholder="เช่น - หรือ ไม่ระบุ"
                              className="flex-1 min-w-0 h-8 px-2.5 rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50/70 dark:bg-[#24262a] text-slate-900 dark:text-white text-xs font-semibold outline-none focus:border-slate-500"
                            />
                          ) : (
                            <MinimalExpiryDatePicker
                              resetKey={sel.itemKey}
                              value={normalizeExpDateToIso(inspectorSingleExp)}
                              onChange={(val) => setInspectorSingleExp(val)}
                              onClear={handleClearInspectorExpInline}
                              hideInlineClear={true}
                              compact={true}
                              showQuickPresets={false}
                              placeholder="เลือกวันหมดอายุ"
                              className="flex-1 min-w-0"
                            />
                          )}
                          {inspectorSingleExp && inspectorSingleExp !== '-' && (
                            <button
                              type="button"
                              onClick={handleClearInspectorExpInline}
                              className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white hover:bg-rose-50 text-slate-600 hover:text-rose-600 dark:bg-[#24262a] dark:text-zinc-200 dark:hover:text-[#F28B82] font-medium text-xs shrink-0 cursor-pointer whitespace-nowrap"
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
                    )}

                    {/* Note / Defect Input */}
                    <div>
                      <label className="block text-slate-600 dark:text-zinc-300 font-semibold mb-1">
                        หมายเหตุตรวจเช็ก / อาการชำรุด
                      </label>
                      <input
                        type="text"
                        value={selCheck?.note && selCheck.note.startsWith('PSI:') ? '' : (selCheck?.note || '')}
                        onChange={(e) => onUpdateNote(sel.itemKey, e.target.value)}
                        placeholder="พิมพ์หมายเหตุหรือปัญหาที่พบ..."
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-[#17181b] text-slate-900 dark:text-white outline-none focus:border-slate-500 dark:focus:border-zinc-400"
                      />
                    </div>
                  </div>

                  {/* Collapsible Details & Structure Editor */}
                  <div className="pt-1 border-t border-slate-100 dark:border-zinc-800/80 text-xs">
                    <button
                      type="button"
                      onClick={() => setShowInspectorDetails((prev) => !prev)}
                      className="w-full py-1.5 flex items-center justify-between text-slate-600 dark:text-zinc-300 hover:text-slate-900 dark:hover:text-white font-semibold cursor-pointer"
                    >
                      <span>แก้ไขชื่อ หมวดหมู่ สเปกและจำนวน</span>
                      {showInspectorDetails ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                    </button>

                    {showInspectorDetails && (
                      <div className="space-y-2.5 pt-2">
                        {structureLocked && (
                          <div className="px-2.5 py-1.5 rounded-lg bg-amber-500/10 text-amber-700 dark:text-[#FDD663] text-xs font-medium">
                            ล็อกโครงสร้างหลักโดยผู้ดูแล — แก้ไขสเปกและหมายเหตุได้
                          </div>
                        )}
                        <div>
                          <label className="block text-slate-500 dark:text-zinc-400 font-medium mb-1">
                            ชื่อรายการ
                          </label>
                          <input
                            type="text"
                            value={inspectorName}
                            disabled={structureLocked}
                            onChange={(e) => setInspectorName(e.target.value)}
                            placeholder="ชื่อรายการอุปกรณ์..."
                            className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-transparent text-slate-900 dark:text-white outline-none focus:border-slate-500 dark:focus:border-zinc-400 font-semibold disabled:opacity-55"
                            required
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-slate-500 dark:text-zinc-400 font-medium mb-1">
                              จำนวนตั้งต้น / หน่วย
                            </label>
                            <input
                              type="text"
                              value={inspectorUnitText}
                              disabled={structureLocked}
                              onChange={(e) => setInspectorUnitText(e.target.value)}
                              placeholder="เช่น อย่างละ 2"
                              className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-transparent text-slate-900 dark:text-white outline-none focus:border-slate-500 dark:focus:border-zinc-400 font-semibold disabled:opacity-55"
                            />
                          </div>
                          {inspectorCheckType === 'single' ? (
                            <div>
                              <label className="block text-slate-500 dark:text-zinc-400 font-medium mb-1">
                                ยอดเป้าหมาย
                              </label>
                              <input
                                type="text"
                                value={inspectorQty}
                                disabled={structureLocked}
                                onChange={(e) => setInspectorQty(e.target.value)}
                                placeholder="1"
                                className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-transparent text-slate-900 dark:text-white outline-none focus:border-slate-500 dark:focus:border-zinc-400 font-semibold tabular-nums disabled:opacity-55"
                              />
                            </div>
                          ) : (
                            <div className="flex items-end pb-1.5">
                              <span className="text-xs font-medium text-slate-500 dark:text-zinc-300">
                                {inspectorSubExps.length} ชิ้นย่อย · {inspectorSubExps.reduce((a, b) => a + (parseInt(String(b.qty || '1').replace(/\D/g, ''), 10) || 1), 0)} ชิ้น
                              </span>
                            </div>
                          )}
                        </div>

                        <div>
                          <label className="block text-slate-500 dark:text-zinc-400 font-medium mb-1">
                            หมวดหมู่ย่อย / ชั้นวาง
                          </label>
                          <select
                            value={inspectorCategory}
                            disabled={structureLocked}
                            onChange={(e) => setInspectorCategory(e.target.value)}
                            className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-[#24262a] text-slate-900 dark:text-white outline-none focus:border-slate-500 dark:focus:border-zinc-400 font-semibold disabled:opacity-55"
                          >
                            {groups.map((g) => (
                              <option key={g} value={g}>{g}</option>
                            ))}
                            <option value="__custom__">+ สร้างหมวดหมู่ใหม่...</option>
                          </select>
                          {inspectorCategory === '__custom__' && (
                            <input
                              type="text"
                              value={inspectorCustomCategory}
                              disabled={structureLocked}
                              onChange={(e) => setInspectorCustomCategory(e.target.value)}
                              placeholder="พิมพ์ชื่อหมวดหมู่ใหม่..."
                              className="w-full mt-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-transparent text-slate-900 dark:text-white outline-none focus:border-slate-500 dark:focus:border-zinc-400 font-semibold disabled:opacity-55"
                              required
                            />
                          )}
                        </div>

                        {!structureLocked && (
                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              onClick={() => setInspectorCheckType('single')}
                              className={`px-2.5 py-1.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                                inspectorCheckType === 'single'
                                  ? 'bg-neutral-900 text-white border-neutral-900 dark:bg-[#282A2C] dark:text-[#E3E3E3] dark:border-white/20'
                                  : 'text-slate-600 border-slate-200 dark:text-zinc-300 dark:border-zinc-700'
                              }`}
                            >
                              <Hash size={12} className="pointer-events-none" />
                              <span className="pointer-events-none">ตรวจเช็กรวม</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setInspectorCheckType('sub_items')}
                              className={`px-2.5 py-1.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                                inspectorCheckType === 'sub_items'
                                  ? 'bg-neutral-900 text-white border-neutral-900 dark:bg-[#282A2C] dark:text-[#E3E3E3] dark:border-white/20'
                                  : 'text-slate-600 border-slate-200 dark:text-zinc-300 dark:border-zinc-700'
                              }`}
                            >
                              <Layers size={12} className="pointer-events-none" />
                              <span className="pointer-events-none">แยกชิ้นย่อย</span>
                            </button>
                          </div>
                        )}

                        <div>
                          <label className="block text-slate-500 dark:text-zinc-400 font-medium mb-1">
                            สเปกเพิ่มเติม / คุณลักษณะเฉพาะ
                          </label>
                          <input
                            type="text"
                            value={inspectorSpec}
                            onChange={(e) => setInspectorSpec(e.target.value)}
                            placeholder="เช่น ชุดพร้อมใช้, ขนาดมาตรฐาน"
                            className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-transparent text-slate-900 dark:text-white outline-none focus:border-slate-500 dark:focus:border-zinc-400"
                          />
                        </div>
                      </div>
                    )}

                    {/* Bottom Sub-items Metadata & EXP Editor */}
                    {inspectorCheckType === 'sub_items' && (
                      <div className="space-y-2 pt-2.5 mt-2 border-t border-slate-100 dark:border-zinc-800/80">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-700 dark:text-zinc-200">
                            ชิ้นย่อยอ้างอิง & EXP ({inspectorSubExps.length})
                          </span>
                          <div className="flex items-center gap-1">
                            {!structureLocked && (
                              <button
                                type="button"
                                onClick={() =>
                                  setInspectorSubExps((prev) => [
                                    ...prev,
                                    { id: generateSafeId('sub'), label: `เบอร์ ${prev.length + 1}`, date: '', qty: 1, hasNoExp: false },
                                  ])
                                }
                                className="px-2 py-1 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-[#24262a] text-slate-700 dark:text-zinc-200 hover:bg-slate-50 font-medium text-xs cursor-pointer"
                              >
                                + เพิ่มชิ้น
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={handleSaveInspectorExpInline}
                              className="px-2 py-1 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-[#24262a] text-slate-700 dark:text-zinc-200 hover:bg-slate-50 font-medium text-xs cursor-pointer"
                            >
                              อัปเดต EXP
                            </button>
                          </div>
                        </div>

                        <div className="max-h-48 overflow-y-auto space-y-1.5 pr-0.5">
                          {inspectorSubExps.map((sub, sIdx) => (
                            <div
                              key={sub.id}
                              className="p-2 rounded-xl bg-slate-50/80 dark:bg-[#24262a] border border-slate-200/80 dark:border-zinc-700/80 space-y-1.5"
                            >
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="text"
                                  value={sub.label}
                                  disabled={structureLocked}
                                  onChange={(e) =>
                                    setInspectorSubExps((prev) => prev.map((it) => (it.id === sub.id ? { ...it, label: e.target.value } : it)))
                                  }
                                  className="flex-1 min-w-0 px-2 py-1 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-[#1c1d20] text-xs font-bold text-slate-900 dark:text-white disabled:opacity-60"
                                />
                                <input
                                  type="number"
                                  inputMode="numeric"
                                  min={1}
                                  value={sub.qty}
                                  disabled={structureLocked}
                                  onChange={(e) =>
                                    setInspectorSubExps((prev) => prev.map((it) => (it.id === sub.id ? { ...it, qty: Number(e.target.value) } : it)))
                                  }
                                  className="w-12 px-1.5 py-1 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-[#1c1d20] text-xs font-bold text-center tabular-nums disabled:opacity-60"
                                />
                                {!structureLocked && inspectorSubExps.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => setInspectorSubExps((prev) => prev.filter((it) => it.id !== sub.id))}
                                    className="p-1 rounded-lg text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                                    title="ลบชิ้นย่อย"
                                  >
                                    <Minus size={12} className="pointer-events-none" />
                                  </button>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5">
                                {sub.hasNoExp ? (
                                  <input
                                    type="text"
                                    value={sub.date}
                                    onChange={(e) =>
                                      setInspectorSubExps((prev) => prev.map((it) => (it.id === sub.id ? { ...it, date: e.target.value } : it)))
                                    }
                                    placeholder="-"
                                    className="flex-1 min-w-0 h-8 px-2 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-[#1c1d20] text-xs font-bold"
                                  />
                                ) : (
                                  <MinimalExpiryDatePicker
                                    resetKey={`${sel.itemKey}_${sIdx}`}
                                    value={normalizeExpDateToIso(sub.date)}
                                    onChange={(val) =>
                                      setInspectorSubExps((prev) => prev.map((it) => (it.id === sub.id ? { ...it, date: val } : it)))
                                    }
                                    onClear={() =>
                                      setInspectorSubExps((prev) => prev.map((it) => (it.id === sub.id ? { ...it, date: '' } : it)))
                                    }
                                    compact={true}
                                    showQuickPresets={false}
                                    className="flex-1 min-w-0"
                                  />
                                )}
                                <label className="flex items-center gap-1 text-xs font-bold text-slate-600 dark:text-zinc-300 shrink-0 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={!!sub.hasNoExp}
                                    onChange={(e) =>
                                      setInspectorSubExps((prev) =>
                                        prev.map((it) =>
                                          it.id === sub.id
                                            ? { ...it, hasNoExp: e.target.checked, date: e.target.checked ? '-' : '' }
                                            : it
                                        )
                                      )
                                    }
                                    className="w-3.5 h-3.5 rounded cursor-pointer"
                                  />
                                  <span>No EXP</span>
                                </label>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                  </div>
                </div>

                {/* Sticky Tonal Action Footer: Save All + Delete (Respecting Admin Lock) */}
                <div className="inspector-tonal-footer px-3.5 py-2.5 bg-slate-50/90 dark:bg-[#141517] border-t border-slate-200/80 dark:border-white/[0.07] flex items-center justify-between gap-2 shrink-0">
                  {canDelete && onDeleteItem ? (
                    inspectorConfirmDelete ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setInspectorConfirmDelete(false);
                            onDeleteItem(type, sel.id || sel.itemKey);
                          }}
                          className="px-2.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs cursor-pointer"
                        >
                          ยืนยันลบ
                        </button>
                        <button
                          type="button"
                          onClick={() => setInspectorConfirmDelete(false)}
                          className="px-2 py-2 rounded-xl bg-slate-200 dark:bg-zinc-700 text-slate-700 dark:text-zinc-200 font-bold text-xs cursor-pointer"
                        >
                          ยกเลิก
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setInspectorConfirmDelete(true)}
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

                  {onEditItem && (
                    <button
                      type="submit"
                      className="flex-1 py-2 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-[#282A2C] dark:hover:bg-[#333538] dark:border dark:border-white/15 text-white dark:text-[#E3E3E3] font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Save size={14} className="pointer-events-none" />
                      <span className="pointer-events-none">บันทึกการเปลี่ยนแปลง</span>
                    </button>
                  )}
                </div>
              </form>
            );
          })()}
        </div>

        {/* Left Column on Desktop (Clean open canvas, no nested container box) */}
        <div className="order-2 lg:order-1 lg:col-span-8 min-w-0">
          {/* Minimalist Single-Line Underline Category Tabs */}
          {groups.length > 0 && (
            <div
              className="flex items-center gap-4 overflow-x-auto border-b border-slate-200/80 dark:border-white/10 mb-3 scrollbar-none touch-pan-x"
              onTouchStart={(e) => e.stopPropagation()}
              onTouchMove={(e) => e.stopPropagation()}
            >
              {(() => {
                const isSelected = selectedGroup === 'all';
                const total = allItems.length;
                const checked = allItems.filter((i) => getItemWeekStatus(i) !== '').length;
                return (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setSelectedGroup('all');
                    }}
                    className={`shrink-0 pb-2.5 text-[13px] font-semibold border-b-2 transition-colors cursor-pointer whitespace-nowrap flex items-center gap-1.5 select-none ${
                      isSelected
                        ? 'border-slate-900 text-slate-900 dark:border-white dark:text-white'
                        : 'border-transparent text-slate-500 dark:text-[#A3A8AE] hover:text-slate-900 dark:hover:text-[#F1F3F5]'
                    }`}
                  >
                    <span>ทั้งหมด</span>
                    <span className={`text-xs tabular-nums ${isSelected ? 'text-slate-500 dark:text-zinc-300' : 'text-slate-400 dark:text-zinc-400'}`}>
                      {checked}/{total}
                    </span>
                  </button>
                );
              })()}

              {groups.map((grp) => {
                const isSelected = selectedGroup === grp;
                const grpItems = allItems.filter((i) => i.groupName === grp);
                const total = grpItems.length;
                const checked = grpItems.filter((i) => getItemWeekStatus(i) !== '').length;

                return (
                  <button
                    key={grp}
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setSelectedGroup(grp);
                    }}
                    className={`shrink-0 pb-2.5 text-[13px] font-semibold border-b-2 transition-colors cursor-pointer whitespace-nowrap flex items-center gap-1.5 select-none ${
                      isSelected
                        ? 'border-slate-900 text-slate-900 dark:border-white dark:text-white'
                        : 'border-transparent text-slate-500 dark:text-[#A3A8AE] hover:text-slate-900 dark:hover:text-[#F1F3F5]'
                    }`}
                    title={grp}
                  >
                    <span className="max-w-[180px] truncate">{grp}</span>
                    <span
                      className={`text-xs tabular-nums ${
                        isSelected ? 'text-slate-500 dark:text-zinc-300' : 'text-slate-400 dark:text-zinc-400'
                      }`}
                    >
                      {checked}/{total}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5 items-start">
            {filteredItems.length === 0 ? (
              totalCount === 0 && type === 'cart' ? (
                <div className="col-span-full w-full p-6 sm:p-10 text-center bg-white dark:bg-[#1E1F20] rounded-2xl border border-slate-200 dark:border-zinc-800 space-y-4 my-2">
                  <div className="w-12 h-12 mx-auto rounded-xl bg-slate-100 dark:bg-[#282A2C] text-slate-600 dark:text-zinc-300 flex items-center justify-center">
                    <Truck size={24} />
                  </div>
                  <div className="space-y-1 max-w-md mx-auto">
                    <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-[#E3E3E3]">
                      ยังไม่มีรายการในรถฉุกเฉิน
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-[#9AA0A6] leading-relaxed">
                      นำเข้าข้อมูลมาตรฐานรถฉุกเฉินครบ 44 รายการ พร้อมหมวดหมู่และวันหมดอายุ พ.ศ. ล่าสุด
                    </p>
                  </div>
                  <div className="pt-1 flex items-center justify-center">
                    <button
                      type="button"
                      disabled={isLoadingCartStandard || isExecutingBulk || !onResetCartToStandard44}
                      onClick={handleLoadCartStandard}
                      className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 dark:bg-[#282A2C] dark:hover:bg-[#333538] dark:border dark:border-white/15 text-white dark:text-[#E3E3E3] font-semibold text-xs flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-50"
                    >
                      {isLoadingCartStandard ? (
                        <>
                          <Loader2 size={15} className="animate-spin" />
                          <span>กำลังนำเข้า 44 รายการ...</span>
                        </>
                      ) : (
                        <>
                          <RotateCcw size={15} />
                          <span>โหลดข้อมูลมาตรฐานรถฉุกเฉิน (44 รายการ)</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="col-span-full w-full p-6 text-center bg-white dark:bg-[#1E1F20] rounded-xl border border-slate-200 dark:border-white/10 text-slate-500 dark:text-[#A3A8AE] text-sm">
                  {totalCount === 0 ? 'ยังไม่มีรายการอุปกรณ์ในหมวดนี้' : 'ไม่พบรายการอุปกรณ์ตรงตามคำค้นหา'}
                </div>
              )
            ) : (
              filteredItems.map((item, idx) => {
                const check = checks[item.itemKey];
                const weekVal = check?.weekVals?.[selectedWeek];

                const classification = getItemQuantityClassification(item);
                const isType1 = classification.isType1;
                const isType2 = classification.isType2;
                const targetTotalQty = classification.totalQty;
                const subItems = isType2 ? classification.subItems : [];
                const hasMultipleSubItems = isType2;
                const subStatuses = parseSubItemStatuses(weekVal, classification.subQuantities);

                let currentCount: number | null = null;
                if (weekVal !== undefined && String(weekVal).trim() !== '') {
                  if (weekVal.includes(',')) {
                    const parts = weekVal.split(',').map((p) => p.trim());
                    currentCount = parts.filter((p) => p === '1' || p === '✓' || parseInt(p, 10) > 0).length;
                  } else {
                    const parsed = parseInt(String(weekVal).replace(/\D/g, ''), 10);
                    currentCount = isNaN(parsed) ? (weekVal === '✗' ? 0 : null) : parsed;
                  }
                }

                const isCountOk = currentCount !== null && currentCount >= targetTotalQty;
                const isCountPartial = currentCount !== null && currentCount > 0 && currentCount < targetTotalQty;
                const isCountZero = currentCount === 0;
                const hasWeekVal = weekVal !== undefined && String(weekVal).trim() !== '';

                const isOk = isType2
                  ? (hasWeekVal ? subStatuses.every((s, i) => s === String(classification.subQuantities[i] || 1)) : false)
                  : isType1
                  ? isCountOk
                  : (hasWeekVal && weekVal !== '0' && weekVal !== '✗');
                const isBad = isType2
                  ? (hasWeekVal ? subStatuses.some((s, i) => s === '0' || s === '✗' || (s !== '' && s !== String(classification.subQuantities[i] || 1))) : false)
                  : isType1
                  ? isCountZero || isCountPartial
                  : (weekVal === '0' || weekVal === '✗');

                const currentExp = check?.exp || item.exp || '';
                const subExps = parseSubExps(currentExp);
                const cleanExp = String(currentExp || '').trim();
                const hasValidExp = Boolean(cleanExp && cleanExp !== '-' && !/^no\s*exp$/i.test(cleanExp));
                const isIsoDateExp = /^\d{4}-\d{2}-\d{2}$/.test(cleanExp);
                const isEditingThisExp = editingExpItemKey === item.itemKey;
                const isItemMenuOpen = openItemMenuKey === item.itemKey;
                const isExpanded = !!expandedMultiItems[item.itemKey];
                const isCardSelected = activeSelectedEntry?.item.itemKey === item.itemKey;

                const handleSetCount = (newCount: number) => {
                  const safeCount = Math.max(0, newCount);
                  const result = safeCount >= targetTotalQty ? 'ปกติ' : 'ผิดปกติ';
                  onToggleCheck(item.itemKey, result, item.name, selectedWeek, true, String(safeCount));
                };

                const handleMasterAllOk = () => {
                  const subInfo = getItemSubItemsInfo(item);
                  const allOk = subInfo.quantities.map((q) => String(q)).join(', ');
                  onToggleCheck(item.itemKey, 'ปกติ', item.name, selectedWeek, true, allOk);
                };

                const isO2Tank =
                  (item.name.toLowerCase().includes('o2') ||
                    item.name.toLowerCase().includes('oxygen') ||
                    item.name.includes('ออกซิเจน')) &&
                  (item.name.toLowerCase().includes('tank') || item.name.includes('ถัง'));

                const handleToggleMobileCheck = () => {
                  if (isOk) {
                    onToggleCheck(item.itemKey, '', item.name, selectedWeek, true, '');
                  } else if (isType2) {
                    handleMasterAllOk();
                  } else if (isType1) {
                    handleSetCount(targetTotalQty);
                  } else {
                    onToggleCheck(item.itemKey, 'ปกติ', item.name, selectedWeek, true, getRealTargetCheckValue(item));
                  }
                };

                const handleToggleDefect = () => {
                  if (isBad) {
                    onToggleCheck(item.itemKey, '', item.name, selectedWeek, true, '');
                  } else if (isType2) {
                    onToggleCheck(item.itemKey, 'ผิดปกติ', item.name, selectedWeek, true, Array(subItems.length).fill('0').join(', '));
                  } else if (isType1) {
                    handleSetCount(0);
                  } else {
                    onToggleCheck(item.itemKey, 'ผิดปกติ', item.name, selectedWeek, true, '0');
                  }
                };

                return (
                  <div
                    key={item.itemKey}
                    onMouseEnter={() => scheduleHoverPreview(item.itemKey)}
                    onMouseLeave={clearHoverIntent}
                    onClick={() => {
                      if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                        handleSelectCard(item.itemKey, false, true, false);
                        handleToggleMobileCheck();
                      } else {
                        handleSelectCard(item.itemKey, false, true, false);
                      }
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      handleSelectCard(item.itemKey, false, true, false);
                      setContextMenuState({ x: e.clientX, y: e.clientY, item });
                    }}
                    className={`list-card-perf w-full px-3.5 py-3 rounded-2xl transition-[background-image,box-shadow,transform] duration-200 space-y-2 text-slate-900 dark:text-[#E3E3E3] relative cursor-pointer select-none active:scale-[0.992] ${
                      isBad
                        ? 'card-surface-bad'
                        : isOk
                        ? 'card-surface-ok'
                        : isCardSelected
                        ? 'card-surface-selected z-10'
                        : 'card-surface-default'
                    }`}
                  >
                    {/* Card Header: Quiet Numbered Title + Top-Right Status & Overflow */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        {item.img && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onZoomImage?.(item.img!);
                            }}
                            className="w-8 h-8 rounded-lg overflow-hidden border border-slate-200 dark:border-white/10 shrink-0 cursor-pointer hover:opacity-85"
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

                        <div className="min-w-0 flex-1 space-y-1">
                          <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F1F3F5] leading-snug line-clamp-2">
                            <span className="text-slate-400 dark:text-[#9AA0A6] font-medium tabular-nums mr-1.5">
                              {idx + 1}.
                            </span>
                            {sanitizeItemName(item.name)}
                          </h3>

                          <div className="flex items-center gap-2 flex-wrap text-xs leading-tight text-slate-500 dark:text-[#A3A8AE]">
                            {!isType1 && (
                              <span className="tabular-nums">
                                {item.unitText || item.qty || '1 ชิ้น'}
                              </span>
                            )}

                            {!hasMultipleSubItems && (
                              isEditingThisExp ? (
                                <div
                                  data-exp-editor-key={item.itemKey}
                                  className="flex items-center gap-2 shrink-0 flex-nowrap py-0.5 max-w-full"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <MinimalExpiryDatePicker
                                    value={normalizeExpDateToIso(cleanExp) || (isIsoDateExp ? cleanExp : '')}
                                    onChange={(val) => onUpdateNote(item.itemKey, val ? `EXP:${val}` : 'EXP:-')}
                                    onClear={() => {
                                      onUpdateNote(item.itemKey, 'EXP:-');
                                      setEditingExpItemKey(null);
                                    }}
                                    compact={true}
                                    showQuickPresets={false}
                                    placeholder="เลือกวันหมดอายุ"
                                    className="flex-1 min-w-0"
                                  />
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setEditingExpItemKey(null);
                                    }}
                                    className="h-8 px-2.5 rounded-lg bg-neutral-900 dark:bg-[#282A2C] dark:border dark:border-white/15 text-white dark:text-[#E3E3E3] font-semibold hover:opacity-90 cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 relative z-10"
                                    title="เสร็จสิ้น"
                                  >
                                    <Check size={12} strokeWidth={2.5} />
                                    <span>เสร็จสิ้น</span>
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  data-exp-editor-key={item.itemKey}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleSelectCard(item.itemKey, true, false, true);
                                    setEditingExpItemKey(item.itemKey);
                                  }}
                                  className={`text-left cursor-pointer hover:underline tabular-nums transition-colors ${
                                    hasValidExp
                                      ? 'text-rose-600 dark:text-[#F28B82] font-semibold'
                                      : 'text-slate-500 dark:text-[#A3A8AE] hover:text-slate-900 dark:hover:text-white'
                                  }`}
                                  title="แตะเพื่อแก้ไขวันหมดอายุ (EXP)"
                                >
                                  {hasValidExp
                                    ? `EXP ${formatAnyExpDisplayBE(cleanExp) || (normalizeExpDateToIso(cleanExp) ? formatDisplayDmy(normalizeExpDateToIso(cleanExp)) : cleanExp)}`
                                    : '+ EXP'}
                                </button>
                              )
                            )}

                            {hasMultipleSubItems && (
                              <button
                                type="button"
                                data-subitems-key={item.itemKey}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const nextOpen = !isExpanded;
                                  handleSelectCard(item.itemKey, false, true, false);
                                  setExpandedMultiItems(nextOpen ? { [item.itemKey]: true } : {});
                                }}
                                className="inline-flex items-center gap-0.5 text-slate-500 dark:text-[#C4C7C5] hover:text-slate-900 dark:hover:text-white font-medium cursor-pointer tabular-nums"
                              >
                                <span>{subItems.length} ขนาด</span>
                                {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Desktop Quick Action Check (✓) + Defect (✕) | Mobile 3-Dot Portal Menu */}
                      <div className="flex items-center gap-1 shrink-0" data-item-menu-root="true" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleDefect();
                          }}
                          aria-label={isBad ? `ยกเลิกสถานะชำรุด: ${item.name}` : `ทำเครื่องหมายชำรุด: ${item.name}`}
                          aria-pressed={isBad}
                          title={isBad ? 'ชำรุด (แตะเพื่อยกเลิก)' : 'ทำเครื่องหมายชำรุด'}
                          className={`hidden lg:flex w-6 h-6 rounded-full items-center justify-center shrink-0 transition cursor-pointer ${
                            isBad
                              ? 'bg-rose-500/15 text-rose-600 dark:text-[#F28B82]'
                              : 'text-slate-300 dark:text-zinc-600 hover:text-rose-500 hover:bg-rose-500/10'
                          }`}
                        >
                          <X size={12} strokeWidth={2.5} />
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleMobileCheck();
                          }}
                          aria-label={isOk ? `ยกเลิกสถานะตรวจผ่าน: ${item.name}` : `ตรวจผ่าน: ${item.name}`}
                          aria-pressed={isOk}
                          title={isOk ? 'ตรวจผ่านแล้ว (แตะเพื่อยกเลิก)' : 'แตะเพื่อทำเครื่องหมายตรวจผ่าน'}
                          className={`hidden lg:flex w-6 h-6 rounded-full items-center justify-center shrink-0 transition cursor-pointer ${
                            isOk
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/35'
                              : 'border border-slate-200 dark:border-zinc-700 text-slate-300 dark:text-zinc-600 hover:border-emerald-400 hover:text-emerald-600'
                          }`}
                        >
                          <Check size={12} strokeWidth={2.75} />
                        </button>

                        <div className="relative lg:hidden">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (isItemMenuOpen) {
                                setOpenItemMenuKey(null);
                                setMenuAnchorEl(null);
                              } else {
                                setMenuAnchorEl(e.currentTarget);
                                setOpenItemMenuKey(item.itemKey);
                              }
                            }}
                            aria-label={`ตัวเลือก: ${item.name}`}
                            aria-expanded={isItemMenuOpen}
                            className="w-8 h-8 rounded-lg hover:bg-black/5 dark:hover:bg-white/[0.08] text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-[#E3E3E3] flex items-center justify-center transition cursor-pointer touch-manipulation"
                            title="ตัวเลือก"
                          >
                            <MoreVertical size={15} />
                          </button>

                          <FloatingActionMenu
                            isOpen={isItemMenuOpen}
                            anchorEl={isItemMenuOpen ? menuAnchorEl : null}
                            itemName={sanitizeItemName(item.name)}
                            isDefective={isBad}
                            canDelete={Boolean(canDelete && onDeleteItem)}
                            onClose={() => {
                              setOpenItemMenuKey(null);
                              setMenuAnchorEl(null);
                            }}
                            onEdit={() => handleOpenEditModal(item as any)}
                            onSaveToDatabase={
                              onSaveItemToDb
                                ? async () => {
                                    const ok = await onSaveItemToDb(item as any);
                                    setActionNotice(
                                      ok
                                        ? `✓ บันทึก "${sanitizeItemName(item.name)}" ลงฐานข้อมูลแล้ว`
                                        : `! ไม่สามารถบันทึก "${sanitizeItemName(item.name)}" ได้`
                                    );
                                    window.setTimeout(() => setActionNotice(null), 2600);
                                  }
                                : undefined
                            }
                            onToggleDefect={() => {
                              handleToggleDefect();
                              setActionNotice(
                                isBad
                                  ? `✓ ยกเลิกสถานะชำรุด "${sanitizeItemName(item.name)}"`
                                  : `! แจ้งชำรุด "${sanitizeItemName(item.name)}" แล้ว`
                              );
                              window.setTimeout(() => setActionNotice(null), 2400);
                            }}
                            onDelete={
                              canDelete && onDeleteItem
                                ? () => onDeleteItem(type, item.id || item.itemKey)
                                : undefined
                            }
                          />
                        </div>
                      </div>
                    </div>

                    {/* Inline Qty Stepper ONLY when Type 1 */}
                    {isType1 && (
                      <div
                        className="flex items-center justify-between gap-2 pt-1 text-xs"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <span className="text-slate-500 dark:text-[#A3A8AE]">
                          เป้าหมาย {targetTotalQty} {item.unitText || ''}
                        </span>
                        <div className="inline-flex items-center rounded-lg border border-slate-200/85 dark:border-zinc-800 divide-x divide-slate-200/80 dark:divide-zinc-800 overflow-hidden">
                          <button
                            type="button"
                            disabled={currentCount === 0}
                            onClick={() => handleSetCount(Math.max(0, (currentCount ?? targetTotalQty) - 1))}
                            className="w-6 h-6 text-slate-500 dark:text-zinc-400 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-zinc-800 dark:hover:text-white flex items-center justify-center cursor-pointer disabled:opacity-40"
                          >
                            <Minus size={11} />
                          </button>
                          <span className="px-2 font-semibold tabular-nums text-slate-800 dark:text-white">
                            {currentCount !== null ? currentCount : '-'}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleSetCount((currentCount ?? 0) + 1)}
                            className="w-6 h-6 text-slate-500 dark:text-zinc-400 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-zinc-800 dark:hover:text-white flex items-center justify-center cursor-pointer"
                          >
                            <Plus size={11} />
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Collapsible Sub-Items Reference List (Read-Only Spec/EXP Preview — No per-sub-item check buttons) */}
                    {hasMultipleSubItems && isExpanded && (() => {
                      const subInfo = getItemSubItemsInfo({
                        ...item,
                        exp: cleanExp || item.exp,
                      } as any);
                      return (
                        <div
                          data-subitems-key={item.itemKey}
                          className="grid grid-cols-1 gap-1 pt-1.5 border-t border-slate-100 dark:border-white/10"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {subItems.map((subLabel, sIdx) => {
                            const subQty = subInfo.quantities[sIdx] || 1;
                            const matchedSubIdx =
                              subExps.length > 0
                                ? findMatchingSubItemIndex(subExps.map((s) => s.label), subLabel)
                                : -1;
                            const matchedInfoIdx =
                              subInfo.subItems.length > 0
                                ? findMatchingSubItemIndex(subInfo.subItems.map((s) => s.label), subLabel)
                                : -1;
                            const matchedSubExp = String(
                              (matchedSubIdx >= 0 ? subExps[matchedSubIdx]?.date : undefined) ??
                              (matchedInfoIdx >= 0 ? subInfo.subItems[matchedInfoIdx]?.date : undefined) ??
                              subExps[sIdx]?.date ??
                              subInfo.subItems[sIdx]?.date ??
                              ''
                            ).trim();
                            const hasSubExp = Boolean(
                              matchedSubExp &&
                              matchedSubExp !== '-' &&
                              !/^no\s*exp$/i.test(matchedSubExp) &&
                              !/ไม่มี|ไม่ระบุ/i.test(matchedSubExp)
                            );
                            const formattedSubExp = hasSubExp
                              ? formatAnyExpDisplayBE(matchedSubExp) ||
                                (normalizeExpDateToIso(matchedSubExp)
                                  ? formatDisplayDmy(normalizeExpDateToIso(matchedSubExp))
                                  : matchedSubExp)
                              : '';

                            return (
                              <div
                                key={sIdx}
                                className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-white/10 flex items-center justify-between gap-2 bg-slate-50 dark:bg-[#282A2C]"
                              >
                                <div className="flex items-center gap-1.5 min-w-0 flex-1">
                                  <span className="font-bold text-[13px] text-slate-800 dark:text-[#F1F3F5] truncate" title={subLabel}>
                                    {subLabel}
                                  </span>
                                  {formattedSubExp && (
                                    <span className="text-xs text-rose-600 dark:text-[#F28B82] font-semibold truncate tabular-nums">
                                      · {formattedSubExp}
                                    </span>
                                  )}
                                </div>

                                <span className="text-xs font-bold text-slate-500 dark:text-[#A3A8AE] tabular-nums shrink-0">
                                  x{subQty}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })()}

                    {/* O2 Tank PSI Input */}
                    {isO2Tank && (() => {
                      const currentWkVal = check?.weekVals?.[selectedWeek] || '';
                      const parts = currentWkVal.split(',').map((p) => p.replace(/\D/g, ''));
                      const psi1 = parts[0] || '';
                      const psi2 = parts[1] || '';

                      const handleUpdateO2 = (p1: string, p2: string) => {
                        const clean1 = p1.slice(0, 4);
                        const clean2 = p2.slice(0, 4);
                        const combined = `${clean1}, ${clean2}`;
                        const num1 = parseInt(clean1, 10);
                        const num2 = parseInt(clean2, 10);
                        const isLow1 = clean1 !== '' && num1 < 500;
                        const isLow2 = clean2 !== '' && num2 < 500;
                        const hasProblem = isLow1 || isLow2;
                        const res: 'ปกติ' | 'ผิดปกติ' = hasProblem ? 'ผิดปกติ' : 'ปกติ';
                        onToggleCheck(item.itemKey, res, item.name, selectedWeek, true, combined);
                      };

                      const num1 = psi1 !== '' ? parseInt(psi1, 10) : NaN;
                      const num2 = psi2 !== '' ? parseInt(psi2, 10) : NaN;
                      const isLow1 = !isNaN(num1) && num1 < 500;
                      const isLow2 = !isNaN(num2) && num2 < 500;

                      return (
                        <div className="pt-1.5 border-t border-slate-100 dark:border-white/10 grid grid-cols-2 gap-2" onClick={(e) => e.stopPropagation()}>
                          <div>
                            <input
                              type="number"
                              inputMode="numeric"
                              max="9999"
                              maxLength={4}
                              value={psi1}
                              onChange={(e) => {
                                const val = e.target.value.replace(/[^0-9]/g, '').slice(0, 4);
                                handleUpdateO2(val, psi2);
                              }}
                              placeholder="ถัง 1 (PSI)"
                              className="w-full px-2.5 py-1 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#282A2C] text-xs font-bold text-center tabular-nums text-slate-900 dark:text-[#E3E3E3] outline-none focus:border-blue-500 dark:focus:border-[#A8C7FA]"
                            />
                            {isLow1 && (
                              <span className="text-xs text-rose-500 dark:text-[#F28B82] font-bold block mt-0.5">
                                ต่ำกว่า 500 PSI
                              </span>
                            )}
                          </div>
                          <div>
                            <input
                              type="number"
                              inputMode="numeric"
                              max="9999"
                              maxLength={4}
                              value={psi2}
                              onChange={(e) => {
                                const val = e.target.value.replace(/[^0-9]/g, '').slice(0, 4);
                                handleUpdateO2(psi1, val);
                              }}
                              placeholder="ถัง 2 (PSI)"
                              className="w-full px-2.5 py-1 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#282A2C] text-xs font-bold text-center tabular-nums text-slate-900 dark:text-[#E3E3E3] outline-none focus:border-blue-500 dark:focus:border-[#A8C7FA]"
                            />
                            {isLow2 && (
                              <span className="text-xs text-rose-500 dark:text-[#F28B82] font-bold block mt-0.5">
                                ต่ำกว่า 500 PSI
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })()}

                    {/* Compact Defect note input when marked defective */}
                    {isBad && (
                      <input
                        type="text"
                        onClick={(e) => e.stopPropagation()}
                        value={check?.note && check.note.startsWith('PSI:') ? '' : (check?.note || '')}
                        onChange={(e) => onUpdateNote(item.itemKey, e.target.value)}
                        placeholder="ระบุอาการเสีย หรือปัญหาที่พบ..."
                        className="w-full px-2.5 py-1.5 text-xs rounded-xl bg-rose-50/50 dark:bg-rose-500/10 border border-rose-200/80 dark:border-rose-500/30 outline-none text-rose-800 dark:text-[#F28B82] placeholder:text-rose-400/70 focus:border-rose-400 font-sans"
                      />
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* ➕ Modal เพิ่มรายการอุปกรณ์ใหม่ */}
      {canEditStructure && (
        <EditItemModal
          isOpen={isAddItemModalOpen}
          mode="add"
          type={type}
          onClose={() => setIsAddItemModalOpen(false)}
          groups={groups}
          onSave={handleAddNewItemFromModal}
        />
      )}

      {/* ✏️ Modal แก้ไขรายการอุปกรณ์ */}
      <EditItemModal
        isOpen={isEditModalOpen && Boolean(itemToEdit)}
        mode="edit"
        type={type}
        onClose={() => setIsEditModalOpen(false)}
        item={itemToEdit as any}
        groups={groups}
        onSave={handleSaveEdit}
        onDelete={canDelete ? handleDeleteItemInEdit : undefined}
        canEditStructure={canEditStructure}
      />

      {/* 🛡️ In-UI Bulk Action Confirmation Modal (Replaces native window.confirm) */}
      {pendingBulkAction && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[1050] flex items-center justify-center p-4 bg-black/60 animate-in fade-in"
          onClick={() => !isExecutingBulk && setPendingBulkAction(null)}
        >
          <div
            className="bg-white dark:bg-[#1E1F20] rounded-3xl p-5 sm:p-6 max-w-sm w-full shadow-2xl border border-slate-200 dark:border-white/10 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3">
              <div className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
                pendingBulkAction === 'pass_5_weeks'
                  ? 'bg-blue-50 dark:bg-[#A8C7FA]/15 text-blue-600 dark:text-[#A8C7FA]'
                  : pendingBulkAction === 'reset_bag_22'
                  ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-300'
                  : pendingBulkAction === 'reset_cart_44'
                  ? 'bg-blue-50 dark:bg-[#A8C7FA]/15 text-blue-600 dark:text-[#A8C7FA]'
                  : 'bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-[#F28B82]'
              }`}>
                {pendingBulkAction === 'pass_5_weeks' ? (
                  <CheckCheck size={22} />
                ) : pendingBulkAction === 'reset_bag_22' ? (
                  <RotateCcw size={22} />
                ) : pendingBulkAction === 'reset_cart_44' ? (
                  <Truck size={22} />
                ) : (
                  <AlertTriangle size={22} />
                )}
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-[#E3E3E3]">
                  {pendingBulkAction === 'clear_all'
                    ? `ลบรายการทั้งหมดใน${type === 'bag' ? 'กระเป๋า' : 'รถฉุกเฉิน'}?`
                    : pendingBulkAction === 'clear_checks'
                    ? `ล้างผลตรวจสัปดาห์ที่ ${selectedWeek}?`
                    : pendingBulkAction === 'reset_bag_22'
                    ? 'รีเซ็ตกระเป๋าฉุกเฉิน 22 รายการ?'
                    : pendingBulkAction === 'reset_cart_44'
                    ? 'โหลดข้อมูลมาตรฐานรถฉุกเฉิน (44 รายการ)?'
                    : 'ตรวจผ่านปกติครบ 5 สัปดาห์?'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-[#A3A8AE] mt-0.5">
                  {pendingBulkAction === 'clear_all'
                    ? 'รายการอุปกรณ์ทั้งหมดในหมวดนี้จะถูกลบถาวร ไม่สามารถย้อนกลับได้'
                    : pendingBulkAction === 'clear_checks'
                    ? `ค่าผลการตรวจทั้งหมดในสัปดาห์ที่ ${selectedWeek} จะถูกรีเซ็ตเป็นยังไม่ตรวจ`
                    : pendingBulkAction === 'reset_bag_22'
                    ? 'ลบรายการกระเป๋าฉุกเฉินชุดเก่าที่ซ้ำซ้อนบน Cloud และเขียนทับด้วยชุดมาตรฐาน 22 รายการตรงตามตารางจริง (ไม่กระทบหมวดอื่น)'
                    : pendingBulkAction === 'reset_cart_44'
                    ? 'นำเข้าข้อมูลมาตรฐานรถฉุกเฉินครบทั้ง 44 รายการ พร้อมหมวดหมู่และวันหมดอายุ พ.ศ. ล่าสุดลงฐานข้อมูล Firestore ทันที (ไม่กระทบหมวดอื่น)'
                    : 'ทุกรายการในสัปดาห์ที่ 1-5 จะถูกทำเครื่องหมายว่า "ปกติ"'}
                </p>
              </div>
            </div>

            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                disabled={isExecutingBulk}
                onClick={() => setPendingBulkAction(null)}
                className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#282A2C] dark:hover:bg-[#333537] text-slate-700 dark:text-[#E3E3E3] font-bold text-xs cursor-pointer transition disabled:opacity-50"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={isExecutingBulk}
                onClick={async () => {
                  if (pendingBulkAction === 'reset_bag_22') {
                    if (!onResetBagToStandard22 || isExecutingBulk) return;
                    setIsExecutingBulk(true);
                    try {
                      const res = await onResetBagToStandard22();
                      if (!res.ok) {
                        setActionNotice(res.error || 'ไม่สามารถรีเซ็ตกระเป๋าฉุกเฉินได้');
                      } else {
                        setPendingBulkAction(null);
                      }
                    } finally {
                      setIsExecutingBulk(false);
                    }
                    return;
                  }
                  if (pendingBulkAction === 'reset_cart_44') {
                    if (!onResetCartToStandard44 || isExecutingBulk) return;
                    setIsExecutingBulk(true);
                    try {
                      const res = await onResetCartToStandard44();
                      if (!res.ok) {
                        setActionNotice(res.error || 'ไม่สามารถโหลดข้อมูลมาตรฐานรถฉุกเฉินได้');
                      } else {
                        setActionNotice(
                          res.offlineFallback
                            ? 'โหลดข้อมูลมาตรฐานรถฉุกเฉิน 44 รายการลง Offline Cache ในเครื่องเรียบร้อยแล้ว'
                            : 'โหลดข้อมูลมาตรฐานรถฉุกเฉิน 44 รายการเรียบร้อยแล้ว'
                        );
                        setPendingBulkAction(null);
                      }
                    } finally {
                      setIsExecutingBulk(false);
                    }
                    return;
                  }
                  if (pendingBulkAction === 'clear_all') {
                    onClearAll?.(type);
                  } else if (pendingBulkAction === 'clear_checks') {
                    if (onClearWeekChecks) {
                      onClearWeekChecks(selectedWeek);
                    } else {
                      allItems.forEach((item) => {
                        onToggleCheck(item.itemKey, 'ปกติ', item.name, selectedWeek, true, '');
                      });
                    }
                  } else if (pendingBulkAction === 'pass_5_weeks') {
                    [1, 2, 3, 4, 5].forEach((wk) => {
                      allItems.forEach((item) => {
                        const passVal = getRealTargetCheckValue(item);
                        onToggleCheck(item.itemKey, 'ปกติ', item.name, wk, true, passVal);
                      });
                    });
                  }
                  setPendingBulkAction(null);
                }}
                className={`flex-1 py-2.5 rounded-xl font-bold text-xs cursor-pointer transition active:scale-95 disabled:opacity-60 ${
                  pendingBulkAction === 'pass_5_weeks'
                    ? 'bg-neutral-900 hover:bg-neutral-800 dark:bg-[#282A2C] dark:hover:bg-[#333538] dark:border dark:border-white/15 text-white dark:text-[#E3E3E3]'
                    : pendingBulkAction === 'reset_bag_22'
                    ? 'bg-amber-600 hover:bg-amber-700 text-white'
                    : 'bg-rose-600 hover:bg-rose-700 text-white'
                }`}
              >
                {pendingBulkAction === 'reset_bag_22' && isExecutingBulk
                  ? 'กำลังเขียนข้อมูล 22 รายการ...'
                  : 'ยืนยันดำเนินการ'}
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
        onEdit={contextMenuState ? () => handleOpenEditModal(contextMenuState.item) : undefined}
        onDelete={
          contextMenuState && canDelete && onDeleteItem
            ? () => onDeleteItem(type, contextMenuState.item.id || contextMenuState.item.itemKey)
            : undefined
        }
        canDelete={canDelete}
      />
    </div>
  );
});
