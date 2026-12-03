import {
  CheckCheck,
  AlertTriangle,
  Search,
  MoreVertical,
  X,
  Plus,
  Check,
  Trash2,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  FileText,
  Pencil,
  QrCode,
  Eraser,
} from 'lucide-react';
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { PaperAuditModal } from './PaperAuditModal';
import { CheckItemState, ListConfig, EquipmentItem } from '../types';
import { EditItemModal } from './EditItemModal';
import { MinimalExpiryDatePicker, formatDisplayDmy } from './MinimalExpiryDatePicker';
import { getWednesdaysInfoForMonth } from '../utils/wednesdayUtils';
import { compressImageForFirestore } from '../utils/helpers';
import { useHistoryLayer } from '../hooks/useNavigationHistory';

import {
  getItemSizes,
  parseSubExps,
  getItemSubItemsInfo,
  extractQuantityNumbers,
  getItemQuantityClassification,
  getRealTargetCheckValue,
  sanitizeItemName,
  sortItemsNaturally,
  matchMedicalItemName,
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
  type: 'bag' | 'cart' | 'ambulance' | string;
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
  onDeleteItem?: (type: 'bag' | 'cart' | 'ambulance' | string, itemKey: string) => void;
  onEditItem?: (item: EquipmentItem) => void;
  weekDates: Record<number, string>;
  onWeekDatesChange: (dates: Record<number, string>) => void;
  onSaveByWeek?: (week: number, weekDates: Record<number, string>) => Promise<void> | void;
  onClearWeekChecks?: (week: number) => void;
  isSavingReport?: boolean;
  onClearAll?: (type: 'bag' | 'cart' | 'ambulance' | string) => void;
  onResetBagToStandard22?: () => Promise<{ ok: boolean; error?: string; deletedCount?: number; writtenCount?: number }>;
  isVisible?: boolean;
  canDelete?: boolean;
  canEditStructure?: boolean;
  focusItemRequest?: {
    category: 'bag' | 'cart' | 'ambulance';
    itemKey?: string;
    itemName: string;
    groupName?: string;
    nonce: number;
  } | null;
  onFocusItemHandled?: () => void;
}

