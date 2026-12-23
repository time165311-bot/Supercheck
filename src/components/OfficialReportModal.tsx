import React, { useState, useEffect, useLayoutEffect, useMemo, useRef, useCallback } from 'react';
import {
  Printer,
  X,
  FileSpreadsheet,
  Trash2,
  RefreshCw,
  Scaling,
  ChevronDown,
  SlidersHorizontal,
  CheckCircle2,
  Plus,
  Minus,
  Building2,
  BriefcaseMedical,
  ShoppingCart,
  Pill,
  Calendar,
} from 'lucide-react';
import { InspectionHistoryRecord, User, DrugItem } from '../types';
import { INITIAL_DRUGS_DATA } from '../constants/initialDrugs';
import {
  buildReportSyncKey,
  getSubmittedReportRecord,
  sendInspectionToGas,
  syncSubmittedReportsFromCloud,
  SubmittedReportRecord,
} from '../services/api';
import { formatAnyExpDisplayBE } from '../utils/dateUtils';
import {
  DrugInventoryReportPreview,
  generateDrugPrintHtml,
  getDrugCategoryTitle,
  getMonthAndYearThai,
} from './DrugInventoryReportPreview';
import {
  EmergencyChecklistReportPreview,
  formatShortDmy,
  generateEmergencyPrintHtml,
} from './EmergencyChecklistReportPreview';
import { EquipmentReportPreview, generateEquipmentPrintHtml } from './EquipmentReportPreview';
import {
  extractQuantityNumbers,
  formatDrugReportNoteLines,
  formatReadingDisplay,
  getDefaultCriteriaText,
  getItemQuantityClassification,
  getItemReadingConfig,
  getRealTargetCheckValue,
  isO2TankItem,
  sanitizeItemName,
  sortItemsNaturally
} from '../utils/itemUtils';
import { useDataContext } from '../context/DataContext';
import { getWednesdaysInfoForMonth } from '../utils/wednesdayUtils';
import { trimSignatureDataUrl } from '../utils/helpers';

export interface OfficialReportItemRow {
  no?: string | number;
  code?: string;
  sap?: string;
  name: string;
  spec?: string;
  source?: string;
  date?: string;
  qty?: string | number;
  tax?: string | number;
  price?: string | number;
  location?: string;
  res: string; // 'ใช้งานได้' | 'ใช้งานไม่ได้' | 'ไม่พบรายการ'
  note?: string;
  exp?: string;
  group?: string;
  val?: string;
  weekVals?: { [week: number]: string };
  subItemQuantities?: number[];
  subExps?: Array<{ label?: string; exp?: string; qty?: number; hasNoExp?: boolean }>;
  unitText?: string;
  checkType?: 'single' | 'sub_items';
  subItems?: string[];
  readingUnit?: string;
  readingMin?: number;
  readingCount?: number;
  readingDefault?: string;
}

export interface OfficialReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialCategory?: 'eq' | 'bag' | 'cart' | 'drug' | string;
  initialDrugSubCategory?: 'all' | 'monthly' | 'quarterly' | 'adhoc';
  initialDrugStockFilter?: 'all' | 'low' | 'expiring';
  title?: string;
  date?: string;
  inspector?: string;
  items?: OfficialReportItemRow[];
  eqItems?: OfficialReportItemRow[];
  bagItems?: OfficialReportItemRow[];
  cartItems?: OfficialReportItemRow[];
  drugs?: DrugItem[];
  sheetUrl?: string;
  apiUrl?: string;
  historyRecords?: InspectionHistoryRecord[];
  currentUser?: User | null;
  onDeleteHistoryRecord?: (recordId: string, category?: 'eq' | 'bag' | 'cart' | 'drug' | string) => Promise<void> | void;
  onDeleteAllHistoryRecords?: (category: 'eq' | 'bag' | 'cart' | 'drug' | string, recordIds: string[]) => Promise<void> | void;
  initialWeek?: number;
  initialWeekDates?: { [week: number]: string };
  initialRoundId?: string;
}

export function formatThaiDate(dateStr?: string): string {
  if (!dateStr) return '';
  const str = String(dateStr).trim();
  const thaiMonths = [
    'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
    'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'
  ];
  if (thaiMonths.some((m) => str.includes(m))) {
    return str;
  }
  const isoMatch = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    const y = parseInt(isoMatch[1], 10);
    const m = parseInt(isoMatch[2], 10);
    const d = parseInt(isoMatch[3], 10);
    const thaiMonth = thaiMonths[m - 1] || '';
    const thaiYear = y < 2400 ? y + 543 : y;
    return `${d} ${thaiMonth} ${thaiYear}`;
  }
  const dmyMatch = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (dmyMatch) {
    const d = parseInt(dmyMatch[1], 10);
    const m = parseInt(dmyMatch[2], 10);
    const y = parseInt(dmyMatch[3], 10);
    const thaiMonth = thaiMonths[m - 1] || '';
    const thaiYear = y < 2400 ? y + 543 : y;
    return `${d} ${thaiMonth} ${thaiYear}`;
  }
  return str;
}

export function formatAcquiredDate(dateVal?: string | null): string {
  if (!dateVal) return '-';
  const str = String(dateVal).trim();
  if (!str || str === '-' || str === 'null' || str === 'undefined') return '-';

  const thaiMonthsShort = [
    'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.',
    'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'
  ];
  const thaiMonthsFull = [
    'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
    'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'
  ];

  for (let i = 0; i < 12; i++) {
    if (str.includes(thaiMonthsShort[i]) || str.includes(thaiMonthsFull[i])) {
      return str.replace(/\s+/g, ' ');
    }
  }

  // Handle multiple dates "Label: date, Label: date" or "date, date"
  if (str.includes(',') || str.includes(':')) {
    return str.split(',').map(p => {
      const parts = p.split(':');
      if (parts.length === 2) {
        return `${parts[0].trim()}: ${formatAcquiredDate(parts[1].trim())}`;
      }
      // If it's just a comma-separated list of dates
      const trimmed = p.trim();
      if (!trimmed) return '';
      return formatAcquiredDate(trimmed);
    }).filter(Boolean).join(', ');
  }

  const isoMatch = str.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (isoMatch) {
    let y = parseInt(isoMatch[1], 10);
    const m = String(parseInt(isoMatch[2], 10)).padStart(2, '0');
    const d = String(parseInt(isoMatch[3], 10)).padStart(2, '0');
    if (y < 2400) y += 543;
    return `${d}/${m}/${y}`;
  }

  const ymMatch = str.match(/^(\d{4})[-/.](\d{1,2})$/);
  if (ymMatch) {
    let y = parseInt(ymMatch[1], 10);
    const m = String(parseInt(ymMatch[2], 10)).padStart(2, '0');
    if (y < 2400) y += 543;
    return `01/${m}/${y}`;
  }

  const dmyMatch = str.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if (dmyMatch) {
    const d = String(parseInt(dmyMatch[1], 10)).padStart(2, '0');
    const m = String(parseInt(dmyMatch[2], 10)).padStart(2, '0');
    let y = parseInt(dmyMatch[3], 10);
    if (y < 2400) y += 543;
    return `${d}/${m}/${y}`;
  }

  return formatAnyExpDisplayBE(str) || str.replace(/\s+/g, ' ');
}

export function stripEmojis(str?: string): string {
  if (!str) return '';
  return str.replace(/[\u{1F300}-\u{1F9FF}]|[\u{2600}-\u{26FF}]|[\u{2700}-\u{27BF}]|[\u{1F600}-\u{1F64F}]|[\u{1F680}-\u{1F6FF}]/gu, '').trim();
}

export interface SubExpItem {
  label?: string;
  dateStr: string;
  formattedDate: string;
  isRed: boolean;
}

