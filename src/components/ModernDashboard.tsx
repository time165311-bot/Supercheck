import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  AlertTriangle,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  ChevronUp,
  Bell,
  Sun,
  Moon,
  Search,
  X,
  Package,
  ShieldAlert,
  Truck,
  Stethoscope,
  ScanLine,
  FileText,
  FileSpreadsheet,
  Menu,
  Megaphone,
  Shield,
  MapPin,
  Clock,
} from 'lucide-react';
import { CheckItemState, DrugItem, EquipmentItem, ExpiryAlertItem, ListConfig, User } from '../types';
import { formatAnyExpDisplayBE } from '../utils/dateUtils';
import {
  ALERTS_UPDATED_EVENT,
  DISMISSED_ALERTS_STORAGE_KEY,
  READ_ALERTS_STORAGE_KEY,
  getDismissedAlertKeys,
  getReadAlertKeys,
  getUnreadExpiryAlerts,
  getVisibleExpiryAlerts,
} from '../utils/alertUtils';
import { categoryCovers } from '../assets/categoryCovers';
import {
  calculateOverallInventoryStats,
  isValidInventoryItem,
} from '../utils/inventoryStats';
import { ROOMS } from '../constants/initialData';
import { useDataContext } from '../context/DataContext';

interface ModernDashboardProps {
  currentUser: User | null;
  drugs: DrugItem[];
  equipment: Record<string, EquipmentItem[]>;
  lists: Record<string, ListConfig>;
  globalChecks: Record<string, Record<string, CheckItemState>>;
  expiryAlerts: ExpiryAlertItem[];
  theme?: 'light' | 'dark';
  onToggleTheme?: () => void;
  onNavigate: (view: 'home' | 'eq_overview' | 'room_check' | 'bag_check' | 'cart_check' | 'users' | 'drug_check') => void;
  activeCategory?: 'equipment' | 'bag' | 'cart' | 'medicine';
  activeCategoryIndex?: number;
  onSelectCategory?: (category: 'equipment' | 'bag' | 'cart' | 'medicine', index?: number) => void;
  onSelectRoom?: (roomId: string) => void;
  onLogout?: () => void;
  onOpenNotifications?: () => void;
  onOpenProfile?: () => void;
  onOpenDrawer?: () => void;
  onOpenMenu?: () => void;
  onOpenReport?: () => void;
  onOpenSheets?: () => void;
  sheetUrl?: string;
  onOpenChannelSelector?: () => void;
  onToggleCheck?: (categoryOrRoomId: string, itemKey: string, result: 'ปกติ' | 'ผิดปกติ', itemName: string) => void;
  onUpdateNote?: (categoryOrRoomId: string, itemKey: string, note: string) => void;
  onZoomImage?: (url: string) => void;
  onOpenBarcodeScan?: () => void;
  overallStats: {
    grandTotal: number;
    grandChecked: number;
    grandNormal: number;
    grandDefective: number;
    completionPct: number;
  };
  canExportSheets?: boolean;
  unreadBadgeCount?: number;
  canAccessAdmin?: boolean;
  onOpenAdminCenter?: () => void;
  isTopHeaderVisible?: boolean;
}

const CATEGORY_ORDER: Array<'medicine' | 'equipment' | 'bag' | 'cart'> = [
  'medicine',
  'equipment',
  'bag',
  'cart',
];
const CATEGORY_COUNT = CATEGORY_ORDER.length;