export const EmergencyChecklistView: React.FC<EmergencyChecklistProps> = ({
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
  weekDates,
  onWeekDatesChange,
  onSaveByWeek,
  onClearWeekChecks,
  isSavingReport = false,
  onClearAll,
  onResetBagToStandard22,
  isVisible = true,
  canDelete = true,
  canEditStructure = true,
  focusItemRequest = null,
  onFocusItemHandled,
}) => {
  const [selectedGroup, setSelectedGroup] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isPaperAuditOpen, setIsPaperAuditOpen] = useState<boolean>(false);
  const [expandedMultiItems, setExpandedMultiItems] = useState<Record<string, boolean>>({});
  const [pendingBulkAction, setPendingBulkAction] = useState<null | 'clear_all' | 'clear_checks' | 'pass_5_weeks' | 'reset_bag_22'>(null);
  const [isExecutingBulk, setIsExecutingBulk] = useState<boolean>(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [isOverflowMenuOpen, setIsOverflowMenuOpen] = useState<boolean>(false);
  const [editingExpItemKey, setEditingExpItemKey] = useState<string | null>(null);
  const [openItemMenuKey, setOpenItemMenuKey] = useState<string | null>(null);
  const isSavingLocalRef = useRef<boolean>(false);
  const overflowMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOverflowMenuOpen && !openItemMenuKey) return;
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as HTMLElement | null;
      if (isOverflowMenuOpen && overflowMenuRef.current && !overflowMenuRef.current.contains(target)) {
        setIsOverflowMenuOpen(false);
      }
      if (openItemMenuKey && !target?.closest('[data-item-menu-root="true"]')) {
        setOpenItemMenuKey(null);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOverflowMenuOpen(false);
        setOpenItemMenuKey(null);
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
  }, [isOverflowMenuOpen, openItemMenuKey]);

  useHistoryLayer({
    id: `checklist-paper-audit:${type}`,
    isOpen: isPaperAuditOpen,
    priority: 2,
    onClose: () => setIsPaperAuditOpen(false),
  });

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

  const onWeekDatesChangeRef = useRef(onWeekDatesChange);
  onWeekDatesChangeRef.current = onWeekDatesChange;

  // 🌟 Auto Current Date Detection 100%: Set default to device's today date if not specified
  useEffect(() => {
    const todayStr = getDeviceTodayDateStr();
    let updated = false;
    const newDates = { ...(weekDates || {}) };

    // 1. Ensure current selected week always has today's date if empty
    if (!newDates[selectedWeek] || !newDates[selectedWeek].trim()) {
      newDates[selectedWeek] = todayStr;
      updated = true;
    }

    // 2. Ensure all available weeks in the current month have a valid date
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

  const handleSaveAndPreview = async () => {
    if (!onSaveByWeek || isSavingReport || isSavingLocalRef.current) return;
    isSavingLocalRef.current = true;
    try {
      await onSaveByWeek(selectedWeek, weekDates);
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

  const handleOpenEditModal = (item: EquipmentItem) => {
    setItemToEdit(item);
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
    return Object.keys(listConfig.groups);
  }, [listConfig]);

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
      (groupItems || []).forEach((item, idx) => {
        if (!isValidInventoryItem(item)) return;
        const itemKey = item.id || `${type}_${groupName}_${idx}`;
        if (seenItemKeys.has(itemKey)) return;
        seenItemKeys.add(itemKey);
        itemsList.push({
          itemKey,
          id: item.id || itemKey,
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
    
    // Sort each group and flatten
    Object.keys(groupedByLocation).forEach(groupName => {
      const sortedGroup = sortItemsNaturally(groupedByLocation[groupName]);
      finalItems.push(...sortedGroup);
    });

    return finalItems;
  }, [listConfig, type]);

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
      setItemToEdit(matched as any);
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
      if (selectedGroup === 'all' && !searchQuery.trim() && onClearWeekChecks) {
        onClearWeekChecks(selectedWeek);
      } else {
        filteredItems.forEach((item) => {
          onToggleCheck(item.itemKey, '', item.name, selectedWeek, true, '');
        });
      }
    } else {
      // Mark all items (including sub-items & countable items) as passed with real target quantities
      filteredItems.forEach((item) => {
        const passVal = getRealTargetCheckValue(item);
        onToggleCheck(item.itemKey, 'ปกติ', item.name, selectedWeek, true, passVal);
      });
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

  return (
    <div className="space-y-2.5 font-['TH_Sarabun_New','Sarabun',sans-serif] pb-28 animate-in fade-in duration-200 text-slate-800 dark:text-[#E3E3E3] relative">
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

      {/* Compact 2-Row Header */}
      <div className="w-full z-20 bg-white dark:bg-[#1E1F20] text-slate-900 dark:text-[#E3E3E3] p-2.5 sm:p-3 rounded-2xl border border-slate-200 dark:border-white/10 shadow-xs space-y-2">
        {/* Row 1: Compact Week Capsule (W1-W5) + Date Input + Overflow Menu (⋮) */}
        <div className="flex items-center justify-between gap-2">
          <div
            role="tablist"
            aria-label={title}
            className="inline-flex items-center p-0.5 rounded-xl bg-slate-100 dark:bg-[#131314] border border-slate-200/80 dark:border-white/10 shrink-0"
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
                    ? 'bg-white dark:bg-[#282A2C] text-blue-700 dark:text-[#A8C7FA] shadow-2xs'
                    : 'text-slate-600 dark:text-[#C4C7C5] hover:text-slate-900 dark:hover:text-[#E3E3E3]'
                }`}
              >
                W{wk}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 min-w-0 flex-1 sm:flex-initial justify-end">
            <input
              type="date"
              aria-label={`วันที่ตรวจเช็กสัปดาห์ที่ ${selectedWeek}`}
              value={weekDates?.[selectedWeek] || getDeviceTodayDateStr()}
              onChange={(e) => handleDateChange(selectedWeek, e.target.value)}
              className="h-8 px-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#282A2C] text-xs font-bold text-slate-800 dark:text-[#E3E3E3] focus:border-blue-500 dark:focus:border-[#A8C7FA] outline-none tabular-nums min-w-0 max-w-[148px]"
            />

            <div className="relative shrink-0" ref={overflowMenuRef}>
              <button
                type="button"
                onClick={() => setIsOverflowMenuOpen((prev) => !prev)}
                aria-label="เมนูเพิ่มเติม"
                aria-expanded={isOverflowMenuOpen}
                className="w-8 h-8 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#282A2C] hover:bg-slate-100 dark:hover:bg-[#333537] text-slate-600 dark:text-[#C4C7C5] flex items-center justify-center transition cursor-pointer active:scale-95"
                title="ตัวเลือกเพิ่มเติม"
              >
                <MoreVertical size={16} />
              </button>

              {isOverflowMenuOpen && (
                <div className="absolute right-0 top-9 z-40 w-52 rounded-xl bg-white dark:bg-[#282A2C] border border-slate-200 dark:border-white/15 shadow-lg py-1 text-xs font-bold text-slate-800 dark:text-[#E3E3E3] animate-in fade-in duration-100">
                  {canEditStructure && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsOverflowMenuOpen(false);
                        setNewItemGroup(groups[0] || 'ทั่วไป');
                        setIsAddItemModalOpen(true);
                      }}
                      className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-white/5 text-blue-700 dark:text-[#A8C7FA] cursor-pointer"
                    >
                      <Plus size={14} />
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

                  {type === 'bag' && onResetBagToStandard22 && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsOverflowMenuOpen(false);
                        setPendingBulkAction('reset_bag_22');
                      }}
                      className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-white/5 text-amber-700 dark:text-[#FDD663] cursor-pointer"
                    >
                      <RotateCcw size={14} />
                      <span>รีเซ็ตมาตรฐาน 22 รายการ</span>
                    </button>
                  )}

                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsOverflowMenuOpen(false);
                        setPendingBulkAction('clear_all');
                      }}
                      className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-rose-50 dark:hover:bg-rose-500/15 text-rose-600 dark:text-[#F28B82] border-t border-slate-100 dark:border-white/10 mt-0.5 pt-2 cursor-pointer"
                    >
                      <Trash2 size={14} />
                      <span>ลบทั้งหมด</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Row 2: Compact Progress Counter + Bar & Primary Actions ([ตรวจผ่านทั้งหมด] + [PDF]) */}
        <div className="flex items-center justify-between gap-2.5 pt-2 border-t border-slate-100 dark:border-white/10">
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-bold tabular-nums whitespace-nowrap shrink-0">
              <span className="text-slate-900 dark:text-[#E3E3E3]">
                {normalCount}/{totalCount}
              </span>
              {defectiveCount > 0 && (
                <span className="text-rose-600 dark:text-[#F28B82]">
                  · เสีย {defectiveCount}
                </span>
              )}
            </div>

            <div className="flex-1 h-1.5 rounded-full bg-slate-100 dark:bg-[#282A2C] overflow-hidden min-w-[44px]">
              <div
                className={`h-full rounded-full transition-[width,background-color] duration-300 ease-out ${
                  readinessPct === 100
                    ? 'bg-emerald-500 dark:bg-[#81C995]'
                    : defectiveCount > 0
                    ? 'bg-amber-500 dark:bg-[#FDD663]'
                    : 'bg-blue-600 dark:bg-[#A8C7FA]'
                }`}
                style={{ width: `${readinessPct}%` }}
              />
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleTogglePassAll}
              className={`h-8 px-3 rounded-xl font-bold text-xs transition flex items-center gap-1 cursor-pointer active:scale-95 whitespace-nowrap shrink-0 border ${
                areAllPassed
                  ? 'bg-rose-500/12 hover:bg-rose-500/20 text-rose-700 dark:text-[#F28B82] border-rose-500/25 dark:border-rose-500/35'
                  : 'bg-emerald-500/12 hover:bg-emerald-500/20 text-emerald-700 dark:text-[#81C995] border-emerald-500/25 dark:border-emerald-500/35'
              }`}
              title={areAllPassed ? `ยกเลิกการตรวจทั้งหมด (W${selectedWeek})` : `ตรวจผ่านทั้งหมด (W${selectedWeek})`}
            >
              {areAllPassed ? <X size={13} strokeWidth={2.5} /> : <Check size={13} strokeWidth={2.5} />}
              <span>{areAllPassed ? 'ยกเลิกตรวจ' : 'ตรวจผ่านทั้งหมด'}</span>
            </button>

            <button
              type="button"
              disabled={isSavingReport}
              onClick={handleSaveAndPreview}
              className="h-8 px-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-[#A8C7FA] dark:hover:bg-[#8FB8F8] disabled:opacity-60 disabled:cursor-not-allowed text-white dark:text-[#131314] font-bold text-xs transition flex items-center gap-1 cursor-pointer active:scale-95 whitespace-nowrap shrink-0"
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
      </div>

      {/* Compact Search & Single-Line Group Filter Strip */}
      <div className="space-y-1.5">
        <div className="relative">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-[#8E918F]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ค้นหาชื่ออุปกรณ์, รหัส, ตำแหน่ง..."
            className="w-full h-8.5 pl-8 pr-7 rounded-xl bg-white dark:bg-[#1E1F20] border border-slate-200 dark:border-white/10 text-slate-800 dark:text-[#E3E3E3] text-xs outline-none focus:border-blue-500 dark:focus:border-[#A8C7FA] transition placeholder:text-slate-400 dark:placeholder:text-[#8E918F] font-sans"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-[#E3E3E3] cursor-pointer"
              aria-label="ล้างคำค้นหา"
            >
              <X size={13} />
            </button>
          )}
        </div>

        {groups.length > 1 && (
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar py-0.5">
            <button
              type="button"
              onClick={() => setSelectedGroup('all')}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition cursor-pointer border ${
                selectedGroup === 'all'
                  ? 'bg-blue-50 dark:bg-[#A8C7FA]/15 text-blue-700 dark:text-[#A8C7FA] border-blue-200 dark:border-[#A8C7FA]/35'
                  : 'bg-white dark:bg-[#1E1F20] text-slate-600 dark:text-[#C4C7C5] border-slate-200 dark:border-white/10 hover:bg-slate-50 dark:hover:bg-[#282A2C]'
              }`}
            >
              ทั้งหมด ({allItems.length})
            </button>
            {groups.map((grp) => {
              const grpItems = allItems.filter((i) => i.groupName === grp);
              const grpCount = grpItems.length;
              const grpNormal = grpItems.filter((i) => getItemWeekStatus(i) === 'normal').length;
              const grpChecked = grpItems.filter((i) => getItemWeekStatus(i) !== '').length;
              const isGrpDone = grpCount > 0 && grpNormal >= grpCount;

              return (
                <button
                  key={grp}
                  type="button"
                  onClick={() => setSelectedGroup(grp)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition cursor-pointer flex items-center gap-1 border ${
                    selectedGroup === grp
                      ? 'bg-blue-50 dark:bg-[#A8C7FA]/15 text-blue-700 dark:text-[#A8C7FA] border-blue-200 dark:border-[#A8C7FA]/35'
                      : isGrpDone
                      ? 'bg-emerald-500/12 dark:bg-emerald-500/15 text-emerald-700 dark:text-[#81C995] border-emerald-500/25 dark:border-emerald-500/30'
                      : 'bg-white dark:bg-[#1E1F20] text-slate-600 dark:text-[#C4C7C5] border-slate-200 dark:border-white/10 hover:bg-slate-50 dark:hover:bg-[#282A2C]'
                  }`}
                >
                  <span>{grp}</span>
                  <span className="text-[10px] opacity-75 tabular-nums">
                    {grpChecked}/{grpCount}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Compact Minimal Checklist List */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-2 items-start">
        {filteredItems.length === 0 ? (
          <div className="col-span-full w-full p-6 text-center bg-white dark:bg-[#1E1F20] rounded-xl border border-slate-200 dark:border-white/10 text-slate-500 dark:text-[#8E918F] text-xs md:text-sm">
            ไม่พบรายการอุปกรณ์ตรงตามคำค้นหา
          </div>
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
            const passedSubCount = subStatuses.filter((s, i) => s === String(classification.subQuantities[i] || 1)).length;

            const handleSetCount = (newCount: number) => {
              const safeCount = Math.max(0, newCount);
              const result = safeCount >= targetTotalQty ? 'ปกติ' : 'ผิดปกติ';
              onToggleCheck(item.itemKey, result, item.name, selectedWeek, true, String(safeCount));
            };

            const handleToggleSubItem = (subIdx: number, targetStatus: string) => {
              const nextStatuses = [...subStatuses];
              const subInfo = getItemSubItemsInfo(item);
              const realTarget = String(subInfo.quantities[subIdx] || 1);

              if (nextStatuses[subIdx] === targetStatus) {
                nextStatuses[subIdx] = targetStatus === realTarget ? '0' : realTarget;
              } else {
                nextStatuses[subIdx] = targetStatus;
              }

              const cleaned = nextStatuses.map((s, i) => {
                const subTarget = String(subInfo.quantities[i] || 1);
                return (s === '0' || s === '✗') ? '0' : subTarget;
              });

              const combinedStr = cleaned.join(', ');
              const hasProblem = cleaned.some((s, i) => {
                const subTarget = String(subInfo.quantities[i] || 1);
                return s !== subTarget;
              });
              onToggleCheck(item.itemKey, hasProblem ? 'ผิดปกติ' : 'ปกติ', item.name, selectedWeek, true, combinedStr);
            };

            const handleMasterAllOk = () => {
              const subInfo = getItemSubItemsInfo(item);
              const allOk = subInfo.quantities.map((q) => String(q)).join(', ');
              onToggleCheck(item.itemKey, 'ปกติ', item.name, selectedWeek, true, allOk);
            };

            const handleMasterAllBad = () => {
              const allBad = Array(subItems.length).fill('0').join(', ');
              onToggleCheck(item.itemKey, 'ผิดปกติ', item.name, selectedWeek, true, allBad);
            };

            const isO2Tank =
              (item.name.toLowerCase().includes('o2') ||
                item.name.toLowerCase().includes('oxygen') ||
                item.name.includes('ออกซิเจน')) &&
              (item.name.toLowerCase().includes('tank') || item.name.includes('ถัง'));

            return (
              <div
                key={`${item.itemKey}__${idx}`}
                className={`w-full px-3 py-2 rounded-xl border transition-colors duration-150 space-y-1.5 bg-white dark:bg-[#1E1F20] text-slate-900 dark:text-[#E3E3E3] relative ${
                  isBad && isCountPartial
                    ? 'border-amber-300 dark:border-amber-500/40'
                    : isBad
                    ? 'border-rose-300 dark:border-rose-500/40'
                    : isOk
                    ? 'border-emerald-200 dark:border-emerald-500/30'
                    : 'border-slate-200 dark:border-white/10 hover:border-slate-300 dark:hover:border-white/25'
                }`}
              >
                {/* Compact 1-2 Line Item Row */}
                <div className="flex items-center justify-between gap-2">
                  {/* Left: Index + Name + Code + Tap-to-Edit Inline EXP / Sub-Item Trigger */}
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {item.img && (
                        <button
                          type="button"
                          onClick={() => onZoomImage && onZoomImage(item.img!)}
                          className="w-5 h-5 rounded overflow-hidden border border-slate-200 dark:border-white/10 shrink-0 cursor-pointer hover:opacity-80"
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
                      <h3 className="text-sm font-bold text-slate-900 dark:text-[#E3E3E3] leading-snug truncate">
                        {idx + 1}. {sanitizeItemName(item.name)}
                      </h3>
                      {(item.code || item.no) && (
                        <span className="text-[11px] text-slate-400 dark:text-[#8E918F] font-mono shrink-0 whitespace-nowrap">
                          {item.code || `#${item.no}`}
                        </span>
                      )}
                    </div>

                    {/* Line 2: Tap-to-Edit EXP + Inline Stepper / Sub-item toggle */}
                    <div className="flex items-center gap-2.5 flex-wrap text-[11px] leading-tight">
                      {!hasMultipleSubItems && (
                        isEditingThisExp ? (
                          <div className="flex items-center gap-1 flex-wrap py-0.5">
                            <MinimalExpiryDatePicker
                              value={isIsoDateExp ? cleanExp : ''}
                              onChange={(val) => onUpdateNote(item.itemKey, val ? `EXP:${val}` : 'EXP:-')}
                              onClear={() => {
                                onUpdateNote(item.itemKey, 'EXP:-');
                                setEditingExpItemKey(null);
                              }}
                              compact={true}
                              showQuickPresets={false}
                              placeholder="เลือกวันหมดอายุ"
                              className="min-w-[165px]"
                            />
                            <button
                              type="button"
                              onClick={() => setEditingExpItemKey(null)}
                              className="h-7 px-2 rounded-lg bg-slate-100 dark:bg-[#282A2C] text-slate-700 dark:text-[#E3E3E3] font-bold hover:bg-slate-200 dark:hover:bg-[#333537] cursor-pointer"
                              title="เสร็จสิ้น"
                            >
                              <Check size={12} />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setEditingExpItemKey(item.itemKey)}
                            className={`text-left cursor-pointer hover:underline tabular-nums transition-colors ${
                              hasValidExp
                                ? 'text-rose-600 dark:text-[#F28B82] font-semibold'
                                : 'text-slate-400 dark:text-[#8E918F] hover:text-blue-600 dark:hover:text-[#A8C7FA]'
                            }`}
                            title="แตะเพื่อแก้ไขวันหมดอายุ (EXP)"
                          >
                            {hasValidExp
                              ? `EXP: ${isIsoDateExp ? formatDisplayDmy(cleanExp) : cleanExp}`
                              : '+ EXP'}
                          </button>
                        )
                      )}

                      {isType1 && (
                        <div className="inline-flex items-center gap-1 bg-slate-100 dark:bg-[#282A2C] rounded-lg p-0.5 border border-slate-200/80 dark:border-white/10">
                          <button
                            type="button"
                            disabled={currentCount === 0}
                            onClick={() => handleSetCount(Math.max(0, (currentCount ?? targetTotalQty) - 1))}
                            className="w-5 h-5 rounded bg-white dark:bg-[#1E1F20] disabled:opacity-35 flex items-center justify-center font-bold text-slate-700 dark:text-[#E3E3E3] cursor-pointer"
                            title="ลดจำนวน"
                          >
                            -
                          </button>
                          <span className="px-1.5 tabular-nums font-bold text-[11px]">
                            <span
                              className={
                                isCountOk
                                  ? 'text-emerald-700 dark:text-[#81C995]'
                                  : isCountPartial
                                  ? 'text-amber-600 dark:text-[#FDD663]'
                                  : isCountZero
                                  ? 'text-rose-600 dark:text-[#F28B82]'
                                  : 'text-slate-800 dark:text-[#E3E3E3]'
                              }
                            >
                              {currentCount !== null ? currentCount : '-'}
                            </span>
                            <span className="text-slate-400 dark:text-[#8E918F]">/{targetTotalQty}</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => handleSetCount((currentCount ?? 0) + 1)}
                            className="w-5 h-5 rounded bg-white dark:bg-[#1E1F20] flex items-center justify-center font-bold text-slate-700 dark:text-[#E3E3E3] cursor-pointer"
                            title="เพิ่มจำนวน"
                          >
                            +
                          </button>
                        </div>
                      )}

                      {hasMultipleSubItems && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedMultiItems((prev) => ({
                              ...prev,
                              [item.itemKey]: !prev[item.itemKey],
                            }))
                          }
                          className="inline-flex items-center gap-1 text-slate-500 dark:text-[#C4C7C5] hover:text-blue-600 dark:hover:text-[#A8C7FA] font-semibold cursor-pointer tabular-nums"
                        >
                          <span>รายการย่อย {passedSubCount}/{subItems.length}</span>
                          {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Right: Compact Icon Status Buttons (✓ / ✕) + Overflow (⋮) */}
                  <div className="flex items-center gap-1 shrink-0" data-item-menu-root="true">
                    <button
                      type="button"
                      onClick={() => {
                        if (hasMultipleSubItems) handleMasterAllOk();
                        else if (isType1) handleSetCount(targetTotalQty);
                        else onToggleCheck(item.itemKey, 'ปกติ', item.name, selectedWeek);
                      }}
                      aria-label={`ปกติ: ${item.name}`}
                      title="ปกติ"
                      className={`w-9 h-9 rounded-lg border flex items-center justify-center transition cursor-pointer active:scale-95 ${
                        isOk
                          ? 'bg-emerald-500/15 text-emerald-700 border-emerald-500/35 dark:text-[#81C995] dark:border-emerald-500/40'
                          : 'bg-slate-50 dark:bg-[#282A2C] text-slate-500 dark:text-[#C4C7C5] border-slate-200 dark:border-white/10 hover:text-emerald-700 dark:hover:text-[#81C995] hover:border-emerald-300'
                      }`}
                    >
                      <Check size={15} strokeWidth={2.5} />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (hasMultipleSubItems) handleMasterAllBad();
                        else if (isType1) handleSetCount(0);
                        else onToggleCheck(item.itemKey, 'ผิดปกติ', item.name, selectedWeek);
                      }}
                      aria-label={`มีปัญหา: ${item.name}`}
                      title="มีปัญหา"
                      className={`w-9 h-9 rounded-lg border flex items-center justify-center transition cursor-pointer active:scale-95 ${
                        isBad
                          ? 'bg-rose-500/15 text-rose-700 border-rose-500/35 dark:text-[#F28B82] dark:border-rose-500/40'
                          : 'bg-slate-50 dark:bg-[#282A2C] text-slate-500 dark:text-[#C4C7C5] border-slate-200 dark:border-white/10 hover:text-rose-700 dark:hover:text-[#F28B82] hover:border-rose-300'
                      }`}
                    >
                      <X size={15} strokeWidth={2.5} />
                    </button>

                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setOpenItemMenuKey(isItemMenuOpen ? null : item.itemKey)}
                        aria-label={`ตัวเลือก: ${item.name}`}
                        className="w-8 h-9 rounded-lg hover:bg-slate-100 dark:hover:bg-[#282A2C] text-slate-400 hover:text-slate-700 dark:hover:text-[#E3E3E3] flex items-center justify-center transition cursor-pointer"
                        title="แก้ไข / ลบ"
                      >
                        <MoreVertical size={15} />
                      </button>

                      {isItemMenuOpen && (
                        <div className="absolute right-0 top-10 z-30 w-40 rounded-xl bg-white dark:bg-[#282A2C] border border-slate-200 dark:border-white/15 shadow-lg py-1 text-xs font-bold text-slate-800 dark:text-[#E3E3E3] animate-in fade-in duration-100">
                          <button
                            type="button"
                            onClick={() => {
                              setOpenItemMenuKey(null);
                              handleOpenEditModal(item as any);
                            }}
                            className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer"
                          >
                            <Pencil size={13} />
                            <span>แก้ไขรายละเอียด</span>
                          </button>

                          {!hasMultipleSubItems && (
                            <button
                              type="button"
                              onClick={() => {
                                setOpenItemMenuKey(null);
                                setEditingExpItemKey(item.itemKey);
                              }}
                              className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer"
                            >
                              <FileText size={13} />
                              <span>แก้ไขวันหมดอายุ</span>
                            </button>
                          )}

                          {canDelete && onDeleteItem && (
                            <button
                              type="button"
                              onClick={() => {
                                setOpenItemMenuKey(null);
                                onDeleteItem(type, item.id || item.itemKey);
                              }}
                              className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-rose-50 dark:hover:bg-rose-500/15 text-rose-600 dark:text-[#F28B82] border-t border-slate-100 dark:border-white/10 mt-0.5 pt-1.5 cursor-pointer"
                            >
                              <Trash2 size={13} />
                              <span>ลบรายการ</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Collapsible Sub-Items List */}
                {hasMultipleSubItems && isExpanded && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1.5 border-t border-slate-100 dark:border-white/10">
                    {subItems.map((subLabel, sIdx) => {
                      const subInfo = getItemSubItemsInfo(item);
                      const subTarget = String(subInfo.quantities[sIdx] || 1);
                      const status = subStatuses[sIdx];
                      const isSubOk = status === subTarget;
                      const isSubBad = status === '0' || status === '✗' || (status !== '' && status !== subTarget);
                      const matchedSubExp = (
                        subExps[sIdx]?.date ||
                        subExps.find((s) => s.label?.includes(subLabel))?.date ||
                        ''
                      ).trim();
                      const hasSubExp = Boolean(
                        matchedSubExp &&
                        matchedSubExp !== '-' &&
                        !/^no\s*exp$/i.test(matchedSubExp)
                      );

                      return (
                        <div
                          key={sIdx}
                          className={`px-2.5 py-1.5 rounded-lg border flex items-center justify-between gap-2 bg-slate-50 dark:bg-[#282A2C] ${
                            isSubBad
                              ? 'border-rose-300 dark:border-rose-500/40'
                              : isSubOk
                              ? 'border-emerald-300 dark:border-emerald-500/40'
                              : 'border-slate-200 dark:border-white/10'
                          }`}
                        >
                          <div className="flex items-center gap-1.5 min-w-0 flex-1">
                            <span className="font-bold text-xs text-slate-800 dark:text-[#E3E3E3] truncate" title={subLabel}>
                              {subLabel}
                            </span>
                            {hasSubExp && (
                              <span className="text-[10px] text-rose-600 dark:text-[#F28B82] font-semibold hidden sm:inline truncate">
                                · {matchedSubExp}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                const sInfo = getItemSubItemsInfo(item);
                                handleToggleSubItem(sIdx, String(sInfo.quantities[sIdx] || 1));
                              }}
                              className={`w-7 h-7 rounded-md flex items-center justify-center cursor-pointer transition border ${
                                isSubOk
                                  ? 'bg-emerald-500/15 text-emerald-700 border-emerald-500/30 dark:text-[#81C995]'
                                  : 'bg-white dark:bg-[#1E1F20] border-slate-200 dark:border-white/10 text-slate-500 dark:text-[#C4C7C5]'
                              }`}
                              title={`ปกติ (${subTarget})`}
                            >
                              <Check size={12} strokeWidth={2.5} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleSubItem(sIdx, '0')}
                              className={`w-7 h-7 rounded-md flex items-center justify-center cursor-pointer transition border ${
                                isSubBad
                                  ? 'bg-rose-500/15 text-rose-700 border-rose-500/30 dark:text-[#F28B82]'
                                  : 'bg-white dark:bg-[#1E1F20] border-slate-200 dark:border-white/10 text-slate-500 dark:text-[#C4C7C5]'
                              }`}
                              title="มีปัญหา/ขาด"
                            >
                              <X size={12} strokeWidth={2.5} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* O2 Tank PSI Input (Special handling - 2 distinct tanks) */}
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
                    <div className="pt-1.5 border-t border-slate-100 dark:border-white/10 grid grid-cols-2 gap-2">
                      <div>
                        <input
                          type="number"
                          max="9999"
                          maxLength={4}
                          value={psi1}
                          onChange={(e) => {
                            const val = e.target.value.replace(/[^0-9]/g, '').slice(0, 4);
                            handleUpdateO2(val, psi2);
                          }}
                          placeholder="ถัง 1 (PSI)"
                          className="w-full px-2.5 py-1 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#282A2C] text-xs font-bold text-center text-slate-900 dark:text-[#E3E3E3] outline-none focus:border-blue-500 dark:focus:border-[#A8C7FA]"
                        />
                        {isLow1 && (
                          <span className="text-[10px] text-rose-500 dark:text-[#F28B82] font-bold block mt-0.5">
                            ต่ำกว่า 500 PSI
                          </span>
                        )}
                      </div>
                      <div>
                        <input
                          type="number"
                          max="9999"
                          maxLength={4}
                          value={psi2}
                          onChange={(e) => {
                            const val = e.target.value.replace(/[^0-9]/g, '').slice(0, 4);
                            handleUpdateO2(psi1, val);
                          }}
                          placeholder="ถัง 2 (PSI)"
                          className="w-full px-2.5 py-1 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#282A2C] text-xs font-bold text-center text-slate-900 dark:text-[#E3E3E3] outline-none focus:border-blue-500 dark:focus:border-[#A8C7FA]"
                        />
                        {isLow2 && (
                          <span className="text-[10px] text-rose-500 dark:text-[#F28B82] font-bold block mt-0.5">
                            ต่ำกว่า 500 PSI
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })()}

                {/* Defect note input when marked defective */}
                {isBad && (
                  <input
                    type="text"
                    value={check?.note && check.note.startsWith('PSI:') ? '' : (check?.note || '')}
                    onChange={(e) => onUpdateNote(item.itemKey, e.target.value)}
                    placeholder="ระบุอาการเสีย หรือปัญหาที่พบ..."
                    className="w-full px-2.5 py-1 text-xs rounded-lg bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 outline-none text-rose-900 dark:text-[#F28B82] placeholder:text-rose-400 dark:placeholder:text-rose-300/60 focus:ring-1 focus:ring-rose-300 font-sans"
                  />
                )}
              </div>
            );
          })
        )}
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

      {/* 📋 Modal ตรวจเทียบกระดาษกับระบบเว็บ (Paper Checklist Audit) */}
      <PaperAuditModal
        isOpen={isPaperAuditOpen}
        onClose={() => setIsPaperAuditOpen(false)}
        initialCategory={type}
      />

      {/* 🛡️ In-UI Bulk Action Confirmation Modal (Replaces native window.confirm) */}
      {pendingBulkAction && (
        <div
          className="fixed inset-0 z-[1000] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in"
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
                  : 'bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-[#F28B82]'
              }`}>
                {pendingBulkAction === 'pass_5_weeks' ? (
                  <CheckCheck size={22} />
                ) : pendingBulkAction === 'reset_bag_22' ? (
                  <RotateCcw size={22} />
                ) : (
                  <AlertTriangle size={22} />
                )}
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-[#E3E3E3]">
                  {pendingBulkAction === 'clear_all'
                    ? `ลบรายการทั้งหมดใน${type === 'bag' ? 'กระเป๋า' : type === 'ambulance' ? 'รถพยาบาลฉุกเฉิน' : 'รถฉุกเฉิน'}?`
                    : pendingBulkAction === 'clear_checks'
                    ? `ล้างผลตรวจสัปดาห์ที่ ${selectedWeek}?`
                    : pendingBulkAction === 'reset_bag_22'
                    ? 'รีเซ็ตกระเป๋าฉุกเฉิน 22 รายการ?'
                    : 'ตรวจผ่านปกติครบ 5 สัปดาห์?'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-[#8E918F] mt-0.5">
                  {pendingBulkAction === 'clear_all'
                    ? 'รายการอุปกรณ์ทั้งหมดในหมวดนี้จะถูกลบถาวร ไม่สามารถย้อนกลับได้'
                    : pendingBulkAction === 'clear_checks'
                    ? `ค่าผลการตรวจทั้งหมดในสัปดาห์ที่ ${selectedWeek} จะถูกรีเซ็ตเป็นยังไม่ตรวจ`
                    : pendingBulkAction === 'reset_bag_22'
                    ? 'ลบรายการกระเป๋าฉุกเฉินชุดเก่าที่ซ้ำซ้อนบน Cloud และเขียนทับด้วยชุดมาตรฐาน 22 รายการตรงตามตารางจริง (ไม่กระทบหมวดอื่น)'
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
                className={`flex-1 py-2.5 rounded-xl text-white font-bold text-xs cursor-pointer transition active:scale-95 disabled:opacity-60 ${
                  pendingBulkAction === 'pass_5_weeks'
                    ? 'bg-indigo-600 hover:bg-indigo-700'
                    : pendingBulkAction === 'reset_bag_22'
                    ? 'bg-amber-600 hover:bg-amber-700'
                    : 'bg-rose-600 hover:bg-rose-700'
                }`}
              >
                {pendingBulkAction === 'reset_bag_22' && isExecutingBulk
                  ? 'กำลังเขียนข้อมูล 22 รายการ...'
                  : 'ยืนยันดำเนินการ'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