export function parseSubExpItems(
  expVal?: string | null,
  expiryAlertDays: number = 90
): SubExpItem[] {
  if (!expVal) return [];
  const str = String(expVal).trim();
  if (!str || str === '-' || str === 'null' || str === 'undefined') return [];

  const parts = str.includes(',') ? str.split(',') : [str];
  const items: SubExpItem[] = [];

  parts.forEach((part) => {
    const trimmed = part.trim();
    if (!trimmed) return;

    let label = '';
    let datePart = trimmed;

    if (trimmed.includes(':')) {
      const colonIdx = trimmed.indexOf(':');
      label = trimmed.substring(0, colonIdx).trim();
      datePart = trimmed.substring(colonIdx + 1).trim();
    }

    const isNoExp = !datePart || datePart === '-' || datePart.toLowerCase() === 'no exp';
    if (isNoExp) {
      items.push({
        label,
        dateStr: '-',
        formattedDate: '-',
        isRed: false,
      });
      return;
    }

    const formattedDate = formatAcquiredDate(datePart);

    let isRed = false;
    let parsedDate: Date | null = null;

    const isoMatch = datePart.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
    const dmyMatch = datePart.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
    const fmtDmyMatch = formattedDate.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);

    if (isoMatch) {
      let y = parseInt(isoMatch[1], 10);
      const yAD = y > 2400 ? y - 543 : y;
      const m = parseInt(isoMatch[2], 10) - 1;
      const d = parseInt(isoMatch[3], 10);
      parsedDate = new Date(yAD, m, d);
    } else if (dmyMatch) {
      let y = parseInt(dmyMatch[3], 10);
      const yAD = y > 2400 ? y - 543 : y;
      const m = parseInt(dmyMatch[2], 10) - 1;
      const d = parseInt(dmyMatch[1], 10);
      parsedDate = new Date(yAD, m, d);
    } else if (fmtDmyMatch) {
      let y = parseInt(fmtDmyMatch[3], 10);
      const yAD = y > 2400 ? y - 543 : y;
      const m = parseInt(fmtDmyMatch[2], 10) - 1;
      const d = parseInt(fmtDmyMatch[1], 10);
      parsedDate = new Date(yAD, m, d);
    }

    if (parsedDate && !isNaN(parsedDate.getTime())) {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const diffDays = Math.ceil((parsedDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
      const alertThreshold = Number.isFinite(expiryAlertDays) && expiryAlertDays > 0 ? expiryAlertDays : 90;
      if (diffDays <= alertThreshold) {
        isRed = true;
      }
    } else if (trimmed.includes('หมดอายุ')) {
      isRed = true;
    }

    items.push({
      label,
      dateStr: datePart,
      formattedDate: formattedDate || datePart,
      isRed,
    });
  });

  return items;
}

export function isCurrentYearExp(
  expVal?: string | null,
  expiryAlertDays: number = 90
): boolean {
  const items = parseSubExpItems(expVal, expiryAlertDays);
  return items.some((i) => i.isRed);
}

export function cleanQuantityUnit(valStr?: string | number): string {
  if (!valStr && valStr !== 0) return '1';
  let str = String(valStr).trim();
  if (!str || str === '-') return '1';

  // [เงื่อนไขผ่อนปรน]: อนุญาตให้ใส่ "PSI" และรักษารูปแบบตัวเลขคั่นด้วย comma (สำหรับหลายชิ้น)
  const isPsi = /psi/i.test(str);

  if (isPsi) {
    str = str.replace(/[ก-๙]+/g, '').trim();
    return str;
  }

  // Strip all Thai characters and English unit letters (including 'S' so SET/SYR/SIZE do not leak)
  str = str.replace(/[ก-๙a-zA-Z]+/g, '').trim();
  str = str.replace(/[()]/g, '').trim();
  str = str.replace(/\s+/g, ' ').trim();

  if (/^\d+\s+\d+$/.test(str)) {
    str = str.replace(/\s+/g, ', ');
  }
  return str || '1';
}

export const formatStrictCountableNumbers = cleanQuantityUnit;

export function formatRealQuantity(qtyVal?: string | number, nameStr?: string, specStr?: string, expVal?: string, subQuantities?: number[]): string {
  const classification = getItemQuantityClassification({
    name: nameStr || '',
    spec: specStr,
    qty: qtyVal,
    exp: expVal,
    subItemQuantities: subQuantities,
  });

  // Type 1 (homogeneous multiple items e.g. Tape 4 เส้น, Syringe blow cuff 2 อัน, Sterile water 3 ขวด):
  // ALWAYS return single total count string e.g. "4", "2", "3"! NEVER "1, 1, 1, 1" or "1, 1"
  if (classification.isType1) {
    return String(classification.totalQty);
  }

  // Type 2 (distinct sub-items / sizes):
  if (classification.isType2) {
    if (classification.subQuantities && classification.subQuantities.length > 0) {
      return classification.subQuantities.join(', ');
    }
    return classification.subItems.map(() => '1').join(', ');
  }

  if (subQuantities && subQuantities.length > 0) {
    return subQuantities.join(', ');
  }
  const extracted = extractQuantityNumbers(qtyVal, subQuantities);
  if (extracted.length > 1) {
    return extracted.join(', ');
  }
  const strQty = String(qtyVal || '').trim();
  if (strQty.includes(',')) {
    const parts = strQty.split(',').map((p) => p.trim()).filter(Boolean);
    if (parts.length > 1) {
      return parts.map((p) => {
        const cleaned = p.replace(/\D/g, '');
        return cleaned || '1';
      }).join(', ');
    }
  }

  return cleanQuantityUnit(strQty || '1');
}

export const OfficialReportModal: React.FC<OfficialReportModalProps> = ({
  isOpen,
  onClose,
  initialCategory = 'eq',
  initialDrugSubCategory = 'monthly',
  initialDrugStockFilter = 'all',
  title = 'คลินิกงานบริการผู้ป่วยในวิสัญญี',
  date: surveyDate = new Date().toISOString().split('T')[0],
  inspector = '',
  items = [],
  eqItems = [],
  bagItems = [],
  cartItems = [],
  drugs: propDrugs,
  apiUrl = '',
  historyRecords = [],
  currentUser = null,
  onDeleteHistoryRecord,
  onDeleteAllHistoryRecords,
  initialWeek,
  initialWeekDates,
  initialRoundId,
}) => {
  const { activeChannel, wardAppRules } = useDataContext();
  const [isPrinting, setIsPrinting] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<'eq' | 'bag' | 'cart' | 'drug'>('eq');
  const [selectedRoundId, setSelectedRoundId] = useState<string>('current');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'info' | 'error'; message: string } | null>(null);
  const [recordToDelete, setRecordToDelete] = useState<InspectionHistoryRecord | null>(null);
  const [confirmDeleteAllCategory, setConfirmDeleteAllCategory] = useState<'eq' | 'bag' | 'cart' | 'drug' | null>(null);
  const [isDeletingAllHistory, setIsDeletingAllHistory] = useState(false);
  const [isExportingGas, setIsExportingGas] = useState<boolean>(false);
  const [duplicateConfirmRecord, setDuplicateConfirmRecord] = useState<SubmittedReportRecord | null>(null);
  const [cloudSyncedTick, setCloudSyncedTick] = useState<number>(0);
  const [drugSubCategory, setDrugSubCategory] = useState<'all' | 'monthly' | 'quarterly' | 'adhoc'>(initialDrugSubCategory);
  const [drugStockFilter, setDrugStockFilter] = useState<'all' | 'low' | 'expiring'>(initialDrugStockFilter);
  const [drugHeaderNote, setDrugHeaderNote] = useState<string>('');
  const [scale, setScale] = useState<number>(1.0);
  const [fitScale, setFitScale] = useState<number>(1.0);
  const [sheetHeight, setSheetHeight] = useState<number>(1123);

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const scalableContainerRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const zoomPercentRef = useRef<HTMLSpanElement>(null);
  const scaleRef = useRef<number>(1.0);
  const sheetHeightRef = useRef<number>(1123);
  const rafIdRef = useRef<number | null>(null);

  useEffect(() => {
    scaleRef.current = scale;
  }, [scale]);

  useEffect(() => {
    sheetHeightRef.current = sheetHeight;
  }, [sheetHeight]);

  const calculateFitScale = useCallback(() => {
    const viewportWidth =
      scrollContainerRef.current?.clientWidth ||
      (typeof window !== 'undefined' ? window.innerWidth : 794);
    // Exact Fit-to-Screen formula: fitScale = Math.min(1, (viewportWidth - 24) / 794)
    return Math.min(1, Math.max(0.25, Number(((viewportWidth - 24) / 794).toFixed(4))));
  }, []);

  // Direct DOM compositor update during pinch/wheel gestures (60fps zero React re-render lag)
  const applyLiveTransform = useCallback(
    (nextScale: number, nextScroll?: { left: number; top: number }) => {
      scaleRef.current = nextScale;
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
      }
      rafIdRef.current = requestAnimationFrame(() => {
        rafIdRef.current = null;
        const sheetEl = sheetRef.current;
        const boxEl = scalableContainerRef.current;
        const scroller = scrollContainerRef.current;
        const badgeEl = zoomPercentRef.current;
        if (sheetEl) {
          sheetEl.style.transform = `scale(${nextScale})`;
        }
        if (boxEl) {
          boxEl.style.width = `${Math.ceil(794 * nextScale)}px`;
          boxEl.style.height = `${Math.ceil(sheetHeightRef.current * nextScale)}px`;
          boxEl.style.minHeight = `${Math.ceil(sheetHeightRef.current * nextScale)}px`;
        }
        if (badgeEl) {
          badgeEl.textContent = `${Math.round(nextScale * 100)}%`;
        }
        if (scroller && nextScroll) {
          scroller.scrollLeft = Math.max(0, nextScroll.left);
          scroller.scrollTop = Math.max(0, nextScroll.top);
        }
      });
    },
    []
  );

  // Zoom around the center of the viewport smoothly when clicking buttons (- / + / 100%)
  const zoomToScalePreservingCenter = useCallback((targetScale: number) => {
    const scroller = scrollContainerRef.current;
    const prevScale = scaleRef.current || 1;
    scaleRef.current = targetScale;
    setScale(targetScale);

    if (!scroller) return;
    const viewW = scroller.clientWidth;
    const viewH = scroller.clientHeight;
    const pad = 12;
    const prevW = 794 * prevScale;
    const availW = Math.max(1, viewW - pad * 2);
    const prevOffsetX = prevW < availW ? pad + (availW - prevW) / 2 : pad;
    const centerDocX = scroller.scrollLeft + viewW / 2 - prevOffsetX;
    const centerDocY = scroller.scrollTop + viewH / 2 - pad;
    const ratio = targetScale / prevScale;

    requestAnimationFrame(() => {
      if (!scrollContainerRef.current) return;
      const nextW = 794 * targetScale;
      const nextOffsetX = nextW < availW ? pad + (availW - nextW) / 2 : pad;
      scrollContainerRef.current.scrollLeft = Math.max(
        0,
        nextOffsetX + centerDocX * ratio - viewW / 2
      );
      scrollContainerRef.current.scrollTop = Math.max(
        0,
        pad + centerDocY * ratio - viewH / 2
      );
    });
  }, []);

  const handleFitToScreen = useCallback(() => {
    const fit = calculateFitScale();
    setFitScale(fit);
    scaleRef.current = fit;
    setScale(fit);
    requestAnimationFrame(() => {
      if (scrollContainerRef.current) {
        scrollContainerRef.current.scrollLeft = 0;
        scrollContainerRef.current.scrollTop = 0;
      }
    });
  }, [calculateFitScale]);

  const minButtonScale = useMemo(() => Math.min(0.4, fitScale), [fitScale]);

  const handleZoomOut = useCallback(() => {
    const next = Math.max(minButtonScale, Number((scaleRef.current - 0.15).toFixed(2)));
    zoomToScalePreservingCenter(next);
  }, [minButtonScale, zoomToScalePreservingCenter]);

  const handleZoomIn = useCallback(() => {
    const next = Math.min(2.0, Number((scaleRef.current + 0.15).toFixed(2)));
    zoomToScalePreservingCenter(next);
  }, [zoomToScalePreservingCenter]);

  const handleZoom100 = useCallback(() => {
    zoomToScalePreservingCenter(1.0);
  }, [zoomToScalePreservingCenter]);

  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
  const [orientation] = useState<'landscape' | 'portrait'>('landscape');

  const [activeWeek, setActiveWeek] = useState<number>(1);
  const [isBlankForm, setIsBlankForm] = useState<boolean>(false);
  const [weekDates, setWeekDates] = useState<{ [wk: number]: string }>({});
  const [weekItemValues] = useState<{ [itemKey: string]: { [week: number]: string } }>({});

  const [inspectorNameInput, setInspectorNameInput] = useState<string>(
    () => (currentUser?.displayName || currentUser?.name || inspector || '').trim()
  );
  const [inspectorPosInput, setInspectorPosInput] = useState<string>(
    () =>
      (
        (wardAppRules?.defaultInspectorPosition &&
        wardAppRules.defaultInspectorPosition.trim() !== 'พยาบาลวิสัญญี'
          ? wardAppRules.defaultInspectorPosition
          : currentUser?.position) ||
        wardAppRules?.defaultInspectorPosition ||
        'พยาบาลวิสัญญี'
      ).trim()
  );

  // Mouse Drag-to-Scroll (Pan) states & handlers for desktop A4 paper
  const [isMouseDragging, setIsMouseDragging] = useState(false);
  const dragStartRef = useRef({ x: 0, y: 0, scrollLeft: 0, scrollTop: 0 });

  // Measure actual A4 height cleanly whenever content changes while modal is open
  useEffect(() => {
    if (!isOpen || !sheetRef.current) return;
    const updateHeight = () => {
      if (sheetRef.current) {
        const nextH = Math.max(1123, sheetRef.current.offsetHeight || 1123);
        sheetHeightRef.current = nextH;
        setSheetHeight(nextH);
      }
    };
    updateHeight();
    const ro = new ResizeObserver(updateHeight);
    ro.observe(sheetRef.current);
    return () => ro.disconnect();
  }, [isOpen, selectedCategory, drugSubCategory, activeWeek]);

  // Handle window resize / orientation change to recalculate fit scale
  useEffect(() => {
    if (!isOpen) return;
    const handleResize = () => {
      const fit = calculateFitScale();
      setFitScale(fit);
      if (Math.abs(scaleRef.current - fit) < 0.06 || scaleRef.current < fit) {
        scaleRef.current = fit;
        setScale(fit);
      }
    };
    window.addEventListener('resize', handleResize, { passive: true });
    window.addEventListener('orientationchange', handleResize, { passive: true });
    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
    };
  }, [isOpen, calculateFitScale]);

  // Attach 60fps Pinch-to-Zoom (Touch) & Ctrl/Trackpad Pinch (Wheel) whenever modal is open
  useEffect(() => {
    if (!isOpen) return;
    const el = scrollContainerRef.current;
    if (!el) return;

    let touchStartDist = 0;
    let touchStartScale = 1;
    let focalFx = 0.5;
    let focalFy = 0.2;
    let isPinching = false;
    let wheelCommitTimer: ReturnType<typeof setTimeout> | null = null;

    const getMinAllowedScale = () => Math.min(0.4, calculateFitScale());

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        const t0 = e.touches[0];
        const t1 = e.touches[1];
        touchStartDist = Math.hypot(t0.clientX - t1.clientX, t0.clientY - t1.clientY);
        touchStartScale = scaleRef.current;
        isPinching = true;

        const boxRect = scalableContainerRef.current?.getBoundingClientRect();
        const midX = (t0.clientX + t1.clientX) / 2;
        const midY = (t0.clientY + t1.clientY) / 2;
        if (boxRect && boxRect.width > 0 && boxRect.height > 0) {
          focalFx = Math.max(0, Math.min(1, (midX - boxRect.left) / boxRect.width));
          focalFy = Math.max(0, Math.min(1, (midY - boxRect.top) / boxRect.height));
        } else {
          focalFx = 0.5;
          focalFy = 0.2;
        }
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2 && isPinching && touchStartDist > 0) {
        if (e.cancelable) e.preventDefault();
        const t0 = e.touches[0];
        const t1 = e.touches[1];
        const currentDist = Math.hypot(t0.clientX - t1.clientX, t0.clientY - t1.clientY);
        const ratio = currentDist / touchStartDist;
        const minAllowed = getMinAllowedScale();
        const target = Math.min(2.0, Math.max(minAllowed, touchStartScale * ratio));

        const cRect = el.getBoundingClientRect();
        const pad = 12;
        const availW = Math.max(1, el.clientWidth - pad * 2);
        const nextW = 794 * target;
        const nextH = sheetHeightRef.current * target;
        const offsetX = nextW < availW ? pad + (availW - nextW) / 2 : pad;
        const midX = (t0.clientX + t1.clientX) / 2;
        const midY = (t0.clientY + t1.clientY) / 2;

        const nextScrollLeft = offsetX + focalFx * nextW - (midX - cRect.left);
        const nextScrollTop = pad + focalFy * nextH - (midY - cRect.top);

        applyLiveTransform(target, { left: nextScrollLeft, top: nextScrollTop });
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (isPinching && e.touches.length < 2) {
        isPinching = false;
        touchStartDist = 0;
        const committed = Number(scaleRef.current.toFixed(3));
        setScale(committed);
      }
    };

    // Trackpad pinch & Ctrl+Wheel GPU zoom on laptops/desktops
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();

      const minAllowed = getMinAllowedScale();
      const prevScale = scaleRef.current;
      const zoomFactor = Math.exp(-e.deltaY * 0.004);
      const nextScale = Math.min(2.0, Math.max(minAllowed, prevScale * zoomFactor));

      const boxRect = scalableContainerRef.current?.getBoundingClientRect();
      const cRect = el.getBoundingClientRect();
      const pad = 12;
      const availW = Math.max(1, el.clientWidth - pad * 2);

      let nextScroll: { left: number; top: number } | undefined;
      if (boxRect && boxRect.width > 0 && boxRect.height > 0) {
        const fx = (e.clientX - boxRect.left) / boxRect.width;
        const fy = (e.clientY - boxRect.top) / boxRect.height;
        const nextW = 794 * nextScale;
        const nextH = sheetHeightRef.current * nextScale;
        const offsetX = nextW < availW ? pad + (availW - nextW) / 2 : pad;
        nextScroll = {
          left: offsetX + fx * nextW - (e.clientX - cRect.left),
          top: pad + fy * nextH - (e.clientY - cRect.top),
        };
      }

      applyLiveTransform(nextScale, nextScroll);

      if (wheelCommitTimer) clearTimeout(wheelCommitTimer);
      wheelCommitTimer = setTimeout(() => {
        setScale(Number(scaleRef.current.toFixed(3)));
      }, 90);
    };

    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchEnd, { passive: true });
    el.addEventListener('wheel', onWheel, { passive: false });

    return () => {
      if (wheelCommitTimer) clearTimeout(wheelCommitTimer);
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
      el.removeEventListener('wheel', onWheel);
    };
  }, [isOpen, applyLiveTransform, calculateFitScale]);

  // Synchronously calculate Fit-to-Screen before first paint when opening modal (zero flicker)
  useLayoutEffect(() => {
    if (!isOpen) return;
    const fit = calculateFitScale();
    setFitScale(fit);
    scaleRef.current = fit;
    setScale(fit);
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
      scrollContainerRef.current.scrollLeft = 0;
    }
  }, [isOpen, calculateFitScale]);

  useEffect(() => {
    if (isOpen) {
      if (initialCategory) {
        setSelectedCategory(initialCategory as any);
      }
      if (initialDrugSubCategory) {
        setDrugSubCategory(initialDrugSubCategory);
      }
      setDrugStockFilter(initialDrugStockFilter || 'all');
      if (initialWeek !== undefined && initialWeek !== null) {
        setActiveWeek(Number(initialWeek));
      }
      if (initialWeekDates) {
        setWeekDates(initialWeekDates);
      }
      if (initialRoundId) {
        setSelectedRoundId(initialRoundId);
      } else {
        setSelectedRoundId('current');
      }
      setFeedback(null);
      setIsSettingsOpen(false);
      syncSubmittedReportsFromCloud(activeChannel?.id).then(() => {
        setCloudSyncedTick((t) => t + 1);
      });
    }
  }, [initialCategory, initialDrugSubCategory, initialDrugStockFilter, initialWeek, initialWeekDates, initialRoundId, isOpen, activeChannel?.id]);

  const resolvedDrugs: DrugItem[] = useMemo(() => {
    if (Array.isArray(propDrugs)) return propDrugs;
    try {
      const saved = localStorage.getItem('anesthesia_drug_inventory');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore
    }
    return INITIAL_DRUGS_DATA;
  }, [propDrugs, isOpen]);

  const filteredReportDrugs: DrugItem[] = useMemo(() => {
    const alertDays = wardAppRules?.expiryAlertDays || 90;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return resolvedDrugs.filter((d) => {
      if (drugStockFilter === 'low') {
        return Number(d.remaining || 0) <= Number(d.minStock || 0);
      }
      if (drugStockFilter === 'expiring') {
        const expItems = parseSubExpItems(d.expDate || d.exp, alertDays);
        if (expItems.some((i) => i.isRed)) return true;
        if (Array.isArray(d.lots)) {
          return d.lots.some((l) => parseSubExpItems(l.expiryDate, alertDays).some((i) => i.isRed));
        }
        return false;
      }
      return true;
    });
  }, [resolvedDrugs, drugStockFilter, wardAppRules?.expiryAlertDays]);

  const drugReportItems: OfficialReportItemRow[] = useMemo(() => {
    return filteredReportDrugs.map((d, idx) => {
      const catLabel =
        d.category === 'monthly'
          ? 'คลังเดือน'
          : d.category === 'quarterly'
          ? 'เบิก 3 เดือน'
          : 'เบิกเป็นครั้งๆ';

      const isNormal = Number(d.remaining || 0) >= Number(d.minStock || 0);

      return {
        no: idx + 1,
        code: d.id,
        sap: '-',
        name: d.name,
        spec: `หมวด: ${catLabel} | ยอดต่ำสุด: ${d.minStock ?? '-'}`,
        source: 'คลังยาและสารน้ำวิสัญญี',
        date: d.receivedDate || '-',
        qty: d.remaining !== undefined ? String(d.remaining) : '1',
        tax: '7',
        price: '-',
        location: `คลังยา (${catLabel})`,
        res: isNormal ? 'ใช้งานได้' : 'ใช้งานไม่ได้',
        note: [d.expDate ? `Exp: ${d.expDate}` : '', d.note ? d.note : ''].filter(Boolean).join(' | '),
      };
    });
  }, [filteredReportDrugs]);

  const [showRoundDropdown, setShowRoundDropdown] = useState<boolean>(false);

  const filteredHistoryRecords = useMemo(() => {
    if (!historyRecords || !Array.isArray(historyRecords)) return [];
    const seenIds = new Set<string>();
    return historyRecords.filter((r) => {
      if (!r || !r.id || seenIds.has(r.id)) return false;
      seenIds.add(r.id);
      const t = String(r.type || '').toLowerCase();
      if (selectedCategory === 'eq') return !t || t === 'eq' || t === 'equipment' || t.includes('ครุภัณฑ์');
      if (selectedCategory === 'bag') return t === 'bag' || t.includes('กระเป๋า');
      if (selectedCategory === 'cart') return t === 'cart' || t.includes('รถ');
      if (selectedCategory === 'drug') return t === 'drug' || t === 'drugs' || t.includes('ยา');
      return true;
    });
  }, [historyRecords, selectedCategory]);

  const selectedRecord = useMemo(
    () => filteredHistoryRecords.find((r) => r.id === selectedRoundId),
    [filteredHistoryRecords, selectedRoundId]
  );

  useEffect(() => {
    if (isOpen) {
      const nextName = (currentUser?.displayName || currentUser?.name || inspector || '').trim();
      const adminDefaultPos = (wardAppRules?.defaultInspectorPosition || '').trim();
      const userPos = (currentUser?.position || '').trim();
      const nextPos = (
        adminDefaultPos && (adminDefaultPos !== 'พยาบาลวิสัญญี' || !userPos || userPos === 'พยาบาลวิสัญญี')
          ? adminDefaultPos
          : userPos || 'พยาบาลวิสัญญี'
      ).trim();
      if (nextName) setInspectorNameInput(nextName);
      if (nextPos) setInspectorPosInput(nextPos);
    }
  }, [
    isOpen,
    currentUser?.displayName,
    currentUser?.name,
    currentUser?.position,
    inspector,
    wardAppRules?.defaultInspectorPosition,
  ]);

  const handleInspectorNameChange = (val: string) => {
    setInspectorNameInput(val);
  };

  const handleInspectorPosChange = (val: string) => {
    setInspectorPosInput(val);
  };

  const activeUserName = useMemo(() => {
    return (inspectorNameInput || currentUser?.displayName || currentUser?.name || inspector || 'ผู้ใช้งาน').trim();
  }, [inspectorNameInput, currentUser, inspector]);

  const { activeItems, displayTitle, displayDate, displayInspector } = useMemo(() => {
    const sanitizeCategoryRows = (rows: OfficialReportItemRow[], cat: 'bag' | 'cart') => {
      return (rows || []).filter((r) => {
        const locLower = String(r.location || '').toLowerCase();
        const codeUpper = String(r.code || '').toUpperCase();
        if (codeUpper.startsWith('DRUG-') || codeUpper.startsWith('EQ-')) return false;
        if (locLower.startsWith('or ') || locLower.includes('คลังยา')) return false;
        if (cat === 'bag' && locLower.includes('รถฉุกเฉิน')) return false;
        return true;
      });
    };

    if (selectedRecord) {
      const recRows = selectedRecord.rows || [];
      return {
        activeItems:
          selectedCategory === 'bag' || selectedCategory === 'cart'
            ? sanitizeCategoryRows(recRows, selectedCategory)
            : recRows,
        displayTitle: selectedRecord.title || title,
        displayDate: selectedRecord.date || surveyDate,
        displayInspector: selectedRecord.who || activeUserName,
      };
    }
    if (selectedCategory === 'eq') {
      return {
        activeItems: eqItems.length > 0 ? eqItems : items,
        displayTitle: 'คลินิกงานบริการผู้ป่วยในวิสัญญี',
        displayDate: surveyDate,
        displayInspector: activeUserName,
      };
    }
    if (selectedCategory === 'bag') {
      return {
        activeItems: sanitizeCategoryRows(bagItems, 'bag'),
        displayTitle: 'แบบฟอร์มตรวจสอบความพร้อม กระเป๋า Emergency',
        displayDate: surveyDate,
        displayInspector: activeUserName,
      };
    }
    if (selectedCategory === 'cart') {
      return {
        activeItems: sanitizeCategoryRows(cartItems, 'cart'),
        displayTitle: 'แบบฟอร์มตรวจสอบความพร้อม รถ Emergency',
        displayDate: surveyDate,
        displayInspector: activeUserName,
      };
    }
    return {
      activeItems: drugReportItems,
      displayTitle: 'แบบฟอร์มตรวจสอบและเบิกจ่ายคลังยาและสารน้ำ',
      displayDate: surveyDate,
      displayInspector: activeUserName,
    };
  }, [selectedRecord, selectedCategory, eqItems, bagItems, cartItems, items, drugReportItems, title, surveyDate, activeUserName]);

  const memoizedWeekItemValues = useMemo(() => {
    if (selectedCategory !== 'bag' && selectedCategory !== 'cart') return {};
    if (selectedRecord) {
      return activeItems.reduce((acc, it) => {
        if (it.name) {
          acc[`${it.name}|${it.code || ''}`] = it.weekVals || {};
        }
        return acc;
      }, {} as { [itemKey: string]: { [week: number]: string } });
    }
    return activeItems.reduce((acc, it) => {
      if (it.name) {
        const realVal = formatRealQuantity(it.qty, it.name, it.spec, it.exp, it.subItemQuantities);
        const targetVal = getRealTargetCheckValue(it as any);
        acc[`${it.name}|${it.code || ''}`] =
          it.weekVals !== undefined
            ? it.weekVals
            : { [activeWeek]: it.res === 'ใช้งานได้' ? (realVal || targetVal) : (it.res === 'ใช้งานไม่ได้' ? '0' : '') };
      }
      return acc;
    }, {} as { [itemKey: string]: { [week: number]: string } });
  }, [selectedCategory, selectedRecord, activeItems, activeWeek]);

  const resolvedPreviewUser = useMemo(() => {
    return currentUser
      ? { ...currentUser, name: activeUserName, position: inspectorPosInput }
      : ({ name: activeUserName, position: inspectorPosInput } as any);
  }, [currentUser, activeUserName, inspectorPosInput]);

  const cleanClinicName = useMemo(() => {
    const customHospital = (wardAppRules?.hospitalName || '').trim();
    if (customHospital && customHospital !== 'คลินิกงานบริการผู้ป่วยในวิสัญญี') {
      return customHospital;
    }
    if (activeChannel && !activeChannel.isDefault) {
      return activeChannel.name.includes('(')
        ? `คลินิกวิสัญญี · ${activeChannel.name}`
        : `คลินิกวิสัญญี (${activeChannel.name})`;
    }
    const raw = String(displayTitle || customHospital || 'คลินิกงานบริการผู้ป่วยในวิสัญญี')
      .replace(/\s*\(ภาพรวมทุกห้อง\)/g, '')
      .replace(/^แบบฟอร์มตรวจสอบ.*$/g, '')
      .trim();
    if (!raw || raw.includes('แบบฟอร์ม') || raw.includes('คลินิกงานบริการ') || selectedCategory === 'eq' || selectedCategory === 'bag' || selectedCategory === 'cart') {
      return customHospital || 'คลินิกงานบริการผู้ป่วยในวิสัญญี';
    }
    return raw;
  }, [displayTitle, selectedCategory, activeChannel, wardAppRules?.hospitalName]);

  const mainDocHeading = useMemo(() => {
    let monthVal = '';
    let yearVal = '';
    
    if (isBlankForm && (selectedCategory === 'bag' || selectedCategory === 'cart')) {
      monthVal = '....................................................';
      yearVal = '............';
    } else {
      const res = getMonthAndYearThai(displayDate);
      monthVal = res.month;
      yearVal = res.year;
    }
    
    const chanTag =
      activeChannel && !activeChannel.isDefault
        ? activeChannel.name.includes('(')
          ? ` · ${activeChannel.name}`
          : ` (${activeChannel.name})`
        : '';
    if (selectedCategory === 'eq') return `ทะเบียนรายการครุภัณฑ์และอุปกรณ์${chanTag}`;
    if (selectedCategory === 'bag') return `ตารางตรวจเช็คกระเป๋า Emergency${chanTag} ประจำเดือน ${monthVal} พ.ศ. ${yearVal}`;
    if (selectedCategory === 'cart') return `ตารางตรวจเช็ครถ Emergency${chanTag} ประจำเดือน ${monthVal} พ.ศ. ${yearVal}`;
    if (selectedCategory === 'drug') return getDrugCategoryTitle(drugSubCategory, displayDate);
    return `ทะเบียนรายการครุภัณฑ์และอุปกรณ์${chanTag}`;
  }, [selectedCategory, drugSubCategory, displayDate, activeChannel, isBlankForm]);

  const userSignature = useMemo(() => {
    return currentUser?.signatureDataUrl || currentUser?.signature || '';
  }, [currentUser?.signatureDataUrl, currentUser?.signature]);

  // Memoize inner A4 report content so zooming/panning NEVER re-renders table rows
  const memoizedReportBody = useMemo(() => {
    if (selectedCategory === 'drug') {
      const effectiveNote =
        drugHeaderNote.trim() ||
        (drugStockFilter === 'low'
          ? '(เฉพาะรายการสต็อกต่ำกว่าเกณฑ์)'
          : drugStockFilter === 'expiring'
          ? '(เฉพาะรายการใกล้หมดอายุ/หมดอายุ)'
          : '');
      return (
        <div className="space-y-4">
          <div className="flex items-center justify-between mb-4 border-b border-slate-200 pb-3 no-print flex-wrap gap-2">
            <div className="flex items-center gap-1.5 flex-wrap">
              {(['all', 'monthly', 'quarterly', 'adhoc'] as const).map((sub) => (
                <button
                  key={sub}
                  type="button"
                  onClick={() => setDrugSubCategory(sub)}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                    drugSubCategory === sub
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {sub === 'all'
                    ? 'ทั้งหมด'
                    : sub === 'monthly'
                    ? 'รายเดือน'
                    : sub === 'quarterly'
                    ? '3 เดือน'
                    : 'ครั้งคราว'}
                </button>
              ))}
              <span className="mx-1 text-slate-300">|</span>
              {(['all', 'low', 'expiring'] as const).map((sf) => (
                <button
                  key={sf}
                  type="button"
                  onClick={() => setDrugStockFilter(sf)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                    drugStockFilter === sf
                      ? 'bg-amber-600 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {sf === 'all' ? 'ทุกสถานะ' : sf === 'low' ? 'เฉพาะสต็อกต่ำ' : 'เฉพาะใกล้หมดอายุ'}
                </button>
              ))}
            </div>
            <input
              type="text"
              value={drugHeaderNote}
              onChange={(e) => setDrugHeaderNote(e.target.value)}
              placeholder="หมายเหตุหัวฟอร์ม..."
              className="text-xs border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 px-2.5 py-1 rounded-lg outline-none w-48"
            />
          </div>
          <DrugInventoryReportPreview
            drugs={filteredReportDrugs}
            date={displayDate}
            inspector={displayInspector}
            signature={userSignature}
            clinicName={cleanClinicName}
            subCategory={drugSubCategory}
            headerNote={effectiveNote}
          />
        </div>
      );
    }

    if (selectedCategory === 'bag' || selectedCategory === 'cart') {
      return (
        <EmergencyChecklistReportPreview
          type={selectedCategory}
          items={activeItems}
          date={displayDate}
          inspector={displayInspector}
          signature={userSignature}
          agencyName={cleanClinicName}
          weekItemValues={memoizedWeekItemValues}
          weekDates={selectedRecord ? selectedRecord.weekDates : weekDates}
          onWeekDatesChange={setWeekDates}
          activeWeek={activeWeek}
          onActiveWeekChange={setActiveWeek}
          currentUser={resolvedPreviewUser}
          isBlankForm={isBlankForm}
          expiryAlertDays={wardAppRules?.expiryAlertDays || 90}
        />
      );
    }

    return (
      <EquipmentReportPreview
        items={activeItems}
        date={displayDate}
        inspector={displayInspector}
        signature={userSignature}
        clinicName={cleanClinicName}
        mainDocHeading={mainDocHeading}
        currentUser={resolvedPreviewUser}
      />
    );
  }, [
    selectedCategory,
    drugSubCategory,
    drugStockFilter,
    drugHeaderNote,
    filteredReportDrugs,
    displayDate,
    displayInspector,
    userSignature,
    cleanClinicName,
    activeItems,
    memoizedWeekItemValues,
    selectedRecord,
    weekDates,
    activeWeek,
    resolvedPreviewUser,
    isBlankForm,
    mainDocHeading,
    wardAppRules?.expiryAlertDays,
  ]);

  if (!isOpen) return null;

  const handlePrintPdf = () => {
    setIsPrinting(true);
    let printHtml = '';
    const printOptions: any = {
      date: displayDate,
      inspector: displayInspector || activeUserName,
      signature: userSignature,
      clinicName: cleanClinicName,
      mainDocHeading: mainDocHeading,
      orientation: orientation,
      currentUser: currentUser ? { ...currentUser, name: activeUserName } : ({ name: activeUserName } as any),
    };

    if (selectedCategory === 'drug') {
      const effectiveNote =
        drugHeaderNote.trim() ||
        (drugStockFilter === 'low'
          ? '(เฉพาะรายการสต็อกต่ำกว่าเกณฑ์)'
          : drugStockFilter === 'expiring'
          ? '(เฉพาะรายการใกล้หมดอายุ/หมดอายุ)'
          : '');
      printHtml = generateDrugPrintHtml(filteredReportDrugs, {
        ...printOptions,
        subCategory: drugSubCategory,
        headerNote: effectiveNote,
      });
    } else if (selectedCategory === 'bag' || selectedCategory === 'cart') {
      const wkVals = selectedRecord ? activeItems.reduce((acc, it) => {
        if (it.name) {
          acc[`${it.name}|${it.code || ''}`] = it.weekVals || {};
        }
        return acc;
      }, {} as any) : activeItems.reduce((acc, it) => {
        if (it.name) {
          const realVal = formatRealQuantity(it.qty, it.name, it.spec, it.exp, it.subItemQuantities);
          const targetVal = getRealTargetCheckValue(it as any);
          if (it.weekVals !== undefined) {
            acc[`${it.name}|${it.code || ''}`] = it.weekVals;
          } else {
            acc[`${it.name}|${it.code || ''}`] = {
              [activeWeek]: it.res === 'ใช้งานได้' ? (realVal || targetVal) : (it.res === 'ใช้งานไม่ได้' ? '0' : '')
            };
          }
        }
        return acc;
      }, {} as any);

      printHtml = generateEmergencyPrintHtml(selectedCategory, activeItems, {
        ...printOptions,
        agencyName: cleanClinicName,
        weekItemValues: wkVals,
        weekDates: selectedRecord ? selectedRecord.weekDates : weekDates,
        activeWeek: selectedRecord ? (Object.keys(selectedRecord.rows[0]?.weekVals || {}).map(Number)[0] || 1) : activeWeek,
        isBlankForm: isBlankForm,
        expiryAlertDays: wardAppRules?.expiryAlertDays || 90,
      });
    } else {
      printHtml = generateEquipmentPrintHtml(activeItems, printOptions);
    }

    const printFrame = document.createElement('iframe');
    printFrame.style.position = 'fixed';
    printFrame.style.right = '0';
    printFrame.style.bottom = '0';
    printFrame.style.width = '0';
    printFrame.style.height = '0';
    printFrame.style.border = '0';
    printFrame.id = 'report-print-frame';
    document.body.appendChild(printFrame);

    const frameDoc = printFrame.contentWindow?.document;
    if (frameDoc) {
      frameDoc.open();
      frameDoc.write(printHtml);
      frameDoc.close();

      setTimeout(() => {
        try {
          printFrame.contentWindow?.focus();
          printFrame.contentWindow?.print();
        } catch (e) {
          window.print();
        } finally {
          setIsPrinting(false);
          setTimeout(() => {
            if (document.body.contains(printFrame)) {
              document.body.removeChild(printFrame);
            }
          }, 1500);
        }
      }, 300);
    } else {
      setIsPrinting(false);
      window.print();
    }
  };

  const handleConfirmDeleteCurrentRecord = async () => {
    if (!recordToDelete || !onDeleteHistoryRecord) return;
    const recId = recordToDelete.id;
    const recCategory = (recordToDelete.type as any) || selectedCategory;
    setSelectedRoundId('current');
    setRecordToDelete(null);
    setIsSettingsOpen(false);
    setShowRoundDropdown(false);
    await onDeleteHistoryRecord(recId, recCategory);
  };

  const handleConfirmDeleteAllCategoryHistory = async () => {
    if (!confirmDeleteAllCategory || !onDeleteAllHistoryRecords) return;
    const targetCategory = confirmDeleteAllCategory;
    const idsToDelete = filteredHistoryRecords.map((r) => r.id).filter(Boolean);
    setIsDeletingAllHistory(true);
    try {
      await onDeleteAllHistoryRecords(targetCategory, idsToDelete);
      setSelectedRoundId('current');
      setConfirmDeleteAllCategory(null);
      setIsSettingsOpen(false);
      setShowRoundDropdown(false);
    } finally {
      setIsDeletingAllHistory(false);
    }
  };

  const currentReportKey = useMemo(() => {
    const wardId = activeChannel?.id;
    if (selectedCategory === 'drug') {
      return buildReportSyncKey({
        type: 'drug',
        category: drugSubCategory,
        date: displayDate,
        wardId,
      });
    }
    if (selectedCategory === 'bag' || selectedCategory === 'cart') {
      return buildReportSyncKey({
        type: selectedCategory,
        date: displayDate,
        week: activeWeek,
        wardId,
      });
    }
    const roomNameMatch = (mainDocHeading + ' ' + (activeItems[0]?.location || '')).match(/OR\s*\d|PACU|Sterile|MINOR\s*\d/i);
    const locCode = roomNameMatch ? roomNameMatch[0].replace(/\s+/g, '').toUpperCase() : 'ทุกห้อง';
    return buildReportSyncKey({
      type: 'equipment',
      location: locCode,
      date: displayDate,
      wardId,
    });
  }, [selectedCategory, drugSubCategory, displayDate, activeWeek, mainDocHeading, activeItems, activeChannel?.id]);

  const existingSubmission = useMemo(
    () => getSubmittedReportRecord(currentReportKey),
    [currentReportKey, isExportingGas, cloudSyncedTick]
  );

  const handleSendReportToGas = async (forceResend: boolean = false) => {
    if (!apiUrl || !apiUrl.trim()) {
      setFeedback({
        type: 'error',
        message: 'ยังไม่ได้ระบุ Google Apps Script Web App URL (กรุณาตั้งค่าในหน้าฟันเฟือง)',
      });
      return;
    }

    if (!forceResend) {
      const priorRecord = getSubmittedReportRecord(currentReportKey);
      if (priorRecord) {
        setDuplicateConfirmRecord(priorRecord);
        return;
      }
    }

    setDuplicateConfirmRecord(null);
    setIsExportingGas(true);
    setFeedback({
      type: 'info',
      message: 'กำลังส่งข้อมูลรายงานเข้า Google Sheets...',
    });

    try {
      const refDate = displayDate ? new Date(`${displayDate}T00:00:00`) : new Date();
      const validRef = isNaN(refDate.getTime()) ? new Date() : refDate;
      const thaiYear = String(validRef.getFullYear() + 543);
      const shortThaiYear = thaiYear.slice(-2);
      const shortThaiMonths = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
      const shortMonthYear = `${shortThaiMonths[validRef.getMonth()] || 'ม.ค.'}${shortThaiYear}`;
      const day = ('0' + validRef.getDate()).slice(-2);
      const monthNum = ('0' + (validRef.getMonth() + 1)).slice(-2);
      const dateFormatted = `${day}${monthNum}${thaiYear}`;

      if (selectedCategory === 'drug') {
        const catCode = drugSubCategory === 'quarterly' ? '3เดือน' : drugSubCategory === 'adhoc' ? 'ครั้งคราว' : drugSubCategory === 'all' ? 'ทั้งหมด' : 'เดือน';
        const uniqueSheet = `คลังยา_${catCode}_${shortMonthYear}`;
        const displayedDrugs = drugSubCategory === 'all'
          ? filteredReportDrugs
          : filteredReportDrugs.filter((d) => d.category === drugSubCategory);

        const res = await sendInspectionToGas(apiUrl, {
          reportKey: currentReportKey,
          wardId: activeChannel?.id,
          userId: currentUser?.id,
          type: 'drug',
          category: drugSubCategory,
          sheet: 'คลังยาและสารน้ำ',
          sheetName: uniqueSheet,
          title: mainDocHeading,
          clinicName: cleanClinicName,
          headerNote: drugHeaderNote || '',
          date: displayDate,
          fontFamily: 'TH Sarabun PSK',
          who: displayInspector || currentUser?.name || 'ผู้ดูแลระบบ',
          inspectorPos: inspectorPosInput || currentUser?.position || 'พยาบาลวิสัญญี',
          user: currentUser?.username || 'user',
          rows: displayedDrugs.map((d) => {
            const remainingVal = d.remaining !== undefined && d.remaining !== null ? Number(d.remaining) : 0;
            const receivedQtyVal = d.receivedQty !== undefined && d.receivedQty !== null ? Number(d.receivedQty) : 0;
            const expFormatted = d.expDate ? formatAcquiredDate(d.expDate) : '';
            const noteLines = formatDrugReportNoteLines(d, formatAcquiredDate);
            return {
              name: d.name || '-',
              remaining: d.remaining !== undefined && d.remaining !== null ? String(d.remaining) : '-',
              receivedDate: formatAcquiredDate(d.receivedDate),
              receivedQty: d.receivedQty !== undefined && d.receivedQty !== null ? String(d.receivedQty) : '-',
              totalQty: remainingVal + receivedQtyVal,
              minStock: d.minStock !== undefined && d.minStock !== null ? String(d.minStock) : '-',
              expDate: expFormatted || '-',
              note: noteLines.length > 0 ? noteLines.join('\n') : '-',
            };
          }),
        });
        if (!res.success) throw new Error(res.message);
      } else if (selectedCategory === 'bag' || selectedCategory === 'cart') {
        const uniqueSheet = selectedCategory === 'bag'
          ? `กระเป๋า_EMER_${shortMonthYear}`
          : `รถ_EMER_${shortMonthYear}`;

        const wedInfo = getWednesdaysInfoForMonth(displayDate);
        const totalWednesdays = isBlankForm ? 5 : wedInfo.totalWednesdays;
        const weeksList = Array.from({ length: totalWednesdays }, (_, i) => i + 1);
        const effectiveWeekDates = selectedRecord ? (selectedRecord.weekDates || {}) : weekDates;
        const { month, year } = getMonthAndYearThai(displayDate);
        const expiryAlertDays = wardAppRules?.expiryAlertDays || 90;

        // Deduplicate & Group Naturally exactly like EmergencyChecklistReportPreview
        const seen = new Set<string>();
        const cleanTypeItems = (activeItems || []).filter((item) => {
          if (!item || !item.name) return false;
          const codeUpper = String(item.code || '').toUpperCase();
          const locLower = String(item.location || '').toLowerCase();
          if (codeUpper.startsWith('DRUG-') || codeUpper.startsWith('EQ-') || locLower.startsWith('or ') || locLower.includes('คลังยา')) {
            return false;
          }
          if (selectedCategory === 'bag' && locLower.includes('รถฉุกเฉิน')) {
            return false;
          }
          const dedupeKey = `${item.group || ''}|${item.name}|${item.code || ''}`;
          if (seen.has(dedupeKey)) return false;
          seen.add(dedupeKey);
          return true;
        });

        const groups: Record<string, OfficialReportItemRow[]> = {};
        cleanTypeItems.forEach((item) => {
          let gName = item.group;
          if (!gName && item.location) {
            const match = item.location.match(/\((.*?)\)/);
            if (match) gName = match[1];
          }
          if (!gName) gName = 'เวชภัณฑ์และอุปกรณ์ทั่วไป';
          if (!groups[gName]) groups[gName] = [];
          groups[gName].push(item);
        });

        const sortedRows: any[] = [];
        const inspectors1ByWeek: { [w: number]: string } = {};
        const weekHasActivity: Record<number, boolean> = {};
        const effectiveActiveWeek = activeWeek > totalWednesdays ? totalWednesdays : activeWeek;

        Object.keys(groups).forEach((gName) => {
          const groupRows = sortItemsNaturally(groups[gName]);
          groupRows.forEach((item, idx) => {
            const itemKey = `${item.name}|${item.code || ''}`;
            const customRowVals = memoizedWeekItemValues[itemKey] || {};
            const classification = getItemQuantityClassification({
              name: item.name,
              spec: item.spec,
              qty: item.qty,
              exp: item.exp,
              checkType: item.checkType,
              subItems: item.subItems,
              subExps: item.subExps,
              subItemQuantities: item.subItemQuantities,
            });
            const realCheckVal = formatRealQuantity(item.qty, item.name, item.spec, item.exp, item.subItemQuantities);
            const isOk = item.res ? item.res.includes('ใช้งานได้') : false;
            const isBad = item.res ? item.res.includes('ไม่ได้') || item.res.includes('ชำรุด') : false;
            const isMiss = item.res ? item.res.includes('ไม่พบ') : false;
            const isO2Tank = isO2TankItem(item as any);
            const readingCfg = getItemReadingConfig(item as any);

            const resolvedWeekVals: { [w: number]: string } = {};
            weeksList.forEach((w) => {
              let displayVal = '';
              const customVal = customRowVals[w];
              const itemWeekVal = item.weekVals?.[w];
              const hasDefinedWeekVals =
                item.weekVals !== undefined &&
                Object.values(item.weekVals).some((v) => v !== undefined && String(v).trim() !== '');

              if (isBlankForm) {
                displayVal = '';
              } else if (customVal !== undefined && String(customVal).trim() !== '') {
                displayVal = String(customVal);
              } else if (itemWeekVal !== undefined && String(itemWeekVal).trim() !== '') {
                displayVal = String(itemWeekVal);
              } else if (effectiveActiveWeek === w && item.weekVals === undefined && !hasDefinedWeekVals) {
                if (item.val && item.val !== '✓') {
                  displayVal = String(item.val);
                } else if (isOk) {
                  if (readingCfg) {
                    const targetVal = getRealTargetCheckValue(item as any);
                    displayVal = String(targetVal || realCheckVal || item.qty || '1');
                  } else if (classification.isType1) {
                    displayVal = String(classification.totalQty);
                  } else if (item.subItemQuantities && item.subItemQuantities.length > 1) {
                    displayVal = item.subItemQuantities.join(', ');
                  } else {
                    const targetVal = getRealTargetCheckValue(item as any);
                    displayVal = String(realCheckVal || item.qty || targetVal);
                  }
                } else if (isBad) {
                  displayVal = '✗';
                } else if (isMiss) {
                  displayVal = '?';
                }
              }

              if (!isBlankForm && displayVal !== '' && displayVal !== '-' && displayVal !== '✗' && displayVal !== '?') {
                if (readingCfg) {
                  displayVal = formatReadingDisplay(displayVal, readingCfg, false);
                } else if (classification.isType2) {
                  const parts = displayVal.split(',').map((p) => p.trim());
                  if (parts.length > 0 && parts.every((p) => p === '1' || p === '✓')) {
                    displayVal = classification.subQuantities.join(', ');
                  }
                } else if (classification.isType1) {
                  if (displayVal.includes(',')) {
                    const parts = displayVal.split(',').map((p) => p.trim());
                    const validCount = parts.filter((p) => p === '1' || p === '✓' || parseInt(p, 10) > 0).length;
                    displayVal = String(validCount || classification.totalQty);
                  } else if ((displayVal === '1' || displayVal === '✓') && isOk) {
                    displayVal = String(classification.totalQty);
                  }
                }
              }

              if (!isBlankForm && displayVal && displayVal !== '-') {
                inspectors1ByWeek[w] = displayInspector || currentUser?.name || '';
                weekHasActivity[w] = true;
              }
              resolvedWeekVals[w] = isBlankForm ? '' : (displayVal || '-');
            });

            let expStr = item.exp || item.date || '';
            if (item.subExps && item.subExps.length > 0 && (!expStr || !expStr.includes(','))) {
              expStr = item.subExps
                .map((s) => {
                  const isNo = s.hasNoExp || !s.exp || s.exp === '-' || String(s.exp).toLowerCase() === 'no exp';
                  const dateVal = isNo ? '-' : s.exp;
                  return s.label ? `${s.label.trim()}: ${dateVal}` : dateVal;
                })
                .join(', ');
            }
            const trimmedExp = String(expStr || '').trim();
            const isExpEmptyOrDash = !trimmedExp || trimmedExp === '-' || trimmedExp.toLowerCase() === 'no exp' || trimmedExp === 'null' || trimmedExp === 'undefined';
            const hasDateLikeExp = /\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}/.test(trimmedExp);
            const customCriteriaText =
              !isExpEmptyOrDash && !hasDateLikeExp && (Boolean(readingCfg) || isO2Tank || /[≥≤<>]/.test(trimmedExp))
                ? trimmedExp
                : isExpEmptyOrDash && isO2Tank
                ? (getDefaultCriteriaText(readingCfg) || 'แรงดัน ≥ 500 psi')
                : '';
            const isCustomCriteria = Boolean(customCriteriaText);

            const parsedExps = isCustomCriteria ? [] : parseSubExpItems(expStr, expiryAlertDays);
            const expText = isBlankForm
              ? '........................'
              : isCustomCriteria
              ? customCriteriaText
              : parsedExps.length > 0
              ? parsedExps.map((sub) => (sub.label ? `${sub.label}: ${sub.formattedDate}` : sub.formattedDate)).join('\n')
              : (formatAnyExpDisplayBE(expStr) || expStr || '-');
            const expRedLines = !isBlankForm && !isCustomCriteria && !isO2Tank
              ? parsedExps.map((sub, sIdx) => (sub.isRed ? sIdx : -1)).filter((sIdx) => sIdx >= 0)
              : [];
            const expHasRed = !isBlankForm && !isCustomCriteria && !isO2Tank && expRedLines.length > 0;

            sortedRows.push({
              name: `${idx + 1}. ${sanitizeItemName(item.name)}`,
              qty: (item as any).initialQtyText || item.unitText || (item.qty && String(item.qty).trim() ? String(item.qty).trim() : '1'),
              exp: expText,
              expHasRed,
              expRedLines,
              group: stripEmojis(gName),
              val: item.val || (isOk ? '✓' : '-'),
              res: item.res,
              weekVals: resolvedWeekVals,
            });
          });
        });

        const resolvedWeekDatesMap: { [w: number]: string } = {};
        weeksList.forEach((w) => {
          if (isBlankForm) {
            resolvedWeekDatesMap[w] = '.../.../...';
          } else {
            const rawWd = effectiveWeekDates?.[w];
            if (weekHasActivity[w] || w === effectiveActiveWeek) {
              resolvedWeekDatesMap[w] =
                (rawWd ? formatShortDmy(rawWd) : '') ||
                wedInfo.dates[w] ||
                formatShortDmy(displayDate) ||
                '-';
            } else {
              resolvedWeekDatesMap[w] = '-';
            }
          }
        });

        const res = await sendInspectionToGas(apiUrl, {
          reportKey: currentReportKey,
          wardId: activeChannel?.id,
          userId: currentUser?.id,
          type: selectedCategory,
          sheet: selectedCategory === 'bag' ? 'กระเป๋า Emergency' : 'รถ Emergency',
          sheetName: uniqueSheet,
          title: mainDocHeading,
          clinicName: cleanClinicName,
          monthYear: isBlankForm ? '............................................ พ.ศ. ............' : `${month} พ.ศ. ${year}`,
          date: displayDate,
          week: effectiveActiveWeek,
          totalWednesdays,
          isBlankForm,
          weekDates: resolvedWeekDatesMap,
          inspectors1: inspectors1ByWeek,
          fontFamily: 'TH Sarabun PSK',
          who: isBlankForm ? '' : (displayInspector || currentUser?.name || 'ผู้ดูแลระบบ'),
          inspectorPos: inspectorPosInput || currentUser?.position || 'พยาบาลวิสัญญี',
          user: currentUser?.username || 'user',
          rows: sortedRows,
        });
        if (!res.success) throw new Error(res.message);
      } else {
        const roomNameMatch = (mainDocHeading + ' ' + (activeItems[0]?.location || '')).match(/OR\s*\d|PACU|Sterile|MINOR\s*\d/i);
        const locCode = roomNameMatch ? roomNameMatch[0].replace(/\s+/g, '').toUpperCase() : 'ทุกห้อง';
        const uniqueSheet = `ครุภัณฑ์_${locCode}_${dateFormatted}`;

        // Natural Sort for Equipment
        const sortedEq = sortItemsNaturally(activeItems);

        const trimmedEquipmentSignature = userSignature
          ? await trimSignatureDataUrl(userSignature, 2)
          : '';

        const res = await sendInspectionToGas(apiUrl, {
          reportKey: currentReportKey,
          wardId: activeChannel?.id,
          userId: currentUser?.id,
          type: 'equipment',
          sheet: 'ครุภัณฑ์',
          sheetName: uniqueSheet,
          title: mainDocHeading,
          clinicName: cleanClinicName,
          location: locCode,
          date: displayDate,
          fontFamily: 'TH Sarabun PSK',
          who: displayInspector || currentUser?.name || 'ผู้ดูแลระบบ',
          inspectorPos: inspectorPosInput || currentUser?.position || 'พยาบาลวิสัญญี',
          signature: trimmedEquipmentSignature,
          user: currentUser?.username || 'user',
          tax: '7',
          startNo: 1,
          rows: sortedEq.map((item, idx) => ({
            no: String(idx + 1),
            code: item.code || '-',
            sap: item.sap || '-',
            name: sanitizeItemName(item.name),
            spec: item.spec || '-',
            source: item.source || '-',
            date: formatAcquiredDate(item.date),
            qty: String(item.unitText || item.qty || '1'),
            tax: String(item.tax || '7'),
            price: item.price ? String(item.price).replace(/\s*บาท\s*$/g, '').trim() : '-',
            location: item.location || locCode,
            res: item.res,
            note: item.note || '',
          })),
        });
        if (!res.success) throw new Error(res.message);
        const hasSigWarning = Boolean(res.message && res.message.includes('ลายเซ็น:'));
        if (hasSigWarning) {
          setFeedback({
            type: 'info',
            message: `✓ ${res.message}`,
          });
          return;
        }
      }

      setFeedback({
        type: 'success',
        message: forceResend
          ? `✓ อัปเดตข้อมูล Report หมวด "${mainDocHeading}" ใน Google Sheets เรียบร้อยแล้ว`
          : `✓ ส่ง Report หมวด "${mainDocHeading}" เข้า Google Sheets เรียบร้อยแล้ว`,
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: 'เกิดข้อผิดพลาดในการส่งเข้า Google Sheets: ' + (err?.message || err),
      });
    } finally {
      setIsExportingGas(false);
    }
  };

  // Mouse Drag-to-Scroll (Pan) handlers for desktop A4 paper
  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return; // Primary left click only
    const target = e.target as HTMLElement | null;
    if (target && target.closest('input, button, select, textarea, a, [role="button"], label')) {
      return;
    }
    if (!scrollContainerRef.current) return;
    setIsMouseDragging(true);
    dragStartRef.current = {
      x: e.pageX,
      y: e.pageY,
      scrollLeft: scrollContainerRef.current.scrollLeft,
      scrollTop: scrollContainerRef.current.scrollTop,
    };
  };

  useEffect(() => {
    if (!isMouseDragging) return;

    const handleWindowMouseMove = (e: MouseEvent) => {
      if (!scrollContainerRef.current) return;
      e.preventDefault();
      const dx = e.pageX - dragStartRef.current.x;
      const dy = e.pageY - dragStartRef.current.y;
      scrollContainerRef.current.scrollLeft = dragStartRef.current.scrollLeft - dx;
      scrollContainerRef.current.scrollTop = dragStartRef.current.scrollTop - dy;
    };

    const handleWindowMouseUp = () => {
      setIsMouseDragging(false);
    };

    window.addEventListener('mousemove', handleWindowMouseMove);
    window.addEventListener('mouseup', handleWindowMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleWindowMouseMove);
      window.removeEventListener('mouseup', handleWindowMouseUp);
    };
  }, [isMouseDragging]);

  return (
    <div
      className="official-report-modal-backdrop fixed inset-0 z-50 w-screen h-dvh overflow-hidden bg-neutral-100 dark:bg-[#111214] flex flex-col"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 50,
        width: '100vw',
        height: '100dvh',
        overflow: 'hidden',
        padding: 0,
        margin: 0,
        boxSizing: 'border-box',
      }}
    >
      <div
        className="official-report-modal-card w-screen h-dvh flex flex-col overflow-hidden relative bg-slate-100 dark:bg-[#111214]"
        style={{
          width: '100vw',
          maxWidth: '100vw',
          height: '100dvh',
          maxHeight: '100dvh',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          borderRadius: '0px',
          position: 'relative',
          margin: 0,
        }}
      >
        {/* Minimalist Top Bar (<= 56px height): Category Switcher + Settings Trigger + Close */}
        <header
          className="official-report-modal-header h-14 max-h-[56px] shrink-0 px-2.5 sm:px-4 bg-white dark:bg-[#141416] border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-2 z-30"
          style={{
            height: '54px',
            maxHeight: '56px',
            flexShrink: 0,
            boxSizing: 'border-box',
          }}
        >
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-1 min-w-0">
            {[
              { id: 'eq', label: 'ครุภัณฑ์', Icon: Building2, count: eqItems.length || items.length },
              { id: 'bag', label: 'กระเป๋าฉุกเฉิน', Icon: BriefcaseMedical, count: bagItems.length },
              { id: 'cart', label: 'รถฉุกเฉิน', Icon: ShoppingCart, count: cartItems.length },
              { id: 'drug', label: 'คลังยาและสารน้ำ', Icon: Pill, count: resolvedDrugs.length },
            ].map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  setSelectedCategory(cat.id as any);
                  setSelectedRoundId('current');
                  setShowRoundDropdown(false);
                }}
                className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer active:scale-95 whitespace-nowrap shrink-0 ${
                  selectedCategory === cat.id
                    ? 'bg-slate-900 dark:bg-[#2A2C30] text-white dark:text-[#E3E3E3] border border-transparent dark:border-white/15'
                    : 'bg-slate-100 dark:bg-[#1C1D1F] text-slate-600 dark:text-[#A8AAA8] hover:bg-slate-200 dark:hover:bg-[#26282B] border border-transparent'
                }`}
              >
                <cat.Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{cat.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] leading-none tabular-nums ${
                    selectedCategory === cat.id
                      ? 'bg-white/20 text-white dark:bg-white/10 dark:text-[#E3E3E3]'
                      : 'bg-slate-200 dark:bg-white/[0.06] text-slate-600 dark:text-[#A8AAA8]'
                  }`}
                >
                  {cat.count}
                </span>
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setIsSettingsOpen((prev) => !prev);
                setShowRoundDropdown(false);
              }}
              className={`relative flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer active:scale-95 ${
                isSettingsOpen
                  ? 'bg-slate-200 dark:bg-[#2A2C30] border-slate-300 dark:border-white/20 text-slate-900 dark:text-[#E3E3E3]'
                  : 'bg-slate-100 dark:bg-[#1C1D1F] border-slate-200 dark:border-white/[0.08] text-slate-700 dark:text-[#C4C7C5] hover:bg-slate-200 dark:hover:bg-[#26282B]'
              }`}
              title="ตั้งค่า / ข้อมูลผู้ตรวจ / เลือกรอบตรวจ"
            >
              <SlidersHorizontal className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">ตั้งค่า / ผู้ตรวจ</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-slate-100 dark:bg-[#1C1D1F] hover:bg-rose-50 dark:hover:bg-rose-500/15 text-slate-600 dark:text-[#C4C7C5] hover:text-rose-600 dark:hover:text-[#F28B82] transition-colors cursor-pointer active:scale-95"
              title="ปิดพรีวิว"
            >
              <X className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>
          </div>
        </header>

        {/* Feedback Toast (Non-blocking overlay below top bar) */}
        {feedback && (
          <div
            className={`absolute top-16 left-1/2 -translate-x-1/2 z-40 max-w-[92vw] sm:max-w-lg px-4 py-2 rounded-2xl shadow-lg text-xs font-bold flex items-center gap-3 border ${
              feedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-[#1b2c24] dark:border-emerald-500/35 dark:text-[#81c995]'
                : feedback.type === 'error'
                ? 'bg-rose-50 border-rose-200 text-rose-800 dark:bg-[#311d20] dark:border-rose-500/35 dark:text-[#f28b82]'
                : 'bg-blue-50 border-blue-200 text-blue-800 dark:bg-[#1e2636] dark:border-blue-500/35 dark:text-[#a8c7fa]'
            }`}
          >
            <span className="whitespace-normal break-words leading-snug">{feedback.message}</span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-xs font-extrabold underline shrink-0 cursor-pointer"
            >
              ปิด
            </button>
          </div>
        )}

        {/* Collapsible Settings Drawer / Popover (Hidden by default to keep 100% reading focus) */}
        {isSettingsOpen && (
          <div
            className="fixed inset-0 z-40 flex items-end sm:items-start sm:justify-end bg-black/40 p-0 sm:pt-16 sm:pr-4"
            onClick={() => {
              setIsSettingsOpen(false);
              setShowRoundDropdown(false);
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:w-[440px] max-h-[82dvh] overflow-y-auto bg-white dark:bg-[#18191b] rounded-t-3xl sm:rounded-2xl border border-neutral-200 dark:border-white/10 shadow-2xl p-4 sm:p-5 space-y-4 animate-in slide-in-from-bottom-4 sm:slide-in-from-top-2 duration-200"
              style={{
                paddingBottom: 'calc(16px + env(safe-area-inset-bottom, 0px))',
              }}
            >
              <div className="flex items-center justify-between pb-2 border-b border-neutral-100 dark:border-white/[0.07]">
                <div className="flex items-center gap-2">
                  <SlidersHorizontal className="w-4 h-4 text-neutral-700 dark:text-[#C4C7C5]" />
                  <h3 className="text-sm font-extrabold text-neutral-900 dark:text-[#E3E3E3]">
                    ตั้งค่าเอกสาร &amp; ข้อมูลผู้ตรวจ
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIsSettingsOpen(false);
                    setShowRoundDropdown(false);
                  }}
                  className="px-3 py-1 rounded-xl bg-neutral-900 hover:bg-neutral-800 dark:bg-[#282A2C] dark:hover:bg-[#333538] dark:border dark:border-white/15 text-white dark:text-[#E3E3E3] text-xs font-bold cursor-pointer active:scale-95"
                >
                  เสร็จสิ้น
                </button>
              </div>

              {/* 1. เลือกรอบตรวจ (Round Selector + History) */}
              <div className="space-y-1.5">
                <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                  รอบบันทึกการตรวจ
                </p>
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setShowRoundDropdown(!showRoundDropdown)}
                    className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-100 text-xs font-bold transition-colors duration-150 hover:bg-emerald-100/80 cursor-pointer"
                  >
                    <div className="flex items-center gap-2 truncate">
                      <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0" />
                      <span className="truncate">
                        {selectedRoundId === 'current'
                          ? 'รอบปัจจุบัน (ฉบับร่างปัจจุบัน)'
                          : `${selectedRecord?.timestamp || selectedRecord?.date || selectedRoundId} (${selectedRecord?.who || 'ผู้ตรวจ'})`}
                      </span>
                    </div>
                    <ChevronDown className={`w-4 h-4 text-emerald-600 transition-transform shrink-0 ${showRoundDropdown ? 'rotate-180' : ''}`} />
                  </button>

                  {showRoundDropdown && (
                    <div className="mt-2 w-full bg-white dark:bg-[#141416] rounded-2xl shadow-xl border border-neutral-200 dark:border-white/10 p-2 space-y-1 max-h-60 overflow-y-auto">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedRoundId('current');
                          setShowRoundDropdown(false);
                        }}
                        className={`w-full text-left px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-between transition cursor-pointer ${
                          selectedRoundId === 'current'
                            ? 'bg-emerald-50 dark:bg-emerald-950/35 text-emerald-700 dark:text-emerald-300'
                            : 'text-neutral-700 dark:text-[#C4C7C5] hover:bg-neutral-100 dark:hover:bg-[#1C1D1F]'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full bg-emerald-500" />
                          <span>รอบปัจจุบัน (ฉบับร่างปัจจุบัน)</span>
                        </span>
                        {selectedRoundId === 'current' && <CheckCircle2 className="w-4 h-4 text-emerald-600" />}
                      </button>

                      <div className="h-[1px] bg-neutral-100 dark:bg-white/[0.07] my-1" />
                      <div className="flex items-center justify-between px-3 py-1 gap-2">
                        <p className="text-[10px] text-neutral-400 dark:text-[#8E918F] font-black uppercase tracking-widest">
                          ประวัติบันทึก ({filteredHistoryRecords.length})
                        </p>
                        {filteredHistoryRecords.length > 0 && onDeleteAllHistoryRecords && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setConfirmDeleteAllCategory(selectedCategory);
                              setShowRoundDropdown(false);
                            }}
                            className="flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition cursor-pointer"
                            title="ลบประวัติทั้งหมดในหมวดนี้"
                          >
                            <Trash2 size={11} />
                            <span>ลบทั้งหมด</span>
                          </button>
                        )}
                      </div>

                      {filteredHistoryRecords && filteredHistoryRecords.length > 0 ? (
                        filteredHistoryRecords.map((record) => (
                          <div
                            key={record.id}
                            className={`flex items-center justify-between px-3 py-2 rounded-xl text-xs transition-colors duration-150 ${
                              selectedRoundId === record.id
                                ? 'bg-neutral-100 dark:bg-[#25262A] text-neutral-900 dark:text-[#E3E3E3] font-bold border border-neutral-300 dark:border-white/15'
                                : 'text-neutral-600 dark:text-[#C4C7C5] hover:bg-neutral-50 dark:hover:bg-[#1C1D1F]'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedRoundId(record.id);
                                setShowRoundDropdown(false);
                              }}
                              className="flex-1 text-left font-semibold truncate pr-3 cursor-pointer py-0.5"
                            >
                              <span className="inline-flex items-center gap-1.5">
                                <Calendar className="w-3.5 h-3.5 opacity-70 shrink-0" />
                                <span>{record.timestamp || record.date}</span>
                              </span>
                              <div className="text-[10px] opacity-60 font-medium">ตรวจโดย: {record.who || 'ไม่ระบุชื่อ'}</div>
                            </button>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setRecordToDelete(record);
                                setShowRoundDropdown(false);
                              }}
                              className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-100 dark:hover:bg-rose-900/50 transition-colors shrink-0 cursor-pointer"
                              title="ลบประวัติตรวจนี้"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        ))
                      ) : (
                        <p className="px-3 py-2.5 text-xs text-neutral-400 italic text-center">ยังไม่มีประวัติในหมวดนี้</p>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* 2. ข้อมูลผู้ตรวจ และตำแหน่ง */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] font-bold text-neutral-500 dark:text-[#8E918F]">ชื่อผู้ตรวจ:</span>
                  <input
                    type="text"
                    value={inspectorNameInput}
                    onChange={(e) => handleInspectorNameChange(e.target.value)}
                    placeholder="ชื่อ-นามสกุลผู้ตรวจ..."
                    className="w-full px-3 py-2 rounded-xl border border-neutral-200 dark:border-white/10 bg-neutral-50 dark:bg-[#1C1D1F] text-xs font-bold text-neutral-900 dark:text-[#E3E3E3] outline-none focus:border-neutral-400 dark:focus:border-white/30"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] font-bold text-neutral-500 dark:text-[#8E918F]">ตำแหน่ง:</span>
                  <input
                    type="text"
                    value={inspectorPosInput}
                    onChange={(e) => handleInspectorPosChange(e.target.value)}
                    placeholder="เช่น พยาบาลวิสัญญี / วิสัญญีแพทย์"
                    className="w-full px-3 py-2 rounded-xl border border-neutral-200 dark:border-white/10 bg-neutral-50 dark:bg-[#1C1D1F] text-xs font-bold text-neutral-900 dark:text-[#E3E3E3] outline-none focus:border-neutral-400 dark:focus:border-white/30"
                  />
                </label>
              </div>

              {/* 3. ตัวเลือกเพิ่มเติม: มุมมองกระดาษ / แบบฟอร์มเปล่า / ลบประวัติ */}
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-neutral-100 dark:border-white/[0.07]">
                <button
                  type="button"
                  onClick={handleFitToScreen}
                  className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border border-neutral-200 dark:border-white/10 bg-neutral-100 dark:bg-[#232428] text-neutral-700 dark:text-[#E3E3E3] hover:bg-neutral-200 dark:hover:bg-[#2E3035] transition active:scale-95 cursor-pointer"
                  title="ปรับขนาดกระดาษ A4 ให้พอดีความกว้างหน้าจอ"
                >
                  <Scaling className="w-3.5 h-3.5" />
                  <span>รีเซ็ตขนาดพอดีจอ (Fit)</span>
                </button>

                {(selectedCategory === 'bag' || selectedCategory === 'cart') && (
                  <button
                    type="button"
                    onClick={() => setIsBlankForm(!isBlankForm)}
                    className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition active:scale-95 cursor-pointer ${
                      isBlankForm
                        ? 'bg-amber-600 text-white border-amber-700'
                        : 'bg-neutral-100 dark:bg-[#232428] text-neutral-700 dark:text-[#E3E3E3] border-neutral-200 dark:border-white/10'
                    }`}
                  >
                    <span>{isBlankForm ? '☑ แบบฟอร์มเปล่า' : '☐ แสดงฟอร์มเปล่า'}</span>
                  </button>
                )}

                {selectedRoundId !== 'current' && selectedRecord && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsSettingsOpen(false);
                      setRecordToDelete(selectedRecord);
                    }}
                    className="px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-300 border border-rose-200 dark:border-rose-800 transition active:scale-95 flex items-center gap-1.5 text-xs font-bold cursor-pointer"
                  >
                    <Trash2 size={14} />
                    <span>ลบประวัตินี้</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Full-Height GPU-Accelerated Pan & Pinch-to-Zoom Document Viewer */}
        <div
          ref={scrollContainerRef}
          onMouseDown={handleMouseDown}
          className="paper-viewport-area paper-scroll-viewport report-viewport-area w-full flex-1 overflow-auto bg-slate-100 dark:bg-[#111214] p-3"
          style={{
            flex: 1,
            overscrollBehavior: 'contain',
            position: 'relative',
            width: '100%',
            height: '100%',
            boxSizing: 'border-box',
            paddingBottom: 'calc(104px + env(safe-area-inset-bottom, 0px))',
            touchAction: 'pan-x pan-y',
            WebkitOverflowScrolling: 'touch',
            cursor: isMouseDragging ? 'grabbing' : 'grab',
            userSelect: isMouseDragging ? 'none' : 'auto',
          }}
        >
          {/* Scalable Bounding Wrapper: locks scroll extents to exact scaled A4 dimensions without overflow clipping */}
          <div
            ref={scalableContainerRef}
            className="a4-scalable-container keep-white-surface mx-auto border border-slate-300 dark:border-white/15"
            style={{
              width: `${Math.ceil(794 * scale)}px`,
              height: `${Math.ceil(sheetHeight * scale)}px`,
              minHeight: `${Math.ceil(sheetHeight * scale)}px`,
              position: 'relative',
              margin: '0 auto',
              flexShrink: 0,
              overflow: 'hidden',
              display: 'flex',
              justifyContent: 'center',
              alignItems: 'flex-start',
              borderRadius: '10px',
              boxShadow: '0 6px 24px rgba(15, 23, 42, 0.16)',
              backgroundColor: '#ffffff',
            }}
          >
            <div
              id="printable-report"
              ref={sheetRef}
              className="a4-paper-sheet a4-paper-wrapper keep-white-surface bg-white text-gray-900 space-y-6"
              style={{
                width: '794px',
                minWidth: '794px',
                maxWidth: '794px',
                minHeight: '1123px',
                background: '#ffffff',
                boxSizing: 'border-box',
                padding: '18px',
                flexShrink: 0,
                transform: `scale(${scale})`,
                transformOrigin: 'top center',
                willChange: 'transform',
                contain: 'layout style',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                color: '#000000',
              }}
            >
              {memoizedReportBody}
            </div>
          </div>
        </div>

        {/* Floating Bottom Action Bar: GPU Zoom Controls + Send Sheets + Print PDF */}
        <div
          className="fixed bottom-0 left-0 right-0 z-30 pointer-events-none flex justify-center px-2.5 sm:px-3"
          style={{
            paddingBottom: 'calc(10px + env(safe-area-inset-bottom, 0px))',
          }}
        >
          <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 sm:gap-2 p-1.5 rounded-2xl bg-white dark:bg-[#18191b] border border-slate-200 dark:border-white/[0.1] shadow-lg max-w-full">
            {/* Compact GPU Zoom Toolbar */}
            <div className="flex items-center gap-1 bg-slate-100 dark:bg-[#232428] p-0.5 rounded-xl border border-slate-200/80 dark:border-white/[0.06]">
              <button
                type="button"
                onClick={handleFitToScreen}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap active:scale-95 ${
                  Math.abs(scale - fitScale) < 0.015
                    ? 'bg-slate-900 text-white dark:bg-[#33353A] dark:text-[#E3E3E3]'
                    : 'text-slate-700 dark:text-[#A8AAA8] hover:bg-white dark:hover:bg-white/[0.07]'
                }`}
                title="ย่อ A4 ให้พอดีความกว้างหน้าจอทันที"
              >
                พอดีจอ (Fit)
              </button>

              <button
                type="button"
                onClick={handleZoomOut}
                disabled={scale <= minButtonScale + 0.001}
                className="w-7 h-7 flex items-center justify-center rounded-lg text-slate-700 dark:text-[#C4C7C5] hover:bg-white dark:hover:bg-white/[0.08] active:scale-95 disabled:opacity-40 transition cursor-pointer shrink-0"
                title="ย่อลง 15%"
              >
                <Minus size={13} strokeWidth={2.5} />
              </button>

              <span
                ref={zoomPercentRef}
                className="w-11 text-center text-[11px] font-semibold tabular-nums text-slate-800 dark:text-[#E3E3E3] select-none"
              >
                {Math.round(scale * 100)}%
              </span>

              <button
                type="button"
                onClick={handleZoomIn}
                disabled={scale >= 2.0 - 0.001}
                className="w-7 h-7 flex items-center justify-center rounded-lg text-slate-700 dark:text-[#C4C7C5] hover:bg-white dark:hover:bg-white/[0.08] active:scale-95 disabled:opacity-40 transition cursor-pointer shrink-0"
                title="ขยายขึ้น 15%"
              >
                <Plus size={13} strokeWidth={2.5} />
              </button>

              <button
                type="button"
                onClick={handleZoom100}
                className={`px-2 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap active:scale-95 ${
                  Math.round(scale * 100) === 100 && Math.abs(fitScale - 1.0) >= 0.015
                    ? 'bg-slate-900 text-white dark:bg-[#33353A] dark:text-[#E3E3E3]'
                    : 'text-slate-700 dark:text-[#A8AAA8] hover:bg-white dark:hover:bg-white/[0.07]'
                }`}
                title="ขนาดตัวอักษรจริง 100% (1:1)"
              >
                100%
              </button>
            </div>

            {/* Actions: Sheets & PDF */}
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => handleSendReportToGas(false)}
                disabled={isExportingGas}
                className="flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2 bg-emerald-700 hover:bg-emerald-800 dark:bg-[#232924] dark:hover:bg-[#2a332b] dark:border dark:border-emerald-500/30 active:scale-95 text-white dark:text-[#81C995] text-xs font-semibold rounded-xl transition-[transform,background-color] duration-150 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                title={existingSubmission ? `ส่งไปแล้วเมื่อ ${existingSubmission.sentAt} (คลิกเพื่อส่งซ้ำ/อัปเดต)` : 'ส่งข้อมูลเข้า Google Sheets (TH Sarabun)'}
              >
                {isExportingGas ? <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" /> : <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />}
                <span>{existingSubmission ? 'อัปเดต Sheets' : 'ส่ง Sheets'}</span>
              </button>

              <button
                type="button"
                onClick={handlePrintPdf}
                disabled={isPrinting}
                className="flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2 bg-slate-900 hover:bg-slate-800 dark:bg-[#282A2C] dark:hover:bg-[#333538] dark:border dark:border-white/15 active:scale-95 text-white dark:text-[#E3E3E3] text-xs font-semibold rounded-xl transition-[transform,background-color] duration-150 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                title="พิมพ์ PDF (TH Sarabun)"
              >
                {isPrinting ? <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" /> : <Printer className="w-3.5 h-3.5 shrink-0" />}
                <span>พิมพ์ PDF</span>
              </button>
            </div>
          </div>
        </div>

        {/* Delete Confirmation Modal */}
        {recordToDelete && (
          <div className="fixed inset-0 z-[10000] flex items-center justify-center p-4 bg-black/65 animate-in fade-in">
            <div className="bg-white dark:bg-[#18191b] border border-neutral-200 dark:border-white/10 rounded-3xl p-6 max-w-sm w-full shadow-2xl animate-in zoom-in-95">
              <div className="w-12 h-12 rounded-full bg-rose-100 dark:bg-rose-500/15 flex items-center justify-center text-rose-600 dark:text-rose-400 mb-4">
                <Trash2 className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-bold text-neutral-900 dark:text-[#E3E3E3] mb-2">ยืนยันการลบประวัติ?</h3>
              <p className="text-sm text-neutral-600 dark:text-[#C4C7C5] mb-6">
                คุณกำลังจะลบประวัติการตรวจรอบ "{recordToDelete.title || recordToDelete.timestamp}" ออกจากระบบถาวร ไม่สามารถกู้คืนได้
              </p>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setRecordToDelete(null)}
                  className="flex-1 px-4 py-2.5 rounded-xl bg-neutral-100 dark:bg-[#25262A] text-neutral-700 dark:text-[#E3E3E3] font-bold text-sm cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDeleteCurrentRecord}
                  className="flex-1 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-sm cursor-pointer"
                >
                  ยืนยันการลบ
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Delete All History Confirmation Modal */}
        {confirmDeleteAllCategory && (
          <div className="fixed inset-0 z-[10000] flex items-center justify-center p-4 bg-black/65 animate-in fade-in">
            <div className="bg-white dark:bg-[#18191b] border border-neutral-200 dark:border-white/10 rounded-3xl p-6 max-w-sm w-full shadow-2xl animate-in zoom-in-95">
              <div className="w-12 h-12 rounded-full bg-rose-100 dark:bg-rose-500/15 flex items-center justify-center text-rose-600 dark:text-rose-400 mb-4">
                <Trash2 className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-bold text-neutral-900 dark:text-[#E3E3E3] mb-2">
                ยืนยันลบประวัติทั้งหมด?
              </h3>
              <p className="text-sm text-neutral-600 dark:text-[#C4C7C5] mb-6">
                ประวัติการตรวจทั้งหมดในหมวดนี้ ({filteredHistoryRecords.length} รายการ) จะถูกลบออกจากระบบถาวร ไม่สามารถกู้คืนได้
              </p>
              <div className="flex gap-3">
                <button
                  type="button"
                  disabled={isDeletingAllHistory}
                  onClick={() => setConfirmDeleteAllCategory(null)}
                  className="flex-1 px-4 py-2.5 rounded-xl bg-neutral-100 dark:bg-[#25262A] text-neutral-700 dark:text-[#E3E3E3] font-bold text-sm cursor-pointer disabled:opacity-50"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  disabled={isDeletingAllHistory}
                  onClick={handleConfirmDeleteAllCategoryHistory}
                  className="flex-1 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-sm cursor-pointer disabled:opacity-50"
                >
                  {isDeletingAllHistory ? 'กำลังลบ...' : 'ยืนยันลบทั้งหมด'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Duplicate Google Sheets Submission Confirmation Modal */}
        {duplicateConfirmRecord && (
          <div className="fixed inset-0 z-[10000] flex items-center justify-center p-4 bg-black/65 animate-in fade-in">
            <div className="bg-white dark:bg-[#18191b] border border-neutral-200 dark:border-white/10 rounded-3xl p-6 max-w-sm w-full shadow-2xl animate-in zoom-in-95">
              <div className="w-12 h-12 rounded-full bg-amber-100 dark:bg-amber-500/15 flex items-center justify-center text-amber-600 dark:text-amber-400 mb-4">
                <FileSpreadsheet className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-bold text-neutral-900 dark:text-[#E3E3E3] mb-2">
                พบการส่งรายงานรอบนี้แล้ว
              </h3>
              <p className="text-sm text-neutral-600 dark:text-[#C4C7C5] mb-2">
                รายงานรอบนี้ถูกส่งเข้า Google Sheets ไปแล้วเมื่อ{' '}
                <span className="font-bold text-neutral-800 dark:text-[#E3E3E3]">{duplicateConfirmRecord.sentAt}</span>{' '}
                (โดย {duplicateConfirmRecord.who})
              </p>
              <p className="text-xs text-neutral-500 dark:text-[#8E918F] mb-6">
                หากกดยืนยัน ระบบจะอัปเดตข้อมูลทับในชีตเดิม (<span className="font-semibold">{duplicateConfirmRecord.sheetName}</span>) เพื่อไม่ให้ข้อมูลซ้ำซ้อน
              </p>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setDuplicateConfirmRecord(null)}
                  className="flex-1 px-4 py-2.5 rounded-xl bg-neutral-100 dark:bg-[#25262A] text-neutral-700 dark:text-[#E3E3E3] font-bold text-sm cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  onClick={() => handleSendReportToGas(true)}
                  className="flex-1 px-4 py-2.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 dark:bg-[#282A2C] dark:hover:bg-[#333538] dark:border dark:border-white/15 text-white dark:text-[#E3E3E3] font-bold text-sm cursor-pointer"
                >
                  อัปเดตข้อมูลเดิม
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      <style>{`
        .no-scrollbar::-webkit-scrollbar { display: none; }
        .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }

        .official-report-modal-backdrop {
          position: fixed !important;
          inset: 0 !important;
          z-index: 50 !important;
          width: 100vw !important;
          height: 100dvh !important;
          overflow: hidden !important;
        }

        .official-report-modal-card {
          display: flex !important;
          flex-direction: column !important;
          width: 100vw !important;
          height: 100dvh !important;
          max-width: 100vw !important;
          max-height: 100dvh !important;
          margin: 0 !important;
          overflow: hidden !important;
          border-radius: 0 !important;
        }

        .paper-viewport-area {
          flex: 1 !important;
          overflow-x: auto !important;
          overflow-y: auto !important;
          position: relative !important;
          width: 100% !important;
          height: 100% !important;
          overscroll-behavior: contain !important;
          -webkit-overflow-scrolling: touch !important;
          touch-action: pan-x pan-y !important;
        }

        .a4-print-container {
          max-width: 100% !important;
        }

        .report-perf-row {
          content-visibility: auto;
          contain-intrinsic-size: 40px;
        }

        @media print {
          .no-print, button, select, header, footer { display: none !important; }
          .report-perf-row, #printable-report tr { content-visibility: visible !important; }
          body, html { background: #fff !important; margin: 0 !important; padding: 0 !important; }
        }
      `}</style>
    </div>
  );
};
