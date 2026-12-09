import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  X,
  Send,
  Mic,
  MicOff,
  Sparkles,
  Volume2,
  VolumeX,
  Package,
  Calendar,
  Pill,
  Wind,
  Syringe,
  Clock,
  Compass,
  FileText,
  Camera,
  Paperclip,
  Square,
  RotateCw,
  CheckCircle2,
  AlertTriangle,
  Zap,
  Copy,
  Check,
  Undo2,
  Tag,
  Loader2,
  ExternalLink,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import {
  speakWithAura,
  stopSpeech,
} from '../utils/textToSpeech';
import {
  normalizeExpDate,
  parseExpDateObj,
  matchMedicalItemName,
  findBestMedicalMatches,
  findFuzzyDrugOrItemMatches,
  findMatchingSubItemIndex,
  extractSignificantNumbers,
  sanitizeItemName,
} from '../utils/itemUtils';
import {
  diffDaysFromBangkokToday,
  formatAnyExpDisplayBE,
  getBangkokTodayBE,
  normalizeExpDateToIso,
} from '../utils/dateUtils';
import { getWednesdaysInfoForMonth } from '../utils/wednesdayUtils';
import { useDataContext } from '../context/DataContext';
import { clearChannelCategory } from '../services/aiEngine';
import { rotateImageDegrees } from '../utils/imageUtils';
import {
  compressImageToBase64,
  prepareAttachmentForAura,
  preprocessTableImageForOcr,
} from '../utils/imageCompressor';
import { authorizedFetch } from '../services/api';
import {
  readPaperChecklistOnly,
  smartVisionScan,
  LabelScanItem,
} from '../services/auraService';
import {
  EquipmentVerificationModal,
  VerificationEquipmentRow,
  VerificationPageImage,
} from './EquipmentVerificationModal';
import { AuraDataSnapshot, TrashItemRecord, WardAiMemoryItem, WardChannel } from '../types';
import { getChannelStorageKeys, buildAuraLiveContext } from '../utils/helpers';
import { subscribeWardAiMemory } from '../services/firebase';
import { resolveWardId } from '../utils/wardUtils';
import {
  AuraPendingPhotoUploadMetadata,
  getPendingPhotoMetadata,
  getFullPendingPhotoSession,
  savePendingPhotoSession,
  clearPendingPhotoSession,
  executePhotoMatchBatchWithRetry,
} from '../services/aiVision';

const LEGACY_AURA_CHAT_SESSION_KEY = 'aura_chat_history_v1';

const isJunkEquipmentRecord = (name?: string, id?: string): boolean => {
  const n = (name || '').trim();
  const i = (id || '').trim();
  if (!n) return true;
  if (/^eq[\s_-]*17\d+/i.test(n) || /^eq[\s_-]*17\d+/i.test(i)) return true;
  if (/^eq[\s_-]*\d{8,}$/i.test(n) || /^eq[\s_-]*\d{8,}$/i.test(i)) return true;
  if (/^test[\s_-]*\d*$/i.test(n)) return true;
  return false;
};

const sleepInterruptible = (ms: number, shouldStop: () => boolean): Promise<void> =>
  new Promise((resolve) => {
    const start = Date.now();
    const timer = setInterval(() => {
      if (shouldStop() || Date.now() - start >= ms) {
        clearInterval(timer);
        resolve();
      }
    }, 100);
  });

const renderFormattedChatText = (raw: string): React.ReactNode => {
  if (!raw) return null;
  const parts = raw.split(/(\*\*[^*\n]+\*\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={i} className="font-bold">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return part.includes('**') ? part.replace(/\*\*/g, '') : part;
  });
};

const formatConciseBatchSummary = (opts: {
  header: string;
  allLines: string[];
  criticalLines?: string[];
  missedSection?: string;
}): { text: string; detailTitle?: string; detailLines?: string[] } => {
  const { header, allLines, criticalLines = [], missedSection = '' } = opts;
  if (allLines.length <= 5) {
    return {
      text: `${header}${allLines.length > 0 ? `\n${allLines.join('\n')}` : ''}${missedSection}`,
    };
  }
  const criticalBlock =
    criticalLines.length > 0
      ? `\n\n⚠️ **ต้องเฝ้าระวัง / ใกล้หมดอายุ (${criticalLines.length} รายการ):**\n${criticalLines
          .slice(0, 5)
          .join('\n')}${criticalLines.length > 5 ? `\n...และอีก ${criticalLines.length - 5} รายการ (ดูในรายละเอียดทั้งหมด)` : ''}`
      : '';
  return {
    text: `${header}${criticalBlock}${missedSection}`,
    detailTitle: `ดูรายละเอียดทั้งหมด (${allLines.length} รายการ)`,
    detailLines: allLines,
  };
};

interface AuraAssistantProps {
  equipment?: Record<string, any[]>;
  drugs?: any[];
  lists?: any;
  globalChecks?: Record<string, any>;
  stats?: any;
  onAddItem?: (type: 'bag' | 'cart' | 'ambulance' | string, item: any) => void;
  onDeleteItem?: (type: 'bag' | 'cart' | 'ambulance' | string, itemKey: string) => void | Promise<void>;
  onNavigate?: (
    view: 'home' | 'drug_check' | 'room_check' | 'bag_check' | 'cart_check' | 'ambulance_check' | 'eq_overview' | 'users',
    category?: 'medicine' | 'equipment' | 'bag' | 'cart' | 'ambulance',
    roomId?: string
  ) => void;
  onBulkAutoCheck?: (params: {
    categories: ('bag' | 'cart' | 'ambulance')[];
    weeks: number[];
  }) => Promise<{
    success: boolean;
    categories: string[];
    weeks: number[];
    datesFormatted: Record<number, string>;
    totalItemsChecked: number;
    primaryCategory?: 'bag' | 'cart' | 'ambulance';
    primaryWeek?: number;
  }>;
  onAutoFillChecks?: (params: {
    items: any[];
    targetCategory?: 'bag' | 'cart' | 'ambulance' | 'drug';
    week?: number;
    onlyDiffs?: boolean;
    syncSheets?: boolean;
  }) => Promise<{
    updatedCount: number;
    normalCount?: number;
    abnormalCount?: number;
    expiredCount?: number;
    lowStockCount?: number;
    summaryText?: string;
    targetCat?: string;
    week?: number;
  }>;
  onRestockRequest?: (params: {
    items: any[];
    targetCategory?: string;
    notes?: string;
  }) => Promise<{ success: boolean; count: number; requisitionId?: string }>;
  onCaptureSnapshot?: (label: string) => AuraDataSnapshot;
  onRestoreSnapshot?: (snapshot: AuraDataSnapshot) => Promise<boolean>;
  onDirectClearInventory?: (targetCategory: string) => Promise<AuraDataSnapshot>;
  onDeleteAllEquipment?: () => Promise<{
    success: boolean;
    deletedCount: number;
    syncedToCloud: boolean;
    error?: string;
    snapshot?: AuraDataSnapshot;
  }>;
  onDeleteSpecificItems?: (
    targets: Array<{
      targetType: 'drug' | 'bag' | 'cart' | 'ambulance' | 'room';
      itemId: string;
      roomId?: string;
      name?: string;
      groupName?: string;
    }>
  ) => Promise<{
    success: boolean;
    deletedCount: number;
    deletedLabels: string[];
    snapshot: AuraDataSnapshot;
  }>;
  onAddNewItem?: (arg: {
    category: 'equipment' | 'drug' | 'bag' | 'cart' | 'ambulance';
    name: string;
    subItemLabel?: string;
    groupOrRoom?: string;
    qty?: string;
    unit?: string;
    expDate?: string;
    spec?: string;
    status?: string;
    note?: string;
  }) => Promise<{
    success: boolean;
    addedLabel: string;
    categoryLabel: string;
    snapshot: AuraDataSnapshot;
  }>;
  onOpenSheetsDrawer?: () => void;
  onUpdateInventoryItem?: (params: {
    targetType: 'drug' | 'bag' | 'cart' | 'ambulance' | 'room';
    itemId: string;
    roomId?: string;
    newExp?: string;
    subItemLabel?: string;
    lotNumber?: string;
    newQty?: string | number;
    newStatus?: 'ปกติ' | 'ผิดปกติ' | 'ไม่ปกติ' | 'ชำรุด' | 'ส่งคืน' | 'เก็บสำรอง';
    newName?: string;
    moveToRoomOrGroup?: string;
    note?: string;
  }) => Promise<{ success: boolean; updatedName: string; dbSaved?: boolean; error?: string }>;
  onBatchUpdateInventoryItems?: (
    items: Array<{
      targetType: 'drug' | 'bag' | 'cart' | 'ambulance' | 'room';
      itemId: string;
      itemName?: string;
      locationLabel?: string;
      roomId?: string;
      newExp?: string;
      subItemLabel?: string;
      lotNumber?: string;
      newQty?: string | number;
      newStatus?: 'ปกติ' | 'ผิดปกติ' | 'ไม่ปกติ' | 'ชำรุด' | 'ส่งคืน' | 'เก็บสำรอง';
      newName?: string;
      moveToRoomOrGroup?: string;
      note?: string;
    }>
  ) => Promise<{
    success: boolean;
    dbSaved: boolean;
    error?: string;
    updatedResults: Array<{
      targetType: 'drug' | 'bag' | 'cart' | 'ambulance' | 'room';
      itemId: string;
      updatedName: string;
      locationLabel: string;
      newExp?: string;
      subItemLabel?: string;
      changesSummary: string[];
    }>;
    failedItems: Array<{ name: string; reason: string }>;
    snapshot: AuraDataSnapshot;
  }>;
  onSaveWardMemory?: (entry: {
    triggerPhrase: string;
    meaning: string;
    category?: string;
    ruleType?: string;
  }) => Promise<{
    success: boolean;
    dbSaved: boolean;
    memoryItem?: WardAiMemoryItem;
    error?: string;
  }>;
  onAttachEquipmentPhotos?: (params: {
    mappings: Array<{
      imageIndex: number;
      equipmentId: string;
      detectedNumber?: string;
      equipmentName?: string;
    }>;
    attachments: Array<{ index: number; dataUrl: string; fileName?: string }>;
  }) => Promise<{
    updatedItems: Array<{
      roomId: string;
      equipmentId: string;
      equipmentName: string;
      detectedNumber: string;
      imageIndex: number;
    }>;
    failedItems: Array<{
      imageIndex: number;
      detectedNumber?: string;
      equipmentName?: string;
      reason: string;
    }>;
  }>;
  onBulkImportEquipment?: (
    items: Array<{
      orderNumber: string;
      assetCode?: string;
      sapCode?: string;
      name: string;
      brandModel?: string;
      price?: string | number;
      location?: string;
      status?: string;
      note?: string;
      isMarked?: boolean;
    }>
  ) => Promise<{
    importedCount: number;
    minOrder: string;
    maxOrder: string;
    markedItems: Array<{
      orderNumber: string;
      name: string;
      location?: string;
      status?: string;
      note?: string;
      isMarked?: boolean;
    }>;
    roomCounts: Record<string, number>;
  }>;
  onOpenReportModal?: (category?: 'bag' | 'cart' | 'ambulance' | 'eq' | 'drug', week?: number) => void;
  channels?: WardChannel[];
  trashItems?: TrashItemRecord[];
  onDeduplicateItems?: (targetCategory?: string) => Promise<{
    success: boolean;
    removedCount: number;
    removedLabels: string[];
    snapshot: AuraDataSnapshot;
    error?: string;
  }>;
  onRemoveExpiredItems?: (targetCategory?: string) => Promise<{
    success: boolean;
    removedCount: number;
    removedLabels: string[];
    snapshot: AuraDataSnapshot;
    error?: string;
  }>;
  onRestockDirectItems?: (arg: {
    targetCategory?: string;
    items: Array<{
      itemName: string;
      qty?: string | number;
      expDate?: string;
      lotNumber?: string;
      unit?: string;
    }>;
  }) => Promise<{
    success: boolean;
    updatedLabels: string[];
    requisitionId?: string;
    snapshot: AuraDataSnapshot;
  }>;
  onManageItemChecks?: (arg: {
    operation: 'mark_items' | 'bulk_pass' | 'clear_checks' | 'untick';
    categories?: string[];
    weeks?: number[];
    onlyUnchecked?: boolean;
    status?: string;
    items?: Array<{
      itemName: string;
      category?: string;
      roomId?: string;
      status?: string;
      note?: string;
    }>;
  }) => Promise<{
    success: boolean;
    updatedCount: number;
    summaryLines: string[];
    failedNames: string[];
    snapshot: AuraDataSnapshot;
  }>;
  onAssignPhotoToItems?: (arg: {
    mappings: Array<{
      imageIndex: number;
      itemName?: string;
      equipmentId?: string;
      orderNumber?: string;
      category?: string;
      roomId?: string;
    }>;
    attachments: Array<{ index: number; dataUrl: string; fileName?: string }>;
    autoMatchMissing?: boolean;
    targetCategory?: string;
  }) => Promise<{
    success: boolean;
    updatedItems: Array<{ label: string; categoryLabel: string }>;
    failedReasons: string[];
    snapshot: AuraDataSnapshot;
  }>;
  onBatchImportToCategory?: (arg: {
    targetCategory: 'bag' | 'cart' | 'ambulance' | 'drug' | 'equipment';
    items: Array<{
      name: string;
      expected?: string | number;
      actual?: string | number;
      qty?: string | number;
      unit?: string;
      groupName?: string;
      roomId?: string;
      exp?: string;
      lotNumber?: string;
      status?: string;
      issue?: string;
      note?: string;
      spec?: string;
    }>;
  }) => Promise<{
    success: boolean;
    importedCount: number;
    updatedCount: number;
    categoryLabel: string;
    targetCategory: 'bag' | 'cart' | 'ambulance' | 'drug' | 'equipment';
    snapshot: AuraDataSnapshot;
    error?: string;
  }>;
  onSwitchWard?: (code: string) => Promise<{ ok: boolean; wardId?: string; message?: string }>;
  onSetTheme?: (mode: 'dark' | 'light' | 'toggle') => void;
  onRestoreTrashItem?: (
    trashItem: TrashItemRecord,
    linkedAuditLogId?: string
  ) => Promise<{ ok: boolean; message: string }>;
  onOpenAdminCenter?: () => void;
  onOpenFriendsModal?: () => void;
  wardLocks?: {
    canDelete?: boolean;
    canEditStructure?: boolean;
    canExportSheets?: boolean;
    hasAdminAccess?: boolean;
  };
  currentView?: 'home' | 'drug_check' | 'room_check' | 'bag_check' | 'cart_check' | 'ambulance_check' | 'eq_overview' | 'users';
  isDarkMode?: boolean;
  isBottomBarVisible?: boolean;
  isAnyModalOpen?: boolean;
  hasUnreadAuraMessage?: boolean;
  onUnreadMessage?: () => void;
  onOpenChange?: (isOpen: boolean) => void;
  onClearTargetInventory?: (category: string) => void | Promise<void>;
  onPreviewImage?: (preview: {
    url: string;
    label?: string;
    images?: Array<{ url: string; label?: string }>;
    currentIndex?: number;
  }) => void;
}

interface PendingAttachmentItem {
  index: number;
  fileName: string;
  mimeType: string;
  base64: string;
  dataUrl: string;
  previewUrl: string;
  isPdf: boolean;
  sizeBytes: number;
}

interface ActionMeta {
  type: 'navigate' | 'open_file_picker' | 'open_report' | 'send_command';
  label: string;
  view?: 'home' | 'drug_check' | 'room_check' | 'bag_check' | 'cart_check' | 'ambulance_check' | 'eq_overview' | 'users';
  category?: 'medicine' | 'equipment' | 'bag' | 'cart' | 'ambulance';
  roomId?: string;
  reportCategory?: 'bag' | 'cart' | 'ambulance' | 'eq' | 'drug';
  reportWeek?: number;
  command?: string;
}

interface LabelScanCandidate {
  targetType: 'drug' | 'bag' | 'cart' | 'ambulance' | 'room';
  itemId: string;
  roomId?: string;
  displayName: string;
  locationLabel: string;
  currentExp: string;
  score?: number;
  matchedBy?: 'code' | 'exact' | 'alias' | 'fuzzy';
}

interface LabelScanEntry {
  scanned: LabelScanItem;
  candidates: LabelScanCandidate[];
  selectedCandidateIdx: number;
  editedExp: string;
  editedLot: string;
  nurseConfirmed?: boolean;
}

interface ChatMessage {
  id?: string;
  sender: 'ai' | 'user';
  text: string;
  timestamp: string;
  isCard?: boolean;
  image?: string;
  images?: string[];
  attachmentName?: string;
  isPdfAttachment?: boolean;
  actionBtn?: {
    label: string;
    onClick: () => void;
  };
  actionMeta?: ActionMeta;
  suggestedChoices?: string[];
  extractedItems?: any[];
  parsedItems?: any[];
  diffSummary?: {
    total: number;
    completeCount: number;
    diffCount: number;
    restockCount: number;
  };
  diffItems?: any[];
  restockItems?: any[];
  autoFillApplied?: boolean;
  restockApplied?: boolean;
  diffMode?: 'diff_only' | 'all';
  targetCategory?: 'bag' | 'cart' | 'ambulance' | 'drug';
  targetLocation?: string;
  targetName?: string;
  isConfirmationCard?: boolean;
  confirmationData?: {
    title: string;
    description: string;
    targetCat: string;
    status: 'pending' | 'confirmed' | 'cancelled';
    actionKind?: 'clear_inventory' | 'delete_all_equipment' | 'delete_specific_items';
    itemCount?: number;
    specificTargets?: Array<{
      targetType: 'drug' | 'bag' | 'cart' | 'ambulance' | 'room';
      itemId: string;
      roomId?: string;
      name: string;
      locationLabel: string;
      groupName?: string;
    }>;
  };
  handoverText?: string;
  undoSnapshot?: AuraDataSnapshot;
  undoApplied?: boolean;
  labelScanData?: {
    items: LabelScanEntry[];
    applied: boolean;
  };
  equipmentVerificationData?: {
    rows: VerificationEquipmentRow[];
    pageImages: VerificationPageImage[];
    applied: boolean;
    importedSummary?: {
      importedCount: number;
      minOrder: string;
      maxOrder: string;
    };
  };
  sources?: Array<{ title?: string; url: string }>;
  dbSaved?: boolean;
  detailTitle?: string;
  detailLines?: string[];
}

export const AuraAssistant: React.FC<AuraAssistantProps> = ({
  equipment = {},
  drugs = [],
  lists = {},
  globalChecks = {},
  stats = {},
  onAddItem,
  onDeleteItem,
  onNavigate,
  onBulkAutoCheck,
  onAutoFillChecks,
  onRestockRequest,
  onCaptureSnapshot,
  onRestoreSnapshot,
  onDirectClearInventory,
  onDeleteAllEquipment,
  onDeleteSpecificItems,
  onAddNewItem,
  onOpenSheetsDrawer,
  onUpdateInventoryItem,
  onBatchUpdateInventoryItems,
  onSaveWardMemory,
  onAttachEquipmentPhotos,
  onBulkImportEquipment,
  onOpenReportModal,
  channels = [],
  trashItems = [],
  onDeduplicateItems,
  onRemoveExpiredItems,
  onRestockDirectItems,
  onManageItemChecks,
  onAssignPhotoToItems,
  onBatchImportToCategory,
  onSwitchWard,
  onSetTheme,
  onRestoreTrashItem,
  onOpenAdminCenter,
  onOpenFriendsModal,
  wardLocks,
  currentView = 'home',
  isDarkMode = false,
  isBottomBarVisible = true,
  isAnyModalOpen = false,
  hasUnreadAuraMessage = false,
  onUnreadMessage,
  onOpenChange,
  onClearTargetInventory,
  onPreviewImage,
}) => {
  const {
    activeChannelId,
    activeChannel,
    userName,
    reRenderData,
  } = useDataContext();
  const [isOpen, setIsOpen] = useState(false);
  const isOpenRef = useRef(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const activeControllersRef = useRef<Set<AbortController>>(new Set());

  const isUserStoppedRef = useRef(false);

  const notifyUnreadIfClosed = () => {
    if (!isOpenRef.current) {
      onUnreadMessage?.();
    }
  };

  // 🧠 Real-time Ward AI Memory (Custom Glossary & Ward Rules)
  const [wardAiMemory, setWardAiMemory] = useState<WardAiMemoryItem[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const resolvedW = resolveWardId(activeChannelId);
      const raw = localStorage.getItem(`aura_ward_memory_${resolvedW}`);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    const resolvedW = resolveWardId(activeChannelId);
    try {
      const cached = localStorage.getItem(`aura_ward_memory_${resolvedW}`);
      if (cached) {
        setWardAiMemory(JSON.parse(cached));
      } else {
        setWardAiMemory([]);
      }
    } catch {
      setWardAiMemory([]);
    }
    const unsub = subscribeWardAiMemory(resolvedW, (items) => {
      setWardAiMemory(items);
      try {
        localStorage.setItem(`aura_ward_memory_${resolvedW}`, JSON.stringify(items));
      } catch {}
    });
    return () => unsub();
  }, [activeChannelId]);

  // ⏹️ ปุ่ม "หยุดประมวลผล"
  const handleStop = () => {
    isUserStoppedRef.current = true;
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    activeControllersRef.current.forEach((c) => {
      try {
        c.abort();
      } catch {}
    });
    activeControllersRef.current.clear();
    setIsLoading(false);
    setLiveProcessStep(null);
    setScanProgress(null);
  };

  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;

  useEffect(() => {
    isOpenRef.current = isOpen;
    if (onOpenChangeRef.current) onOpenChangeRef.current(isOpen);
  }, [isOpen]);

  const [isAnimating, setIsAnimating] = useState(false);
  const [viewportMetrics, setViewportMetrics] = useState<{
    height: number;
    offsetTop: number;
    isKeyboardOpen: boolean;
  } | null>(null);
  const [expandedDetailMsgs, setExpandedDetailMsgs] = useState<Record<number, boolean>>({});
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [uiNotice, setUiNotice] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const attachInputRef = useRef<HTMLInputElement>(null);
  const [pendingAttachments, setPendingAttachments] = useState<PendingAttachmentItem[]>([]);
  const [isProcessingAttachment, setIsProcessingAttachment] = useState(false);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const dragDepthRef = useRef(0);
  const [inputMessage, setInputMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [scanProgress, setScanProgress] = useState<{
    current: number;
    total: number;
    text: string;
  } | null>(null);
  const [dbActionStatus, setDbActionStatus] = useState<string | null>(null);
  const [liveProcessStep, setLiveProcessStep] = useState<'understand' | 'execute' | 'done' | null>(null);
  const recentReferencedItemsRef = useRef<
    Array<{ id: string; name: string; category: string; location?: string; exp?: string }>
  >([]);
  const updateRecentReferencedItems = (
    items: Array<{ id: string; name: string; category: string; location?: string; exp?: string }>
  ) => {
    if (!Array.isArray(items) || items.length === 0) return;
    const merged = [...items];
    recentReferencedItemsRef.current.forEach((existing) => {
      if (
        !merged.some(
          (m) =>
            (m.id && existing.id && m.id === existing.id) ||
            (m.name === existing.name && m.category === existing.category)
        )
      ) {
        merged.push(existing);
      }
    });
    recentReferencedItemsRef.current = merged.slice(0, 30);
  };
  const [copiedHandoverIdx, setCopiedHandoverIdx] = useState<number | null>(null);
  const [pendingScanMode, setPendingScanMode] = useState<
    'auto' | 'label' | 'audit-paper' | 'match-photos' | 'bulk-import'
  >('auto');
  const [pendingPhotoMatchSession, setPendingPhotoMatchSession] = useState<{
    totalImages: number;
    matched: Array<{
      imageIndex: number;
      orderNumber: string;
      detectedNumber: string;
      equipmentId: string;
      equipmentName: string;
      roomId: string;
      dataUrl: string;
      fileName?: string;
      unmatched?: boolean;
    }>;
    unmatched: Array<{
      imageIndex: number;
      orderNumber?: string;
      detectedNumber?: string;
      equipmentId?: string;
      equipmentName?: string;
      roomId?: string;
      dataUrl: string;
      fileName?: string;
      reason?: string;
    }>;
    allAttachments: Array<{ index: number; dataUrl: string; fileName?: string }>;
    snapshot?: any;
  } | null>(null);
  const [pendingUploadRecovery, setPendingUploadRecovery] = useState<AuraPendingPhotoUploadMetadata | null>(null);
  const [isResumingPendingUpload, setIsResumingPendingUpload] = useState<boolean>(false);
  const [verificationModalState, setVerificationModalState] = useState<{
    isOpen: boolean;
    messageId: string | null;
    rows: VerificationEquipmentRow[];
    pageImages: VerificationPageImage[];
  }>({
    isOpen: false,
    messageId: null,
    rows: [],
    pageImages: [],
  });
  const [isSavingVerifiedImport, setIsSavingVerifiedImport] = useState(false);

  useEffect(() => {
    if (!isOpen || typeof window === 'undefined' || !window.visualViewport) {
      setViewportMetrics(null);
      return;
    }
    const updateViewport = () => {
      const vv = window.visualViewport;
      if (!vv) return;
      const layoutHeight = window.innerHeight || document.documentElement.clientHeight || vv.height;
      const isKeyboardOpen = vv.height < layoutHeight * 0.85;
      setViewportMetrics({
        height: Math.round(vv.height),
        offsetTop: Math.round(vv.offsetTop),
        isKeyboardOpen,
      });
    };
    updateViewport();
    window.visualViewport.addEventListener('resize', updateViewport);
    window.visualViewport.addEventListener('scroll', updateViewport);
    return () => {
      window.visualViewport?.removeEventListener('resize', updateViewport);
      window.visualViewport?.removeEventListener('scroll', updateViewport);
    };
  }, [isOpen]);

  const [isListening, setIsListening] = useState(false);
  const [isVoiceEnabled, setIsVoiceEnabled] = useState(true);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const hasBriefedRef = useRef(false);

  const greetings = [
    'สวัสดีค่ะ น้องออร่าพร้อมช่วยเช็กสต็อก อ่านใบตรวจ หรือสแกนวันหมดอายุยา เลือกคำสั่งด้านล่างหรือส่งรูปได้เลยค่ะ',
  ];

  // 🌟 Concise Proactive Shift Briefing (ไม่กินพื้นที่หน้าจอ)
  const generateProactiveBriefing = (): { text: string; choices: string[] } => {
    const now = new Date();
    let expiringCount = 0;
    let lowStockCount = 0;

    (drugs || []).forEach((d: any) => {
      const expDate = d.expDate || d.exp;
      if (expDate && expDate !== '-') {
        const dObj = parseExpDateObj(expDate);
        if (dObj && Math.ceil((dObj.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)) <= 30) {
          expiringCount++;
        }
      }
      const currentQty = d.remaining ?? d.totalQty ?? 0;
      const minStock = d.minStock ?? 0;
      if (currentQty <= minStock && minStock > 0) {
        lowStockCount++;
      }
    });

    if (expiringCount > 0 || lowStockCount > 0) {
      return {
        text: `สวัสดีค่ะ น้องออร่าตรวจพบยาใกล้หมดอายุ ${expiringCount} รายการ และต่ำกว่าเกณฑ์ ${lowStockCount} รายการ เลือกคำสั่งด้านล่างหรือส่งรูปได้เลยค่ะ`,
        choices: [],
      };
    }

    return {
      text: greetings[0],
      choices: [],
    };
  };

  const channelChatKey = getChannelStorageKeys(activeChannelId).CHAT_HISTORY;
  const prevChannelIdRef = useRef<string>(activeChannelId);

  const loadChatHistoryForKey = (storageKey: string): ChatMessage[] => {
    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        const saved =
          window.sessionStorage.getItem(storageKey) ||
          (activeChannelId === 'master' ? window.sessionStorage.getItem(LEGACY_AURA_CHAT_SESSION_KEY) : null);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) {
            hasBriefedRef.current = parsed.length > 1;
            return parsed;
          }
        }
      }
    } catch {
      // Ignore corrupt sessionStorage
    }
    hasBriefedRef.current = false;
    const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    return [
      {
        sender: 'ai',
        text: greetings[0],
        timestamp: timeStr,
      },
    ];
  };

  const [messages, setMessages] = useState<ChatMessage[]>(() => loadChatHistoryForKey(channelChatKey));

  // 🔄 Switch Aura chat thread cleanly when activeChannelId changes (strict ward isolation)
  useEffect(() => {
    if (prevChannelIdRef.current !== activeChannelId) {
      prevChannelIdRef.current = activeChannelId;
      setPendingAttachments([]);
      setMessages(loadChatHistoryForKey(getChannelStorageKeys(activeChannelId).CHAT_HISTORY));
    }
  }, [activeChannelId]);

  // 💾 Persist Aura Chat History per channel into sessionStorage so switching wards preserves separate threads
  useEffect(() => {
    try {
      if (typeof window === 'undefined' || !window.sessionStorage) return;
      const key = getChannelStorageKeys(activeChannelId).CHAT_HISTORY;
      const serializable = messages.slice(-40).map((m) => {
        const { actionBtn, ...rest } = m;
        return rest;
      });
      try {
        window.sessionStorage.setItem(key, JSON.stringify(serializable));
      } catch {
        // QuotaExceededError fallback: strip heavy base64 images & keep latest undo snapshots
        const slim = serializable.map((m, idx) => ({
          ...m,
          image: undefined,
          images: undefined,
          equipmentVerificationData: m.equipmentVerificationData
            ? { ...m.equipmentVerificationData, pageImages: [] }
            : undefined,
          undoSnapshot: idx >= serializable.length - 3 ? m.undoSnapshot : undefined,
        }));
        window.sessionStorage.setItem(key, JSON.stringify(slim));
      }
    } catch {
      // Ignore storage failures
    }
  }, [messages, activeChannelId]);

  // อัปเดตข้อความทักทายแบบแจ้งเตือนเชิงรุกเมื่อเปิดระบบ (เฉพาะเมื่อยังไม่เคยมีประวัติแชตในเซสชันนี้)
  useEffect(() => {
    if (isOpen && !hasBriefedRef.current && messages.length <= 1 && (drugs.length > 0 || Object.keys(equipment).length > 0)) {
      hasBriefedRef.current = true;
      const briefing = generateProactiveBriefing();
      const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      setMessages([
        {
          sender: 'ai',
          text: briefing.text,
          timestamp: timeStr,
        },
      ]);
    }
  }, [isOpen, drugs, equipment, messages.length]);

  // 🛡️ Human-in-the-Loop Confirmation Card Helper
  const addConfirmationCard = (
    title: string,
    description: string,
    targetCat: string,
    options?: {
      actionKind?: 'clear_inventory' | 'delete_all_equipment' | 'delete_specific_items';
      itemCount?: number;
      specificTargets?: Array<{
        targetType: 'drug' | 'bag' | 'cart' | 'ambulance' | 'room';
        itemId: string;
        roomId?: string;
        name: string;
        locationLabel: string;
        groupName?: string;
      }>;
    }
  ) => {
    const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    setMessages((prev) => [
      ...prev,
      {
        sender: 'ai',
        text: description,
        timestamp: timeStr,
        isConfirmationCard: true,
        confirmationData: {
          title,
          description,
          targetCat,
          status: 'pending',
          actionKind: options?.actionKind || 'clear_inventory',
          itemCount: options?.itemCount,
          specificTargets: options?.specificTargets,
        },
      },
    ]);
    notifyUnreadIfClosed();
    speakText(
      options?.actionKind === 'delete_specific_items'
        ? `น้องออร่าพบ ${options.specificTargets?.length ?? 1} รายการที่ตรงกับคำสั่งค่ะ กดยืนยันเพื่อลบได้เลยนะคะ`
        : options?.actionKind === 'delete_all_equipment'
        ? `น้องออร่าขอทวนคำสั่งก่อนลบจริงนะคะ ต้องการลบครุภัณฑ์ทั้งหมด ${options.itemCount ?? 0} รายการออกจากฐานข้อมูลใช่ไหมคะ?`
        : `น้องออร่าขอทวนคำสั่งก่อนทำจริงนะคะ พี่พยาบาลต้องการล้างข้อมูลในหมวด ${targetCat} ใช่ไหมคะ?`
    );
  };

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const chatBodyRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<any>(null);
  const wasOpenRef = useRef<boolean>(false);
  const prevMsgCountRef = useRef<number>(messages.length);

  const scrollToBottomImmediate = () => {
    const el = chatBodyRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    } else {
      messagesEndRef.current?.scrollIntoView({ behavior: 'auto' });
    }
  };

  // Auto-resize textarea cleanly up to 5 lines (~132px)
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const nextH = Math.min(el.scrollHeight, 132);
    el.style.height = `${Math.max(40, nextH)}px`;
    el.style.overflowY = el.scrollHeight > 132 ? 'auto' : 'hidden';
  }, [inputMessage, isOpen]);

  // Force scroll to bottom immediately on open, on new message, or on keyboard/viewport resize
  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      return;
    }

    const justOpened = !wasOpenRef.current;
    wasOpenRef.current = true;
    const messageAdded = messages.length > prevMsgCountRef.current;
    prevMsgCountRef.current = messages.length;

    if (justOpened) {
      scrollToBottomImmediate();
      const raf = requestAnimationFrame(scrollToBottomImmediate);
      const t1 = setTimeout(scrollToBottomImmediate, 80);
      const t2 = setTimeout(scrollToBottomImmediate, 220);
      return () => {
        cancelAnimationFrame(raf);
        clearTimeout(t1);
        clearTimeout(t2);
      };
    }

    const container = chatBodyRef.current;
    const isNearBottom = !container
      ? true
      : container.scrollHeight - container.scrollTop - container.clientHeight < 180;

    if (messageAdded || isNearBottom || liveProcessStep !== null || Boolean(dbActionStatus) || viewportMetrics?.isKeyboardOpen) {
      const raf = requestAnimationFrame(() => {
        if (container) {
          container.scrollTop = container.scrollHeight;
        } else {
          messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
        }
      });
      return () => cancelAnimationFrame(raf);
    }
  }, [messages, isOpen, viewportMetrics?.height, viewportMetrics?.isKeyboardOpen, liveProcessStep, dbActionStatus]);

  // Load available voices
  useEffect(() => {
    const updateVoices = () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        setVoices(window.speechSynthesis.getVoices());
      }
    };
    updateVoices();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.onvoiceschanged = updateVoices;
    }
  }, []);

  // Stop speech when assistant unmounts
  useEffect(() => {
    return () => {
      stopSpeech();
    };
  }, []);

  // Check for pending photo upload recovery on modal open
  useEffect(() => {
    if (isOpen) {
      const meta = getPendingPhotoMetadata();
      if (meta && meta.completedCount < meta.totalImages) {
        setPendingUploadRecovery(meta);
      } else {
        setPendingUploadRecovery(null);
      }
    }
  }, [isOpen]);

  // Listen to Escape key to close modal & stop speech
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        handleClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  // Speech Recognition setup
  useEffect(() => {
    const SpeechRecognitionAPI =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (SpeechRecognitionAPI) {
      const recognition = new SpeechRecognitionAPI();
      recognition.lang = 'th-TH';
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;

      recognition.onresult = (event: any) => {
        const speechText = event.results[0][0].transcript;
        setInputMessage('');
        setIsListening(false);
        processCommand(speechText);
      };

      recognition.onerror = (event: any) => {
        console.warn('Speech recognition error:', event.error);
        setIsListening(false);
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = recognition;
    }
  }, [equipment, drugs, lists]);

  const toggleListen = () => {
    if (!recognitionRef.current) {
      setUiNotice('เบราว์เซอร์นี้ไม่รองรับระบบสั่งการด้วยเสียง (Speech Recognition)');
      setTimeout(() => setUiNotice(null), 3500);
      return;
    }
    if (isListening) {
      recognitionRef.current.stop();
      setIsListening(false);
    } else {
      try {
        recognitionRef.current.start();
        setIsListening(true);
      } catch (e) {
        console.warn('Speech recognition start error:', e);
        setIsListening(false);
      }
    }
  };

  const handleToggleVoice = () => {
    const nextState = !isVoiceEnabled;
    setIsVoiceEnabled(nextState);
    if (!nextState) {
      stopSpeech();
    }
  };

  const speakText = (text: string) => {
    if (!isVoiceEnabled) {
      stopSpeech();
      return;
    }
    speakWithAura(text, voices);
  };

  const handleImageSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    void handleAttachFileSelect(event);
  };

  const processIncomingFiles = async (files: File[]) => {
    if (!files || files.length === 0) return;
    if (isLoading || dbActionStatus || isProcessingAttachment) return;

    const supportedFiles = files.filter((file) => {
      const mime = (file.type || '').toLowerCase();
      return (
        mime.startsWith('image/') ||
        mime === 'application/pdf' ||
        /\.(jpe?g|png|webp|heic|heif|bmp|gif|pdf)$/i.test(file.name || '')
      );
    });

    if (supportedFiles.length === 0) {
      setUiNotice('รองรับเฉพาะไฟล์รูปภาพ (JPG, PNG, WEBP) และเอกสาร PDF เท่านั้นค่ะ');
      setTimeout(() => setUiNotice(null), 4000);
      return;
    }

    const MAX_ATTACHMENTS = 100;
    const remainingSlots = Math.max(0, MAX_ATTACHMENTS - pendingAttachments.length);
    if (remainingSlots === 0) {
      setUiNotice(`แนบไฟล์ได้สูงสุดครั้งละ ${MAX_ATTACHMENTS} ไฟล์นะคะ`);
      setTimeout(() => setUiNotice(null), 4000);
      return;
    }

    const filesToProcess = supportedFiles.slice(0, remainingSlots);
    setIsProcessingAttachment(true);
    try {
      const newlyPrepared: PendingAttachmentItem[] = [];
      for (const file of filesToProcess) {
        // High-resolution OCR mode: max 2048px at quality 0.88 so dense medical tables remain sharp
        const prepared = await prepareAttachmentForAura(file, 2048, 0.88);
        newlyPrepared.push({
          index: pendingAttachments.length + newlyPrepared.length,
          fileName: prepared.fileName,
          mimeType: prepared.mimeType,
          base64: prepared.base64,
          dataUrl: prepared.dataUrl,
          previewUrl: prepared.isPdf ? '' : prepared.dataUrl,
          isPdf: prepared.isPdf,
          sizeBytes: file.size,
        });
      }

      setPendingAttachments((prev) => {
        const combined = [...prev, ...newlyPrepared].slice(0, MAX_ATTACHMENTS);
        return combined.map((item, idx) => ({ ...item, index: idx }));
      });
    } catch (err: any) {
      console.error('Attachment preparation error:', err);
      setUiNotice('ไม่สามารถเตรียมไฟล์แนบได้ กรุณาลองเลือกไฟล์ใหม่อีกครั้งค่ะ');
      setTimeout(() => setUiNotice(null), 4000);
    } finally {
      setIsProcessingAttachment(false);
    }
  };

  const handleAttachFileSelect = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    await processIncomingFiles(files);
  };

  const handleClipboardPaste = (e: React.ClipboardEvent) => {
    const clipboard = e.clipboardData;
    if (!clipboard) return;
    const imageFiles: File[] = [];
    if (clipboard.items && clipboard.items.length > 0) {
      Array.from(clipboard.items).forEach((item) => {
        if (item.kind === 'file' && item.type.startsWith('image/')) {
          const f = item.getAsFile();
          if (f) imageFiles.push(f);
        }
      });
    }
    if (imageFiles.length === 0 && clipboard.files && clipboard.files.length > 0) {
      Array.from(clipboard.files).forEach((f) => {
        if ((f.type || '').startsWith('image/') || f.type === 'application/pdf') {
          imageFiles.push(f);
        }
      });
    }
    if (imageFiles.length > 0) {
      e.preventDefault();
      e.stopPropagation();
      void processIncomingFiles(imageFiles);
    }
  };

  const handlePanelDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    if (e.dataTransfer?.types && Array.from(e.dataTransfer.types).includes('Files')) {
      e.preventDefault();
      e.stopPropagation();
      dragDepthRef.current += 1;
      setIsDraggingOver(true);
    }
  };

  const handlePanelDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (e.dataTransfer?.types && Array.from(e.dataTransfer.types).includes('Files')) {
      e.preventDefault();
      e.stopPropagation();
      if (!isDraggingOver) setIsDraggingOver(true);
    }
  };

  const handlePanelDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDraggingOver(false);
    }
  };

  const handlePanelDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = 0;
    setIsDraggingOver(false);
    const files = Array.from(e.dataTransfer?.files || []);
    if (files.length > 0) {
      void processIncomingFiles(files);
    }
  };

  const handleClearPendingAttachments = () => {
    setPendingAttachments([]);
  };

  const handleRemovePendingAttachment = (indexToRemove: number) => {
    setPendingAttachments((prev) =>
      prev
        .filter((_, idx) => idx !== indexToRemove)
        .map((item, idx) => ({ ...item, index: idx }))
    );
  };

  const renderPhotoMatchConfirmationCard = () => {
    if (!pendingPhotoMatchSession) return null;

    return (
      <div className="mx-3 my-2 p-3.5 rounded-2xl bg-white dark:bg-[#1E1F20] border-2 border-blue-400 dark:border-blue-500/50 shadow-lg animate-in fade-in slide-in-from-bottom-2">
        <div className="flex items-center justify-between pb-2.5 border-b border-slate-200 dark:border-white/10">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-300 flex items-center justify-center">
              <Camera size={18} />
            </div>
            <div>
              <h4 className="text-xs font-bold text-slate-800 dark:text-white">
                📸 ตรวจพบและจับคู่รูปภาพครุภัณฑ์
              </h4>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                จับคู่สำเร็จ {pendingPhotoMatchSession.matched.length} จาก {pendingPhotoMatchSession.totalImages} รูป
                {pendingPhotoMatchSession.unmatched.length > 0 && (
                  <span className="text-amber-500 font-bold ml-1">
                    (รอระบุลำดับ {pendingPhotoMatchSession.unmatched.length} รูป)
                  </span>
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setPendingPhotoMatchSession(null)}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition cursor-pointer"
            title="ปิด"
          >
            <X size={16} />
          </button>
        </div>

        {/* Unmatched photos alert & dropdown selection */}
        {pendingPhotoMatchSession.unmatched.length > 0 && (
          <div className="mt-2.5 p-2.5 rounded-xl bg-amber-50/90 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/40 text-xs">
            <div className="flex items-center gap-1.5 font-bold text-amber-800 dark:text-amber-300 mb-2">
              <AlertTriangle size={14} className="shrink-0" />
              <span>
                มี {pendingPhotoMatchSession.unmatched.length} รูปที่อ่านตัวเลขไม่ชัดเจน โปรดเลือกลำดับครุภัณฑ์:
              </span>
            </div>
            <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
              {pendingPhotoMatchSession.unmatched.map((unm, uIdx) => (
                <div
                  key={`unm_${unm.imageIndex}_${uIdx}`}
                  className="flex items-center gap-2.5 p-2 rounded-lg bg-white dark:bg-[#131314] border border-amber-200/80 dark:border-amber-900/40"
                >
                  <img
                    src={unm.dataUrl}
                    alt="unmatched"
                    onClick={() =>
                      onPreviewImage?.({
                        url: unm.dataUrl,
                        label: `รูปที่ #${unm.imageIndex + 1} (${unm.fileName || 'ไม่ทราบเลข'})`,
                      })
                    }
                    className="w-12 h-12 object-cover rounded-lg border border-slate-200 dark:border-white/10 shrink-0 cursor-pointer hover:opacity-80 transition"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200 truncate">
                      รูป #{unm.imageIndex + 1} {unm.fileName ? `(${unm.fileName})` : ''}
                    </div>
                    <select
                      value={unm.equipmentId || ''}
                      onChange={(e) => {
                        const selId = e.target.value;
                        const foundEq = allEquipmentOptions.find((o: any) => o.id === selId);
                        if (foundEq) {
                          setPendingPhotoMatchSession((prev) => {
                            if (!prev) return null;
                            const newlyMatched = {
                              imageIndex: unm.imageIndex,
                              equipmentId: foundEq.id,
                              equipmentName: foundEq.name,
                              orderNumber: foundEq.no,
                              detectedNumber: foundEq.no,
                              roomId: foundEq.roomId,
                              dataUrl: unm.dataUrl,
                              fileName: unm.fileName,
                              unmatched: false,
                            };
                            return {
                              ...prev,
                              matched: [...prev.matched, newlyMatched],
                              unmatched: prev.unmatched.filter((_, idx) => idx !== uIdx),
                            };
                          });
                        }
                      }}
                      className="mt-1 w-full text-[11px] px-2 py-1 rounded-lg border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#1E1F20] text-slate-800 dark:text-slate-100 font-medium focus:ring-1 focus:ring-blue-500"
                    >
                      <option value="">-- แตะเพื่อเลือกลำดับครุภัณฑ์ --</option>
                      {allEquipmentOptions.map((opt: any) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Matched photos list */}
        {pendingPhotoMatchSession.matched.length > 0 && (
          <div className="mt-2.5">
            <div className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1 mb-1.5">
              <CheckCircle2 size={13} />
              <span>รายการที่จับคู่เรียบร้อย ({pendingPhotoMatchSession.matched.length} รูป):</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-44 overflow-y-auto pr-1">
              {pendingPhotoMatchSession.matched.map((mItem, mIdx) => (
                <div
                  key={`matched_${mItem.imageIndex}_${mIdx}`}
                  className="flex items-center gap-2 p-1.5 rounded-xl bg-slate-50 dark:bg-[#131314] border border-slate-200 dark:border-white/10 text-xs"
                >
                  <img
                    src={mItem.dataUrl}
                    alt={mItem.equipmentName}
                    onClick={() =>
                      onPreviewImage?.({
                        url: mItem.dataUrl,
                        label: `${mItem.orderNumber}: ${mItem.equipmentName}`,
                      })
                    }
                    className="w-9 h-9 object-cover rounded-lg border border-slate-200 dark:border-white/10 shrink-0 cursor-pointer hover:opacity-80 transition"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1">
                      <span className="px-1.5 py-0.2 rounded bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 font-bold text-[10px]">
                        #{mItem.orderNumber || mItem.detectedNumber || '-'}
                      </span>
                      <span className="text-[10px] text-slate-400 uppercase font-mono">[{mItem.roomId}]</span>
                    </div>
                    <div className="text-[11px] font-semibold text-slate-800 dark:text-slate-100 truncate mt-0.5">
                      {mItem.equipmentName}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Action Buttons */}
        <div className="mt-3 pt-2.5 border-t border-slate-200 dark:border-white/10 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setPendingPhotoMatchSession(null)}
            className="px-3 py-1.5 rounded-xl border border-slate-300 dark:border-white/10 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 transition cursor-pointer"
          >
            ยกเลิก
          </button>

          <button
            type="button"
            disabled={pendingPhotoMatchSession.matched.length === 0 || Boolean(dbActionStatus)}
            onClick={handleConfirmPhotoMatch}
            className="flex-1 flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-98 text-white text-xs font-bold shadow-md transition cursor-pointer disabled:opacity-50"
          >
            <Check size={14} />
            <span>ยืนยันบันทึกรูปภาพ ({pendingPhotoMatchSession.matched.length} รายการ)</span>
          </button>
        </div>
      </div>
    );
  };

  const handleResumePendingUpload = async () => {
    if (isResumingPendingUpload) return;
    setIsResumingPendingUpload(true);
    try {
      const session = await getFullPendingPhotoSession();
      if (!session || !session.attachments || session.attachments.length === 0) {
        setPendingUploadRecovery(null);
        setIsResumingPendingUpload(false);
        return;
      }

      const totalImages = session.totalImages;
      const BATCH_SIZE = 10;
      const totalBatches = Math.ceil(totalImages / BATCH_SIZE);
      const collectedMappings = [...(session.collectedMappings || [])];
      const resumeStartBatch = Math.min(totalBatches, session.completedBatches || 0);

      const progressMsgId = `photo_match_resume_${Date.now()}`;
      const progressTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

      setMessages((prev) => [
        ...prev,
        {
          id: progressMsgId,
          sender: 'ai',
          text: `⏳ กำลังดำเนินการต่อจากชุดที่ ${resumeStartBatch + 1}/${totalBatches} (${totalImages} รูป)...`,
          timestamp: progressTime,
        },
      ]);

      const updateProgressBubble = (newText: string, extra?: Partial<ChatMessage>) => {
        setMessages((prev) =>
          prev.map((m) => (m.id === progressMsgId ? { ...m, text: newText, ...extra } : m))
        );
      };

      const compactAppContext = {
        currentRoute: currentView,
        activeChannel: activeChannel?.name || 'คลินิกวิสัญญี (Master)',
        emergencySummary: {
          bagCount: lists?.bag?.groups ? Object.values(lists.bag.groups).flat().length : 0,
          cartCount: lists?.cart?.groups ? Object.values(lists.cart.groups).flat().length : 0,
          ambulanceCount: lists?.ambulance?.groups ? Object.values(lists.ambulance.groups).flat().length : 0,
        },
      };
      const requestContext = buildAuraLiveContext(drugs, equipment, lists, globalChecks);

      for (let b = resumeStartBatch; b < totalBatches; b++) {
        if (isUserStoppedRef.current) break;
        const bStart = b * BATCH_SIZE;
        const bEnd = Math.min(totalImages, (b + 1) * BATCH_SIZE);
        const batchItems = session.attachments.slice(bStart, bEnd);

        setScanProgress({
          current: b + 1,
          total: totalBatches,
          text: `กำลังวิเคราะห์รูปภาพชุดที่ ${b + 1}/${totalBatches} (รูปที่ ${bStart + 1}-${bEnd} จาก ${totalImages} รูป)...`,
        });
        updateProgressBubble(
          `⏳ กำลังวิเคราะห์รูปภาพชุดที่ ${b + 1}/${totalBatches} (รูปที่ ${bStart + 1}-${bEnd} จาก ${totalImages} รูป)...`
        );

        const batchResult = await executePhotoMatchBatchWithRetry(
          batchItems,
          bStart,
          session.query || 'วิเคราะห์และจับคู่รูปภาพครุภัณฑ์ตามหมายเลขกำกับ',
          compactAppContext,
          requestContext,
          activeChannel?.name || 'คลินิกวิสัญญี (Master)'
        );

        collectedMappings.push(...batchResult.mappings);

        await savePendingPhotoSession(
          {
            sessionId: session.sessionId,
            timestamp: Date.now(),
            query: session.query,
            totalImages,
            completedBatches: b + 1,
            totalBatches,
            completedCount: bEnd,
            collectedMappings,
            itemsMeta: session.attachments.map((att, idx) => ({
              index: idx,
              fileName: att.fileName,
              completed: idx < bEnd,
            })),
          },
          session.attachments
        );
      }

      const mappingByIndex = new Map<number, any>();
      collectedMappings.forEach((m) => {
        mappingByIndex.set(Number(m.imageIndex), m);
      });

      const matchedList: any[] = [];
      const unmatchedList: any[] = [];

      session.attachments.forEach((att, idx) => {
        const m = mappingByIndex.get(idx);
        const targetNum = String(m?.orderNumber || m?.detectedNumber || '').trim();
        const targetNumInt = parseInt(targetNum, 10);
        const targetId = String(m?.equipmentId || '').trim();

        let foundEq: any = null;
        let foundRoom = '';

        if (targetId) {
          for (const [rId, rItems] of Object.entries(equipment || {})) {
            const match = ((rItems as any[]) || []).find((it: any) => it.id === targetId);
            if (match) {
              foundEq = match;
              foundRoom = rId;
              break;
            }
          }
        }

        if (!foundEq && targetNum) {
          for (const [rId, rItems] of Object.entries(equipment || {})) {
            const match = ((rItems as any[]) || []).find((it: any) => {
              const itNo = String(it.no ?? '').trim();
              const itOrder = String(it.orderNumber ?? '').trim();
              const itCode = String(it.code || it.assetCode || '').trim();
              const itSap = String(it.sap || it.sapCode || '').trim();
              if (itOrder === targetNum || itNo === targetNum || itCode === targetNum || itSap === targetNum) {
                return true;
              }
              if (!Number.isNaN(targetNumInt) && targetNumInt > 0) {
                return parseInt(itNo, 10) === targetNumInt || parseInt(itOrder, 10) === targetNumInt;
              }
              return false;
            });
            if (match) {
              foundEq = match;
              foundRoom = rId;
              break;
            }
          }
        }

        if (foundEq && !m?.unmatched) {
          matchedList.push({
            imageIndex: idx,
            orderNumber: targetNum || String(foundEq.orderNumber || foundEq.no || '-'),
            detectedNumber: targetNum || String(foundEq.orderNumber || foundEq.no || '-'),
            equipmentId: foundEq.id,
            equipmentName: foundEq.name,
            roomId: foundRoom,
            dataUrl: att.dataUrl || `data:${att.mimeType};base64,${att.base64}`,
            fileName: att.fileName,
            unmatched: false,
          });
        } else {
          unmatchedList.push({
            imageIndex: idx,
            orderNumber: targetNum || '',
            detectedNumber: targetNum || '',
            equipmentId: '',
            equipmentName: '',
            roomId: '',
            dataUrl: att.dataUrl || `data:${att.mimeType};base64,${att.base64}`,
            fileName: att.fileName,
            reason: m?.reason || 'อ่านตัวเลขไม่ชัดเจนหรือไม่พบในระบบ',
          });
        }
      });

      setPendingPhotoMatchSession({
        totalImages,
        matched: matchedList,
        unmatched: unmatchedList,
        allAttachments: session.attachments.map((att, idx) => ({
          index: idx,
          dataUrl: att.dataUrl || `data:${att.mimeType};base64,${att.base64}`,
          fileName: att.fileName,
        })),
      });

      updateProgressBubble(
        `📸 ดำเนินการต่อครบทั้ง ${totalImages} รูปภาพเรียบร้อยแล้วค่ะ! ✨🌸\n` +
          `• ตรวจพบและจับคู่สำเร็จ: ${matchedList.length}/${totalImages} รายการ\n` +
          (unmatchedList.length > 0 ? `• ต้องระบุลำดับเอง: ${unmatchedList.length} รูป\n` : '') +
          `\nโปรดตรวจสอบรายการในกล่องยืนยันด้านล่างนะคะ 🎀`
      );

      await clearPendingPhotoSession();
      setPendingUploadRecovery(null);
    } catch (err: any) {
      console.error('[Aura] Resume pending upload error:', err);
    } finally {
      setIsResumingPendingUpload(false);
      setIsLoading(false);
      setScanProgress(null);
    }
  };

  const renderPendingUploadRecoveryCard = () => {
    if (!pendingUploadRecovery) return null;

    return (
      <div className="mx-3 my-2.5 p-3.5 rounded-2xl bg-amber-50 dark:bg-[#1E1F20] border-2 border-amber-400 dark:border-amber-500/50 shadow-md animate-in fade-in">
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex items-start gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
              <Camera size={18} />
            </div>
            <div>
              <h4 className="text-xs font-bold text-slate-800 dark:text-white">
                📋 มีงานวิเคราะห์รูปภาพค้างอยู่
              </h4>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                ประมวลผลแล้ว {pendingUploadRecovery.completedCount} จากทั้งหมด {pendingUploadRecovery.totalImages} รูป
                ({pendingUploadRecovery.totalImages - pendingUploadRecovery.completedCount} รูปที่เหลือ)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={async () => {
              await clearPendingPhotoSession();
              setPendingUploadRecovery(null);
            }}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-white/10 cursor-pointer"
            title="ยกเลิกงานนี้"
          >
            <X size={15} />
          </button>
        </div>

        <div className="mt-3 flex items-center gap-2">
          <button
            type="button"
            disabled={isResumingPendingUpload}
            onClick={handleResumePendingUpload}
            className="flex-1 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-xs transition cursor-pointer active:scale-95 disabled:opacity-50"
          >
            {isResumingPendingUpload ? (
              <>
                <Loader2 size={14} className="animate-spin" />
                <span>กำลังดำเนินการต่อ...</span>
              </>
            ) : (
              <>
                <RotateCw size={14} />
                <span>ดำเนินการต่อจากรูปที่ค้างอยู่</span>
              </>
            )}
          </button>
          <button
            type="button"
            disabled={isResumingPendingUpload}
            onClick={async () => {
              await clearPendingPhotoSession();
              setPendingUploadRecovery(null);
            }}
            className="px-3 py-2 rounded-xl bg-slate-200 dark:bg-white/10 hover:bg-slate-300 dark:hover:bg-white/20 text-slate-700 dark:text-slate-200 font-bold text-xs transition cursor-pointer"
          >
            ยกเลิก
          </button>
        </div>
      </div>
    );
  };

  const handleRotatePendingAttachment = async (targetIdx: number) => {
    const target = pendingAttachments[targetIdx];
    if (!target || target.isPdf || isProcessingAttachment || isLoading || dbActionStatus) return;
    setIsProcessingAttachment(true);
    try {
      const rotatedDataUrl = await rotateImageDegrees(target.dataUrl, 90);
      const rotatedBase64 = rotatedDataUrl.replace(/^data:[^;]+;base64,/i, '');
      setPendingAttachments((prev) =>
        prev.map((item, idx) =>
          idx === targetIdx
            ? {
                ...item,
                mimeType: 'image/jpeg',
                base64: rotatedBase64,
                dataUrl: rotatedDataUrl,
                previewUrl: rotatedDataUrl,
              }
            : item
        )
      );
    } catch (err) {
      console.warn('Pending attachment rotate error:', err);
      setUiNotice('ไม่สามารถหมุนรูปภาพได้ กรุณาลองใหม่อีกครั้งค่ะ');
      setTimeout(() => setUiNotice(null), 3500);
    } finally {
      setIsProcessingAttachment(false);
    }
  };

  const buildUnifiedCatalog = () => {
    const entries: Array<{
      targetType: 'drug' | 'bag' | 'cart' | 'ambulance' | 'room';
      itemId: string;
      roomId?: string;
      groupName?: string;
      no?: string;
      name: string;
      spec: string;
      qtyText: string;
      unit: string;
      exp: string;
      note: string;
      locationLabel: string;
      status?: string;
      codes?: string[];
      subItems?: string[];
      subExps?: Array<{ label?: string; exp?: string; hasNoExp?: boolean }>;
    }> = [];

    (drugs || []).forEach((d: any) => {
      if (!d?.name) return;
      entries.push({
        targetType: 'drug',
        itemId: d.id,
        name: d.name,
        spec: d.spec || '',
        qtyText: String(d.remaining ?? d.totalQty ?? 0),
        unit: d.unit || 'Amp/ขวด',
        exp: d.expDate || d.exp || '-',
        note: d.note || '',
        locationLabel: 'คลังยาวิสัญญี',
        codes: [d.tmtCode, d.hospitalDrugCode, d.barcode, d.id].filter(Boolean),
      });
    });

    (['bag', 'cart', 'ambulance'] as const).forEach((cat) => {
      const catChecks = globalChecks?.[cat] || {};
      const catLabel =
        cat === 'bag' ? 'กระเป๋าฉุกเฉิน' : cat === 'ambulance' ? 'รถพยาบาลฉุกเฉิน' : 'รถฉุกเฉิน';
      const groups = lists?.[cat]?.groups || {};
      Object.entries(groups).forEach(([gName, gItems]: [string, any]) => {
        (gItems || []).forEach((it: any, idx: number) => {
          if (isJunkEquipmentRecord(it.name, it.id)) return;
          const itemKey = it.id || `${cat}_${gName}_${idx}`;
          const chk = catChecks[itemKey] || {};
          entries.push({
            targetType: cat,
            itemId: itemKey,
            groupName: gName,
            no: String(it.no || idx + 1),
            name: it.name,
            spec: it.spec || '',
            qtyText: String(it.unitText || it.qty || '1'),
            unit: '',
            exp: chk.exp || it.exp || '-',
            note: chk.note || it.note || '',
            locationLabel: `${catLabel} (${gName})`,
            status: chk.result || 'รอตรวจ',
            codes: [it.code, it.id, it.no ? String(it.no) : ''].filter(Boolean),
            subItems: Array.isArray(it.subItems) ? it.subItems : undefined,
            subExps: Array.isArray(it.subExps) ? it.subExps : undefined,
          });
        });
      });
    });

    Object.entries(equipment || {}).forEach(([roomId, roomItems]) => {
      const roomChecks = globalChecks?.[roomId] || {};
      (roomItems || []).forEach((eq: any, idx: number) => {
        if (isJunkEquipmentRecord(eq.name, eq.id)) return;
        const itemKey = eq.id || `${roomId}_${idx}`;
        const chk = roomChecks[itemKey] || {};
        entries.push({
          targetType: 'room',
          itemId: itemKey,
          roomId,
          no: String(eq.orderNumber ?? eq.no ?? idx + 1),
          name: eq.name,
          spec: eq.spec || '',
          qtyText: String(eq.unitText || eq.qty || '1'),
          unit: '',
          exp: chk.exp || eq.exp || '-',
          note: chk.note || eq.note || '',
          locationLabel: `ห้องผ่าตัด ${roomId.toUpperCase()}`,
          status: chk.result || 'รอตรวจ',
          codes: [eq.code, eq.sap, eq.orderNumber, eq.no, eq.id].filter(Boolean),
        });
      });
    });

    return entries;
  };

  const buildLabelScanData = (scannedItems: LabelScanItem[]) => {
    const catalog = buildUnifiedCatalog();
    const mapped: LabelScanEntry[] = scannedItems.map((sc) => {
      const searchStr = `${sc.itemName || ''} ${sc.sizeOrSpec || ''}`.trim();
      const fuzzyMatches = findFuzzyDrugOrItemMatches(searchStr, catalog, {
        getName: (c) => c.name,
        getSpec: (c) => c.spec,
        getCodes: (c) => c.codes || [],
        minScore: 40,
      });

      const candidates: LabelScanCandidate[] =
        fuzzyMatches.length > 0
          ? fuzzyMatches.slice(0, 6).map((res) => ({
              targetType: res.item.targetType,
              itemId: res.item.itemId,
              roomId: res.item.roomId,
              displayName: `${res.item.name}${res.item.spec ? ` (${res.item.spec})` : ''}`,
              locationLabel: res.item.locationLabel,
              currentExp: res.item.exp || '-',
              score: res.score,
              matchedBy: res.matchedBy,
            }))
          : findBestMedicalMatches(searchStr, catalog, (c) => c.name, (c) => c.spec)
              .slice(0, 6)
              .map((m) => ({
                targetType: m.targetType,
                itemId: m.itemId,
                roomId: m.roomId,
                displayName: `${m.name}${m.spec ? ` (${m.spec})` : ''}`,
                locationLabel: m.locationLabel,
                currentExp: m.exp || '-',
                score: 65,
                matchedBy: 'fuzzy',
              }));

      const normalized = sc.expDate && sc.expDate !== '-' ? normalizeExpDate(sc.expDate).expDate : '';
      return {
        scanned: sc,
        candidates,
        selectedCandidateIdx: 0,
        editedExp: sc.expDate && /^\d{4}-\d{2}-\d{2}$/.test(sc.expDate) ? sc.expDate : normalized || '',
        editedLot: sc.lotNumber || '',
        nurseConfirmed: false,
      };
    });
    return { items: mapped, applied: false };
  };

  const handleSendImageMessage = async (
    imageFile: File,
    userInstruction?: string,
    scanModeArg: boolean | 'auto' | 'label' | 'audit-paper' = 'auto'
  ) => {
    if (isLoading || dbActionStatus) return;

    const resolvedMode: 'auto' | 'audit-paper' | 'scan-label' =
      scanModeArg === true || scanModeArg === 'label'
        ? 'scan-label'
        : scanModeArg === 'audit-paper'
        ? 'audit-paper'
        : 'auto';

    setIsLoading(true);
    setScanProgress({
      current: 15,
      total: 100,
      text: '1/2 กำลังปรับความคมชัดและย่อขนาดไฟล์...',
    });

    const isPdfFile =
      imageFile.type === 'application/pdf' || /\.pdf$/i.test(imageFile.name || '');
    let preparedDataUrl = '';
    try {
      if (isPdfFile) {
        const prep = await prepareAttachmentForAura(imageFile, 2048, 0.88);
        preparedDataUrl = prep.dataUrl;
      } else {
        preparedDataUrl = await compressImageToBase64(imageFile, 2048, 0.88, 3_500_000);
      }
    } catch (e) {
      console.error('Compression error:', e);
      preparedDataUrl = await new Promise((resolve) => {
        const reader = new FileReader();
        reader.readAsDataURL(imageFile);
        reader.onload = () => resolve(reader.result as string);
      });
    }

    const userTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    setMessages((prev) => [
      ...prev,
      {
        sender: 'user',
        text: userInstruction
          ? `${resolvedMode === 'scan-label' ? 'ส่งฉลากยา' : 'ส่งไฟล์'}: "${userInstruction}"`
          : isPdfFile
          ? `ส่งไฟล์ PDF: ${imageFile.name}`
          : resolvedMode === 'scan-label'
          ? 'ส่งรูปฉลากยาเพื่อเช็กวันหมดอายุ'
          : resolvedMode === 'audit-paper'
          ? 'ส่งรูปใบตรวจเช็กเพื่ออ่านข้อมูล'
          : 'ส่งรูปภาพให้น้องออร่าตรวจสอบ',
        timestamp: userTime,
        image: isPdfFile ? undefined : preparedDataUrl,
        attachmentName: isPdfFile ? imageFile.name : undefined,
        isPdfAttachment: isPdfFile,
      },
    ]);

    setScanProgress({
      current: 45,
      total: 100,
      text: '2/2 น้องออร่ากำลังอ่านข้อมูลและจับคู่รายการ...',
    });

    const progressTimer = setInterval(() => {
      setScanProgress((prev) => {
        const next = Math.min(92, (prev?.current || 45) + 7);
        return {
          current: next,
          total: 100,
          text: `2/2 น้องออร่ากำลังอ่านข้อมูลและจับคู่รายการ... (${next}%)`,
        };
      });
    }, 400);

    try {
      const catalog = buildUnifiedCatalog();
      const visionResult = await smartVisionScan(preparedDataUrl, resolvedMode, catalog);

      if (visionResult.success && visionResult.items.length > 0) {
        clearInterval(progressTimer);
        setScanProgress({
          current: 100,
          total: 100,
          text: 'อ่านข้อมูลสำเร็จเรียบร้อยแล้วค่ะ',
        });

        const replyTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

        if (visionResult.detectedType === 'drug_label') {
          const mappedLabelItems: LabelScanItem[] = visionResult.items.map((it) => ({
            itemName: it.name,
            expDate: it.expiryDate || '-',
            lotNumber: it.lotNumber || '',
            confidenceNote: it.note || '',
          }));
          const labelScanData = buildLabelScanData(mappedLabelItems);
          setMessages((prev) => [
            ...prev,
            {
              sender: 'ai',
              text: visionResult.summaryMessage,
              timestamp: replyTime,
              isCard: true,
              labelScanData,
            },
          ]);
          notifyUnreadIfClosed();
          speakText('น้องออร่าสแกนฉลากและวันหมดอายุเรียบร้อยแล้วค่ะ กดอัปเดตลงตารางได้เลยนะคะ');
          return;
        }

        // Map checklist_table items to Auto-Fill preview card
        const mappedParsedItems = visionResult.items.map((it) => ({
          name: it.name,
          expected: String(it.quantity ?? 1),
          actual: it.status === 'ready' ? String(it.quantity ?? 1) : '0',
          exp: it.expiryDate || undefined,
          status:
            it.status === 'expired'
              ? ('EXPIRED' as const)
              : it.status === 'low' || it.status === 'damaged'
              ? ('INCOMPLETE' as const)
              : ('COMPLETE' as const),
          issue: it.note || undefined,
        }));

        const completeCount = mappedParsedItems.filter((i) => i.status === 'COMPLETE').length;
        const diffItems = mappedParsedItems.filter((i) => i.status !== 'COMPLETE');

        setMessages((prev) => [
          ...prev,
          {
            sender: 'ai',
            text: visionResult.summaryMessage,
            timestamp: replyTime,
            isCard: true,
            parsedItems: mappedParsedItems,
            diffSummary: {
              total: mappedParsedItems.length,
              completeCount,
              diffCount: diffItems.length,
              restockCount: diffItems.length,
            },
            diffItems,
            restockItems: diffItems,
          },
        ]);
        notifyUnreadIfClosed();
        speakText('น้องออร่าอ่านใบตรวจเช็กเรียบร้อยแล้วค่ะ สามารถกดยืนยันลงข้อมูลเข้าเว็บได้เลยนะคะ');
        return;
      }

      // Fallback for dense handwritten checklist tables if unified schema returned empty (images only)
      if (!isPdfFile && (resolvedMode === 'audit-paper' || resolvedMode === 'auto')) {
        const extractedResult = await readPaperChecklistOnly(preparedDataUrl);
        if (extractedResult.parsedItems && extractedResult.parsedItems.length > 0) {
          clearInterval(progressTimer);
          setScanProgress({
            current: 100,
            total: 100,
            text: 'อ่านข้อมูลตารางในรูปกระดาษเรียบร้อยแล้วค่ะ',
          });
          const replyTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
          setMessages((prev) => [
            ...prev,
            {
              sender: 'ai',
              text: extractedResult.text || 'อ่านข้อมูลในตารางเรียบร้อยแล้วค่ะ',
              timestamp: replyTime,
              isCard: true,
              parsedItems: extractedResult.parsedItems,
              targetLocation: extractedResult.targetLocation,
              targetName: extractedResult.targetName,
              diffSummary: extractedResult.diffSummary,
              diffItems: extractedResult.diffItems,
              restockItems: extractedResult.restockItems,
            },
          ]);
          notifyUnreadIfClosed();
          return;
        }
      }

      clearInterval(progressTimer);
      addMessage(
        'ai',
        visionResult.error || 'อ่านรูปภาพไม่พบรายการที่ชัดเจน กรุณาลองถ่ายใหม่อีกครั้งให้เห็นตัวหนังสือชัดขึ้นนะคะ'
      );
    } catch (error: any) {
      clearInterval(progressTimer);
      console.error('OCR Error:', error);
      const errTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      setMessages((prev) => [
        ...prev,
        {
          sender: 'ai',
          text: 'เกิดข้อผิดพลาดในการอ่านไฟล์ภาพ กรุณาลองถ่ายใหม่อีกครั้งในที่ที่มีแสงสว่างชัดเจนค่ะ',
          timestamp: errTime,
        },
      ]);
      notifyUnreadIfClosed();
    } finally {
      clearInterval(progressTimer);
      setIsLoading(false);
      setScanProgress(null);
    }
  };

  // หมุนภาพของผู้ใช้เพิ่มเติม (180° หรือ 90°) และสแกนใหม่ทันที
  const handleRotateUserImage = async (msgIndex: number, degrees: number) => {
    if (isLoading || dbActionStatus) return;
    const targetMsg = messages[msgIndex];
    if (!targetMsg || !targetMsg.image) return;

    setIsLoading(true);
    setScanProgress({
      current: 15,
      total: 100,
      text: `🔄 กำลังหมุนภาพ ${degrees}° และสแกนใหม่...`,
    });

    try {
      const newRotated = await rotateImageDegrees(targetMsg.image, degrees);
      setMessages((prev) => {
        const next = [...prev];
        next[msgIndex] = {
          ...next[msgIndex],
          image: newRotated,
        };
        return next;
      });

      const extractedResult = await readPaperChecklistOnly(newRotated);
      const replyTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      setMessages((prev) => [
        ...prev,
        {
          sender: 'ai',
          text: extractedResult.text || 'หมุนภาพและอ่านข้อมูลตารางใหม่เรียบร้อยแล้วค่ะ ✨🌸',
          timestamp: replyTime,
          isCard: true,
          parsedItems: extractedResult.parsedItems,
          targetLocation: extractedResult.targetLocation,
          targetName: extractedResult.targetName,
          diffSummary: extractedResult.diffSummary,
          diffItems: extractedResult.diffItems,
          restockItems: extractedResult.restockItems,
        },
      ]);
      notifyUnreadIfClosed();
      speakText('น้องออร่าหมุนภาพและสแกนตารางใหม่เรียบร้อยแล้วค่ะ');
    } catch (e) {
      console.warn('Manual rotate error:', e);
    } finally {
      setIsLoading(false);
      setScanProgress(null);
    }
  };

  const addMessage = (
    sender: 'ai' | 'user',
    text: string,
    isCard = false,
    actionBtn?: { label: string; onClick: () => void },
    image?: string,
    suggestedChoices?: string[],
    extra?: Partial<ChatMessage>
  ) => {
    const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    setMessages((prev) => [
      ...prev,
      { sender, text, timestamp: timeStr, isCard, actionBtn, image, suggestedChoices, ...extra },
    ]);
    if (sender === 'ai') {
      notifyUnreadIfClosed();
      if (!isCard) {
        speakText(text);
      }
    }
  };

  const handleActionMetaClick = (meta: ActionMeta) => {
    if (meta.type === 'navigate' && meta.view) {
      onNavigate?.(meta.view, meta.category, meta.roomId);
      handleClose();
    } else if (meta.type === 'open_file_picker') {
      fileInputRef.current?.click();
    } else if (meta.type === 'open_report') {
      onOpenReportModal?.(meta.reportCategory || 'bag', meta.reportWeek);
      handleClose();
    } else if (meta.type === 'send_command' && meta.command) {
      processCommand(meta.command);
    }
  };

  const resolveNavigateActionMeta = (catOrTarget?: string, roomId?: string): ActionMeta => {
    const c = String(catOrTarget || '').toLowerCase();
    if (/drug|ยา|medicine/.test(c)) {
      return { type: 'navigate', label: '💊 เปิดดูหน้าคลังยา', view: 'drug_check', category: 'medicine' };
    }
    if (/amb|พยาบาล/.test(c)) {
      return { type: 'navigate', label: '🚑 เปิดดูหน้ารถพยาบาลฉุกเฉิน', view: 'ambulance_check', category: 'ambulance' };
    }
    if (/cart|รถฉุกเฉิน/.test(c)) {
      return { type: 'navigate', label: '🚨 เปิดดูหน้ารถฉุกเฉิน', view: 'cart_check', category: 'cart' };
    }
    if (/bag|เป๋า|กระเป๋า/.test(c)) {
      return { type: 'navigate', label: '🎒 เปิดดูหน้ากระเป๋าฉุกเฉิน', view: 'bag_check', category: 'bag' };
    }
    if (/eq|room|ครุ|^or/.test(c) || roomId) {
      return {
        type: 'navigate',
        label: roomId ? `🏥 เปิดดูครุภัณฑ์ห้อง ${roomId.toUpperCase()}` : '🏥 เปิดดูหน้าครุภัณฑ์ OR',
        view: 'room_check',
        category: 'equipment',
        ...(roomId ? { roomId } : {}),
      };
    }
    return { type: 'navigate', label: '🧭 เปิดดูหน้าหลัก', view: 'home' };
  };

  const handleCopyHandover = async (text: string, msgIdx: number) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedHandoverIdx(msgIdx);
    setTimeout(() => setCopiedHandoverIdx((prev) => (prev === msgIdx ? null : prev)), 2500);
  };

  const handleUndoSnapshot = async (msgIdx: number) => {
    const targetMsg = messages[msgIdx];
    const snap = targetMsg?.undoSnapshot;
    if (!snap || targetMsg.undoApplied || !onRestoreSnapshot || dbActionStatus) return;

    setDbActionStatus('กำลังดำเนินการ...');
    try {
      const ok = await onRestoreSnapshot(snap);
      if (ok) {
        setMessages((prev) => {
          const next = [...prev];
          next[msgIdx] = { ...next[msgIdx], undoApplied: true };
          return next;
        });
        addMessage(
          'ai',
          `↩️ ย้อนกลับข้อมูล (${snap.label}) เรียบร้อยแล้วค่ะ ข้อมูลกลับสู่สถานะเดิมก่อนแก้ไขและบันทึกลง Cloud แล้วค่ะ ✨🌸`
        );
      } else {
        addMessage('ai', '❌ ไม่สามารถย้อนกลับข้อมูลได้ในขณะนี้ กรุณาลองใหม่อีกครั้งนะคะ');
      }
    } finally {
      setDbActionStatus(null);
    }
  };

  // 📋 1-Tap Shift Handover Summary Generator (สรุปส่งเวรพยาบาลวิสัญญี)
  const buildShiftHandoverReport = (): string => {
    const now = new Date();
    const dateLabel = now.toLocaleDateString('th-TH', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
    const timeLabel = now.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
    const nurseName = (userName || '').trim() || 'พยาบาลวิสัญญีเวรปัจจุบัน';

    // 1. อุปกรณ์ชำรุด / ผิดปกติ (ทุกห้อง OR, กระเป๋า, รถฉุกเฉิน - กรองข้อมูลขยะทดสอบ)
    const defectiveItems: string[] = [];
    Object.entries(equipment || {}).forEach(([roomId, roomList]) => {
      const roomChecks = globalChecks?.[roomId] || {};
      (roomList || []).forEach((eq: any, idx: number) => {
        if (isJunkEquipmentRecord(eq.name, eq.id)) return;
        const itemKey = eq.id || `${roomId}_${idx}`;
        const chk = roomChecks[itemKey];
        if (chk?.result === 'ผิดปกติ') {
          defectiveItems.push(
            `• ${eq.name} [ห้อง ${roomId.toUpperCase()}]${chk.note ? ` — ${chk.note}` : ''}`
          );
        }
      });
    });

    (['bag', 'cart', 'ambulance'] as const).forEach((cat) => {
      const catLabel =
        cat === 'bag' ? 'กระเป๋าฉุกเฉิน' : cat === 'ambulance' ? 'รถพยาบาลฉุกเฉิน' : 'รถฉุกเฉิน';
      const catChecks = globalChecks?.[cat] || {};
      Object.entries(lists?.[cat]?.groups || {}).forEach(([gName, gItems]: [string, any]) => {
        (gItems || []).forEach((it: any, idx: number) => {
          if (isJunkEquipmentRecord(it.name, it.id)) return;
          const itemKey = it.id || `${cat}_${gName}_${idx}`;
          const chk = catChecks[itemKey];
          if (chk?.result === 'ผิดปกติ') {
            defectiveItems.push(`• ${it.name} [${catLabel}]${chk.note ? ` — ${chk.note}` : ''}`);
          }
        });
      });
    });

    // 2. รายการยังไม่ครบ / รอตรวจเช็กในกระเป๋า, รถฉุกเฉิน & รถพยาบาลฉุกเฉิน
    const uncheckedSummary: string[] = [];
    (['bag', 'cart', 'ambulance'] as const).forEach((cat) => {
      const catLabel =
        cat === 'bag' ? 'กระเป๋าฉุกเฉิน' : cat === 'ambulance' ? 'รถพยาบาลฉุกเฉิน' : 'รถฉุกเฉิน';
      const catChecks = globalChecks?.[cat] || {};
      let total = 0;
      let checkedOk = 0;
      const missingNames: string[] = [];
      Object.entries(lists?.[cat]?.groups || {}).forEach(([gName, gItems]: [string, any]) => {
        (gItems || []).forEach((it: any, idx: number) => {
          if (isJunkEquipmentRecord(it.name, it.id)) return;
          total++;
          const itemKey = it.id || `${cat}_${gName}_${idx}`;
          const chk = catChecks[itemKey];
          if (chk?.result === 'ปกติ') {
            checkedOk++;
          } else {
            missingNames.push(it.name);
          }
        });
      });
      if (total > 0 && checkedOk < total) {
        const sample = missingNames.slice(0, 3).join(', ');
        uncheckedSummary.push(
          `• ${catLabel}: ตรวจปกติ ${checkedOk}/${total} รายการ (ขาด/รอตรวจ ${total - checkedOk} รายการ${
            sample ? `: ${sample}${missingNames.length > 3 ? '...' : ''}` : ''
          })`
        );
      } else if (total > 0) {
        uncheckedSummary.push(`• ${catLabel}: ครบพร้อมใช้งาน (${checkedOk}/${total} รายการ ✅)`);
      }
    });

    // 3. ยาใกล้หมดอายุ (<= 30 วัน) และยาต่ำกว่า Min Stock
    const expiringDrugs: string[] = [];
    const lowStockDrugs: string[] = [];
    (drugs || []).forEach((d: any) => {
      const expStr = d.expDate || d.exp;
      if (expStr && expStr !== '-') {
        const dObj = parseExpDateObj(expStr);
        if (dObj) {
          const diffDays = Math.ceil((dObj.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
          if (diffDays <= 30) {
            expiringDrugs.push(
              `• ${d.name}: EXP ${formatAnyExpDisplayBE(expStr) || expStr} (${diffDays <= 0 ? 'หมดอายุแล้ว!' : `อีก ${diffDays} วัน`})`
            );
          }
        }
      }
      const qty = Number(d.remaining ?? d.totalQty ?? 0);
      const min = Number(d.minStock ?? 0);
      if (min > 0 && qty <= min) {
        lowStockDrugs.push(`• ${d.name}: เหลือ ${qty} ${d.unit || 'ชิ้น'} (Min: ${min})`);
      }
    });

    const lines: string[] = [
      `📋 สรุปส่งเวรงานวิสัญญี (${activeChannel?.name || 'OR Master'})`,
      `🗓️ ${dateLabel} เวลา ${timeLabel} น. | ผู้สรุป: ${nurseName}`,
      ``,
      `1) 🔧 อุปกรณ์ชำรุด / ผิดปกติ (${defectiveItems.length} รายการ):`,
      defectiveItems.length > 0 ? defectiveItems.join('\n') : '• ไม่มีรายการชำรุด ✅',
      ``,
      `2) 🎒 สถานะกระเป๋า รถฉุกเฉิน & รถพยาบาล:`,
      uncheckedSummary.length > 0 ? uncheckedSummary.join('\n') : '• ไม่มีข้อมูลรายการ',
      ``,
      `3) ⚠️ ยาหมดอายุ / ใกล้หมดอายุ ≤ 30 วัน (${expiringDrugs.length} รายการ):`,
      expiringDrugs.length > 0 ? expiringDrugs.join('\n') : '• ไม่มียาใกล้หมดอายุ ✅',
      ``,
      `4) 📉 ยาต่ำกว่าเกณฑ์ Min Stock (${lowStockDrugs.length} รายการ):`,
      lowStockDrugs.length > 0 ? lowStockDrugs.join('\n') : '• สต็อกยาเพียงพอทุกรายการ ✅',
    ];

    return lines.join('\n');
  };

  const handleGenerateShiftHandover = () => {
    if (isLoading || dbActionStatus) return;
    const handoverText = buildShiftHandoverReport();
    addMessage(
      'ai',
      handoverText,
      true,
      undefined,
      undefined,
      ['💊 ตรวจสอบยาใกล้หมดอายุ', '🚗 ตรวจเช็กรถฉุกเฉิน', '💼 ตรวจเช็กกระเป๋าฉุกเฉิน'],
      { handoverText }
    );
    speakText('น้องออร่าสรุปข้อมูลส่งเวรเรียบร้อยแล้วค่ะ สามารถกดคัดลอกข้อความเพื่อวางในแชตกลุ่มได้เลยนะคะ');
  };

  /**
   * Pure LLM Brain Engine: Sends 100% of user text/voice/multi-attachments directly
   * to /api/ai/chat with full inventory context (drugs, equipment, bags, carts, ambulances) — ZERO regex/rule interceptors.
   */
  const buildFullChatInventoryContext = () => {
    const compactDrugs = (drugs || []).map((d: any) => ({
      id: String(d.id || ''),
      name: String(d.name || ''),
      spec: String(d.spec || ''),
      remaining: d.remaining ?? d.totalQty ?? 0,
      minStock: d.minStock ?? 0,
      unit: String(d.unit || 'ชิ้น'),
      expDate: String(d.expDate || d.exp || '-'),
      location: 'คลังยาวิสัญญี',
      note: String(d.note || '').slice(0, 120),
    }));

    const compactEquipment: Record<string, any[]> = {};
    Object.entries(equipment || {}).forEach(([roomId, items]) => {
      const roomChecks = globalChecks?.[roomId] || {};
      const cleaned = (items || [])
        .filter((eq: any) => !isJunkEquipmentRecord(eq?.name, eq?.id))
        .map((eq: any, idx: number) => {
          const itemKey = eq.id || `${roomId}_${idx}`;
          const chk = roomChecks[itemKey] || {};
          return {
            id: itemKey,
            no: String(eq.no ?? idx + 1),
            code: String(eq.code || ''),
            sap: String(eq.sap || ''),
            name: String(eq.name || ''),
            location: String(eq.location || `ห้อง ${roomId.toUpperCase()}`),
            roomId,
            qty: eq.unitText || eq.qty || '1',
            exp: String(chk.exp || eq.exp || '-'),
            status: String(chk.result || 'รอตรวจ'),
            note: String(chk.note || eq.note || '').slice(0, 120),
          };
        });
      if (cleaned.length > 0) {
        compactEquipment[roomId] = cleaned;
      }
    });

    const buildEmergencyList = (cat: 'bag' | 'cart' | 'ambulance') => {
      const catChecks = globalChecks?.[cat] || {};
      const catLabel =
        cat === 'bag' ? 'กระเป๋าฉุกเฉิน' : cat === 'ambulance' ? 'รถพยาบาลฉุกเฉิน' : 'รถฉุกเฉิน';
      const rows: any[] = [];
      Object.entries(lists?.[cat]?.groups || {}).forEach(([gName, gItems]: [string, any]) => {
        (gItems || []).forEach((it: any, idx: number) => {
          if (isJunkEquipmentRecord(it?.name, it?.id)) return;
          const itemKey = it.id || `${cat}_${gName}_${idx}`;
          const chk = catChecks[itemKey] || {};
          rows.push({
            id: itemKey,
            no: String(it.no || idx + 1),
            name: String(it.name || ''),
            spec: String(it.spec || ''),
            qty: String(it.unitText || it.qty || '1'),
            exp: String(chk.exp || it.exp || '-'),
            ...(Array.isArray(it.subItems) && it.subItems.length > 0 ? { subItems: it.subItems } : {}),
            ...(Array.isArray(it.subExps) && it.subExps.length > 0
              ? {
                  subExps: it.subExps.map((se: any) => `${se.label || ''}:${se.exp || '-'}`),
                }
              : {}),
            location: `${catLabel} (${gName})`,
            groupName: gName,
            status: String(chk.result || 'รอตรวจ'),
            note: String(chk.note || it.note || '').slice(0, 120),
          });
        });
      });
      return rows;
    };

    const bags = buildEmergencyList('bag');
    const carts = buildEmergencyList('cart');
    const ambulances = buildEmergencyList('ambulance');

    return {
      ...buildAuraLiveContext(drugs, equipment, lists, globalChecks),
      drugs: compactDrugs,
      equipment: compactEquipment,
      bags,
      carts,
      ambulances,
      currentView,
      grandTotal: stats?.grandTotal ?? 0,
      grandDefective: stats?.grandDefective ?? 0,
    };
  };

  const buildMinimalInventoryContext = () => {
    const entries: Array<{
      id: string;
      name: string;
      category: string;
      exp: string;
      status: string;
      hasImage: boolean;
    }> = [];

    (drugs || []).forEach((d: any) => {
      if (!d?.name) return;
      const rem = d.remaining ?? d.totalQty ?? 0;
      const min = d.minStock ?? 0;
      const unit = String(d.unit || 'ชิ้น').trim();
      const exp = String(d.expDate || d.exp || '-').trim();
      const st = `เหลือ ${rem}/${min} ${unit}${Number(rem) <= Number(min) ? '(ต่ำ)' : ''}`;
      entries.push({
        id: String(d.id || '-').trim(),
        name: String(d.name).trim(),
        category: 'คลังยา',
        exp,
        status: st,
        hasImage: Boolean(d.img),
      });
    });

    (['bag', 'cart', 'ambulance'] as const).forEach((cat) => {
      const catLabel = cat === 'bag' ? 'กระเป๋า' : cat === 'ambulance' ? 'รถพยาบาล' : 'รถฉุกเฉิน';
      const catChecks = globalChecks?.[cat] || {};
      Object.entries(lists?.[cat]?.groups || {}).forEach(([gName, gItems]: [string, any]) => {
        (gItems || []).forEach((it: any, idx: number) => {
          if (isJunkEquipmentRecord(it?.name, it?.id)) return;
          const itemKey = it.id || `${cat}_${gName}_${idx}`;
          const chk = catChecks[itemKey] || {};
          const exp = String(chk.exp || it.exp || '-').trim();
          const subPart =
            Array.isArray(it.subExps) && it.subExps.length > 0
              ? ` [${it.subExps.map((se: any) => `${se.label || ''}:${se.exp || '-'}`).join(',')}]`
              : Array.isArray(it.subItems) && it.subItems.length > 0
              ? ` [${it.subItems.join(',')}]`
              : '';
          entries.push({
            id: itemKey,
            name: `${String(it.name).trim()}${subPart}`,
            category: `${catLabel}(${gName})`,
            exp,
            status: `${String(chk.result || 'รอตรวจ').trim()} (${it.unitText || it.qty || '1'})`,
            hasImage: Boolean(it.img),
          });
        });
      });
    });

    Object.entries(equipment || {}).forEach(([roomId, items]) => {
      const roomChecks = globalChecks?.[roomId] || {};
      (items || []).forEach((eq: any, idx: number) => {
        if (isJunkEquipmentRecord(eq?.name, eq?.id)) return;
        const itemKey = eq.id || `${roomId}_${idx}`;
        const chk = roomChecks[itemKey] || {};
        const noPrefix = eq.orderNumber ?? eq.no ? `#${eq.orderNumber ?? eq.no} ` : '';
        entries.push({
          id: itemKey,
          name: `${noPrefix}${String(eq.name).trim()}`,
          category: `ครุภัณฑ์(${roomId.toUpperCase()})`,
          exp: String(chk.exp || eq.exp || '-').trim(),
          status: String(chk.result || eq.status || 'รอตรวจ').trim(),
          hasImage: Boolean(eq.img),
        });
      });
    });

    return entries;
  };

  const buildCompactAppContext = (includeEquipmentSummary = false) => {
    const eqSummary: Array<{
      id: string;
      orderNumber: string;
      name: string;
      room: string;
      status: string;
      hasImage: boolean;
    }> = [];
    if (includeEquipmentSummary) {
      Object.entries(equipment || {}).forEach(([roomId, items]) => {
        ((items as any[]) || []).forEach((it: any) => {
          if (it && it.name) {
            eqSummary.push({
              id: it.id || '',
              orderNumber: String(it.orderNumber ?? it.no ?? '').trim(),
              name: String(it.name).trim(),
              room: roomId,
              status: String(it.status || 'ปกติ').trim(),
              hasImage: Boolean(it.img),
            });
          }
        });
      });
    }

    const expiringDrugs = (drugs || []).filter((d: any) => {
      const exp = d?.expDate || d?.exp;
      if (!exp || exp === '-') return false;
      const diffDays = diffDaysFromBangkokToday(exp);
      return diffDays !== null && diffDays <= 90;
    });

    const lowDrugs = (drugs || []).filter((d: any) => {
      const rem = d?.remaining ?? d?.totalQty ?? 0;
      const min = d?.minStock ?? 5;
      return rem <= min;
    });

    const routeLabels: Record<string, string> = {
      home: 'หน้าหลัก Dashboard',
      drug_check: 'คลังยาวิสัญญี & สารน้ำ',
      bag_check: 'กระเป๋าฉุกเฉิน',
      cart_check: 'รถฉุกเฉิน (Crash Cart)',
      ambulance_check: 'รถพยาบาลฉุกเฉิน',
      room_check: 'ครุภัณฑ์ห้องผ่าตัด OR',
      eq_overview: 'ภาพรวมครุภัณฑ์',
      users: 'จัดการผู้ใช้งาน / วอร์ด',
    };

    const currentScreenItems: Array<{ name: string; expBE?: string; qty?: string | number; group?: string }> = [];
    if (currentView === 'drug_check') {
      (drugs || []).slice(0, 60).forEach((d: any) => {
        if (!d?.name) return;
        currentScreenItems.push({
          name: d.name,
          expBE: formatAnyExpDisplayBE(d.expDate || d.exp) || undefined,
          qty: `${d.remaining ?? d.totalQty ?? 0} ${d.unit || ''}`.trim(),
        });
      });
    } else if (currentView === 'bag_check' || currentView === 'cart_check' || currentView === 'ambulance_check') {
      const activeCat = currentView === 'bag_check' ? 'bag' : currentView === 'cart_check' ? 'cart' : 'ambulance';
      Object.entries(lists?.[activeCat]?.groups || {}).forEach(([gName, arr]: [string, any]) => {
        (arr || []).forEach((it: any) => {
          if (currentScreenItems.length >= 60 || isJunkEquipmentRecord(it?.name, it?.id)) return;
          currentScreenItems.push({
            name: it.name,
            expBE: formatAnyExpDisplayBE(it.exp) || undefined,
            qty: it.qty || it.unitText,
            group: gName,
          });
        });
      });
    } else if (currentView === 'room_check' || currentView === 'eq_overview') {
      Object.entries(equipment || {}).forEach(([rId, arr]: [string, any]) => {
        (arr || []).forEach((eq: any) => {
          if (currentScreenItems.length >= 60 || isJunkEquipmentRecord(eq?.name, eq?.id)) return;
          currentScreenItems.push({
            name: eq.name,
            qty: eq.qty,
            group: rId.toUpperCase(),
          });
        });
      });
    }

    return {
      currentRoute: currentView,
      currentScreenLabel: routeLabels[currentView] || currentView,
      todayBE: getBangkokTodayBE(),
      ...(currentScreenItems.length > 0 ? { currentScreenItems } : {}),
      ...(includeEquipmentSummary ? { equipmentSummary: eqSummary.slice(0, 300) } : {}),
      recentReferencedItems: recentReferencedItemsRef.current,
      alertSummary: {
        expiringDrugsCount: expiringDrugs.length,
        lowStockDrugsCount: lowDrugs.length,
        uncheckedRoomsCount: Math.max(0, 10 - Object.keys(globalChecks || {}).length),
        totalRoomsCount: 10,
      },
      availableChannels: (channels || []).map((c) => ({ id: c.id, name: c.name })),
      wardLocks: wardLocks || {
        canDelete: true,
        canEditStructure: true,
        canExportSheets: true,
        hasAdminAccess: false,
      },
      trashItemsSummary: (trashItems || []).slice(0, 25).map((t) => ({
        id: t.id,
        itemName: t.itemName,
        targetType: t.targetType,
        category: t.category,
      })),
    };
  };

  const allEquipmentOptions = useMemo(() => {
    const list: Array<{ id: string; no: string; name: string; roomId: string; label: string }> = [];
    Object.entries(equipment || {}).forEach(([roomId, items]) => {
      ((items as any[]) || []).forEach((it: any) => {
        if (it && it.name) {
          const noStr = String(it.orderNumber ?? it.no ?? '').trim();
          list.push({
            id: it.id || '',
            no: noStr,
            name: String(it.name).trim(),
            roomId,
            label: `${noStr ? `[ลำดับ ${noStr}] ` : ''}${it.name} (${roomId.toUpperCase()})`,
          });
        }
      });
    });
    return list.sort((a, b) => {
      const na = parseInt(a.no, 10);
      const nb = parseInt(b.no, 10);
      if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
      return a.name.localeCompare(b.name, 'th');
    });
  }, [equipment]);

  const handleConfirmPhotoMatch = async () => {
    if (!pendingPhotoMatchSession || pendingPhotoMatchSession.matched.length === 0) return;
    const session = pendingPhotoMatchSession;
    setPendingPhotoMatchSession(null);
    setDbActionStatus('กำลังบันทึกรูปภาพเข้าครุภัณฑ์...');

    try {
      const snap = session.snapshot || onCaptureSnapshot?.('ก่อนแนบรูปภาพเข้าครุภัณฑ์');
      const attachRes = await onAttachEquipmentPhotos!({
        mappings: session.matched.map((m) => ({
          imageIndex: m.imageIndex,
          equipmentId: m.equipmentId,
          orderNumber: m.orderNumber,
          detectedNumber: m.detectedNumber,
          equipmentName: m.equipmentName,
        })),
        attachments: session.allAttachments,
      });

      const updatedCount = attachRes.updatedItems.length;
      const successLines: string[] = [
        `📸 บันทึกรูปภาพเข้าครุภัณฑ์สำเร็จ ${updatedCount} รายการ (บันทึกลง Cloud แล้วค่ะ ✨🌸):`,
      ];
      attachRes.updatedItems.forEach((u) => {
        successLines.push(
          `• รูป #${u.imageIndex + 1} (เลข ${u.detectedNumber}) ➔ **${u.equipmentName}** [${u.roomId.toUpperCase()}]`
        );
      });

      addMessage(
        'ai',
        successLines.join('\n'),
        true,
        undefined,
        undefined,
        ['🏥 เปิดดูหน้าครุภัณฑ์', '🔍 เช็กครุภัณฑ์ที่ยังขาดรูป', '📋 สรุปส่งเวร (Shift Handover)'],
        { undoSnapshot: snap }
      );

      setUiNotice(`📸 บันทึกรูปภาพเข้าครุภัณฑ์สำเร็จ ${updatedCount} รายการ`);
      setTimeout(() => setUiNotice(null), 3500);
    } catch (err: any) {
      console.error('Attach photos commit error:', err);
      setUiNotice('เกิดข้อผิดพลาดในการบันทึกรูปภาพ');
      setTimeout(() => setUiNotice(null), 4000);
    } finally {
      setDbActionStatus(null);
    }
  };

  const handleCheckMissingEquipmentImages = () => {
    const roomMissingMap: Record<string, Array<{ no: string; name: string }>> = {};
    let totalMissing = 0;
    let totalEquipment = 0;

    Object.entries(equipment || {}).forEach(([roomId, items]) => {
      ((items as any[]) || []).forEach((it: any) => {
        if (it && it.name) {
          totalEquipment++;
          if (!it.img || !it.img.trim()) {
            totalMissing++;
            if (!roomMissingMap[roomId]) roomMissingMap[roomId] = [];
            roomMissingMap[roomId].push({
              no: String(it.orderNumber ?? it.no ?? '-').trim(),
              name: it.name,
            });
          }
        }
      });
    });

    if (totalMissing === 0) {
      addMessage(
        'ai',
        `🎉 ยอดเยี่ยมมากค่ะ! ครุภัณฑ์ทั้งหมด ${totalEquipment} รายการมีรูปภาพครบถ้วน 100% แล้วนะคะ ✨🌸`,
        false,
        undefined,
        undefined,
        ['🏥 เปิดดูหน้าครุภัณฑ์', '📋 สรุปส่งเวร (Shift Handover)']
      );
      return;
    }

    const lines: string[] = [
      `🔍 **สรุปรายการครุภัณฑ์ที่ยังไม่มีรูปภาพ (ขาด ${totalMissing} จาก ${totalEquipment} รายการ):**`,
    ];
    Object.entries(roomMissingMap).forEach(([roomId, items]) => {
      const numbers = items
        .map((i) => (i.no !== '-' ? `ลำดับ ${i.no}` : i.name))
        .slice(0, 10)
        .join(', ');
      const more = items.length > 10 ? ` และอีก ${items.length - 10} รายการ` : '';
      lines.push(`• **ห้อง ${roomId.toUpperCase()}** (${items.length} รายการ): ${numbers}${more}`);
    });
    lines.push(
      `\n💡 **คำแนะนำ:** พี่พยาบาลสามารถถ่ายรูปเครื่องมือที่เขียนลำดับกำกับไว้ แล้วกดปุ่ม **[📸 ใส่รูปครุภัณฑ์ตามเลขในภาพ]** ด้านล่าง น้องออร่าจะจับคู่และใส่รูปภาพให้อัตโนมัติค่ะ ✨🌸`
    );

    addMessage(
      'ai',
      lines.join('\n'),
      false,
      undefined,
      undefined,
      ['📸 ใส่รูปครุภัณฑ์ตามเลขในภาพ', '🏥 เปิดดูหน้าครุภัณฑ์']
    );
  };

  const processCommand = async (rawQuery: string) => {
    const activeAttachments = [...pendingAttachments];
    const trimmedInput = rawQuery.trim();
    const query =
      trimmedInput ||
      (activeAttachments.length === 1
        ? `ช่วยอ่านและวิเคราะห์ไฟล์ ${activeAttachments[0].fileName} นี้ให้หน่อยค่ะ`
        : activeAttachments.length > 1
        ? `ช่วยวิเคราะห์รูปภาพที่แนบมาทั้ง ${activeAttachments.length} รูปนี้ให้หน่อยค่ะ`
        : '');
    if (!query) return;

    // 🔒 Double-send lock: block overlapping submissions while loading or writing DB
    if (isLoading || dbActionStatus || isProcessingAttachment) return;

    const imageUrls = activeAttachments.filter((a) => !a.isPdf).map((a) => a.dataUrl);
    const pdfAtt = activeAttachments.find((a) => a.isPdf);

    addMessage(
      'user',
      query,
      false,
      undefined,
      imageUrls.length === 1 ? imageUrls[0] : undefined,
      undefined,
      {
        ...(imageUrls.length > 1 ? { images: imageUrls } : {}),
        ...(pdfAtt ? { attachmentName: pdfAtt.fileName, isPdfAttachment: true } : {}),
      }
    );

    setInputMessage('');
    if (activeAttachments.length > 0) {
      setPendingAttachments([]);
    }
    setIsLoading(true);

    // ⚡ Fast-path client handlers for Quick Capability Chips + Fast-Track Local UI Router (~0.1s, 0 API calls)
    if (activeAttachments.length === 0) {
      if (/^(?:เช็กหมดอายุ|เช็กของหมดอายุ(?:\s*&\s*ขาดรูป)?)$/i.test(query)) {
        const expiredList: string[] = [];
        const expiringSoonList: string[] = [];
        const missingImgList: string[] = [];
        const refItems: Array<{ id: string; name: string; category: string; location?: string; exp?: string }> = [];

        (drugs || []).forEach((d: any) => {
          const exp = d?.expDate || d?.exp;
          const diff = diffDaysFromBangkokToday(exp);
          if (diff !== null) {
            if (diff < 0) {
              expiredList.push(`ยา: ${d.name} (หมดอายุ ${exp})`);
              refItems.push({ id: String(d.id || ''), name: d.name, category: 'drugs', location: 'คลังยา', exp });
            } else if (diff <= 90) {
              expiringSoonList.push(`ยา: ${d.name} (อีก ${diff} วัน)`);
              refItems.push({ id: String(d.id || ''), name: d.name, category: 'drugs', location: 'คลังยา', exp });
            }
          }
          if (!d?.img) {
            missingImgList.push(`ยา: ${d.name}`);
            refItems.push({ id: String(d.id || ''), name: d.name, category: 'drugs', location: 'คลังยา', exp });
          }
        });

        (['bag', 'cart', 'ambulance'] as const).forEach((cat) => {
          const catLabel = cat === 'bag' ? 'กระเป๋า' : cat === 'ambulance' ? 'รถพยาบาล' : 'รถฉุกเฉิน';
          const groups = lists?.[cat]?.groups || {};
          Object.entries(groups).forEach(([gName, arr]: [string, any]) => {
            (arr || []).forEach((it: any, idx: number) => {
              if (!it?.name) return;
              const itId = String(it.id || `${cat}_${gName}_${idx}`);
              const diff = it.exp && it.exp !== '-' ? diffDaysFromBangkokToday(it.exp) : null;
              if (diff !== null) {
                if (diff < 0) {
                  expiredList.push(`${catLabel}: ${it.name} (หมดอายุ ${it.exp})`);
                  refItems.push({ id: itId, name: it.name, category: cat, location: `${catLabel} (${gName})`, exp: it.exp });
                } else if (diff <= 90) {
                  expiringSoonList.push(`${catLabel}: ${it.name} (อีก ${diff} วัน)`);
                  refItems.push({ id: itId, name: it.name, category: cat, location: `${catLabel} (${gName})`, exp: it.exp });
                }
              }
              if (!it.img) {
                missingImgList.push(`${catLabel}: ${it.name}`);
                refItems.push({ id: itId, name: it.name, category: cat, location: `${catLabel} (${gName})`, exp: it.exp });
              }
            });
          });
        });

        Object.entries(equipment || {}).forEach(([roomId, arr]) => {
          (arr || []).forEach((it: any, idx: number) => {
            if (it?.name && !it.img) {
              missingImgList.push(`ครุภัณฑ์ (${roomId.toUpperCase()}): ${it.name}`);
              refItems.push({
                id: String(it.id || `${roomId}_${idx}`),
                name: it.name,
                category: 'equipment',
                location: roomId.toUpperCase(),
              });
            }
          });
        });

        updateRecentReferencedItems(refItems);

        const sections: string[] = [
          `⏰ **ผลตรวจสอบวันหมดอายุ** (${activeChannel?.name || 'Master'})`,
          `• **หมดอายุแล้ว (${expiredList.length} รายการ):**\n${
            expiredList.length > 0
              ? expiredList.slice(0, 8).map((l) => `  - ${l}`).join('\n') + (expiredList.length > 8 ? `\n  - ...และอีก ${expiredList.length - 8} รายการ` : '')
              : '  - ไม่มีรายการหมดอายุ ✅'
          }`,
          `• **ใกล้หมดอายุภายใน 90 วัน (${expiringSoonList.length} รายการ):**\n${
            expiringSoonList.length > 0
              ? expiringSoonList.slice(0, 8).map((l) => `  - ${l}`).join('\n') + (expiringSoonList.length > 8 ? `\n  - ...และอีก ${expiringSoonList.length - 8} รายการ` : '')
              : '  - ไม่มีรายการใกล้หมดอายุ ✅'
          }`,
        ];
        addMessage('ai', sections.join('\n\n'), true);
        setIsLoading(false);
        return;
      }

      if (/^ขาดรูปภาพ$/i.test(query)) {
        const missingImgList: string[] = [];
        const refItems: Array<{ id: string; name: string; category: string; location?: string; exp?: string }> = [];

        (drugs || []).forEach((d: any) => {
          if (d?.name && !d?.img) {
            missingImgList.push(`ยา: ${d.name}`);
            refItems.push({ id: String(d.id || ''), name: d.name, category: 'drugs', location: 'คลังยา' });
          }
        });
        (['bag', 'cart', 'ambulance'] as const).forEach((cat) => {
          const catLabel = cat === 'bag' ? 'กระเป๋า' : cat === 'ambulance' ? 'รถพยาบาล' : 'รถฉุกเฉิน';
          Object.entries(lists?.[cat]?.groups || {}).forEach(([gName, arr]: [string, any]) => {
            (arr || []).forEach((it: any, idx: number) => {
              if (it?.name && !it?.img) {
                const itId = String(it.id || `${cat}_${gName}_${idx}`);
                missingImgList.push(`${catLabel}: ${it.name}`);
                refItems.push({ id: itId, name: it.name, category: cat, location: `${catLabel} (${gName})` });
              }
            });
          });
        });
        Object.entries(equipment || {}).forEach(([roomId, arr]) => {
          (arr || []).forEach((it: any, idx: number) => {
            if (it?.name && !it?.img) {
              missingImgList.push(`ครุภัณฑ์ (${roomId.toUpperCase()}): ${it.name}`);
              refItems.push({ id: String(it.id || `${roomId}_${idx}`), name: it.name, category: 'equipment', location: roomId.toUpperCase() });
            }
          });
        });

        updateRecentReferencedItems(refItems);
        const body =
          missingImgList.length > 0
            ? `🖼️ **รายการที่ยังขาดรูปภาพ (${missingImgList.length} รายการ):**\n${missingImgList
                .slice(0, 12)
                .map((l) => `• ${l}`)
                .join('\n')}${missingImgList.length > 12 ? `\n• ...และอีก ${missingImgList.length - 12} รายการ` : ''}`
            : '🖼️ **รูปภาพครบทุกรายการแล้วค่ะ** ✅';
        addMessage('ai', body, true);
        setIsLoading(false);
        return;
      }

      if (/^สรุปส่งเวร$/i.test(query)) {
        const handoverText = buildShiftHandoverReport();
        addMessage('ai', handoverText, true, undefined, undefined, undefined, { handoverText });
        setIsLoading(false);
        return;
      }

      if (/^สรุปความพร้อมทั้งวอร์ด$/i.test(query)) {
        const drugTotal = (drugs || []).length;
        const drugLow = (drugs || []).filter((d: any) => Number(d?.remaining ?? 0) <= Number(d?.minStock ?? 1)).length;
        const eqItems = Object.values(equipment || {}).flat().filter((it: any) => it && it.name);
        const eqTotal = eqItems.length;
        const eqChecked = Object.entries(equipment || {}).reduce((acc, [rId, arr]) => {
          const rChecks = globalChecks?.[rId] || {};
          return acc + (arr || []).filter((it: any, i: number) => Boolean(rChecks[it?.id || `${rId}_${i}`]?.result)).length;
        }, 0);
        const eqDefective = Object.entries(equipment || {}).reduce((acc, [rId, arr]) => {
          const rChecks = globalChecks?.[rId] || {};
          return acc + (arr || []).filter((it: any, i: number) => String(rChecks[it?.id || `${rId}_${i}`]?.result || '').includes('ผิด')).length;
        }, 0);

        const emergencySummary = (['bag', 'cart', 'ambulance'] as const).map((cat) => {
          const label = cat === 'bag' ? '🎒 กระเป๋าฉุกเฉิน' : cat === 'ambulance' ? '🚑 รถพยาบาล' : '🛒 รถฉุกเฉิน';
          const items = Object.entries(lists?.[cat]?.groups || {}).flatMap(([g, arr]) =>
            ((arr as any[]) || []).map((it, idx) => ({ it, key: it.id || `${cat}_${g}_${idx}` }))
          );
          const checks = globalChecks?.[cat] || {};
          const checked = items.filter(({ key }) => Boolean(checks[key]?.result)).length;
          const pct = items.length > 0 ? Math.round((checked / items.length) * 100) : 0;
          return `• ${label}: ตรวจแล้ว ${checked}/${items.length} (${pct}%)`;
        });

        const eqPct = eqTotal > 0 ? Math.round((eqChecked / eqTotal) * 100) : 0;
        const readinessText = [
          `📊 **สรุปความพร้อมภาพรวมทั้งวอร์ด (${activeChannel?.name || 'Master'})**`,
          `💊 **คลังยา & สารน้ำ:** ทั้งหมด ${drugTotal} รายการ${drugLow > 0 ? ` (ต่ำกว่าเกณฑ์ ${drugLow} รายการ)` : ' (สต็อกปกติ ✅)'}`,
          `🩺 **ครุภัณฑ์ห้องผ่าตัด:** ตรวจแล้ว ${eqChecked}/${eqTotal} (${eqPct}%)${eqDefective > 0 ? ` · ชำรุด ${eqDefective} ชิ้น` : ' · ปกติทั้งหมด ✅'}`,
          `🚑 **ชุดตรวจเช็กฉุกเฉิน:**\n${emergencySummary.join('\n')}`,
        ].join('\n\n');

        addMessage('ai', readinessText, true);
        setIsLoading(false);
        return;
      }

      if (/^(?:ติ๊กผ่านทั้งหมด|ติ๊กผ่านสัปดาห์นี้ทั้งหมด)$/i.test(query) && onManageItemChecks) {
        const wedInfo = getWednesdaysInfoForMonth(new Date());
        const currentWk = Math.min(
          Math.max(1, Math.ceil(new Date().getDate() / 7)),
          Math.max(1, wedInfo.totalWednesdays)
        );
        setLiveProcessStep('execute');
        setDbActionStatus(`กำลังติ๊กผ่านสัปดาห์ที่ ${currentWk}...`);
        try {
          const res = await onManageItemChecks({
            operation: 'bulk_pass',
            categories: ['bag', 'cart', 'ambulance'],
            weeks: [currentWk],
          });
          setLiveProcessStep('done');
          addMessage(
            'ai',
            `✅ **ติ๊กผ่านสัปดาห์นี้ (W${currentWk}${wedInfo.dates[currentWk] ? ` · ${wedInfo.dates[currentWk]}` : ''}) เรียบร้อยแล้วค่ะ!** ✨🌸\n\n${res.summaryLines.join('\n')}`,
            true,
            undefined,
            undefined,
            undefined,
            { undoSnapshot: res.snapshot, dbSaved: true }
          );
        } finally {
          setDbActionStatus(null);
          setIsLoading(false);
          setTimeout(() => setLiveProcessStep((prev) => (prev === 'done' ? null : prev)), 650);
        }
        return;
      }

      if (/^เปิดพรีวิวรายงาน\s*pdf$/i.test(query)) {
        const mappedCat: 'bag' | 'cart' | 'ambulance' | 'eq' | 'drug' =
          currentView === 'drug_check'
            ? 'drug'
            : currentView === 'cart_check'
            ? 'cart'
            : currentView === 'ambulance_check'
            ? 'ambulance'
            : currentView === 'room_check' || currentView === 'eq_overview'
            ? 'eq'
            : 'bag';
        onOpenReportModal?.(mappedCat);
        handleClose();
        addMessage('ai', '📄 เปิดหน้าต่างพรีวิวรายงาน PDF (A4) ให้เรียบร้อยแล้วค่ะ ✨🌸');
        setIsLoading(false);
        return;
      }

      // ⚡ Fast-Track Local UI Router (~0.1s, 0 API Calls) — purely local single-step navigation, modal, & theme actions
      const isCompoundOrMutation =
        /(แล้ว|และ|พร้อม|ต่อด้วย|จากนั้น|,|\n)/.test(query) ||
        /(ลบ|แก้|เพิ่ม|เปลี่ยนชื่อ|เปลี่ยน\s*exp|หมดอายุ|ขาดรูป|ติ๊ก|เช็ก|ตรวจ|สรุป|เบิก|ย้าย|ซ้ำ|กู้คืน|จำไว้|สต็อก|เหลือ|เท่าไร|กี่|ใส่รูป|แปะรูป|แนบรูป)/.test(
          query
        );
      if (!isCompoundOrMutation) {
        if (/^(?:ช่วย|กรุณา)?(?:เปิด|ใช้|เปลี่ยนเป็น|สลับเป็น)?\s*(?:โหมดมืด|dark\s*mode)$/i.test(query) && onSetTheme) {
          onSetTheme('dark');
          addMessage('ai', '🌙 เปิดโหมดมืด (Dark Mode) ให้เรียบร้อยแล้วค่ะ ✨🌸');
          setIsLoading(false);
          return;
        }
        if (/^(?:ช่วย|กรุณา)?(?:เปิด|ใช้|เปลี่ยนเป็น|สลับเป็น)?\s*(?:โหมดสว่าง|light\s*mode)$/i.test(query) && onSetTheme) {
          onSetTheme('light');
          addMessage('ai', '☀️ เปิดโหมดสว่าง (Light Mode) ให้เรียบร้อยแล้วค่ะ ✨🌸');
          setIsLoading(false);
          return;
        }
        if (/^(?:ช่วย)?(?:สลับ|เปลี่ยน)ธีม$/i.test(query) && onSetTheme) {
          onSetTheme('toggle');
          addMessage('ai', '🎨 สลับธีมหน้าจอให้เรียบร้อยแล้วค่ะ ✨🌸');
          setIsLoading(false);
          return;
        }
        if (/^(?:ช่วย|กรุณา)?(?:เปิด|ดู|พรีวิว)?\s*(?:หน้า)?.*(?:รายงาน(?:\s*pdf)?|\bpdf\b)/i.test(query) && onOpenReportModal) {
          const rCat: 'bag' | 'cart' | 'ambulance' | 'eq' | 'drug' =
            /ยา|drug/i.test(query)
              ? 'drug'
              : /รถพยาบาล|amb/i.test(query)
              ? 'ambulance'
              : /รถฉุกเฉิน|cart/i.test(query)
              ? 'cart'
              : /ครุ|ห้อง|eq/i.test(query)
              ? 'eq'
              : /กระเป๋า|bag/i.test(query)
              ? 'bag'
              : currentView === 'drug_check'
              ? 'drug'
              : currentView === 'cart_check'
              ? 'cart'
              : currentView === 'ambulance_check'
              ? 'ambulance'
              : currentView === 'room_check' || currentView === 'eq_overview'
              ? 'eq'
              : 'bag';
          onOpenReportModal(rCat);
          handleClose();
          addMessage('ai', '📄 เปิดหน้าต่างพรีวิวรายงาน PDF (A4) ให้เรียบร้อยแล้วค่ะ ✨🌸');
          setIsLoading(false);
          return;
        }
        if (/^(?:ช่วย|กรุณา)?(?:เปิด|ดู|ตั้งค่า)?\s*.*(?:google\s*sheets?|กูเกิลชีต|ชีต)$/i.test(query) && onOpenSheetsDrawer) {
          onOpenSheetsDrawer();
          handleClose();
          addMessage('ai', '📊 เปิดหน้าต่างตั้งค่าเชื่อมต่อ **Google Sheets** ให้เรียบร้อยแล้วค่ะ ✨🌸');
          setIsLoading(false);
          return;
        }
        if (/^(?:ช่วย|กรุณา)?(?:เปิด|เข้า|ไป)?\s*(?:หน้า|ศูนย์)?\s*(?:หน้า\s*admin|\badmin\b|แอดมิน|หลังบ้าน|ศูนย์ควบคุม|ตั้งค่าระบบ)/i.test(query) && onOpenAdminCenter) {
          onOpenAdminCenter();
          handleClose();
          addMessage('ai', '🛡️ เปิดศูนย์ควบคุมหลังบ้าน (Admin Center) ให้เรียบร้อยแล้วค่ะ ✨🌸');
          setIsLoading(false);
          return;
        }
        if (/^(?:ช่วย|กรุณา)?(?:เปิด|ดู|แสดง)?\s*(?:หน้าต่าง|รายชื่อ|เมนู)?\s*(?:เพื่อนในวอร์ด|เพื่อนร่วมวอร์ด|สมาชิกในวอร์ด|ทีมในวอร์ด)/i.test(query) && onOpenFriendsModal) {
          onOpenFriendsModal();
          handleClose();
          addMessage('ai', '👥 เปิดหน้าต่าง **เพื่อนในวอร์ด** ให้เรียบร้อยแล้วค่ะ ✨🌸');
          setIsLoading(false);
          return;
        }

        if (/^(?:ช่วย|กรุณา)?(?:เปิด|ไป|ดู|เข้า|แสดง|กลับ)(?:หน้า|ห้อง|ผัง|เมนู)?\s*/i.test(query) && onNavigate) {
          const roomJumpRules: Array<[RegExp, string, string]> = [
            [/\bor\s*1\b|ห้องผ่าตัด\s*1/i, 'or1', 'OR 1'],
            [/\bor\s*2\b|ห้องผ่าตัด\s*2/i, 'or2', 'OR 2'],
            [/\bor\s*3\b|ห้องผ่าตัด\s*3/i, 'or3', 'OR 3'],
            [/\bor\s*4\b|ห้องผ่าตัด\s*4/i, 'or4', 'OR 4'],
            [/\bpacu\b|ห้องพักฟื้น|พักฟื้น/i, 'pacu', 'PACU'],
            [/minor\s*1|\bmn\s*1\b/i, 'mn1', 'Minor 1'],
            [/minor\s*2|\bmn\s*2\b/i, 'mn2', 'Minor 2'],
            [/minor\s*3|\bmn\s*3\b/i, 'mn3', 'Minor 3'],
            [/ห้องวิสัญญี|\banes\b/i, 'anes', 'ห้องวิสัญญี'],
            [/sterile|ปลอดเชื้อ/i, 'sterile', 'Sterile'],
            [/จัดเครื่องมือ/i, 'instrument', 'ห้องจัดเครื่องมือ'],
            [/เก็บพัสดุ|supply/i, 'supply', 'ห้องเก็บพัสดุ'],
            [/เตรียมก่อนผ่าตัด|เตรียมผู้ป่วย/i, 'prepare', 'เตรียมก่อนผ่าตัด'],
            [/ห้องผ้า|linen/i, 'linen', 'ห้องผ้า'],
            [/ห้องเก็บของ|\bstore\b/i, 'store', 'Store'],
            [/รับผู้ป่วย|reception/i, 'reception', 'ห้องรับผู้ป่วย'],
            [/เคาน์เตอร์|counter/i, 'counter', 'เคาน์เตอร์'],
          ];
          const closeOnMobile = () => {
            if (typeof window !== 'undefined' && window.innerWidth < 768) {
              handleClose();
            }
          };
          for (const [rx, rId, rLabel] of roomJumpRules) {
            if (rx.test(query)) {
              onNavigate('room_check', undefined, rId);
              closeOnMobile();
              addMessage(
                'ai',
                `🧭 เปิดผังครุภัณฑ์ **ห้อง ${rLabel}** ให้เรียบร้อยแล้วค่ะ ✨🌸`
              );
              setIsLoading(false);
              return;
            }
          }

          if (/(กระเป๋า|emergency\s*bag|\bbag\b)/i.test(query)) {
            onNavigate('bag_check');
            closeOnMobile();
            addMessage('ai', '🧭 เปิดหน้า **กระเป๋าฉุกเฉิน** เรียบร้อยแล้วค่ะ ✨🌸');
            setIsLoading(false);
            return;
          }
          if (/(รถพยาบาล|\bambulance\b)/i.test(query)) {
            onNavigate('ambulance_check');
            closeOnMobile();
            addMessage('ai', '🧭 เปิดหน้า **รถพยาบาลฉุกเฉิน** เรียบร้อยแล้วค่ะ ✨🌸');
            setIsLoading(false);
            return;
          }
          if (/(รถฉุกเฉิน|crash\s*cart|\bcart\b)/i.test(query)) {
            onNavigate('cart_check');
            closeOnMobile();
            addMessage('ai', '🧭 เปิดหน้า **รถฉุกเฉิน** เรียบร้อยแล้วค่ะ ✨🌸');
            setIsLoading(false);
            return;
          }
          if (/(คลังยา|หน้ายา|\bdrug\b)/i.test(query)) {
            onNavigate('drug_check');
            closeOnMobile();
            addMessage('ai', '🧭 เปิดหน้า **คลังยาวิสัญญี** เรียบร้อยแล้วค่ะ ✨🌸');
            setIsLoading(false);
            return;
          }
          if (/(ครุภัณฑ์|ผังห้อง|ห้องผ่าตัด|\bequipment\b|\bfloor\s*map\b)/i.test(query)) {
            onNavigate('room_check');
            closeOnMobile();
            addMessage('ai', '🧭 เปิดหน้า **แผนผังครุภัณฑ์ห้องผ่าตัด** เรียบร้อยแล้วค่ะ ✨🌸');
            setIsLoading(false);
            return;
          }
          if (/(หน้าหลัก|หน้าแรก|\bhome\b)/i.test(query)) {
            onNavigate('home');
            closeOnMobile();
            addMessage('ai', '🏠 กลับสู่ **หน้าหลัก** เรียบร้อยแล้วค่ะ ✨🌸');
            setIsLoading(false);
            return;
          }
        }
      }
    }

    isUserStoppedRef.current = false;
    setLiveProcessStep('understand');

    const isPhotoAttachIntent =
      pendingScanMode === 'match-photos' ||
      /ตามเลข|ตามหมายเลข|ตามรหัส|ตัวเลขในภาพ|ตัวเลขบนรูป|ตามลำดับที่ทราบ|รูปพวกนี้ใส่ในครุ/i.test(
        query
      ) ||
      (activeAttachments.length > 1 && /ใส่รูป|อัปเดตรูป|แอดรูป|แนบรูปตัวเครื่อง|แปะรูป/.test(query));
    const isChecklistOrLabelIntent =
      /ใบตรวจ|เช็กยอด|เช็กลิส|กระเป๋าฉุกเฉิน|รถฉุกเฉิน|ฉลากยา|วันหมดอายุ|\bexp\b/i.test(query);
    const isBulkEquipmentTable =
      activeAttachments.length > 0 &&
      !isPhotoAttachIntent &&
      !isChecklistOrLabelIntent &&
      (pendingScanMode === 'bulk-import' ||
        ((/ตาราง|ทะเบียน/i.test(query) ||
          query.includes('ทะเบียนครุภัณฑ์') ||
          query.includes('ตารางครุภัณฑ์')) &&
          (/ครุภัณฑ์|นำเข้า|แอดเข้า/i.test(query))));
    const isChecklistImportIntent =
      activeAttachments.length > 0 &&
      !isPhotoAttachIntent &&
      !isBulkEquipmentTable &&
      (pendingScanMode === 'audit-paper' ||
        pendingScanMode === 'label' ||
        activeAttachments.length >= 2 ||
        /เอาใส่|แอด|เพิ่มเข้า|นำเข้า|อัปเดต|อัพเดท|ลงรถ|เข้ารถ|ในรถ|ใส่รถ|เข้ากระเป๋า|ในกระเป๋า|ในเป๋า|เข้าคลัง|คลังยา|รถพยาบาล|ใบตรวจ|เช็กยอด|เช็กลิส|ตาราง|สแกน|อ่าน|ทั้งหมด|ตามนี้|scan|audit|import/i.test(
          query
        ) ||
        !trimmedInput);

    const compactAppContext = buildCompactAppContext(isPhotoAttachIntent);
    const fullInventoryContext = isPhotoAttachIntent ? buildFullChatInventoryContext() : null;
    const minimalInventoryContext =
      !isBulkEquipmentTable && !isChecklistImportIntent && !isPhotoAttachIntent
        ? buildMinimalInventoryContext()
        : undefined;

    const requestContext = isBulkEquipmentTable
      ? {
          channelName: activeChannel?.name || 'คลินิกวิสัญญี (Master)',
          modeHint: 'BULK_IMPORT_EQUIPMENT',
          ...compactAppContext,
        }
      : isChecklistImportIntent
      ? {
          channelName: activeChannel?.name || 'คลินิกวิสัญญี (Master)',
          modeHint: 'CHECKLIST_IMPORT',
          currentView,
          ...compactAppContext,
        }
      : isPhotoAttachIntent
      ? {
          channelName: activeChannel?.name || 'คลินิกวิสัญญี (Master)',
          modeHint: 'MATCH_EQUIPMENT_PHOTOS',
          ...(fullInventoryContext || {}),
          ...compactAppContext,
        }
      : {
          currentView,
          grandTotal: stats?.grandTotal ?? 0,
          grandDefective: stats?.grandDefective ?? 0,
          ...compactAppContext,
        };

    // Helper to convert AI OCR row (13-field schema or legacy alias) into VerificationEquipmentRow
    const normalizeToVerificationRow = (
      raw: any,
      pageIndex: number,
      rowIdx: number
    ): VerificationEquipmentRow => {
      const seqVal = String(raw?.seq ?? raw?.orderNumber ?? raw?.no ?? rowIdx + 1).trim();
      const assetVal = String(raw?.asset_number ?? raw?.assetCode ?? raw?.code ?? '').trim();
      const sapVal = String(raw?.sap_code ?? raw?.sapCode ?? raw?.sap ?? '').trim();
      const brandVal = String(raw?.brand_model ?? raw?.brandModel ?? raw?.spec ?? '').trim();
      const sourceVal = String(raw?.source_budget ?? raw?.source ?? '').trim();
      const dateVal = String(raw?.acquired_date ?? raw?.date ?? '').trim();
      const qtyVal = String(raw?.quantity ?? raw?.qty ?? '1').trim() || '1';
      const priceVal = String(raw?.price ?? '').replace(/,/g, '').trim();
      const locOfficialVal = String(raw?.location_official ?? raw?.location ?? '').trim();
      const handwrittenVal = String(raw?.handwritten_note ?? raw?.note ?? '').trim();
      const isMarkedXVal = Boolean(raw?.is_marked_x ?? raw?.isMarked);
      const statusVal = String(raw?.status || 'ปกติ').trim() || 'ปกติ';

      return {
        _rowId: `eq_ver_${Date.now()}_p${pageIndex}_r${rowIdx}_${Math.random().toString(36).slice(2, 6)}`,
        _selected: true,
        _pageIndex: pageIndex,
        seq: seqVal,
        orderNumber: seqVal,
        asset_number: assetVal,
        assetCode: assetVal,
        sap_code: sapVal,
        sapCode: sapVal,
        name: String(raw?.name || '').trim(),
        brand_model: brandVal,
        brandModel: brandVal,
        source_budget: sourceVal,
        source: sourceVal,
        acquired_date: dateVal,
        date: dateVal,
        quantity: qtyVal,
        qty: qtyVal,
        price: priceVal,
        location_official: locOfficialVal,
        location: locOfficialVal,
        handwritten_note: handwrittenVal,
        note: handwrittenVal,
        is_marked_x: isMarkedXVal,
        isMarked: isMarkedXVal || Boolean(handwrittenVal),
        status: statusVal,
      };
    };

    // Auto-Orientation & Contrast Enhancement for Equipment Registry Table Images
    let processedAttachments = activeAttachments;
    const verificationPageImages: VerificationPageImage[] = [];
    if (isBulkEquipmentTable && activeAttachments.length > 0) {
      setScanProgress({
        current: 0,
        total: activeAttachments.length,
        text: `กำลังปรับทิศทางภาพและความคมชัด (${activeAttachments.length} แผ่น)...`,
      });
      const enhancedList: PendingAttachmentItem[] = [];
      for (let i = 0; i < activeAttachments.length; i++) {
        const att = activeAttachments[i];
        if (att.isPdf) {
          enhancedList.push(att);
          continue;
        }
        try {
          const enhanced = await preprocessTableImageForOcr(att.dataUrl);
          enhancedList.push({
            ...att,
            base64: enhanced.base64,
            dataUrl: enhanced.dataUrl,
            previewUrl: enhanced.dataUrl,
            mimeType: enhanced.mimeType,
          });
          verificationPageImages.push({
            pageIndex: i,
            fileName: att.fileName,
            previewUrl: enhanced.dataUrl,
            rotatedDegrees: enhanced.rotatedDegrees,
          });
        } catch {
          enhancedList.push(att);
          verificationPageImages.push({
            pageIndex: i,
            fileName: att.fileName,
            previewUrl: att.previewUrl || att.dataUrl,
            rotatedDegrees: 0,
          });
        }
      }
      processedAttachments = enhancedList;
    }

    // 📸 Dedicated Photo-Matching Mode with Background Sub-Batching (10 images per batch)
    if (isPhotoAttachIntent && processedAttachments.length > 0) {
      const totalImages = processedAttachments.length;
      const queueSnap = onCaptureSnapshot?.('ก่อนแนบรูปภาพเข้าครุภัณฑ์');
      const progressMsgId = `photo_match_progress_${Date.now()}`;
      const progressTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

      setMessages((prev) => [
        ...prev,
        {
          id: progressMsgId,
          sender: 'ai',
          text: `⏳ กำลังวิเคราะห์รูปภาพเครื่องมือแพทย์ (${totalImages} รูป)...`,
          timestamp: progressTime,
        },
      ]);

      const updateProgressBubble = (newText: string, extra?: Partial<ChatMessage>) => {
        setMessages((prev) =>
          prev.map((m) => (m.id === progressMsgId ? { ...m, text: newText, ...extra } : m))
        );
      };

      const BATCH_SIZE = 10;
      const totalBatches = Math.ceil(totalImages / BATCH_SIZE);
      const collectedMappings: any[] = [];

      const uploadSessionId = `session_${Date.now()}`;
      for (let b = 0; b < totalBatches; b++) {
        if (isUserStoppedRef.current) break;
        const bStart = b * BATCH_SIZE;
        const bEnd = Math.min(totalImages, (b + 1) * BATCH_SIZE);
        const batchItems = processedAttachments.slice(bStart, bEnd);

        setScanProgress({
          current: b + 1,
          total: totalBatches,
          text: `กำลังวิเคราะห์รูปภาพชุดที่ ${b + 1}/${totalBatches} (รูปที่ ${bStart + 1}-${bEnd} จาก ${totalImages} รูป)...`,
        });
        updateProgressBubble(
          `⏳ กำลังวิเคราะห์รูปภาพชุดที่ ${b + 1}/${totalBatches} (รูปที่ ${bStart + 1}-${bEnd} จาก ${totalImages} รูป)...`
        );

        const batchResult = await executePhotoMatchBatchWithRetry(
          batchItems,
          bStart,
          query,
          compactAppContext,
          requestContext,
          activeChannel?.name || 'คลินิกวิสัญญี (Master)'
        );

        collectedMappings.push(...batchResult.mappings);

        await savePendingPhotoSession(
          {
            sessionId: uploadSessionId,
            timestamp: Date.now(),
            query,
            totalImages,
            completedBatches: b + 1,
            totalBatches,
            completedCount: bEnd,
            collectedMappings,
            itemsMeta: processedAttachments.map((att, idx) => ({
              index: idx,
              fileName: att.fileName,
              completed: idx < bEnd,
            })),
          },
          processedAttachments
        );
      }

      await clearPendingPhotoSession();
      setPendingUploadRecovery(null);

      // Match collected numbers against existing equipment records
      const mappingByIndex = new Map<number, any>();
      collectedMappings.forEach((m) => {
        mappingByIndex.set(Number(m.imageIndex), m);
      });

      const matchedList: any[] = [];
      const unmatchedList: any[] = [];

      processedAttachments.forEach((att, idx) => {
        const m = mappingByIndex.get(idx);
        const targetNum = String(m?.orderNumber || m?.detectedNumber || '').trim();
        const targetNumInt = parseInt(targetNum, 10);
        const targetId = String(m?.equipmentId || '').trim();

        let foundEq: any = null;
        let foundRoom = '';

        // Match by equipment ID
        if (targetId) {
          for (const [rId, rItems] of Object.entries(equipment || {})) {
            const match = ((rItems as any[]) || []).find((it: any) => it.id === targetId);
            if (match) {
              foundEq = match;
              foundRoom = rId;
              break;
            }
          }
        }

        // Match by orderNumber / no / code / sap
        if (!foundEq && targetNum) {
          for (const [rId, rItems] of Object.entries(equipment || {})) {
            const match = ((rItems as any[]) || []).find((it: any) => {
              const itNo = String(it.no ?? '').trim();
              const itOrder = String(it.orderNumber ?? '').trim();
              const itCode = String(it.code || it.assetCode || '').trim();
              const itSap = String(it.sap || it.sapCode || '').trim();
              if (
                itOrder === targetNum ||
                itNo === targetNum ||
                itCode === targetNum ||
                itSap === targetNum
              ) {
                return true;
              }
              if (!Number.isNaN(targetNumInt) && targetNumInt > 0) {
                return parseInt(itNo, 10) === targetNumInt || parseInt(itOrder, 10) === targetNumInt;
              }
              return false;
            });
            if (match) {
              foundEq = match;
              foundRoom = rId;
              break;
            }
          }
        }

        if (foundEq && !m?.unmatched) {
          matchedList.push({
            imageIndex: idx,
            orderNumber: targetNum || String(foundEq.orderNumber || foundEq.no || '-'),
            detectedNumber: targetNum || String(foundEq.orderNumber || foundEq.no || '-'),
            equipmentId: foundEq.id,
            equipmentName: foundEq.name,
            roomId: foundRoom,
            dataUrl: att.dataUrl,
            fileName: att.fileName,
            unmatched: false,
          });
        } else {
          unmatchedList.push({
            imageIndex: idx,
            orderNumber: targetNum || '',
            detectedNumber: targetNum || '',
            equipmentId: '',
            equipmentName: '',
            roomId: '',
            dataUrl: att.dataUrl,
            fileName: att.fileName,
            reason: m?.reason || 'อ่านตัวเลขไม่ชัดเจนหรือไม่พบในระบบ',
          });
        }
      });

      setPendingPhotoMatchSession({
        totalImages,
        matched: matchedList,
        unmatched: unmatchedList,
        allAttachments: processedAttachments.map((att, idx) => ({
          index: idx,
          dataUrl: att.dataUrl,
          fileName: att.fileName,
        })),
        snapshot: queueSnap,
      });

      updateProgressBubble(
        `📸 วิเคราะห์ครบทั้ง ${totalImages} รูปภาพเรียบร้อยแล้วค่ะ! ✨🌸\n` +
          `• ตรวจพบและจับคู่สำเร็จ: ${matchedList.length}/${totalImages} รายการ\n` +
          (unmatchedList.length > 0 ? `• ต้องระบุลำดับเอง: ${unmatchedList.length} รูป\n` : '') +
          `\nโปรดตรวจสอบรายการในกล่องยืนยันด้านล่างนะคะ 🎀`
      );

      setIsLoading(false);
      setScanProgress(null);
      setPendingScanMode('auto');
      return;
    }

    // 🔁 Sequential Batch Processing for large batches (>5 files) or multi-page 13-col OR equipment registries;
    // for 2-5 checklist/table sheets, send all together in one full-context Vision request so headers span across pages seamlessly.
    if (processedAttachments.length > 1 && (isBulkEquipmentTable || processedAttachments.length > 5)) {
      const totalPages = processedAttachments.length;
      const queueSnap = onCaptureSnapshot?.('ก่อนนำเข้าข้อมูลหลายรูปภาพ');
      const progressMsgId = `queue_progress_${Date.now()}`;
      const progressTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

      setMessages((prev) => [
        ...prev,
        {
          id: progressMsgId,
          sender: 'ai',
          text: `⏳ กำลังอ่านแผ่นที่ 1/${totalPages}...`,
          timestamp: progressTime,
        },
      ]);

      const updateProgressBubble = (newText: string, extra?: Partial<ChatMessage>) => {
        setMessages((prev) =>
          prev.map((m) => (m.id === progressMsgId ? { ...m, text: newText, ...extra } : m))
        );
      };

      const historySlice = isBulkEquipmentTable
        ? []
        : messages.slice(-6).map((msg) => ({
            role: msg.sender === 'user' ? 'user' : 'model',
            parts: [{ text: msg.text }],
          }));

      const pageStatusLogs: string[] = [];
      const collectedEquipmentRows: VerificationEquipmentRow[] = [];
      const attachUpdatedTotal: Array<{
        roomId: string;
        equipmentId: string;
        equipmentName: string;
        detectedNumber: string;
        imageIndex: number;
      }> = [];
      const attachFailedTotal: Array<{
        imageIndex: number;
        detectedNumber?: string;
        equipmentName?: string;
        reason: string;
      }> = [];
      const autoFillItemsTotal: any[] = [];
      let autoFillCat: 'bag' | 'cart' | 'ambulance' | 'drug' | 'equipment' = 'bag';
      let autoFillLocation = 'กระเป๋าฉุกเฉิน';
      let directImportRequested = false;
      const directImportRows: any[] = [];
      let directImportCat: 'bag' | 'cart' | 'ambulance' | 'drug' | 'equipment' = 'bag';
      const generalReplies: string[] = [];
      let latestChoices: string[] | undefined;
      const allSources: Array<{ title?: string; url: string }> = [];
      let successPagesCount = 0;
      let failedPagesCount = 0;
      let wasAbortedByUser = false;

      // 🔋 Request Screen Wake Lock while processing multi-page queue to prevent mobile sleep / connection drop
      let wakeLockSentinel: any = null;
      try {
        if (
          typeof navigator !== 'undefined' &&
          'wakeLock' in navigator &&
          (navigator as any).wakeLock?.request
        ) {
          wakeLockSentinel = await (navigator as any).wakeLock.request('screen');
        }
      } catch {
        // Ignore if Wake Lock is unsupported or denied
      }

      const MAX_RETRIES = 1;
      const REQUEST_TIMEOUT_MS = 65000;

      let saveLock = Promise.resolve();
      const safeAttachPhotos = (arg: any) => {
        return new Promise<any>((resolve, reject) => {
          saveLock = saveLock.then(async () => {
            try {
              const res = await onAttachEquipmentPhotos!(arg);
              resolve(res);
            } catch (err) {
              reject(err);
            }
          });
        });
      };

      let completedSheetsCount = 0;

      const updateLiveProgress = (activeIdx?: number) => {
        const recentLogs = pageStatusLogs.slice(-3);
        const logSuffix = recentLogs.length > 0 ? `\n${recentLogs.join('\n')}` : '';
        const itemCounter =
          collectedEquipmentRows.length > 0
            ? ` (อ่านได้แล้ว ${collectedEquipmentRows.length} รายการ)`
            : '';
        const currentSheetLabel =
          typeof activeIdx === 'number' && activeIdx < totalPages
            ? `⏳ กำลังอ่านแผ่นที่ ${activeIdx + 1}/${totalPages}...`
            : `✅ ประมวลผลครบ ${completedSheetsCount}/${totalPages} แผ่น`;
        updateProgressBubble(
          `${currentSheetLabel}\n✅ สำเร็จแล้ว ${completedSheetsCount}/${totalPages} แผ่น${itemCounter}${logSuffix}`
        );
      };

      const processSheet = async (att: PendingAttachmentItem, sheetIndex: number) => {
        if (isUserStoppedRef.current) return;

        setScanProgress({
          current: sheetIndex,
          total: totalPages,
          text: `กำลังอ่านแผ่นที่ ${sheetIndex + 1}/${totalPages}...`,
        });
        updateLiveProgress(sheetIndex);

        for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
          if (isUserStoppedRef.current) return;

          const pageController = new AbortController();
          activeControllersRef.current.add(pageController);
          const perPageTimer = setTimeout(() => {
            if (!isUserStoppedRef.current) {
              pageController.abort('TIMEOUT');
            }
          }, REQUEST_TIMEOUT_MS);

          try {
            const res = await authorizedFetch('/api/ai/chat', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              signal: pageController.signal,
              body: JSON.stringify({
                message: query,
                channelName: activeChannel?.name || 'คลินิกวิสัญญี (Master)',
                history: historySlice,
                ...(minimalInventoryContext ? { inventoryContext: minimalInventoryContext } : {}),
                liveContext: requestContext,
                context: requestContext,
                appContext: compactAppContext,
                aiMemory: wardAiMemory,
                attachments: [
                  {
                    index: 0,
                    base64: att.base64,
                    mimeType: att.mimeType,
                    fileName: att.fileName,
                  },
                ],
              }),
            });

            clearTimeout(perPageTimer);
            activeControllersRef.current.delete(pageController);

            if (!res.ok) {
              const errData = await res.json().catch(() => ({}));
              const err: any = new Error(errData?.message || `HTTP ${res.status}`);
              err.httpStatus = res.status;
              throw err;
            }

            const data = await res.json();
            if (!data.success && data.isTimeout) {
              const timeoutErr: any = new Error('Server timeout (65s)');
              timeoutErr.isServerTimeout = true;
              throw timeoutErr;
            }

            if (Array.isArray(data.sources) && data.sources.length > 0) {
              allSources.push(...data.sources);
            }
            if (Array.isArray(data.suggestedChoices) && data.suggestedChoices.length > 0) {
              latestChoices = data.suggestedChoices;
            }

            let stepSummary = '';

            if (data.action?.type === 'BULK_IMPORT_EQUIPMENT') {
              const eqItems = Array.isArray(data.action.equipmentItems)
                ? data.action.equipmentItems
                : [];
              if (eqItems.length > 0) {
                eqItems.forEach((rawIt: any, rIdx: number) => {
                  if (rawIt && String(rawIt.name || '').trim()) {
                    collectedEquipmentRows.push(
                      normalizeToVerificationRow(rawIt, sheetIndex, rIdx)
                    );
                  }
                });
                successPagesCount++;
                stepSummary = `✅ แผ่นที่ ${sheetIndex + 1} อ่านได้ ${eqItems.length} รายการ`;
              } else {
                failedPagesCount++;
                stepSummary = `⚠️ แผ่นที่ ${sheetIndex + 1} ไม่พบรายการครุภัณฑ์ในภาพ`;
              }
            } else if (data.action?.type === 'ATTACH_EQUIPMENT_PHOTOS') {
              const mappings = Array.isArray(data.action.mappings) ? data.action.mappings : [];
              if (mappings.length > 0 && onAttachEquipmentPhotos) {
                const attachRes = await safeAttachPhotos({
                  mappings,
                  attachments: [
                    {
                      index: 0,
                      dataUrl: att.dataUrl,
                      fileName: att.fileName,
                    },
                  ],
                });

                attachUpdatedTotal.push(
                  ...attachRes.updatedItems.map((u: any) => ({ ...u, imageIndex: sheetIndex }))
                );
                attachFailedTotal.push(
                  ...attachRes.failedItems.map((f: any) => ({ ...f, imageIndex: sheetIndex }))
                );
                successPagesCount++;
                stepSummary = `✅ แผ่นที่ ${sheetIndex + 1} สำเร็จ (จับคู่รูป ${attachRes.updatedItems.length} รายการ)`;
              } else {
                failedPagesCount++;
                attachFailedTotal.push({
                  imageIndex: sheetIndex,
                  reason: 'ไม่พบเลขครุภัณฑ์ที่ตรงกันในระบบ',
                });
                stepSummary = `⚠️ แผ่นที่ ${sheetIndex + 1} ไม่พบเลขครุภัณฑ์ที่ตรงกัน`;
              }
            } else if (data.action?.type === 'DIRECT_CATEGORY_IMPORT') {
              const rawImport =
                Array.isArray(data.action.items) && data.action.items.length > 0
                  ? data.action.items
                  : Array.isArray(data.action.checklistItems)
                  ? data.action.checklistItems
                  : [];
              const rawCat = String(data.action.targetCategory || 'bag').toLowerCase();
              const resolvedDirectCat: 'bag' | 'cart' | 'ambulance' | 'drug' | 'equipment' =
                /รถพยาบาล|ambulance/i.test(query) || /amb|พยาบาล/.test(rawCat)
                  ? 'ambulance'
                  : /รถฉุกเฉิน|ในรถ|เข้ารถ|ใส่รถ|\bcart\b/i.test(query) || /cart|รถ/.test(rawCat)
                  ? 'cart'
                  : /กระเป๋า|ในเป๋า|เข้ากระเป๋า|\bbag\b/i.test(query) || /bag|เป๋า/.test(rawCat)
                  ? 'bag'
                  : /คลังยา|ยา|\bdrug\b/i.test(query) || /drug|ยา/.test(rawCat)
                  ? 'drug'
                  : /ครุภัณฑ์|ห้องผ่าตัด|\beq\b|equipment/i.test(query) || /eq|room|ครุ/.test(rawCat)
                  ? 'equipment'
                  : 'bag';
              if (rawImport.length > 0) {
                directImportRequested = true;
                directImportCat = resolvedDirectCat;
                directImportRows.push(...rawImport);
                successPagesCount++;
                stepSummary = `✅ แผ่นที่ ${sheetIndex + 1} อ่านรายการได้ ${rawImport.length} รายการ (${resolvedDirectCat})`;
              } else {
                failedPagesCount++;
                stepSummary = `⚠️ แผ่นที่ ${sheetIndex + 1} ไม่พบรายการในภาพ`;
              }
            } else if (data.action?.type === 'AUTO_FILL_CHECKS') {
              const rawChecklist = Array.isArray(data.action.checklistItems)
                ? data.action.checklistItems
                : [];
              if (rawChecklist.length > 0) {
                const mappedParsedItems = rawChecklist.map((it: any) => ({
                  name: String(it?.name || '').trim(),
                  expected: String(it?.expected ?? '1').trim(),
                  actual: String(it?.actual ?? '1').trim(),
                  exp: it?.exp && it.exp !== '-' ? String(it.exp).trim() : undefined,
                  status:
                    it?.status === 'EXPIRED'
                      ? ('EXPIRED' as const)
                      : it?.status === 'INCOMPLETE'
                      ? ('INCOMPLETE' as const)
                      : ('COMPLETE' as const),
                  issue: it?.issue ? String(it.issue).trim() : undefined,
                }));
                autoFillItemsTotal.push(...mappedParsedItems);
                if (/รถพยาบาล|ambulance/i.test(query)) {
                  autoFillCat = 'ambulance';
                } else if (/รถฉุกเฉิน|ในรถ|เข้ารถ|ใส่รถ|\bcart\b/i.test(query)) {
                  autoFillCat = 'cart';
                } else if (/เป๋า|กระเป๋า|\bbag\b/i.test(query)) {
                  autoFillCat = 'bag';
                } else if (/ยา|\bdrug\b/i.test(query)) {
                  autoFillCat = 'drug';
                } else if (/ครุภัณฑ์|equipment/i.test(query)) {
                  autoFillCat = 'equipment';
                } else if (
                  data.action.targetCategory === 'cart' ||
                  data.action.targetCategory === 'drug' ||
                  data.action.targetCategory === 'bag' ||
                  data.action.targetCategory === 'ambulance' ||
                  data.action.targetCategory === 'equipment'
                ) {
                  autoFillCat = data.action.targetCategory;
                }
                const isUserDirectSaveIntent =
                  data.action.directSave === true ||
                  /เอาใส่|แอด|บันทึก|นำเข้า|อัปเดต|อัพเดท|เพิ่มเข้า|ใส่ใน|เอาเข้า|ลงระบบ|ลงตาราง|ลงเว็บ|import|save|update/i.test(
                    query
                  );
                if (isUserDirectSaveIntent) {
                  directImportRequested = true;
                  directImportCat = autoFillCat;
                  directImportRows.push(...mappedParsedItems);
                }
                if (data.action.targetLocation) {
                  autoFillLocation = data.action.targetLocation;
                }
                successPagesCount++;
                stepSummary = `✅ แผ่นที่ ${sheetIndex + 1} อ่านใบตรวจสำเร็จ (${mappedParsedItems.length} รายการ)`;
              } else {
                failedPagesCount++;
                stepSummary = `⚠️ แผ่นที่ ${sheetIndex + 1} ไม่พบรายการตรวจเช็ก`;
              }
            } else if (data.success && data.text) {
              generalReplies.push(
                `**[แผ่นที่ ${sheetIndex + 1}/${totalPages}: ${att.fileName}]**\n${data.text}`
              );
              successPagesCount++;
              stepSummary = `✅ แผ่นที่ ${sheetIndex + 1} วิเคราะห์สำเร็จ`;
            } else {
              failedPagesCount++;
              stepSummary = `⚠️ แผ่นที่ ${sheetIndex + 1} ข้ามชั่วคราว (${data?.message || 'อ่านภาพไม่สำเร็จ'})`;
            }

            completedSheetsCount++;
            pageStatusLogs.push(stepSummary);
            setScanProgress({
              current: completedSheetsCount,
              total: totalPages,
              text:
                completedSheetsCount < totalPages
                  ? `อ่านสำเร็จ ${completedSheetsCount}/${totalPages} แผ่น — กำลังเตรียมแผ่นถัดไป...`
                  : `อ่านข้อมูลครบ ${totalPages}/${totalPages} แผ่นแล้วค่ะ`,
            });
            updateLiveProgress(sheetIndex + 1);
            return;
          } catch (pageErr: any) {
            clearTimeout(perPageTimer);
            activeControllersRef.current.delete(pageController);

            if (isUserStoppedRef.current && pageErr?.name === 'AbortError') {
              wasAbortedByUser = true;
              return;
            }

            const msgStr = String(pageErr?.message || '');
            const isTimeoutErr =
              pageErr?.isServerTimeout ||
              pageErr?.name === 'AbortError' ||
              pageController.signal?.reason === 'TIMEOUT' ||
              /timeout/i.test(msgStr);
            const isNetworkErr =
              pageErr?.name === 'TypeError' ||
              /failed to fetch|network|load failed|fetch/i.test(msgStr) ||
              pageErr?.httpStatus === 429 ||
              (typeof pageErr?.httpStatus === 'number' && pageErr.httpStatus >= 500);

            if ((isTimeoutErr || isNetworkErr) && attempt < MAX_RETRIES) {
              pageStatusLogs.push(
                `🔄 แผ่นที่ ${sheetIndex + 1} ${isTimeoutErr ? 'ใช้เวลานาน' : 'เน็ตสะดุด'} กำลังลองใหม่ครั้งที่ 1/1...`
              );
              updateLiveProgress(sheetIndex);
              await sleepInterruptible(1500, () => isUserStoppedRef.current);
              if (isUserStoppedRef.current) {
                wasAbortedByUser = true;
                return;
              }
              continue;
            }

            failedPagesCount++;
            completedSheetsCount++;
            const reasonText = isTimeoutErr
              ? 'ใช้เวลานานเกินกำหนด (Timeout 45s)'
              : msgStr || 'Failed to fetch';
            pageStatusLogs.push(`⚠️ แผ่นที่ ${sheetIndex + 1} ไม่สำเร็จหลังลองซ้ำ (${reasonText})`);
            updateLiveProgress(sheetIndex + 1);
            return;
          }
        }
      };

      try {
        // Sequential Batch Processing (1 sheet at a time to prevent token limit truncation)
        for (let i = 0; i < totalPages; i++) {
          if (isUserStoppedRef.current) {
            wasAbortedByUser = true;
            break;
          }
          await processSheet(processedAttachments[i], i);
          if (isUserStoppedRef.current) {
            wasAbortedByUser = true;
            break;
          }
        }

        setDbActionStatus(null);

        if (wasAbortedByUser) {
          const abortLines = [
            `⏹️ สั่งหยุดการประมวลผลเรียบร้อยค่ะ (อ่านแล้ว ${successPagesCount}/${totalPages} แผ่น${collectedEquipmentRows.length > 0 ? ` • อ่านได้ ${collectedEquipmentRows.length} รายการ` : ''})`,
          ];
          if (pageStatusLogs.length > 0) {
            abortLines.push(`\n${pageStatusLogs.join('\n')}`);
          }
          updateProgressBubble(abortLines.join('\n'), {
            isCard: collectedEquipmentRows.length > 0 || attachUpdatedTotal.length > 0,
            ...(collectedEquipmentRows.length > 0
              ? {
                  equipmentVerificationData: {
                    rows: collectedEquipmentRows,
                    pageImages: verificationPageImages,
                    applied: false,
                  },
                }
              : {}),
            undoSnapshot: attachUpdatedTotal.length > 0 ? queueSnap : undefined,
            suggestedChoices: ['🏥 เปิดดูหน้าครุภัณฑ์', '📋 สรุปส่งเวร (Shift Handover)'],
          });
          notifyUnreadIfClosed();
          return;
        }

        if (collectedEquipmentRows.length > 0) {
          const sortedCollected = [...collectedEquipmentRows].sort((a, b) => {
            const na = parseInt(String(a.seq || '').replace(/\D/g, ''), 10);
            const nb = parseInt(String(b.seq || '').replace(/\D/g, ''), 10);
            if (!isNaN(na) && !isNaN(nb) && na !== nb) return na - nb;
            return a._pageIndex - b._pageIndex;
          });
          const flaggedCount = sortedCollected.filter(
            (r) => Boolean(r.handwritten_note?.trim()) || r.is_marked_x
          ).length;

          const summaryLines: string[] = [
            `📋 อ่านตารางทะเบียนครุภัณฑ์สำเร็จ ${successPagesCount}/${totalPages} แผ่น รวม ${sortedCollected.length} รายการ ค่ะ ✨🌸`,
          ];
          if (flaggedCount > 0) {
            summaryLines.push(
              `🟡 พบรายการที่มีลายมือเขียนทับ หรือเครื่องหมายกากบาท (X) จำนวน ${flaggedCount} รายการ (ไฮไลต์สีเหลืองไว้ให้ตรวจสอบแล้วค่ะ)`
            );
          }
          if (failedPagesCount > 0) {
            const failedLogs = pageStatusLogs.filter((l) => l.startsWith('⚠️'));
            summaryLines.push(
              `\n⚠️ แผ่นที่อ่านไม่สำเร็จ (${failedPagesCount} แผ่น — สามารถส่งเฉพาะแผ่นที่ตกหล่นซ้ำได้ค่ะ):\n${failedLogs.join('\n')}`
            );
          }

          updateProgressBubble(summaryLines.join('\n'), {
            isCard: true,
            equipmentVerificationData: {
              rows: sortedCollected,
              pageImages: verificationPageImages,
              applied: false,
            },
            suggestedChoices: ['🏥 เปิดดูหน้าครุภัณฑ์', '📋 สรุปส่งเวร (Shift Handover)'],
          });
          notifyUnreadIfClosed();

          setVerificationModalState({
            isOpen: true,
            messageId: progressMsgId,
            rows: sortedCollected,
            pageImages: verificationPageImages,
          });
          speakText(
            `น้องออร่าอ่านทะเบียนครุภัณฑ์ได้ทั้งหมด ${sortedCollected.length} รายการแล้วค่ะ รบกวนพี่พยาบาลตรวจสอบตารางและกดยืนยันบันทึกนะคะ`
          );
          return;
        }

        if (attachUpdatedTotal.length > 0 || attachFailedTotal.length > 0) {
          const lines: string[] = [];
          if (attachUpdatedTotal.length > 0) {
            lines.push(
              `📸 บันทึกรูปภาพเข้าครุภัณฑ์สำเร็จ ${attachUpdatedTotal.length} รายการ (บันทึกลง Cloud แล้วค่ะ ✨🌸):`
            );
            attachUpdatedTotal.forEach((u) => {
              lines.push(
                `• รูป #${u.imageIndex + 1} (เลข ${u.detectedNumber}) ➔ **${u.equipmentName}** [${u.roomId.toUpperCase()}]`
              );
            });
          }
          if (attachFailedTotal.length > 0) {
            lines.push(
              `\n⚠️ รูปที่ไม่พบรายการที่ตรงกัน (${attachFailedTotal.length} รูป):`
            );
            attachFailedTotal.forEach((f) => {
              lines.push(`• รูป #${f.imageIndex + 1}: ${f.reason}`);
            });
          }
          updateProgressBubble(lines.join('\n'), {
            isCard: true,
            undoSnapshot: attachUpdatedTotal.length > 0 ? queueSnap : undefined,
            suggestedChoices: latestChoices || ['🏥 เปิดดูหน้าครุภัณฑ์', '📋 สรุปส่งเวร (Shift Handover)'],
            actionMeta: {
              type: 'navigate',
              label: '🏥 เปิดหน้าครุภัณฑ์ห้องผ่าตัด',
              view: 'room_check',
              category: 'equipment',
            },
          });
          notifyUnreadIfClosed();
          return;
        }

        if (directImportRequested && directImportRows.length > 0 && onBatchImportToCategory) {
          setDbActionStatus('กำลังบันทึกรายการเข้าหมวดหมู่ลงระบบและ Cloud...');
          const importRes = await onBatchImportToCategory({
            targetCategory: directImportCat,
            items: directImportRows,
          });
          setDbActionStatus(null);
          if (importRes.success) {
            const importAllLines = directImportRows.map((it: any, idx: number) => {
              const expBe = it?.exp && it.exp !== '-' ? formatAnyExpDisplayBE(String(it.exp)) || String(it.exp) : '';
              return `${idx + 1}. **${it.name}**${it.expected ? ` (${it.expected})` : ''}${expBe ? ` · EXP ${expBe}` : ''}`;
            });
            const importCriticalLines = directImportRows
              .filter((it: any) => {
                const days = it?.exp && it.exp !== '-' ? diffDaysFromBangkokToday(String(it.exp)) : null;
                return days !== null && days <= 90;
              })
              .map((it: any) => {
                const expBe = formatAnyExpDisplayBE(String(it.exp)) || String(it.exp);
                const days = diffDaysFromBangkokToday(String(it.exp)) ?? 0;
                return `• **${it.name}** — EXP ${expBe} (${days < 0 ? '🔴 หมดอายุแล้ว!' : `🟡 อีก ${days} วัน`})`;
              });
            const concise = formatConciseBatchSummary({
              header: `✅ บันทึกรายการจากภาพ (${successPagesCount}/${totalPages} แผ่น) เข้าหมวด **${importRes.categoryLabel}** เรียบร้อยแล้วค่ะ ✨🌸\n• เพิ่มใหม่ ${importRes.importedCount} รายการ · อัปเดต ${importRes.updatedCount} รายการ`,
              allLines: importAllLines,
              criticalLines: importCriticalLines,
            });
            updateProgressBubble(concise.text, {
              isCard: true,
              undoSnapshot: importRes.snapshot,
              actionMeta: resolveNavigateActionMeta(importRes.targetCategory),
              suggestedChoices: latestChoices || ['สรุปความพร้อมทั้งวอร์ด', 'เปิดพรีวิวรายงาน PDF'],
              sources: allSources.length > 0 ? allSources.slice(0, 5) : undefined,
              dbSaved: true,
              detailTitle: concise.detailTitle,
              detailLines: concise.detailLines,
            });
            notifyUnreadIfClosed();
            return;
          }
        }

        if (autoFillItemsTotal.length > 0) {
          const completeCount = autoFillItemsTotal.filter((i: any) => i.status === 'COMPLETE').length;
          const diffItems = autoFillItemsTotal.filter((i: any) => i.status !== 'COMPLETE');
          const resolvedPreviewCat: 'bag' | 'cart' | 'ambulance' | 'drug' =
            (autoFillCat as string) === 'equipment' ? 'bag' : (autoFillCat as 'bag' | 'cart' | 'ambulance' | 'drug');
          updateProgressBubble(
            `อ่านใบตรวจเช็กครบ ${successPagesCount}/${totalPages} แผ่นเรียบร้อยแล้วค่ะ (ทั้งหมด ${autoFillItemsTotal.length} รายการ) สามารถกดยืนยันลงข้อมูลเข้าเว็บด้านล่างได้เลยนะคะ ✨🌸`,
            {
              isCard: true,
              suggestedChoices: latestChoices || [
                '📋 สรุปส่งเวร (Shift Handover)',
                '🚗 ตรวจเช็กรถฉุกเฉิน',
                '💼 ตรวจเช็กกระเป๋าฉุกเฉิน',
              ],
              actionMeta: resolveNavigateActionMeta(resolvedPreviewCat),
              parsedItems: autoFillItemsTotal,
              targetCategory: resolvedPreviewCat,
              targetLocation: autoFillLocation,
              diffSummary: {
                total: autoFillItemsTotal.length,
                completeCount,
                diffCount: diffItems.length,
                restockCount: diffItems.length,
              },
              diffItems,
              restockItems: diffItems,
              sources: allSources.length > 0 ? allSources.slice(0, 5) : undefined,
            }
          );
          notifyUnreadIfClosed();
          return;
        }

        if (generalReplies.length > 0) {
          const combined =
            failedPagesCount > 0
              ? `${generalReplies.join('\n\n')}\n\n${pageStatusLogs.filter((l) => l.startsWith('⚠️')).join('\n')}`
              : generalReplies.join('\n\n');
          updateProgressBubble(combined, {
            suggestedChoices: latestChoices,
            sources: allSources.length > 0 ? allSources.slice(0, 5) : undefined,
          });
          notifyUnreadIfClosed();
          return;
        }

        updateProgressBubble(
          `⚠️ ยังอ่านข้อมูลจากภาพทั้ง ${totalPages} แผ่นได้ไม่ครบถ้วนในรอบนี้ค่ะ\n${pageStatusLogs.join('\n')}\n\nรบกวนลองถ่ายภาพให้เห็นข้อความชัดเจนขึ้นแล้วส่งใหม่อีกครั้งนะคะ ✨`,
          {
            suggestedChoices: ['🏥 เปิดดูหน้าครุภัณฑ์', '📋 สรุปส่งเวร (Shift Handover)'],
          }
        );
        notifyUnreadIfClosed();
      } finally {
        if (wakeLockSentinel) {
          try {
            await wakeLockSentinel.release();
          } catch {
            // Ignore Wake Lock release errors
          }
          wakeLockSentinel = null;
        }
        setDbActionStatus(null);
        setIsLoading(false);
        setScanProgress(null);
        abortControllerRef.current = null;
      }
      return;
    }

    const timeoutMs = isBulkEquipmentTable ? 50000 : processedAttachments.length > 0 ? 120000 : 75000;
    const timeoutTimer = setTimeout(() => {
      if (!isUserStoppedRef.current && abortControllerRef.current) {
        abortControllerRef.current.abort('TIMEOUT');
      }
    }, timeoutMs);

    if (processedAttachments.length > 0) {
      setScanProgress({
        current: 50,
        total: 100,
        text: `กำลังอ่านข้อมูลจากภาพความละเอียดสูง (${processedAttachments.length} แผ่น)...`,
      });
    }

    try {
      const res = await authorizedFetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: abortControllerRef.current?.signal,
        body: JSON.stringify({
          message: query,
          channelName: activeChannel?.name || 'คลินิกวิสัญญี (Master)',
          history: isBulkEquipmentTable
            ? []
            : messages.slice(-6).map((msg) => ({
                role: msg.sender === 'user' ? 'user' : 'model',
                parts: [{ text: String(msg.text || '').slice(0, 700) }],
              })),
          ...(minimalInventoryContext ? { inventoryContext: minimalInventoryContext } : {}),
          context: requestContext,
          appContext: compactAppContext,
          aiMemory: wardAiMemory,
          ...(processedAttachments.length > 0
            ? {
                attachments: processedAttachments.map((att, idx) => ({
                  index: idx,
                  base64: att.base64,
                  mimeType: att.mimeType,
                  fileName: att.fileName,
                })),
              }
            : {}),
        }),
      });

      clearTimeout(timeoutTimer);

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData?.message || `HTTP ${res.status}`);
      }

      const data = await res.json();
      const groundingSources =
        Array.isArray(data.sources) && data.sources.length > 0 ? data.sources : undefined;
      const currentChoices =
        Array.isArray(data.suggestedChoices) && data.suggestedChoices.length > 0
          ? data.suggestedChoices
          : undefined;

      // 🖼️ Attach images directly to specified named items (drugs, bag, cart, ambulance, or OR equipment)
      if (data.action?.type === 'ATTACH_ITEM_PHOTOS' && onAssignPhotoToItems) {
        const mappings = Array.isArray(data.action.mappings) ? data.action.mappings : [];
        const currentAttachments = processedAttachments.length > 0 ? processedAttachments : activeAttachments;
        setDbActionStatus('กำลังอัปโหลดและบันทึกรูปภาพ...');
        try {
          const assignRes = await onAssignPhotoToItems({
            mappings,
            attachments: currentAttachments.map((att, idx) => ({
              index: idx,
              dataUrl: att.dataUrl,
              fileName: att.fileName,
            })),
          });
          if (assignRes.updatedItems.length > 0) {
            const lines = assignRes.updatedItems.map((u) => `• **${u.label}** (${u.categoryLabel})`).join('\n');
            addMessage(
              'ai',
              `🖼️ บันทึกรูปภาพสำเร็จ ${assignRes.updatedItems.length} รายการค่ะ ✨🌸\n\n${lines}` +
                (assignRes.failedReasons.length > 0 ? `\n\n⚠️ ไม่สำเร็จ:\n${assignRes.failedReasons.join('\n')}` : ''),
              true,
              undefined,
              undefined,
              currentChoices || ['เช็กของหมดอายุ & ขาดรูป', 'สรุปความพร้อมทั้งวอร์ด'],
              { undoSnapshot: assignRes.snapshot, sources: groundingSources }
            );
          } else {
            addMessage(
              'ai',
              `⚠️ ยังไม่พบรายการที่ตรงสำหรับใส่รูปภาพค่ะ (${assignRes.failedReasons.join(', ') || 'กรุณาระบุชื่อรายการให้ชัดเจน'})`
            );
          }
        } finally {
          setDbActionStatus(null);
        }
        return;
      }

      // 📸 Match equipment photos when AI returns MATCH_EQUIPMENT_PHOTOS or ATTACH_EQUIPMENT_PHOTOS action
      if (
        data.action?.type === 'MATCH_EQUIPMENT_PHOTOS' ||
        data.action?.type === 'ATTACH_EQUIPMENT_PHOTOS'
      ) {
        const mappings = Array.isArray(data.action.mappings) ? data.action.mappings : [];
        if (mappings.length > 0 && onAttachEquipmentPhotos) {
          const snap = onCaptureSnapshot?.('ก่อนแนบรูปภาพเข้าครุภัณฑ์');
          const matchedList: any[] = [];
          const unmatchedList: any[] = [];
          const currentAttachments = processedAttachments.length > 0 ? processedAttachments : activeAttachments;

          currentAttachments.forEach((att, idx) => {
            const m = mappings.find((item: any) => Number(item.imageIndex) === idx) || mappings[idx];
            const targetNum = String(m?.orderNumber || m?.detectedNumber || '').trim();
            const targetId = String(m?.equipmentId || '').trim();
            let foundEq: any = null;
            let foundRoom = '';

            if (targetId) {
              for (const [rId, rItems] of Object.entries(equipment || {})) {
                const match = ((rItems as any[]) || []).find((it: any) => it.id === targetId);
                if (match) {
                  foundEq = match;
                  foundRoom = rId;
                  break;
                }
              }
            }

            if (!foundEq && targetNum) {
              const targetInt = parseInt(targetNum, 10);
              for (const [rId, rItems] of Object.entries(equipment || {})) {
                const match = ((rItems as any[]) || []).find((it: any) => {
                  const itNo = String(it.no ?? '').trim();
                  const itOrder = String(it.orderNumber ?? '').trim();
                  const itCode = String(it.code || it.assetCode || '').trim();
                  const itSap = String(it.sap || it.sapCode || '').trim();
                  if (itOrder === targetNum || itNo === targetNum || itCode === targetNum || itSap === targetNum) {
                    return true;
                  }
                  if (!Number.isNaN(targetInt) && targetInt > 0) {
                    return parseInt(itNo, 10) === targetInt || parseInt(itOrder, 10) === targetInt;
                  }
                  return false;
                });
                if (match) {
                  foundEq = match;
                  foundRoom = rId;
                  break;
                }
              }
            }

            if (foundEq && !m?.unmatched) {
              matchedList.push({
                imageIndex: idx,
                orderNumber: targetNum || String(foundEq.orderNumber || foundEq.no || '-'),
                detectedNumber: targetNum || String(foundEq.orderNumber || foundEq.no || '-'),
                equipmentId: foundEq.id,
                equipmentName: foundEq.name,
                roomId: foundRoom,
                dataUrl: att.dataUrl,
                fileName: att.fileName,
                unmatched: false,
              });
            } else {
              unmatchedList.push({
                imageIndex: idx,
                orderNumber: targetNum || '',
                detectedNumber: targetNum || '',
                equipmentId: '',
                equipmentName: '',
                roomId: '',
                dataUrl: att.dataUrl,
                fileName: att.fileName,
                reason: m?.reason || 'อ่านตัวเลขไม่ชัดเจนหรือไม่พบในระบบ',
              });
            }
          });

          setPendingPhotoMatchSession({
            totalImages: currentAttachments.length,
            matched: matchedList,
            unmatched: unmatchedList,
            allAttachments: currentAttachments.map((att, idx) => ({
              index: idx,
              dataUrl: att.dataUrl,
              fileName: att.fileName,
            })),
            snapshot: snap,
          });

          addMessage(
            'ai',
            `📸 ตรวจพบและจับคู่รูปภาพได้ ${matchedList.length}/${currentAttachments.length} รายการค่ะ ✨🌸` +
              (unmatchedList.length > 0 ? `\n⚠️ มี ${unmatchedList.length} รูปที่ต้องระบุลำดับครุภัณฑ์เองค่ะ` : '') +
              `\nโปรดตรวจสอบรายการในกล่องยืนยันด้านล่างนะคะ 🎀`,
            true,
            undefined,
            undefined,
            ['💾 บันทึกรูปภาพทั้งหมด', '🔍 เช็กครุภัณฑ์ที่ยังขาดรูป', '🏥 เปิดดูหน้าครุภัณฑ์']
          );

          setIsLoading(false);
          setScanProgress(null);
          return;
        } else {
          addMessage(
            'ai',
            data.text ||
              'ไม่พบรายการครุภัณฑ์ที่ตรงกับหมายเลขในรูปภาพค่ะ กรุณาตรวจสอบเลขครุภัณฑ์แล้วลองใหม่อีกครั้งนะคะ ✨',
            false,
            undefined,
            undefined,
            currentChoices
          );
          setIsLoading(false);
          setScanProgress(null);
          return;
        }
      }

      // 📋 Bulk Equipment Registry Import -> Open Split-View Verification Table BEFORE saving to database
      if (data.action?.type === 'BULK_IMPORT_EQUIPMENT') {
        const eqItems = Array.isArray(data.action.equipmentItems)
          ? data.action.equipmentItems
          : [];
        if (eqItems.length > 0) {
          const normalizedRows: VerificationEquipmentRow[] = eqItems
            .filter((it: any) => it && String(it.name || '').trim())
            .map((it: any, rIdx: number) => normalizeToVerificationRow(it, 0, rIdx));

          const flaggedCount = normalizedRows.filter(
            (r: VerificationEquipmentRow) => Boolean(r.handwritten_note?.trim()) || r.is_marked_x
          ).length;
          const verMsgId = `eq_verify_${Date.now()}`;
          const pageImgs =
            verificationPageImages.length > 0
              ? verificationPageImages
              : processedAttachments
                  .map((a, i) => ({ a, i }))
                  .filter(({ a }) => !a.isPdf)
                  .map(({ a, i }) => ({
                    pageIndex: i,
                    fileName: a.fileName,
                    previewUrl: a.previewUrl || a.dataUrl,
                    rotatedDegrees: 0,
                  }));

          const summaryLines: string[] = [
            `📋 อ่านตารางทะเบียนครุภัณฑ์ได้ ${normalizedRows.length} รายการ ค่ะ ✨🌸`,
          ];
          if (flaggedCount > 0) {
            summaryLines.push(
              `🟡 พบรายการที่มีลายมือเขียนทับ หรือเครื่องหมายกากบาท (X) จำนวน ${flaggedCount} รายการ (ไฮไลต์สีเหลืองไว้ให้ตรวจสอบแล้วค่ะ)`
            );
          }

          addMessage(
            'ai',
            summaryLines.join('\n'),
            true,
            undefined,
            undefined,
            currentChoices || ['🏥 เปิดดูหน้าครุภัณฑ์', '📋 สรุปส่งเวร (Shift Handover)'],
            {
              id: verMsgId,
              equipmentVerificationData: {
                rows: normalizedRows,
                pageImages: pageImgs,
                applied: false,
              },
            }
          );

          setVerificationModalState({
            isOpen: true,
            messageId: verMsgId,
            rows: normalizedRows,
            pageImages: pageImgs,
          });
          speakText(
            `น้องออร่าอ่านทะเบียนครุภัณฑ์ได้ ${normalizedRows.length} รายการแล้วค่ะ รบกวนพี่พยาบาลตรวจสอบตารางและกดยืนยันบันทึกนะคะ`
          );
        } else {
          addMessage(
            'ai',
            data.text ||
              'ยังอ่านรายการครุภัณฑ์จากภาพได้ไม่ชัดเจนในรอบนี้ รบกวนลองถ่ายภาพให้เห็นข้อความชัดขึ้นแล้วส่งใหม่อีกครั้งนะคะ ✨',
            false,
            undefined,
            undefined,
            currentChoices
          );
        }
        return;
      }

      // 📦 Direct Multi-Category Import from Single/Multi Image or PDF
      if (data.action?.type === 'DIRECT_CATEGORY_IMPORT' && onBatchImportToCategory) {
        const rawImport =
          Array.isArray(data.action.items) && data.action.items.length > 0
            ? data.action.items
            : Array.isArray(data.action.checklistItems)
            ? data.action.checklistItems
            : [];
        const rawCat = String(data.action.targetCategory || 'bag').toLowerCase();
        const resolvedCat: 'bag' | 'cart' | 'ambulance' | 'drug' | 'equipment' =
          /รถพยาบาล|ambulance/i.test(query) || /amb|พยาบาล/.test(rawCat)
            ? 'ambulance'
            : /รถฉุกเฉิน|ในรถ|เข้ารถ|ใส่รถ|\bcart\b/i.test(query) || /cart|รถ/.test(rawCat)
            ? 'cart'
            : /กระเป๋า|ในเป๋า|เข้ากระเป๋า|\bbag\b/i.test(query) || /bag|เป๋า/.test(rawCat)
            ? 'bag'
            : /คลังยา|ยา|\bdrug\b/i.test(query) || /drug|ยา/.test(rawCat)
            ? 'drug'
            : /ครุภัณฑ์|ห้องผ่าตัด|\beq\b|equipment/i.test(query) || /eq|room|ครุ/.test(rawCat)
            ? 'equipment'
            : 'bag';
        if (rawImport.length > 0) {
          setDbActionStatus('กำลังบันทึกรายการเข้าหมวดหมู่...');
          try {
            const importRes = await onBatchImportToCategory({
              targetCategory: resolvedCat,
              items: rawImport,
            });
            if (importRes.success) {
              setLiveProcessStep('done');
              const importAllLines = rawImport.map((it: any, idx: number) => {
                const expVal = it?.exp && it.exp !== '-' ? formatAnyExpDisplayBE(String(it.exp)) || String(it.exp) : '';
                return `${idx + 1}. **${it.name}**${it.qty || it.expected ? ` (${it.qty || it.expected})` : ''}${expVal ? ` · EXP ${expVal}` : ''}`;
              });
              const importCriticalLines = rawImport
                .filter((it: any) => {
                  const days = it?.exp && it.exp !== '-' ? diffDaysFromBangkokToday(String(it.exp)) : null;
                  return days !== null && days <= 90;
                })
                .map((it: any) => {
                  const expBe = formatAnyExpDisplayBE(String(it.exp)) || String(it.exp);
                  const days = diffDaysFromBangkokToday(String(it.exp)) ?? 0;
                  return `• **${it.name}** — EXP ${expBe} (${days < 0 ? '🔴 หมดอายุแล้ว!' : `🟡 อีก ${days} วัน`})`;
                });
              const concise = formatConciseBatchSummary({
                header: `✅ บันทึกรายการจากภาพเข้าหมวด **${importRes.categoryLabel}** เรียบร้อยแล้วค่ะ ✨🌸\n• เพิ่มใหม่ ${importRes.importedCount} รายการ · อัปเดต ${importRes.updatedCount} รายการ`,
                allLines: importAllLines,
                criticalLines: importCriticalLines,
              });
              addMessage(
                'ai',
                concise.text,
                true,
                undefined,
                undefined,
                currentChoices || ['สรุปความพร้อมทั้งวอร์ด', 'เปิดพรีวิวรายงาน PDF'],
                {
                  undoSnapshot: importRes.snapshot,
                  actionMeta: resolveNavigateActionMeta(importRes.targetCategory),
                  sources: groundingSources,
                  dbSaved: true,
                  detailTitle: concise.detailTitle,
                  detailLines: concise.detailLines,
                }
              );
              return;
            }
          } finally {
            setDbActionStatus(null);
          }
        }
      }

      // ⚡ Smart Inventory / Checklist Auto-Fill when AI returns AUTO_FILL_CHECKS
      if (data.action?.type === 'AUTO_FILL_CHECKS') {
        const rawChecklist = Array.isArray(data.action.checklistItems)
          ? data.action.checklistItems
          : [];
        if (rawChecklist.length > 0) {
          const mappedParsedItems = rawChecklist.map((it: any) => ({
            name: String(it?.name || '').trim(),
            expected: String(it?.expected ?? '1').trim(),
            actual: String(it?.actual ?? '1').trim(),
            exp: it?.exp && it.exp !== '-' ? String(it.exp).trim() : undefined,
            status:
              it?.status === 'EXPIRED'
                ? ('EXPIRED' as const)
                : it?.status === 'INCOMPLETE'
                ? ('INCOMPLETE' as const)
                : ('COMPLETE' as const),
            issue: it?.issue ? String(it.issue).trim() : undefined,
          }));
          const rawCat = String(data.action.targetCategory || 'bag').toLowerCase();
          let resolvedDirectCat: 'bag' | 'cart' | 'ambulance' | 'drug' | 'equipment' =
            /amb|พยาบาล/.test(rawCat)
              ? 'ambulance'
              : /cart|รถ/.test(rawCat)
              ? 'cart'
              : /drug|ยา/.test(rawCat)
              ? 'drug'
              : /eq|room|ครุ/.test(rawCat)
              ? 'equipment'
              : 'bag';

          if (/รถพยาบาล|ambulance/i.test(query)) {
            resolvedDirectCat = 'ambulance';
          } else if (/รถฉุกเฉิน|ในรถ|เข้ารถ|ใส่รถ|\bcart\b/i.test(query)) {
            resolvedDirectCat = 'cart';
          } else if (/เป๋า|กระเป๋า|\bbag\b/i.test(query)) {
            resolvedDirectCat = 'bag';
          } else if (/ยา|\bdrug\b/i.test(query)) {
            resolvedDirectCat = 'drug';
          } else if (/ครุภัณฑ์|equipment/i.test(query)) {
            resolvedDirectCat = 'equipment';
          }

          const isUserDirectSaveIntent =
            data.action.directSave === true ||
            /เอาใส่|แอด|บันทึก|นำเข้า|อัปเดต|อัพเดท|เพิ่มเข้า|ใส่ใน|เอาเข้า|ลงระบบ|ลงตาราง|ลงเว็บ|import|save|update/i.test(
              query
            );

          if (isUserDirectSaveIntent && onBatchImportToCategory) {
            setDbActionStatus('กำลังบันทึกรายการเข้าหมวดหมู่...');
            try {
              const importRes = await onBatchImportToCategory({
                targetCategory: resolvedDirectCat,
                items: mappedParsedItems,
              });
              if (importRes.success) {
                setLiveProcessStep('done');
                const importAllLines = mappedParsedItems.map((it: any, idx: number) => {
                  const expBe = it?.exp && it.exp !== '-' ? formatAnyExpDisplayBE(String(it.exp)) || String(it.exp) : '';
                  return `${idx + 1}. **${it.name}** (${it.actual || it.expected || '1'})${expBe ? ` · EXP ${expBe}` : ''}`;
                });
                const importCriticalLines = mappedParsedItems
                  .filter((it: any) => {
                    const days = it?.exp && it.exp !== '-' ? diffDaysFromBangkokToday(String(it.exp)) : null;
                    return days !== null && days <= 90;
                  })
                  .map((it: any) => {
                    const expBe = formatAnyExpDisplayBE(String(it.exp)) || String(it.exp);
                    const days = diffDaysFromBangkokToday(String(it.exp)) ?? 0;
                    return `• **${it.name}** — EXP ${expBe} (${days < 0 ? '🔴 หมดอายุแล้ว!' : `🟡 อีก ${days} วัน`})`;
                  });
                const concise = formatConciseBatchSummary({
                  header: `✅ บันทึกรายการจากใบตรวจเช็กเข้าหมวด **${importRes.categoryLabel}** เรียบร้อยแล้วค่ะ ✨🌸\n• เพิ่มใหม่ ${importRes.importedCount} รายการ · อัปเดต ${importRes.updatedCount} รายการ`,
                  allLines: importAllLines,
                  criticalLines: importCriticalLines,
                });
                addMessage(
                  'ai',
                  concise.text,
                  true,
                  undefined,
                  undefined,
                  currentChoices || ['สรุปความพร้อมทั้งวอร์ด', 'เปิดพรีวิวรายงาน PDF'],
                  {
                    undoSnapshot: importRes.snapshot,
                    actionMeta: resolveNavigateActionMeta(importRes.targetCategory),
                    sources: groundingSources,
                    dbSaved: true,
                    detailTitle: concise.detailTitle,
                    detailLines: concise.detailLines,
                  }
                );
                return;
              }
            } finally {
              setDbActionStatus(null);
            }
          }

          const completeCount = mappedParsedItems.filter((i: any) => i.status === 'COMPLETE').length;
          const diffItems = mappedParsedItems.filter((i: any) => i.status !== 'COMPLETE');
          const resolvedCat: 'bag' | 'cart' | 'ambulance' | 'drug' =
            resolvedDirectCat === 'equipment' ? 'bag' : resolvedDirectCat;
          const resolvedLocation =
            data.action.targetLocation ||
            (resolvedCat === 'cart' ? 'รถฉุกเฉิน' : resolvedCat === 'ambulance' ? 'รถพยาบาลฉุกเฉิน' : resolvedCat === 'drug' ? 'คลังยา' : 'กระเป๋าฉุกเฉิน');

          addMessage(
            'ai',
            data.text ||
              `อ่านใบตรวจเช็กเรียบร้อยแล้วค่ะ (ทั้งหมด ${mappedParsedItems.length} รายการ) สามารถกดยืนยันลงข้อมูลเข้าเว็บด้านล่างได้เลยนะคะ ✨🌸`,
            true,
            undefined,
            undefined,
            currentChoices || ['📋 สรุปส่งเวร (Shift Handover)', '🚗 ตรวจเช็กรถฉุกเฉิน', '💼 ตรวจเช็กกระเป๋าฉุกเฉิน'],
            {
              parsedItems: mappedParsedItems,
              targetCategory: resolvedCat,
              targetLocation: resolvedLocation,
              actionMeta: resolveNavigateActionMeta(resolvedCat),
              diffSummary: {
                total: mappedParsedItems.length,
                completeCount,
                diffCount: diffItems.length,
                restockCount: diffItems.length,
              },
              diffItems,
              restockItems: diffItems,
              sources: groundingSources,
            }
          );
          return;
        }
      }

      const returnedCalls: Array<{ name: string; args?: Record<string, any> }> =
        Array.isArray(data.functionCalls) && data.functionCalls.length > 0
          ? data.functionCalls
          : data.functionCall
          ? [data.functionCall]
          : [];

      if (returnedCalls.length > 0) {
        const formatExpForDisplay = (val?: string): string => {
          if (!val || val === '-') return '-';
          return formatAnyExpDisplayBE(val) || String(val).trim();
        };

        const formatSummaryToken = (tok: string): string =>
          tok.replace(/EXP:\s*(\d{4}-\d{2}-\d{2})/g, (_all, iso) => `EXP: ${formatExpForDisplay(iso)}`);

        const resolveTargetCat = (val: string): '' | 'room' | 'drug' | 'bag' | 'cart' | 'ambulance' => {
          const v = String(val || '').trim().toLowerCase();
          if (!v) return '';
          if (v === 'equipment' || v === 'room' || /ครุ|\bor\b|^or\d/.test(v)) return 'room';
          if (v === 'drugs' || v === 'drug' || /คลังยา|ยา/.test(v)) return 'drug';
          if (v === 'emergency_bag' || v === 'bag' || /เป๋า|กระเป๋า|bag/.test(v)) return 'bag';
          if (v === 'ambulance' || /พยาบาล|amb/.test(v)) return 'ambulance';
          if (v === 'crash_cart' || v === 'cart' || /รถฉุกเฉิน|ในรถ|รถ|cart/.test(v)) return 'cart';
          // Fallback: check Ward AI Memory rules
          const memMatch = wardAiMemory.find((m) => {
            const trig = String(m.triggerPhrase || '').trim().toLowerCase();
            return trig && (v === trig || v.includes(trig) || trig.includes(v));
          });
          if (memMatch) {
            const mc = String(memMatch.category || '').toLowerCase();
            if (mc === 'bag' || mc === 'cart' || mc === 'ambulance' || mc === 'drug' || mc === 'room') return mc;
            if (mc === 'equipment') return 'room';
            const mm = String(memMatch.meaning || '').toLowerCase();
            if (/กระเป๋า|bag/.test(mm)) return 'bag';
            if (/รถพยาบาล|ambulance/.test(mm)) return 'ambulance';
            if (/รถฉุกเฉิน|cart/.test(mm)) return 'cart';
            if (/คลังยา|drug/.test(mm)) return 'drug';
            if (/ครุภัณฑ์|equipment|\bor\b/.test(mm)) return 'room';
          }
          return '';
        };

        const expandQueryWithWardMemory = (rawQuery: string): { expanded: string; hintedCat: '' | 'room' | 'drug' | 'bag' | 'cart' | 'ambulance' } => {
          const q = String(rawQuery || '').trim();
          const qLower = q.toLowerCase();
          let hintedCat: '' | 'room' | 'drug' | 'bag' | 'cart' | 'ambulance' = '';
          const extras: string[] = [];
          wardAiMemory.forEach((m) => {
            const trig = String(m.triggerPhrase || '').trim().toLowerCase();
            const meaning = String(m.meaning || '').trim();
            if (!trig || !meaning) return;
            if (qLower === trig || qLower.includes(trig)) {
              extras.push(meaning);
              if (!hintedCat) {
                hintedCat = resolveTargetCat(m.category || '') || resolveTargetCat(meaning);
              }
            }
          });
          return {
            expanded: extras.length > 0 ? `${q} ${extras.join(' ')}`.trim() : q,
            hintedCat,
          };
        };

        const inferSubItemLabel = (
          item: {
            name?: string;
            subItems?: string[];
            subExps?: Array<{ label?: string; exp?: string; hasNoExp?: boolean }>;
          },
          rawQuery: string,
          explicitSub?: string
        ): string | undefined => {
          const cleanExplicit = explicitSub?.trim();
          const labels: string[] = [];
          if (Array.isArray(item.subExps)) {
            item.subExps.forEach((se) => {
              const l = String(se?.label || '').trim();
              if (l && !labels.includes(l)) labels.push(l);
            });
          }
          if (Array.isArray(item.subItems)) {
            item.subItems.forEach((l) => {
              const clean = String(l || '').trim();
              if (clean && !labels.includes(clean)) labels.push(clean);
            });
          }

          if (cleanExplicit) {
            const idx = findMatchingSubItemIndex(labels, cleanExplicit);
            return idx >= 0 ? labels[idx] : cleanExplicit;
          }
          if (labels.length === 0) return undefined;

          const explicitTokenMatch = rawQuery.match(
            /(?:เบอร์|ขนาด|ไซส์|ไซด์|no\.?)\s*([0-9]+(?:\.[0-9]+)?|[a-zก-๙0-9.-]+)/i
          );
          if (explicitTokenMatch?.[1]) {
            const idx = findMatchingSubItemIndex(labels, explicitTokenMatch[1]);
            if (idx >= 0) return labels[idx];
            return explicitTokenMatch[1].trim();
          }

          const idxDirect = findMatchingSubItemIndex(labels, rawQuery);
          if (idxDirect >= 0) return labels[idxDirect];

          const queryTokens = rawQuery.trim().split(/[\s,]+/).filter(Boolean);
          for (const tok of queryTokens) {
            const idx = findMatchingSubItemIndex(labels, tok);
            if (idx >= 0) return labels[idx];
          }

          const trailingNum = rawQuery.match(/\b(\d+(?:\.\d+)?)\b\s*$/);
          if (trailingNum?.[1] && item.name && !item.name.includes(trailingNum[1])) {
            return trailingNum[1];
          }
          return undefined;
        };

        setLiveProcessStep('execute');
        const isMultiAction = returnedCalls.length > 1;
        const mutatingToolNames = new Set([
          'save_ward_memory',
          'batch_update_items',
          'update_item_expiry',
          'update_specific_item',
          'updateInventoryItem',
          'update_item_status',
          'add_new_item',
          'manage_inventory',
          'manage_images',
          'manage_checks',
          'resetChecklist',
        ]);
        const hasMutatingCall = returnedCalls.some((c) => mutatingToolNames.has(c.name));
        const sharedMultiSnapshot =
          isMultiAction && hasMutatingCall && onCaptureSnapshot
            ? onCaptureSnapshot('ก่อนดำเนินการหลายคำสั่งต่อเนื่อง')
            : undefined;
        const multiSummaryParts: string[] = [];
        let multiUndoFallback: AuraDataSnapshot | undefined;
        let multiDbSaved = true;
        let multiHasMutationResult = false;
        const multiChoices: string[] = [];
        let deferredModalOp: (() => void) | null = null;

        const dispatchStepMessage = (
          text: string,
          isCard = false,
          choices?: string[],
          extra?: Partial<ChatMessage>,
          mutated = false
        ) => {
          if (isMultiAction) {
            if (text.trim()) multiSummaryParts.push(text.trim());
            if (mutated || extra?.undoSnapshot) {
              multiHasMutationResult = true;
              if (!multiUndoFallback && extra?.undoSnapshot) {
                multiUndoFallback = extra.undoSnapshot;
              }
            }
            if (extra?.dbSaved === false) multiDbSaved = false;
            if (Array.isArray(choices)) {
              choices.forEach((c) => {
                if (c && !multiChoices.includes(c)) multiChoices.push(c);
              });
            }
          } else {
            addMessage('ai', text, isCard, undefined, undefined, choices, extra);
          }
        };

        const memoryCalls = returnedCalls.filter((c) => c.name === 'save_ward_memory');
        const updateToolNames = new Set([
          'batch_update_items',
          'update_item_expiry',
          'update_specific_item',
          'updateInventoryItem',
          'update_item_status',
        ]);
        const updateCalls = returnedCalls.filter((c) => updateToolNames.has(c.name));
        const otherCalls = returnedCalls.filter(
          (c) => c.name !== 'save_ward_memory' && !updateToolNames.has(c.name)
        );

        // 1. Handle Ward AI Memory saves
        if (memoryCalls.length > 0) {
          setDbActionStatus('กำลังบันทึกความจำเฉพาะวอร์ด...');
          try {
            const savedList: WardAiMemoryItem[] = [];
            let allDbSaved = true;
            const errors: string[] = [];
            for (const mc of memoryCalls) {
              const triggerPhrase = String(mc.args?.triggerPhrase || '').trim();
              const meaning = String(mc.args?.meaning || '').trim();
              if (!triggerPhrase || !meaning) continue;
              if (onSaveWardMemory) {
                const memRes = await onSaveWardMemory({
                  triggerPhrase,
                  meaning,
                  category: mc.args?.category ? String(mc.args.category).trim() : undefined,
                  ruleType: mc.args?.ruleType ? String(mc.args.ruleType).trim() : undefined,
                });
                if (memRes.memoryItem) {
                  savedList.push(memRes.memoryItem);
                }
                if (!memRes.dbSaved) {
                  allDbSaved = false;
                  if (memRes.error) errors.push(memRes.error);
                }
              }
            }
            if (savedList.length > 0) {
              setWardAiMemory((prev) => {
                const next = [...prev];
                savedList.forEach((item) => {
                  const idx = next.findIndex((p) => p.id === item.id || p.triggerPhrase.toLowerCase() === item.triggerPhrase.toLowerCase());
                  if (idx >= 0) next[idx] = item;
                  else next.unshift(item);
                });
                try {
                  localStorage.setItem(`aura_ward_memory_${resolveWardId(activeChannelId)}`, JSON.stringify(next));
                } catch {}
                return next;
              });
              const lines = savedList
                .map((m, i) => `${i + 1}. **"${m.triggerPhrase}"** ➔ ${m.meaning}${m.category ? ` (${m.category})` : ''}`)
                .join('\n');
              dispatchStepMessage(
                allDbSaved
                  ? `🧠 น้องออร่าจดจำคำศัพท์เฉพาะของวอร์ดลงฐานข้อมูลถาวรเรียบร้อยแล้วค่ะ!\n${lines}\n\nต่อไปนี้สั่งด้วยคำเหล่านี้ได้เลยนะคะ ✨🌸`
                  : `⚠️ น้องออร่าจดจำคำศัพท์ในเครื่องไว้ให้ชั่วคราวแล้วค่ะ แต่ยังไม่สามารถยืนยันการบันทึกลง Cloud (Firestore) ได้ในขณะนี้:\n${lines}${errors.length > 0 ? `\n• สาเหตุ: ${errors[0]}` : ''}`,
                true,
                currentChoices || ['📋 สรุปส่งเวร (Shift Handover)', '💼 ตรวจเช็กกระเป๋าฉุกเฉิน'],
                { sources: groundingSources, dbSaved: allDbSaved },
                true
              );
            } else {
              dispatchStepMessage('⚠️ รบกวนระบุคำย่อและความหมายที่ต้องการให้น้องออร่าจำให้ชัดเจนอีกครั้งนะคะ ✨');
            }
          } finally {
            setDbActionStatus(null);
          }
        }

        // 2. Handle Batch / Single Inventory & Expiry Updates
        if (updateCalls.length > 0) {
          interface RawUpdateReq {
            itemName: string;
            sizeOrSpec?: string;
            roomOrLocation?: string;
            category?: string;
            subItemLabel?: string;
            expiryDate?: any;
            lotNumber?: string;
            quantity?: any;
            status?: string;
            newName?: string;
            moveToRoomOrGroup?: string;
            note?: string;
          }

          const rawUpdateRequests: RawUpdateReq[] = [];
          updateCalls.forEach((uc) => {
            const uArgs = uc.args || {};
            if (uc.name === 'batch_update_items' && Array.isArray(uArgs.updates)) {
              uArgs.updates.forEach((entry: any) => {
                if (!entry || !String(entry.itemName || '').trim()) return;
                rawUpdateRequests.push({
                  itemName: String(entry.itemName).trim(),
                  sizeOrSpec: entry.sizeOrSpec ? String(entry.sizeOrSpec).trim() : undefined,
                  roomOrLocation: entry.roomOrLocation ? String(entry.roomOrLocation).trim() : undefined,
                  category: entry.category || entry.targetCategory ? String(entry.category || entry.targetCategory).trim() : undefined,
                  subItemLabel: entry.subItemLabel ? String(entry.subItemLabel).trim() : undefined,
                  expiryDate: entry.expiryDate ?? entry.newExp,
                  lotNumber: entry.lotNumber ? String(entry.lotNumber).trim() : undefined,
                  quantity: entry.quantity ?? entry.newQty,
                  status: entry.status ?? entry.newStatus,
                  newName: entry.newName ? String(entry.newName).trim() : undefined,
                  moveToRoomOrGroup: entry.moveToRoomOrGroup ? String(entry.moveToRoomOrGroup).trim() : undefined,
                  note: entry.note ? String(entry.note).trim() : undefined,
                });
              });
            } else if (String(uArgs.itemName || '').trim()) {
              rawUpdateRequests.push({
                itemName: String(uArgs.itemName).trim(),
                sizeOrSpec: uArgs.sizeOrSpec ? String(uArgs.sizeOrSpec).trim() : undefined,
                roomOrLocation: uArgs.roomOrLocation ? String(uArgs.roomOrLocation).trim() : undefined,
                category: uArgs.category || uArgs.targetCategory ? String(uArgs.category || uArgs.targetCategory).trim() : undefined,
                subItemLabel: uArgs.subItemLabel ? String(uArgs.subItemLabel).trim() : undefined,
                expiryDate: uArgs.expiryDate ?? uArgs.newExp,
                lotNumber: uArgs.lotNumber ? String(uArgs.lotNumber).trim() : undefined,
                quantity: uArgs.newQty ?? uArgs.quantity,
                status: uArgs.newStatus ?? uArgs.status,
                newName: uArgs.newName ? String(uArgs.newName).trim() : undefined,
                moveToRoomOrGroup: uArgs.moveToRoomOrGroup ? String(uArgs.moveToRoomOrGroup).trim() : undefined,
                note: uArgs.note ? String(uArgs.note).trim() : undefined,
              });
            }
          });

          const catalog = buildUnifiedCatalog();
          const resolveSingleRequest = (reqItem: RawUpdateReq) => {
            const rawCombined = `${reqItem.itemName || ''} ${reqItem.sizeOrSpec || ''}`.trim();
            const { expanded: memoryExpandedName, hintedCat } = expandQueryWithWardMemory(rawCombined);
            const rawRoomOrLoc = String(reqItem.roomOrLocation || '').trim().toLowerCase();
            const rawTargetCat = String(reqItem.category || '').trim().toLowerCase();
            const mappedTargetType =
              resolveTargetCat(rawTargetCat) || resolveTargetCat(rawRoomOrLoc) || hintedCat;

            let scopedCatalog =
              mappedTargetType
                ? catalog.filter((c) => c.targetType === mappedTargetType)
                : catalog;
            if (rawRoomOrLoc) {
              const locFiltered = scopedCatalog.filter(
                (c) =>
                  c.targetType === rawRoomOrLoc ||
                  (c.roomId && c.roomId.toLowerCase() === rawRoomOrLoc) ||
                  c.groupName?.toLowerCase().includes(rawRoomOrLoc) ||
                  c.locationLabel.toLowerCase().includes(rawRoomOrLoc)
              );
              if (locFiltered.length > 0) scopedCatalog = locFiltered;
            }

            const candidatePool = scopedCatalog.length > 0 ? scopedCatalog : catalog;
            let matched = findBestMedicalMatches(
              rawCombined,
              candidatePool,
              (c) => c.name,
              (c) => c.spec
            );
            if (matched.length === 0 && memoryExpandedName !== rawCombined) {
              matched = findBestMedicalMatches(
                memoryExpandedName,
                candidatePool,
                (c) => c.name,
                (c) => c.spec
              );
            }
            if (matched.length === 0) {
              matched = findFuzzyDrugOrItemMatches(memoryExpandedName, candidatePool, {
                getName: (c) => c.name,
                getSpec: (c) => c.spec,
                getCodes: (c) => c.codes || [],
                minScore: 45,
              }).map((r) => r.item);
            }
            if (matched.length === 0) {
              const subHits = candidatePool.filter((c) => {
                const labels = [
                  ...(Array.isArray(c.subExps) ? c.subExps.map((se) => String(se.label || '')) : []),
                  ...(Array.isArray(c.subItems) ? c.subItems.map((s) => String(s || '')) : []),
                ].filter(Boolean);
                if (labels.length === 0) return false;
                return (
                  findMatchingSubItemIndex(labels, rawCombined) >= 0 ||
                  findMatchingSubItemIndex(labels, memoryExpandedName) >= 0 ||
                  (reqItem.subItemLabel ? findMatchingSubItemIndex(labels, reqItem.subItemLabel) >= 0 : false)
                );
              });
              if (subHits.length > 0) matched = subHits;
            }

            return {
              reqItem,
              rawCombined,
              rawRoomOrLoc,
              mappedTargetType,
              matched,
            };
          };

          const resolvedEntries = rawUpdateRequests.map(resolveSingleRequest);

          // Single-item size disambiguation guard (preserve safety when ambiguous)
          if (resolvedEntries.length === 1 && resolvedEntries[0].matched.length > 1) {
            const first = resolvedEntries[0];
            const queryHasNumber = extractSignificantNumbers(first.rawCombined).length > 0;
            const distinctSizedCandidates = first.matched.filter((m, i, arr) => {
              const mNums = extractSignificantNumbers(`${m.name} ${m.spec}`);
              if (mNums.length === 0) return false;
              return arr.findIndex((o) => o.itemId === m.itemId) === i;
            });
            if (
              !queryHasNumber &&
              distinctSizedCandidates.length > 1 &&
              !first.rawRoomOrLoc &&
              !first.mappedTargetType &&
              !first.reqItem.subItemLabel
            ) {
              const sizeChoices = distinctSizedCandidates
                .slice(0, 3)
                .map((c) => `${c.name}${c.spec ? ` ${c.spec}` : ''}`);
              addMessage(
                'ai',
                `⚠️ พบรายการ "${first.rawCombined}" หลายขนาดในระบบค่ะ เพื่อป้องกันการอัปเดตผิดขนาด รบกวนระบุขนาดที่ต้องการแก้ไขด้วยนะคะ:`,
                false,
                undefined,
                undefined,
                sizeChoices.map(
                  (label) =>
                    `อัปเดต ${label}${
                      first.reqItem.expiryDate
                        ? ` EXP ${formatAnyExpDisplayBE(String(first.reqItem.expiryDate)) || first.reqItem.expiryDate}`
                        : ''
                    }${
                      first.reqItem.quantity !== undefined ? ` จำนวน ${first.reqItem.quantity}` : ''
                    }${first.reqItem.lotNumber ? ` Lot ${first.reqItem.lotNumber}` : ''}`
                )
              );
              setLiveProcessStep(null);
              return;
            }
          }

          const parseStatusArg = (rawStr?: string) => {
            const s = String(rawStr || '').trim();
            if (!s) return undefined;
            if (s.includes('ชำรุด')) return 'ชำรุด' as const;
            if (s.includes('ส่งคืน')) return 'ส่งคืน' as const;
            if (s.includes('สำรอง')) return 'เก็บสำรอง' as const;
            if (s.includes('ผิด') || s.includes('ไม่')) return 'ผิดปกติ' as const;
            return 'ปกติ' as const;
          };

          const parseExpArg = (rawExpArg: any) => {
            if (rawExpArg === undefined || rawExpArg === null) return undefined;
            const s = String(rawExpArg).trim();
            if (!s) return undefined;
            if (s === '-' || /no\s*exp|ไม่มี/i.test(s)) return '-';
            return normalizeExpDateToIso(s) || normalizeExpDate(s).expDate;
          };

          const unmatchedNames: string[] = [];
          const batchPayload: Array<{
            targetType: 'drug' | 'bag' | 'cart' | 'ambulance' | 'room';
            itemId: string;
            itemName?: string;
            locationLabel?: string;
            roomId?: string;
            newExp?: string;
            subItemLabel?: string;
            lotNumber?: string;
            newQty?: string | number;
            newStatus?: 'ปกติ' | 'ผิดปกติ' | 'ไม่ปกติ' | 'ชำรุด' | 'ส่งคืน' | 'เก็บสำรอง';
            newName?: string;
            moveToRoomOrGroup?: string;
            note?: string;
          }> = [];

          resolvedEntries.forEach(({ reqItem, rawCombined, matched }) => {
            if (matched.length === 0) {
              unmatchedNames.push(rawCombined || reqItem.itemName);
              return;
            }
            const target = matched[0];
            const inferredSub = inferSubItemLabel(target, rawCombined, reqItem.subItemLabel);
            batchPayload.push({
              targetType: target.targetType,
              itemId: target.itemId,
              itemName: target.name,
              locationLabel: target.locationLabel,
              roomId: target.roomId,
              newExp: parseExpArg(reqItem.expiryDate),
              subItemLabel: inferredSub,
              lotNumber: reqItem.lotNumber,
              newQty: reqItem.quantity,
              newStatus: parseStatusArg(reqItem.status),
              newName: reqItem.newName,
              moveToRoomOrGroup: reqItem.moveToRoomOrGroup,
              note: reqItem.note,
            });
          });

          if (batchPayload.length === 0) {
            dispatchStepMessage(
              `❌ น้องออร่าไม่พบรายการที่ตรงกับ: ${unmatchedNames.map((n) => `"${n}"`).join(', ')} ในระบบค่ะ กรุณาระบุชื่อยา/อุปกรณ์และหมวดหมู่ให้ชัดเจนแล้วลองอีกครั้งนะคะ ✨`
            );
          } else if (onBatchUpdateInventoryItems) {
            setDbActionStatus(
              batchPayload.length > 1
                ? `กำลังอัปเดต ${batchPayload.length} รายการลงฐานข้อมูล...`
                : 'กำลังบันทึกลงฐานข้อมูล...'
            );
            try {
              const batchRes = await onBatchUpdateInventoryItems(batchPayload);
              const isDbVerified = batchRes.success && batchRes.dbSaved === true;

              if (batchRes.updatedResults.length > 0) {
                updateRecentReferencedItems(
                  batchPayload.map((p) => ({
                    id: p.itemId,
                    name: p.newName || p.itemName || '',
                    category: p.targetType,
                    location: p.locationLabel,
                    exp: p.newExp,
                  }))
                );
                const lines = batchRes.updatedResults.map((r, idx) => {
                  const subTag = r.subItemLabel ? ` [${r.subItemLabel}]` : '';
                  const formattedChanges =
                    r.changesSummary.map(formatSummaryToken).join(', ') || 'บันทึกข้อมูลแล้ว';
                  return `${idx + 1}. **${r.updatedName}** (${r.locationLabel})${subTag} ➔ ${formattedChanges}`;
                });

                const failedAll = [
                  ...batchRes.failedItems.map((f) => `${f.name} (${f.reason})`),
                  ...unmatchedNames.map((n) => `${n} (ไม่พบในระบบ)`),
                ];
                const missedSection =
                  failedAll.length > 0
                    ? `\n\n⚠️ รายการที่ยังไม่พบหรืออัปเดตไม่สำเร็จ (${failedAll.length}):\n• ${failedAll.join('\n• ')}`
                    : '';

                const criticalLines = batchRes.updatedResults
                  .filter((r) => {
                    const days = r.newExp && r.newExp !== '-' ? diffDaysFromBangkokToday(r.newExp) : null;
                    return days !== null && days <= 90;
                  })
                  .map((r) => {
                    const expBe = formatExpForDisplay(r.newExp);
                    const days = diffDaysFromBangkokToday(r.newExp) ?? 0;
                    return `• **${r.updatedName}** — EXP ${expBe} (${days < 0 ? '🔴 หมดอายุแล้ว!' : `🟡 อีก ${days} วัน`})`;
                  });

                const headerText = isDbVerified
                  ? batchRes.updatedResults.length > 1
                    ? `✅ อัปเดตสำเร็จ ${batchRes.updatedResults.length} รายการ (บันทึกลงฐานข้อมูลแล้ว):`
                    : `✅ อัปเดตข้อมูลเรียบร้อยแล้ว (บันทึกลงฐานข้อมูลแล้ว):`
                  : `⚠️ อัปเดตข้อมูล ${batchRes.updatedResults.length} รายการในเครื่องชั่วคราวแล้ว แต่ยังไม่สามารถยืนยันการบันทึกลง Cloud (Firestore) ได้ในขณะนี้ค่ะ${batchRes.error ? `\n• สาเหตุ: ${batchRes.error}` : ''}`;

                const concise = formatConciseBatchSummary({
                  header: headerText,
                  allLines: lines,
                  criticalLines,
                  missedSection,
                });

                const primaryUpdated = batchRes.updatedResults[0];
                dispatchStepMessage(
                  concise.text,
                  true,
                  currentChoices || ['📋 สรุปส่งเวร (Shift Handover)', '💊 เช็กสต็อกยา'],
                  {
                    undoSnapshot: batchRes.snapshot,
                    actionMeta: resolveNavigateActionMeta(
                      primaryUpdated?.targetType,
                      batchPayload[0]?.roomId
                    ),
                    sources: groundingSources,
                    dbSaved: isDbVerified,
                    detailTitle: concise.detailTitle,
                    detailLines: concise.detailLines,
                  },
                  true
                );
              } else {
                dispatchStepMessage(
                  `❌ ไม่สามารถอัปเดตรายการได้: ${[...batchRes.failedItems.map((f) => `${f.name}: ${f.reason}`), ...unmatchedNames].join(', ')}`
                );
              }
            } finally {
              setDbActionStatus(null);
            }
          } else if (onUpdateInventoryItem) {
            const snap = isMultiAction ? sharedMultiSnapshot : onCaptureSnapshot?.(`ก่อนแก้ไข ${batchPayload.length} รายการ`);
            setDbActionStatus('กำลังบันทึกลงฐานข้อมูล...');
            try {
              const okLines: string[] = [];
              let allSaved = true;
              for (let i = 0; i < batchPayload.length; i++) {
                const p = batchPayload[i];
                const res = await onUpdateInventoryItem(p);
                if (res.success) {
                  if (!res.dbSaved) allSaved = false;
                  const ch: string[] = [];
                  if (p.newExp) ch.push(`EXP: ${formatExpForDisplay(p.newExp)}`);
                  if (p.lotNumber) ch.push(`Lot: ${p.lotNumber}`);
                  if (p.newQty !== undefined) ch.push(`จำนวน: ${p.newQty}`);
                  if (p.newStatus) ch.push(`สถานะ: ${p.newStatus}`);
                  okLines.push(`${okLines.length + 1}. **${res.updatedName}** (${p.locationLabel || ''}) ➔ ${ch.join(', ') || 'บันทึกแล้ว'}`);
                }
              }
              updateRecentReferencedItems(
                batchPayload.map((p) => ({
                  id: p.itemId,
                  name: p.newName || p.itemName || '',
                  category: p.targetType,
                  location: p.locationLabel,
                  exp: p.newExp,
                }))
              );
              const conciseOk = formatConciseBatchSummary({
                header: allSaved
                  ? `✅ อัปเดตสำเร็จ ${okLines.length} รายการ:`
                  : `⚠️ อัปเดตในเครื่องชั่วคราวแล้ว ${okLines.length} รายการ (ยังรอยืนยัน Cloud):`,
                allLines: okLines,
              });
              dispatchStepMessage(
                conciseOk.text,
                true,
                currentChoices || ['📋 สรุปส่งเวร (Shift Handover)', '💊 เช็กสต็อกยา'],
                {
                  undoSnapshot: snap,
                  sources: groundingSources,
                  dbSaved: allSaved,
                  detailTitle: conciseOk.detailTitle,
                  detailLines: conciseOk.detailLines,
                },
                true
              );
            } finally {
              setDbActionStatus(null);
            }
          }
        }

        // 3. Handle All Remaining Tool Calls
        for (const call of otherCalls) {
          const { name, args } = call;

          if (name === 'generateShiftHandover') {
            const handoverText = buildShiftHandoverReport();
            addMessage(
              'ai',
              handoverText,
              true,
              undefined,
              undefined,
              currentChoices || ['💊 ตรวจสอบยาใกล้หมดอายุ', '🚗 ตรวจเช็กรถฉุกเฉิน'],
              { handoverText }
            );
          } else if (name === 'delete_specific_items') {
            if (wardLocks?.canDelete === false) {
              dispatchStepMessage('🔒 ระบบถูกล็อกการลบโดยผู้ดูแลระบบ (ไม่สามารถลบข้อมูลได้)');
              continue;
            }
            const queries: string[] = Array.isArray(args?.itemQueries)
              ? args.itemQueries.map((q: any) => String(q || '').trim()).filter(Boolean)
              : args?.itemName
              ? [String(args.itemName).trim()]
              : [];
            const rawCat = String(args?.category || 'all').toLowerCase().trim();
            const rawRoomOrGroup = String(args?.roomOrGroup || '').toLowerCase().trim();
            const normalizedTargetType =
              rawCat === 'equipment' || rawCat === 'room' || /ครุ|or/.test(rawCat)
                ? 'room'
                : rawCat === 'drugs' || rawCat === 'drug' || /ยา/.test(rawCat)
                ? 'drug'
                : rawCat === 'bag' || /เป๋า|bag/.test(rawCat)
                ? 'bag'
                : rawCat === 'cart' || /รถฉุกเฉิน|cart/.test(rawCat)
                ? 'cart'
                : rawCat === 'ambulance' || /พยาบาล|amb/.test(rawCat)
                ? 'ambulance'
                : 'all';

            const catalog = buildUnifiedCatalog();
            let scoped =
              normalizedTargetType !== 'all'
                ? catalog.filter((c) => c.targetType === normalizedTargetType)
                : catalog;
            if (rawRoomOrGroup) {
              const roomFiltered = scoped.filter(
                (c) =>
                  c.roomId?.toLowerCase() === rawRoomOrGroup ||
                  c.groupName?.toLowerCase().includes(rawRoomOrGroup) ||
                  c.locationLabel.toLowerCase().includes(rawRoomOrGroup)
              );
              if (roomFiltered.length > 0) scoped = roomFiltered;
            }

            const collectedTargets: Array<{
              targetType: 'drug' | 'bag' | 'cart' | 'ambulance' | 'room';
              itemId: string;
              roomId?: string;
              name: string;
              locationLabel: string;
              groupName?: string;
            }> = [];
            const seenKeys = new Set<string>();

            queries.forEach((qStr) => {
              const cleanedQ = qStr.trim();
              const qLower = cleanedQ.toLowerCase();
              const directHits = scoped.filter((c) => {
                const nameLower = c.name.toLowerCase();
                const strippedName = sanitizeItemName(nameLower).trim();
                const strippedQ = sanitizeItemName(qLower).trim();
                if (nameLower === qLower || nameLower.includes(qLower)) return true;
                if (strippedQ && (strippedName === strippedQ || strippedName.includes(strippedQ))) return true;
                if (c.codes?.some((cd) => cd.toLowerCase() === qLower)) return true;
                return false;
              });

              const picks =
                directHits.length > 0
                  ? directHits
                  : findBestMedicalMatches(cleanedQ, scoped, (c) => c.name, (c) => c.spec).slice(0, 3);

              picks.forEach((p) => {
                const dedupKey = `${p.targetType}:${p.roomId || ''}:${p.itemId}`;
                if (!seenKeys.has(dedupKey)) {
                  seenKeys.add(dedupKey);
                  collectedTargets.push({
                    targetType: p.targetType,
                    itemId: p.itemId,
                    roomId: p.roomId,
                    name: p.name,
                    locationLabel: p.locationLabel,
                    groupName: p.groupName,
                  });
                }
              });
            });

            if (collectedTargets.length === 0) {
              dispatchStepMessage(
                `❌ น้องออร่าไม่พบรายการที่ตรงกับ "${queries.join(', ')}" ในระบบค่ะ กรุณาตรวจสอบชื่อรายการหรือหมวดหมู่แล้วลองระบุใหม่อีกครั้งนะคะ ✨`
              );
            } else {
              updateRecentReferencedItems(
                collectedTargets.map((t) => ({
                  id: t.itemId,
                  name: t.name,
                  category: t.targetType,
                  location: t.locationLabel,
                }))
              );
              addConfirmationCard(
                `ยืนยันการลบ ${collectedTargets.length} รายการเจาะจง`,
                `⚠️ น้องออร่าพบรายการที่ตรงกับคำสั่ง **${collectedTargets.length} รายการ** กรุณาตรวจสอบรายการด้านล่างแล้วกดยืนยันเพื่อลบออกจากระบบและ Cloud ถาวรนะคะ:`,
                collectedTargets[0].locationLabel,
                {
                  actionKind: 'delete_specific_items',
                  itemCount: collectedTargets.length,
                  specificTargets: collectedTargets,
                }
              );
            }
          } else if (name === 'add_new_item') {
            if (wardLocks?.canEditStructure === false) {
              dispatchStepMessage('🔒 ระบบถูกล็อกการเพิ่มรายการใหม่และแก้ไขโครงสร้างโดยผู้ดูแลระบบ');
              continue;
            }
            const rawCat = String(args?.category || 'bag').toLowerCase().trim();
            const resolvedCat: 'equipment' | 'drug' | 'bag' | 'cart' | 'ambulance' =
              rawCat === 'equipment' || rawCat === 'room' || /ครุ/.test(rawCat)
                ? 'equipment'
                : rawCat === 'drug' || rawCat === 'drugs' || /ยา/.test(rawCat)
                ? 'drug'
                : rawCat === 'ambulance' || /พยาบาล|amb/.test(rawCat)
                ? 'ambulance'
                : rawCat === 'cart' || /รถฉุกเฉิน/.test(rawCat)
                ? 'cart'
                : 'bag';
            const itemName = String(args?.name || '').trim();
            if (!itemName) {
              dispatchStepMessage('⚠️ รบกวนระบุชื่อรายการที่ต้องการเพิ่มให้ชัดเจนด้วยนะคะ ✨');
            } else if (onAddNewItem) {
              setDbActionStatus('กำลังเพิ่มรายการใหม่...');
              try {
                const addRes = await onAddNewItem({
                  category: resolvedCat,
                  name: itemName,
                  subItemLabel: args?.subItemLabel ? String(args.subItemLabel).trim() : undefined,
                  groupOrRoom: args?.groupOrRoom,
                  qty: args?.qty,
                  unit: args?.unit,
                  expDate: args?.expDate,
                  spec: args?.spec,
                  status: args?.status,
                  note: args?.note,
                });
                if (addRes.success) {
                  updateRecentReferencedItems([
                    {
                      id: '',
                      name: addRes.addedLabel,
                      category: resolvedCat,
                      location: addRes.categoryLabel,
                      exp: args?.expDate ? String(args.expDate) : undefined,
                    },
                  ]);
                  dispatchStepMessage(
                    `✅ เพิ่มรายการ **${addRes.addedLabel}** ลงในหมวด **${addRes.categoryLabel}** และบันทึกลง Cloud เรียบร้อยแล้วค่ะ ✨🌸`,
                    true,
                    currentChoices || ['📋 สรุปส่งเวร (Shift Handover)'],
                    {
                      undoSnapshot: addRes.snapshot,
                      actionMeta: resolveNavigateActionMeta(resolvedCat, args?.groupOrRoom),
                      sources: groundingSources,
                      dbSaved: true,
                    },
                    true
                  );
                } else {
                  dispatchStepMessage(`❌ ไม่สามารถเพิ่ม "${itemName}" ได้ กรุณาลองใหม่อีกครั้งนะคะ`);
                }
              } finally {
                setDbActionStatus(null);
              }
            }
          } else if (name === 'resetChecklist') {
            const targetArg = String(args?.target || '').toLowerCase();
            const catsToReset: ('bag' | 'cart' | 'ambulance')[] =
              targetArg.includes('ambulance') || targetArg.includes('พยาบาล')
                ? ['ambulance']
                : targetArg.includes('cart')
                ? ['cart']
                : targetArg.includes('bag')
                ? ['bag']
                : ['bag', 'cart', 'ambulance'];
            const snap = isMultiAction ? sharedMultiSnapshot : onCaptureSnapshot?.(`ก่อนรีเซ็ตตาราง ${targetArg || 'all'}`);
            setDbActionStatus('กำลังดำเนินการบนหน้าเว็บ...');
            try {
              catsToReset.forEach((c) => clearChannelCategory(activeChannelId, c));
              reRenderData();
              await Promise.resolve();
              dispatchStepMessage(
                isMultiAction
                  ? `🧹 รีเซ็ตตารางการตรวจเช็ก (${catsToReset.join(', ')}) เรียบร้อยแล้วค่ะ`
                  : data.text ||
                      'น้องออร่าได้รีเซ็ตและเคลียร์ตารางการตรวจเช็กให้เรียบร้อยแล้วค่ะ! พร้อมสำหรับการตรวจเช็คเวรใหม่นะคะ ✨🌸',
                true,
                currentChoices || ['🚗 ตรวจเช็กรถฉุกเฉิน', '💼 ตรวจเช็กกระเป๋าฉุกเฉิน', '💊 เช็กสต็อกคลังยาวิสัญญี'],
                { undoSnapshot: snap, dbSaved: true },
                true
              );
            } finally {
              setDbActionStatus(null);
            }
          } else if (name === 'navigate_or_export' || name === 'navigateToPage') {
            const navAction = String(args?.action || 'navigate').toLowerCase();
            if (navAction === 'open_google_sheets') {
              if (isMultiAction) {
                deferredModalOp = () => {
                  onOpenSheetsDrawer?.();
                  handleClose();
                };
                dispatchStepMessage('📊 เปิดหน้าต่างตั้งค่าเชื่อมต่อ **Google Sheets** ให้เรียบร้อยแล้วค่ะ');
              } else {
                onOpenSheetsDrawer?.();
                handleClose();
                addMessage(
                  'ai',
                  '📊 เปิดหน้าต่างตั้งค่าเชื่อมต่อ **Google Sheets** ให้เรียบร้อยแล้วค่ะ ✨🌸'
                );
              }
              continue;
            }
            if (navAction === 'open_report_preview') {
              const pStr = String(args?.page || '');
              const rCat =
                pStr.includes('drug')
                  ? 'drug'
                  : pStr.includes('ambulance')
                  ? 'ambulance'
                  : pStr.includes('cart')
                  ? 'cart'
                  : pStr.includes('room') || pStr.includes('eq')
                  ? 'eq'
                  : 'bag';
              if (isMultiAction) {
                deferredModalOp = () => {
                  onOpenReportModal?.(rCat);
                  handleClose();
                };
                dispatchStepMessage('📄 เปิดหน้าตัวอย่างรายงาน PDF (A4) ให้เรียบร้อยแล้วค่ะ');
              } else {
                onOpenReportModal?.(rCat);
                handleClose();
                addMessage('ai', '📄 เปิดหน้าตัวอย่างรายงาน PDF (A4) ให้เรียบร้อยแล้วค่ะ ✨🌸');
              }
              continue;
            }

            const page = (args?.page || 'home') as any;
            const roomId = args?.roomId ? String(args.roomId).trim().toLowerCase() : undefined;
            if (onNavigate) {
              onNavigate(page, undefined, roomId);
            }
            const pageTitles: Record<string, string> = {
              bag_check: 'กระเป๋าฉุกเฉิน (Emergency Bag)',
              cart_check: 'รถฉุกเฉิน (Crash Cart)',
              ambulance_check: 'รถพยาบาลฉุกเฉิน (Ambulance)',
              drug_check: 'คลังยาวิสัญญี',
              room_check: roomId ? `ครุภัณฑ์ห้อง ${roomId.toUpperCase()}` : 'ห้องผ่าตัด OR',
              eq_overview: 'ภาพรวมครุภัณฑ์',
              home: 'หน้าหลัก',
            };
            dispatchStepMessage(
              isMultiAction
                ? `🧭 เปิดหน้า **${pageTitles[page] || page}** เรียบร้อยแล้วค่ะ`
                : data.text || `น้องออร่านำทางมาที่ [${pageTitles[page] || page}] เรียบร้อยแล้วค่ะพี่พยาบาล ✨🚗`,
              false,
              currentChoices || ['📸 สแกนใบตรวจเช็ค', '✅ เช็กครบทุกรายการ', '💊 ตรวจยาวิสัญญี']
            );
          } else if (name === 'auditPaperChecklist') {
            addMessage(
              'ai',
              data.text ||
                'น้องออร่าพร้อมตรวจเทียบกระดาษกับระบบเว็บแล้วค่ะ! พี่พยาบาลสามารถกดปุ่มรูปกล้อง 📸 ด้านล่างนี้เพื่อถ่ายรูปใบเช็กลิสต์ได้ทันทีเลยนะคะ ✨🌸📋',
              false,
              undefined,
              undefined,
              currentChoices || ['🚗 ไปหน้ารถฉุกเฉิน', '💼 ไปหน้ากระเป๋าฉุกเฉิน'],
              {
                actionMeta: {
                  type: 'open_file_picker',
                  label: '📸 ถ่ายรูปหรือแนบภาพใบตรวจเช็ค',
                },
              }
            );
          } else if (name === 'create_restock_requisition') {
            const targetCategory = String(args?.targetCategory || 'drug');
            const reqItems = Array.isArray(args?.items) ? args.items : [];
            if (onRestockRequest) {
              setDbActionStatus('กำลังสร้างใบขอเบิกยา/เวชภัณฑ์...');
              try {
                const reqRes = await onRestockRequest({
                  items: reqItems,
                  targetCategory,
                  notes: args?.notes || `ขอเบิกผ่านน้องออร่า (${activeChannel?.name || activeChannelId})`,
                });
                if (reqRes.success) {
                  const itemLines =
                    reqItems.length > 0
                      ? reqItems.map((it: any) => `• ${it.name} (${it.qty || 1})${it.reason ? ` — ${it.reason}` : ''}`).join('\n')
                      : '• ตามรายการที่ตรวจพบว่าต่ำกว่าเกณฑ์';
                  addMessage(
                    'ai',
                    `📦 สร้างใบขอเบิกพัสดุ/ยาเพิ่มเรียบร้อยแล้วค่ะ!\n🆔 รหัสใบเบิก: **${reqRes.requisitionId || '-'}**\n📍 วอร์ด: ${activeChannel?.name || 'Master'} (${targetCategory})\n${itemLines}`,
                    true,
                    undefined,
                    undefined,
                    currentChoices || ['💊 เปิดหน้าคลังยา', '📋 สรุปส่งเวร (Shift Handover)'],
                    { sources: groundingSources }
                  );
                } else {
                  addMessage('ai', '⚠️ ไม่สามารถบันทึกใบขอเบิกได้ กรุณาลองใหม่อีกครั้งนะคะ');
                }
              } finally {
                setDbActionStatus(null);
              }
            }
          } else if (
            name === 'delete_all_items' ||
            name === 'delete_all_equipment' ||
            name === 'clear_category_items' ||
            name === 'clearTargetInventory'
          ) {
            if (wardLocks?.canDelete === false) {
              dispatchStepMessage('🔒 ระบบถูกล็อกการลบโดยผู้ดูแลระบบ (ไม่สามารถลบข้อมูลได้)');
              continue;
            }
            const targetCat =
              name === 'delete_all_equipment'
                ? 'ครุภัณฑ์'
                : String(args?.targetCategory || args?.category || 'รายการ');
            const isEquipmentClear =
              name === 'delete_all_equipment' ||
              /ครุ|equipment|room|ห้องผ่าตัด|ห้อง or|\bor\b/i.test(targetCat);

            if (isEquipmentClear) {
              const totalEqCount = Object.values(equipment || {}).reduce(
                (sum, arr) => sum + (Array.isArray(arr) ? arr.filter((it) => it && it.name).length : 0),
                0
              );
              addConfirmationCard(
                'ยืนยันการลบครุภัณฑ์ทั้งหมด',
                `⚠️ **ยืนยันการลบครุภัณฑ์ทั้งหมด ${totalEqCount.toLocaleString()} รายการ** ออกจากฐานข้อมูล (${activeChannel?.name || 'Master'})?\n\nข้อมูลที่ลบจะไม่สามารถกู้คืนได้ กรุณาตรวจสอบและกดปุ่มด้านล่างเพื่อดำเนินการค่ะ`,
                'ครุภัณฑ์',
                {
                  actionKind: 'delete_all_equipment',
                  itemCount: totalEqCount,
                }
              );
            } else {
              const normalizedCatLabel =
                /amb|รถพยาบาล/i.test(targetCat)
                  ? 'รถพยาบาลฉุกเฉิน'
                  : /bag|เป๋า/i.test(targetCat)
                  ? 'กระเป๋าฉุกเฉิน'
                  : /cart|รถฉุกเฉิน/i.test(targetCat)
                  ? 'รถฉุกเฉิน'
                  : /drug|ยา/i.test(targetCat)
                  ? 'คลังยา'
                  : targetCat;
              addConfirmationCard(
                `ยืนยันล้างข้อมูลหมวด "${normalizedCatLabel}"`,
                `⚠️ น้องออร่าได้รับคำสั่งให้ล้างรายการทั้งหมดในหมวด **[${normalizedCatLabel}]** ค่ะ\n\nเพื่อความปลอดภัยของข้อมูลในวอร์ด น้องออร่าขอทวนคำสั่งก่อนทำจริงนะคะ พี่พยาบาลต้องการดำเนินการลบข้อมูลในหมวดนี้ใช่ไหมคะ?`,
                normalizedCatLabel
              );
            }
            } else if (name === 'manage_inventory') {
              const op = String(args?.operation || '').toLowerCase();
              const targetCat = String(args?.targetCategory || 'all');
              const reqItems = Array.isArray(args?.items) ? args.items : [];

              if (op === 'batch_import' && onBatchImportToCategory && reqItems.length > 0) {
                if (wardLocks?.canEditStructure === false) {
                  dispatchStepMessage('🔒 ระบบถูกล็อกการเพิ่มรายการใหม่และแก้ไขโครงสร้างโดยผู้ดูแลระบบ');
                  continue;
                }
                const cLower = targetCat.toLowerCase();
                const resolvedImportCat: 'bag' | 'cart' | 'ambulance' | 'drug' | 'equipment' =
                  /drug|ยา/.test(cLower)
                    ? 'drug'
                    : /amb|พยาบาล/.test(cLower)
                    ? 'ambulance'
                    : /cart|รถฉุกเฉิน/.test(cLower)
                    ? 'cart'
                    : /eq|room|ครุ/.test(cLower)
                    ? 'equipment'
                    : 'bag';
                setDbActionStatus('กำลังนำเข้าชุดรายการเข้าสู่ระบบ...');
                try {
                  const res = await onBatchImportToCategory({
                    targetCategory: resolvedImportCat,
                    items: reqItems.map((it: any) => ({
                      name: String(it.itemName || it.name || '').trim(),
                      qty: it.qty,
                      unit: it.unit,
                      groupName: it.roomOrGroup,
                      exp: it.expDate,
                      lotNumber: it.lotNumber,
                      note: it.note,
                      spec: it.spec,
                    })),
                  });
                  if (res.success) {
                    dispatchStepMessage(
                      `✅ นำเข้า/อัปเดตเข้าหมวด **${res.categoryLabel}** เรียบร้อยแล้วค่ะ ✨🌸\n• เพิ่มใหม่ ${res.importedCount} รายการ · อัปเดต ${res.updatedCount} รายการ`,
                      true,
                      currentChoices || ['สรุปความพร้อมทั้งวอร์ด', 'เปิดพรีวิวรายงาน PDF'],
                      {
                        undoSnapshot: res.snapshot,
                        actionMeta: resolveNavigateActionMeta(resolvedImportCat),
                        sources: groundingSources,
                        dbSaved: true,
                      },
                      true
                    );
                  } else {
                    dispatchStepMessage(`⚠️ ${res.error || 'ไม่สามารถนำเข้าข้อมูลได้'}`);
                  }
                } finally {
                  setDbActionStatus(null);
                }
              } else if (op === 'deduplicate' && onDeduplicateItems) {
                if (wardLocks?.canDelete === false) {
                  dispatchStepMessage('🔒 ระบบถูกล็อกการลบโดยผู้ดูแลระบบ (ไม่สามารถลบข้อมูลได้)');
                  continue;
                }
                setDbActionStatus('กำลังค้นหาและลบรายการซ้ำ...');
                try {
                  const res = await onDeduplicateItems(targetCat);
                  if (res.error) {
                    dispatchStepMessage(`⚠️ ${res.error}`);
                  } else if (res.removedCount > 0) {
                    dispatchStepMessage(
                      `🧹 ลบรายการซ้ำเรียบร้อยแล้ว ${res.removedCount} รายการค่ะ ✨🌸\n\n${res.removedLabels
                        .slice(0, 12)
                        .map((l) => `• ${l}`)
                        .join('\n')}${res.removedLabels.length > 12 ? `\n• ...และอีก ${res.removedLabels.length - 12} รายการ` : ''}`,
                      true,
                      currentChoices || ['สรุปความพร้อมทั้งวอร์ด', 'เช็กของหมดอายุ & ขาดรูป'],
                      {
                        undoSnapshot: res.snapshot,
                        actionMeta: resolveNavigateActionMeta(targetCat),
                        sources: groundingSources,
                        dbSaved: true,
                      },
                      true
                    );
                  } else {
                    dispatchStepMessage('✅ ตรวจสอบแล้วไม่พบรายการที่ซ้ำกันในหมวดนี้ค่ะ ✨🌸');
                  }
                } finally {
                  setDbActionStatus(null);
                }
              } else if (op === 'remove_expired' && onRemoveExpiredItems) {
                if (wardLocks?.canDelete === false) {
                  dispatchStepMessage('🔒 ระบบถูกล็อกการลบโดยผู้ดูแลระบบ (ไม่สามารถลบข้อมูลได้)');
                  continue;
                }
                setDbActionStatus('กำลังลบรายการที่หมดอายุ...');
                try {
                  const res = await onRemoveExpiredItems(targetCat);
                  if (res.error) {
                    dispatchStepMessage(`⚠️ ${res.error}`);
                  } else if (res.removedCount > 0) {
                    dispatchStepMessage(
                      `🗑️ ลบรายการที่หมดอายุแล้ว ${res.removedCount} รายการ (ย้ายลงถังขยะปลอดภัย) ค่ะ ✨🌸\n\n${res.removedLabels
                        .slice(0, 12)
                        .map((l) => `• ${l}`)
                        .join('\n')}`,
                      true,
                      currentChoices || ['เช็กของหมดอายุ & ขาดรูป', 'สรุปความพร้อมทั้งวอร์ด'],
                      {
                        undoSnapshot: res.snapshot,
                        actionMeta: resolveNavigateActionMeta(targetCat),
                        sources: groundingSources,
                        dbSaved: true,
                      },
                      true
                    );
                  } else {
                    dispatchStepMessage('✅ ตรวจสอบแล้วไม่พบรายการที่หมดอายุในระบบค่ะ ✨🌸');
                  }
                } finally {
                  setDbActionStatus(null);
                }
              } else if (op === 'restock' && onRestockDirectItems) {
                setDbActionStatus('กำลังเติมสต็อก...');
                try {
                  const res = await onRestockDirectItems({
                    targetCategory: targetCat,
                    items: reqItems,
                  });
                  if (res.updatedLabels.length > 0) {
                    updateRecentReferencedItems(
                      reqItems.map((it: any) => ({
                        id: '',
                        name: String(it.itemName || ''),
                        category: targetCat,
                        exp: it.expDate ? String(it.expDate) : undefined,
                      }))
                    );
                    dispatchStepMessage(
                      `📦 เติมสต็อกเรียบร้อยแล้วค่ะ ✨🌸\n\n${res.updatedLabels.map((l) => `• ${l}`).join('\n')}`,
                      true,
                      currentChoices || ['สรุปความพร้อมทั้งวอร์ด', 'เช็กของหมดอายุ & ขาดรูป'],
                      {
                        undoSnapshot: res.snapshot,
                        actionMeta: resolveNavigateActionMeta(targetCat === 'all' ? 'drug' : targetCat),
                        sources: groundingSources,
                        dbSaved: true,
                      },
                      true
                    );
                  } else {
                    dispatchStepMessage('⚠️ กรุณาระบุชื่อรายการและจำนวนที่ต้องการเติมสต็อกนะคะ');
                  }
                } finally {
                  setDbActionStatus(null);
                }
              } else if (op === 'add' && onAddNewItem && reqItems.length > 0) {
                if (wardLocks?.canEditStructure === false) {
                  dispatchStepMessage('🔒 ระบบถูกล็อกการเพิ่มรายการใหม่และแก้ไขโครงสร้างโดยผู้ดูแลระบบ');
                  continue;
                }
                setDbActionStatus('กำลังเพิ่มรายการใหม่...');
                try {
                  const addedLines: string[] = [];
                  let firstSnap: AuraDataSnapshot | undefined;
                  let lastCat: 'equipment' | 'drug' | 'bag' | 'cart' | 'ambulance' = 'bag';
                  let lastRoom: string | undefined;
                  for (const it of reqItems) {
                    const c = String(it.targetCategory || targetCat || 'bag').toLowerCase();
                    const resolvedCat: 'equipment' | 'drug' | 'bag' | 'cart' | 'ambulance' =
                      /eq|room|ครุ/.test(c) ? 'equipment' : /drug|ยา/.test(c) ? 'drug' : /amb|พยาบาล/.test(c) ? 'ambulance' : /cart|รถฉุกเฉิน/.test(c) ? 'cart' : 'bag';
                    lastCat = resolvedCat;
                    lastRoom = it.roomOrGroup;
                    const res = await onAddNewItem({
                      category: resolvedCat,
                      name: String(it.itemName || '').trim(),
                      subItemLabel: it.subItemLabel,
                      groupOrRoom: it.roomOrGroup,
                      qty: it.qty,
                      unit: it.unit,
                      expDate: it.expDate,
                      spec: it.spec,
                      note: it.note,
                    });
                    if (!firstSnap) firstSnap = res.snapshot;
                    if (res.success) addedLines.push(`• ${res.addedLabel} (${res.categoryLabel})`);
                  }
                  if (addedLines.length > 0) {
                    updateRecentReferencedItems(
                      reqItems.map((it: any) => ({
                        id: '',
                        name: String(it.itemName || ''),
                        category: String(it.targetCategory || targetCat || 'bag'),
                        exp: it.expDate ? String(it.expDate) : undefined,
                      }))
                    );
                    const conciseAdd = formatConciseBatchSummary({
                      header: `✅ เพิ่มรายการใหม่เรียบร้อยแล้ว ${addedLines.length} รายการค่ะ ✨🌸`,
                      allLines: addedLines,
                    });
                    dispatchStepMessage(
                      conciseAdd.text,
                      true,
                      currentChoices || ['สรุปความพร้อมทั้งวอร์ด'],
                      {
                        undoSnapshot: firstSnap,
                        actionMeta: resolveNavigateActionMeta(lastCat, lastRoom),
                        sources: groundingSources,
                        dbSaved: true,
                        detailTitle: conciseAdd.detailTitle,
                        detailLines: conciseAdd.detailLines,
                      },
                      true
                    );
                  } else {
                    dispatchStepMessage('⚠️ ไม่สามารถเพิ่มรายการได้ กรุณาตรวจสอบชื่อและสิทธิ์การใช้งานนะคะ');
                  }
                } finally {
                  setDbActionStatus(null);
                }
              } else if (op === 'delete' && onDeleteSpecificItems && reqItems.length > 0) {
                if (wardLocks?.canDelete === false) {
                  dispatchStepMessage('🔒 ระบบถูกล็อกการลบโดยผู้ดูแลระบบ (ไม่สามารถลบข้อมูลได้)');
                  continue;
                }
                const catalog = buildUnifiedCatalog();
                const resolvedTargets: any[] = [];
                reqItems.forEach((it: any) => {
                  const q = String(it.itemName || '').trim();
                  const hit = catalog.find((c) => matchMedicalItemName(c.name, q));
                  if (hit) {
                    resolvedTargets.push({
                      targetType: hit.targetType,
                      itemId: hit.itemId,
                      roomId: hit.roomId,
                      name: hit.name,
                      groupName: hit.groupName,
                    });
                  }
                });
                if (resolvedTargets.length > 0) {
                  setDbActionStatus('กำลังลบรายการ...');
                  try {
                    const delRes = await onDeleteSpecificItems(resolvedTargets);
                    updateRecentReferencedItems(
                      resolvedTargets.map((t) => ({
                        id: t.itemId,
                        name: t.name,
                        category: t.targetType,
                      }))
                    );
                    const delLines = delRes.deletedLabels.map((l) => `• ${l}`);
                    const conciseDel = formatConciseBatchSummary({
                      header: `🗑️ ลบรายการเรียบร้อยแล้ว ${delRes.deletedCount} รายการค่ะ ✨🌸`,
                      allLines: delLines,
                    });
                    dispatchStepMessage(
                      conciseDel.text,
                      true,
                      currentChoices,
                      {
                        undoSnapshot: delRes.snapshot,
                        actionMeta: resolveNavigateActionMeta(resolvedTargets[0]?.targetType, resolvedTargets[0]?.roomId),
                        sources: groundingSources,
                        dbSaved: true,
                        detailTitle: conciseDel.detailTitle,
                        detailLines: conciseDel.detailLines,
                      },
                      true
                    );
                  } finally {
                    setDbActionStatus(null);
                  }
                } else {
                  dispatchStepMessage('⚠️ ไม่พบรายการที่ต้องการลบในระบบค่ะ');
                }
              } else if ((op === 'update' || op === 'move') && onBatchUpdateInventoryItems && reqItems.length > 0) {
                const catalog = buildUnifiedCatalog();
                const batchPayload: any[] = [];
                reqItems.forEach((it: any) => {
                  const q = String(it.itemName || '').trim();
                  const hit = catalog.find((c) => matchMedicalItemName(c.name, q));
                  if (hit) {
                    batchPayload.push({
                      targetType: hit.targetType,
                      itemId: hit.itemId,
                      itemName: hit.name,
                      locationLabel: hit.locationLabel,
                      roomId: hit.roomId,
                      newExp: it.expDate,
                      subItemLabel: it.subItemLabel,
                      lotNumber: it.lotNumber,
                      newQty: it.qty,
                      newName: it.newName,
                      moveToRoomOrGroup: it.roomOrGroup,
                      note: it.note,
                    });
                  }
                });
                if (batchPayload.length > 0) {
                  setDbActionStatus('กำลังบันทึกการแก้ไข...');
                  try {
                    const bRes = await onBatchUpdateInventoryItems(batchPayload);
                    updateRecentReferencedItems(
                      batchPayload.map((p) => ({
                        id: p.itemId,
                        name: p.newName || p.itemName,
                        category: p.targetType,
                        location: p.locationLabel,
                        exp: p.newExp,
                      }))
                    );
                    const lines = bRes.updatedResults.map(
                      (u) => `• **${u.updatedName}** (${u.locationLabel}) ➔ ${u.changesSummary.map(formatSummaryToken).join(', ')}`
                    );
                    const conciseUpd = formatConciseBatchSummary({
                      header: `✅ อัปเดตข้อมูลเรียบร้อยแล้ว ${bRes.updatedResults.length} รายการค่ะ ✨🌸`,
                      allLines: lines,
                    });
                    dispatchStepMessage(
                      conciseUpd.text,
                      true,
                      currentChoices,
                      {
                        undoSnapshot: bRes.snapshot,
                        actionMeta: resolveNavigateActionMeta(batchPayload[0]?.targetType, batchPayload[0]?.roomId),
                        sources: groundingSources,
                        dbSaved: bRes.dbSaved,
                        detailTitle: conciseUpd.detailTitle,
                        detailLines: conciseUpd.detailLines,
                      },
                      true
                    );
                  } finally {
                    setDbActionStatus(null);
                  }
                } else {
                  dispatchStepMessage('⚠️ ไม่พบรายการที่ต้องการแก้ไขในระบบค่ะ');
                }
              }
            } else if (name === 'manage_images' && onAssignPhotoToItems) {
              const currentAtts = processedAttachments.length > 0 ? processedAttachments : activeAttachments;
              if (currentAtts.length === 0) {
                dispatchStepMessage(
                  '📸 กรุณาแนบรูปภาพที่ต้องการใส่ในช่องแชทก่อนนะคะ แล้วบอกน้องออร่าได้เลยว่าจะให้ใส่ให้รายการไหนค่ะ ✨🌸',
                  false,
                  currentChoices,
                  { actionMeta: { type: 'open_file_picker', label: '📸 เลือกรูปภาพ' } }
                );
              } else {
                setDbActionStatus('กำลังอัปโหลดและใส่รูปภาพ...');
                try {
                  const assignRes = await onAssignPhotoToItems({
                    mappings: Array.isArray(args?.mappings) ? args.mappings : [],
                    attachments: currentAtts.map((a, idx) => ({
                      index: idx,
                      dataUrl: a.dataUrl,
                      fileName: a.fileName,
                    })),
                    autoMatchMissing: args?.operation === 'auto_match_missing',
                    targetCategory: args?.targetCategory,
                  });
                  if (assignRes.updatedItems.length > 0) {
                    updateRecentReferencedItems(
                      assignRes.updatedItems.map((u) => ({
                        id: '',
                        name: u.label,
                        category: u.categoryLabel,
                      }))
                    );
                    const imgLines = assignRes.updatedItems.map((u) => `• **${u.label}** (${u.categoryLabel})`);
                    const conciseImg = formatConciseBatchSummary({
                      header: `🖼️ ใส่รูปภาพให้เรียบร้อยแล้ว ${assignRes.updatedItems.length} รายการค่ะ ✨🌸`,
                      allLines: imgLines,
                    });
                    dispatchStepMessage(
                      conciseImg.text,
                      true,
                      currentChoices || ['เช็กของหมดอายุ & ขาดรูป'],
                      {
                        undoSnapshot: assignRes.snapshot,
                        actionMeta: resolveNavigateActionMeta(assignRes.updatedItems[0]?.categoryLabel || args?.targetCategory),
                        sources: groundingSources,
                        dbSaved: true,
                        detailTitle: conciseImg.detailTitle,
                        detailLines: conciseImg.detailLines,
                      },
                      true
                    );
                  } else {
                    dispatchStepMessage(`⚠️ ${assignRes.failedReasons.join(', ') || 'ไม่สามารถจับคู่รูปภาพได้'}`);
                  }
                } finally {
                  setDbActionStatus(null);
                }
              }
            } else if (name === 'manage_checks' && onManageItemChecks) {
              setDbActionStatus('กำลังบันทึกผลการตรวจเช็ก...');
              try {
                const checkRes = await onManageItemChecks({
                  operation: (args?.operation || 'bulk_pass') as any,
                  categories: Array.isArray(args?.categories) ? args.categories : undefined,
                  weeks: Array.isArray(args?.weeks) ? args.weeks : undefined,
                  onlyUnchecked: Boolean(args?.onlyUnchecked),
                  status: args?.status,
                  items: Array.isArray(args?.items) ? args.items : undefined,
                });
                if (checkRes.success) {
                  if (Array.isArray(args?.items) && args.items.length > 0) {
                    updateRecentReferencedItems(
                      args.items.map((it: any) => ({
                        id: '',
                        name: String(it.itemName || ''),
                        category: String(it.category || ''),
                        location: it.roomId ? String(it.roomId).toUpperCase() : undefined,
                      }))
                    );
                  }
                  const firstCatHint =
                    (Array.isArray(args?.categories) && args.categories[0]) ||
                    (Array.isArray(args?.items) && args.items[0]?.category) ||
                    'bag';
                  const firstRoomHint = Array.isArray(args?.items) ? args.items[0]?.roomId : undefined;
                  const conciseChk = formatConciseBatchSummary({
                    header: `✅ บันทึกผลการตรวจเช็กเรียบร้อยแล้ว ${checkRes.updatedCount} รายการค่ะ ✨🌸`,
                    allLines: checkRes.summaryLines,
                    missedSection:
                      checkRes.failedNames.length > 0
                        ? `\n\n⚠️ ไม่พบชื่อ: ${checkRes.failedNames.join(', ')}`
                        : '',
                  });
                  dispatchStepMessage(
                    conciseChk.text,
                    true,
                    currentChoices || ['เปิดพรีวิวรายงาน PDF', 'สรุปความพร้อมทั้งวอร์ด'],
                    {
                      undoSnapshot: checkRes.snapshot,
                      actionMeta: resolveNavigateActionMeta(String(firstCatHint), firstRoomHint),
                      sources: groundingSources,
                      dbSaved: true,
                      detailTitle: conciseChk.detailTitle,
                      detailLines: conciseChk.detailLines,
                    },
                    true
                  );
                } else {
                  dispatchStepMessage(`⚠️ ไม่พบรายการที่ต้องการตรวจเช็ก (${checkRes.failedNames.join(', ') || '-'})`);
                }
              } finally {
                setDbActionStatus(null);
              }
            } else if (name === 'admin_and_recovery') {
              const op = String(args?.operation || 'check_locks').toLowerCase();
              if (op === 'check_locks') {
                const locks = wardLocks || {
                  canDelete: true,
                  canEditStructure: true,
                  canExportSheets: true,
                  hasAdminAccess: false,
                };
                const lockLines = [
                  `🛡️ **สถานะสิทธิ์การใช้งานวอร์ด (${activeChannel?.name || 'Master'})**`,
                  `• สิทธิ์ผู้ดูแลระบบ (Admin): ${locks.hasAdminAccess ? 'เปิดใช้งาน ✅' : 'ผู้ปฏิบัติงานทั่วไป (Staff)'}`,
                  `• ลบรายการ (Delete Items): ${locks.canDelete !== false ? 'อนุญาต ✅' : 'ถูกล็อก 🔒 (เฉพาะ Admin)'}`,
                  `• เพิ่ม/แก้ไขโครงสร้าง (Edit Structure): ${locks.canEditStructure !== false ? 'อนุญาต ✅' : 'ถูกล็อก 🔒 (เฉพาะ Admin)'}`,
                  `• ส่งออก Google Sheets: ${locks.canExportSheets !== false ? 'อนุญาต ✅' : 'ถูกล็อก 🔒 (เฉพาะ Admin)'}`,
                ];
                dispatchStepMessage(
                  lockLines.join('\n'),
                  true,
                  currentChoices || ['เปิดศูนย์หลังบ้าน Admin', 'ดูรายการในถังขยะ (Trash)'],
                  undefined
                );
              } else if (op === 'list_trash') {
                if (!trashItems || trashItems.length === 0) {
                  dispatchStepMessage('🗑️ ถังขยะของวอร์ดนี้ยังว่างเปล่า ไม่มีรายการที่ถูกลบค่ะ ✨🌸');
                } else {
                  const listLines = trashItems.slice(0, 15).map(
                    (t, idx) => `${idx + 1}. **${t.itemName}** (${t.category || t.targetType}) — ถูกลบโดย ${t.deletedBy || 'ระบบ'}`
                  );
                  dispatchStepMessage(
                    `🗑️ **รายการในถังขยะทั้งหมด (${trashItems.length} รายการ)**\n\n${listLines.join('\n')}${trashItems.length > 15 ? `\n...และอีก ${trashItems.length - 15} รายการ` : ''}\n\nต้องการให้น้องออร่ากู้คืนรายการไหน หรือกู้คืนทั้งหมด พิมพ์บอกได้เลยนะคะ ✨🌸`,
                    true,
                    currentChoices || ['กู้คืนรายการล่าสุดจากถังขยะ', 'เปิดศูนย์หลังบ้าน Admin']
                  );
                }
              } else if (op === 'restore_trash' && onRestoreTrashItem) {
                if (!trashItems || trashItems.length === 0) {
                  dispatchStepMessage('⚠️ ไม่มีรายการในถังขยะให้กู้คืนในขณะนี้ค่ะ');
                } else if (args?.restoreAll) {
                  const targets = trashItems.slice(0, 20);
                  let okCount = 0;
                  const restoredLabels: string[] = [];
                  setDbActionStatus(`กำลังกู้คืน ${targets.length} รายการจากถังขยะ...`);
                  try {
                    for (const t of targets) {
                      const r = await onRestoreTrashItem(t);
                      if (r.ok) {
                        okCount++;
                        restoredLabels.push(t.itemName);
                      }
                    }
                    dispatchStepMessage(
                      okCount > 0
                        ? `♻️ กู้คืนรายการจากถังขยะกลับเข้าคลังสำเร็จ **${okCount} รายการ** ค่ะ ✨🌸\n\n${restoredLabels.slice(0, 10).map((l) => `• ${l}`).join('\n')}`
                        : '⚠️ ไม่สามารถกู้คืนรายการได้ในขณะนี้',
                      true,
                      currentChoices,
                      { actionMeta: resolveNavigateActionMeta(targets[0]?.targetType), dbSaved: okCount > 0 }
                    );
                  } finally {
                    setDbActionStatus(null);
                  }
                } else {
                  const qId = String(args?.trashItemId || '').trim();
                  const qName = String(args?.trashItemName || '').trim().toLowerCase();
                  const targetTrash =
                    trashItems.find((t) => t.id === qId) ||
                    (qName ? trashItems.find((t) => t.itemName.toLowerCase().includes(qName)) : trashItems[0]);
                  if (!targetTrash) {
                    dispatchStepMessage('⚠️ ไม่พบรายการในถังขยะที่ตรงกับชื่อที่ระบุค่ะ');
                  } else {
                    const rRes = await onRestoreTrashItem(targetTrash);
                    dispatchStepMessage(
                      rRes.ok
                        ? `♻️ กู้คืน **${targetTrash.itemName}** จากถังขยะกลับเข้าคลังเรียบร้อยแล้วค่ะ ✨🌸`
                        : `⚠️ ${rRes.message}`,
                      true,
                      currentChoices,
                      rRes.ok ? { actionMeta: resolveNavigateActionMeta(targetTrash.targetType), dbSaved: true } : undefined
                    );
                  }
                }
              } else if (op === 'create_snapshot' && onCaptureSnapshot) {
                const snap = onCaptureSnapshot(String(args?.snapshotLabel || 'สำรองข้อมูลด่วนผ่านน้องออร่า'));
                dispatchStepMessage(
                  `💾 บันทึกจุดสำรองข้อมูล (Snapshot: **${snap.label}**) เรียบร้อยแล้วค่ะ ✨🌸`,
                  true,
                  currentChoices
                );
              } else if (op === 'open_admin' && onOpenAdminCenter) {
                if (isMultiAction) {
                  deferredModalOp = () => {
                    onOpenAdminCenter();
                    handleClose();
                  };
                  dispatchStepMessage('🛡️ เปิดศูนย์ควบคุมหลังบ้าน (Admin Center) ให้เรียบร้อยแล้วค่ะ');
                } else {
                  onOpenAdminCenter();
                  handleClose();
                  addMessage('ai', '🛡️ เปิดศูนย์ควบคุมหลังบ้าน (Admin Center) ให้เรียบร้อยแล้วค่ะ ✨🌸');
                }
              }
            } else if (name === 'ward_analytics') {
              const focus = String(args?.focus || 'full_readiness').toLowerCase();
              if (focus === 'shift_handover') {
                const handoverText = buildShiftHandoverReport();
                dispatchStepMessage(
                  handoverText,
                  true,
                  currentChoices || ['เปิดพรีวิวรายงาน PDF', 'เช็กของหมดอายุ & ขาดรูป'],
                  { handoverText }
                );
              } else {
                const today = new Date();
                const expiringList: Array<{ label: string; cat: string; exp: string; days: number }> = [];
                const missingPhotoList: Array<{ label: string; cat: string }> = [];
                const lowStockList: string[] = [];

                (drugs || []).forEach((d: any) => {
                  if (!d?.name) return;
                  if (!d.img) missingPhotoList.push({ label: d.name, cat: 'คลังยา' });
                  const rem = Number(d.remaining ?? d.totalQty ?? 0);
                  const min = Number(d.minStock ?? 1);
                  if (rem <= min) lowStockList.push(`• **${d.name}**: เหลือ ${rem}/${min} ${d.unit || 'ชิ้น'}`);
                  const exp = String(d.expDate || d.exp || '').trim();
                  if (exp && exp !== '-') {
                    const days = diffDaysFromBangkokToday(exp);
                    if (days !== null && days <= 90) {
                      expiringList.push({ label: d.name, cat: 'คลังยา', exp, days });
                    }
                  }
                });

                const emStats: Array<{ label: string; total: number; checked: number }> = [];
                (['bag', 'cart', 'ambulance'] as const).forEach((cat) => {
                  const catLabel = cat === 'bag' ? 'กระเป๋าฉุกเฉิน' : cat === 'ambulance' ? 'รถพยาบาลฉุกเฉิน' : 'รถฉุกเฉิน';
                  const catChecks = globalChecks?.[cat] || {};
                  let tot = 0;
                  let chk = 0;
                  Object.entries(lists?.[cat]?.groups || {}).forEach(([g, arr]: [string, any]) => {
                    (arr || []).forEach((it: any, i: number) => {
                      if (isJunkEquipmentRecord(it?.name, it?.id)) return;
                      tot++;
                      const k = it.id || `${cat}_${g}_${i}`;
                      const st = catChecks[k] || {};
                      if (String(st.result || '').trim()) chk++;
                      if (!it.img) missingPhotoList.push({ label: it.name, cat: catLabel });
                      const itemExp = String(st.exp || it.exp || '').trim();
                      if (itemExp && itemExp !== '-') {
                        const days = diffDaysFromBangkokToday(itemExp);
                        if (days !== null && days <= 90) {
                          expiringList.push({ label: it.name, cat: catLabel, exp: itemExp, days });
                        }
                      }
                      if (Array.isArray(it.subExps)) {
                        it.subExps.forEach((se: any) => {
                          if (!se?.exp || se.exp === '-') return;
                          const sDays = diffDaysFromBangkokToday(se.exp);
                          if (sDays !== null && sDays <= 90) {
                            expiringList.push({ label: `${it.name} [${se.label}]`, cat: catLabel, exp: se.exp, days: sDays });
                          }
                        });
                      }
                    });
                  });
                  emStats.push({ label: catLabel, total: tot, checked: chk });
                });

                let eqTotal = 0;
                let eqChecked = 0;
                let eqDefective = 0;
                Object.entries(equipment || {}).forEach(([rId, arr]) => {
                  const rChecks = globalChecks?.[rId] || {};
                  (arr || []).forEach((eq: any, i: number) => {
                    if (isJunkEquipmentRecord(eq?.name, eq?.id)) return;
                    eqTotal++;
                    const k = eq.id || `${rId}_${i}`;
                    const resStr = String(rChecks[k]?.result || eq.status || '').trim();
                    if (String(rChecks[k]?.result || '').trim()) eqChecked++;
                    if (resStr.includes('ผิด') || resStr.includes('ชำรุด')) eqDefective++;
                    if (!eq.img) missingPhotoList.push({ label: eq.name, cat: `ครุภัณฑ์ ${rId.toUpperCase()}` });
                  });
                });

                expiringList.sort((a, b) => a.days - b.days);

                if (focus === 'expiring_items') {
                  const expLines = expiringList.slice(0, 20).map((x) =>
                    `• **${x.label}** (${x.cat}) — EXP: ${formatAnyExpDisplayBE(x.exp) || x.exp} ${x.days < 0 ? '🔴 หมดอายุแล้ว!' : `🟡 อีก ${x.days} วัน`}`
                  );
                  dispatchStepMessage(
                    expiringList.length > 0
                      ? `⚠️ **รายการหมดอายุ / ใกล้หมดอายุ ≤ 90 วัน (${expiringList.length} รายการ)**\n\n${expLines.join('\n')}`
                      : '✅ ตรวจสอบครบทุกหมวดแล้ว ไม่พบยาหรืออุปกรณ์ที่หมดอายุ/ใกล้หมดอายุภายใน 90 วันค่ะ ✨🌸',
                    true,
                    currentChoices || ['เปิดหน้าคลังยา', 'ลบรายการที่หมดอายุ'],
                    { actionMeta: resolveNavigateActionMeta(expiringList[0]?.cat || 'drug') }
                  );
                } else if (focus === 'low_stock') {
                  dispatchStepMessage(
                    lowStockList.length > 0
                      ? `📉 **รายการสต็อกต่ำกว่าเกณฑ์ Min Stock (${lowStockList.length} รายการ)**\n\n${lowStockList.join('\n')}`
                      : '✅ สต็อกยาและสารน้ำทุกตัวมีปริมาณเพียงพอตามเกณฑ์ทั้งหมดค่ะ ✨🌸',
                    true,
                    currentChoices || ['ออกใบขอเบิกยาที่ต่ำกว่าเกณฑ์', 'เปิดดูหน้าคลังยา'],
                    { actionMeta: resolveNavigateActionMeta('drug') }
                  );
                } else if (focus === 'missing_photos') {
                  const mpLines = missingPhotoList.slice(0, 20).map((m) => `• **${m.label}** (${m.cat})`);
                  dispatchStepMessage(
                    missingPhotoList.length > 0
                      ? `🖼️ **รายการที่ยังไม่มีรูปภาพ (${missingPhotoList.length} รายการ)**\n\n${mpLines.join('\n')}${missingPhotoList.length > 20 ? `\n...และอีก ${missingPhotoList.length - 20} รายการ` : ''}`
                      : '🖼️ รูปภาพอุปกรณ์และยาครบถ้วน 100% ทุกรายการแล้วค่ะ ✨🌸',
                    true,
                    currentChoices || ['เปิดดูหน้าครุภัณฑ์ OR'],
                    { actionMeta: resolveNavigateActionMeta(missingPhotoList[0]?.cat || 'equipment') }
                  );
                } else {
                  const eqPct = eqTotal > 0 ? Math.round((eqChecked / eqTotal) * 100) : 0;
                  const emText = emStats
                    .map((s) => {
                      const pct = s.total > 0 ? Math.round((s.checked / s.total) * 100) : 0;
                      return `• **${s.label}**: ${s.checked}/${s.total} รายการ (${pct}%)`;
                    })
                    .join('\n');
                  const lines = [
                    `📊 **สรุปความพร้อมทั้งวอร์ด (${activeChannel?.name || 'Master'} · ${getBangkokTodayBE().thaiShortBE})**`,
                    `💊 **คลังยา & สารน้ำ**: ${(drugs || []).length} รายการ · สต็อกต่ำ ${lowStockList.length} รายการ`,
                    `🩺 **ครุภัณฑ์ OR**: ตรวจแล้ว ${eqChecked}/${eqTotal} (${eqPct}%)${eqDefective > 0 ? ` · ชำรุด ${eqDefective} ชิ้น` : ''}`,
                    `🚑 **ชุดอุปกรณ์ฉุกเฉิน**:\n${emText}`,
                    `⚠️ **แจ้งเตือนสำคัญ**: ใกล้หมดอายุ/หมดอายุ ${expiringList.length} รายการ · ขาดรูปภาพ ${missingPhotoList.length} รายการ`,
                  ];
                  dispatchStepMessage(
                    lines.join('\n\n'),
                    true,
                    currentChoices || ['ติ๊กผ่านตัวที่เหลือให้หมด', 'สรุปส่งเวร (Shift Handover)', 'เปิดพรีวิวรายงาน PDF']
                  );
                }
              }
            } else if (name === 'system_control') {
              const op = String(args?.operation || '').toLowerCase();
              if (op === 'open_pdf_report') {
                const rCat = (args?.reportCategory as any) || 'bag';
                if (isMultiAction) {
                  deferredModalOp = () => {
                    onOpenReportModal?.(rCat);
                    handleClose();
                  };
                  dispatchStepMessage('📄 เปิดหน้าตัวอย่างรายงาน PDF (A4) ให้เรียบร้อยแล้วค่ะ');
                } else {
                  onOpenReportModal?.(rCat);
                  handleClose();
                  addMessage('ai', '📄 เปิดหน้าตัวอย่างรายงาน PDF (A4) ให้เรียบร้อยแล้วค่ะ ✨🌸');
                }
              } else if (op === 'open_google_sheets') {
                if (isMultiAction) {
                  deferredModalOp = () => {
                    onOpenSheetsDrawer?.();
                    handleClose();
                  };
                  dispatchStepMessage('📊 เปิดหน้าต่างตั้งค่าเชื่อมต่อ **Google Sheets** ให้เรียบร้อยแล้วค่ะ');
                } else {
                  onOpenSheetsDrawer?.();
                  handleClose();
                  addMessage('ai', '📊 เปิดหน้าต่างตั้งค่าเชื่อมต่อ **Google Sheets** ให้เรียบร้อยแล้วค่ะ ✨🌸');
                }
              } else if (op === 'open_friends' && onOpenFriendsModal) {
                if (isMultiAction) {
                  deferredModalOp = () => {
                    onOpenFriendsModal();
                    handleClose();
                  };
                  dispatchStepMessage('👥 เปิดหน้าต่าง **เพื่อนในวอร์ด** ให้เรียบร้อยแล้วค่ะ');
                } else {
                  onOpenFriendsModal();
                  handleClose();
                  addMessage('ai', '👥 เปิดหน้าต่าง **เพื่อนในวอร์ด** ให้เรียบร้อยแล้วค่ะ ✨🌸');
                }
              } else if (op === 'check_permissions') {
                const locks = wardLocks || { canDelete: true, canEditStructure: true, canExportSheets: true, hasAdminAccess: false };
                dispatchStepMessage(
                  `🛡️ **สิทธิ์วอร์ดปัจจุบัน**: Admin ${locks.hasAdminAccess ? '✅' : '❌'} · ลบ ${locks.canDelete !== false ? '✅' : '🔒'} · แก้โครงสร้าง ${locks.canEditStructure !== false ? '✅' : '🔒'} · Sheets ${locks.canExportSheets !== false ? '✅' : '🔒'}`,
                  true
                );
              } else if (op === 'navigate') {
                const page = (args?.page || 'home') as any;
                const roomId = args?.roomId ? String(args.roomId).trim().toLowerCase() : undefined;
                onNavigate?.(page, undefined, roomId);
                const pageTitles: Record<string, string> = {
                  bag_check: 'กระเป๋าฉุกเฉิน',
                  cart_check: 'รถฉุกเฉิน',
                  ambulance_check: 'รถพยาบาลฉุกเฉิน',
                  drug_check: 'คลังยาวิสัญญี',
                  room_check: roomId ? `ครุภัณฑ์ห้อง ${roomId.toUpperCase()}` : 'แผนผังครุภัณฑ์ห้องผ่าตัด',
                  eq_overview: 'ภาพรวมครุภัณฑ์',
                  home: 'หน้าหลัก',
                };
                dispatchStepMessage(
                  isMultiAction
                    ? `🧭 เปิดหน้า **${pageTitles[page] || page}** เรียบร้อยแล้วค่ะ`
                    : data.text || `🧭 เปิดหน้า **${pageTitles[page] || page}** ให้เรียบร้อยแล้วค่ะ ✨🌸`
                );
              } else if (op === 'switch_ward' && onSwitchWard) {
                const wCode = String(args?.wardCode || '').trim();
                const matchedCh =
                  channels.find((c) => c.id.toLowerCase() === wCode.toLowerCase() || c.name.toLowerCase().includes(wCode.toLowerCase())) ||
                  channels[0];
                const targetId = matchedCh?.id || wCode;
                if (!targetId) {
                  dispatchStepMessage('⚠️ รบกวนระบุรหัสหรือชื่อวอร์ดที่ต้องการสลับด้วยนะคะ');
                } else {
                  const res = await onSwitchWard(targetId);
                  dispatchStepMessage(
                    res.ok
                      ? `🏥 สลับมาเชื่อมต่อวอร์ด **${matchedCh?.name || res.wardId || targetId}** เรียบร้อยแล้วค่ะ ✨🌸`
                      : `⚠️ ${res.message || 'ไม่สามารถสลับวอร์ดได้'}`
                  );
                }
              } else if (op === 'toggle_theme' && onSetTheme) {
                const mode = args?.themeMode === 'dark' ? 'dark' : args?.themeMode === 'light' ? 'light' : 'toggle';
                onSetTheme(mode);
                dispatchStepMessage(
                  `🎨 ปรับธีมหน้าจอ${mode === 'dark' ? 'เป็นโหมดมืด' : mode === 'light' ? 'เป็นโหมดสว่าง' : ''}ให้เรียบร้อยแล้วค่ะ ✨🌸`
                );
              } else if (op === 'restore_trash' && onRestoreTrashItem) {
                const qId = String(args?.trashItemId || '').trim();
                const qName = String(args?.trashItemName || '').trim().toLowerCase();
                const targetTrash =
                  trashItems.find((t) => t.id === qId) ||
                  (qName ? trashItems.find((t) => t.itemName.toLowerCase().includes(qName)) : trashItems[0]);
                if (!targetTrash) {
                  dispatchStepMessage('⚠️ ไม่พบรายการในถังขยะที่สามารถกู้คืนได้ในขณะนี้ค่ะ');
                } else {
                  const rRes = await onRestoreTrashItem(targetTrash);
                  dispatchStepMessage(
                    rRes.ok
                      ? `♻️ กู้คืน **${targetTrash.itemName}** จากถังขยะกลับเข้าคลังเรียบร้อยแล้วค่ะ ✨🌸`
                      : `⚠️ ${rRes.message}`,
                    true,
                    currentChoices,
                    rRes.ok ? { actionMeta: resolveNavigateActionMeta(targetTrash.targetType), dbSaved: true } : undefined
                  );
                }
              } else if (op === 'create_snapshot' && onCaptureSnapshot) {
                const snap = onCaptureSnapshot(String(args?.snapshotLabel || 'สำรองข้อมูลด่วนผ่านน้องออร่า'));
                dispatchStepMessage(
                  `💾 บันทึกจุดสำรองข้อมูล (Snapshot: **${snap.label}**) เรียบร้อยแล้วค่ะ ✨🌸`
                );
              } else if (op === 'open_admin_center' && onOpenAdminCenter) {
                if (isMultiAction) {
                  deferredModalOp = () => {
                    onOpenAdminCenter();
                    handleClose();
                  };
                  dispatchStepMessage('🛡️ เปิดศูนย์ควบคุมหลังบ้าน (Admin Center) ให้เรียบร้อยแล้วค่ะ');
                } else {
                  onOpenAdminCenter();
                  handleClose();
                  addMessage('ai', '🛡️ เปิดศูนย์ควบคุมหลังบ้าน (Admin Center) ให้เรียบร้อยแล้วค่ะ ✨🌸');
                }
              }
            } else if (data.text) {
              dispatchStepMessage(data.text, false, currentChoices, { sources: groundingSources });
            }
          }

        if (isMultiAction && multiSummaryParts.length > 0) {
          addMessage(
            'ai',
            multiSummaryParts.join('\n\n'),
            true,
            undefined,
            undefined,
            multiChoices.length > 0
              ? multiChoices.slice(0, 3)
              : currentChoices || ['สรุปความพร้อมทั้งวอร์ด', 'เช็กของหมดอายุ & ขาดรูป', 'เปิดพรีวิวรายงาน PDF'],
            {
              ...(multiHasMutationResult
                ? { undoSnapshot: sharedMultiSnapshot || multiUndoFallback, dbSaved: multiDbSaved }
                : {}),
              sources: groundingSources,
            }
          );
          if (deferredModalOp) {
            deferredModalOp();
          }
        }
        setLiveProcessStep('done');
        notifyUnreadIfClosed();
      } else if (data.success && data.text) {
        // Best-Effort client fallback: if attachments were checklist/table images but AI replied text without structured items, retry via readPaperChecklistOnly
        const imageAtts = processedAttachments.filter((a) => !a.isPdf && a.dataUrl);
        if (isChecklistImportIntent && imageAtts.length > 0) {
          const collectedPaperRows: any[] = [];
          let detectedPaperLocation = '';
          for (const att of imageAtts) {
            try {
              const paperRes = await readPaperChecklistOnly(att.dataUrl);
              if (Array.isArray(paperRes.parsedItems) && paperRes.parsedItems.length > 0) {
                collectedPaperRows.push(...paperRes.parsedItems);
                if (!detectedPaperLocation && paperRes.targetLocation) {
                  detectedPaperLocation = paperRes.targetLocation;
                }
              }
            } catch {
              // ignore individual sheet rescue errors
            }
          }

          if (collectedPaperRows.length > 0) {
            const locHint = `${query} ${detectedPaperLocation}`.toLowerCase();
            const rescuedCat: 'bag' | 'cart' | 'ambulance' | 'drug' =
              /รถพยาบาล|ambulance/.test(locHint)
                ? 'ambulance'
                : /รถฉุกเฉิน|ในรถ|เข้ารถ|ใส่รถ|\bcart\b|รถ/.test(query.toLowerCase()) ||
                  /รถฉุกเฉิน/.test(detectedPaperLocation)
                ? 'cart'
                : /คลังยา|ยา|\bdrug\b/.test(locHint)
                ? 'drug'
                : 'bag';
            const isDirectSaveCmd =
              /เอาใส่|แอด|บันทึก|นำเข้า|อัปเดต|อัพเดท|เพิ่มเข้า|ใส่ใน|เอาเข้า|ลงระบบ|ลงตาราง|ลงเว็บ|import|save|update/i.test(
                query
              );

            if (isDirectSaveCmd && onBatchImportToCategory) {
              setDbActionStatus('กำลังบันทึกรายการเข้าหมวดหมู่...');
              try {
                const importRes = await onBatchImportToCategory({
                  targetCategory: rescuedCat,
                  items: collectedPaperRows,
                });
                if (importRes.success) {
                  setLiveProcessStep('done');
                  const importAllLines = collectedPaperRows.map((it: any, idx: number) => {
                    const expBe = it?.exp && it.exp !== '-' ? formatAnyExpDisplayBE(String(it.exp)) || String(it.exp) : '';
                    return `${idx + 1}. **${it.name}** (${it.actual || it.expected || '1'})${expBe ? ` · EXP ${expBe}` : ''}`;
                  });
                  const importCriticalLines = collectedPaperRows
                    .filter((it: any) => {
                      const days = it?.exp && it.exp !== '-' ? diffDaysFromBangkokToday(String(it.exp)) : null;
                      return days !== null && days <= 90;
                    })
                    .map((it: any) => {
                      const expBe = formatAnyExpDisplayBE(String(it.exp)) || String(it.exp);
                      const days = diffDaysFromBangkokToday(String(it.exp)) ?? 0;
                      return `• **${it.name}** — EXP ${expBe} (${days < 0 ? '🔴 หมดอายุแล้ว!' : `🟡 อีก ${days} วัน`})`;
                    });
                  const concise = formatConciseBatchSummary({
                    header: `✅ บันทึกรายการจากภาพ (${imageAtts.length} แผ่น) เข้าหมวด **${importRes.categoryLabel}** เรียบร้อยแล้วค่ะ ✨🌸\n• เพิ่มใหม่ ${importRes.importedCount} รายการ · อัปเดต ${importRes.updatedCount} รายการ`,
                    allLines: importAllLines,
                    criticalLines: importCriticalLines,
                  });
                  addMessage(
                    'ai',
                    concise.text,
                    true,
                    undefined,
                    undefined,
                    currentChoices || ['สรุปความพร้อมทั้งวอร์ด', 'เปิดพรีวิวรายงาน PDF'],
                    {
                      undoSnapshot: importRes.snapshot,
                      actionMeta: resolveNavigateActionMeta(importRes.targetCategory),
                      sources: groundingSources,
                      dbSaved: true,
                      detailTitle: concise.detailTitle,
                      detailLines: concise.detailLines,
                    }
                  );
                  return;
                }
              } finally {
                setDbActionStatus(null);
              }
            }

            const completeCount = collectedPaperRows.filter((i: any) => i.status === 'COMPLETE').length;
            const diffItems = collectedPaperRows.filter((i: any) => i.status !== 'COMPLETE');
            setLiveProcessStep('done');
            addMessage(
              'ai',
              `อ่านใบตรวจเช็กครบ ${imageAtts.length} แผ่นเรียบร้อยแล้วค่ะ (ทั้งหมด ${collectedPaperRows.length} รายการ) สามารถกดยืนยันลงข้อมูลเข้าเว็บด้านล่างได้เลยนะคะ ✨🌸`,
              true,
              undefined,
              undefined,
              currentChoices || ['📋 สรุปส่งเวร (Shift Handover)', '🚗 ตรวจเช็กรถฉุกเฉิน', '💼 ตรวจเช็กกระเป๋าฉุกเฉิน'],
              {
                parsedItems: collectedPaperRows,
                targetCategory: rescuedCat,
                targetLocation:
                  detectedPaperLocation ||
                  (rescuedCat === 'cart' ? 'รถฉุกเฉิน' : rescuedCat === 'ambulance' ? 'รถพยาบาลฉุกเฉิน' : rescuedCat === 'drug' ? 'คลังยา' : 'กระเป๋าฉุกเฉิน'),
                actionMeta: resolveNavigateActionMeta(rescuedCat),
                diffSummary: {
                  total: collectedPaperRows.length,
                  completeCount,
                  diffCount: diffItems.length,
                  restockCount: diffItems.length,
                },
                diffItems,
                restockItems: diffItems,
                sources: groundingSources,
              }
            );
            notifyUnreadIfClosed();
            return;
          }
        }

        setLiveProcessStep('done');
        addMessage('ai', data.text, false, undefined, undefined, currentChoices, { sources: groundingSources });
        notifyUnreadIfClosed();
      } else {
        setLiveProcessStep(null);
        addMessage(
          'ai',
          data?.message || '⚠️ ไม่ได้รับการตอบกลับที่สมบูรณ์จาก AI กรุณาลองใหม่อีกครั้งนะคะ ✨',
          false,
          undefined,
          undefined,
          ['📋 สรุปส่งเวร (Shift Handover)', '🚗 ตรวจเช็กรถฉุกเฉิน', '💼 ตรวจเช็กกระเป๋าฉุกเฉิน']
        );
      }
    } catch (err: any) {
      clearTimeout(timeoutTimer);
      setLiveProcessStep(null);
      const reason = abortControllerRef.current?.signal?.reason;
      if (err?.name === 'AbortError' && isUserStoppedRef.current) {
        addMessage(
          'ai',
          '⏹️ สั่งหยุดการประมวลผลเรียบร้อยค่ะ พี่สามารถพิมพ์คำถามใหม่ได้เลยนะคะ 💕',
          false,
          undefined,
          undefined,
          ['📋 สรุปส่งเวร (Shift Handover)', '🚗 ตรวจเช็กรถฉุกเฉิน', '💼 ตรวจเช็กกระเป๋าฉุกเฉิน']
        );
      } else if (err?.name === 'AbortError' || reason === 'TIMEOUT') {
        addMessage(
          'ai',
          '⏱️ การเชื่อมต่อใช้เวลานานเกินกำหนดค่ะ น้องออร่าหยุดรอให้แล้วเพื่อไม่ให้ระบบค้าง รบกวนกดส่งใหม่อีกครั้งนะคะ ✨',
          false,
          undefined,
          undefined,
          ['📋 สรุปส่งเวร (Shift Handover)', '🚗 ตรวจเช็กรถฉุกเฉิน', '💼 ตรวจเช็กกระเป๋าฉุกเฉิน']
        );
      } else {
        console.error('Aura Chat API Error:', err);
        addMessage(
          'ai',
          `⚠️ ไม่สามารถเชื่อมต่อกับระบบ AI ได้ชั่วคราว (${err?.message || 'Network error'}) รบกวนลองใหม่อีกครั้งนะคะ ✨`,
          false,
          undefined,
          undefined,
          ['📋 สรุปส่งเวร (Shift Handover)', '🚗 ตรวจเช็กรถฉุกเฉิน', '💼 ตรวจเช็กกระเป๋าฉุกเฉิน']
        );
      }
    } finally {
      clearTimeout(timeoutTimer);
      setIsLoading(false);
      setScanProgress(null);
      abortControllerRef.current = null;
      setTimeout(() => {
        setLiveProcessStep((prev) => (prev === 'done' ? null : prev));
      }, 650);
    }
  };


  const handleOpen = () => {
    isOpenRef.current = true;
    setIsOpen(true);
    setTimeout(() => setIsAnimating(true), 10);
    if (onOpenChange) onOpenChange(true);
  };

  // Listen for external Smart Scan trigger events from BottomBar or Dashboard
  useEffect(() => {
    const onOpenAuraScan = (e: Event) => {
      const detail = (e as CustomEvent)?.detail || {};
      const requestedMode =
        detail.mode === 'label' || detail.mode === 'scan-label'
          ? 'label'
          : detail.mode === 'audit-paper'
          ? 'audit-paper'
          : 'auto';
      isOpenRef.current = true;
      setIsOpen(true);
      setTimeout(() => setIsAnimating(true), 10);
      if (onOpenChangeRef.current) onOpenChangeRef.current(true);
      setPendingScanMode(requestedMode);
      if (requestedMode === 'audit-paper') {
        setInputMessage((prev) => prev.trim() ? prev : 'ช่วยสแกนใบตรวจเช็กยอดจากรูปนี้ให้หน่อย');
      } else if (requestedMode === 'label') {
        setInputMessage((prev) => prev.trim() ? prev : 'ช่วยสแกนฉลากยาและวันหมดอายุจากรูปนี้ให้หน่อย');
      }
      setTimeout(() => {
        fileInputRef.current?.click();
      }, 260);
    };
    window.addEventListener('open_aura_scan', onOpenAuraScan);
    return () => window.removeEventListener('open_aura_scan', onOpenAuraScan);
  }, []);

  // Stop speech and reset state immediately when chat is closed
  const handleClose = () => {
    stopSpeech();
    isOpenRef.current = false;
    setIsAnimating(false);
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setTimeout(() => {
      setIsOpen(false);
      if (onOpenChange) onOpenChange(false);
    }, 200);
  };

  useEffect(() => {
    const onExternalClose = () => {
      if (isOpen) {
        handleClose();
      }
    };
    window.addEventListener('close_aura_chat', onExternalClose);
    return () => window.removeEventListener('close_aura_chat', onExternalClose);
  }, [isOpen]);

  const handleQuickChip = (value: string) => {
    processCommand(value);
  };

  const renderQuickChips = () => {
    const quickItems = [
      { label: 'เช็กหมดอายุ', icon: <AlertTriangle size={12} className="shrink-0" />, lightCls: 'text-amber-700 hover:bg-amber-50', darkCls: 'text-[#FDD663] hover:bg-[#282A2C]' },
      { label: 'ขาดรูปภาพ', icon: <Camera size={12} className="shrink-0" />, lightCls: 'text-blue-700 hover:bg-blue-50', darkCls: 'text-[#A8C7FA] hover:bg-[#282A2C]' },
      { label: 'สรุปส่งเวร', icon: <FileText size={12} className="shrink-0" />, lightCls: 'text-slate-700 hover:bg-slate-100', darkCls: 'text-[#E3E3E3] hover:bg-[#282A2C]' },
      { label: 'ติ๊กผ่านทั้งหมด', icon: <CheckCircle2 size={12} className="shrink-0" />, lightCls: 'text-emerald-700 hover:bg-emerald-50', darkCls: 'text-[#81C995] hover:bg-[#282A2C]' },
    ];
    return (
      <div
        className={`px-3 py-2 border-t transition-colors shrink-0 ${
          isDarkMode ? 'bg-[#131314] border-white/10' : 'bg-slate-50 border-slate-200'
        }`}
      >
        <div className="flex items-center gap-1.5 flex-wrap">
          {quickItems.map((chip) => (
            <button
              key={chip.label}
              type="button"
              disabled={isLoading || Boolean(dbActionStatus)}
              onClick={() => handleQuickChip(chip.label)}
              className={`shrink-0 flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-semibold whitespace-nowrap transition-colors active:scale-95 cursor-pointer disabled:opacity-50 ${
                isDarkMode
                  ? `bg-[#1E1F20] border-white/10 ${chip.darkCls}`
                  : `bg-white border-slate-200 ${chip.lightCls}`
              }`}
            >
              {chip.icon}
              <span>{chip.label}</span>
            </button>
          ))}
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Floating AI Toggle Button (Clean Circle on All Screens) */}
      {!isOpen && isBottomBarVisible && !isAnyModalOpen && (
        <button
          type="button"
          onClick={handleOpen}
          className="fixed bottom-24 left-4 lg:left-auto lg:bottom-8 lg:right-8 z-30 w-14 h-14 rounded-full bg-gradient-to-tr from-blue-600 via-indigo-500 to-teal-400 text-white flex items-center justify-center shadow-lg shadow-blue-500/25 hover:brightness-110 active:scale-95 active:opacity-90 transition-all cursor-pointer border border-white/25 touch-manipulation"
          title="ถามน้องออร่า"
          aria-label="ถามน้องออร่า"
        >
          <Sparkles size={24} className="shrink-0" />
          {hasUnreadAuraMessage && (
            <span
              className="absolute top-0.5 right-0.5 w-3.5 h-3.5 bg-emerald-400 rounded-full ring-2 ring-white dark:ring-[#0E0F12] shadow-sm animate-pulse pointer-events-none"
              aria-label="มีข้อความใหม่จากน้องออร่า"
            />
          )}
        </button>
      )}

      {isOpen && (
        <>
          {/* Mobile-only Backdrop (md+ has NO blocking overlay so user sees and interacts with the page on the left) */}
          <div
            className="md:hidden fixed inset-0 z-40 bg-black/60"
            onClick={handleClose}
            aria-hidden="true"
          />

          <div
            className="fixed inset-x-0 bottom-0 z-50 flex items-end justify-center pointer-events-none md:inset-auto md:bottom-6 md:right-6 md:block transition-all duration-200 ease-out"
            style={
              viewportMetrics && typeof window !== 'undefined' && window.innerWidth < 768
                ? {
                    top: `${viewportMetrics.offsetTop}px`,
                    height: `${viewportMetrics.height}px`,
                    bottom: 'auto',
                  }
                : undefined
            }
          >
            <div
              onDragEnter={handlePanelDragEnter}
              onDragOver={handlePanelDragOver}
              onDragLeave={handlePanelDragLeave}
              onDrop={handlePanelDrop}
              onPaste={handleClipboardPaste}
              className={`pointer-events-auto relative w-full md:w-[400px] ${
                viewportMetrics?.isKeyboardOpen ? 'h-full rounded-none' : 'h-[92dvh] rounded-t-[2rem]'
              } md:h-[600px] max-h-full md:max-h-[82vh] flex flex-col md:rounded-2xl shadow-2xl border transition-all duration-200 ease-out origin-bottom md:origin-bottom-right overflow-hidden overscroll-contain ${
                isAnimating ? 'scale-100 opacity-100' : 'scale-95 opacity-0'
              } ${isDarkMode ? 'bg-[#0E0E10] border-[#26272B] text-[#E3E3E3]' : 'bg-white border-slate-200 text-slate-900'}`}
              onClick={(e) => e.stopPropagation()}
            >
              {/* Drag & Drop Visual Overlay */}
              {isDraggingOver && (
                <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-2 bg-blue-600/15 dark:bg-blue-500/20 border-2 border-dashed border-blue-500 rounded-t-[2rem] md:rounded-2xl pointer-events-none">
                  <div className="px-4 py-3 rounded-2xl bg-white dark:bg-[#1E1F20] shadow-xl border border-blue-200 dark:border-blue-500/40 text-center">
                    <Camera size={24} className="mx-auto mb-1 text-blue-600 dark:text-[#A8C7FA]" />
                    <p className="text-xs font-bold text-slate-900 dark:text-white">
                      ปล่อยเพื่อแนบรูปภาพให้น้องออร่า
                    </p>
                  </div>
                </div>
              )}

              {/* Header - Minimalist Gemini Style */}
              <div className={`flex items-center justify-between px-5 ${
                viewportMetrics?.isKeyboardOpen ? 'py-2.5' : 'py-3.5'
              } border-b ${
                viewportMetrics?.isKeyboardOpen ? 'rounded-none' : 'rounded-t-[2rem]'
              } md:rounded-t-2xl shrink-0 transition-all duration-200 ${
                isDarkMode ? 'bg-[#0E0E10] border-[#222327] text-[#E3E3E3]' : 'bg-blue-50 border-slate-200'
              }`}>
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-2xl bg-gradient-to-tr from-blue-600 via-indigo-500 to-teal-400 text-white shadow-sm flex items-center justify-center shrink-0">
                  <Sparkles size={18} />
                </div>
                <h3 className={`text-sm md:text-base font-bold truncate ${isDarkMode ? 'text-[#E3E3E3]' : 'text-slate-900'}`}>
                  น้องออร่า
                </h3>
              </div>
              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                {/* Mute/Unmute Voice Toggle */}
                <button
                  type="button"
                  onClick={handleToggleVoice}
                  className={`p-2 rounded-xl transition flex items-center justify-center cursor-pointer border ${
                    isVoiceEnabled
                      ? (isDarkMode ? 'bg-[#1E1F20] text-[#A8C7FA] border-[#2D2E32] hover:bg-[#282A2C]' : 'bg-blue-50 text-blue-700 border-blue-200')
                      : (isDarkMode ? 'bg-[#1E1F20] text-[#8E918F] border-[#2D2E32] hover:bg-[#282A2C]' : 'bg-slate-100 text-slate-500 border-slate-200')
                  }`}
                  title={isVoiceEnabled ? 'ปิดเสียงพูด' : 'เปิดเสียงพูด'}
                >
                  {isVoiceEnabled ? <Volume2 size={17} /> : <VolumeX size={17} />}
                </button>

                {/* Close Button */}
                <button
                  type="button"
                  onClick={handleClose}
                  className={`p-2 rounded-xl transition cursor-pointer ${
                    isDarkMode
                      ? 'text-[#8E918F] hover:text-[#E3E3E3] hover:bg-[#1E1F20]'
                      : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
                  }`}
                  title="ปิดหน้าต่างแชท (หยุดเสียงพูดทันที)"
                >
                  <X size={17} />
                </button>
              </div>
            </div>

            {/* Chat Body */}
            <div
              ref={chatBodyRef}
              className={`flex-1 min-h-0 overflow-y-auto p-4 pb-6 space-y-3 font-sans transition-colors overscroll-contain touch-pan-y ${
                isDarkMode ? 'bg-[#0E0E10] text-[#E3E3E3]' : ''
              }`}
            >
              {messages.map((m, idx) => (
                <div
                  key={idx}
                  className={`flex items-start gap-2.5 ${m.sender === 'user' ? 'flex-row-reverse' : 'flex-row'}`}
                >
                  <div
                    className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 shadow-xs ${
                      m.sender === 'user'
                        ? (isDarkMode ? 'bg-[#1E1F20] text-[#E3E3E3] border border-[#2F3136]' : 'bg-blue-600 text-white')
                        : 'bg-gradient-to-tr from-blue-600 via-indigo-500 to-teal-400 text-white'
                    }`}
                  >
                    {m.sender === 'user' ? <span className="text-[10px] font-bold">YOU</span> : <Sparkles size={15} />}
                  </div>
                  <div
                    className={`max-w-[85%] p-3.5 rounded-2xl text-xs md:text-sm leading-relaxed shadow-xs whitespace-pre-line ${
                      m.isCard
                        ? (isDarkMode ? 'bg-[#1E1F20] border border-[#2C2D31] text-[#E3E3E3] font-medium' : 'bg-white border-2 border-blue-100 shadow-lg font-medium')
                        : m.sender === 'user'
                        ? (isDarkMode ? 'bg-[#1E1F20] border border-[#34363A] text-[#E3E3E3] rounded-tr-none' : 'bg-blue-600 text-white rounded-tr-none')
                        : (isDarkMode ? 'bg-[#1E1F20] border border-[#2C2D31] text-[#E3E3E3] rounded-tl-none' : 'bg-slate-100 text-slate-800 rounded-tl-none')
                    }`}
                  >
                    {m.isPdfAttachment && m.attachmentName && (
                      <div className="mb-2 flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-rose-500/15 border border-rose-400/30 text-[11px] font-bold text-rose-100 dark:text-rose-200">
                        <FileText size={14} className="text-rose-400 shrink-0" />
                        <span className="truncate max-w-[200px]">{m.attachmentName}</span>
                        <span className="px-1.5 py-0.5 rounded bg-rose-500/30 text-[9px] uppercase shrink-0">PDF</span>
                      </div>
                    )}
                    {m.images && m.images.length > 0 && (
                      <div className="mb-2.5 grid grid-cols-3 gap-1.5">
                        {m.images.map((imgUrl, imgIdx) => (
                          <div
                            key={imgIdx}
                            onClick={() =>
                              onPreviewImage?.({
                                url: imgUrl,
                                label: `รูปที่ ${imgIdx + 1} / ${m.images!.length}`,
                                images: m.images!.map((u, i) => ({
                                  url: u,
                                  label: `รูปที่ ${i + 1} / ${m.images!.length}`,
                                })),
                                currentIndex: imgIdx,
                              })
                            }
                            className="relative aspect-square rounded-xl overflow-hidden border border-white/20 bg-black/20 cursor-pointer hover:opacity-90 active:scale-95 transition"
                            title="แตะเพื่อดูรูปขนาดใหญ่"
                          >
                            <img src={imgUrl} alt={`Attachment ${imgIdx + 1}`} className="w-full h-full object-cover" />
                            <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-black/65 text-white text-[9px] font-bold">
                              #{imgIdx + 1}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                    {m.image && (
                      <div className="mb-2.5">
                        <div
                          onClick={() =>
                            onPreviewImage?.({
                              url: m.image!,
                              label: m.attachmentName || 'รูปภาพที่แนบ',
                            })
                          }
                          className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 shadow-md bg-black/10 flex justify-center max-h-72 cursor-pointer hover:opacity-95 transition"
                          title="แตะเพื่อดูรูปขนาดใหญ่"
                        >
                          <img src={m.image} alt={m.attachmentName || 'Checklist Document'} className="max-h-72 w-auto object-contain" />
                        </div>
                        {m.sender === 'user' && (
                          <div className="flex items-center justify-end gap-1.5 mt-1.5">
                            <span className="text-[10px] text-blue-100 dark:text-blue-200">ปรับมุมมอง:</span>
                            <button
                              type="button"
                              onClick={() => handleRotateUserImage(idx, 180)}
                              className="px-2 py-0.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-[10px] text-white font-medium flex items-center gap-1 transition cursor-pointer"
                              title="หมุนกลับ 180 องศา"
                            >
                              <RotateCw size={11} /> 180°
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRotateUserImage(idx, 90)}
                              className="px-2 py-0.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-[10px] text-white font-medium flex items-center gap-1 transition cursor-pointer"
                              title="หมุนตะแคง 90 องศา"
                            >
                              <RotateCw size={11} /> 90°
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                    <p className="whitespace-pre-line leading-relaxed">{renderFormattedChatText(m.text)}</p>
                    {m.detailLines && m.detailLines.length > 0 && (
                      <div className="mt-2.5">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedDetailMsgs((prev) => ({ ...prev, [idx]: !prev[idx] }))
                          }
                          className="w-full py-1.5 px-2.5 rounded-xl bg-slate-100/90 hover:bg-slate-200/80 dark:bg-[#131314] dark:hover:bg-[#282A2C] border border-slate-200/80 dark:border-white/10 text-[11px] font-bold text-slate-700 dark:text-[#A8C7FA] flex items-center justify-between gap-2 transition cursor-pointer"
                        >
                          <span>{m.detailTitle || `ดูรายละเอียดทั้งหมด (${m.detailLines.length} รายการ)`}</span>
                          {expandedDetailMsgs[idx] ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                        </button>
                        {expandedDetailMsgs[idx] && (
                          <div className="mt-1.5 p-2.5 rounded-xl bg-slate-50/90 dark:bg-[#131314] border border-slate-200/70 dark:border-white/10 max-h-52 overflow-y-auto space-y-1 text-[11px] leading-snug">
                            {m.detailLines.map((line, lIdx) => (
                              <div key={lIdx} className="text-slate-700 dark:text-[#C4C7C5]">
                                {renderFormattedChatText(line)}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                    {m.sender === 'ai' && m.dbSaved === true && (
                      <div className="mt-2 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400 border border-emerald-500/20 text-[11px] font-bold">
                        <span>⚡ บันทึกลงฐานข้อมูลจริงแล้ว</span>
                      </div>
                    )}

                    {/* ⚡ ระบบ Auto-Fill อัจฉริยะ (Smart Diff & Sync Card) */}
                    {m.parsedItems && m.parsedItems.length > 0 && (
                      <div className="mt-3 p-3 rounded-2xl bg-gradient-to-b from-blue-50/90 to-slate-50 dark:bg-none dark:bg-[#131314] border border-blue-200 dark:border-[#2F3136] shadow-sm space-y-2.5">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-1.5 text-blue-700 dark:text-blue-300 font-bold text-xs">
                            <Zap size={15} className="text-amber-500 fill-amber-500" />
                            <span>ระบบ Auto-Fill อัจฉริยะ</span>
                          </div>
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-100 dark:bg-blue-900/60 text-blue-700 dark:text-blue-200 font-bold">
                            {m.diffSummary?.diffCount ? `พบจุดต่าง ${m.diffSummary.diffCount} จุด` : 'สมบูรณ์ครบถ้วน'}
                          </span>
                        </div>

                        {/* Metric Badges */}
                        <div className="grid grid-cols-3 gap-1.5 text-center text-[10px]">
                          <div className="p-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-white/5">
                            <div className="text-slate-500">อ่านได้ทั้งหมด</div>
                            <div className="font-bold text-slate-800 dark:text-white text-xs">{m.diffSummary?.total || m.parsedItems.length}</div>
                          </div>
                          <div className="p-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/50">
                            <div className="text-emerald-700 dark:text-emerald-300">ตรงกับระบบ</div>
                            <div className="font-bold text-emerald-800 dark:text-emerald-200 text-xs">{m.diffSummary?.completeCount ?? m.parsedItems.length}</div>
                          </div>
                          <div className="p-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/50">
                            <div className="text-amber-700 dark:text-amber-300">จุดต่าง/ขาด</div>
                            <div className="font-bold text-amber-800 dark:text-amber-200 text-xs">{m.diffSummary?.diffCount ?? 0}</div>
                          </div>
                        </div>

                        {/* Mode Toggle */}
                        <div className="flex items-center gap-1 bg-slate-200/70 dark:bg-slate-800 p-0.5 rounded-xl text-[10px]">
                          <button
                            type="button"
                            onClick={() => {
                              setMessages(prev => {
                                const next = [...prev];
                                next[idx] = { ...next[idx], diffMode: 'diff_only' };
                                return next;
                              });
                            }}
                            className={`flex-1 py-1 rounded-lg font-bold transition cursor-pointer ${
                              (m.diffMode || 'diff_only') === 'diff_only'
                                ? 'bg-white dark:bg-blue-600 text-blue-600 dark:text-white shadow-xs'
                                : 'text-slate-600 dark:text-slate-400'
                            }`}
                          >
                            🔄 เติมเฉพาะจุดต่าง (Diff Only)
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setMessages(prev => {
                                const next = [...prev];
                                next[idx] = { ...next[idx], diffMode: 'all' };
                                return next;
                              });
                            }}
                            className={`flex-1 py-1 rounded-lg font-bold transition cursor-pointer ${
                              m.diffMode === 'all'
                                ? 'bg-white dark:bg-blue-600 text-blue-600 dark:text-white shadow-xs'
                                : 'text-slate-600 dark:text-slate-400'
                            }`}
                          >
                            📋 เติมทั้งหมด (Full Sync)
                          </button>
                        </div>

                        {/* Primary Action Button 1: Auto-Fill ลงเว็บ */}
                        {m.autoFillApplied ? (
                          <div className="w-full py-2.5 px-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 text-xs font-bold flex flex-col items-center justify-center gap-1 border border-emerald-200 dark:border-emerald-800 shadow-sm animate-in zoom-in-95">
                            <div className="flex items-center gap-1.5">
                              <CheckCircle2 size={15} className="text-emerald-500" />
                              <span>บันทึกข้อมูลเรียบร้อยแล้ว ✨</span>
                            </div>
                            {m.targetLocation && (
                              <div className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium">
                                ปลายทาง: <span className="underline decoration-emerald-300">{m.targetLocation}</span> {m.targetName ? `(${m.targetName})` : ''}
                              </div>
                            )}
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={Boolean(dbActionStatus)}
                            onClick={async () => {
                              if (onAutoFillChecks && !dbActionStatus) {
                                const snap = onCaptureSnapshot?.('ก่อน Auto-Fill ตารางตรวจเช็ก');
                                setDbActionStatus('กำลังดำเนินการ...');
                                try {
                                  const res = await onAutoFillChecks({
                                    items: m.parsedItems || [],
                                    targetCategory: m.targetCategory,
                                    onlyDiffs: (m.diffMode || 'diff_only') === 'diff_only',
                                    syncSheets: true,
                                  });
                                  setMessages((prev) => {
                                    const next = [...prev];
                                    next[idx] = { ...next[idx], autoFillApplied: true };
                                    return next;
                                  });
                                  addMessage(
                                    'ai',
                                    res.summaryText ||
                                      `✅ บันทึกข้อมูลตารางลงระบบและ Cloud เรียบร้อยแล้วค่ะ (อัปเดต ${res.updatedCount} จุด)`,
                                    false,
                                    undefined,
                                    undefined,
                                    undefined,
                                    { undoSnapshot: snap }
                                  );
                                } finally {
                                  setDbActionStatus(null);
                                }
                              }
                            }}
                            className="w-full py-2.5 px-3 rounded-xl bg-[#1B6EF3] hover:bg-[#0B5ED7] text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-md active:scale-95 transition cursor-pointer disabled:opacity-50"
                          >
                            <CheckCircle2 size={14} />
                            <span>ยืนยันลงข้อมูลเข้าเว็บ ({m.parsedItems.length} รายการ)</span>
                          </button>
                        )}

                        {/* Action Button 2: One-Click Restock / Update Stock */}
                        {(m.restockItems && m.restockItems.length > 0) && (
                          m.restockApplied ? (
                            <div className="w-full py-2 px-3 rounded-xl bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-200 text-xs font-bold flex flex-col items-center justify-center gap-1 border border-sky-200 shadow-sm animate-in zoom-in-95">
                              <div className="flex items-center gap-1.5">
                                <CheckCircle2 size={15} className="text-sky-500" />
                                <span>อัปเดตข้อมูล/ส่งใบเบิกเรียบร้อยแล้ว 📦</span>
                              </div>
                              <div className="text-[10px] text-sky-600 dark:text-sky-400 font-medium">
                                ปลายทาง: <span className="underline decoration-sky-300">{m.targetLocation || 'คลังระบบ'}</span> ({m.restockItems.length} รายการ)
                              </div>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={Boolean(dbActionStatus)}
                              onClick={async () => {
                                if (onRestockRequest && !dbActionStatus) {
                                  const snap = onCaptureSnapshot?.('ก่อนส่งใบเบิก/อัปเดตสต็อก');
                                  setDbActionStatus('กำลังดำเนินการ...');
                                  try {
                                    await onRestockRequest({
                                      items: m.restockItems || [],
                                      targetCategory: m.targetLocation === 'ครุภัณฑ์' ? 'equipment' : 'emergency',
                                    });
                                    setMessages((prev) => {
                                      const next = [...prev];
                                      next[idx] = { ...next[idx], restockApplied: true };
                                      return next;
                                    });
                                    addMessage(
                                      'ai',
                                      `📦 ส่งรายการเบิก/อัปเดตสต็อกเข้า ${m.targetLocation || 'ระบบ'} (${m.restockItems?.length || 0} รายการ) เรียบร้อยแล้วค่ะ ✨`,
                                      false,
                                      undefined,
                                      undefined,
                                      undefined,
                                      { undoSnapshot: snap }
                                    );
                                  } finally {
                                    setDbActionStatus(null);
                                  }
                                }
                              }}
                              className="w-full py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-md active:scale-95 transition cursor-pointer disabled:opacity-50"
                            >
                              {m.targetLocation === 'ครุภัณฑ์' ? <Package size={14} /> : <Pill size={14} />}
                              <span>
                                {m.targetLocation === 'ครุภัณฑ์'
                                  ? `📦 ส่งรายการเช็กเข้าคลังครุภัณฑ์ (${m.restockItems.length} รายการ)`
                                  : m.targetLocation === 'รถ'
                                  ? `🚗 อัปเดตสต็อกรถฉุกเฉิน (${m.restockItems.length} รายการ)`
                                  : m.targetLocation === 'เป๋า'
                                  ? `💼 อัปเดตสต็อกกระเป๋า (${m.restockItems.length} รายการ)`
                                  : `📦 ส่งรายการเบิกเข้าคลังยา (${m.restockItems.length} รายการ)`}
                              </span>
                            </button>
                          )
                        )}
                      </div>
                    )}

                    {/* 🏷️ Vision Expiry Scan Confirmation Card */}
                    {m.labelScanData && m.labelScanData.items.length > 0 && (
                      <div className="mt-3 p-3 rounded-2xl bg-amber-50/90 dark:bg-[#131314] border border-amber-200 dark:border-[#2F3136] shadow-sm space-y-2.5">
                        <div className="flex items-center justify-between gap-2 text-amber-700 dark:text-amber-300 font-bold text-xs">
                          <div className="flex items-center gap-1.5">
                            <Tag size={14} />
                            <span>ยืนยันอัปเดตวันหมดอายุจากฉลาก</span>
                          </div>
                          <span className="text-[10px] px-2 py-0.5 rounded bg-amber-200/70 dark:bg-amber-900/60 text-amber-900 dark:text-amber-200">
                            ต้องยืนยันโดยพยาบาล
                          </span>
                        </div>
                        {m.labelScanData.items.map((entry, eIdx) => {
                          const selectedCand = entry.candidates[entry.selectedCandidateIdx];
                          const confScore = selectedCand?.score ?? 0;
                          const matchTag =
                            selectedCand?.matchedBy === 'code'
                              ? 'รหัสมาตรฐาน'
                              : selectedCand?.matchedBy === 'exact'
                              ? 'ตรงชื่อ 100%'
                              : selectedCand?.matchedBy === 'alias'
                              ? 'คำพ้องยา'
                              : 'ใกล้เคียง';
                          const isLowConfidence = entry.candidates.length > 0 && confScore > 0 && confScore < 75;

                          return (
                            <div
                              key={eIdx}
                              className="p-2.5 rounded-xl bg-white dark:bg-slate-800 border border-amber-100 dark:border-white/10 space-y-2"
                            >
                              <div className="flex items-center justify-between gap-2 flex-wrap">
                                <div className="text-[11px] font-bold text-slate-800 dark:text-white">
                                  อ่านได้: {entry.scanned.itemName}
                                  {entry.scanned.sizeOrSpec ? ` (${entry.scanned.sizeOrSpec})` : ''}
                                </div>
                                {selectedCand && confScore > 0 && (
                                  <span
                                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                      confScore >= 85
                                        ? 'bg-emerald-100 text-emerald-700'
                                        : confScore >= 75
                                        ? 'bg-blue-100 text-blue-700'
                                        : 'bg-rose-100 text-rose-700'
                                    }`}
                                  >
                                    {matchTag} • {confScore}%
                                  </span>
                                )}
                              </div>
                              {isLowConfidence && (
                                <div className="p-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-[10px] text-rose-700 dark:text-rose-300 font-semibold">
                                  ⚠️ ความเชื่อมั่นต่ำกว่า 75% กรุณาตรวจสอบขนาด/ความแรงและชื่อรายการที่จับคู่ให้ถูกต้องก่อนบันทึก
                                </div>
                              )}
                              {entry.candidates.length > 0 ? (
                                <select
                                  disabled={m.labelScanData?.applied || Boolean(dbActionStatus)}
                                  value={entry.selectedCandidateIdx}
                                  onChange={(e) => {
                                    const selIdx = Number(e.target.value);
                                    setMessages((prev) => {
                                      const next = [...prev];
                                      const curData = next[idx].labelScanData;
                                      if (!curData) return prev;
                                      const nextItems = curData.items.map((it, i) =>
                                        i === eIdx ? { ...it, selectedCandidateIdx: selIdx } : it
                                      );
                                      next[idx] = { ...next[idx], labelScanData: { ...curData, items: nextItems } };
                                      return next;
                                    });
                                  }}
                                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-slate-900 text-[11px] font-medium"
                                >
                                  {entry.candidates.map((cand, cIdx) => (
                                    <option key={cand.itemId + cIdx} value={cIdx}>
                                      [{cand.locationLabel}] {cand.displayName} (EXP เดิม: {formatAnyExpDisplayBE(cand.currentExp) || cand.currentExp || '-'})
                                      {cand.score ? ` — ${cand.score}%` : ''}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <p className="text-[11px] text-rose-600 dark:text-rose-400">
                                  ⚠️ ไม่พบรายการที่ตรงกันในระบบ (หรือขนาดไม่ตรงกับรายการที่มี)
                                </p>
                              )}
                              <div className="grid grid-cols-2 gap-1.5">
                                <div>
                                  <label className="block text-[9px] text-slate-500 mb-0.5">วันหมดอายุ (EXP)</label>
                                  <input
                                    type="text"
                                    disabled={m.labelScanData?.applied || Boolean(dbActionStatus)}
                                    value={entry.editedExp}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setMessages((prev) => {
                                        const next = [...prev];
                                        const curData = next[idx].labelScanData;
                                        if (!curData) return prev;
                                        const nextItems = curData.items.map((it, i) =>
                                          i === eIdx ? { ...it, editedExp: val } : it
                                        );
                                        next[idx] = { ...next[idx], labelScanData: { ...curData, items: nextItems } };
                                        return next;
                                      });
                                    }}
                                    placeholder="YYYY-MM-DD"
                                    className="w-full px-2 py-1 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-slate-900 text-[11px]"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[9px] text-slate-500 mb-0.5">Lot Number</label>
                                  <input
                                    type="text"
                                    disabled={m.labelScanData?.applied || Boolean(dbActionStatus)}
                                    value={entry.editedLot}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setMessages((prev) => {
                                        const next = [...prev];
                                        const curData = next[idx].labelScanData;
                                        if (!curData) return prev;
                                        const nextItems = curData.items.map((it, i) =>
                                          i === eIdx ? { ...it, editedLot: val } : it
                                        );
                                        next[idx] = { ...next[idx], labelScanData: { ...curData, items: nextItems } };
                                        return next;
                                      });
                                    }}
                                    placeholder="Lot No."
                                    className="w-full px-2 py-1 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-slate-900 text-[11px]"
                                  />
                                </div>
                              </div>
                              {!m.labelScanData?.applied && entry.candidates.length > 0 && (
                                <label className="flex items-center gap-2 pt-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer select-none">
                                  <input
                                    type="checkbox"
                                    checked={Boolean(entry.nurseConfirmed)}
                                    disabled={Boolean(dbActionStatus)}
                                    onChange={(e) => {
                                      const checked = e.target.checked;
                                      setMessages((prev) => {
                                        const next = [...prev];
                                        const curData = next[idx].labelScanData;
                                        if (!curData) return prev;
                                        const nextItems = curData.items.map((it, i) =>
                                          i === eIdx ? { ...it, nurseConfirmed: checked } : it
                                        );
                                        next[idx] = { ...next[idx], labelScanData: { ...curData, items: nextItems } };
                                        return next;
                                      });
                                    }}
                                    className="rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                                  />
                                  <span>ยืนยันข้อมูลยา, Lot และวันหมดอายุตรงตามฉลากจริง</span>
                                </label>
                              )}
                            </div>
                          );
                        })}
                        {m.labelScanData.applied ? (
                          <div className="w-full py-2 px-3 rounded-xl bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-200 text-xs font-bold flex items-center justify-center gap-1.5">
                            <CheckCircle2 size={15} className="text-emerald-600" />
                            <span>อัปเดตวันหมดอายุลงตารางเรียบร้อยแล้ว</span>
                          </div>
                        ) : (
                          m.labelScanData.items.some((it) => it.candidates.length > 0 && it.editedExp.trim()) && (
                            <button
                              type="button"
                              disabled={
                                Boolean(dbActionStatus) ||
                                !m.labelScanData.items.some(
                                  (it) => it.candidates.length > 0 && it.editedExp.trim() && it.nurseConfirmed
                                )
                              }
                              onClick={async () => {
                                if (!onUpdateInventoryItem || dbActionStatus) return;
                                const snap = onCaptureSnapshot?.('ก่อนอัปเดต EXP จากฉลาก');
                                setDbActionStatus('กำลังดำเนินการ...');
                                try {
                                  const updatedNames: string[] = [];
                                  let allCloudSaved = true;
                                  for (const entry of m.labelScanData!.items) {
                                    if (!entry.nurseConfirmed) continue;
                                    const target = entry.candidates[entry.selectedCandidateIdx];
                                    if (!target || !entry.editedExp.trim()) continue;
                                    const res = await onUpdateInventoryItem({
                                      targetType: target.targetType,
                                      itemId: target.itemId,
                                      roomId: target.roomId,
                                      newExp: entry.editedExp.trim(),
                                      lotNumber: entry.editedLot.trim() || undefined,
                                    });
                                    if (res.success) {
                                      if (res.dbSaved !== true) allCloudSaved = false;
                                      updatedNames.push(`${res.updatedName} → ${entry.editedExp.trim()}`);
                                    }
                                  }
                                  if (updatedNames.length > 0) {
                                    setMessages((prev) => {
                                      const next = [...prev];
                                      next[idx] = {
                                        ...next[idx],
                                        labelScanData: { ...next[idx].labelScanData!, applied: true },
                                      };
                                      return next;
                                    });
                                    addMessage(
                                      'ai',
                                      `✅ อัปเดตวันหมดอายุลงตารางเรียบร้อยแล้วค่ะ:\n• ${updatedNames.join('\n• ')}`,
                                      false,
                                      undefined,
                                      undefined,
                                      undefined,
                                      { undoSnapshot: snap, dbSaved: allCloudSaved }
                                    );
                                  }
                                } finally {
                                  setDbActionStatus(null);
                                }
                              }}
                              className="w-full py-2.5 px-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-md active:scale-95 transition cursor-pointer disabled:opacity-50"
                            >
                              <CheckCircle2 size={14} />
                              <span>ยืนยันอัปเดตวันหมดอายุลงตาราง</span>
                            </button>
                          )
                        )}
                      </div>
                    )}

                    {/* 📋 Equipment Registry Verification Card (Open Split-View Inline Editable Table) */}
                    {m.equipmentVerificationData && m.equipmentVerificationData.rows.length > 0 && (
                      <div className="mt-3 p-3 rounded-2xl bg-amber-50/90 dark:bg-[#131314] border border-amber-200 dark:border-[#2F3136] shadow-sm space-y-2.5">
                        <div className="flex items-center justify-between gap-2 text-amber-800 dark:text-amber-200 font-bold text-xs">
                          <div className="flex items-center gap-1.5">
                            <Package size={15} className="text-amber-600 shrink-0" />
                            <span>ตารางทะเบียนครุภัณฑ์ก่อนบันทึก</span>
                          </div>
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-200/70 dark:bg-amber-900/60 text-amber-900 dark:text-amber-100">
                            {m.equipmentVerificationData.rows.length} รายการ
                          </span>
                        </div>

                        {(() => {
                          const flagged = m.equipmentVerificationData!.rows.filter(
                            (r) => Boolean(r.handwritten_note?.trim()) || r.is_marked_x
                          ).length;
                          const selectedCount = m.equipmentVerificationData!.rows.filter(
                            (r) => r._selected
                          ).length;
                          return (
                            <div className="grid grid-cols-3 gap-1.5 text-center text-[10px]">
                              <div className="p-1.5 rounded-xl bg-white dark:bg-slate-800 border border-amber-100 dark:border-white/5">
                                <div className="text-slate-500">ทั้งหมด</div>
                                <div className="font-bold text-slate-800 dark:text-white text-xs">
                                  {m.equipmentVerificationData!.rows.length}
                                </div>
                              </div>
                              <div className="p-1.5 rounded-xl bg-yellow-100/80 dark:bg-amber-900/40 border border-amber-200 dark:border-amber-700">
                                <div className="text-amber-800 dark:text-amber-200">มีลายมือ/X</div>
                                <div className="font-bold text-amber-900 dark:text-amber-100 text-xs">
                                  {flagged}
                                </div>
                              </div>
                              <div className="p-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/50">
                                <div className="text-emerald-700 dark:text-emerald-300">ติ๊กเลือก</div>
                                <div className="font-bold text-emerald-800 dark:text-emerald-200 text-xs">
                                  {selectedCount}
                                </div>
                              </div>
                            </div>
                          );
                        })()}

                        {m.equipmentVerificationData.applied ? (
                          <div className="w-full py-2 px-3 rounded-xl bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-200 text-xs font-bold flex items-center justify-center gap-1.5">
                            <CheckCircle2 size={15} className="text-emerald-600" />
                            <span>
                              บันทึกลงฐานข้อมูลเรียบร้อยแล้ว (
                              {m.equipmentVerificationData.importedSummary?.importedCount ??
                                m.equipmentVerificationData.rows.filter((r) => r._selected).length}{' '}
                              รายการ)
                            </span>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={Boolean(dbActionStatus) || isSavingVerifiedImport}
                            onClick={() => {
                              setVerificationModalState({
                                isOpen: true,
                                messageId: m.id || null,
                                rows: m.equipmentVerificationData!.rows,
                                pageImages: m.equipmentVerificationData!.pageImages || [],
                              });
                            }}
                            className="w-full py-2.5 px-3 rounded-xl bg-amber-600 hover:bg-amber-700 active:scale-95 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-md transition cursor-pointer disabled:opacity-50"
                          >
                            <FileText size={14} />
                            <span>เปิดตารางตรวจสอบ &amp; แก้ไขก่อนบันทึก</span>
                          </button>
                        )}
                      </div>
                    )}
                    {m.isConfirmationCard && m.confirmationData && (
                      <div className="mt-3 p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 shadow-sm space-y-2.5 animate-in zoom-in-95">
                        <div className="flex items-center gap-2 text-xs md:text-sm font-bold text-rose-700 dark:text-rose-300">
                          <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0" />
                          <span>{m.confirmationData.title}</span>
                        </div>
                        {m.confirmationData.actionKind === 'delete_specific_items' &&
                          m.confirmationData.specificTargets &&
                          m.confirmationData.specificTargets.length > 0 && (
                            <ul className="space-y-1 rounded-xl bg-white/80 dark:bg-black/25 border border-rose-200/70 dark:border-rose-900/50 p-2.5 text-xs md:text-sm text-rose-900 dark:text-rose-100 max-h-40 overflow-y-auto">
                              {m.confirmationData.specificTargets.map((t, tIdx) => (
                                <li key={`${t.itemId}_${tIdx}`} className="flex items-start gap-1.5 leading-snug">
                                  <span className="text-rose-500 font-bold shrink-0">•</span>
                                  <span>
                                    <strong className="font-bold">{t.name}</strong>{' '}
                                    <span className="text-rose-700/80 dark:text-rose-300/80">
                                      — {t.locationLabel}
                                    </span>
                                  </span>
                                </li>
                              ))}
                            </ul>
                          )}
                        {m.confirmationData.status === 'pending' ? (
                          <div className="flex gap-2 pt-1">
                            <button
                              type="button"
                              disabled={Boolean(dbActionStatus)}
                              onClick={async () => {
                                if (dbActionStatus) return;
                                if (wardLocks?.canDelete === false) {
                                  setMessages((prev) => {
                                    const next = [...prev];
                                    next[idx] = {
                                      ...next[idx],
                                      confirmationData: { ...next[idx].confirmationData!, status: 'cancelled' },
                                    };
                                    return next;
                                  });
                                  addMessage('ai', '🔒 ระบบถูกล็อกการลบโดยผู้ดูแลระบบ (ไม่สามารถลบข้อมูลได้)');
                                  return;
                                }
                                const targetCat = m.confirmationData?.targetCat || '';
                                const actionKind = m.confirmationData?.actionKind;
                                const isDeleteSpecific = actionKind === 'delete_specific_items';
                                const isDeleteAllEq = actionKind === 'delete_all_equipment';
                                setDbActionStatus(
                                  isDeleteSpecific
                                    ? 'กำลังลบรายการที่เลือกออกจากฐานข้อมูล...'
                                    : isDeleteAllEq
                                    ? 'กำลังลบครุภัณฑ์ทั้งหมดออกจากฐานข้อมูล...'
                                    : 'กำลังดำเนินการ...'
                                );
                                try {
                                  if (
                                    isDeleteSpecific &&
                                    m.confirmationData?.specificTargets &&
                                    onDeleteSpecificItems
                                  ) {
                                    const delRes = await onDeleteSpecificItems(
                                      m.confirmationData.specificTargets
                                    );
                                    setMessages((prev) => {
                                      const next = [...prev];
                                      next[idx] = {
                                        ...next[idx],
                                        confirmationData: { ...next[idx].confirmationData!, status: 'confirmed' },
                                      };
                                      return next;
                                    });
                                    if (delRes.success && delRes.deletedCount > 0) {
                                      addMessage(
                                        'ai',
                                        `🗑️ ลบรายการที่เลือกเรียบร้อยแล้ว **${delRes.deletedCount} รายการ** (อัปเดตฐานข้อมูลและ Cloud แล้วค่ะ ✨🌸):\n${delRes.deletedLabels.map((lbl) => `• ${lbl}`).join('\n')}`,
                                        false,
                                        undefined,
                                        undefined,
                                        ['📋 สรุปส่งเวร (Shift Handover)'],
                                        { undoSnapshot: delRes.snapshot }
                                      );
                                    } else {
                                      addMessage(
                                        'ai',
                                        '⚠️ ไม่พบรายการดังกล่าวในคลังแล้ว (อาจถูกลบไปก่อนหน้านี้ค่ะ)'
                                      );
                                    }
                                    return;
                                  }

                                  if (isDeleteAllEq && onDeleteAllEquipment) {
                                    const delRes = await onDeleteAllEquipment();
                                    if (!delRes.success) {
                                      setMessages((prev) => {
                                        const next = [...prev];
                                        next[idx] = {
                                          ...next[idx],
                                          confirmationData: { ...next[idx].confirmationData!, status: 'cancelled' },
                                        };
                                        return next;
                                      });
                                      addMessage('ai', `🔒 ${delRes.error || 'ไม่สามารถลบครุภัณฑ์ทั้งหมดได้'}`);
                                      return;
                                    }
                                    setMessages((prev) => {
                                      const next = [...prev];
                                      next[idx] = {
                                        ...next[idx],
                                        confirmationData: { ...next[idx].confirmationData!, status: 'confirmed' },
                                      };
                                      return next;
                                    });
                                    addMessage(
                                      'ai',
                                      delRes.syncedToCloud
                                        ? `🗑️ ลบครุภัณฑ์ทั้งหมด **${delRes.deletedCount.toLocaleString()} รายการ** ใน **${activeChannel?.name || 'Master'}** ออกจากฐานข้อมูล Firestore และเคลียร์หน้าเว็บเป็น 0 รายการเรียบร้อยแล้วค่ะ ✨🌸`
                                        : `🗑️ ล้างรายการครุภัณฑ์ในหน้าเว็บ **${delRes.deletedCount.toLocaleString()} รายการ** เป็น 0 รายการแล้วค่ะ${delRes.error ? `\n⚠️ หมายเหตุ Cloud: ${delRes.error}` : ''}`,
                                      false,
                                      undefined,
                                      undefined,
                                      ['🏥 เปิดภาพรวมครุภัณฑ์', '📋 สรุปส่งเวร (Shift Handover)'],
                                      { undoSnapshot: delRes.snapshot }
                                    );
                                    return;
                                  }

                                  let snap: AuraDataSnapshot | undefined;
                                  if (onDirectClearInventory) {
                                    snap = await onDirectClearInventory(targetCat);
                                  } else {
                                    snap = onCaptureSnapshot?.(`ก่อนล้างข้อมูล ${targetCat}`);
                                    if (onClearTargetInventory) {
                                      await onClearTargetInventory(targetCat);
                                    }
                                  }
                                  setMessages((prev) => {
                                    const next = [...prev];
                                    next[idx] = {
                                      ...next[idx],
                                      confirmationData: { ...next[idx].confirmationData!, status: 'confirmed' },
                                    };
                                    return next;
                                  });
                                  addMessage(
                                    'ai',
                                    `🗑️ ยืนยันการล้างข้อมูลหมวด **${targetCat}** เรียบร้อยแล้วค่ะ! ข้อมูลถูกลบและบันทึกประวัติไว้ในระบบเรียบร้อยค่ะ ✨🌸`,
                                    false,
                                    undefined,
                                    undefined,
                                    undefined,
                                    { undoSnapshot: snap }
                                  );
                                } finally {
                                  setDbActionStatus(null);
                                }
                              }}
                              className="flex-1 py-2 px-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs md:text-sm shadow-md active:scale-95 transition cursor-pointer disabled:opacity-50"
                            >
                              {m.confirmationData.actionKind === 'delete_all_equipment'
                                ? 'ยืนยันลบทั้งหมด'
                                : '✅ ยืนยันการลบ'}
                            </button>
                            <button
                              type="button"
                              disabled={Boolean(dbActionStatus)}
                              onClick={() => {
                                setMessages((prev) => {
                                  const next = [...prev];
                                  next[idx] = {
                                    ...next[idx],
                                    confirmationData: { ...next[idx].confirmationData!, status: 'cancelled' },
                                  };
                                  return next;
                                });
                                addMessage('ai', 'ยกเลิกการลบข้อมูลเรียบร้อยค่ะ ข้อมูลทุกอย่างยังอยู่ครบถ้วนเหมือนเดิมนะคะ 💕✨');
                              }}
                              className="flex-1 py-2 px-3 rounded-xl bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs md:text-sm transition cursor-pointer"
                            >
                              ยกเลิก
                            </button>
                          </div>
                        ) : m.confirmationData.status === 'confirmed' ? (
                          <div className="py-1.5 px-3 rounded-xl bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-200 text-xs font-bold flex items-center gap-1.5">
                            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                            <span>ยืนยันและดำเนินการลบเรียบร้อยแล้ว</span>
                          </div>
                        ) : (
                          <div className="py-1.5 px-3 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400 text-xs font-bold flex items-center gap-1.5">
                            <X className="w-4 h-4 text-slate-400" />
                            <span>ยกเลิกการลบข้อมูล</span>
                          </div>
                        )}
                      </div>
                    )}

                    {/* 📋 Copy Shift Handover Button */}
                    {m.handoverText && (
                      <button
                        type="button"
                        onClick={() => handleCopyHandover(m.handoverText!, idx)}
                        className="mt-2.5 w-full py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-md active:scale-95 transition cursor-pointer"
                      >
                        {copiedHandoverIdx === idx ? <Check size={14} /> : <Copy size={14} />}
                        <span>{copiedHandoverIdx === idx ? 'คัดลอกข้อความเรียบร้อยแล้ว!' : 'คัดลอกข้อความส่งเวร'}</span>
                      </button>
                    )}

                    {/* ↩️ Undo Button after any Mutation */}
                    {m.undoSnapshot && onRestoreSnapshot && (
                      <div className="mt-2.5">
                        {m.undoApplied ? (
                          <div className="w-full py-1.5 px-3 rounded-xl bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px] font-bold flex items-center justify-center gap-1.5">
                            <CheckCircle2 size={13} className="text-emerald-500" />
                            <span>ย้อนกลับข้อมูลเรียบร้อยแล้ว</span>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={Boolean(dbActionStatus)}
                            onClick={() => handleUndoSnapshot(idx)}
                            className="w-full py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-900 dark:bg-slate-700 dark:hover:bg-slate-600 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-md active:scale-95 transition cursor-pointer disabled:opacity-50"
                          >
                            <Undo2 size={14} />
                            <span>เลิกทำ (Undo)</span>
                          </button>
                        )}
                      </div>
                    )}

                    {/* Persistent Action Button via actionMeta or runtime actionBtn */}
                    {m.actionMeta ? (
                      <button
                        type="button"
                        onClick={() => handleActionMetaClick(m.actionMeta!)}
                        className="mt-2.5 w-full py-2 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-md active:scale-95 transition cursor-pointer"
                      >
                        <FileText size={14} />
                        <span>{m.actionMeta.label}</span>
                      </button>
                    ) : m.actionBtn ? (
                      <button
                        type="button"
                        onClick={m.actionBtn.onClick}
                        className="mt-2.5 w-full py-2 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-md active:scale-95 transition cursor-pointer"
                      >
                        <FileText size={14} />
                        <span>{m.actionBtn.label}</span>
                      </button>
                    ) : null}

                    {/* 🌐 Google Search Grounding Sources */}
                    {m.sender === 'ai' && m.sources && m.sources.length > 0 && (
                      <div className="mt-2.5 pt-2 border-t border-slate-200/70 dark:border-white/10">
                        <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                          แหล่งข้อมูลอ้างอิง (Google Search):
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {m.sources.map((src, sIdx) => (
                            <a
                              key={sIdx}
                              href={src.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-200/70 hover:bg-blue-100 dark:bg-white/10 dark:hover:bg-blue-900/40 text-[10px] font-medium text-blue-700 dark:text-blue-300 transition max-w-full"
                            >
                              <ExternalLink size={10} className="shrink-0" />
                              <span className="truncate max-w-[180px]">{src.title || src.url}</span>
                            </a>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* 💡 Quick Chat 3 Choices */}
                    {m.sender === 'ai' && m.suggestedChoices && m.suggestedChoices.length > 0 && (
                      <div className="mt-3 pt-2.5 border-t border-slate-200/80 dark:border-[#2F3136] space-y-1.5">
                        <div className="flex items-center gap-1.5 text-[11px] font-bold text-blue-700 dark:text-[#A8C7FA]">
                          <Sparkles size={13} className="text-blue-500 dark:text-[#A8C7FA] shrink-0" />
                          <span>ตัวเลือกที่น่าจะตรงกับความต้องการของคุณ:</span>
                        </div>
                        <div className="flex flex-col gap-1.5">
                          {m.suggestedChoices.slice(0, 3).map((choice, cIdx) => (
                            <button
                              key={cIdx}
                              type="button"
                              disabled={isLoading || Boolean(dbActionStatus)}
                              onClick={() => processCommand(choice)}
                              className="w-full text-left px-3 py-2 rounded-xl bg-blue-50/90 hover:bg-blue-100 active:bg-blue-200/80 dark:bg-[#131314] dark:hover:bg-[#282A2C] text-blue-700 dark:text-[#E3E3E3] border border-blue-200 dark:border-[#2F3136] text-xs md:text-sm font-semibold shadow-xs transition-all duration-150 flex items-center justify-between group cursor-pointer disabled:opacity-50"
                            >
                              <span className="truncate">{choice}</span>
                              <span className="text-blue-500 dark:text-[#A8C7FA] group-hover:translate-x-1 transition-transform text-[11px] ml-1 shrink-0">➔</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    <span
                      className={`block text-[9px] mt-1 text-right ${
                        m.sender === 'user'
                          ? (isDarkMode ? 'text-[#8E918F]' : 'text-blue-200')
                          : (isDarkMode ? 'text-[#8E918F]' : 'text-slate-400')
                      }`}
                    >
                      {m.timestamp}
                    </span>
                  </div>
                </div>
              ))}
              {(isLoading || Boolean(dbActionStatus) || liveProcessStep !== null) && (
                <div className="flex flex-col gap-2 bg-blue-50/90 dark:bg-[#1E1F20] p-3.5 rounded-2xl border border-blue-200 dark:border-[#2F3136] text-xs animate-in fade-in">
                  {scanProgress ? (
                    <>
                      <div className="flex items-center justify-between font-bold text-blue-700 dark:text-[#E3E3E3]">
                        <div className="flex items-center gap-1.5">
                          <Sparkles size={14} className="animate-spin text-blue-600 dark:text-[#A8C7FA]" />
                          <span>{scanProgress.text}</span>
                        </div>
                        {scanProgress.total > 0 && (
                          <span className="text-[11px] font-mono font-extrabold text-blue-600 dark:text-[#A8C7FA]">
                            {Math.round((scanProgress.current / scanProgress.total) * 100)}%
                          </span>
                        )}
                      </div>
                      {scanProgress.total > 0 && (
                        <div className="w-full h-2 bg-blue-200 dark:bg-[#282A2C] rounded-full overflow-hidden">
                          <div
                            className="h-full bg-gradient-to-r from-blue-400 via-blue-600 to-indigo-700 dark:from-[#A8C7FA] dark:to-[#8AB4F8] transition-all duration-300 rounded-full"
                            style={{
                              width: `${Math.max(
                                5,
                                Math.round((scanProgress.current / scanProgress.total) * 100)
                              )}%`,
                            }}
                          />
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2 font-bold">
                        {liveProcessStep === 'execute' || liveProcessStep === 'done' || Boolean(dbActionStatus) ? (
                          <CheckCircle2 size={14} className="text-emerald-500 shrink-0" />
                        ) : (
                          <Loader2 size={14} className="text-blue-600 dark:text-[#A8C7FA] animate-spin shrink-0" />
                        )}
                        <span
                          className={
                            liveProcessStep === 'execute' || liveProcessStep === 'done' || Boolean(dbActionStatus)
                              ? 'text-emerald-700 dark:text-emerald-300'
                              : 'text-blue-700 dark:text-[#E3E3E3]'
                          }
                        >
                          กำลังอ่านคำสั่ง/ภาพ...
                        </span>
                      </div>
                      {(liveProcessStep === 'execute' || liveProcessStep === 'done' || Boolean(dbActionStatus)) && (
                        <div className="flex items-center gap-2 font-bold">
                          {liveProcessStep === 'done' && !dbActionStatus ? (
                            <CheckCircle2 size={14} className="text-emerald-500 shrink-0" />
                          ) : (
                            <Loader2 size={14} className="animate-spin text-amber-600 dark:text-[#A8C7FA] shrink-0" />
                          )}
                          <span
                            className={
                              liveProcessStep === 'done' && !dbActionStatus
                                ? 'text-emerald-700 dark:text-emerald-300'
                                : 'text-amber-800 dark:text-[#E3E3E3]'
                            }
                          >
                            {dbActionStatus || 'กำลังอัปเดตข้อมูลในระบบ...'}
                          </span>
                        </div>
                      )}
                      {liveProcessStep === 'done' && !dbActionStatus && (
                        <div className="flex items-center gap-2 font-bold text-emerald-700 dark:text-emerald-300">
                          <CheckCircle2 size={14} className="text-emerald-500 shrink-0" />
                          <span>เสร็จสมบูรณ์ ✓</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Smart Contextual Chips (hide while mobile keyboard is open to preserve reading viewport) */}
            {!viewportMetrics?.isKeyboardOpen && renderQuickChips()}

            {/* 📸 Photo Match Review & Confirmation Card */}
            {renderPhotoMatchConfirmationCard()}

            {/* 📋 Pending Upload Session Recovery Card */}
            {renderPendingUploadRecoveryCard()}

            {/* Input Form */}
            <div className={`p-3 border-t rounded-none md:rounded-b-2xl transition-colors shrink-0 ${
              isDarkMode ? 'bg-[#131314] border-[#222327]' : 'bg-slate-50/50 border-slate-100'
            }`}>
              {/* 📎 Multi-Image / PDF Pending Attachments Preview Strip */}
              {(isProcessingAttachment || pendingAttachments.length > 0) && (
                <div className="mb-3 p-2.5 rounded-2xl bg-white dark:bg-[#1E1F20] border border-emerald-200 dark:border-[#2F3136] shadow-sm">
                  <div className="flex items-center justify-between px-0.5 mb-2">
                    <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                      {isProcessingAttachment ? (
                        <>
                          <Loader2 size={12} className="animate-spin" />
                          <span>กำลังย่อขนาดและเตรียมไฟล์...</span>
                        </>
                      ) : (
                        <>
                          <Paperclip size={12} />
                          <span>ไฟล์รอส่งให้น้องออร่า ({pendingAttachments.length} ไฟล์)</span>
                        </>
                      )}
                    </span>
                    {!isProcessingAttachment && pendingAttachments.length > 0 && (
                      <button
                        type="button"
                        onClick={handleClearPendingAttachments}
                        className="text-[10px] font-bold text-rose-500 hover:text-rose-600 cursor-pointer"
                      >
                        ลบทั้งหมด
                      </button>
                    )}
                  </div>
                  {pendingAttachments.length > 0 && (
                    <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5">
                      {pendingAttachments.map((att, idx) => (
                        <div
                          key={`${att.fileName}-${idx}`}
                          onClick={() => {
                            if (att.isPdf || !onPreviewImage) return;
                            const imageOnly = pendingAttachments.filter((a) => !a.isPdf);
                            const matchedIndex = imageOnly.findIndex((a) => a === att);
                            const safeIdx = matchedIndex >= 0 ? matchedIndex : 0;
                            onPreviewImage({
                              url: att.previewUrl,
                              label: att.fileName || `รูปที่ ${safeIdx + 1} / ${imageOnly.length}`,
                              images: imageOnly.map((a, i) => ({
                                url: a.previewUrl,
                                label: a.fileName || `รูปที่ ${i + 1} / ${imageOnly.length}`,
                              })),
                              currentIndex: safeIdx,
                            });
                          }}
                          className={`relative w-16 h-16 rounded-xl overflow-hidden border border-slate-200 dark:border-[#3C4043] bg-slate-100 dark:bg-[#1E1F20] shrink-0 group flex items-center justify-center ${
                            att.isPdf ? '' : 'cursor-pointer hover:opacity-90 active:scale-95 transition'
                          }`}
                          title={att.isPdf ? att.fileName : `${att.fileName || 'รูปภาพ'} (แตะเพื่อดูขนาดใหญ่)`}
                        >
                          {att.isPdf ? (
                            <div className="flex flex-col items-center justify-center px-1 text-center">
                              <FileText size={20} className="text-rose-500" />
                              <span className="text-[8px] font-bold text-slate-600 dark:text-slate-300 truncate max-w-[54px] mt-0.5">
                                {att.fileName}
                              </span>
                            </div>
                          ) : (
                            <img
                              src={att.previewUrl}
                              alt={att.fileName || `Image ${idx + 1}`}
                              className="w-full h-full object-cover"
                            />
                          )}
                          <span className="absolute bottom-1 left-1 px-1 py-0.5 rounded bg-black/70 text-white text-[9px] font-bold leading-none">
                            #{idx + 1}
                          </span>
                          {!att.isPdf && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleRotatePendingAttachment(idx);
                              }}
                              disabled={isProcessingAttachment}
                              className="absolute top-1 left-1 p-1 bg-slate-900/80 hover:bg-blue-600 text-white rounded-full shadow cursor-pointer transition disabled:opacity-50"
                              title="หมุนภาพ 90 องศา (สำหรับภาพตะแคง)"
                            >
                              <RotateCw size={10} />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRemovePendingAttachment(idx);
                            }}
                            className="absolute top-1 right-1 p-0.5 bg-rose-600/95 hover:bg-rose-700 text-white rounded-md shadow cursor-pointer"
                            title="ลบไฟล์นี้"
                          >
                            <X size={10} className="stroke-[3]" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {uiNotice && (
                <div className="mb-2 px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 text-[11px] font-bold flex items-center justify-between gap-2">
                  <span>{uiNotice}</span>
                  <button type="button" onClick={() => setUiNotice(null)} className="cursor-pointer">
                    <X size={13} />
                  </button>
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (isLoading || dbActionStatus || isProcessingAttachment) return;
                  if (inputMessage.trim() || pendingAttachments.length > 0) {
                    processCommand(inputMessage);
                  }
                }}
                className="flex items-end gap-2"
              >
                <button
                  type="button"
                  onClick={toggleListen}
                  disabled={isLoading || Boolean(dbActionStatus)}
                  className={`p-2.5 rounded-full transition cursor-pointer flex items-center justify-center shrink-0 disabled:opacity-50 ${
                    isListening
                      ? 'bg-rose-500 text-white animate-pulse shadow-lg'
                      : (isDarkMode
                          ? 'bg-[#1E1F20] text-[#C4C7C5] border border-[#2F3136] hover:bg-[#282A2C]'
                          : 'bg-blue-100 text-blue-600 hover:bg-blue-200')
                  }`}
                  title={isListening ? 'หยุดฟัง' : 'สั่งการด้วยเสียง'}
                >
                  {isListening ? <MicOff size={18} /> : <Mic size={18} />}
                </button>

                <input
                  type="file"
                  ref={fileInputRef}
                  className="hidden"
                  multiple
                  accept="image/*,application/pdf"
                  onChange={handleAttachFileSelect}
                />
                <input
                  type="file"
                  ref={attachInputRef}
                  className="hidden"
                  multiple
                  accept="image/*,application/pdf"
                  onChange={handleAttachFileSelect}
                />
                <button
                  type="button"
                  disabled={isLoading || Boolean(dbActionStatus) || isProcessingAttachment}
                  onClick={() => {
                    setPendingScanMode('auto');
                    fileInputRef.current?.click();
                  }}
                  className={`p-2.5 rounded-full transition cursor-pointer flex items-center justify-center shrink-0 disabled:opacity-50 ${
                    isDarkMode
                      ? 'bg-[#1E1F20] text-[#C4C7C5] border border-[#2F3136] hover:bg-[#282A2C]'
                      : 'bg-blue-100 text-blue-600 hover:bg-blue-200'
                  }`}
                  title="ถ่ายรูปหรือเลือกรูปภาพ (พักไว้ในแถบตัวอย่างก่อนส่งพร้อมคำสั่ง)"
                >
                  <Camera size={18} />
                </button>
                <button
                  type="button"
                  disabled={isLoading || Boolean(dbActionStatus) || isProcessingAttachment}
                  onClick={() => attachInputRef.current?.click()}
                  className={`relative p-2.5 rounded-full transition cursor-pointer flex items-center justify-center shrink-0 disabled:opacity-50 ${
                    isDarkMode
                      ? 'bg-[#1E1F20] text-[#C4C7C5] border border-[#2F3136] hover:bg-[#282A2C]'
                      : 'bg-emerald-100 text-emerald-600 hover:bg-emerald-200'
                  }`}
                  title="แนบรูปภาพหลายรูปหรือเอกสาร PDF พร้อมคำถาม"
                >
                  <Paperclip size={18} />
                  {pendingAttachments.length > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-emerald-600 text-white text-[9px] font-bold flex items-center justify-center">
                      {pendingAttachments.length}
                    </span>
                  )}
                </button>
                <textarea
                  ref={textareaRef}
                  rows={1}
                  value={inputMessage}
                  onChange={(e) => setInputMessage(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing) return;
                    const isMobileCoarse =
                      typeof window !== 'undefined' &&
                      (window.innerWidth < 768 || window.matchMedia?.('(pointer: coarse)').matches);
                    if (e.key === 'Enter' && !e.shiftKey && !isMobileCoarse) {
                      e.preventDefault();
                      if (!isLoading && !dbActionStatus && !isProcessingAttachment && (inputMessage.trim() || pendingAttachments.length > 0)) {
                        processCommand(inputMessage);
                      }
                    }
                  }}
                  onFocus={() => {
                    setTimeout(scrollToBottomImmediate, 150);
                    setTimeout(scrollToBottomImmediate, 320);
                  }}
                  placeholder={
                    isListening
                      ? '🎙️ กำลังฟัง...'
                      : dbActionStatus
                      ? 'กำลังดำเนินการ...'
                      : pendingAttachments.length > 0
                      ? 'พิมพ์คำสั่งสำหรับรูป/ไฟล์ที่แนบ...'
                      : 'พิมพ์คำสั่ง หรือวางรูป (Ctrl+V)...'
                  }
                  className={`flex-1 min-w-0 px-4 py-2.5 rounded-[22px] text-xs md:text-sm leading-snug font-sans border outline-none transition resize-none max-h-[132px] ${
                    isDarkMode
                      ? 'bg-[#1E1F20] border-[#2F3136] text-[#E3E3E3] focus:border-[#A8C7FA]/60 placeholder-[#8E918F]'
                      : 'bg-white border-slate-200 text-slate-900 focus:border-[#1B6EF3] shadow-inner'
                  }`}
                />
                {isLoading ? (
                  <button
                    type="button"
                    onClick={handleStop}
                    className="w-10 h-10 min-w-[40px] rounded-full bg-rose-600 text-white hover:bg-rose-700 transition shadow-md cursor-pointer shrink-0 flex items-center justify-center"
                    title="หยุดประมวลผล"
                  >
                    <Square size={18} className="fill-current" />
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={
                      Boolean(dbActionStatus) ||
                      isProcessingAttachment ||
                      (inputMessage.trim() === '' && pendingAttachments.length === 0)
                    }
                    className={`w-10 h-10 min-w-[40px] rounded-full disabled:opacity-40 transition shadow-md cursor-pointer shrink-0 flex items-center justify-center overflow-visible ${
                      isDarkMode
                        ? 'bg-[#A8C7FA] hover:bg-[#8AB4F8] text-[#0E0E10]'
                        : 'bg-[#1B6EF3] hover:bg-[#0B5ED7] text-white'
                    }`}
                    title="ส่งข้อความ"
                  >
                    <Send size={18} className="ml-0.5" />
                  </button>
                )}
              </form>
            </div>
            </div>
          </div>
        </>
      )}

      {/* 📋 Split-View Equipment Registry Verification Table Modal */}
      <EquipmentVerificationModal
        isOpen={verificationModalState.isOpen}
        initialRows={verificationModalState.rows}
        pageImages={verificationModalState.pageImages}
        isDarkMode={isDarkMode}
        isSaving={isSavingVerifiedImport}
        onClose={() =>
          setVerificationModalState((prev) => ({ ...prev, isOpen: false }))
        }
        onRowsChange={(updatedRows) => {
          setVerificationModalState((prev) => ({ ...prev, rows: updatedRows }));
          if (verificationModalState.messageId) {
            setMessages((prev) =>
              prev.map((msg) =>
                msg.id === verificationModalState.messageId && msg.equipmentVerificationData
                  ? {
                      ...msg,
                      equipmentVerificationData: {
                        ...msg.equipmentVerificationData,
                        rows: updatedRows,
                      },
                    }
                  : msg
              )
            );
          }
        }}
        onConfirmImport={async (selectedRows) => {
          if (!onBulkImportEquipment || selectedRows.length === 0 || isSavingVerifiedImport) return;
          const snap = onCaptureSnapshot?.('ก่อนนำเข้าทะเบียนครุภัณฑ์');
          setIsSavingVerifiedImport(true);
          setDbActionStatus(`กำลังบันทึกครุภัณฑ์ที่เลือก ${selectedRows.length} รายการลงฐานข้อมูล...`);
          try {
            const importRes = await onBulkImportEquipment(selectedRows);
            const roomSummaryParts = Object.entries(importRes.roomCounts || {})
              .map(([rId, cnt]) => `${rId.toUpperCase()} (${cnt})`)
              .join(', ');

            const headerLines: string[] = [
              `✅ บันทึกทะเบียนครุภัณฑ์ลงฐานข้อมูลสำเร็จแล้ว (ลำดับที่ ${importRes.minOrder} ถึง ${importRes.maxOrder} จำนวน ${importRes.importedCount} รายการ) ค่ะ ✨🌸`,
            ];
            if (roomSummaryParts) {
              headerLines.push(`📍 กระจายตามห้อง: ${roomSummaryParts}`);
            }

            const markedDetailLines = importRes.markedItems.map((it) => {
              const statusBadge = it.status ? `[${it.status}]` : '';
              const notePart = it.note ? ` — ${it.note}` : '';
              const locPart = it.location ? ` (${it.location})` : '';
              return `• ลำดับ ${it.orderNumber}: **${it.name}** ${statusBadge}${locPart}${notePart}`;
            });

            if (markedDetailLines.length > 0 && markedDetailLines.length <= 5) {
              headerLines.push(`\n📝 รายการที่มีหมายเหตุลายมือ / กากบาท X (${markedDetailLines.length} รายการ):`);
              headerLines.push(...markedDetailLines);
            } else if (markedDetailLines.length > 5) {
              headerLines.push(`📝 พบรายการที่มีหมายเหตุลายมือ / กากบาท X จำนวน ${markedDetailLines.length} รายการ`);
            }

            if (verificationModalState.messageId) {
              setMessages((prev) =>
                prev.map((msg) =>
                  msg.id === verificationModalState.messageId && msg.equipmentVerificationData
                    ? {
                        ...msg,
                        equipmentVerificationData: {
                          ...msg.equipmentVerificationData,
                          applied: true,
                          importedSummary: {
                            importedCount: importRes.importedCount,
                            minOrder: importRes.minOrder,
                            maxOrder: importRes.maxOrder,
                          },
                        },
                      }
                    : msg
                )
              );
            }

            setVerificationModalState((prev) => ({ ...prev, isOpen: false }));

            addMessage(
              'ai',
              headerLines.join('\n'),
              true,
              undefined,
              undefined,
              ['🏥 เปิดดูหน้าครุภัณฑ์', '📋 สรุปส่งเวร (Shift Handover)'],
              {
                undoSnapshot: importRes.importedCount > 0 ? snap : undefined,
                ...(markedDetailLines.length > 5
                  ? {
                      detailTitle: `ดูรายการที่มีหมายเหตุ / กากบาท X (${markedDetailLines.length} รายการ)`,
                      detailLines: markedDetailLines,
                    }
                  : {}),
                actionMeta: {
                  type: 'navigate',
                  label: '🏥 เปิดหน้าครุภัณฑ์ห้องผ่าตัด',
                  view: 'room_check',
                  category: 'equipment',
                },
              }
            );
            speakText(
              `น้องออร่าบันทึกทะเบียนครุภัณฑ์ลำดับที่ ${importRes.minOrder} ถึง ${importRes.maxOrder} ครบ ${importRes.importedCount} รายการลงฐานข้อมูลเรียบร้อยแล้วค่ะ`
            );
          } finally {
            setIsSavingVerifiedImport(false);
            setDbActionStatus(null);
          }
        }}
      />
    </>
  );
};