export const ModernDashboard: React.FC<ModernDashboardProps> = React.memo(({
  currentUser,
  drugs,
  equipment,
  lists,
  globalChecks,
  expiryAlerts,
  theme,
  onToggleTheme,
  onNavigate,
  activeCategory = 'medicine',
  activeCategoryIndex,
  onSelectCategory,
  onSelectRoom,
  onOpenNotifications,
  onOpenProfile,
  onOpenDrawer,
  onOpenMenu,
  onOpenReport,
  onOpenSheets,
  sheetUrl = '',
  onOpenChannelSelector,
  onOpenBarcodeScan,
  overallStats,
  canExportSheets = true,
  unreadBadgeCount,
  canAccessAdmin = false,
  onOpenAdminCenter,
}) => {
  const { activeChannel, wardAppRules } = useDataContext();
  const isDarkMode = theme ? theme === 'dark' : true;
  const [dashSearchTerm, setDashSearchTerm] = useState('');
  const [showAlerts, setShowAlerts] = useState(false);
  const [showAllAlerts, setShowAllAlerts] = useState(false);
  const [coverFallbackMap, setCoverFallbackMap] = useState<Record<string, boolean>>({});
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Press "/" outside inputs to jump straight to dashboard search
  useEffect(() => {
    const handleSlashShortcut = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) return;
      if (!searchInputRef.current) return;
      e.preventDefault();
      searchInputRef.current.focus();
    };
    window.addEventListener('keydown', handleSlashShortcut);
    return () => window.removeEventListener('keydown', handleSlashShortcut);
  }, []);

  // Listen for user profile updates in real-time
  const [, setProfileTrigger] = useState(0);
  useEffect(() => {
    const handleUpdate = () => setProfileTrigger((prev) => prev + 1);
    window.addEventListener('user_profile_updated', handleUpdate);
    window.addEventListener('storage', handleUpdate);
    return () => {
      window.removeEventListener('user_profile_updated', handleUpdate);
      window.removeEventListener('storage', handleUpdate);
    };
  }, []);

  const effectiveDisplayName =
    (currentUser?.displayName || currentUser?.name || '').trim() || 'ผู้ใช้งาน';

  // Helper to map category ID / index to active focus card (0..3)
  const resolvedCategoryIndex = useMemo(() => {
    if (typeof activeCategoryIndex === 'number' && activeCategoryIndex >= 0 && activeCategoryIndex < CATEGORY_COUNT) {
      return activeCategoryIndex;
    }
    const found = CATEGORY_ORDER.indexOf(activeCategory as any);
    return found >= 0 ? found : 2;
  }, [activeCategory, activeCategoryIndex]);

  // 3x cloned track ([cycle0, cycle1, cycle2] = 12 slides) guarantees full viewport buffers on both sides at all times
  const [focusedIndex, setFocusedIndex] = useState<number>(resolvedCategoryIndex);
  const [virtualIndex, setVirtualIndex] = useState<number>(CATEGORY_COUNT + resolvedCategoryIndex);
  const [isTransitionEnabled, setIsTransitionEnabled] = useState<boolean>(true);
  const wrapFallbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setFocusedIndex(resolvedCategoryIndex);
    setVirtualIndex((prev) => {
      const currentNormalized = ((prev % CATEGORY_COUNT) + CATEGORY_COUNT) % CATEGORY_COUNT;
      if (currentNormalized === resolvedCategoryIndex) return prev;
      setIsTransitionEnabled(true);
      return CATEGORY_COUNT + resolvedCategoryIndex;
    });
  }, [resolvedCategoryIndex]);

  const notifyCategory = useCallback(
    (normalized: number) => {
      setFocusedIndex(normalized);
      const catId = CATEGORY_ORDER[normalized];
      if (catId && onSelectCategory) {
        onSelectCategory(catId, normalized);
      }
    },
    [onSelectCategory]
  );

  const normalizeWrapIfNeeded = useCallback((idx: number) => {
    if (idx < CATEGORY_COUNT) {
      setIsTransitionEnabled(false);
      setVirtualIndex(idx + CATEGORY_COUNT);
    } else if (idx >= CATEGORY_COUNT * 2) {
      setIsTransitionEnabled(false);
      setVirtualIndex(idx - CATEGORY_COUNT);
    }
  }, []);

  const stepCarouselBy = useCallback(
    (delta: number) => {
      if (wrapFallbackTimerRef.current) {
        clearTimeout(wrapFallbackTimerRef.current);
        wrapFallbackTimerRef.current = null;
      }
      setIsTransitionEnabled(true);
      setVirtualIndex((prev) => {
        const clampedPrev =
          prev < CATEGORY_COUNT
            ? prev + CATEGORY_COUNT
            : prev >= CATEGORY_COUNT * 2
            ? prev - CATEGORY_COUNT
            : prev;
        const nextVirtual = prev === clampedPrev ? prev + delta : clampedPrev + delta;
        const normalized = ((nextVirtual % CATEGORY_COUNT) + CATEGORY_COUNT) % CATEGORY_COUNT;
        // Defer external callback slightly outside state updater
        queueMicrotask(() => notifyCategory(normalized));
        wrapFallbackTimerRef.current = setTimeout(() => {
          normalizeWrapIfNeeded(nextVirtual);
        }, 360);
        return nextVirtual;
      });
    },
    [notifyCategory, normalizeWrapIfNeeded]
  );

  const goToCategoryIndex = useCallback(
    (nextIdx: number) => {
      const currentNorm = ((virtualIndex % CATEGORY_COUNT) + CATEGORY_COUNT) % CATEGORY_COUNT;
      const delta = nextIdx - currentNorm;
      if (delta === 0) return;
      stepCarouselBy(delta);
    },
    [virtualIndex, stepCarouselBy]
  );

  const handleTrackTransitionEnd = useCallback(() => {
    if (wrapFallbackTimerRef.current) {
      clearTimeout(wrapFallbackTimerRef.current);
      wrapFallbackTimerRef.current = null;
    }
    normalizeWrapIfNeeded(virtualIndex);
  }, [virtualIndex, normalizeWrapIfNeeded]);

  useEffect(() => {
    if (!isTransitionEnabled) {
      let raf2 = 0;
      const raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => setIsTransitionEnabled(true));
      });
      return () => {
        cancelAnimationFrame(raf1);
        cancelAnimationFrame(raf2);
      };
    }
  }, [isTransitionEnabled]);

  useEffect(() => {
    return () => {
      if (wrapFallbackTimerRef.current) clearTimeout(wrapFallbackTimerRef.current);
    };
  }, []);

  // Smooth pointer-captured carousel drag tracking with velocity flick support
  const [dragOffsetPx, setDragOffsetPx] = useState<number>(0);
  const [isDraggingCarousel, setIsDraggingCarousel] = useState<boolean>(false);
  const carouselViewportRef = useRef<HTMLDivElement | null>(null);
  const wheelLockRef = useRef<number>(0);
  const dragSessionRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startTime: number;
    lastDx: number;
    hasDragged: boolean;
  } | null>(null);
  const didSwipeDragRef = useRef<boolean>(false);
  const dragResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const finishDragSession = useCallback(
    (commitSwipe: boolean, pointerId?: number) => {
      const session = dragSessionRef.current;
      dragSessionRef.current = null;
      setIsDraggingCarousel(false);
      setDragOffsetPx(0);

      if (pointerId !== undefined && carouselViewportRef.current) {
        try {
          if (carouselViewportRef.current.hasPointerCapture(pointerId)) {
            carouselViewportRef.current.releasePointerCapture(pointerId);
          }
        } catch {
          // ignore release errors
        }
      }

      if (!session) return;

      if (session.hasDragged) {
        didSwipeDragRef.current = true;
        if (dragResetTimerRef.current) clearTimeout(dragResetTimerRef.current);
        dragResetTimerRef.current = setTimeout(() => {
          didSwipeDragRef.current = false;
        }, 80);

        if (commitSwipe) {
          const elapsed = Math.max(1, Date.now() - session.startTime);
          const velocity = session.lastDx / elapsed; // px per ms
          const shouldAdvanceNext = session.lastDx <= -36 || velocity <= -0.35;
          const shouldAdvancePrev = session.lastDx >= 36 || velocity >= 0.35;
          if (shouldAdvanceNext) {
            goToCategoryIndex(focusedIndex + 1);
          } else if (shouldAdvancePrev) {
            goToCategoryIndex(focusedIndex - 1);
          }
        }
      }
    },
    [focusedIndex, goToCategoryIndex]
  );

  useEffect(() => {
    if (!isDraggingCarousel) return;
    const handleWindowEnd = () => finishDragSession(true);
    window.addEventListener('pointerup', handleWindowEnd);
    window.addEventListener('pointercancel', handleWindowEnd);
    return () => {
      window.removeEventListener('pointerup', handleWindowEnd);
      window.removeEventListener('pointercancel', handleWindowEnd);
    };
  }, [isDraggingCarousel, finishDragSession]);

  useEffect(() => {
    return () => {
      if (dragResetTimerRef.current) clearTimeout(dragResetTimerRef.current);
    };
  }, []);

  const handleCarouselPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    // Never hijack clicks starting on prev/next arrow or pagination dot controls
    if ((e.target as HTMLElement | null)?.closest('[data-carousel-control="true"]')) return;
    didSwipeDragRef.current = false;
    dragSessionRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startTime: Date.now(),
      lastDx: 0,
      hasDragged: false,
    };
  };

  const handleCarouselPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const session = dragSessionRef.current;
    if (!session || session.pointerId !== e.pointerId) return;
    const dx = e.clientX - session.startX;
    const dy = e.clientY - session.startY;

    if (!session.hasDragged) {
      if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 0.9) {
        session.hasDragged = true;
        session.lastDx = dx;
        setIsDraggingCarousel(true);
        setDragOffsetPx(dx);
        // Capture pointer only once an actual horizontal drag begins so normal taps still click the card
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // ignore pointer capture unsupported errors
        }
      } else if (Math.abs(dy) > 14 && Math.abs(dy) > Math.abs(dx) * 1.2) {
        // User is scrolling vertically; cancel horizontal drag tracking
        dragSessionRef.current = null;
      }
    } else {
      session.lastDx = dx;
      setDragOffsetPx(dx);
    }
  };

  const handleCarouselPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    finishDragSession(true, e.pointerId);
  };

  const handleCarouselPointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    finishDragSession(false, e.pointerId);
  };

  const handleCarouselWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const absX = Math.abs(e.deltaX);
    const absY = Math.abs(e.deltaY);
    const horizontalDelta = absX > absY ? e.deltaX : e.shiftKey ? e.deltaY : 0;
    if (Math.abs(horizontalDelta) < 20) return;
    const now = Date.now();
    if (now - wheelLockRef.current < 320) return;
    wheelLockRef.current = now;
    if (horizontalDelta > 0) goToCategoryIndex(focusedIndex + 1);
    else goToCategoryIndex(focusedIndex - 1);
  };

  const handleCategorySelect = (
    targetView: 'home' | 'eq_overview' | 'room_check' | 'bag_check' | 'cart_check' | 'users' | 'drug_check'
  ) => {
    if (onSelectCategory) {
      if (targetView === 'drug_check') onSelectCategory('medicine', 0);
      else if (targetView === 'room_check' || targetView === 'eq_overview') onSelectCategory('equipment', 1);
      else if (targetView === 'bag_check') onSelectCategory('bag', 2);
      else if (targetView === 'cart_check') onSelectCategory('cart', 3);
    }

    onNavigate(targetView);
  };

  const computedStats = useMemo(
    () =>
      calculateOverallInventoryStats({
        drugs: drugs || [],
        equipment: equipment || {},
        lists: lists || {},
        globalChecks: globalChecks || {},
        rooms: ROOMS,
      }),
    [drugs, equipment, lists, globalChecks]
  );

  const stats = overallStats && overallStats.grandTotal === computedStats.grandTotal
    ? overallStats
    : computedStats;

  const { drugsCount, equipmentCount, bagCount, cartCount } = computedStats;
  const totalInventoryCount = computedStats.grandTotal;

  // Per-category readiness breakdown (4 core modules)
  const categoryReadiness = useMemo(() => {
    // 1. Drugs
    let drugTotal = 0;
    let drugReady = 0;
    let drugIssue = 0;
    (drugs || []).forEach((d) => {
      if (!isValidInventoryItem(d)) return;
      drugTotal++;
      if (Number(d.remaining) <= 0) drugIssue++;
      else drugReady++;
    });

    // 2. Room equipment
    let eqTotal = 0;
    let eqReady = 0;
    let eqIssue = 0;
    const seenEq = new Set<string>();
    ROOMS.forEach((r) => {
      if (!r.m) return;
      const roomItems = equipment?.[r.id] || [];
      const roomChecks = globalChecks?.[r.id] || {};
      roomItems.forEach((it, idx) => {
        if (!isValidInventoryItem(it)) return;
        if (it.id) {
          if (seenEq.has(it.id)) return;
          seenEq.add(it.id);
        }
        eqTotal++;
        const itemKey = it.id || `${r.id}_${idx}`;
        const altKey = `${r.n}|${it.name}|${it.code || ''}`;
        const st = roomChecks[itemKey] || roomChecks[altKey];
        if (st?.result === 'ปกติ') eqReady++;
        else if (st?.result === 'ผิดปกติ') eqIssue++;
      });
    });

    // 3 & 4. Emergency bag & Crash cart
    const computeListCat = (catKey: 'bag' | 'cart') => {
      let total = 0;
      let ready = 0;
      let issue = 0;
      const seen = new Set<string>();
      const catChecks = globalChecks?.[catKey] || {};
      const groups = lists?.[catKey]?.groups || {};
      Object.entries(groups).forEach(([gName, arr]) => {
        (arr || []).forEach((it, idx) => {
          if (!isValidInventoryItem(it)) return;
          const itemKey = it.id || `${catKey}_${gName}_${idx}`;
          if (it.id) {
            if (seen.has(it.id)) return;
            seen.add(it.id);
          }
          total++;
          const st = catChecks[itemKey] || catChecks[`${catKey}_${idx}`];
          if (st?.result === 'ปกติ') ready++;
          else if (st?.result === 'ผิดปกติ') issue++;
        });
      });
      return { total, ready, issue };
    };

    const bag = computeListCat('bag');
    const cart = computeListCat('cart');

    return [
      {
        id: 'bag',
        label: 'กระเป๋าฉุกเฉิน',
        total: bag.total,
        ready: bag.ready,
        issue: bag.issue,
        pct: bag.total > 0 ? Math.round((bag.ready / bag.total) * 100) : 0,
        targetView: 'bag_check' as const,
        barColor: 'bg-amber-500 dark:bg-amber-400',
      },
      {
        id: 'cart',
        label: 'รถฉุกเฉิน',
        total: cart.total,
        ready: cart.ready,
        issue: cart.issue,
        pct: cart.total > 0 ? Math.round((cart.ready / cart.total) * 100) : 0,
        targetView: 'cart_check' as const,
        barColor: 'bg-indigo-500 dark:bg-indigo-400',
      },
      {
        id: 'medicine',
        label: 'คลังยาและสารน้ำ',
        total: drugTotal,
        ready: drugReady,
        issue: drugIssue,
        pct: drugTotal > 0 ? Math.round((drugReady / drugTotal) * 100) : 0,
        targetView: 'drug_check' as const,
        barColor: 'bg-emerald-500 dark:bg-[#66C296]',
      },
      {
        id: 'equipment',
        label: 'ครุภัณฑ์ห้องผ่าตัด',
        total: eqTotal,
        ready: eqReady,
        issue: eqIssue,
        pct: eqTotal > 0 ? Math.round((eqReady / eqTotal) * 100) : 0,
        targetView: 'room_check' as const,
        barColor: 'bg-blue-500 dark:bg-[#A8C7FA]',
      },
    ];
  }, [drugs, equipment, lists, globalChecks]);

  // Defective items list (Strictly matched against existing valid inventory items)
  const defectiveItems = useMemo<Array<{
    category: string;
    name: string;
    location: string;
    note?: string;
    targetView: 'eq_overview' | 'bag_check' | 'cart_check' | 'drug_check';
  }>>(() => {
    const list: Array<{
      category: string;
      name: string;
      location: string;
      note?: string;
      targetView: 'eq_overview' | 'bag_check' | 'cart_check' | 'drug_check';
    }> = [];

    // 1. Equipment (validate against actual equipment items in each room)
    Object.entries(equipment || {}).forEach(([roomId, roomItems]) => {
      const checks = (globalChecks && globalChecks[roomId]) || {};
      if (!checks || typeof checks !== 'object' || !Array.isArray(roomItems) || roomItems.length === 0) return;

      roomItems.forEach((eq, idx) => {
        if (!isValidInventoryItem(eq)) return;
        const itemKey = eq.id || `${roomId}_${idx}`;
        const val = checks[itemKey];
        if (val && val.result === 'ผิดปกติ') {
          list.push({
            category: 'ครุภัณฑ์ห้องผ่าตัด',
            name: eq.name,
            location: roomId.toUpperCase(),
            note: val.note,
            targetView: 'eq_overview',
          });
        }
      });
    });

    // 2. Bag & Cart (validate against actual existing items in lists)
    (['bag', 'cart'] as const).forEach((cat) => {
      const checks = (globalChecks && globalChecks[cat]) || {};
      const groups = lists?.[cat]?.groups || {};
      if (!checks || typeof checks !== 'object') return;

      Object.entries(groups).forEach(([groupName, groupItems]) => {
        (groupItems || []).forEach((it, idx) => {
          if (!isValidInventoryItem(it)) return;
          const itemKey = it.id || `${cat}_${groupName}_${idx}`;
          const altKey = `${cat}_${idx}`;
          const val = checks[itemKey] || checks[altKey];
          if (val && val.result === 'ผิดปกติ') {
            list.push({
              category: cat === 'bag' ? 'กระเป๋า Emergency' : 'รถเข็นฉุกเฉิน',
              name: it.name,
              location: groupName || cat,
              note: val.note,
              targetView: cat === 'bag' ? 'bag_check' : 'cart_check',
            });
          }
        });
      });
    });

    // 3. Drugs out of stock
    (drugs || []).forEach((d) => {
      if (isValidInventoryItem(d) && Number(d.remaining) <= 0) {
        list.push({
          category: 'คลังยาและสารน้ำ',
          name: d.name,
          location: 'คลังยา OR',
          note: 'ยาหมดสต็อก (0 หน่วย)',
          targetView: 'drug_check',
        });
      }
    });

    return list;
  }, [equipment, globalChecks, lists, drugs]);

  const syncedDefectiveCount = defectiveItems.length;

  const dashSearchResults = useMemo(() => {
    const q = dashSearchTerm.trim().toLowerCase();
    if (!q) return [];
    const results: Array<{
      name: string;
      subtitle?: string;
      location: string;
      targetView: 'home' | 'eq_overview' | 'room_check' | 'bag_check' | 'cart_check' | 'users' | 'drug_check';
      roomId?: string;
    }> = [];

    const textMatches = (val: unknown): boolean =>
      Boolean(val !== undefined && val !== null && String(val).toLowerCase().includes(q));

    // 1. Drugs & Fluids (search name, spec, note, barcode, TMT/hospital code, lots)
    (drugs || []).forEach((d: any) => {
      if (!isValidInventoryItem(d)) return;
      const matchedLot = Array.isArray(d.lots || d.batches)
        ? (d.lots || d.batches).find((l: any) => textMatches(l?.lotNumber))
        : null;
      const matches =
        textMatches(d.name) ||
        textMatches(d.barcode) ||
        textMatches(d.tmtCode) ||
        textMatches(d.hospitalDrugCode) ||
        textMatches(d.lotNumber) ||
        textMatches(d.spec) ||
        textMatches(d.note) ||
        Boolean(matchedLot);

      if (matches) {
        const metaParts = [
          d.tmtCode ? `TMT: ${d.tmtCode}` : '',
          d.hospitalDrugCode ? `HIS: ${d.hospitalDrugCode}` : '',
          d.barcode ? `Code: ${d.barcode}` : '',
          matchedLot?.lotNumber ? `Lot: ${matchedLot.lotNumber}` : '',
        ].filter(Boolean);
        results.push({
          name: d.name,
          subtitle: metaParts[0] || d.spec || undefined,
          location: 'คลังยา OR',
          targetView: 'drug_check',
        });
      }
    });

    // 2. OR Room Equipment (search name, subItems, subExps labels, code/assetCode, SAP, orderNumber/no, serial, spec, room name)
    Object.entries(equipment || {}).forEach(([roomId, items]) => {
      const roomDef = ROOMS.find((r) => r.id === roomId);
      const roomLabel = roomDef?.n || `ห้องผ่าตัด ${roomId.toUpperCase()}`;
      const roomMatches = textMatches(roomLabel) || textMatches(roomId);

      (items || []).forEach((item) => {
        if (!isValidInventoryItem(item)) return;
        const matchedSubLabel =
          (item.subItems || []).find((s) => textMatches(s)) ||
          (item.subExps || []).find((s) => textMatches(s?.label))?.label;

        const matches =
          textMatches(item.name) ||
          textMatches(item.code) ||
          textMatches(item.assetCode) ||
          textMatches(item.sap) ||
          textMatches(item.sapCode) ||
          textMatches(item.orderNumber) ||
          textMatches(item.no) ||
          textMatches(item.barcode) ||
          textMatches(item.serialNumber) ||
          textMatches(item.brandModel) ||
          textMatches(item.spec) ||
          textMatches(item.location) ||
          roomMatches ||
          Boolean(matchedSubLabel);

        if (matches) {
          const codeHint = item.sap || item.sapCode
            ? `SAP: ${item.sap || item.sapCode}`
            : item.code || item.assetCode
            ? `รหัส: ${item.code || item.assetCode}`
            : item.orderNumber || item.no
            ? `ลำดับที่ ${item.orderNumber || item.no}`
            : '';
          results.push({
            name: item.name,
            subtitle: matchedSubLabel ? `รายการย่อย: ${matchedSubLabel}` : codeHint || undefined,
            location: roomLabel,
            targetView: 'room_check',
            roomId,
          });
        }
      });
    });

    // 3. Emergency Bag & Crash Cart (search name, subItems, subExps labels, code, SAP, groupName, spec)
    (['bag', 'cart'] as const).forEach((typeKey) => {
      const config = lists?.[typeKey];
      if (config && config.groups) {
        Object.entries(config.groups).forEach(([groupName, items]) => {
          (items || []).forEach((it) => {
            if (!isValidInventoryItem(it)) return;
            const matchedSubLabel =
              (it.subItems || []).find((s) => textMatches(s)) ||
              (it.subExps || []).find((s) => textMatches(s?.label))?.label;
            const matches =
              textMatches(it.name) ||
              textMatches(it.code) ||
              textMatches(it.assetCode) ||
              textMatches(it.sap) ||
              textMatches(it.sapCode) ||
              textMatches(it.barcode) ||
              textMatches(it.spec) ||
              textMatches(it.note) ||
              textMatches(groupName) ||
              Boolean(matchedSubLabel);

            if (matches) {
              const codeHint = it.code || it.sap ? `รหัส: ${it.code || it.sap}` : '';
              results.push({
                name: it.name,
                subtitle: matchedSubLabel ? `รายการย่อย: ${matchedSubLabel}` : codeHint || undefined,
                location: `${typeKey === 'bag' ? 'กระเป๋า Emergency' : 'รถเข็นฉุกเฉิน'} (${groupName})`,
                targetView: typeKey === 'bag' ? 'bag_check' : 'cart_check',
              });
            }
          });
        });
      }
    });

    return results.slice(0, 20);
  }, [dashSearchTerm, drugs, equipment, lists]);

  const categories = useMemo(() => [
    {
      id: 'medicine',
      title: 'คลังยา & สารน้ำฉุกเฉิน',
      count: `${drugsCount} รายการ`,
      icon: <Package className="w-4 h-4 text-emerald-400 shrink-0" />,
      bg: categoryCovers.drugs,
      targetView: 'drug_check' as const,
    },
    {
      id: 'equipment',
      title: 'ครุภัณฑ์ห้องผ่าตัด (OR)',
      count: `${equipmentCount} รายการ`,
      icon: <Stethoscope className="w-4 h-4 text-blue-400 shrink-0" />,
      bg: categoryCovers.equipment,
      targetView: 'room_check' as const,
    },
    {
      id: 'bag',
      title: 'กระเป๋าฉุกเฉิน (Emergency Bag)',
      count: `${bagCount} รายการ`,
      icon: <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />,
      bg: categoryCovers.bag,
      targetView: 'bag_check' as const,
    },
    {
      id: 'cart',
      title: 'รถฉุกเฉิน (Crash Cart)',
      count: `${cartCount} รายการ`,
      icon: <Truck className="w-4 h-4 text-indigo-400 shrink-0" />,
      bg: categoryCovers.cart,
      targetView: 'cart_check' as const,
    },
  ], [drugsCount, equipmentCount, bagCount, cartCount]);

  const [dismissedAlertKeys, setDismissedAlertKeys] = useState<string[]>(() =>
    getDismissedAlertKeys()
  );
  const [readAlertKeys, setReadAlertKeys] = useState<string[]>(() => getReadAlertKeys());

  useEffect(() => {
    const syncAlertKeys = () => {
      setDismissedAlertKeys(getDismissedAlertKeys());
      setReadAlertKeys(getReadAlertKeys());
    };
    const handleStorage = (e: StorageEvent) => {
      if (
        !e.key ||
        e.key === DISMISSED_ALERTS_STORAGE_KEY ||
        e.key === READ_ALERTS_STORAGE_KEY
      ) {
        syncAlertKeys();
      }
    };
    window.addEventListener(ALERTS_UPDATED_EVENT, syncAlertKeys);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener(ALERTS_UPDATED_EVENT, syncAlertKeys);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  const visibleExpiryAlerts = useMemo(
    () => getVisibleExpiryAlerts(expiryAlerts || [], dismissedAlertKeys),
    [expiryAlerts, dismissedAlertKeys]
  );

  const unreadExpiryAlerts = useMemo(
    () => getUnreadExpiryAlerts(expiryAlerts || [], dismissedAlertKeys, readAlertKeys),
    [expiryAlerts, dismissedAlertKeys, readAlertKeys]
  );

  const bellBadgeCount =
    typeof unreadBadgeCount === 'number' ? unreadBadgeCount : unreadExpiryAlerts.length;

  const expiryWarningCount = useMemo(
    () => visibleExpiryAlerts.filter((a) => a.status === 'expired' || a.status === 'warning').length,
    [visibleExpiryAlerts]
  );

  const totalAlertCount = defectiveItems.length + expiryWarningCount;

  return (
    <div className="w-full max-w-full overflow-x-clip relative">
      <style>{`
        .home-focus-carousel {
          --carousel-card-w: 84%;
        }
        @media (min-width: 640px) {
          .home-focus-carousel {
            --carousel-card-w: 56%;
          }
        }
        @media (min-width: 1024px) {
          .home-focus-carousel {
            --carousel-card-w: 40%;
          }
        }
        @media (min-width: 1280px) {
          .home-focus-carousel {
            --carousel-card-w: 35%;
          }
        }
        .home-focus-card {
          user-select: none;
          -webkit-user-select: none;
          transition: transform 0.24s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.2s ease, box-shadow 0.2s ease;
        }
        .home-focus-card img {
          -webkit-user-drag: none;
          user-drag: none;
          pointer-events: none;
        }
      `}</style>

      {/* Main Container (Uniform grid gap without double padding or horizontal bleed) */}
      <div className="space-y-5 relative z-10 w-full max-w-[1680px] mx-auto overflow-x-clip lg:grid lg:grid-cols-2 lg:gap-6 xl:gap-8 lg:space-y-0">

        {/* Minimalist Ward Notice Banner (synced from Admin Center App Rules) */}
        {wardAppRules?.noticeEnabled && wardAppRules.noticeText?.trim() && (
          <div
            className={`lg:col-span-2 flex items-center gap-3 px-4 py-2.5 rounded-2xl border text-xs sm:text-sm transition-colors ${
              isDarkMode
                ? 'bg-amber-500/10 border-amber-400/25 text-amber-200'
                : 'bg-amber-50 border-amber-200 text-amber-900'
            }`}
          >
            <Megaphone size={16} className={isDarkMode ? 'text-amber-300 shrink-0' : 'text-amber-600 shrink-0'} />
            <div className="min-w-0 flex-1 leading-snug">
              <span className="font-bold mr-2">ประกาศวอร์ด:</span>
              <span className="font-medium break-words">{wardAppRules.noticeText}</span>
            </div>
          </div>
        )}
        
        {/* 0. Sticky Top Navigation Header */}
        <header
          className={`sticky top-0 z-40 lg:col-span-2 w-full min-w-0 px-4 sm:px-5 py-2.5 rounded-2xl panel-surface-minimal transition-colors duration-150 ${
            isDarkMode ? 'text-[#E3E3E3]' : 'text-slate-900'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-lg sm:text-xl font-extrabold tracking-tight whitespace-nowrap shrink-0">
              <span className={isDarkMode ? 'text-[#A8C7FA]' : 'text-blue-600'}>Anesthesia</span>
              <span className={isDarkMode ? 'text-[#E3E3E3]' : 'text-slate-900'}>Care</span>
            </div>

            <div className="flex items-center justify-end gap-1.5 sm:gap-2 shrink-0">
              {/* Theme Toggle Button */}
              {onToggleTheme && (
                <button
                  type="button"
                  onClick={onToggleTheme}
                  className={`w-9 h-9 rounded-full border transition-colors active:scale-[0.98] cursor-pointer shrink-0 flex items-center justify-center ${
                    isDarkMode
                      ? 'bg-[#282A2C] hover:bg-[#333537] border-white/10 text-amber-300'
                      : 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-700'
                  }`}
                  title={isDarkMode ? 'สลับเป็นโหมดสว่าง' : 'สลับเป็นโหมดมืด'}
                  aria-label={isDarkMode ? 'สลับเป็นโหมดสว่าง' : 'สลับเป็นโหมดมืด'}
                >
                  {isDarkMode ? <Sun size={17} className="pointer-events-none" /> : <Moon size={17} className="pointer-events-none" />}
                </button>
              )}


              {/* Notification Bell */}
              {onOpenNotifications && (
                <button
                  type="button"
                  onClick={onOpenNotifications}
                  className={`relative w-9 h-9 rounded-full border transition-[transform,background-color,border-color,color] duration-150 active:scale-[0.98] cursor-pointer shrink-0 flex items-center justify-center ${
                    isDarkMode
                      ? 'bg-[#282A2C] hover:bg-[#333537] border-white/10 text-[#E3E3E3]'
                      : 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-700'
                  }`}
                  title="การแจ้งเตือน"
                >
                  <Bell size={17} className="pointer-events-none" />
                  {bellBadgeCount > 0 && (
                    <span className="absolute -top-1 -right-1 flex h-4 min-w-4 px-1 items-center justify-center rounded-full bg-rose-500 text-[10px] font-bold text-white shadow-xs pointer-events-none">
                      {bellBadgeCount > 99 ? '99+' : bellBadgeCount}
                    </span>
                  )}
                </button>
              )}

              {/* Direct 1-Click Admin Control Center Button next to Profile */}
              {canAccessAdmin && onOpenAdminCenter && (
                <button
                  type="button"
                  onClick={onOpenAdminCenter}
                  className={`h-9 px-2.5 sm:px-3 rounded-full border font-bold text-xs transition-[transform,background-color,border-color,color] duration-150 active:scale-[0.98] cursor-pointer shrink-0 flex items-center justify-center gap-1.5 whitespace-nowrap ${
                    isDarkMode
                      ? 'bg-zinc-800 hover:bg-zinc-700 border-zinc-700 text-zinc-100'
                      : 'bg-zinc-900 hover:bg-zinc-800 border-zinc-900 text-white'
                  }`}
                  title="เปิดศูนย์ควบคุมหลังบ้าน (Admin Center)"
                  aria-label="ศูนย์ควบคุมหลังบ้าน (Admin)"
                >
                  <Shield size={14} className={isDarkMode ? 'text-zinc-200 shrink-0 pointer-events-none' : 'text-white shrink-0 pointer-events-none'} />
                  <span className="hidden sm:inline pointer-events-none">หลังบ้าน</span>
                </button>
              )}

              {/* User Profile (Circular avatar on mobile/tablet, expanded pill on xl+) */}
              {currentUser && onOpenProfile && (
                <button
                  type="button"
                  onClick={onOpenProfile}
                  className={`w-9 h-9 xl:w-auto xl:h-9 p-0.5 xl:pl-1.5 xl:pr-3 rounded-full border transition-[transform,background-color,border-color,color] duration-150 active:scale-[0.98] cursor-pointer shrink-0 flex items-center justify-center xl:gap-2 ${
                    isDarkMode
                      ? 'bg-[#282A2C] hover:bg-[#333537] border-white/10 text-[#E3E3E3]'
                      : 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-800'
                  }`}
                  title="คลิกเพื่อแก้ไขโปรไฟล์และชื่อผู้ตรวจ"
                >
                  <div className="w-7 h-7 xl:w-6 xl:h-6 rounded-full bg-blue-600 text-white font-black flex items-center justify-center text-[11px] overflow-hidden shrink-0 pointer-events-none">
                    {currentUser.avatar ? (
                      <img src={currentUser.avatar} alt={effectiveDisplayName} decoding="async" className="w-full h-full object-cover" />
                    ) : (
                      effectiveDisplayName ? effectiveDisplayName.charAt(0) : 'U'
                    )}
                  </div>
                  <span className="hidden xl:inline text-sm font-bold truncate max-w-[120px] whitespace-nowrap pointer-events-none">
                    {effectiveDisplayName}
                  </span>
                </button>
              )}

              {/* Menu Drawer Trigger */}
              {(onOpenMenu || onOpenDrawer) && (
                <button
                  type="button"
                  onClick={onOpenMenu || onOpenDrawer}
                  className={`hidden md:flex w-9 h-9 rounded-full border items-center justify-center transition-[transform,background-color,border-color,color] duration-150 active:scale-[0.98] cursor-pointer shrink-0 ${
                    isDarkMode
                      ? 'bg-[#282A2C] hover:bg-[#333537] border-white/10 text-[#E3E3E3]'
                      : 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-700'
                  }`}
                  title="เปิดเมนูระบบและตั้งค่า"
                  aria-label="เปิดเมนูระบบ"
                >
                  <Menu size={18} className="pointer-events-none" />
                </button>
              )}
            </div>
          </div>
        </header>

        {/* 1. Unified Ward Selector */}
        <div
          className={`w-full min-w-0 p-3 sm:p-4 rounded-2xl panel-surface-minimal lg:col-span-2 relative overflow-hidden transition-colors ${
            isDarkMode ? 'text-[#E3E3E3]' : 'text-slate-900'
          }`}
        >
          <div className="relative z-10 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <span className={`text-xs font-bold shrink-0 ${isDarkMode ? 'text-[#8E918F]' : 'text-slate-500'}`}>
                วอร์ด:
              </span>
              <span className={`text-sm lg:text-base font-bold truncate ${isDarkMode ? 'text-[#E3E3E3]' : 'text-slate-900'}`}>
                {activeChannel?.name || 'ห้องวิสัญญี (ANES-MASTER)'}
              </span>
            </div>

            {onOpenChannelSelector && (
              <button
                type="button"
                onClick={onOpenChannelSelector}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors shrink-0 active:opacity-80 cursor-pointer whitespace-nowrap border ${
                  isDarkMode
                    ? 'bg-[#26282B] hover:bg-[#323438] border-white/10 text-[#E3E3E3]'
                    : 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-800'
                }`}
              >
                สลับวอร์ด
              </button>
            )}
          </div>
        </div>

        {/* 2. Search Bar (Minimalist Borderless Surface) */}
        <div className="lg:col-span-2 w-full min-w-0 space-y-2">
          <div className={`w-full rounded-2xl p-3 sm:p-3.5 lg:px-5 lg:h-14 panel-surface-minimal flex items-center justify-between gap-3 transition-colors ${
            isDarkMode ? 'text-[#E3E3E3]' : 'text-slate-800'
          }`}>
            <div className="flex items-center gap-3 flex-1 min-w-0">
              <Search size={19} className={isDarkMode ? 'text-[#A8C7FA] shrink-0' : 'text-blue-500 shrink-0'} />
              <input
                ref={searchInputRef}
                type="text"
                aria-label="ค้นหาอุปกรณ์ ยา กระเป๋าฉุกเฉิน รถฉุกเฉิน"
                value={dashSearchTerm}
                onChange={(e) => setDashSearchTerm(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setDashSearchTerm('');
                  } else if (e.key === 'Enter' && dashSearchResults.length > 0) {
                    const first = dashSearchResults[0];
                    if (first.roomId && onSelectRoom) {
                      onSelectRoom(first.roomId);
                    } else {
                      onNavigate(first.targetView);
                    }
                    setDashSearchTerm('');
                  }
                }}
                placeholder="ค้นหาอุปกรณ์, ยา, กระเป๋าฉุกเฉิน, รถฉุกเฉิน... (กด /)"
                className="search-transparent w-full bg-transparent border-0 outline-none text-xs sm:text-sm lg:text-base font-medium placeholder:text-slate-400 dark:placeholder:text-[#8E918F]"
              />
              {dashSearchTerm && (
                <button
                  type="button"
                  onClick={() => setDashSearchTerm('')}
                  aria-label="ล้างคำค้นหา"
                  className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer p-1 shrink-0"
                >
                  <X size={16} />
                </button>
              )}
            </div>
            <div className="shrink-0">
              <span className={`text-xs lg:text-sm font-bold px-3 lg:px-4 py-1.5 rounded-full tabular-nums whitespace-nowrap ${
                isDarkMode
                  ? 'bg-[#282A2C] text-[#E3E3E3]'
                  : 'bg-slate-100 text-slate-700'
              }`}>
                {totalInventoryCount} รายการ
              </span>
            </div>
          </div>

          {dashSearchTerm.trim() !== '' && (
            <div className={`view-enter p-3.5 rounded-2xl border shadow-sm space-y-2 max-h-64 overflow-y-auto overscroll-contain ${
              isDarkMode ? 'bg-[#1E1F20] border-white/10 text-[#E3E3E3]' : 'bg-white border-slate-200 text-slate-800'
            }`}>
              <div className="flex justify-between items-center text-xs font-bold text-slate-400 px-1 pb-1 border-b border-slate-700/20">
                <span className="tabular-nums">
                  ผลการค้นหา ({dashSearchResults.length} รายการ{dashSearchResults.length >= 20 ? ' · แสดงสูงสุด 20 รายการแรก' : ''})
                </span>
                <button type="button" onClick={() => setDashSearchTerm('')} className="text-xs text-blue-400 hover:underline cursor-pointer">
                  ปิด
                </button>
              </div>
              {dashSearchResults.length === 0 ? (
                <p className="text-xs text-slate-400 py-3 text-center">ไม่พบรายการที่ตรงกับคำค้นหา "{dashSearchTerm}"</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  {dashSearchResults.map((resItem, i) => (
                    <button
                      type="button"
                      key={`sr_${resItem.targetView}_${resItem.name}_${i}`}
                      onClick={() => {
                        if (resItem.roomId && onSelectRoom) {
                          onSelectRoom(resItem.roomId);
                        } else {
                          onNavigate(resItem.targetView);
                        }
                        setDashSearchTerm('');
                      }}
                      className={`p-2.5 rounded-xl border flex items-center justify-between text-xs text-left cursor-pointer hover:border-blue-500 transition-colors active:opacity-80 ${
                        isDarkMode ? 'bg-[#131314] border-white/10 text-[#E3E3E3]' : 'bg-slate-50 border-slate-200 text-slate-800'
                      }`}
                    >
                      <div className="min-w-0 pr-2">
                        <p className="font-bold truncate text-sm">{resItem.name}</p>
                        <p className="text-xs text-slate-500 dark:text-[#A3A8AE] truncate flex items-center gap-1 mt-0.5">
                          <MapPin size={12} className="shrink-0" />
                          <span className="truncate">
                            {resItem.location}
                            {resItem.subtitle ? ` · ${resItem.subtitle}` : ''}
                          </span>
                        </p>
                      </div>
                      <ChevronRight size={14} className="text-blue-500 shrink-0" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* 3. Main Category Cards: Direct 1-Tap Borderless 3D-Tactile Gradient Cards */}
        <div className="space-y-4 lg:col-span-2 relative w-full min-w-0 max-w-full overflow-hidden">
          <div className="flex justify-between items-center px-1 sm:px-2">
            <h2 className={`text-lg sm:text-2xl lg:text-[26px] font-extrabold tracking-tight ${isDarkMode ? 'text-slate-100' : 'text-slate-900'}`}>
              หมวดหมู่ตรวจเช็กหลัก
            </h2>
            <span className={`text-xs font-semibold px-3 py-1 rounded-full shrink-0 ${isDarkMode ? 'bg-[#26282B] text-[#C4C7C5]' : 'bg-slate-100 text-slate-600'}`}>
              4 หมวดหลัก
            </span>
          </div>

          {/* Smooth Pointer-Captured Swipe Carousel */}
          <div
            ref={carouselViewportRef}
            className={`home-focus-carousel relative w-full max-w-full overflow-hidden py-3 sm:py-4 outline-none select-none ${
              isDraggingCarousel ? 'cursor-grabbing' : 'cursor-grab'
            }`}
            style={{ touchAction: 'pan-y' }}
            tabIndex={0}
            aria-label="หมวดหมู่ตรวจเช็กหลัก ลากหรือกดลูกศรเพื่อเลื่อนซ้ายขวา"
            onKeyDown={(e) => {
              if (e.key === 'ArrowLeft') {
                e.preventDefault();
                goToCategoryIndex(focusedIndex - 1);
              } else if (e.key === 'ArrowRight') {
                e.preventDefault();
                goToCategoryIndex(focusedIndex + 1);
              }
            }}
            onWheel={handleCarouselWheel}
            onPointerDown={handleCarouselPointerDown}
            onPointerMove={handleCarouselPointerMove}
            onPointerUp={handleCarouselPointerUp}
            onPointerCancel={handleCarouselPointerCancel}
          >
            <div
              className="flex items-center will-change-transform"
              onTransitionEnd={handleTrackTransitionEnd}
              style={{
                transform: `translate3d(calc(50% - var(--carousel-card-w) * ${virtualIndex + 0.5} + ${dragOffsetPx}px), 0, 0)`,
                transition:
                  isDraggingCarousel || !isTransitionEnabled
                    ? 'none'
                    : 'transform 320ms cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            >
              {[0, 1, 2].flatMap((cycle) =>
                categories.map((item, realIdx) => ({
                  item,
                  realIdx,
                  slideIdx: cycle * CATEGORY_COUNT + realIdx,
                  cloneKey: `c${cycle}-${item.id}`,
                }))
              ).map(({ item, slideIdx, cloneKey }) => {
                const isActive = slideIdx === virtualIndex;
                return (
                  <div
                    key={cloneKey}
                    style={{ width: 'var(--carousel-card-w)' }}
                    className={`shrink-0 px-2 sm:px-3 lg:px-3.5 ${isActive ? 'relative z-20' : 'relative z-10'}`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (didSwipeDragRef.current) return;
                        handleCategorySelect(item.targetView);
                      }}
                      className={`home-focus-card block text-left w-full relative h-72 sm:h-80 md:h-[22rem] lg:h-[23rem] rounded-[2rem] overflow-hidden cursor-pointer active:scale-[0.985] bg-gradient-to-b from-[#27292E] to-[#131417] outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${
                        isActive
                          ? 'scale-100 opacity-100 shadow-[0_22px_45px_-14px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.22)]'
                          : 'scale-[0.91] opacity-70 hover:opacity-95 hover:scale-[0.94] shadow-[0_12px_28px_-12px_rgba(0,0,0,0.4),inset_0_1px_0_rgba(255,255,255,0.12)]'
                      }`}
                    >
                      {!coverFallbackMap[item.id] ? (
                        <img
                          src={item.bg}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          loading="eager"
                          decoding="async"
                          draggable={false}
                          onError={() =>
                            setCoverFallbackMap((prev) =>
                              prev[item.id] ? prev : { ...prev, [item.id]: true }
                            )
                          }
                          className="absolute inset-0 w-full h-full object-cover pointer-events-none select-none"
                        />
                      ) : (
                        <img
                          src={categoryCovers.operatingRoom}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          loading="eager"
                          decoding="async"
                          draggable={false}
                          className="absolute inset-0 w-full h-full object-cover pointer-events-none select-none opacity-85"
                        />
                      )}
                      {/* Multi-stop 3D tactile scrim + subtle top specular bevel (zero grey border) */}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/40 to-white/[0.06] pointer-events-none" />
                      <div className="absolute inset-0 rounded-[2rem] shadow-[inset_0_1px_0_rgba(255,255,255,0.22),inset_0_-1px_0_rgba(0,0,0,0.45)] pointer-events-none" />

                      <div className="absolute inset-0 p-5 sm:p-7 lg:p-8 flex flex-col justify-between z-10 pointer-events-none">
                        <span className="self-start bg-black/55 backdrop-blur-md text-white text-xs sm:text-sm px-3.5 py-1.5 rounded-full font-bold shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] flex items-center gap-2 tabular-nums">
                          {item.icon} {item.count}
                        </span>

                        <div className="flex items-end justify-between gap-3">
                          <h3 className="text-2xl sm:text-3xl lg:text-[32px] font-extrabold text-white leading-tight drop-shadow-sm">
                            {item.title}
                          </h3>
                          <span className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-white/15 backdrop-blur-md text-white flex items-center justify-center shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.24)]">
                            <ChevronRight size={20} />
                          </span>
                        </div>
                      </div>
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Prev / Next Controls visible on both Mobile & Desktop */}
            <button
              type="button"
              data-carousel-control="true"
              onClick={(e) => {
                e.stopPropagation();
                goToCategoryIndex(focusedIndex - 1);
              }}
              aria-label="หมวดหมู่ก่อนหน้า"
              className={`flex absolute left-1.5 sm:left-2 top-1/2 -translate-y-1/2 z-30 w-9 h-9 sm:w-10 sm:h-10 rounded-full items-center justify-center shadow-lg transition-colors cursor-pointer active:scale-95 ${
                isDarkMode
                  ? 'bg-[#1E1F20]/90 hover:bg-[#282A2C] text-white'
                  : 'bg-white/95 hover:bg-white text-slate-800'
              }`}
            >
              <ChevronLeft size={19} className="pointer-events-none" />
            </button>
            <button
              type="button"
              data-carousel-control="true"
              onClick={(e) => {
                e.stopPropagation();
                goToCategoryIndex(focusedIndex + 1);
              }}
              aria-label="หมวดหมู่ถัดไป"
              className={`flex absolute right-1.5 sm:right-2 top-1/2 -translate-y-1/2 z-30 w-9 h-9 sm:w-10 sm:h-10 rounded-full items-center justify-center shadow-lg transition-colors cursor-pointer active:scale-95 ${
                isDarkMode
                  ? 'bg-[#1E1F20]/90 hover:bg-[#282A2C] text-white'
                  : 'bg-white/95 hover:bg-white text-slate-800'
              }`}
            >
              <ChevronRight size={19} className="pointer-events-none" />
            </button>

            {/* Pagination Dots */}
            <div className="flex items-center justify-center gap-2 pt-4">
              {categories.map((cat, idx) => {
                const isActive = idx === focusedIndex;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    data-carousel-control="true"
                    onClick={(e) => {
                      e.stopPropagation();
                      goToCategoryIndex(idx);
                    }}
                    aria-label={`เลือก ${cat.title}`}
                    className={`h-2 rounded-full transition-[width,background-color] duration-200 cursor-pointer ${
                      isActive
                        ? isDarkMode
                          ? 'w-6 bg-white'
                          : 'w-6 bg-slate-900'
                        : isDarkMode
                        ? 'w-2 bg-white/25 hover:bg-white/45'
                        : 'w-2 bg-slate-300 hover:bg-slate-400'
                    }`}
                  />
                );
              })}
            </div>
          </div>
        </div>

        {/* 4. Readiness Statistics */}
        <div
          className={`w-full min-w-0 max-w-full rounded-[2rem] p-5 sm:p-7 panel-surface-minimal space-y-5 lg:col-span-2 overflow-hidden ${
            isDarkMode ? 'text-[#E3E3E3]' : 'text-slate-900'
          }`}
        >
          <div>
            <h2 className="text-base sm:text-lg font-extrabold tracking-tight text-slate-900 dark:text-[#E3E3E3]">
              สถิติความพร้อมประจำวัน
            </h2>
          </div>

          <div className="flex flex-row items-center justify-start gap-4 sm:gap-8 pt-1 overflow-x-clip">
            <div className="relative w-28 h-28 sm:w-36 sm:h-36 shrink-0 flex items-center justify-center">
              <svg className="w-full h-full transform -rotate-90" viewBox="0 0 36 36">
                <circle
                  cx="18" cy="18" r="15.9155"
                  className="text-slate-200 dark:text-[#282A2C]"
                  strokeWidth="3.2"
                  fill="none"
                  stroke="currentColor"
                />
                <circle
                  cx="18" cy="18" r="15.9155"
                  className="text-[#2B6E4E] dark:text-[#66C296]"
                  strokeWidth="3.2"
                  strokeDasharray={`${stats.completionPct}, 100`}
                  strokeLinecap="round"
                  fill="none"
                  stroke="currentColor"
                />
                {syncedDefectiveCount > 0 && stats.grandTotal > 0 && (
                  <circle
                    cx="18" cy="18" r="15.9155"
                    className="text-rose-500"
                    strokeWidth="3.2"
                    strokeDasharray={`${Math.min(100, (syncedDefectiveCount / stats.grandTotal) * 100)}, 100`}
                    strokeDashoffset={-stats.completionPct}
                    strokeLinecap="round"
                    fill="none"
                    stroke="currentColor"
                  />
                )}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-xl sm:text-2xl font-black text-slate-900 dark:text-[#E3E3E3] leading-none tabular-nums">
                  {stats.completionPct}%
                </span>
                <span className="text-[11px] font-bold text-slate-500 dark:text-[#A3A8AE] tracking-tight mt-0.5">ความพร้อม</span>
              </div>
            </div>

            <div className="flex-1 space-y-2 min-w-0">
              <div className={`flex justify-between items-center px-3.5 py-2.5 rounded-2xl transition-colors ${
                isDarkMode
                  ? 'bg-gradient-to-b from-[#232528] to-[#191B1E] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                  : 'bg-gradient-to-b from-[#F5F6F8] to-[#ECEEF2] shadow-[inset_0_1px_0_rgba(255,255,255,0.8)]'
              }`}>
                <span className={`text-xs sm:text-[13px] font-bold shrink-0 ${isDarkMode ? 'text-[#A3A8AE]' : 'text-slate-600'}`}>ทั้งหมด</span>
                <div className="flex items-baseline gap-1.5 shrink-0 tabular-nums">
                  <span className={`text-base sm:text-lg font-black ${isDarkMode ? 'text-[#E3E3E3]' : 'text-slate-900'}`}>{stats.grandTotal}</span>
                  <span className="text-xs text-slate-500 dark:text-[#A3A8AE] font-semibold">รายการ</span>
                </div>
              </div>

              <div className={`flex justify-between items-center px-3.5 py-2.5 rounded-2xl transition-colors ${
                isDarkMode
                  ? 'bg-gradient-to-b from-[#232528] to-[#191B1E] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                  : 'bg-gradient-to-b from-[#F5F6F8] to-[#ECEEF2] shadow-[inset_0_1px_0_rgba(255,255,255,0.8)]'
              }`}>
                <span className={`text-xs sm:text-[13px] font-bold shrink-0 ${isDarkMode ? 'text-[#81C995]' : 'text-[#2B6E4E]'}`}>พร้อมใช้</span>
                <div className="flex items-baseline gap-1.5 shrink-0 tabular-nums">
                  <span className="text-base sm:text-lg font-black text-[#2B6E4E] dark:text-[#81C995]">{stats.grandNormal}</span>
                  <span className="text-xs text-[#2B6E4E]/80 dark:text-[#81C995]/90 font-semibold">รายการ</span>
                </div>
              </div>

              <div className={`flex justify-between items-center px-3.5 py-2.5 rounded-2xl transition-colors ${
                isDarkMode
                  ? 'bg-gradient-to-b from-[#232528] to-[#191B1E] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                  : 'bg-gradient-to-b from-[#F5F6F8] to-[#ECEEF2] shadow-[inset_0_1px_0_rgba(255,255,255,0.8)]'
              }`}>
                <span className={`text-xs sm:text-[13px] font-bold shrink-0 ${isDarkMode ? 'text-[#F28B82]' : 'text-rose-600'}`}>ชำรุด</span>
                <div className="flex items-baseline gap-1.5 shrink-0 tabular-nums">
                  <span className="text-base sm:text-lg font-black text-rose-600 dark:text-[#F28B82]">{syncedDefectiveCount}</span>
                  <span className="text-xs text-rose-500 dark:text-[#F28B82] font-semibold">รายการ</span>
                </div>
              </div>

              <div className={`flex justify-between items-center px-3.5 py-2.5 rounded-2xl transition-colors ${
                isDarkMode
                  ? 'bg-gradient-to-b from-[#232528] to-[#191B1E] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                  : 'bg-gradient-to-b from-[#F5F6F8] to-[#ECEEF2] shadow-[inset_0_1px_0_rgba(255,255,255,0.8)]'
              }`}>
                <span className={`text-xs sm:text-[13px] font-bold shrink-0 ${isDarkMode ? 'text-amber-300' : 'text-amber-600'}`}>รอตรวจ</span>
                <div className="flex items-baseline gap-1.5 shrink-0 tabular-nums">
                  <span className="text-base sm:text-lg font-black text-amber-600 dark:text-amber-300">
                    {Math.max(0, stats.grandTotal - stats.grandNormal - syncedDefectiveCount)}
                  </span>
                  <span className="text-xs text-amber-600 dark:text-amber-300 font-semibold">รายการ</span>
                </div>
              </div>
            </div>
          </div>

          {/* Per-Category Readiness Breakdown (4 Modules) */}
          <div className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-4 border-t ${isDarkMode ? 'border-white/10' : 'border-slate-200/80'}`}>
            {categoryReadiness.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => handleCategorySelect(cat.targetView)}
                className={`text-left p-3.5 rounded-2xl border transition-colors cursor-pointer active:scale-[0.99] space-y-2 ${
                  isDarkMode
                    ? 'bg-[#1A1B1E] hover:bg-[#232528] border-white/[0.08]'
                    : 'bg-slate-50/80 hover:bg-slate-100/90 border-slate-200/70'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-xs font-bold truncate ${isDarkMode ? 'text-[#E3E3E3]' : 'text-slate-800'}`}>
                    {cat.label}
                  </span>
                  <span className={`text-xs font-mono font-bold tabular-nums shrink-0 ${isDarkMode ? 'text-[#C4C7C5]' : 'text-slate-600'}`}>
                    {cat.pct}%
                  </span>
                </div>
                <div className={`w-full h-1.5 rounded-full overflow-hidden ${isDarkMode ? 'bg-white/10' : 'bg-slate-200'}`}>
                  <div
                    className={`h-full rounded-full transition-[width] duration-300 ${cat.issue > 0 ? 'bg-rose-500' : cat.barColor}`}
                    style={{ width: `${cat.pct}%` }}
                  />
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums">
                  <span className={isDarkMode ? 'text-[#A3A8AE]' : 'text-slate-500'}>
                    พร้อมใช้ {cat.ready}/{cat.total}
                  </span>
                  {cat.issue > 0 ? (
                    <span className="font-semibold text-rose-600 dark:text-[#F28B82]">
                      ปัญหา {cat.issue}
                    </span>
                  ) : cat.total > 0 && cat.ready === cat.total ? (
                    <span className="font-semibold text-emerald-600 dark:text-[#81C995]">
                      ครบถ้วน
                    </span>
                  ) : (
                    <span className={isDarkMode ? 'text-[#8E918F]' : 'text-slate-400'}>
                      รอตรวจ {Math.max(0, cat.total - cat.ready - cat.issue)}
                    </span>
                  )}
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* 5. Collapsible Urgent Alerts & Expiry Banner (Collapsed by default for clean viewport) */}
        {totalAlertCount > 0 && (
          <div
            className={`w-full min-w-0 max-w-full rounded-3xl p-4 sm:p-5 panel-surface-minimal lg:col-span-2 overflow-hidden ${
              isDarkMode ? 'text-[#E3E3E3]' : 'text-slate-900'
            }`}
          >
            <button
              type="button"
              onClick={() => setShowAlerts((prev) => !prev)}
              className="w-full flex items-center justify-between gap-3 cursor-pointer active:opacity-80 text-left"
            >
              <div className="flex items-center gap-2 min-w-0">
                <AlertTriangle size={18} className="text-rose-500 dark:text-[#F28B82] shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm sm:text-[15px] font-bold text-rose-600 dark:text-[#F28B82] truncate tabular-nums">
                    พบ {totalAlertCount} รายการต้องเฝ้าระวัง / ชำรุด
                  </p>
                  <p className="text-xs text-slate-500 dark:text-[#A3A8AE] truncate mt-0.5">
                    {defectiveItems.length > 0 ? `ชำรุด/หมดสต็อก ${defectiveItems.length}` : ''}
                    {defectiveItems.length > 0 && expiryWarningCount > 0 ? ' • ' : ''}
                    {expiryWarningCount > 0 ? `ใกล้หมดอายุ/หมดอายุ ${expiryWarningCount}` : ''}
                    {' • แตะเพื่อดูรายละเอียด'}
                  </p>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-xl bg-rose-500/12 text-rose-600 dark:text-[#F28B82] text-xs font-bold flex items-center gap-1 shrink-0 whitespace-nowrap">
                <span>{showAlerts ? 'ซ่อน' : 'ดูรายการ'}</span>
                {showAlerts ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </span>
            </button>

            {showAlerts && (() => {
              const activeExpiries = visibleExpiryAlerts.filter((a) => a.status === 'expired' || a.status === 'warning');
              const shownDefectives = showAllAlerts ? defectiveItems : defectiveItems.slice(0, 6);
              const shownExpiries = showAllAlerts ? activeExpiries : activeExpiries.slice(0, 3);
              const hasMoreAlerts = defectiveItems.length > 6 || activeExpiries.length > 3;

              return (
                <div className="space-y-3 pt-4 mt-3 border-t border-slate-200 dark:border-white/10">
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {shownDefectives.map((item) => (
                      <button
                        type="button"
                        key={`def_${item.targetView}_${item.name}_${item.location}`}
                        onClick={() => onNavigate(item.targetView)}
                        className="p-3 rounded-2xl card-surface-bad flex items-center justify-between gap-3 text-left transition-transform cursor-pointer active:scale-[0.99]"
                      >
                        <div className="min-w-0">
                          <p className="text-[13px] font-bold truncate">{item.name}</p>
                          <p className="text-xs text-slate-500 dark:text-[#A3A8AE] truncate flex items-center gap-1 mt-0.5">
                            <MapPin size={12} className="shrink-0" />
                            <span className="truncate">{item.location} · {item.note || 'พบข้อบกพร่อง'}</span>
                          </p>
                        </div>
                        <ChevronRight size={16} className="text-rose-500 dark:text-[#F28B82] shrink-0" />
                      </button>
                    ))}
                    {shownExpiries.map((alertItem) => (
                      <button
                        type="button"
                        key={`exp_${alertItem.category}_${alertItem.item.id || alertItem.item.name}_${alertItem.subItemLabel || ''}`}
                        onClick={() => {
                          const cat = String(alertItem.category || '').toLowerCase();
                          if (cat === 'bag') onNavigate('bag_check');
                          else if (cat === 'cart') onNavigate('cart_check');
                          else if (cat === 'drug' || cat === 'medicine') onNavigate('drug_check');
                          else onNavigate('room_check');
                        }}
                        className={`p-3 rounded-2xl flex items-center justify-between gap-3 text-left transition-colors cursor-pointer active:scale-[0.99] ${
                          isDarkMode
                            ? 'bg-gradient-to-b from-[#26231B] to-[#1D1B16] text-[#E3E3E3] shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]'
                            : 'bg-gradient-to-b from-[#FFFBF0] to-[#FEF3D6] text-slate-800 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)]'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-[13px] font-bold truncate">
                            {alertItem.item.name}
                            {alertItem.subItemLabel ? ` (${alertItem.subItemLabel})` : ''}
                          </p>
                          <p className="text-xs text-amber-600 dark:text-[#FDD663] truncate tabular-nums flex items-center gap-1 mt-0.5">
                            <Clock size={12} className="shrink-0" />
                            <span className="truncate">
                              EXP: {formatAnyExpDisplayBE(alertItem.expDateStr || alertItem.item.exp) || alertItem.expDateStr || alertItem.item.exp || '-'} · {alertItem.categoryTitle} ({alertItem.groupName})
                            </span>
                          </p>
                        </div>
                        <ChevronRight size={16} className="text-amber-500 shrink-0" />
                      </button>
                    ))}
                  </div>
                  {hasMoreAlerts && (
                    <div className="flex justify-center">
                      <button
                        type="button"
                        onClick={() => setShowAllAlerts((prev) => !prev)}
                        className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                          isDarkMode
                            ? 'bg-[#26282B] text-[#E3E3E3] hover:bg-[#313337]'
                            : 'bg-slate-100 text-slate-800 hover:bg-slate-200'
                        }`}
                      >
                        {showAllAlerts ? 'ย่อรายการ' : `ดูทั้งหมด (${defectiveItems.length + activeExpiries.length} รายการ)`}
                      </button>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        )}
      </div>
    </div>
  );
});
