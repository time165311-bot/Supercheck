import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { ModernDashboard } from './components/ModernDashboard';
import { BottomBar } from './components/BottomBar';
import { OfficialReportModal, OfficialReportItemRow } from './components/OfficialReportModal';
import { ImageModal } from './components/ImageModal';
import { HaAuditReportModal } from './components/HaAuditReportModal';
import {
  AdminCenterModal,
  WardBackupPayload,
  MasterDataRowEdit,
  MasterDataBulkImportInput,
} from './components/AdminCenterModal';
import { logAuditEvent, archiveDeletedItemToTrash } from './services/auditLogger';
import { BarcodeScannerModal } from './components/BarcodeScannerModal';
import { NotificationModal } from './components/NotificationModal';
import { ProfileModal } from './components/ProfileModal';
import { LoginScreen } from './components/LoginScreen';
import { SettingsModal } from './components/SettingsModal';
import { FloorMap } from './components/FloorMap';
import {
  SwiperInspectionCarousel,
  InspectionSlideItem,
} from './components/SwiperInspectionCarousel';
import { EmergencyChecklistView } from './components/EmergencyChecklistView';
import { DrugInventoryView } from './components/DrugInventoryView';
import { ChannelSelectorModal } from './components/ChannelSelectorModal';
import { PinUnlockModal } from './components/PinUnlockModal';
import { WardMembersPanel } from './components/WardMembersPanel';
import { NetworkStatusBanner } from './components/NetworkStatusBanner';
import { useDataContext } from './context/DataContext';
import { getRealTargetCheckValue, parseExpDateObj } from './utils/itemUtils';
import {
  calculateOverallInventoryStats,
  isValidInventoryItem,
  normalizeEquipmentMap,
} from './utils/inventoryStats';
import { diffDaysFromBangkokToday, formatAnyExpDisplayBE, getBangkokTodayIso } from './utils/dateUtils';
import { getChannelStorageKeys } from './utils/helpers';
import {
  DEFAULT_WARD_ID,
  getCachedUserProfileForUid,
  isDefaultWard,
  makePersonalScopeId,
  resolveWardId,
  saveCachedUserProfileForUid,
} from './utils/wardUtils';
import {
  ALERTS_UPDATED_EVENT,
  DISMISSED_ALERTS_STORAGE_KEY,
  READ_ALERTS_STORAGE_KEY,
  getReadAlertKeys,
  getUnreadExpiryAlerts,
  markAlertsAsRead,
} from './utils/alertUtils';
import { useChannelSync, persistClearedFlags, setLocalClearedFlags } from './hooks/useChannelSync';
import { useAuth } from './hooks/useAuth';
import { useInventoryActions, normalizeCheckResultStatus } from './hooks/useInventoryActions';
import { useScanner } from './hooks/useScanner';
import { useNavigationHistoryRoot, useHistoryLayer } from './hooks/useNavigationHistory';
import { formatWardMemberPresence } from './utils/timeFormat';
export { compressImageToBase64 } from './utils/imageCompressor';

import {
  STORAGE_KEYS,
  getStored,
  setStored,
  getStoredString,
  setStoredString,
  getChannelDbKey,
  getChannelListsKey,
  getChannelChecksKey,
  getChannelWeekDatesKey,
  getBangkokPeriodKeys,
  getStoredCyclePeriods,
  setStoredCyclePeriods,
  addDeletedItemIds,
  removeDeletedItemIds,
  setDeletedItemIds,
  getDeletedItemIds,
  clearRoomEquipmentTombstones,
  clearDrugTombstones,
  makeItemTombstoneTokens,
  getAllExpiryAlerts,
} from './services/storage';
import { sendInspectionToGas, testGasConnection, authorizedFetch, buildReportSyncKey } from './services/api';
import {
  GAS_SCRIPT_V5,
  ROOMS,
  buildStandard22BagListConfig,
  buildStandard44CrashCartListConfig,
  buildDefaultEquipmentMasterMap,
  saveCustomDefaultEquipmentMasterText,
} from './constants/initialData';
import { INITIAL_DRUGS_DATA } from './constants/initialDrugs';
import {
  CheckItemState,
  DrugItem,
  EquipmentItem,
  ExpiryAlertItem,
  ListConfig,
  Role,
  TrashItemRecord,
  User,
  InspectionHistoryRecord,
} from './types';
import {
  X,
  FileText,
  Moon,
  Sun,
  Shield,
  ShieldCheck,
  ExternalLink,
  Plus,
  Check,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Menu,
  AlertTriangle,
  Barcode,
  CheckCircle2,
  Database,
  GitBranch,
  HardDrive,
  Image as ImageIcon,
  Cloud,
  ArrowLeft,
  Bell,
  LogOut,
  Settings,
  Search,
  Users,
  FileSpreadsheet,
  ScanLine,
} from 'lucide-react';

import {
  auth,
  deleteChannelEquipmentItemInFirebase,
  deleteChannelDrugItemInFirebase,
  clearChannelEquipmentInFirebase,
  saveChannelEquipmentItemToFirebase,
  saveChannelBatchEquipmentToFirebase,
  saveChannelDrugItemToFirebase,
  saveChannelBatchDrugsToFirebase,
  saveChannelDataToFirebase,
  saveWardWorkspacePatchToFirebase,
  clearChannelDrugsInFirebase,
  saveWardMemberRole,
  saveInspectionToFirebase,
  deleteInspectionFromFirebase,
  deleteBatchInspectionsFromFirebase,
  markTrashRestoredInFirebase,
  markAuditLogRestoredInFirebase,
  deleteAuditLogInFirebase,
  measureFirestoreUsageClient,
  testCloudConnectivity,
  uploadOptimizedImageToFirebaseStorage,
  resetWardEmergencyBagWithWriteBatch,
  resetWardCrashCartWithWriteBatch,
  resetWardDrugsWithWriteBatch,
  resetWardEquipmentWithWriteBatch,
  subscribeQuotaStatus,
  clearQuotaExceededFlag,
  getQuotaExceededInfo,
  resolveCanonicalUid,
  isAuthorizedMemberSession,
  type FirestoreQuotaStatus,
  type CloudConnectivityResult,
} from './services/firebase';

export default function App() {
  const {
    channels,
    activeChannelId,
    activeChannel,
    setActiveChannelId,
    switchWard,
    pinConfig,
    wardPermissionLocks,
    updatePermissionLocks,
    wardAppRules,
    updateWardAppRules,
    wardSnapshots,
    recordWardSnapshot,
    removeWardMember,
    trashItems,
    markTrashRestoredLocal,
    wardMembers,
    canAccessAdmin,
    personalScopeId,
    addChannel,
    createWardWorkspace,
    updateWardCode,
    removeChannel,
    renameChannel,
    reRenderData,
  } = useDataContext();

  const [isChannelModalOpen, setIsChannelModalOpen] = useState(false);
  const [isAdminCenterOpen, setIsAdminCenterOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [pendingPinAction, setPendingPinAction] = useState<{ label: string; run: () => void } | null>(null);

  const guardWithPin = useCallback(
    (label: string, action: () => void) => {
      if (pinConfig.pinEnabled && !pinConfig.isSessionUnlocked) {
        setPendingPinAction({ label, run: action });
        return;
      }
      action();
    },
    [pinConfig.pinEnabled, pinConfig.isSessionUnlocked]
  );

  const [pendingFocusAlertItem, setPendingFocusAlertItem] = useState<{
    category: 'bag' | 'cart';
    itemKey?: string;
    itemName: string;
    groupName?: string;
    nonce: number;
  } | null>(null);

  // Navigation & Theme (Persisted across reloads/reopens)
  const [currentView, setCurrentView] = useState<
    'home' | 'drug_check' | 'room_check' | 'bag_check' | 'cart_check' | 'eq_overview'
  >(() => {
    try {
      const saved = sessionStorage.getItem('anesthesia_active_view');
      if (
        saved === 'home' ||
        saved === 'drug_check' ||
        saved === 'room_check' ||
        saved === 'bag_check' ||
        saved === 'cart_check' ||
        saved === 'eq_overview'
      ) {
        return saved;
      }
    } catch {}
    return 'home';
  });

  // Remember Active Selected Category ('bag' by default or last inspected)
  const CATEGORY_INDEX_MAP: Record<'medicine' | 'equipment' | 'bag' | 'cart', number> = {
    medicine: 0,
    equipment: 1,
    bag: 2,
    cart: 3,
  };
  const [activeCategory, setActiveCategory] = useState<'medicine' | 'equipment' | 'bag' | 'cart'>(() => {
    try {
      const saved = sessionStorage.getItem('anesthesia_active_category');
      if (saved === 'medicine' || saved === 'equipment' || saved === 'bag' || saved === 'cart') {
        return saved;
      }
    } catch {}
    return 'bag';
  });

  const [activeCategoryIndex, setActiveCategoryIndex] = useState<number>(() => {
    try {
      const savedCat = sessionStorage.getItem('anesthesia_active_category');
      if (savedCat === 'medicine' || savedCat === 'equipment' || savedCat === 'bag' || savedCat === 'cart') {
        return CATEGORY_INDEX_MAP[savedCat];
      }
      const savedIdx = sessionStorage.getItem('anesthesia_active_category_index');
      if (savedIdx !== null) {
        const parsed = Number(savedIdx);
        if (Number.isInteger(parsed) && parsed >= 0 && parsed < 4) return parsed;
      }
    } catch {}
    return 2;
  });

  const setCategoryAndIndex = useCallback(
    (cat: 'medicine' | 'equipment' | 'bag' | 'cart', idx?: number) => {
      setActiveCategory(cat);
      setActiveCategoryIndex(typeof idx === 'number' && idx >= 0 && idx < 4 ? idx : CATEGORY_INDEX_MAP[cat]);
    },
    []
  );

  // Game-style centered floating toast state (auto fade-out 1.8s)
  const [gameToast, setGameToast] = useState<{ id: number; message: string } | null>(null);
  const gameToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const triggerGameToast = useCallback((message: string) => {
    if (gameToastTimerRef.current) {
      clearTimeout(gameToastTimerRef.current);
    }
    const toastId = Date.now();
    setGameToast({ id: toastId, message });
    gameToastTimerRef.current = setTimeout(() => {
      setGameToast((prev) => (prev?.id === toastId ? null : prev));
    }, 1800);
  }, []);

  useEffect(() => {
    return () => {
      if (gameToastTimerRef.current) {
        clearTimeout(gameToastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    try {
      sessionStorage.setItem('anesthesia_active_view', currentView);
    } catch {}
  }, [currentView]);

  useEffect(() => {
    try {
      sessionStorage.setItem('anesthesia_active_category', activeCategory);
      sessionStorage.setItem('anesthesia_active_category_index', String(activeCategoryIndex));
    } catch {}
  }, [activeCategory, activeCategoryIndex]);

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const savedTheme = localStorage.getItem('anesthesia_theme');
      if (savedTheme === 'light' || savedTheme === 'dark') return savedTheme;
    } catch {}
    return (getStoredString(STORAGE_KEYS.THEME, 'dark') as 'light' | 'dark') || 'dark';
  });

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', theme === 'dark');
      document.documentElement.setAttribute('data-theme', theme);
    }
    try {
      localStorage.setItem('anesthesia_theme', theme);
    } catch {}
    setStoredString(STORAGE_KEYS.THEME, theme);
  }, [theme]);

  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [zoomedImgUrl, setZoomedImgUrl] = useState<string | null>(null);
  const [previewImage, setPreviewImage] = useState<{
    url: string;
    label?: string;
    images?: Array<{ url: string; label?: string }>;
    currentIndex?: number;
  } | null>(null);

  // Active Operator Profile (Strictly isolated per Firebase UID; cleared on logout)
  const [currentUser, setCurrentUser] = useState<User>(() => {
    const activeUid = isAuthorizedMemberSession(auth.currentUser)
      ? resolveCanonicalUid(auth.currentUser?.uid) || null
      : null;
    const cachedUser = getCachedUserProfileForUid(activeUid);
    if (cachedUser && activeUid) {
      const resolvedName = (cachedUser.displayName || cachedUser.name || '').trim();
      const resolvedAvatar = cachedUser.avatarUrl ?? cachedUser.avatar ?? null;
      const resolvedSig = cachedUser.signatureDataUrl ?? cachedUser.signature ?? null;
      return {
        ...cachedUser,
        id: activeUid,
        uid: activeUid,
        name: resolvedName,
        displayName: resolvedName,
        position: (cachedUser.position || '').trim() || 'พยาบาลวิสัญญี',
        avatar: resolvedAvatar || undefined,
        avatarUrl: resolvedAvatar,
        signature: resolvedSig || '',
        signatureDataUrl: resolvedSig,
        joinedWards: Array.isArray(cachedUser.joinedWards) ? cachedUser.joinedWards : [],
      };
    }

    return {
      id: 'usr_staff_unauthenticated',
      username: 'staff',
      name: '',
      displayName: '',
      role: 'user',
      position: 'พยาบาลวิสัญญี',
      avatar: undefined,
      avatarUrl: null,
      signature: '',
      signatureDataUrl: null,
      joinedWards: [],
      active: true,
      must: false,
      created: new Date().toISOString(),
      last: new Date().toISOString(),
    };
  });

  const {
    firebaseUser,
    firestoreProfile,
    authReady,
    isAuthenticated,
    isAdmin,
    isSuperAdminUnlocked,
    hasAdminAccess,
    superAdminToken,
    adminPasscodeConfigured,
    authLoading,
    authError,
    confirmWorkspaceSetup,
    signInWithGoogle,
    signOut,
    fetchAdminPasscodeStatus,
    setupMasterPasscode,
    verifyMasterPasscode,
    changeMasterPasscode,
    lockSuperAdmin,
  } = useAuth((syncedUser) => {
    const resolvedAvatar = syncedUser.avatarUrl ?? syncedUser.avatar ?? null;
    setCurrentUser({
      ...syncedUser,
      displayName: syncedUser.displayName || syncedUser.name,
      avatar: resolvedAvatar || undefined,
      avatarUrl: resolvedAvatar,
      signature: syncedUser.signatureDataUrl ?? syncedUser.signature ?? '',
      signatureDataUrl: syncedUser.signatureDataUrl ?? syncedUser.signature ?? null,
    });
  });

  const canDelete = hasAdminAccess || canAccessAdmin || !wardPermissionLocks.lockStaffDeleteItems;
  const canEditStructure = hasAdminAccess || canAccessAdmin || !wardPermissionLocks.lockStaffEditStructure;
  const canExportSheets = hasAdminAccess || canAccessAdmin || !wardPermissionLocks.lockGoogleSheetsExport;

  // Listen for real-time user profile updates across components (or reset on logout/UID switch)
  useEffect(() => {
    const handleProfileUpdated = (e: Event) => {
      const detail = (e as CustomEvent<User | null>).detail;
      if (!detail) {
        setCurrentUser({
          id: 'usr_staff_unauthenticated',
          username: 'staff',
          name: '',
          displayName: '',
          role: 'user',
          position: 'พยาบาลวิสัญญี',
          avatar: undefined,
          avatarUrl: null,
          signature: '',
          signatureDataUrl: null,
          joinedWards: [],
          active: true,
          must: false,
          created: new Date().toISOString(),
          last: new Date().toISOString(),
        });
        return;
      }

      setCurrentUser((prev) => {
        const nextName = (detail.displayName || detail.name || prev.name || '').trim();
        const nextAvatar =
          detail.avatarUrl !== undefined
            ? detail.avatarUrl
            : detail.avatar !== undefined
            ? detail.avatar
            : prev.avatarUrl ?? prev.avatar ?? null;
        const nextSig =
          detail.signatureDataUrl !== undefined
            ? detail.signatureDataUrl
            : detail.signature !== undefined
            ? detail.signature
            : prev.signatureDataUrl ?? prev.signature ?? null;
        return {
          ...prev,
          ...detail,
          name: nextName,
          displayName: nextName,
          position: detail.position || prev.position || 'พยาบาลวิสัญญี',
          avatar: nextAvatar || undefined,
          avatarUrl: nextAvatar,
          signature: nextSig || '',
          signatureDataUrl: nextSig,
          joinedWards: Array.isArray(detail.joinedWards) ? detail.joinedWards : prev.joinedWards || [],
        };
      });
    };
    window.addEventListener('user_profile_updated', handleProfileUpdated);
    return () => window.removeEventListener('user_profile_updated', handleProfileUpdated);
  }, []);

  const [allUsers, setAllUsers] = useState<User[]>([]);
  const [apiUrl, setApiUrl] = useState<string>(() => getStoredString(STORAGE_KEYS.API_URL, ''));
  const [sheetUrl, setSheetUrl] = useState<string>(() => getStoredString(STORAGE_KEYS.SHEET_URL, ''));

  // Main Data States
  const [drugs, setDrugs] = useState<DrugItem[]>([]);
  const [equipment, setEquipment] = useState<Record<string, EquipmentItem[]>>({});
  
  const { channelData, updateChannelData } = useDataContext();
  const { lists, globalChecks, emergencyWeekDates } = channelData;
  
  // Helper to update specific parts of channelData (functional updater prevents stale closures in loops)
  const setLists = (newLists: Record<'bag' | 'cart' | string, ListConfig> | ((prev: Record<'bag' | 'cart' | string, ListConfig>) => Record<'bag' | 'cart' | string, ListConfig>)) => {
    updateChannelData((prev) => ({
      lists: typeof newLists === 'function' ? newLists(prev.lists) : newLists,
    }));
  };
  const setGlobalChecks = (newChecks: Record<string, Record<string, CheckItemState>> | ((prev: Record<string, Record<string, CheckItemState>>) => Record<string, Record<string, CheckItemState>>)) => {
    updateChannelData((prev) => ({
      globalChecks: typeof newChecks === 'function' ? newChecks(prev.globalChecks || {}) : newChecks,
    }));
  };
  const setEmergencyWeekDates = (newDates: Record<string, Record<number, string>> | ((prev: Record<string, Record<number, string>>) => Record<string, Record<number, string>>)) => {
    updateChannelData((prev) => ({
      emergencyWeekDates: typeof newDates === 'function' ? newDates(prev.emergencyWeekDates || {}) : newDates,
    }));
  };
  const channelDataRef = useRef(channelData);
  channelDataRef.current = channelData;
  const handleWeekDatesChange = useCallback(
    (category: 'drug' | 'bag' | 'cart', dates: Record<number, string>) => {
      const channelId = resolveWardId(activeChannelId);
      const prevData = channelDataRef.current;
      const nextWeekDates = { ...(prevData.emergencyWeekDates || {}), [category]: dates };
      channelDataRef.current = { ...prevData, emergencyWeekDates: nextWeekDates };
      setStored(getChannelWeekDatesKey(activeChannelId), nextWeekDates);
      if (channelId !== activeChannelId) {
        setStored(getChannelWeekDatesKey(channelId), nextWeekDates);
      }
      if (isDefaultWard(channelId)) {
        setStored(STORAGE_KEYS.EMER_WEEK_DATES, nextWeekDates);
      }
      updateChannelData((prev) => ({
        emergencyWeekDates: { ...(prev.emergencyWeekDates || {}), [category]: dates },
      }));
      // Patch ONLY emergencyWeekDates so we never overwrite concurrent globalChecks updates (e.g. pass_5_weeks)
      void saveWardWorkspacePatchToFirebase(channelId, {
        emergencyWeekDates: nextWeekDates,
      }).catch((err) => {
        console.warn('handleWeekDatesChange cloud sync error:', err);
      });
    },
    [activeChannelId, updateChannelData]
  );

  const [historyRecords, setHistoryRecords] = useState<InspectionHistoryRecord[]>([]);
  const { isLoadingData } = useChannelSync({
    activeChannelId,
    authReady,
    isAuthenticated,
    setSheetUrl,
    setApiUrl,
    setTheme,
    setDrugs,
    setEquipment,
    setLists,
    setHistoryRecords,
  });

  // Modals
  const [isOfficialReportOpen, setIsOfficialReportOpen] = useState(false);
  const [isHaAuditModalOpen, setIsHaAuditModalOpen] = useState(false);
  const [reportInitialWeek, setReportInitialWeek] = useState<number | undefined>(undefined);
  const [reportInitialWeekDates, setReportInitialWeekDates] = useState<Record<number, string> | undefined>(undefined);
  const [reportInitialRoundId, setReportInitialRoundId] = useState<string | undefined>(undefined);

  // Confirmation for Bulk Clear Inventory
  const [pendingClearCategory, setPendingClearCategory] = useState<string | null>(null);
  const [clearCategoryConfirmText, setClearCategoryConfirmText] = useState<string>('');
  const [isClearingCategory, setIsClearingCategory] = useState<boolean>(false);
  const [pendingNewBarcode, setPendingNewBarcode] = useState<{ code: string; nonce: number } | null>(null);

  // Guest Mode Notice Banner & Firestore Quota Fallback Banner
  const [isGuestBannerVisible, setIsGuestBannerVisible] = useState<boolean>(true);
  const [quotaStatus, setQuotaStatus] = useState<FirestoreQuotaStatus>(() => getQuotaExceededInfo());
  useEffect(() => subscribeQuotaStatus(setQuotaStatus), []);
  
  // Firebase Connectivity Test & Drawer Navigation View
  const [drawerView, setDrawerView] = useState<'main' | 'cloud' | 'friends'>('main');
  const [lastSubDrawerView, setLastSubDrawerView] = useState<'cloud' | 'friends'>('friends');
  const [adminCenterInitialTab, setAdminCenterInitialTab] = useState<'master' | 'rules' | 'access' | 'backup'>('master');
  const [isTestingFirebase, setIsTestingFirebase] = useState(false);
  const [firebaseTestResult, setFirebaseTestResult] = useState<CloudConnectivityResult | null>(null);

  interface StorageUsageResponse {
    firebase: {
      usedBytes?: number;
      usedKB?: number;
      usedMB: number;
      totalMB: number;
      percent: number;
      docCount: number;
      error?: string;
    };
    firebaseStorage: {
      usedBytes: number;
      usedKB: number;
      usedMB: number;
      totalMB: number;
      percent: number;
      fileCount: number;
      mode?: 'bucket' | 'inline';
      bucketAvailable?: boolean;
      error?: string;
    };
    github: {
      usedBytes?: number;
      usedKB?: number;
      usedMB: number;
      totalMB: number;
      percent: number;
      repoName: string;
      fetchedAt?: string;
      error?: string;
    };
  }

  const [storageUsage, setStorageUsage] = useState<StorageUsageResponse | null>(null);
  const [isLoadingStorage, setIsLoadingStorage] = useState(false);

  const fetchStorageUsage = useCallback(async () => {
    setIsLoadingStorage(true);
    const STORAGE_QUOTA_MB = 1024;
    try {
      const idToken = firebaseUser ? await firebaseUser.getIdToken().catch(() => '') : '';
      const channelIdsList = channels.map((c) => c.id).filter(Boolean);
      const channelsQuery = channelIdsList.length > 0 ? `&channels=${encodeURIComponent(channelIdsList.join(','))}` : '';

      const apiRes = await authorizedFetch(`/api/system/storage-usage?t=${Date.now()}${channelsQuery}`, {
        method: 'GET',
        cache: 'no-store',
        headers: {
          'Cache-Control': 'no-cache',
          ...(idToken ? { 'x-firebase-token': idToken } : {}),
        },
      }).catch(() => null);

      let serverData: (Omit<StorageUsageResponse, 'firebaseStorage'> & {
        embeddedMedia?: { usedBytes: number; usedKB: number; usedMB: number; fileCount: number };
      }) | null = null;
      if (apiRes && apiRes.ok) {
        serverData = await apiRes.json();
      }

      let firebaseMetric = serverData?.firebase || {
        usedBytes: 0,
        usedKB: 0,
        usedMB: 0,
        totalMB: 1024,
        percent: 0,
        docCount: 0,
        error: 'ไม่สามารถเชื่อมต่อเพื่อดึงข้อมูล Firebase Firestore ได้',
      };

      let embeddedMediaBytes = Number(serverData?.embeddedMedia?.usedBytes || 0);
      let embeddedMediaCount = Number(serverData?.embeddedMedia?.fileCount || 0);

      // Client-side fallback works across Shared Ward Workspaces even without Google sign-in
      if (firebaseMetric.error || (firebaseMetric.docCount === 0 && (firebaseMetric.usedBytes ?? 0) === 0)) {
        const clientStats = await measureFirestoreUsageClient(channelIdsList);
        if (!clientStats.error && clientStats.docCount > 0) {
          const totalBytes = 1024 * 1024 * 1024;
          firebaseMetric = {
            usedBytes: clientStats.usedBytes,
            usedKB: Number((clientStats.usedBytes / 1024).toFixed(2)),
            usedMB: Number((clientStats.usedBytes / (1024 * 1024)).toFixed(4)),
            totalMB: 1024,
            percent: Number(Math.min(100, (clientStats.usedBytes / totalBytes) * 100).toFixed(4)),
            docCount: clientStats.docCount,
          };
          embeddedMediaBytes = clientStats.embeddedMediaBytes;
          embeddedMediaCount = clientStats.embeddedMediaCount;
        }
      }

      const storageTotalBytes = STORAGE_QUOTA_MB * 1024 * 1024;
      const storageUsedBytes = Math.max(0, embeddedMediaBytes);
      const storageFileCount = Math.max(0, embeddedMediaCount);

      const firebaseStorageMetric: StorageUsageResponse['firebaseStorage'] = {
        usedBytes: storageUsedBytes,
        usedKB: Number((storageUsedBytes / 1024).toFixed(2)),
        usedMB: Number((storageUsedBytes / (1024 * 1024)).toFixed(4)),
        totalMB: STORAGE_QUOTA_MB,
        percent: storageUsedBytes > 0
          ? Number(Math.min(100, (storageUsedBytes / storageTotalBytes) * 100).toFixed(4))
          : 0,
        fileCount: storageFileCount,
        mode: 'inline',
        bucketAvailable: false,
      };

      const githubMetric = serverData?.github || {
        usedBytes: 0,
        usedKB: 0,
        usedMB: 0,
        totalMB: 1024,
        percent: 0,
        repoName: 'time165311-bot/checktest',
        error: 'ไม่สามารถดึงข้อมูล GitHub ได้',
      };

      setStorageUsage({
        firebase: firebaseMetric,
        firebaseStorage: firebaseStorageMetric,
        github: githubMetric,
      });
    } catch (err: any) {
      setStorageUsage({
        firebase: {
          usedBytes: 0,
          usedKB: 0,
          usedMB: 0,
          totalMB: 1024,
          percent: 0,
          docCount: 0,
          error: err?.message || 'ไม่สามารถเชื่อมต่อเพื่อดึงข้อมูล Firebase ได้',
        },
        firebaseStorage: {
          usedBytes: 0,
          usedKB: 0,
          usedMB: 0,
          totalMB: STORAGE_QUOTA_MB,
          percent: 0,
          fileCount: 0,
          mode: 'inline',
          bucketAvailable: false,
        },
        github: {
          usedBytes: 0,
          usedKB: 0,
          usedMB: 0,
          totalMB: 1024,
          percent: 0,
          repoName: 'time165311-bot/checktest',
          error: err?.message || 'ไม่สามารถดึงข้อมูล GitHub ได้',
        },
      });
    } finally {
      setIsLoadingStorage(false);
    }
  }, [firebaseUser, channels]);

  const handleTestFirebaseConnection = useCallback(async (): Promise<CloudConnectivityResult> => {
    setIsTestingFirebase(true);
    setFirebaseTestResult(null);
    let result: CloudConnectivityResult = { ok: false, status: 'error', msg: '' };
    try {
      result = await testCloudConnectivity(activeChannelId);
      await fetchStorageUsage();
    } catch (error: any) {
      result = {
        ok: false,
        status: 'error',
        msg: `เกิดข้อผิดพลาด: ${error?.message || 'ไม่สามารถติดต่อ Firebase ได้'}`,
      };
    } finally {
      setFirebaseTestResult(result);
      setIsTestingFirebase(false);
    }
    return result;
  }, [activeChannelId, fetchStorageUsage]);

  useEffect(() => {
    if (isDrawerOpen && drawerView === 'cloud') {
      void fetchStorageUsage();
    }
  }, [isDrawerOpen, drawerView, fetchStorageUsage]);

  const [drawerNowMs, setDrawerNowMs] = useState<number>(() => Date.now());
  useEffect(() => {
    if (!isDrawerOpen) return;
    setDrawerNowMs(Date.now());
    const timer = window.setInterval(() => {
      setDrawerNowMs(Date.now());
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [isDrawerOpen]);

  const activePresenceUid =
    currentUser?.uid || resolveCanonicalUid(firebaseUser?.uid || auth.currentUser?.uid) || null;
  const wardOnlineCount = useMemo(() => {
    if (!wardMembers || wardMembers.length === 0) {
      return activePresenceUid ? 1 : 0;
    }
    return wardMembers.filter(
      (m) => formatWardMemberPresence(m, activePresenceUid, drawerNowMs).isOnline
    ).length;
  }, [wardMembers, activePresenceUid, drawerNowMs]);

  const [isNotificationOpen, setIsNotificationOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isRoomDrawerOpen, setIsRoomDrawerOpen] = useState(false);

  // Scroll & Mobile History Management Refs
  const lastScrollTopRef = useRef<number>(0);
  const scrollAnchorTopRef = useRef<number>(0);
  const scrollDirectionRef = useRef<'up' | 'down' | null>(null);
  const scrollRafRef = useRef<number | null>(null);
  const scrollStopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearLingeringSubModals = () => {
    setIsRoomDrawerOpen(false);
    setIsDrawerOpen(false);
    setIsProfileOpen(false);
    setIsSettingsOpen(false);
    setIsNotificationOpen(false);
    setIsChannelModalOpen(false);
    setIsAdminCenterOpen(false);
    setIsBarcodeScannerOpen(false);
    setPendingClearCategory(null);
    setPendingPinAction(null);
    setScannedItemResult(null);
    setZoomedImgUrl(null);
    setPreviewImage(null);
  };

  const upsertKnownOperator = useCallback((operatorUser: User) => {
    const cleanName = (operatorUser.name || '').trim().toLowerCase();
    if (!cleanName) return;
    setAllUsers((prev) => {
      const existing = prev.find(
        (u) => u.id === operatorUser.id || u.name.trim().toLowerCase() === cleanName
      );
      const next = existing
        ? prev.map((u) =>
            u.id === existing.id
              ? {
                  ...u,
                  ...operatorUser,
                  id: u.id,
                  role: operatorUser.role === 'admin' ? 'admin' : u.role,
                  last: new Date().toISOString(),
                }
              : u
          )
        : [operatorUser, ...prev];
      return next;
    });
  }, []);

  const handleLogout = useCallback(async () => {
    clearLingeringSubModals();
    setIsOfficialReportOpen(false);
    setIsHaAuditModalOpen(false);
    await signOut();
    const emptyUser: User = {
      id: 'usr_staff_unauthenticated',
      username: 'staff',
      name: '',
      displayName: '',
      role: 'user',
      position: 'พยาบาลวิสัญญี',
      avatar: undefined,
      avatarUrl: null,
      signature: '',
      signatureDataUrl: null,
      joinedWards: [],
      active: true,
      must: false,
      created: new Date().toISOString(),
      last: new Date().toISOString(),
    };
    setCurrentUser(emptyUser);
    setAllUsers([]);
    setCurrentView('home');
    triggerGameToast('ออกจากระบบแล้ว');
  }, [signOut, triggerGameToast]);

  const handleConfirmWorkspace = useCallback(
    async ({
      name,
      position,
      mode,
      wardCode,
    }: {
      name: string;
      position: string;
      mode: 'ward' | 'personal';
      wardCode: string;
    }) => {
      const targetScopeId =
        mode === 'personal'
          ? firebaseUser?.uid
            ? makePersonalScopeId(firebaseUser.uid)
            : resolveWardId(wardCode || DEFAULT_WARD_ID)
          : resolveWardId(wardCode || DEFAULT_WARD_ID) || DEFAULT_WARD_ID;

      if (targetScopeId && targetScopeId !== activeChannelId) {
        await switchWard(targetScopeId, { duplicateFromMaster: mode !== 'personal' });
      }
      const user = confirmWorkspaceSetup({
        name,
        position,
        mode,
        wardCode: targetScopeId,
      });
      if (user) {
        setCurrentUser(user);
        upsertKnownOperator(user);
        setCurrentView('home');
        triggerGameToast(`ยินดีต้อนรับ ${user.name}`);
      }
    },
    [
      activeChannelId,
      confirmWorkspaceSetup,
      firebaseUser?.uid,
      switchWard,
      triggerGameToast,
      upsertKnownOperator,
    ]
  );

  // 🧭 SPA Router & Multi-step History Back Handler
  const changeView = (newView: 'home' | 'drug_check' | 'room_check' | 'bag_check' | 'cart_check' | 'eq_overview') => {
    clearLingeringSubModals();
    setSelectedRoomId(null);
    if (newView !== currentView) {
      setCurrentView(newView);
      setSubViewSearchQuery('');
      lastScrollTopRef.current = 0;
      scrollAnchorTopRef.current = 0;
      scrollDirectionRef.current = null;
      setIsBottomBarVisible(true);
      setIsTopHeaderVisible(true);
      try {
        sessionStorage.setItem(`anesthesia_scroll_${newView}`, '0');
      } catch {}
      requestAnimationFrame(() => {
        window.scrollTo({ top: 0 });
      });
    }
  };

  const handleRoomDrawerOpenChange = (open: boolean) => {
    setIsRoomDrawerOpen(open);
    setIsBottomBarVisible(true);
    setIsTopHeaderVisible(true);
  };

  const handleUiBackToHome = () => {
    clearLingeringSubModals();
    setSelectedRoomId(null);
    setSubViewSearchQuery('');
    setCurrentView('home');
    lastScrollTopRef.current = 0;
    scrollAnchorTopRef.current = 0;
    scrollDirectionRef.current = null;
    setIsBottomBarVisible(true);
    setIsTopHeaderVisible(true);
    requestAnimationFrame(() => {
      window.scrollTo({ top: 0 });
    });
  };

  // Bottom Navigation Bar, Sticky Top Header, and Modal state management
  const [isBottomBarVisible, setIsBottomBarVisible] = useState<boolean>(true);
  const [isTopHeaderVisible, setIsTopHeaderVisible] = useState<boolean>(true);
  const [subViewSearchQuery, setSubViewSearchQuery] = useState<string>('');
  const [subViewFilterHost, setSubViewFilterHost] = useState<HTMLDivElement | null>(null);
  const [subViewActionsHost, setSubViewActionsHost] = useState<HTMLDivElement | null>(null);
  const handleSubViewFilterHostRef = useCallback((el: HTMLDivElement | null) => {
    setSubViewFilterHost(el);
  }, []);
  const handleSubViewActionsHostRef = useCallback((el: HTMLDivElement | null) => {
    setSubViewActionsHost(el);
  }, []);
  const [isKeyboardOpen, setIsKeyboardOpen] = useState<boolean>(false);
  const [isExternalModalOpen, setIsExternalModalOpen] = useState<boolean>(false);
  const contentRef = React.useRef<HTMLDivElement>(null);

  // Restore saved scroll position on reopen/reload
  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        const savedScroll = Number(sessionStorage.getItem(`anesthesia_scroll_${currentView}`) || '0');
        if (savedScroll > 0) {
          window.scrollTo({ top: savedScroll });
          lastScrollTopRef.current = savedScroll;
          scrollAnchorTopRef.current = savedScroll;
        }
      } catch {}
    }, 120);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Native window scroll listener for smooth hide-on-scroll header & bottom bar
  useEffect(() => {
    const handleWindowScroll = () => {
      if (scrollRafRef.current !== null) return;
      scrollRafRef.current = window.requestAnimationFrame(() => {
        scrollRafRef.current = null;
        const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
        const currentTop = Math.max(0, Math.min(window.scrollY || window.pageYOffset || 0, maxScroll));
        const stepDelta = currentTop - lastScrollTopRef.current;
        lastScrollTopRef.current = currentTop;

        const isAtBottomBounce = maxScroll > 40 && currentTop >= maxScroll - 4;

        if (currentTop <= 16) {
          scrollAnchorTopRef.current = currentTop;
          scrollDirectionRef.current = null;
          setIsBottomBarVisible((prev) => (prev ? prev : true));
          setIsTopHeaderVisible((prev) => (prev ? prev : true));
        } else if (!isAtBottomBounce && Math.abs(stepDelta) > 0) {
          const dir: 'up' | 'down' = stepDelta > 0 ? 'down' : 'up';
          if (scrollDirectionRef.current !== dir) {
            scrollDirectionRef.current = dir;
            scrollAnchorTopRef.current = currentTop;
          }

          const cumulativeDelta = currentTop - scrollAnchorTopRef.current;
          const SCROLL_THRESHOLD = 18;

          if (dir === 'down' && cumulativeDelta >= SCROLL_THRESHOLD && currentTop > 32) {
            setIsTopHeaderVisible((prev) => (prev ? false : prev));
            setIsBottomBarVisible((prev) => (prev ? false : prev));
            scrollAnchorTopRef.current = currentTop;
          } else if (dir === 'up' && cumulativeDelta <= -SCROLL_THRESHOLD) {
            setIsBottomBarVisible((prev) => (prev ? prev : true));
            setIsTopHeaderVisible((prev) => (prev ? prev : true));
            scrollAnchorTopRef.current = currentTop;
          }
        }

        if (scrollStopTimerRef.current) {
          clearTimeout(scrollStopTimerRef.current);
        }
        scrollStopTimerRef.current = setTimeout(() => {
          try {
            sessionStorage.setItem(
              `anesthesia_scroll_${currentView}`,
              String(Math.round(window.scrollY || window.pageYOffset || 0))
            );
          } catch {}
        }, 450);
      });
    };

    window.addEventListener('scroll', handleWindowScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleWindowScroll);
      if (scrollRafRef.current !== null) {
        cancelAnimationFrame(scrollRafRef.current);
      }
      if (scrollStopTimerRef.current) {
        clearTimeout(scrollStopTimerRef.current);
      }
    };
  }, [currentView]);

  // Listen for modal state changes from child components
  useEffect(() => {
    const handleModalState = (e: any) => {
      const open = !!e.detail?.open;
      setIsExternalModalOpen(open);
      if (!open) setIsBottomBarVisible(true);
    };
    window.addEventListener('modal_state_change', handleModalState);
    return () => window.removeEventListener('modal_state_change', handleModalState);
  }, []);

  useEffect(() => {
    const handleFocusOut = () => {
      // Force reset keyboard state when input loses focus
      setTimeout(() => {
        const active = document.activeElement;
        if (!active || (active.tagName !== 'INPUT' && active.tagName !== 'TEXTAREA' && active.tagName !== 'SELECT')) {
          setIsKeyboardOpen(false);
        }
      }, 100);
    };

    window.addEventListener('focusout', handleFocusOut);
    return () => window.removeEventListener('focusout', handleFocusOut);
  }, []);

  // Selected Room ID for Room Check (cleared cleanly when drawer closes or leaving view)
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem('anesthesia_selected_room') || null;
    } catch {}
    return null;
  });

  useEffect(() => {
    try {
      if (selectedRoomId) {
        sessionStorage.setItem('anesthesia_selected_room', selectedRoomId);
      } else {
        sessionStorage.removeItem('anesthesia_selected_room');
      }
    } catch {}
  }, [selectedRoomId]);

  // Clean CSS translateY() Bottom Sheet Open/Close + Smooth Swipe-Down-to-Close (Zero React re-renders during drag)
  const [shouldRenderDrawer, setShouldRenderDrawer] = useState<boolean>(false);
  const [isDrawerMounted, setIsDrawerMounted] = useState<boolean>(false);
  const drawerPanelRef = React.useRef<HTMLDivElement>(null);
  const isDraggingDrawerRef = React.useRef<boolean>(false);
  const dragStartYRef = React.useRef<number>(0);
  const dragStartTimeRef = React.useRef<number>(0);
  const dragOffsetRef = React.useRef<number>(0);
  const lastDrawerDragEndRef = React.useRef<number>(0);
  const drawerBodyScrollRef = React.useRef<HTMLDivElement>(null);

  const resetAppDrawerTransform = React.useCallback(() => {
    dragOffsetRef.current = 0;
    if (drawerPanelRef.current) {
      drawerPanelRef.current.style.transition = '';
      drawerPanelRef.current.style.transform = '';
    }
  }, []);

  const applyAppDrawerTransform = React.useCallback((diff: number) => {
    if (drawerPanelRef.current) {
      drawerPanelRef.current.style.transition = 'none';
      drawerPanelRef.current.style.transform = `translate3d(0, ${Math.max(0, Math.round(diff))}px, 0)`;
    }
  }, []);

  useEffect(() => {
    if (isDrawerOpen) {
      resetAppDrawerTransform();
      isDraggingDrawerRef.current = false;
      setShouldRenderDrawer(true);
      let raf2 = 0;
      const raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(() => {
          setIsDrawerMounted(true);
        });
      });
      return () => {
        window.cancelAnimationFrame(raf1);
        if (raf2) window.cancelAnimationFrame(raf2);
      };
    } else {
      setIsDrawerMounted(false);
      isDraggingDrawerRef.current = false;
      const timer = window.setTimeout(() => {
        setShouldRenderDrawer(false);
        resetAppDrawerTransform();
        setDrawerView('main');
      }, 210);
      return () => window.clearTimeout(timer);
    }
  }, [isDrawerOpen, resetAppDrawerTransform]);

  const finishDrawerDrag = React.useCallback((diff: number, elapsedMs: number) => {
    const velocity = diff / Math.max(1, elapsedMs);
    lastDrawerDragEndRef.current = performance.now();
    isDraggingDrawerRef.current = false;
    resetAppDrawerTransform();
    if (diff > 80 || velocity > 0.45) {
      setIsDrawerOpen(false);
    }
  }, [resetAppDrawerTransform]);

  const findScrollableAncestor = React.useCallback((target: EventTarget | null): HTMLElement | null => {
    let el = target as HTMLElement | null;
    const root = drawerPanelRef.current;
    while (el && el !== root) {
      if (el.scrollHeight > el.clientHeight + 2) {
        const oy = window.getComputedStyle(el).overflowY;
        if (oy === 'auto' || oy === 'scroll') return el;
      }
      el = el.parentElement;
    }
    return null;
  }, []);

  const handleTouchStartDrawer = (e: React.TouchEvent) => {
    if ((e.target as HTMLElement)?.closest('button, a, input, select, textarea, label, [role="button"]')) return;
    const scrollable = findScrollableAncestor(e.target);
    if (scrollable && scrollable.scrollTop > 2) {
      return;
    }
    dragStartYRef.current = e.touches[0].clientY;
    dragStartTimeRef.current = performance.now();
    dragOffsetRef.current = 0;
    isDraggingDrawerRef.current = true;
  };

  const handleTouchMoveDrawer = (e: React.TouchEvent) => {
    if (!isDraggingDrawerRef.current) return;
    const rawDiff = e.touches[0].clientY - dragStartYRef.current;
    if (rawDiff <= 0) {
      // User is swiping upward to scroll content down: immediately release drawer drag so native scroll handles it
      if (dragOffsetRef.current <= 0) {
        isDraggingDrawerRef.current = false;
        resetAppDrawerTransform();
        return;
      }
    }
    if (rawDiff < 8 && dragOffsetRef.current === 0) return;
    const diff = rawDiff > 0 ? rawDiff : 0;
    dragOffsetRef.current = diff;
    applyAppDrawerTransform(diff);
  };

  const handleTouchEndDrawer = () => {
    if (!isDraggingDrawerRef.current) return;
    finishDrawerDrag(dragOffsetRef.current, performance.now() - dragStartTimeRef.current);
  };

  // Mouse Drag Gesture Handler for PC / Responsive Preview
  const handleMouseDownDrawer = (e: React.MouseEvent) => {
    if (typeof window !== 'undefined' && window.innerWidth >= 768) return;
    if ((e.target as HTMLElement)?.closest('button, a, input, select, textarea, label, [role="button"]')) return;
    const scrollable = findScrollableAncestor(e.target);
    if (scrollable && scrollable.scrollTop > 2) return;
    dragStartYRef.current = e.clientY;
    dragStartTimeRef.current = performance.now();
    dragOffsetRef.current = 0;
    isDraggingDrawerRef.current = true;
    const onWindowMouseMove = (moveEvt: MouseEvent) => {
      if (!isDraggingDrawerRef.current) return;
      const rawDiff = moveEvt.clientY - dragStartYRef.current;
      if (rawDiff <= 0 && dragOffsetRef.current <= 0) {
        isDraggingDrawerRef.current = false;
        resetAppDrawerTransform();
        return;
      }
      if (rawDiff < 8 && dragOffsetRef.current === 0) return;
      const diff = rawDiff > 0 ? rawDiff : 0;
      dragOffsetRef.current = diff;
      applyAppDrawerTransform(diff);
    };
    const onWindowMouseUp = () => {
      window.removeEventListener('mousemove', onWindowMouseMove);
      window.removeEventListener('mouseup', onWindowMouseUp);
      if (!isDraggingDrawerRef.current) return;
      finishDrawerDrag(dragOffsetRef.current, performance.now() - dragStartTimeRef.current);
    };
    window.addEventListener('mousemove', onWindowMouseMove);
    window.addEventListener('mouseup', onWindowMouseUp);
  };

  // Toggle Theme
  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const checkAuditBufferRef = useRef<{
    timer: ReturnType<typeof setTimeout> | null;
    events: Array<{
      categoryOrRoomId: string;
      itemKey: string;
      itemName: string;
      oldVal: string;
      newVal: string;
      week?: number;
    }>;
  }>({ timer: null, events: [] });

  useEffect(() => {
    return () => {
      if (checkAuditBufferRef.current.timer) {
        clearTimeout(checkAuditBufferRef.current.timer);
      }
    };
  }, []);

  const queueCheckAudit = useCallback(
    (entry: {
      categoryOrRoomId: string;
      itemKey: string;
      itemName: string;
      oldVal: string;
      newVal: string;
      week?: number;
    }) => {
      const buf = checkAuditBufferRef.current;
      buf.events.push(entry);
      if (buf.timer) return;
      buf.timer = setTimeout(() => {
        const batch = buf.events.splice(0, buf.events.length);
        buf.timer = null;
        if (batch.length === 0) return;

        if (batch.length === 1) {
          const ev = batch[0];
          const catLabel =
            ev.categoryOrRoomId === 'bag'
              ? 'กระเป๋าฉุกเฉิน'
              : ev.categoryOrRoomId === 'cart'
              ? 'รถฉุกเฉิน'
              : `ครุภัณฑ์ · ${ev.categoryOrRoomId.toUpperCase()}`;
          void logAuditEvent({
            action: 'CHECK',
            targetCollection: ev.categoryOrRoomId,
            targetId: ev.itemKey,
            itemName: ev.itemName || ev.itemKey,
            category: catLabel,
            oldValue: ev.oldVal || 'ยังไม่ตรวจ',
            newValue: ev.newVal || 'ล้างผลตรวจ',
            details: {
              channelId: activeChannelId,
              itemName: ev.itemName,
              week: ev.week,
              result: ev.newVal,
            },
            currentUser,
          });
        } else {
          const cat = batch[0].categoryOrRoomId;
          const catLabel =
            cat === 'bag'
              ? 'กระเป๋าฉุกเฉิน'
              : cat === 'cart'
              ? 'รถฉุกเฉิน'
              : `ครุภัณฑ์ · ${cat.toUpperCase()}`;
          const lastVal = batch[batch.length - 1].newVal || 'ล้างผลตรวจ';
          void logAuditEvent({
            action: 'CHECK',
            targetCollection: cat,
            targetId: `${cat}_batch_${Date.now()}`,
            itemName: `ตรวจเช็กแบบกลุ่ม (${batch.length} รายการ)`,
            category: catLabel,
            oldValue: '-',
            newValue: `${lastVal} (${batch.length} รายการ)`,
            details: {
              channelId: activeChannelId,
              count: batch.length,
              week: batch[0].week,
              result: lastVal,
            },
            currentUser,
          });
        }
      }, 1200);
    },
    [activeChannelId, currentUser]
  );

  const executeDrugsChange = async (nextDrugs: DrugItem[]) => {
    const channelId = resolveWardId(activeChannelId);
    const isMaster = isDefaultWard(channelId);
    const chKeys = getChannelStorageKeys(channelId);

    const nextIdSet = new Set(nextDrugs.map((d) => d.id));
    const prevIdSet = new Set(drugs.map((d) => d.id));
    const prevById = new Map(drugs.map((d) => [d.id, d] as const));
    const removedDrugs = drugs.filter((d) => d.id && !nextIdSet.has(d.id));
    const addedDrugs = nextDrugs.filter((d) => d.id && !prevIdSet.has(d.id));
    const updatedDrugs = nextDrugs.filter((d) => {
      if (!d.id) return false;
      const old = prevById.get(d.id);
      if (!old) return false;
      return (
        old.remaining !== d.remaining ||
        (old.expDate || old.exp || '') !== (d.expDate || d.exp || '') ||
        old.name !== d.name ||
        old.minStock !== d.minStock ||
        (old.lotNumber || '') !== (d.lotNumber || '') ||
        old.category !== d.category
      );
    });

    if (removedDrugs.length > 0 && !canDelete) {
      triggerGameToast('ผู้ดูแลระบบล็อกสิทธิ์การลบรายการไว้');
      return;
    }

    if (!canEditStructure) {
      if (addedDrugs.length > 0) {
        triggerGameToast('ผู้ดูแลระบบล็อกสิทธิ์การเพิ่มรายการใหม่ไว้');
        nextDrugs = nextDrugs.filter((d) => prevIdSet.has(d.id));
      }
      nextDrugs = nextDrugs.map((d) => {
        const old = prevById.get(d.id);
        if (!old) return d;
        return {
          ...d,
          name: old.name,
          category: old.category,
          minStock: old.minStock,
          unit: old.unit,
        };
      });
    }

    if (removedDrugs.length > 0) {
      const removedTokens = removedDrugs.flatMap((d) =>
        makeItemTombstoneTokens('drug', d as any, d.id)
      );
      addDeletedItemIds(channelId, removedTokens);
    }
    if (addedDrugs.length > 0 && canEditStructure) {
      const addedTokens = addedDrugs.flatMap((d) =>
        makeItemTombstoneTokens('drug', d as any, d.id)
      );
      removeDeletedItemIds(channelId, addedTokens);
    }
    const persistedTombstones = getDeletedItemIds(channelId);

    setDrugs(nextDrugs);
    setStored(chKeys.DRUGS, nextDrugs);
    if (isMaster) {
      setStored(STORAGE_KEYS.DRUGS, nextDrugs);
    }
    if (removedDrugs.length > 0 || addedDrugs.length > 0) {
      updateChannelData({ deletedItemIds: persistedTombstones });
    }
    try {
      if (removedDrugs.length > 0) {
        await Promise.all(
          removedDrugs.map(async (d) => {
            const tokens = makeItemTombstoneTokens('drug', d as any, d.id);
            const trashId = await archiveDeletedItemToTrash({
              wardId: channelId,
              targetType: 'drug',
              category: 'คลังยา & สารน้ำ',
              groupOrRoomId: d.category,
              itemName: d.name,
              payload: { ...d },
              tombstoneTokens: tokens,
              currentUser,
            });
            await deleteChannelDrugItemInFirebase(channelId, d.id).catch(() => false);
            void logAuditEvent({
              action: 'DELETE',
              targetCollection: 'drugs',
              targetId: d.id,
              itemName: d.name,
              category: 'คลังยา & สารน้ำ',
              oldValue: `คงเหลือ ${d.remaining} ${d.unit || ''} · EXP ${d.expDate || d.exp || '-'}`,
              newValue: 'ถูกลบ (ย้ายไปถังขยะ)',
              trashId: trashId || undefined,
              restorablePayload: trashId ? undefined : { ...d },
              details: { channelId, drugId: d.id, category: d.category },
              currentUser,
            });
          })
        );
      }
      if (nextDrugs.length === 0) {
        await clearChannelDrugsInFirebase(channelId);
        await persistClearedFlags({ drugsCleared: true }, channelId);
      } else {
        // Upload any inline data:image/ drug photos to Firebase Storage before batch-saving to Firestore
        const storageNormalizedDrugs = await Promise.all(
          nextDrugs.map(async (d) => {
            if (typeof d.img === 'string' && d.img.trim().startsWith('data:image/')) {
              const url = await uploadOptimizedImageToFirebaseStorage(d.img, {
                wardId: channelId,
                folder: 'drugs',
                itemId: d.id || d.name,
              });
              if (url && url !== d.img) return { ...d, img: url };
            }
            return d;
          })
        );
        const hasUrlUpdates = storageNormalizedDrugs.some((d, idx) => d.img !== nextDrugs[idx]?.img);
        if (hasUrlUpdates) {
          setDrugs(storageNormalizedDrugs);
          setStored(chKeys.DRUGS, storageNormalizedDrugs);
          if (isMaster) setStored(STORAGE_KEYS.DRUGS, storageNormalizedDrugs);
        }
        await persistClearedFlags({ drugsCleared: false }, channelId);
        await saveChannelBatchDrugsToFirebase(channelId, storageNormalizedDrugs);
      }
      if (removedDrugs.length > 0 || addedDrugs.length > 0) {
        await saveChannelDataToFirebase(channelId, {
          lists,
          globalChecks,
          emergencyWeekDates,
          deletedItemIds: persistedTombstones,
        }).catch(() => {});
      }
    } catch (err) {
      console.warn('Failed to sync drugs to Cloud Firestore:', err);
    }

    addedDrugs.forEach((d) => {
      void logAuditEvent({
        action: 'ADD',
        targetCollection: 'drugs',
        targetId: d.id,
        itemName: d.name,
        category: 'คลังยา & สารน้ำ',
        oldValue: '-',
        newValue: `คงเหลือ ${d.remaining} ${d.unit || ''} · EXP ${d.expDate || d.exp || '-'}`,
        details: { channelId, drugId: d.id, category: d.category },
        currentUser,
      });
    });

    updatedDrugs.forEach((d) => {
      const old = prevById.get(d.id)!;
      void logAuditEvent({
        action: 'UPDATE',
        targetCollection: 'drugs',
        targetId: d.id,
        itemName: d.name,
        category: 'คลังยา & สารน้ำ',
        oldValue: `คงเหลือ ${old.remaining} ${old.unit || ''} · EXP ${old.expDate || old.exp || '-'}`,
        newValue: `คงเหลือ ${d.remaining} ${d.unit || ''} · EXP ${d.expDate || d.exp || '-'}`,
        details: { channelId, drugId: d.id, category: d.category },
        currentUser,
      });
    });

    if (removedDrugs.length === 0 && addedDrugs.length === 0 && updatedDrugs.length === 0) {
      void logAuditEvent({
        action: 'UPDATE',
        targetCollection: 'drugs',
        targetId: channelId,
        itemName: 'รายการคลังยาและสารน้ำ',
        category: 'คลังยา & สารน้ำ',
        oldValue: '-',
        newValue: `ปรับปรุงคลังยา (${nextDrugs.length} รายการ)`,
        details: { count: nextDrugs.length, channelId },
        currentUser,
      });
    }
  };

  const handleDrugsChange = (nextDrugs: DrugItem[]) => {
    guardWithPin('แก้ไข/ปรับปรุงคลังยาและสารน้ำ', () => {
      void executeDrugsChange(nextDrugs);
    });
  };

  // Toggle Item Inspection Result ('ปกติ' | 'ผิดปกติ' | 'ไม่ปกติ' | '')
  const handleToggleCheck = (
    categoryOrRoomId: string,
    itemKey: string,
    result: 'ปกติ' | 'ผิดปกติ' | 'ไม่ปกติ' | '',
    _itemName: string,
    week?: number,
    isMassAction?: boolean,
    customValue?: string
  ) => {
    const isResetToUnchecked = (result as string) === '' || (isMassAction && customValue === '');
    const normalizedResult = isResetToUnchecked ? '' : normalizeCheckResultStatus(result);

    const hasIssueInVal = (v: unknown): boolean => {
      const s = String(v ?? '').trim();
      if (!s) return false;
      return s === '0' || s === '✗' || s.split(',').some((p) => p.trim() === '0' || p.trim() === '✗');
    };
    const matchesStatusVal = (
      raw: string | undefined,
      status: 'ปกติ' | 'ผิดปกติ',
      expectedTarget?: string
    ): boolean => {
      const trimmed = String(raw ?? '').trim();
      if (!trimmed) return false;
      if (status === 'ปกติ') {
        return (expectedTarget !== undefined && trimmed === expectedTarget) || trimmed === '1' || trimmed === '✓';
      }
      return (expectedTarget !== undefined && trimmed === expectedTarget) || trimmed === '0' || trimmed === '✗';
    };

    // Compute old vs next status cleanly outside React state updater so audit logging runs once
    const prevCategory = globalChecks[categoryOrRoomId] || {};
    const prevExisting = prevCategory[itemKey] || { result: '', weekVals: {} };
    let auditNextResult: 'ปกติ' | 'ผิดปกติ' | '' = '';
    if (isResetToUnchecked || (customValue !== undefined && String(customValue).trim() === '')) {
      if (week !== undefined) {
        const remainingPreview = Object.entries(prevExisting.weekVals || {})
          .filter(([wkKey, val]) => Number(wkKey) !== week && val !== undefined && String(val).trim() !== '')
          .map(([, val]) => val);
        auditNextResult =
          remainingPreview.length === 0 ? '' : remainingPreview.some(hasIssueInVal) ? 'ผิดปกติ' : 'ปกติ';
      } else {
        auditNextResult = '';
      }
    } else if (isMassAction) {
      auditNextResult = normalizedResult as 'ปกติ' | 'ผิดปกติ';
    } else if (week !== undefined && customValue === undefined) {
      const prevWeekVal = prevExisting.weekVals?.[week];
      const alreadyMatching = matchesStatusVal(prevWeekVal, normalizedResult as 'ปกติ' | 'ผิดปกติ');
      if (alreadyMatching) {
        const remainingPreview = Object.entries(prevExisting.weekVals || {})
          .filter(([wkKey, val]) => Number(wkKey) !== week && val !== undefined && String(val).trim() !== '')
          .map(([, val]) => val);
        auditNextResult =
          remainingPreview.length === 0 ? '' : remainingPreview.some(hasIssueInVal) ? 'ผิดปกติ' : 'ปกติ';
      } else {
        auditNextResult = normalizedResult as 'ปกติ' | 'ผิดปกติ';
      }
    } else {
      auditNextResult = (prevExisting?.result === normalizedResult ? '' : normalizedResult) as 'ปกติ' | 'ผิดปกติ' | '';
    }

    queueCheckAudit({
      categoryOrRoomId,
      itemKey,
      itemName: _itemName,
      oldVal: prevExisting.result || 'ยังไม่ตรวจ',
      newVal: auditNextResult || 'ล้างผลตรวจ',
      week,
    });

    setGlobalChecks((prev) => {
      const currentCategory = prev[categoryOrRoomId] || {};
      const existing = currentCategory[itemKey] || { result: '', weekVals: {} };

      let nextResult: 'ปกติ' | 'ผิดปกติ' | '';
      if (isResetToUnchecked) {
        nextResult = '';
      } else if (isMassAction) {
        nextResult = normalizedResult as 'ปกติ' | 'ผิดปกติ';
      } else {
        nextResult = (existing?.result === normalizedResult ? '' : normalizedResult) as 'ปกติ' | 'ผิดปกติ' | '';
      }

      const nextWeekVals = { ...(existing.weekVals || {}) };
      if (week !== undefined) {
        if (isResetToUnchecked) {
          delete nextWeekVals[week];
          const remainingVals = Object.values(nextWeekVals).filter(
            (v) => v !== undefined && String(v).trim() !== ''
          );
          if (remainingVals.length === 0) {
            nextResult = '';
          } else {
            nextResult = remainingVals.some(hasIssueInVal) ? 'ผิดปกติ' : 'ปกติ';
          }
        } else if (customValue !== undefined) {
          if (String(customValue).trim() === '') {
            delete nextWeekVals[week];
            const remainingVals = Object.values(nextWeekVals).filter(
              (v) => v !== undefined && String(v).trim() !== ''
            );
            nextResult =
              remainingVals.length === 0 ? '' : remainingVals.some(hasIssueInVal) ? 'ผิดปกติ' : 'ปกติ';
          } else {
            nextWeekVals[week] = customValue;
            const remainingVals = Object.values(nextWeekVals).filter(
              (v) => v !== undefined && String(v).trim() !== ''
            );
            nextResult =
              remainingVals.length === 0 ? '' : remainingVals.some(hasIssueInVal) ? 'ผิดปกติ' : 'ปกติ';
          }
        } else {
          // If no custom value provided, attempt to find the item to get its real target quantity
          let targetVal = normalizedResult === 'ปกติ' ? '1' : '0';

          if (normalizedResult === 'ปกติ') {
            const config = lists[categoryOrRoomId as 'bag' | 'cart'];
            if (config && config.groups) {
              let foundItem: EquipmentItem | undefined;
              Object.entries(config.groups).forEach(([groupName, groupItems]) => {
                if (foundItem) return;
                const match = groupItems.find(
                  (it, idx) =>
                    it.id === itemKey ||
                    `${categoryOrRoomId}_${groupName}_${idx}` === itemKey ||
                    (it.category && `${categoryOrRoomId}_${it.category}_${idx}` === itemKey)
                );
                if (match) foundItem = match;
              });

              if (foundItem) {
                targetVal = getRealTargetCheckValue(foundItem);
              }
            } else if (equipment[categoryOrRoomId]) {
              const match = equipment[categoryOrRoomId].find((it) => it.id === itemKey);
              if (match) targetVal = getRealTargetCheckValue(match);
            }
          }

          if (isMassAction) {
            nextWeekVals[week] = targetVal;
          } else {
            // True toggle logic for single clicks (handles legacy '✓'/'1' and '✗'/'0' equivalence)
            if (matchesStatusVal(existing.weekVals?.[week], normalizedResult as 'ปกติ' | 'ผิดปกติ', targetVal)) {
              delete nextWeekVals[week];
              const remainingVals = Object.values(nextWeekVals).filter(
                (v) => v !== undefined && String(v).trim() !== ''
              );
              nextResult =
                remainingVals.length === 0 ? '' : remainingVals.some(hasIssueInVal) ? 'ผิดปกติ' : 'ปกติ';
            } else {
              nextWeekVals[week] = targetVal;
              const remainingVals = Object.values(nextWeekVals).filter(
                (v) => v !== undefined && String(v).trim() !== ''
              );
              nextResult =
                remainingVals.length === 0 ? '' : remainingVals.some(hasIssueInVal) ? 'ผิดปกติ' : 'ปกติ';
            }
          }
        }
      }

      const updatedItemState: CheckItemState = {
        ...existing,
        result: nextResult,
        weekVals: nextWeekVals,
      };
      if (week === undefined && customValue !== undefined) {
        updatedItemState.val = customValue;
      }
      if (nextResult === '') {
        updatedItemState.val = '';
        updatedItemState.note = '';
      }

      const updatedCategory = {
        ...currentCategory,
        [itemKey]: updatedItemState,
      };

      const updatedGlobal = {
        ...prev,
        [categoryOrRoomId]: updatedCategory,
      };

      setStored(getChannelChecksKey(activeChannelId), updatedGlobal);
      return updatedGlobal;
    });
  };

  // Atomic Clear All Checks for a specific week in Emergency Bag or Crash Cart
  const handleClearEmergencyWeek = (type: 'bag' | 'cart' | string, week: number) => {
    guardWithPin(`ล้างผลตรวจสัปดาห์ที่ ${week}`, () => {
      setGlobalChecks((prev) => {
        const currentCategory = prev[type] || {};
        const clearedCategory: Record<string, CheckItemState> = {};

        Object.entries(currentCategory).forEach(([key, state]) => {
          if (!state) return;
          const nextWeekVals = { ...(state.weekVals || {}) };
          delete nextWeekVals[week];

          const remainingVals = Object.values(nextWeekVals).filter(
            (v) => v !== undefined && String(v).trim() !== ''
          );
          const nextResult: 'ปกติ' | 'ผิดปกติ' | '' =
            remainingVals.length === 0
              ? ''
              : remainingVals.some((v) => v === '0' || v === '✗')
              ? 'ผิดปกติ'
              : 'ปกติ';

          clearedCategory[key] = {
            ...state,
            result: nextResult,
            weekVals: nextWeekVals,
            ...(nextResult === '' ? { val: '', note: '' } : {}),
          };
        });

        const updatedGlobal = {
          ...prev,
          [type]: clearedCategory,
        };

        setStored(getChannelChecksKey(activeChannelId), updatedGlobal);
        return updatedGlobal;
      });
    });
  };
  // Atomic Instant Pass All Checks for a specific week in 0.05 seconds (Batch Update)
  const handlePassAllEmergencyWeek = (
    type: 'bag' | 'cart' | 'drug' | string,
    week: number,
    itemTargets: Array<{ itemKey: string; passVal: string }>
  ) => {
    setGlobalChecks((prev) => {
      const currentCategory = prev[type] || {};
      const updatedCategory: Record<string, CheckItemState> = { ...currentCategory };

      itemTargets.forEach(({ itemKey, passVal }) => {
        const existing = updatedCategory[itemKey] || { result: '', weekVals: {} };
        const nextWeekVals = { ...(existing.weekVals || {}), [week]: passVal || '1' };
        updatedCategory[itemKey] = {
          ...existing,
          result: 'ปกติ',
          weekVals: nextWeekVals,
        };
      });

      const updatedGlobal = {
        ...prev,
        [type]: updatedCategory,
      };

      setStored(getChannelChecksKey(activeChannelId), updatedGlobal);
      return updatedGlobal;
    });
  };

  // Pass All Equipment Checks in All Rooms for Current Month/Round
  const handlePassAllEquipmentThisRound = useCallback(() => {
    const channelId = resolveWardId(activeChannelId);
    const activeRooms = ROOMS.filter((r) => r.m);
    let totalPassed = 0;

    setGlobalChecks((prev) => {
      const updatedGlobal: Record<string, Record<string, CheckItemState>> = { ...prev };
      activeRooms.forEach((r) => {
        const roomItems = (equipment[r.id] || []).filter((it) => isValidInventoryItem(it));
        if (roomItems.length === 0) return;
        const nextRoomChecks: Record<string, CheckItemState> = { ...(updatedGlobal[r.id] || {}) };
        roomItems.forEach((it, idx) => {
          const itemKey = it.id || `${r.id}_${idx}`;
          const existing = nextRoomChecks[itemKey] || { result: '', weekVals: {} };
          nextRoomChecks[itemKey] = {
            ...existing,
            result: 'ปกติ',
            val: '1',
          };
          totalPassed++;
        });
        updatedGlobal[r.id] = nextRoomChecks;
      });
      setStored(getChannelChecksKey(channelId), updatedGlobal);
      return updatedGlobal;
    });

    if (totalPassed > 0) {
      void logAuditEvent({
        action: 'APPROVE',
        targetCollection: 'equipment',
        targetId: channelId,
        itemName: `ตรวจผ่านครุภัณฑ์ทั้งหมด (${totalPassed} รายการ)`,
        category: 'ครุภัณฑ์ห้องผ่าตัด',
        oldValue: '-',
        newValue: 'ปกติทั้งหมด (รอบเดือนนี้)',
        details: { channelId, totalPassed },
        currentUser,
      });
      triggerGameToast(`ตรวจผ่านครุภัณฑ์ทั้งหมด ${totalPassed} รายการในรอบนี้แล้ว`);
    } else {
      triggerGameToast('ไม่พบรายการครุภัณฑ์สำหรับตรวจผ่าน');
    }
  }, [activeChannelId, currentUser, equipment, setGlobalChecks, triggerGameToast]);

  // Clear All Equipment Check Results (Keeping Equipment Master Items Intact)
  const handleClearAllEquipmentChecks = useCallback(() => {
    guardWithPin('ล้างค่าการตรวจครุภัณฑ์ทั้งหมด', () => {
      const channelId = resolveWardId(activeChannelId);
      let payloadToPersist: {
        lists: Record<string, ListConfig>;
        globalChecks: Record<string, Record<string, CheckItemState>>;
        emergencyWeekDates: Record<string, Record<number, string>>;
        deletedItemIds: string[];
      } | null = null;

      setGlobalChecks((prev) => {
        const nextChecks: Record<string, Record<string, CheckItemState>> = {};
        if (prev.bag) nextChecks.bag = prev.bag;
        if (prev.cart) nextChecks.cart = prev.cart;
        if (prev.drug) nextChecks.drug = prev.drug;
        setStored(getChannelChecksKey(channelId), nextChecks);
        const chPrev = channelDataRef.current;
        payloadToPersist = {
          lists: chPrev.lists,
          globalChecks: nextChecks,
          emergencyWeekDates: chPrev.emergencyWeekDates || {},
          deletedItemIds: chPrev.deletedItemIds || [],
        };
        setStored(getChannelDbKey(channelId), payloadToPersist);
        return nextChecks;
      });

      void logAuditEvent({
        action: 'UPDATE',
        targetCollection: 'equipment',
        targetId: channelId,
        itemName: 'ล้างค่าผลการตรวจครุภัณฑ์ทุกห้อง',
        category: 'ครุภัณฑ์ห้องผ่าตัด',
        oldValue: 'ผลการตรวจรอบปัจจุบัน',
        newValue: 'รอตรวจทั้งหมด (คงรายการครุภัณฑ์ไว้)',
        details: { channelId },
        currentUser,
      });

      if (payloadToPersist) {
        void saveChannelDataToFirebase(channelId, payloadToPersist)
          .then((ok) => {
            if (ok) {
              triggerGameToast('ล้างค่าผลการตรวจครุภัณฑ์ทั้งหมดแล้ว');
            } else {
              triggerGameToast('ล้างค่าในเครื่องแล้ว แต่ไม่สามารถซิงค์ขึ้นฐานข้อมูลได้');
            }
          })
          .catch(() => {
            triggerGameToast('ล้างค่าในเครื่องแล้ว แต่ไม่สามารถซิงค์ขึ้นฐานข้อมูลได้');
          });
      } else {
        triggerGameToast('ล้างค่าผลการตรวจครุภัณฑ์ทั้งหมดแล้ว');
      }
    });
  }, [activeChannelId, currentUser, guardWithPin, setGlobalChecks, triggerGameToast]);

  // Inventory actions initialized via useInventoryActions below

  // Update Note for Defective Item (strictly remarks, separate from EXP/PSI)
  const handleUpdateNote = (categoryOrRoomId: string, itemKey: string, note: string) => {
    setGlobalChecks((prev) => {
      const currentCategory = prev[categoryOrRoomId] || {};
      const existing = currentCategory[itemKey] || { result: '', weekVals: {} };

      const updatedItem = { ...existing, note };
      const updatedGlobal = {
        ...prev,
        [categoryOrRoomId]: {
          ...currentCategory,
          [itemKey]: updatedItem,
        },
      };

      setStored(getChannelChecksKey(activeChannelId), updatedGlobal);
      return updatedGlobal;
    });
  };

  // Dedicated EXP update handler (decoupled from note)
  const handleUpdateExp = (categoryOrRoomId: string, itemKey: string, exp: string) => {
    setGlobalChecks((prev) => {
      const currentCategory = prev[categoryOrRoomId] || {};
      const existing = currentCategory[itemKey] || { result: '', weekVals: {} };

      const updatedItem = { ...existing, exp };
      const updatedGlobal = {
        ...prev,
        [categoryOrRoomId]: {
          ...currentCategory,
          [itemKey]: updatedItem,
        },
      };

      setStored(getChannelChecksKey(activeChannelId), updatedGlobal);
      return updatedGlobal;
    });
  };

  // Add New Item to Emergency Bag or Crash Cart Checklist
  const executeAddItem = async (
    type: 'bag' | 'cart' | string,
    newItem: {
      name: string;
      groupName: string;
      spec?: string;
      qty?: string;
      exp?: string;
      img?: string;
      checkType?: 'single' | 'sub_items';
      subItems?: string[];
      subItemQuantities?: number[];
      subExps?: Array<{ label?: string; exp?: string; qty?: number; hasNoExp?: boolean }>;
      readingUnit?: string;
      readingMin?: number;
      readingCount?: number;
      readingDefault?: string;
    }
  ) => {
    if (!canEditStructure) {
      triggerGameToast('ผู้ดูแลระบบล็อกสิทธิ์การเพิ่ม/แก้ไขโครงสร้างรายการไว้');
      return;
    }
    const channelId = resolveWardId(activeChannelId);
    const isMaster = isDefaultWard(channelId);
    const typeLabel = type === 'bag' ? 'กระเป๋าฉุกเฉิน' : 'รถฉุกเฉิน';
    const itemKey = `${type}_${newItem.groupName}_${Date.now()}`;
    let resolvedImg = newItem.img || '';
    if (resolvedImg.trim().startsWith('data:image/')) {
      resolvedImg = await uploadOptimizedImageToFirebaseStorage(resolvedImg, {
        wardId: channelId,
        folder: 'equipment',
        itemId: itemKey,
      });
    }

    const itemObject: EquipmentItem = {
      id: itemKey,
      name: newItem.name,
      no: '1',
      code: `NEW-${Math.floor(1000 + Math.random() * 9000)}`,
      spec: newItem.spec || '',
      qty: newItem.qty || '1',
      location: newItem.groupName,
      category: newItem.groupName,
      exp: newItem.exp || '',
      img: resolvedImg,
      type,
      ...(newItem.checkType ? { checkType: newItem.checkType } : {}),
      ...(newItem.subItems && newItem.subItems.length > 0 ? { subItems: newItem.subItems } : {}),
      ...(newItem.subItemQuantities && newItem.subItemQuantities.length > 0 ? { subItemQuantities: newItem.subItemQuantities } : {}),
      ...(newItem.subExps && newItem.subExps.length > 0 ? { subExps: newItem.subExps } : {}),
      ...(newItem.readingUnit ? { readingUnit: newItem.readingUnit } : {}),
      ...(newItem.readingMin !== undefined && newItem.readingMin !== null ? { readingMin: newItem.readingMin } : {}),
      ...(newItem.readingCount !== undefined && newItem.readingCount !== null ? { readingCount: newItem.readingCount } : {}),
      ...(newItem.readingDefault !== undefined && newItem.readingDefault !== null ? { readingDefault: newItem.readingDefault } : {}),
    };

    const persistedTombstones = removeDeletedItemIds(
      channelId,
      makeItemTombstoneTokens(type, itemObject, itemKey)
    );

    const saved = await saveChannelEquipmentItemToFirebase(channelId, itemObject).catch(() => null);
    const persistedItem = saved || itemObject;
    const clearPatch =
      type === 'bag' ? { bagCleared: false } : { cartCleared: false };
    persistClearedFlags(clearPatch, channelId).catch(() => {});

    void logAuditEvent({
      action: 'ADD',
      targetCollection: type,
      targetId: persistedItem.id || itemKey,
      itemName: newItem.name,
      category: `${typeLabel} · ${newItem.groupName}`,
      oldValue: '-',
      newValue: `จำนวน ${newItem.qty || '1'} · EXP ${newItem.exp || '-'}`,
      details: { channelId, name: newItem.name, location: newItem.groupName, qty: newItem.qty },
      currentUser,
    });

    updateChannelData((prev) => {
      const currentList = prev.lists[type] || {
        title: typeLabel,
        groups: {},
      };
      const groups = { ...(currentList.groups || {}) };
      Object.keys(groups).forEach((g) => {
        groups[g] = (groups[g] || []).filter((it) => it.id !== persistedItem.id);
      });
      const targetGroup = groups[newItem.groupName] ? [...groups[newItem.groupName]] : [];
      groups[newItem.groupName] = [...targetGroup, persistedItem];

      const updatedLists = { ...prev.lists, [type]: { ...currentList, groups } };
      setStored(getChannelListsKey(channelId), updatedLists);
      if (isMaster) setStored(STORAGE_KEYS.CUSTOM_LISTS, updatedLists);
      const nextPayload = {
        lists: updatedLists,
        globalChecks: prev.globalChecks || {},
        emergencyWeekDates: prev.emergencyWeekDates || {},
        deletedItemIds: persistedTombstones,
      };
      setStored(getChannelDbKey(channelId), nextPayload);
      saveChannelDataToFirebase(channelId, nextPayload).catch(() => {});
      return { lists: updatedLists, deletedItemIds: persistedTombstones };
    });
  };

  const handleAddItem = (
    type: 'bag' | 'cart' | string,
    newItem: {
      name: string;
      groupName: string;
      spec?: string;
      qty?: string;
      exp?: string;
      img?: string;
      checkType?: 'single' | 'sub_items';
      subItems?: string[];
      subItemQuantities?: number[];
      subExps?: Array<{ label?: string; exp?: string; qty?: number; hasNoExp?: boolean }>;
      readingUnit?: string;
      readingMin?: number;
      readingCount?: number;
      readingDefault?: string;
    }
  ) => {
    if (!canEditStructure) {
      triggerGameToast('ผู้ดูแลระบบล็อกสิทธิ์การเพิ่มรายการไว้');
      return;
    }
    guardWithPin(`เพิ่มรายการ ${newItem.name}`, () => {
      void executeAddItem(type, newItem);
    });
  };

  // Delete Item from Emergency Bag or Crash Cart Checklist (Guaranteed state + localStorage + tombstone + Trash + cloud)
  const executeDeleteItem = async (type: 'bag' | 'cart' | string, itemKey: string) => {
    if (!canDelete) {
      triggerGameToast('ผู้ดูแลระบบล็อกสิทธิ์การลบรายการไว้');
      return;
    }
    const channelId = resolveWardId(activeChannelId);
    const isMaster = isDefaultWard(channelId);
    const typeLabel = type === 'bag' ? 'กระเป๋าฉุกเฉิน' : 'รถฉุกเฉิน';

    let matchedItem: EquipmentItem | undefined;
    let matchedGroup = '';
    const currentListSnapshot = lists[type];
    if (currentListSnapshot?.groups) {
      Object.entries(currentListSnapshot.groups).forEach(([groupName, items]) => {
        if (matchedItem) return;
        const found = (items || []).find((it, idx) => {
          const currentKey = it.id || `${type}_${groupName}_${idx}`;
          const compositeKey = `${type}_${it.category || groupName}_${it.name}`;
          return currentKey === itemKey || it.id === itemKey || compositeKey === itemKey;
        });
        if (found) {
          matchedItem = found;
          matchedGroup = groupName;
        }
      });
    }

    const tombstoneTokens = [
      itemKey,
      ...(matchedItem
        ? makeItemTombstoneTokens(type, { ...matchedItem, category: matchedItem.category || matchedGroup }, itemKey)
        : []),
    ];
    const persistedTombstones = addDeletedItemIds(channelId, tombstoneTokens);

    const trashTargetType: TrashItemRecord['targetType'] =
      type === 'bag' ? 'bag' : 'cart';
    const trashPayload = matchedItem
      ? {
          ...matchedItem,
          type: trashTargetType,
          category: matchedItem.category || matchedGroup,
          location: matchedItem.location || matchedGroup,
        }
      : {
          id: itemKey,
          name: itemKey,
          type: trashTargetType,
          category: matchedGroup,
          location: matchedGroup,
        };

    const trashId = await archiveDeletedItemToTrash({
      wardId: channelId,
      targetType: trashTargetType,
      category: matchedGroup ? `${typeLabel} · ${matchedGroup}` : typeLabel,
      groupOrRoomId: matchedGroup,
      itemName: matchedItem?.name || itemKey,
      payload: trashPayload,
      tombstoneTokens,
      currentUser,
    });

    updateChannelData((prev) => {
      const currentList = prev.lists[type];
      const newGroups: Record<string, EquipmentItem[]> = {};
      if (currentList?.groups) {
        Object.entries(currentList.groups).forEach(([groupName, items]) => {
          newGroups[groupName] = (items || []).filter((it, idx) => {
            const currentKey = it.id || `${type}_${groupName}_${idx}`;
            const compositeKey = `${type}_${it.category || groupName}_${it.name}`;
            return currentKey !== itemKey && it.id !== itemKey && compositeKey !== itemKey;
          });
        });
      }

      const updatedLists = currentList
        ? { ...prev.lists, [type]: { ...currentList, groups: newGroups } }
        : prev.lists;

      const prevChecks = prev.globalChecks || {};
      const categoryChecks = prevChecks[type];
      let updatedGlobal = prevChecks;
      if (categoryChecks) {
        const newCategoryChecks = { ...categoryChecks };
        delete newCategoryChecks[itemKey];
        if (matchedItem?.id) delete newCategoryChecks[matchedItem.id];
        updatedGlobal = { ...prevChecks, [type]: newCategoryChecks };
      }

      setStored(getChannelListsKey(channelId), updatedLists);
      if (isMaster) setStored(STORAGE_KEYS.CUSTOM_LISTS, updatedLists);
      setStored(getChannelChecksKey(channelId), updatedGlobal);

      const nextPayload = {
        lists: updatedLists,
        globalChecks: updatedGlobal,
        emergencyWeekDates: prev.emergencyWeekDates || {},
        deletedItemIds: persistedTombstones,
      };
      setStored(getChannelDbKey(channelId), nextPayload);
      saveChannelDataToFirebase(channelId, nextPayload).catch(() => {});

      return {
        lists: updatedLists,
        globalChecks: updatedGlobal,
        deletedItemIds: persistedTombstones,
      };
    });

    const cloudId = matchedItem?.id || itemKey;
    deleteChannelEquipmentItemInFirebase(channelId, cloudId).catch(() => {});

    void logAuditEvent({
      action: 'DELETE',
      targetCollection: type,
      targetId: cloudId,
      itemName: matchedItem?.name || itemKey,
      category: matchedGroup ? `${typeLabel} · ${matchedGroup}` : typeLabel,
      oldValue: matchedItem
        ? `จำนวน ${matchedItem.unitText || matchedItem.qty || '1'} · EXP ${matchedItem.exp || '-'}`
        : undefined,
      newValue: 'ถูกลบ (ย้ายไปถังขยะ)',
      trashId: trashId || undefined,
      restorablePayload: trashId ? undefined : trashPayload,
      details: { type, name: matchedItem?.name || itemKey, groupName: matchedGroup, channelId },
      currentUser,
    });
    triggerGameToast('ลบรายการเรียบร้อยแล้ว');
  };

  const handleDeleteItem = (type: 'bag' | 'cart' | string, itemKey: string) => {
    if (!canDelete) {
      triggerGameToast('ผู้ดูแลระบบล็อกสิทธิ์การลบรายการไว้');
      return;
    }
    guardWithPin('ลบรายการอุปกรณ์', () => {
      void executeDeleteItem(type, itemKey);
    });
  };

  // Edit Item in Emergency Bag or Crash Cart Checklist (Instant Optimistic Sync to Lists & PDF)
  const executeEditItem = (type: 'bag' | 'cart' | string, updatedItem: EquipmentItem) => {
    const channelId = resolveWardId(activeChannelId);
    const isMaster = isDefaultWard(channelId);
    const typeLabel = type === 'bag' ? 'กระเป๋าฉุกเฉิน' : 'รถฉุกเฉิน';
    const itemId = updatedItem.id || (updatedItem.code ? `${type}_${updatedItem.code}` : `eq_${Date.now()}`);

    // Find existing item snapshot before update for audit diff & structure lock guard
    let prevItem: EquipmentItem | undefined;
    let prevGroup = '';
    const listSnapshot = lists[type];
    if (listSnapshot?.groups) {
      Object.entries(listSnapshot.groups).forEach(([groupName, items]) => {
        if (prevItem) return;
        const found = (items || []).find((it, idx) => {
          const itKey = it.id || `${type}_${groupName}_${idx}`;
          return (
            (it.id && it.id === itemId) ||
            itKey === itemId ||
            (it.code && updatedItem.code && it.code === updatedItem.code) ||
            (it.name === updatedItem.name && (groupName === updatedItem.category || !updatedItem.category))
          );
        });
        if (found) {
          prevItem = found;
          prevGroup = groupName;
        }
      });
    }

    // Enforce structure lock if staff lacks Admin/structure permission (EXP/subExps/img/note remain editable)
    const guardedItem: EquipmentItem =
      !canEditStructure && prevItem
        ? {
            ...updatedItem,
            name: prevItem.name,
            category: prevItem.category || prevGroup,
            location: prevItem.location || prevGroup,
            qty: prevItem.qty,
            unitText: prevItem.unitText,
            spec: prevItem.spec,
            subItems: prevItem.subItems,
            subItemQuantities: prevItem.subItemQuantities,
          }
        : updatedItem;

    const finalItem: EquipmentItem = {
      ...guardedItem,
      id: itemId,
      type,
    };

    void logAuditEvent({
      action: 'UPDATE',
      targetCollection: type,
      targetId: itemId,
      itemName: finalItem.name,
      category: `${typeLabel} · ${finalItem.category || finalItem.location || prevGroup || 'ทั่วไป'}`,
      oldValue: prevItem
        ? `${prevItem.name} · จำนวน ${prevItem.unitText || prevItem.qty || '1'} · EXP ${prevItem.exp || '-'}`
        : '-',
      newValue: `${finalItem.name} · จำนวน ${finalItem.unitText || finalItem.qty || '1'} · EXP ${finalItem.exp || '-'}`,
      details: { channelId, type, groupName: finalItem.category || prevGroup },
      currentUser,
    });

    // 1. Optimistically update local state & channel persistence immediately so PDF and Checklist reflect changes!
    setLists((prev) => {
      const currentList = prev[type];
      if (!currentList || !currentList.groups) return prev;

      const newGroups: Record<string, EquipmentItem[]> = {};
      let itemReplaced = false;

      Object.entries(currentList.groups).forEach(([groupName, items]) => {
        newGroups[groupName] = items.map((it, idx) => {
          const itKey = it.id || `${type}_${groupName}_${idx}`;
          const isMatch =
            (it.id && it.id === finalItem.id) ||
            itKey === finalItem.id ||
            (it.code && finalItem.code && it.code === finalItem.code) ||
            (it.name === finalItem.name && (groupName === finalItem.category || !finalItem.category));

          if (isMatch && !itemReplaced) {
            itemReplaced = true;
            return finalItem;
          }
          return it;
        });
      });

      // If category changed, move item to new group
      const targetCategory = finalItem.category || finalItem.location;
      if (targetCategory) {
        let foundInOldGroup: string | null = null;
        Object.entries(newGroups).forEach(([g, items]) => {
          if (g !== targetCategory && items.some(it => it.id === finalItem.id || (it.code && it.code === finalItem.code))) {
            foundInOldGroup = g;
          }
        });

        if (foundInOldGroup && foundInOldGroup !== targetCategory) {
          newGroups[foundInOldGroup] = newGroups[foundInOldGroup].filter(
            it => it.id !== finalItem.id && (!finalItem.code || it.code !== finalItem.code)
          );
          if (!newGroups[targetCategory]) newGroups[targetCategory] = [];
          newGroups[targetCategory] = [...newGroups[targetCategory], finalItem];
        }
      }

      // Strip any duplicate copies with the same id across all groups before placing finalItem
      const seenIds = new Set<string>();
      Object.keys(newGroups).forEach((g) => {
        newGroups[g] = (newGroups[g] || []).filter((it) => {
          if (!it.id) return true;
          if (seenIds.has(it.id)) return false;
          seenIds.add(it.id);
          return true;
        });
        if (newGroups[g].length === 0) delete newGroups[g];
      });

      const updatedLists = { ...prev, [type]: { ...currentList, groups: newGroups } };
      setStored(getChannelListsKey(channelId), updatedLists);
      if (isMaster) {
        setStored(STORAGE_KEYS.CUSTOM_LISTS, updatedLists);
      }
      return updatedLists;
    });

    // Keep globalChecks[type][itemId].exp in sync without overloading note
    if (finalItem.exp !== undefined) {
      handleUpdateExp(type, itemId, finalItem.exp);
    }

    // 2. Upload any inline data:image/ photo to Firebase Storage first, then persist lightweight URL to Firestore & lists
    void (async () => {
      try {
        let itemToPersist = finalItem;
        if (typeof finalItem.img === 'string' && finalItem.img.trim().startsWith('data:image/')) {
          const storageUrl = await uploadOptimizedImageToFirebaseStorage(finalItem.img, {
            wardId: channelId,
            folder: 'equipment',
            itemId: finalItem.id || itemId,
          });
          if (storageUrl && storageUrl !== finalItem.img) {
            itemToPersist = { ...finalItem, img: storageUrl };
            setLists((prev) => {
              const cur = prev[type];
              if (!cur?.groups) return prev;
              const nextGroups: Record<string, EquipmentItem[]> = {};
              Object.entries(cur.groups).forEach(([g, items]) => {
                nextGroups[g] = (items || []).map((it) =>
                  it.id === itemToPersist.id ? { ...it, img: storageUrl } : it
                );
              });
              const updatedLists = { ...prev, [type]: { ...cur, groups: nextGroups } };
              setStored(getChannelListsKey(channelId), updatedLists);
              if (isMaster) setStored(STORAGE_KEYS.CUSTOM_LISTS, updatedLists);
              return updatedLists;
            });
          }
        }
        await saveChannelEquipmentItemToFirebase(channelId, itemToPersist);
      } catch (err) {
        console.warn('Firebase saveChannelEquipmentItem error:', err);
      }
    })();
  };

  const handleEditItem = (type: 'bag' | 'cart' | string, updatedItem: EquipmentItem) => {
    guardWithPin(`แก้ไขรายการ ${updatedItem.name}`, () => {
      executeEditItem(type, updatedItem);
    });
  };

  // Edit / Add / Move Room Equipment directly from FloorMap OR Drawer
  const executeEditRoomEquipment = (sourceRoomId: string, updatedItem: EquipmentItem) => {
    const channelId = resolveWardId(activeChannelId);
    const isMaster = isDefaultWard(channelId);
    const targetRoomId = updatedItem.roomId || sourceRoomId;
    const itemId = updatedItem.id || `eq_${targetRoomId}_${Date.now()}`;
    const existingList = equipment[sourceRoomId] || equipment[targetRoomId] || [];
    const prevItem = existingList.find(
      (it, idx) =>
        (it.id && it.id === itemId) ||
        `${sourceRoomId}_${idx}` === itemId ||
        `${targetRoomId}_${idx}` === itemId ||
        (it.code && updatedItem.code && it.code === updatedItem.code)
    );
    if (!canEditStructure && !prevItem) {
      triggerGameToast('ผู้ดูแลระบบล็อกสิทธิ์การเพิ่ม/แก้ไขโครงสร้างครุภัณฑ์ไว้');
      return;
    }

    const guardedRoomItem: EquipmentItem =
      !canEditStructure && prevItem
        ? {
            ...updatedItem,
            name: prevItem.name,
            code: prevItem.code,
            assetCode: prevItem.assetCode,
            sap: prevItem.sap,
            sapCode: prevItem.sapCode,
            qty: prevItem.qty,
            unitText: prevItem.unitText,
            spec: prevItem.spec,
            orderNo: prevItem.orderNo,
            orderNumber: prevItem.orderNumber,
            no: prevItem.no,
            roomId: prevItem.roomId || sourceRoomId,
            location: prevItem.location,
            subItems: prevItem.subItems,
            subItemQuantities: prevItem.subItemQuantities,
          }
        : updatedItem;

    const finalItem: EquipmentItem = {
      ...guardedRoomItem,
      id: itemId,
      type: 'room',
      roomId: guardedRoomItem.roomId || targetRoomId,
    };

    const roomLabel = ROOMS.find((r) => r.id === targetRoomId)?.n || targetRoomId.toUpperCase();
    void logAuditEvent({
      action: prevItem ? 'UPDATE' : 'ADD',
      targetCollection: 'equipment',
      targetId: itemId,
      itemName: finalItem.name,
      category: `ครุภัณฑ์ · ${roomLabel}`,
      oldValue: prevItem ? `${prevItem.name} · จำนวน ${prevItem.qty || '1'}` : '-',
      newValue: `${finalItem.name} · จำนวน ${finalItem.qty || '1'}`,
      details: { channelId, sourceRoomId, targetRoomId },
      currentUser,
    });

    setEquipment((prev) => {
      const nextEq: Record<string, EquipmentItem[]> = { ...prev };

      // Remove stale copies sharing finalItem.id across any other room
      Object.keys(nextEq).forEach((rKey) => {
        if (rKey === targetRoomId || !Array.isArray(nextEq[rKey])) return;
        nextEq[rKey] = nextEq[rKey].filter(
          (it, idx) =>
            it.id !== finalItem.id &&
            `${rKey}_${idx}` !== finalItem.id &&
            !(rKey === sourceRoomId && it.code && finalItem.code && it.code === finalItem.code)
        );
      });

      const targetList = Array.isArray(nextEq[targetRoomId]) ? [...nextEq[targetRoomId]] : [];
      let replaced = false;
      const updatedTargetList: EquipmentItem[] = [];
      targetList.forEach((it, idx) => {
        const itKey = it.id || `${targetRoomId}_${idx}`;
        const matches =
          (it.id && it.id === finalItem.id) ||
          itKey === finalItem.id ||
          (it.code && finalItem.code && it.code === finalItem.code);
        if (matches) {
          if (!replaced) {
            replaced = true;
            updatedTargetList.push(finalItem);
          }
          // Any extra duplicate matching the same id/key is dropped
          return;
        }
        updatedTargetList.push(it);
      });
      if (!replaced) {
        updatedTargetList.push(finalItem);
      }

      // Keep target room items sorted cleanly by orderNumber / no
      updatedTargetList.sort((a, b) => {
        const na = parseInt(String(a.orderNumber || a.no || '').replace(/\D/g, ''), 10);
        const nb = parseInt(String(b.orderNumber || b.no || '').replace(/\D/g, ''), 10);
        return (isNaN(na) ? 999999 : na) - (isNaN(nb) ? 999999 : nb);
      });

      nextEq[targetRoomId] = updatedTargetList;
      const chKeys = getChannelStorageKeys(channelId);
      setStored(chKeys.EQ, nextEq);
      if (isMaster) {
        setStored(STORAGE_KEYS.EQ, nextEq);
      }
      return nextEq;
    });

    persistClearedFlags({ equipmentCleared: false }, channelId).catch(() => {});
    void (async () => {
      try {
        let itemToPersist = finalItem;
        if (typeof finalItem.img === 'string' && finalItem.img.trim().startsWith('data:image/')) {
          const storageUrl = await uploadOptimizedImageToFirebaseStorage(finalItem.img, {
            wardId: channelId,
            folder: 'equipment',
            itemId: finalItem.id || itemId,
          });
          if (storageUrl && storageUrl !== finalItem.img) {
            itemToPersist = { ...finalItem, img: storageUrl };
            setEquipment((prev) => {
              const list = Array.isArray(prev[targetRoomId]) ? prev[targetRoomId] : [];
              const nextList = list.map((it) =>
                it.id === itemToPersist.id ? { ...it, img: storageUrl } : it
              );
              const nextEq = { ...prev, [targetRoomId]: nextList };
              const chKeys = getChannelStorageKeys(channelId);
              setStored(chKeys.EQ, nextEq);
              if (isMaster) setStored(STORAGE_KEYS.EQ, nextEq);
              return nextEq;
            });
          }
        }
        await saveChannelEquipmentItemToFirebase(channelId, itemToPersist);
      } catch (err) {
        console.warn('Firebase saveRoomEquipment error:', err);
      }
    })();
  };

  const handleEditRoomEquipment = (sourceRoomId: string, updatedItem: EquipmentItem) => {
    const existingArr = equipment[sourceRoomId] || equipment[updatedItem.roomId || sourceRoomId] || [];
    const existsAlready = Boolean(
      updatedItem.id &&
        existingArr.some(
          (it, idx) => it.id === updatedItem.id || `${sourceRoomId}_${idx}` === updatedItem.id
        )
    );
    if (!canEditStructure && !existsAlready) {
      triggerGameToast('ผู้ดูแลระบบล็อกสิทธิ์การเพิ่มรายการใหม่ไว้');
      return;
    }
    guardWithPin(`แก้ไขครุภัณฑ์ ${updatedItem.name}`, () => {
      executeEditRoomEquipment(sourceRoomId, updatedItem);
    });
  };

  // Explicit single-item "Save to Database" handlers for the 3-dot menu across all 4 categories
  const handleSaveSingleDrugToDb = async (item: DrugItem): Promise<boolean> => {
    const channelId = resolveWardId(activeChannelId);
    try {
      let itemToPersist = item;
      if (typeof item.img === 'string' && item.img.trim().startsWith('data:image/')) {
        const url = await uploadOptimizedImageToFirebaseStorage(item.img, {
          wardId: channelId,
          folder: 'drugs',
          itemId: item.id || item.name,
        });
        if (url && url !== item.img) {
          itemToPersist = { ...item, img: url };
        }
      }
      const ok = await saveChannelDrugItemToFirebase(channelId, itemToPersist);
      await saveChannelDataToFirebase(channelId, {
        lists,
        globalChecks,
        emergencyWeekDates,
        deletedItemIds: getDeletedItemIds(channelId),
      }).catch(() => {});
      if (ok) {
        triggerGameToast(`บันทึก "${item.name}" เข้าฐานข้อมูลแล้ว`);
      } else {
        triggerGameToast(`ไม่สามารถบันทึก "${item.name}" ได้ กรุณาลองใหม่`);
      }
      return Boolean(ok);
    } catch (err) {
      console.warn('handleSaveSingleDrugToDb error:', err);
      triggerGameToast(`เกิดข้อผิดพลาดในการบันทึก "${item.name}"`);
      return false;
    }
  };

  const handleSaveSingleChecklistItemToDb = async (
    type: 'bag' | 'cart',
    item: EquipmentItem
  ): Promise<boolean> => {
    const channelId = resolveWardId(activeChannelId);
    try {
      const itemToPersist: EquipmentItem = {
        ...item,
        id: item.id || `${type}_${Date.now()}`,
        type,
      };
      const saved = await saveChannelEquipmentItemToFirebase(channelId, itemToPersist);
      await saveChannelDataToFirebase(channelId, {
        lists,
        globalChecks,
        emergencyWeekDates,
        deletedItemIds: getDeletedItemIds(channelId),
      }).catch(() => {});
      const ok = Boolean(saved);
      if (ok) {
        triggerGameToast(`บันทึก "${item.name}" เข้าฐานข้อมูลแล้ว`);
      } else {
        triggerGameToast(`ไม่สามารถบันทึก "${item.name}" ได้ กรุณาลองใหม่`);
      }
      return ok;
    } catch (err) {
      console.warn('handleSaveSingleChecklistItemToDb error:', err);
      triggerGameToast(`เกิดข้อผิดพลาดในการบันทึก "${item.name}"`);
      return false;
    }
  };

  const handleSaveSingleEquipmentToDb = async (
    roomId: string,
    item: EquipmentItem
  ): Promise<boolean> => {
    const channelId = resolveWardId(activeChannelId);
    try {
      const itemToPersist: EquipmentItem = {
        ...item,
        id: item.id || `eq_${roomId}_${Date.now()}`,
        roomId: item.roomId || roomId,
        type: 'room',
      };
      const saved = await saveChannelEquipmentItemToFirebase(channelId, itemToPersist);
      await saveChannelDataToFirebase(channelId, {
        lists,
        globalChecks,
        emergencyWeekDates,
        deletedItemIds: getDeletedItemIds(channelId),
      }).catch(() => {});
      const ok = Boolean(saved);
      if (ok) {
        triggerGameToast(`บันทึก "${item.name}" เข้าฐานข้อมูลแล้ว`);
      } else {
        triggerGameToast(`ไม่สามารถบันทึก "${item.name}" ได้ กรุณาลองใหม่`);
      }
      return ok;
    } catch (err) {
      console.warn('handleSaveSingleEquipmentToDb error:', err);
      triggerGameToast(`เกิดข้อผิดพลาดในการบันทึก "${item.name}"`);
      return false;
    }
  };

  // Explicit batch "Save ALL items in category to Database" handlers for the top overflow menus across all 4 categories
  const handleSaveAllDrugsToDb = async (): Promise<boolean> => {
    const channelId = resolveWardId(activeChannelId);
    try {
      const normalizedDrugs: DrugItem[] = [];
      for (const item of drugs) {
        if (typeof item.img === 'string' && item.img.trim().startsWith('data:image/')) {
          const url = await uploadOptimizedImageToFirebaseStorage(item.img, {
            wardId: channelId,
            folder: 'drugs',
            itemId: item.id || item.name,
          }).catch(() => item.img);
          normalizedDrugs.push(url && url !== item.img ? { ...item, img: url } : item);
        } else {
          normalizedDrugs.push(item);
        }
      }
      const batchOk = await saveChannelBatchDrugsToFirebase(channelId, normalizedDrugs);
      const docOk = await saveChannelDataToFirebase(channelId, {
        lists,
        globalChecks,
        emergencyWeekDates,
        deletedItemIds: getDeletedItemIds(channelId),
      }).catch(() => false);
      const ok = Boolean(batchOk && docOk);
      if (ok) {
        triggerGameToast(`บันทึกคลังยาทั้งหมด (${normalizedDrugs.length} รายการ) เข้าฐานข้อมูลแล้ว`);
      } else {
        triggerGameToast('ไม่สามารถบันทึกคลังยาทั้งหมดได้ กรุณาลองใหม่');
      }
      return ok;
    } catch (err) {
      console.warn('handleSaveAllDrugsToDb error:', err);
      triggerGameToast('เกิดข้อผิดพลาดในการบันทึกคลังยาทั้งหมด');
      return false;
    }
  };

  const handleSaveAllChecklistToDb = async (type: 'bag' | 'cart'): Promise<boolean> => {
    const channelId = resolveWardId(activeChannelId);
    const label = type === 'bag' ? 'กระเป๋าฉุกเฉิน' : 'รถฉุกเฉิน';
    try {
      const cfg = lists[type];
      const flatItems: EquipmentItem[] = [];
      if (cfg?.groups) {
        Object.entries(cfg.groups).forEach(([groupName, items]) => {
          (Array.isArray(items) ? items : []).forEach((it, idx) => {
            flatItems.push({
              ...it,
              id: it.id || `${type}_${groupName || 'grp'}_${idx}`,
              type,
              groupName: it.groupName || groupName || '',
            });
          });
        });
      }
      const batchOk =
        flatItems.length > 0
          ? await saveChannelBatchEquipmentToFirebase(channelId, flatItems)
          : true;
      const docOk = await saveChannelDataToFirebase(channelId, {
        lists,
        globalChecks,
        emergencyWeekDates,
        deletedItemIds: getDeletedItemIds(channelId),
      }).catch(() => false);
      const ok = Boolean(batchOk && docOk);
      if (ok) {
        triggerGameToast(`บันทึก${label}ทั้งหมด (${flatItems.length} รายการ) เข้าฐานข้อมูลแล้ว`);
      } else {
        triggerGameToast(`ไม่สามารถบันทึก${label}ทั้งหมดได้ กรุณาลองใหม่`);
      }
      return ok;
    } catch (err) {
      console.warn('handleSaveAllChecklistToDb error:', err);
      triggerGameToast(`เกิดข้อผิดพลาดในการบันทึก${label}ทั้งหมด`);
      return false;
    }
  };

  const handleSaveAllEquipmentToDb = async (): Promise<boolean> => {
    const channelId = resolveWardId(activeChannelId);
    try {
      const flatEq: EquipmentItem[] = [];
      Object.entries(equipment).forEach(([rId, items]) => {
        (items || []).forEach((it, idx) => {
          flatEq.push({
            ...it,
            id: it.id || `eq_${rId}_${idx}`,
            roomId: it.roomId || rId,
            type: 'room',
          });
        });
      });
      const batchOk =
        flatEq.length > 0
          ? await saveChannelBatchEquipmentToFirebase(channelId, flatEq)
          : true;
      const docOk = await saveChannelDataToFirebase(channelId, {
        lists,
        globalChecks,
        emergencyWeekDates,
        deletedItemIds: getDeletedItemIds(channelId),
      }).catch(() => false);
      const ok = Boolean(batchOk && docOk);
      if (ok) {
        triggerGameToast(`บันทึกครุภัณฑ์ทั้งหมด (${flatEq.length} รายการ) เข้าฐานข้อมูลแล้ว`);
      } else {
        triggerGameToast('ไม่สามารถบันทึกครุภัณฑ์ทั้งหมดได้ กรุณาลองใหม่');
      }
      return ok;
    } catch (err) {
      console.warn('handleSaveAllEquipmentToDb error:', err);
      triggerGameToast('เกิดข้อผิดพลาดในการบันทึกครุภัณฑ์ทั้งหมด');
      return false;
    }
  };

  const handleSaveRotatedImage = async (newImageUrl: string) => {
    if (!zoomedImgUrl) return;
    const oldUrl = zoomedImgUrl;
    setZoomedImgUrl(newImageUrl);

    // 1. Check room equipment
    let foundEqItem: EquipmentItem | null = null;
    let foundRoomId: string | null = null;
    Object.entries(equipment).forEach(([rId, items]) => {
      items.forEach((it) => {
        if (it.img === oldUrl) {
          foundEqItem = it;
          foundRoomId = rId;
        }
      });
    });
    if (foundEqItem && foundRoomId) {
      handleEditRoomEquipment(foundRoomId, { ...(foundEqItem as EquipmentItem), img: newImageUrl });
      return;
    }

    // 2. Check lists (bag, cart)
    for (const type of ['bag', 'cart'] as const) {
      const currentList = lists[type];
      if (currentList?.groups) {
        for (const [, items] of Object.entries(currentList.groups)) {
          for (const it of items) {
            if (it.img === oldUrl) {
              handleEditItem(type, { ...it, img: newImageUrl });
              return;
            }
          }
        }
      }
    }

    // 3. Check drugs
    const foundDrug = drugs.find((d) => d.img === oldUrl);
    if (foundDrug) {
      handleDrugsChange(drugs.map((d) => (d.id === foundDrug.id ? { ...d, img: newImageUrl } : d)));
    }
  };

  const executeDeleteRoomEquipment = async (roomId: string, itemKeyOrId: string) => {
    if (!canDelete) {
      triggerGameToast('ผู้ดูแลระบบล็อกสิทธิ์การลบรายการไว้');
      return;
    }
    const channelId = resolveWardId(activeChannelId);
    const isMaster = isDefaultWard(channelId);
    const roomObj = ROOMS.find((r) => r.id === roomId);
    const roomName = roomObj?.n || roomId;

    const currentRoomItems = equipment[roomId] || [];
    const targetItem = currentRoomItems.find((it, idx) => {
      const k1 = it.id || `${roomId}_${idx}`;
      const k2 = `${roomName}|${it.name}|${it.code || ''}`;
      return it.id === itemKeyOrId || k1 === itemKeyOrId || k2 === itemKeyOrId;
    });

    const resolvedFirestoreId = targetItem?.id || (itemKeyOrId.includes('|') ? null : itemKeyOrId);
    const tombstoneTokens = [
      itemKeyOrId,
      ...makeItemTombstoneTokens(roomId, { ...(targetItem || { id: itemKeyOrId, name: itemKeyOrId }), category: roomId }, itemKeyOrId),
    ];
    const persistedTombstones = addDeletedItemIds(channelId, tombstoneTokens);

    const trashPayload = targetItem
      ? { ...targetItem, type: 'room', roomId }
      : { id: resolvedFirestoreId || itemKeyOrId, name: itemKeyOrId, type: 'room', roomId };

    const trashId = await archiveDeletedItemToTrash({
      wardId: channelId,
      targetType: 'room',
      category: `ครุภัณฑ์ · ${roomName}`,
      groupOrRoomId: roomId,
      itemName: targetItem?.name || itemKeyOrId,
      payload: trashPayload,
      tombstoneTokens,
      currentUser,
    });

    setEquipment((prev) => {
      const list = prev[roomId] || [];
      const nextList = list.filter((it, idx) => {
        const k1 = it.id || `${roomId}_${idx}`;
        const k2 = `${roomName}|${it.name}|${it.code || ''}`;
        return it.id !== itemKeyOrId && k1 !== itemKeyOrId && k2 !== itemKeyOrId;
      });
      const nextEq = { ...prev, [roomId]: nextList };
      const chKeys = getChannelStorageKeys(channelId);
      setStored(chKeys.EQ, nextEq);
      if (isMaster) {
        setStored(STORAGE_KEYS.EQ, nextEq);
      }
      return nextEq;
    });

    updateChannelData((prev) => {
      const prevChecks = prev.globalChecks || {};
      const rChecks = prevChecks[roomId];
      let nextGlobal = prevChecks;
      if (rChecks) {
        const nextRChecks = { ...rChecks };
        delete nextRChecks[itemKeyOrId];
        if (targetItem) {
          if (targetItem.id) delete nextRChecks[targetItem.id];
          delete nextRChecks[`${roomName}|${targetItem.name}|${targetItem.code || ''}`];
        }
        nextGlobal = { ...prevChecks, [roomId]: nextRChecks };
        setStored(getChannelChecksKey(channelId), nextGlobal);
      }
      const nextPayload = {
        lists: prev.lists,
        globalChecks: nextGlobal,
        emergencyWeekDates: prev.emergencyWeekDates || {},
        deletedItemIds: persistedTombstones,
      };
      setStored(getChannelDbKey(channelId), nextPayload);
      saveChannelDataToFirebase(channelId, nextPayload).catch(() => {});
      return { globalChecks: nextGlobal, deletedItemIds: persistedTombstones };
    });

    if (resolvedFirestoreId) {
      deleteChannelEquipmentItemInFirebase(channelId, resolvedFirestoreId).catch(() => {});
    }

    void logAuditEvent({
      action: 'DELETE',
      targetCollection: 'equipment',
      targetId: resolvedFirestoreId || itemKeyOrId,
      itemName: targetItem?.name || itemKeyOrId,
      category: `ครุภัณฑ์ · ${roomName}`,
      oldValue: targetItem ? `จำนวน ${targetItem.qty || '1'} · ${targetItem.code || '-'}` : undefined,
      newValue: 'ถูกลบ (ย้ายไปถังขยะ)',
      trashId: trashId || undefined,
      restorablePayload: trashId ? undefined : trashPayload,
      details: { roomId, roomName, name: targetItem?.name, channelId },
      currentUser,
    });
    triggerGameToast('ลบรายการเรียบร้อยแล้ว');
  };

  const handleDeleteRoomEquipment = (roomId: string, itemKeyOrId: string) => {
    if (!canDelete) {
      triggerGameToast('ผู้ดูแลระบบล็อกสิทธิ์การลบรายการไว้');
      return;
    }
    guardWithPin('ลบครุภัณฑ์ประจำห้อง', () => {
      void executeDeleteRoomEquipment(roomId, itemKeyOrId);
    });
  };

  // 🔄 One-Click Restore from Admin Control Center Trash / Audit Log
  const handleRestoreTrashItem = useCallback(
    async (
      trashItem: TrashItemRecord,
      linkedAuditLogId?: string
    ): Promise<{ ok: boolean; message: string }> => {
      const channelId = resolveWardId(trashItem.wardId || activeChannelId);
      const isMaster = isDefaultWard(channelId);
      const chKeys = getChannelStorageKeys(channelId);

      try {
        const tokens =
          Array.isArray(trashItem.tombstoneTokens) && trashItem.tombstoneTokens.length > 0
            ? trashItem.tombstoneTokens
            : makeItemTombstoneTokens(
                trashItem.targetType,
                trashItem.payload || { id: trashItem.id, name: trashItem.itemName },
                trashItem.payload?.id
              );
        const persistedTombstones = removeDeletedItemIds(channelId, tokens);

        let restoredId = String(trashItem.payload?.id || '');
        let cloudSyncWarn = '';

        if (trashItem.targetType === 'drug') {
          const drugData: DrugItem = {
            ...(trashItem.payload as DrugItem),
            id:
              trashItem.payload?.id ||
              `drug_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            name: trashItem.payload?.name || trashItem.itemName,
            category:
              trashItem.payload?.category === 'quarterly' || trashItem.payload?.category === 'adhoc'
                ? trashItem.payload.category
                : 'monthly',
            remaining: Number(trashItem.payload?.remaining ?? 0),
            minStock: Number(trashItem.payload?.minStock ?? 1),
            unit: trashItem.payload?.unit || 'ชิ้น',
          };
          restoredId = drugData.id;

          setDrugs((prev) => {
            const exists = prev.some((d) => d.id === drugData.id);
            const nextDrugs = exists
              ? prev.map((d) => (d.id === drugData.id ? drugData : d))
              : [...prev, drugData];
            setStored(chKeys.DRUGS, nextDrugs);
            if (isMaster) setStored(STORAGE_KEYS.DRUGS, nextDrugs);
            return nextDrugs;
          });

          await persistClearedFlags({ drugsCleared: false }, channelId).catch(() => {});
          const savedDrug = await saveChannelDrugItemToFirebase(channelId, drugData).catch(() => false);
          if (!savedDrug) cloudSyncWarn = 'กู้คืนลงเครื่องแล้ว แต่ซิงค์รายการยาขึ้นคลาวด์ไม่สำเร็จ';
          updateChannelData((prev) => {
            const nextPayload = {
              lists: prev.lists,
              globalChecks: prev.globalChecks || {},
              emergencyWeekDates: prev.emergencyWeekDates || {},
              deletedItemIds: persistedTombstones,
            };
            setStored(getChannelDbKey(channelId), nextPayload);
            saveChannelDataToFirebase(channelId, nextPayload).catch(() => {});
            return { deletedItemIds: persistedTombstones };
          });
        } else if (trashItem.targetType === 'room') {
          const targetRoomId = String(
            trashItem.payload?.roomId || trashItem.groupOrRoomId || 'or1'
          );
          const roomItem: EquipmentItem = {
            ...(trashItem.payload as EquipmentItem),
            id:
              trashItem.payload?.id ||
              `eq_${targetRoomId}_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
            name: trashItem.payload?.name || trashItem.itemName,
            type: 'room',
            roomId: targetRoomId,
          };
          restoredId = roomItem.id || '';

          setEquipment((prev) => {
            const roomList = Array.isArray(prev[targetRoomId]) ? [...prev[targetRoomId]] : [];
            const idx = roomList.findIndex((it) => it.id && it.id === roomItem.id);
            if (idx >= 0) roomList[idx] = roomItem;
            else roomList.push(roomItem);
            const nextEq = { ...prev, [targetRoomId]: roomList };
            setStored(chKeys.EQ, nextEq);
            if (isMaster) setStored(STORAGE_KEYS.EQ, nextEq);
            return nextEq;
          });

          await persistClearedFlags({ equipmentCleared: false }, channelId).catch(() => {});
          const savedRoomEq = await saveChannelEquipmentItemToFirebase(channelId, roomItem).catch(() => null);
          if (!savedRoomEq) cloudSyncWarn = 'กู้คืนลงเครื่องแล้ว แต่ซิงค์ครุภัณฑ์ขึ้นคลาวด์ไม่สำเร็จ';
          updateChannelData((prev) => {
            const nextPayload = {
              lists: prev.lists,
              globalChecks: prev.globalChecks || {},
              emergencyWeekDates: prev.emergencyWeekDates || {},
              deletedItemIds: persistedTombstones,
            };
            setStored(getChannelDbKey(channelId), nextPayload);
            saveChannelDataToFirebase(channelId, nextPayload).catch(() => {});
            return { deletedItemIds: persistedTombstones };
          });
        } else {
          const catType =
            trashItem.targetType === 'bag' || trashItem.targetType === 'cart'
              ? trashItem.targetType
              : 'bag';
          const groupName = String(
            trashItem.groupOrRoomId ||
              trashItem.payload?.category ||
              trashItem.payload?.location ||
              'ทั่วไป'
          );
          const eqItem: EquipmentItem = {
            ...(trashItem.payload as EquipmentItem),
            id:
              trashItem.payload?.id ||
              `${catType}_${groupName}_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
            name: trashItem.payload?.name || trashItem.itemName,
            type: catType,
            category: groupName,
            location: groupName,
          };
          restoredId = eqItem.id || '';

          const clearPatch =
            catType === 'bag' ? { bagCleared: false } : { cartCleared: false };
          await persistClearedFlags(clearPatch, channelId).catch(() => {});
          const savedEq = await saveChannelEquipmentItemToFirebase(channelId, eqItem).catch(() => null);
          if (!savedEq) cloudSyncWarn = 'กู้คืนลงเครื่องแล้ว แต่ซิงค์รายการขึ้นคลาวด์ไม่สำเร็จ';

          updateChannelData((prev) => {
            const defaultTitle = catType === 'bag' ? 'กระเป๋าฉุกเฉิน' : 'รถฉุกเฉิน';
            const currentList = prev.lists[catType] || { title: defaultTitle, groups: {} };
            const groups = { ...(currentList.groups || {}) };
            const existingArr = Array.isArray(groups[groupName]) ? [...groups[groupName]] : [];
            const alreadyIdx = existingArr.findIndex((it) => it.id && it.id === eqItem.id);
            if (alreadyIdx >= 0) existingArr[alreadyIdx] = eqItem;
            else existingArr.push(eqItem);
            groups[groupName] = existingArr;

            const updatedLists = { ...prev.lists, [catType]: { ...currentList, groups } };
            setStored(getChannelListsKey(channelId), updatedLists);
            if (isMaster) setStored(STORAGE_KEYS.CUSTOM_LISTS, updatedLists);

            const nextPayload = {
              lists: updatedLists,
              globalChecks: prev.globalChecks || {},
              emergencyWeekDates: prev.emergencyWeekDates || {},
              deletedItemIds: persistedTombstones,
            };
            setStored(getChannelDbKey(channelId), nextPayload);
            saveChannelDataToFirebase(channelId, nextPayload).catch(() => {});
            return { lists: updatedLists, deletedItemIds: persistedTombstones };
          });
        }

        const operator = currentUser?.name || 'Admin';
        if (trashItem.id) {
          markTrashRestoredLocal(trashItem.id, operator, channelId);
        }
        if (trashItem.id && trashItem.id.startsWith('trash_')) {
          const trashRes = await markTrashRestoredInFirebase(channelId, trashItem.id, operator).catch(() => ({
            ok: false,
          }));
          if (!trashRes.ok && !cloudSyncWarn) {
            cloudSyncWarn = 'กู้คืนรายการกลับเข้าคลังแล้ว (แต่ไม่สามารถอัปเดตสถานะถังขยะบนคลาวด์ได้ชั่วคราว)';
          }
        }
        if (linkedAuditLogId) {
          await markAuditLogRestoredInFirebase(channelId, linkedAuditLogId, operator).catch(() => {});
        }

        void logAuditEvent({
          action: 'RESTORE',
          targetCollection: trashItem.targetType,
          targetId: restoredId || trashItem.id,
          itemName: trashItem.itemName,
          category: trashItem.category || trashItem.targetType,
          oldValue: 'อยู่ในถังขยะ',
          newValue: 'กู้คืนกลับเข้าคลังแล้ว',
          details: { channelId, trashId: trashItem.id, linkedAuditLogId },
          currentUser,
        });

        triggerGameToast(`กู้คืน "${trashItem.itemName}" สำเร็จ`);
        return {
          ok: true,
          message: cloudSyncWarn || `กู้คืน "${trashItem.itemName}" กลับเข้าคลังเรียบร้อยแล้ว`,
        };
      } catch (err: any) {
        return { ok: false, message: err?.message || 'ไม่สามารถกู้คืนรายการได้' };
      }
    },
    [activeChannelId, currentUser, markTrashRestoredLocal, updateChannelData]
  );

  // 📥 Import Validated JSON / Excel Backup from Admin Control Center
  const handleImportBackupJson = useCallback(
    async (payload: WardBackupPayload): Promise<{ ok: boolean; message: string }> => {
      const channelId = resolveWardId(activeChannelId);
      const isMaster = isDefaultWard(channelId);
      const chKeys = getChannelStorageKeys(channelId);

      // Capture recovery snapshot before overwriting ward data
      try {
        const preSnap = {
          id: `snap_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          label: 'ก่อนนำเข้าไฟล์สำรองข้อมูล',
          createdAt: new Date().toISOString(),
          channelId,
          drugs: JSON.parse(JSON.stringify(drugs)),
          equipment: JSON.parse(JSON.stringify(equipment)),
          lists: JSON.parse(JSON.stringify(lists)),
          globalChecks: JSON.parse(JSON.stringify(globalChecks)),
          emergencyWeekDates: JSON.parse(JSON.stringify(emergencyWeekDates)),
        };
        await recordWardSnapshot(preSnap, currentUser?.displayName || currentUser?.name || 'Admin');
      } catch {
        // non-blocking
      }

      try {
        const nextDrugs = Array.isArray(payload.drugs) ? payload.drugs : [];
        const nextEquipment =
          payload.equipment && typeof payload.equipment === 'object' ? payload.equipment : {};
        const nextLists =
          payload.lists && typeof payload.lists === 'object' ? payload.lists : lists;
        const nextChecks =
          payload.globalChecks && typeof payload.globalChecks === 'object'
            ? payload.globalChecks
            : {};
        const nextWeekDates =
          payload.emergencyWeekDates && typeof payload.emergencyWeekDates === 'object'
            ? payload.emergencyWeekDates
            : {};

        setDrugs(nextDrugs);
        setStored(chKeys.DRUGS, nextDrugs);
        if (isMaster) setStored(STORAGE_KEYS.DRUGS, nextDrugs);

        setEquipment(nextEquipment);
        setStored(chKeys.EQ, nextEquipment);
        if (isMaster) setStored(STORAGE_KEYS.EQ, nextEquipment);

        setStored(getChannelListsKey(channelId), nextLists);
        if (isMaster) setStored(STORAGE_KEYS.CUSTOM_LISTS, nextLists);
        setStored(getChannelChecksKey(channelId), nextChecks);
        setStored(getChannelWeekDatesKey(channelId), nextWeekDates);

        const nextDbPayload = {
          lists: nextLists,
          globalChecks: nextChecks,
          emergencyWeekDates: nextWeekDates,
          deletedItemIds: [],
        };
        setStored(getChannelDbKey(channelId), nextDbPayload);
        updateChannelData({
          lists: nextLists,
          globalChecks: nextChecks,
          emergencyWeekDates: nextWeekDates,
          deletedItemIds: [],
        });

        // Push to Firestore and verify every write succeeded
        const drugsOk =
          nextDrugs.length > 0
            ? await saveChannelBatchDrugsToFirebase(channelId, nextDrugs).catch(() => false)
            : await clearChannelDrugsInFirebase(channelId).catch(() => false);

        const flatEq: EquipmentItem[] = [];
        Object.entries(nextEquipment).forEach(([roomId, items]) => {
          (items || []).forEach((it) => {
            flatEq.push({ ...it, type: 'room', roomId });
          });
        });
        (['bag', 'cart'] as const).forEach((cat) => {
          const groups = nextLists?.[cat]?.groups || {};
          Object.entries(groups).forEach(([groupName, items]) => {
            (items || []).forEach((it) => {
              flatEq.push({ ...it, type: cat, category: groupName, location: groupName });
            });
          });
        });

        const eqRoomEmpty = Object.values(nextEquipment).every((arr) => (arr || []).length === 0);
        const eqOk =
          flatEq.length > 0
            ? await saveChannelBatchEquipmentToFirebase(channelId, flatEq).catch(() => false)
            : eqRoomEmpty
            ? await clearChannelEquipmentInFirebase(channelId, 'room').catch(() => false)
            : true;

        const docOk = await saveChannelDataToFirebase(channelId, nextDbPayload).catch(() => false);
        const flagsOk = await persistClearedFlags(
          {
            drugsCleared: nextDrugs.length === 0,
            equipmentCleared: eqRoomEmpty,
            bagCleared: false,
            cartCleared: false,
          },
          channelId
        )
          .then(() => true)
          .catch(() => false);

        const allCloudOk = Boolean(drugsOk && eqOk && docOk && flagsOk);

        void logAuditEvent({
          action: 'RESTORE',
          targetCollection: 'wards',
          targetId: channelId,
          itemName: `กู้คืนไฟล์สำรองข้อมูลทั้งวอร์ด (${channelId})`,
          category: 'สำรองและกู้คืนข้อมูล',
          oldValue: '-',
          newValue: `ยา ${nextDrugs.length} · ครุภัณฑ์ ${flatEq.length} รายการ`,
          details: { channelId, drugs: nextDrugs.length, equipmentItems: flatEq.length, allCloudOk },
          currentUser,
        });

        if (!allCloudOk) {
          triggerGameToast(`นำเข้าในเครื่องสำเร็จ แต่บางส่วนซิงค์ขึ้นฐานข้อมูลไม่สำเร็จ`);
          return {
            ok: false,
            message: `นำเข้าข้อมูลในเครื่องแล้ว (ยา ${nextDrugs.length} รายการ, อุปกรณ์ ${flatEq.length} รายการ) แต่ไม่สามารถบันทึกขึ้นฐานข้อมูลครบทุกส่วน กรุณาลองใหม่`,
          };
        }

        triggerGameToast(`นำเข้าข้อมูลสำรองวอร์ด ${channelId} สำเร็จ`);
        return {
          ok: true,
          message: `นำเข้าข้อมูลสำรองสำเร็จ (ยา ${nextDrugs.length} รายการ, อุปกรณ์ ${flatEq.length} รายการ)`,
        };
      } catch (err: any) {
        return { ok: false, message: err?.message || 'เกิดข้อผิดพลาดในการนำเข้าไฟล์สำรอง' };
      }
    },
    [activeChannelId, currentUser, lists, updateChannelData]
  );

  // 🔄 Atomic Reset Emergency Bag to Standard 22 Items (Firestore writeBatch + Offline Cache Fallback)
  const handleResetBagToStandard22 = useCallback(async (): Promise<{
    ok: boolean;
    error?: string;
    deletedCount?: number;
    writtenCount?: number;
    offlineFallback?: boolean;
  }> => {
    if (!canEditStructure && !hasAdminAccess) {
      triggerGameToast('ผู้ดูแลระบบล็อกสิทธิ์การแก้ไขโครงสร้างรายการไว้');
      return { ok: false, error: 'ผู้ดูแลระบบล็อกสิทธิ์การแก้ไขโครงสร้างรายการไว้' };
    }
    const channelId = resolveWardId(activeChannelId);
    const isMaster = isDefaultWard(channelId);
    const standardBagList = buildStandard22BagListConfig();
    const expectedCount = Object.values(standardBagList.groups || {}).flat().length;

    // Capture recovery snapshot before resetting bag
    try {
      await recordWardSnapshot(
        {
          id: `snap_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          label: 'ก่อนรีเซ็ตกระเป๋าฉุกเฉิน 22 รายการ',
          createdAt: new Date().toISOString(),
          channelId,
          drugs: JSON.parse(JSON.stringify(drugs)),
          equipment: JSON.parse(JSON.stringify(equipment)),
          lists: JSON.parse(JSON.stringify(lists)),
          globalChecks: JSON.parse(JSON.stringify(globalChecks)),
          emergencyWeekDates: JSON.parse(JSON.stringify(emergencyWeekDates)),
        },
        currentUser?.displayName || currentUser?.name || 'Admin'
      );
    } catch {
      // non-blocking
    }

    const res = await resetWardEmergencyBagWithWriteBatch(channelId, standardBagList);
    const isOfflineFallback = !res.ok;

    const cleanedTombstones = res.ok
      ? res.cleanedTombstones
      : getDeletedItemIds(channelId).filter((tok) => {
          const s = String(tok || '').trim();
          if (!s) return false;
          if (
            s.startsWith('sig:bag|') ||
            s.startsWith('name:bag|') ||
            s.startsWith('code:bag|') ||
            s.startsWith('key:bag_') ||
            s.startsWith('id:BAG-') ||
            s.startsWith('id:bag_') ||
            s.startsWith('BAG-') ||
            s.startsWith('bag_')
          ) {
            return false;
          }
          return true;
        });

    if (isOfflineFallback) {
      try {
        localStorage.setItem(`anesthesia_offline_override_ts_${channelId}`, String(Date.now()));
      } catch {}
    }

    setDeletedItemIds(channelId, cleanedTombstones);
    updateChannelData((prev) => {
      const updatedLists = { ...prev.lists, bag: standardBagList };
      const updatedChecks = { ...(prev.globalChecks || {}), bag: {} };
      setStored(getChannelListsKey(channelId), updatedLists);
      if (isMaster) setStored(STORAGE_KEYS.CUSTOM_LISTS, updatedLists);
      setStored(getChannelChecksKey(channelId), updatedChecks);
      setStored(getChannelDbKey(channelId), {
        lists: updatedLists,
        globalChecks: updatedChecks,
        emergencyWeekDates: prev.emergencyWeekDates || {},
        deletedItemIds: cleanedTombstones,
        bagCleared: false,
      });
      return {
        lists: updatedLists,
        globalChecks: updatedChecks,
        deletedItemIds: cleanedTombstones,
        bagCleared: false,
      };
    });

    await persistClearedFlags({ bagCleared: false }, channelId).catch(() => {});
    reRenderData();

    void logAuditEvent({
      action: 'RESTORE',
      targetCollection: 'bag',
      targetId: channelId,
      itemName: 'รีเซ็ตกระเป๋าฉุกเฉินมาตรฐาน 22 รายการ',
      category: 'กระเป๋าฉุกเฉิน',
      oldValue: `ลบรายการเดิม ${res.deletedCount || 0} รายการ`,
      newValue: isOfflineFallback
        ? `บันทึกข้อมูลมาตรฐาน ${expectedCount} รายการลงหน่วยความจำในเครื่อง`
        : `เขียนทับข้อมูลจริง ${res.writtenCount} รายการ`,
      details: {
        channelId,
        deletedCount: res.deletedCount || 0,
        writtenCount: res.writtenCount || expectedCount,
        offlineFallback: isOfflineFallback,
      },
      currentUser,
    });

    triggerGameToast(
      isOfflineFallback
        ? 'รีเซ็ตกระเป๋าฉุกเฉิน 22 รายการลงหน่วยความจำในเครื่องแล้ว'
        : 'รีเซ็ตกระเป๋าฉุกเฉิน 22 รายการตรงตามตารางจริงแล้ว'
    );
    return {
      ok: true,
      deletedCount: res.deletedCount || 0,
      writtenCount: res.writtenCount || expectedCount,
      offlineFallback: isOfflineFallback,
    };
  }, [
    activeChannelId,
    canEditStructure,
    currentUser,
    drugs,
    emergencyWeekDates,
    equipment,
    globalChecks,
    hasAdminAccess,
    lists,
    reRenderData,
    recordWardSnapshot,
    triggerGameToast,
    updateChannelData,
  ]);

  // 🔄 Atomic Reset/Import Crash Cart to Standard 44 Items (Firestore writeBatch + Offline Cache Fallback)
  const handleResetCartToStandard44 = useCallback(async (): Promise<{
    ok: boolean;
    error?: string;
    deletedCount?: number;
    writtenCount?: number;
    offlineFallback?: boolean;
  }> => {
    const currentCartItemsCount = Object.values(lists.cart?.groups || {}).flat().length;
    if (!canEditStructure && !hasAdminAccess && currentCartItemsCount > 0) {
      triggerGameToast('ผู้ดูแลระบบล็อกสิทธิ์การแก้ไขโครงสร้างรายการไว้');
      return { ok: false, error: 'ผู้ดูแลระบบล็อกสิทธิ์การแก้ไขโครงสร้างรายการไว้' };
    }
    const channelId = resolveWardId(activeChannelId);
    const isMaster = isDefaultWard(channelId);
    const standardCartList = buildStandard44CrashCartListConfig();
    const expectedCount = Object.values(standardCartList.groups || {}).flat().length;

    // Capture recovery snapshot before resetting cart
    try {
      await recordWardSnapshot(
        {
          id: `snap_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          label: 'ก่อนโหลดข้อมูลมาตรฐานรถฉุกเฉิน 38 รายการ',
          createdAt: new Date().toISOString(),
          channelId,
          drugs: JSON.parse(JSON.stringify(drugs)),
          equipment: JSON.parse(JSON.stringify(equipment)),
          lists: JSON.parse(JSON.stringify(lists)),
          globalChecks: JSON.parse(JSON.stringify(globalChecks)),
          emergencyWeekDates: JSON.parse(JSON.stringify(emergencyWeekDates)),
        },
        currentUser?.displayName || currentUser?.name || 'Admin'
      );
    } catch {
      // non-blocking
    }

    const res = await resetWardCrashCartWithWriteBatch(channelId, standardCartList);
    const isOfflineFallback = !res.ok;

    const cleanedTombstones = res.ok
      ? res.cleanedTombstones
      : getDeletedItemIds(channelId).filter((tok) => {
          const s = String(tok || '').trim();
          if (!s) return false;
          if (
            s.startsWith('sig:cart|') ||
            s.startsWith('name:cart|') ||
            s.startsWith('code:cart|') ||
            s.startsWith('key:cart_') ||
            s.startsWith('id:CART-') ||
            s.startsWith('id:cart_') ||
            s.startsWith('CART-') ||
            s.startsWith('cart_')
          ) {
            return false;
          }
          return true;
        });

    if (isOfflineFallback) {
      try {
        localStorage.setItem(`anesthesia_offline_override_ts_${channelId}`, String(Date.now()));
      } catch {}
    }

    setDeletedItemIds(channelId, cleanedTombstones);
    updateChannelData((prev) => {
      const updatedLists = { ...prev.lists, cart: standardCartList };
      const updatedChecks = { ...(prev.globalChecks || {}), cart: {} };
      setStored(getChannelListsKey(channelId), updatedLists);
      if (isMaster) setStored(STORAGE_KEYS.CUSTOM_LISTS, updatedLists);
      setStored(getChannelChecksKey(channelId), updatedChecks);
      setStored(getChannelDbKey(channelId), {
        lists: updatedLists,
        globalChecks: updatedChecks,
        emergencyWeekDates: prev.emergencyWeekDates || {},
        deletedItemIds: cleanedTombstones,
        cartCleared: false,
      });
      return {
        lists: updatedLists,
        globalChecks: updatedChecks,
        deletedItemIds: cleanedTombstones,
        cartCleared: false,
      };
    });

    await persistClearedFlags({ cartCleared: false }, channelId).catch(() => {});
    reRenderData();

    void logAuditEvent({
      action: 'RESTORE',
      targetCollection: 'cart',
      targetId: channelId,
      itemName: 'โหลดข้อมูลมาตรฐานรถฉุกเฉิน 38 รายการ',
      category: 'รถฉุกเฉิน',
      oldValue: `ลบรายการเดิม ${res.deletedCount || 0} รายการ`,
      newValue: isOfflineFallback
        ? `บันทึกข้อมูลมาตรฐาน ${expectedCount} รายการลงหน่วยความจำในเครื่อง`
        : `บันทึกข้อมูลมาตรฐาน ${res.writtenCount} รายการ`,
      details: {
        channelId,
        deletedCount: res.deletedCount || 0,
        writtenCount: res.writtenCount || expectedCount,
        offlineFallback: isOfflineFallback,
      },
      currentUser,
    });

    triggerGameToast(
      isOfflineFallback
        ? 'โหลดข้อมูลรถฉุกเฉิน 38 รายการลงหน่วยความจำในเครื่องแล้ว'
        : 'โหลดข้อมูลมาตรฐานรถฉุกเฉิน 38 รายการลงฐานข้อมูลแล้ว'
    );
    return {
      ok: true,
      deletedCount: res.deletedCount || 0,
      writtenCount: res.writtenCount || expectedCount,
      offlineFallback: isOfflineFallback,
    };
  }, [
    activeChannelId,
    canEditStructure,
    currentUser,
    drugs,
    emergencyWeekDates,
    equipment,
    globalChecks,
    hasAdminAccess,
    lists,
    reRenderData,
    recordWardSnapshot,
    triggerGameToast,
    updateChannelData,
  ]);

  // 🔄 Atomic Reset/Import Default Equipment Master (คลินิกงานบริการผู้ป่วยในวิสัญญี) with Offline Cache Fallback
  const handleResetEquipmentToStandard = useCallback(
    async (
      customMasterText?: string
    ): Promise<{
      ok: boolean;
      error?: string;
      deletedCount?: number;
      writtenCount?: number;
      offlineFallback?: boolean;
    }> => {
      const currentEqCount = Object.values(equipment || {}).reduce(
        (sum, arr) => sum + (Array.isArray(arr) ? arr.length : 0),
        0
      );
      if (!canEditStructure && !hasAdminAccess && currentEqCount > 0) {
        triggerGameToast('ผู้ดูแลระบบล็อกสิทธิ์การแก้ไขโครงสร้างครุภัณฑ์ไว้');
        return { ok: false, error: 'ผู้ดูแลระบบล็อกสิทธิ์การแก้ไขโครงสร้างครุภัณฑ์ไว้' };
      }

      if (customMasterText !== undefined && customMasterText.trim()) {
        saveCustomDefaultEquipmentMasterText(customMasterText);
      }

      const channelId = resolveWardId(activeChannelId);
      const isMaster = isDefaultWard(channelId);
      const chKeys = getChannelStorageKeys(channelId);
      const masterEquipmentMap = normalizeEquipmentMap(
        buildDefaultEquipmentMasterMap(customMasterText),
        ROOMS
      );
      const expectedCount = Object.values(masterEquipmentMap).reduce(
        (sum, arr) => sum + (Array.isArray(arr) ? arr.length : 0),
        0
      );

      if (expectedCount === 0) {
        triggerGameToast('ไม่พบรายการครุภัณฑ์ในชุดข้อมูลมาตรฐาน');
        return { ok: false, error: 'ไม่พบรายการครุภัณฑ์ในชุดข้อมูลมาตรฐาน' };
      }

      // Capture recovery snapshot before resetting equipment
      try {
        await recordWardSnapshot(
          {
            id: `snap_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            label: `ก่อนโหลดข้อมูลครุภัณฑ์มาตรฐาน (${expectedCount} รายการ)`,
            createdAt: new Date().toISOString(),
            channelId,
            drugs: JSON.parse(JSON.stringify(drugs)),
            equipment: JSON.parse(JSON.stringify(equipment)),
            lists: JSON.parse(JSON.stringify(lists)),
            globalChecks: JSON.parse(JSON.stringify(globalChecks)),
            emergencyWeekDates: JSON.parse(JSON.stringify(emergencyWeekDates)),
          },
          currentUser?.displayName || currentUser?.name || 'Admin'
        );
      } catch {
        // non-blocking
      }

      const standardItems = Object.entries(masterEquipmentMap).flatMap(([rId, arr]) =>
        (arr || []).map((it) => ({ ...it, roomId: it.roomId || rId }))
      );

      // Clear room-scoped & standard-item tombstones locally BEFORE Firestore sync so listeners never re-filter loaded items
      const preCleanedTombstones = clearRoomEquipmentTombstones(getDeletedItemIds(channelId), {
        standardItems,
      });
      setDeletedItemIds(channelId, preCleanedTombstones);
      setLocalClearedFlags({ equipmentCleared: false, equipmentSeeded: true }, channelId);

      // Temporarily guard local 91 items from any intermediate empty snapshot while writeBatch is in flight
      try {
        localStorage.setItem(`anesthesia_offline_override_ts_${channelId}`, String(Date.now()));
      } catch {}

      setEquipment(masterEquipmentMap);
      setStored(chKeys.EQ, masterEquipmentMap);
      if (isMaster) setStored(STORAGE_KEYS.EQ, masterEquipmentMap);

      const res = await resetWardEquipmentWithWriteBatch(channelId, masterEquipmentMap);
      const isOfflineFallback = !res.ok;

      const cleanedTombstones = res.ok
        ? clearRoomEquipmentTombstones(res.cleanedTombstones, { standardItems })
        : preCleanedTombstones;

      if (isOfflineFallback) {
        console.warn('[handleResetEquipmentToStandard] Firestore write fallback:', res.error);
        try {
          localStorage.setItem(`anesthesia_offline_override_ts_${channelId}`, String(Date.now()));
        } catch {}
      } else {
        try {
          localStorage.removeItem(`anesthesia_offline_override_ts_${channelId}`);
        } catch {}
      }

      setDeletedItemIds(channelId, cleanedTombstones);
      setEquipment(masterEquipmentMap);
      setStored(chKeys.EQ, masterEquipmentMap);
      if (isMaster) setStored(STORAGE_KEYS.EQ, masterEquipmentMap);

      // Use skipRemoteSync: when res.ok is true, resetWardEquipmentWithWriteBatch already committed the ward doc;
      // when res.ok is false, avoid writing a newer remote timestamp that would invalidate offlineOverrideTs!
      updateChannelData(
        (prev) => {
          const nextChecks: Record<string, Record<string, CheckItemState>> = {};
          if (prev.globalChecks?.bag) nextChecks.bag = prev.globalChecks.bag;
          if (prev.globalChecks?.cart) nextChecks.cart = prev.globalChecks.cart;
          setStored(getChannelChecksKey(channelId), nextChecks);
          setStored(getChannelDbKey(channelId), {
            lists: prev.lists,
            globalChecks: nextChecks,
            emergencyWeekDates: prev.emergencyWeekDates || {},
            deletedItemIds: cleanedTombstones,
            bagCleared: prev.bagCleared,
            cartCleared: prev.cartCleared,
            drugsCleared: prev.drugsCleared,
            drugsSeeded: prev.drugsSeeded,
            equipmentCleared: false,
            equipmentSeeded: true,
          });
          return {
            globalChecks: nextChecks,
            deletedItemIds: cleanedTombstones,
            equipmentCleared: false,
            equipmentSeeded: true,
          };
        },
        { skipRemoteSync: true }
      );

      setLocalClearedFlags({ equipmentCleared: false, equipmentSeeded: true }, channelId);
      reRenderData();

      void logAuditEvent({
        action: 'RESTORE',
        targetCollection: 'equipment',
        targetId: channelId,
        itemName: `โหลดข้อมูลครุภัณฑ์มาตรฐาน (${expectedCount} รายการ)`,
        category: 'ครุภัณฑ์ห้องผ่าตัด',
        oldValue: `ลบรายการเดิม ${res.deletedCount || 0} รายการ`,
        newValue: isOfflineFallback
          ? `บันทึกครุภัณฑ์ ${expectedCount} รายการลงหน่วยความจำในเครื่อง`
          : `บันทึกครุภัณฑ์ ${res.writtenCount} รายการ`,
        details: {
          channelId,
          deletedCount: res.deletedCount || 0,
          writtenCount: res.writtenCount || expectedCount,
          offlineFallback: isOfflineFallback,
          ...(res.error ? { fallbackReason: res.error } : {}),
        },
        currentUser,
      });

      triggerGameToast(
        isOfflineFallback
          ? `โหลดครุภัณฑ์มาตรฐาน ${expectedCount} รายการลงหน่วยความจำในเครื่องแล้ว`
          : `โหลดครุภัณฑ์มาตรฐาน ${res.writtenCount || expectedCount} รายการลงฐานข้อมูลแล้ว`
      );
      return {
        ok: true,
        deletedCount: res.deletedCount || 0,
        writtenCount: res.writtenCount || expectedCount,
        offlineFallback: isOfflineFallback,
        ...(isOfflineFallback && res.error ? { error: res.error } : {}),
      };
    },
    [
      activeChannelId,
      canEditStructure,
      currentUser,
      drugs,
      emergencyWeekDates,
      equipment,
      globalChecks,
      hasAdminAccess,
      lists,
      reRenderData,
      recordWardSnapshot,
      triggerGameToast,
      updateChannelData,
    ]
  );

  // 🔄 Atomic Reset/Load Standard Drug Inventory (47 รายการ) with Offline Cache Fallback
  const handleResetDrugsToStandard47 = useCallback(async (): Promise<{
    ok: boolean;
    error?: string;
    deletedCount?: number;
    writtenCount?: number;
    offlineFallback?: boolean;
  }> => {
    if (!canEditStructure && !hasAdminAccess && drugs.length > 0) {
      triggerGameToast('ผู้ดูแลระบบล็อกสิทธิ์การแก้ไขโครงสร้างคลังยาไว้');
      return { ok: false, error: 'ผู้ดูแลระบบล็อกสิทธิ์การแก้ไขโครงสร้างคลังยาไว้' };
    }

    const channelId = resolveWardId(activeChannelId);
    const isMaster = isDefaultWard(channelId);
    const chKeys = getChannelStorageKeys(channelId);
    const standardDrugs: DrugItem[] = INITIAL_DRUGS_DATA.map((d) => ({
      ...d,
      channelId,
    }));

    try {
      await recordWardSnapshot(
        {
          id: `snap_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          label: `ก่อนโหลดข้อมูลคลังยามาตรฐาน (${standardDrugs.length} รายการ)`,
          createdAt: new Date().toISOString(),
          channelId,
          drugs: JSON.parse(JSON.stringify(drugs)),
          equipment: JSON.parse(JSON.stringify(equipment)),
          lists: JSON.parse(JSON.stringify(lists)),
          globalChecks: JSON.parse(JSON.stringify(globalChecks)),
          emergencyWeekDates: JSON.parse(JSON.stringify(emergencyWeekDates)),
        },
        currentUser?.displayName || currentUser?.name || 'Admin'
      );
    } catch {
      // non-blocking
    }

    const preCleanedTombstones = clearDrugTombstones(getDeletedItemIds(channelId), {
      standardItems: standardDrugs,
    });
    setDeletedItemIds(channelId, preCleanedTombstones);
    setLocalClearedFlags({ drugsCleared: false, drugsSeeded: true }, channelId);

    try {
      localStorage.setItem(`anesthesia_offline_override_ts_${channelId}`, String(Date.now()));
    } catch {}

    setDrugs(standardDrugs);
    setStored(chKeys.DRUGS, standardDrugs);
    if (isMaster) setStored(STORAGE_KEYS.DRUGS, standardDrugs);

    const res = await resetWardDrugsWithWriteBatch(channelId, standardDrugs);
    const isOfflineFallback = !res.ok;

    const cleanedTombstones = res.ok
      ? clearDrugTombstones(res.cleanedTombstones, { standardItems: standardDrugs })
      : preCleanedTombstones;

    if (isOfflineFallback) {
      console.warn('[handleResetDrugsToStandard47] Firestore write fallback:', res.error);
      try {
        localStorage.setItem(`anesthesia_offline_override_ts_${channelId}`, String(Date.now()));
      } catch {}
    } else {
      try {
        localStorage.removeItem(`anesthesia_offline_override_ts_${channelId}`);
      } catch {}
    }

    setDeletedItemIds(channelId, cleanedTombstones);
    setDrugs(standardDrugs);
    setStored(chKeys.DRUGS, standardDrugs);
    if (isMaster) setStored(STORAGE_KEYS.DRUGS, standardDrugs);

    updateChannelData(
      (prev) => {
        setStored(getChannelDbKey(channelId), {
          lists: prev.lists,
          globalChecks: prev.globalChecks || {},
          emergencyWeekDates: prev.emergencyWeekDates || {},
          deletedItemIds: cleanedTombstones,
          bagCleared: prev.bagCleared,
          cartCleared: prev.cartCleared,
          drugsCleared: false,
          drugsSeeded: true,
          equipmentCleared: prev.equipmentCleared,
          equipmentSeeded: prev.equipmentSeeded,
        });
        return {
          deletedItemIds: cleanedTombstones,
          drugsCleared: false,
          drugsSeeded: true,
        };
      },
      { skipRemoteSync: true }
    );

    setLocalClearedFlags({ drugsCleared: false, drugsSeeded: true }, channelId);
    reRenderData();

    void logAuditEvent({
      action: 'RESTORE',
      targetCollection: 'drugs',
      targetId: channelId,
      itemName: `โหลดข้อมูลคลังยามาตรฐาน (${standardDrugs.length} รายการ)`,
      category: 'คลังยาและสารน้ำ',
      oldValue: `ลบรายการเดิม ${res.deletedCount || 0} รายการ`,
      newValue: isOfflineFallback
        ? `บันทึกคลังยา ${standardDrugs.length} รายการลงหน่วยความจำในเครื่อง`
        : `บันทึกคลังยา ${res.writtenCount} รายการ`,
      details: {
        channelId,
        deletedCount: res.deletedCount || 0,
        writtenCount: res.writtenCount || standardDrugs.length,
        offlineFallback: isOfflineFallback,
        ...(res.error ? { fallbackReason: res.error } : {}),
      },
      currentUser,
    });

    triggerGameToast(
      isOfflineFallback
        ? `โหลดคลังยามาตรฐาน ${standardDrugs.length} รายการลงหน่วยความจำในเครื่องแล้ว`
        : `โหลดคลังยามาตรฐาน ${res.writtenCount || standardDrugs.length} รายการลงฐานข้อมูลแล้ว`
    );
    return {
      ok: true,
      deletedCount: res.deletedCount || 0,
      writtenCount: res.writtenCount || standardDrugs.length,
      offlineFallback: isOfflineFallback,
      ...(isOfflineFallback && res.error ? { error: res.error } : {}),
    };
  }, [
    activeChannelId,
    canEditStructure,
    currentUser,
    drugs,
    emergencyWeekDates,
    equipment,
    globalChecks,
    hasAdminAccess,
    lists,
    reRenderData,
    recordWardSnapshot,
    setDrugs,
    triggerGameToast,
    updateChannelData,
  ]);

  // Calculate Expiry Alerts (Strict Asia/Bangkok UTC+7 + Buddhist Era normalization + Sub-item subExps)
  const expiryAlerts = useMemo<ExpiryAlertItem[]>(() => {
    return getAllExpiryAlerts(lists, wardAppRules.expiryAlertDays || 90);
  }, [lists, wardAppRules.expiryAlertDays]);

  const [alertSyncTick, setAlertSyncTick] = useState(0);
  useEffect(() => {
    const bump = () => setAlertSyncTick((t) => t + 1);
    const onStorage = (e: StorageEvent) => {
      if (
        !e.key ||
        e.key === DISMISSED_ALERTS_STORAGE_KEY ||
        e.key === READ_ALERTS_STORAGE_KEY
      ) {
        bump();
      }
    };
    window.addEventListener(ALERTS_UPDATED_EVENT, bump);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(ALERTS_UPDATED_EVENT, bump);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const unreadNotificationCount = useMemo(() => {
    void alertSyncTick;
    return getUnreadExpiryAlerts(expiryAlerts).length;
  }, [expiryAlerts, alertSyncTick]);

  const handleMarkAllAsRead = useCallback(() => {
    const prevLen = getReadAlertKeys().length;
    const merged = markAlertsAsRead(expiryAlerts);
    if (merged.length !== prevLen) {
      setAlertSyncTick((t) => t + 1);
    }
  }, [expiryAlerts]);

  useEffect(() => {
    if (isNotificationOpen) {
      const prevLen = getReadAlertKeys().length;
      const merged = markAlertsAsRead(expiryAlerts);
      if (merged.length !== prevLen) {
        setAlertSyncTick((t) => t + 1);
      }
    }
  }, [isNotificationOpen, expiryAlerts]);

  // Overall Statistics Calculation (Unified single source of truth matching ModernDashboard & inner views)
  const overallStats = useMemo(() => {
    const computed = calculateOverallInventoryStats({
      drugs,
      equipment,
      lists,
      globalChecks,
      rooms: ROOMS,
    });
    return {
      grandTotal: computed.grandTotal,
      grandChecked: computed.grandChecked,
      grandNormal: computed.grandNormal,
      grandDefective: computed.grandDefective,
      completionPct: computed.completionPct,
    };
  }, [drugs, equipment, lists, globalChecks]);

  // Transform Bag List for Swiper Inspection Carousel
  const bagInspectionItems = useMemo<InspectionSlideItem[]>(() => {
    const items: InspectionSlideItem[] = [];
    if (!lists.bag || !lists.bag.groups) return items;
    Object.entries(lists.bag.groups).forEach(([groupName, groupItems]) => {
      (groupItems || []).forEach((item, idx) => {
        if (!isValidInventoryItem(item)) return;
        const itemKey = item.id || `bag_${groupName}_${idx}`;
        items.push({
          id: item.id || itemKey,
          name: item.name,
          no: item.no,
          code: item.code,
          spec: item.spec,
          location: item.location || groupName,
          img: item.img,
          category: 'bag',
          categoryName: `กระเป๋าฉุกเฉิน - ${groupName}`,
          exp: item.exp,
          note: item.note,
          itemKey: itemKey,
          rawItem: item,
        });
      });
    });
    return items;
  }, [lists.bag]);

  // Transform Cart List for Swiper Inspection Carousel
  const cartInspectionItems = useMemo<InspectionSlideItem[]>(() => {
    const items: InspectionSlideItem[] = [];
    if (!lists.cart || !lists.cart.groups) return items;
    Object.entries(lists.cart.groups).forEach(([groupName, groupItems]) => {
      (groupItems || []).forEach((item, idx) => {
        if (!isValidInventoryItem(item)) return;
        const itemKey = item.id || `cart_${groupName}_${idx}`;
        items.push({
          id: item.id || itemKey,
          name: item.name,
          no: item.no,
          code: item.code,
          spec: item.spec,
          location: item.location || groupName,
          img: item.img,
          category: 'cart',
          categoryName: `รถฉุกเฉิน - ${groupName}`,
          exp: item.exp,
          note: item.note,
          itemKey: itemKey,
          rawItem: item,
        });
      });
    });
    return items;
  }, [lists.cart]);

  // Transform All Room Equipment for Swiper Inspection Carousel
  const equipmentOverviewItems = useMemo<InspectionSlideItem[]>(() => {
    const items: InspectionSlideItem[] = [];
    Object.entries(equipment).forEach(([roomId, roomList]) => {
      const roomObj = ROOMS.find((r) => r.id === roomId);
      const roomName = roomObj ? roomObj.n : roomId;
      roomList.forEach((eq, idx) => {
        if (!isValidInventoryItem(eq)) return;
        const itemKey = eq.id || `${roomId}_${idx}`;
        items.push({
          id: eq.id || itemKey,
          name: eq.name,
          no: eq.no,
          code: eq.code,
          sap: eq.sap,
          spec: eq.spec,
          location: roomName,
          img: eq.img,
          category: 'equipment',
          categoryName: `ครุภัณฑ์ - ${roomName}`,
          exp: eq.exp,
          note: eq.note,
          itemKey: itemKey,
          rawItem: eq,
          roomId: roomId,
        });
      });
    });
    return items;
  }, [equipment]);

  // Flattened Equipment Checks for Carousel
  const flattenedEquipmentChecks = useMemo(() => {
    const merged: Record<string, CheckItemState> = {};
    Object.entries(globalChecks).forEach(([key, val]) => {
      if (key !== 'bag' && key !== 'cart' && key !== 'drugs') {
        if (val && typeof val === 'object') {
          Object.assign(merged, val);
        }
      }
    });
    return merged;
  }, [globalChecks]);

  // Report Initial Category & Drug Filters
  const [reportCategory, setReportCategory] = useState<'eq' | 'bag' | 'cart' | 'drug'>('eq');
  const [reportDrugSubCategory, setReportDrugSubCategory] = useState<'all' | 'monthly' | 'quarterly' | 'adhoc'>('all');
  const [reportDrugStockFilter, setReportDrugStockFilter] = useState<'all' | 'low' | 'expiring'>('all');

  // Format all equipment from all rooms for official report
  const formattedEqItems = useMemo<OfficialReportItemRow[]>(() => {
    const rows: OfficialReportItemRow[] = [];
    let count = 1;
    ROOMS.forEach((r) => {
      const roomItems = equipment[r.id] || [];
      const roomChecks = globalChecks[r.id] || {};
      roomItems.forEach((it, idx) => {
        if (!isValidInventoryItem(it)) return;
        const itemKey = it.id || `${r.id}_${idx}`;
        const altKey = `${r.n}|${it.name}|${it.code || ''}`;
        const st = roomChecks[itemKey] || roomChecks[altKey];

        let res = 'ใช้งานได้';
        if (st && st.result) {
          if (st.result === 'ผิดปกติ') {
            const isMissing =
              st.val === 'ไม่พบ' || (!st.val && String(st.note || '').trim().startsWith('ไม่พบ'));
            res = isMissing ? 'ไม่พบรายการ' : 'ใช้งานไม่ได้';
          } else if (st.result === 'ปกติ') {
            res = 'ใช้งานได้';
          }
        } else {
          res = 'ไม่พบรายการ';
        }

        rows.push({
          no: it.orderNo || it.orderNumber || it.no || count++,
          code: it.assetCode || it.code || '-',
          sap: it.sapCode || it.sap || '-',
          name: it.name,
          spec: it.spec || '-',
          source: it.source || 'เงินบำรุง',
          date: formatAnyExpDisplayBE(it.date) || it.date || '-',
          qty: it.qty || 1,
          unitText: it.unitText,
          tax: it.tax || 7,
          price: it.price || '-',
          location: it.location || r.n,
          res: res,
          note: st?.note || it.statusNote || it.note || '',
        });
      });
    });
    return rows;
  }, [equipment, globalChecks]);

  // Format bag checklist for official report (strictly isolated to bag list)
  const formattedBagItems = useMemo<OfficialReportItemRow[]>(() => {
    const rows: OfficialReportItemRow[] = [];
    if (!lists.bag?.groups) return rows;
    const bagChecks = globalChecks['bag'] || {};
    const seenKeys = new Set<string>();
    let count = 1;
    Object.entries(lists.bag.groups).forEach(([groupName, groupList]) => {
      (groupList || []).forEach((it, idx) => {
        if (!isValidInventoryItem(it)) return;
        const idUpper = String(it.id || '').trim().toUpperCase();
        if (
          idUpper.startsWith('DRUG-') ||
          idUpper.startsWith('EQ-') ||
          idUpper.startsWith('CART-') ||
          idUpper.startsWith('AMB-')
        ) {
          return;
        }
        const rawId = it.id ? String(it.id).trim() : '';
        const encodedFallbackKey = `bag_${groupName}_${encodeURIComponent(String(it.name || '').trim())}`;
        const itemKey = rawId || encodedFallbackKey;
        const legacyIdxKey = `bag_${groupName}_${idx}`;
        if (seenKeys.has(itemKey)) return;
        seenKeys.add(itemKey);

        const st = bagChecks[itemKey] || bagChecks[encodedFallbackKey] || bagChecks[legacyIdxKey];
        const cleanWeekVals: { [w: number]: string } = {};
        if (st?.weekVals) {
          Object.entries(st.weekVals).forEach(([wk, v]) => {
            if (v !== undefined && String(v).trim() !== '') {
              cleanWeekVals[Number(wk)] = String(v);
            }
          });
        }
        const rawExp = (st?.exp && st.exp !== '-' && st.exp !== 'null' ? st.exp : it.exp) || '-';
        const displayExp = formatAnyExpDisplayBE(rawExp) || rawExp;
        const hasAnyWeekVal = Object.keys(cleanWeekVals).length > 0;
        const isBad = st?.result === 'ผิดปกติ';
        const isNormal = st?.result === 'ปกติ' || (!isBad && hasAnyWeekVal);
        const rowObj: OfficialReportItemRow = {
          no: count++,
          code: it.code || '',
          spec: it.spec || '',
          name: it.name,
          qty: it.qty || 1,
          unitText: it.unitText,
          exp: displayExp,
          group: groupName,
          location: `กระเป๋าฉุกเฉิน (${groupName})`,
          res: isBad ? 'ใช้งานไม่ได้' : isNormal ? 'ใช้งานได้' : '',
          note: st?.note || '',
          val: st?.val || (st?.result === 'ปกติ' ? getRealTargetCheckValue(it) : ''),
          weekVals: cleanWeekVals,
          checkType: it.checkType,
          subItems: it.subItems,
          readingUnit: it.readingUnit,
          readingMin: it.readingMin,
          readingCount: it.readingCount,
          readingDefault: it.readingDefault,
        };
        if (it.subItemQuantities && it.subItemQuantities.length > 0) {
          rowObj.subItemQuantities = it.subItemQuantities;
        }
        if (it.subExps && it.subExps.length > 0) {
          rowObj.subExps = it.subExps;
        }
        rows.push(rowObj);
      });
    });
    return rows;
  }, [lists.bag, globalChecks]);

  // Format cart checklist for official report
  const formattedCartItems = useMemo<OfficialReportItemRow[]>(() => {
    const rows: OfficialReportItemRow[] = [];
    if (!lists.cart?.groups) return rows;
    const cartChecks = globalChecks['cart'] || {};
    const seenKeys = new Set<string>();
    let count = 1;
    Object.entries(lists.cart.groups).forEach(([groupName, groupList]) => {
      (groupList || []).forEach((it, idx) => {
        if (!isValidInventoryItem(it)) return;
        const idUpper = String(it.id || '').trim().toUpperCase();
        if (
          idUpper.startsWith('DRUG-') ||
          idUpper.startsWith('EQ-') ||
          idUpper.startsWith('BAG-') ||
          idUpper.startsWith('AMB-')
        ) {
          return;
        }
        const rawId = it.id ? String(it.id).trim() : '';
        const encodedFallbackKey = `cart_${groupName}_${encodeURIComponent(String(it.name || '').trim())}`;
        const itemKey = rawId || encodedFallbackKey;
        const legacyIdxKey = `cart_${groupName}_${idx}`;
        if (seenKeys.has(itemKey)) return;
        seenKeys.add(itemKey);

        const st = cartChecks[itemKey] || cartChecks[encodedFallbackKey] || cartChecks[legacyIdxKey];
        const cleanWeekVals: { [w: number]: string } = {};
        if (st?.weekVals) {
          Object.entries(st.weekVals).forEach(([wk, v]) => {
            if (v !== undefined && String(v).trim() !== '') {
              cleanWeekVals[Number(wk)] = String(v);
            }
          });
        }
        const rawExp = (st?.exp && st.exp !== '-' && st.exp !== 'null' ? st.exp : it.exp) || '-';
        const displayExp = formatAnyExpDisplayBE(rawExp) || rawExp;
        const hasAnyWeekVal = Object.keys(cleanWeekVals).length > 0;
        const isBad = st?.result === 'ผิดปกติ';
        const isNormal = st?.result === 'ปกติ' || (!isBad && hasAnyWeekVal);
        const rowObj: OfficialReportItemRow = {
          no: count++,
          code: it.code || '',
          spec: it.spec || '',
          name: it.name,
          qty: it.qty || 1,
          unitText: it.unitText,
          exp: displayExp,
          group: groupName,
          location: `รถฉุกเฉิน (${groupName})`,
          res: isBad ? 'ใช้งานไม่ได้' : isNormal ? 'ใช้งานได้' : '',
          note: st?.note || '',
          val: st?.val || (st?.result === 'ปกติ' ? getRealTargetCheckValue(it) : ''),
          weekVals: cleanWeekVals,
          checkType: it.checkType,
          subItems: it.subItems,
          readingUnit: it.readingUnit,
          readingMin: it.readingMin,
          readingCount: it.readingCount,
          readingDefault: it.readingDefault,
        };
        if (it.subItemQuantities && it.subItemQuantities.length > 0) {
          rowObj.subItemQuantities = it.subItemQuantities;
        }
        if (it.subExps && it.subExps.length > 0) {
          rowObj.subExps = it.subExps;
        }
        rows.push(rowObj);
      });
    });
    return rows;
  }, [lists.cart, globalChecks]);

  // Automatic Monthly Rollover (Bag & Cart: YYYY-MM) and Annual Rollover (OR Equipment: YYYY) locked to Asia/Bangkok
  const cycleRolloverProcessedRef = useRef<string>('');
  useEffect(() => {
    if (isLoadingData || !activeChannelId) return;

    const { monthKey, yearKey } = getBangkokPeriodKeys();
    const runKey = `${activeChannelId}|${monthKey}|${yearKey}`;
    if (cycleRolloverProcessedRef.current === runKey) return;
    cycleRolloverProcessedRef.current = runKey;

    const storedPeriods = getStoredCyclePeriods(activeChannelId);

    const inferOldMonthFromDates = (datesMap?: Record<number, string>): string | undefined => {
      if (!datesMap) return undefined;
      for (const raw of Object.values(datesMap)) {
        const match = String(raw || '').trim().match(/^(\d{4}-\d{2})-/);
        if (match && match[1] !== monthKey) {
          return match[1];
        }
      }
      return undefined;
    };

    const prevBagMonth = storedPeriods.bagMonth || inferOldMonthFromDates(emergencyWeekDates?.bag);
    const prevCartMonth = storedPeriods.cartMonth || inferOldMonthFromDates(emergencyWeekDates?.cart);
    const prevEqYear = storedPeriods.equipmentYear;

    const hasCategoryChecks = (cat: 'bag' | 'cart') =>
      Object.values(globalChecks?.[cat] || {}).some(
        (st) =>
          Boolean(st?.result) ||
          Boolean(st?.weekVals && Object.values(st.weekVals).some((v) => v !== undefined && String(v).trim() !== ''))
      );

    const hasRoomEquipmentChecks = () =>
      ROOMS.some((r) => Boolean(r.m && Object.values(globalChecks?.[r.id] || {}).some((st) => Boolean(st?.result))));

    const shouldRolloverBag = Boolean(prevBagMonth && prevBagMonth !== monthKey);
    const shouldRolloverCart = Boolean(prevCartMonth && prevCartMonth !== monthKey);
    const shouldRolloverEq = Boolean(prevEqYear && prevEqYear !== yearKey);

    if (shouldRolloverBag || shouldRolloverCart || shouldRolloverEq) {
      const todayIso = getBangkokTodayIso();
      const nowTh = new Date().toLocaleString('th-TH');
      const actorName = currentUser?.name || 'ระบบตัดรอบอัตโนมัติ';
      const recordsToArchive: InspectionHistoryRecord[] = [];

      if (shouldRolloverBag && hasCategoryChecks('bag')) {
        recordsToArchive.push({
          id: `bag_auto_${prevBagMonth}_${Date.now()}`,
          timestamp: nowTh,
          date: todayIso,
          type: 'bag',
          title: `แบบฟอร์มตรวจสอบความพร้อม กระเป๋า Emergency (ตัดรอบเดือน ${prevBagMonth})`,
          who: actorName,
          rows: formattedBagItems.map((it) => {
            const rowObj: any = {
              ...it,
              val: it.res === 'ใช้งานได้' ? getRealTargetCheckValue(it as any) : (it.res === 'ใช้งานไม่ได้' ? '✗' : ''),
              weekVals: it.weekVals || {},
            };
            if (rowObj.subItemQuantities === undefined) delete rowObj.subItemQuantities;
            if (rowObj.subExps === undefined) delete rowObj.subExps;
            return rowObj;
          }),
          weekDates: { ...(emergencyWeekDates?.bag || {}) },
        });
      }

      if (shouldRolloverCart && hasCategoryChecks('cart')) {
        recordsToArchive.push({
          id: `cart_auto_${prevCartMonth}_${Date.now() + 1}`,
          timestamp: nowTh,
          date: todayIso,
          type: 'cart',
          title: `แบบฟอร์มตรวจสอบความพร้อม รถ Emergency (ตัดรอบเดือน ${prevCartMonth})`,
          who: actorName,
          rows: formattedCartItems.map((it) => {
            const rowObj: any = {
              ...it,
              val: it.res === 'ใช้งานได้' ? getRealTargetCheckValue(it as any) : (it.res === 'ใช้งานไม่ได้' ? '✗' : ''),
              weekVals: it.weekVals || {},
            };
            if (rowObj.subItemQuantities === undefined) delete rowObj.subItemQuantities;
            if (rowObj.subExps === undefined) delete rowObj.subExps;
            return rowObj;
          }),
          weekDates: { ...(emergencyWeekDates?.cart || {}) },
        });
      }

      if (shouldRolloverEq && hasRoomEquipmentChecks()) {
        recordsToArchive.push({
          id: `eq_auto_${prevEqYear}_${Date.now() + 2}`,
          timestamp: nowTh,
          date: todayIso,
          type: 'eq',
          title: `ทะเบียนรายการครุภัณฑ์และอุปกรณ์ (ตัดรอบประจำปี ${prevEqYear})`,
          who: actorName,
          rows: formattedEqItems.map((row) => ({ ...row })),
        });
      }

      if (recordsToArchive.length > 0) {
        setHistoryRecords((prev) => {
          const existingIds = new Set(recordsToArchive.map((r) => r.id));
          return [...recordsToArchive, ...prev.filter((r) => !existingIds.has(r.id))].slice(0, 50);
        });
        recordsToArchive.forEach((rec) => {
          saveInspectionToFirebase(rec, activeChannelId).catch(() => {});
        });
      }

      setGlobalChecks((prev) => {
        const nextGlobal = { ...prev };
        if (shouldRolloverBag) nextGlobal.bag = {};
        if (shouldRolloverCart) nextGlobal.cart = {};
        if (shouldRolloverEq) {
          ROOMS.forEach((r) => {
            if (r.m && nextGlobal[r.id]) {
              nextGlobal[r.id] = {};
            }
          });
        }
        setStored(getChannelChecksKey(activeChannelId), nextGlobal);
        return nextGlobal;
      });

      if (shouldRolloverBag || shouldRolloverCart) {
        setEmergencyWeekDates((prev) => {
          const nextDates = { ...prev };
          if (shouldRolloverBag) nextDates.bag = {};
          if (shouldRolloverCart) nextDates.cart = {};
          setStored(getChannelWeekDatesKey(activeChannelId), nextDates);
          return nextDates;
        });
      }
    }

    setStoredCyclePeriods(activeChannelId, {
      bagMonth: monthKey,
      cartMonth: monthKey,
      equipmentYear: yearKey,
    });
  }, [
    isLoadingData,
    activeChannelId,
    globalChecks,
    emergencyWeekDates,
    formattedBagItems,
    formattedCartItems,
    formattedEqItems,
    currentUser,
  ]);

  const {
    handleClearInventory,
    executeClearInventory,
    createSnapshot,
    restoreSnapshot,
  } = useInventoryActions({
    activeChannelId,
    currentUser,
    canDelete,
    drugs,
    setDrugs,
    equipment,
    setEquipment,
    lists,
    setLists,
    globalChecks,
    setGlobalChecks,
    emergencyWeekDates,
    setEmergencyWeekDates,
    setPendingClearCategory,
    updateChannelData,
    onToast: triggerGameToast,
    reRenderData,
  });

  // Unified Snapshot Capture & Admin Master Data Handlers
  const handleCaptureSystemSnapshot = useCallback(
    async (label: string) => {
      const snap = createSnapshot(label);
      return await recordWardSnapshot(
        snap,
        currentUser?.displayName || currentUser?.name || 'Admin'
      );
    },
    [createSnapshot, recordWardSnapshot, currentUser]
  );

  const handleBatchSaveMasterData = useCallback(
    async (
      edits: MasterDataRowEdit[]
    ): Promise<{ ok: boolean; count: number; message?: string }> => {
      if (edits.length === 0) return { ok: true, count: 0 };
      const channelId = resolveWardId(activeChannelId);
      const isMaster = isDefaultWard(channelId);
      const chKeys = getChannelStorageKeys(channelId);

      try {
        await handleCaptureSystemSnapshot(`ก่อนแก้ไขข้อมูลกลาง (${edits.length} รายการ)`);

        const drugEdits = edits.filter((e) => e.categoryType === 'drugs');
        const roomEdits = edits.filter((e) => e.categoryType === 'room');
        const listEdits = edits.filter((e) => e.categoryType === 'bag' || e.categoryType === 'cart');

        // 1. Apply drug edits (supporting all DrugInventoryReportPreview fields)
        if (drugEdits.length > 0) {
          const editById = new Map(drugEdits.map((e) => [e.itemId, e]));
          const nextDrugs = drugs.map((d) => {
            const ed = editById.get(d.id);
            if (!ed) return d;
            const parsedNum = Number(String(ed.qtyText).replace(/[^\d.-]/g, ''));
            const nextCatCandidate = ed.targetGroupOrRoom || ed.drugCategory;
            const resolvedCat: DrugItem['category'] =
              nextCatCandidate === 'quarterly' || nextCatCandidate === 'adhoc' || nextCatCandidate === 'monthly'
                ? nextCatCandidate
                : d.category;
            return {
              ...d,
              ...(canEditStructure
                ? {
                    name: ed.name.trim() || d.name,
                    category: resolvedCat,
                    remaining: Number.isFinite(parsedNum) ? Math.max(0, parsedNum) : d.remaining,
                    ...(ed.receivedDate !== undefined ? { receivedDate: ed.receivedDate.trim() } : {}),
                    ...(ed.receivedQty !== undefined && Number.isFinite(Number(ed.receivedQty))
                      ? { receivedQty: Math.max(0, Number(ed.receivedQty)) }
                      : {}),
                    ...(ed.minStock !== undefined && Number.isFinite(Number(ed.minStock))
                      ? { minStock: Math.max(0, Number(ed.minStock)) }
                      : {}),
                    ...(ed.batchRequest !== undefined ? { batchRequest: ed.batchRequest.trim() } : {}),
                    ...(ed.unit !== undefined ? { unit: ed.unit.trim() } : {}),
                    ...(ed.lotNumber !== undefined ? { lotNumber: ed.lotNumber.trim() } : {}),
                    ...(ed.note !== undefined ? { note: ed.note.trim() } : {}),
                  }
                : {
                    ...(ed.note !== undefined ? { note: ed.note.trim() } : {}),
                  }),
              expDate: ed.expText.trim() || '',
              exp: ed.expText.trim() || undefined,
              ...(ed.img !== undefined ? { img: ed.img } : {}),
            };
          });
          setDrugs(nextDrugs);
          setStored(chKeys.DRUGS, nextDrugs);
          if (isMaster) setStored(STORAGE_KEYS.DRUGS, nextDrugs);
          await saveChannelBatchDrugsToFirebase(channelId, nextDrugs).catch(() => {});
        }

        // 2. Apply room equipment edits (supporting all 14 EquipmentReportPreview fields & room move)
        if (roomEdits.length > 0) {
          const updatedRoomItemsToPush: EquipmentItem[] = [];
          const nextEq: Record<string, EquipmentItem[]> = { ...equipment };
          roomEdits.forEach((ed) => {
            const sourceRoom = ed.groupOrRoom;
            const targetRoom = canEditStructure && ed.targetGroupOrRoom ? ed.targetGroupOrRoom : sourceRoom;
            const arr = Array.isArray(nextEq[sourceRoom]) ? [...nextEq[sourceRoom]] : [];
            const idx = arr.findIndex(
              (it, i) => it.id === ed.itemId || `${sourceRoom}_${i}` === ed.itemId
            );
            if (idx >= 0) {
              const prevItem = arr[idx];
              const cleanOrderNo = ed.orderNo !== undefined ? ed.orderNo.trim() : undefined;
              const cleanAssetCode = ed.assetCode !== undefined ? ed.assetCode.trim() : undefined;
              const cleanSapCode = ed.sapCode !== undefined ? ed.sapCode.trim() : undefined;
              const cleanStatusNote = ed.statusNote !== undefined ? ed.statusNote.trim() : undefined;
              const updated: EquipmentItem = {
                ...prevItem,
                id: prevItem.id || ed.itemId,
                type: 'room',
                roomId: targetRoom,
                ...(canEditStructure
                  ? {
                      name: ed.name.trim() || prevItem.name,
                      qty: ed.qtyText.trim() || '1',
                      unitText: ed.unitText !== undefined ? ed.unitText.trim() : prevItem.unitText,
                      ...(cleanOrderNo !== undefined
                        ? { orderNo: cleanOrderNo, orderNumber: cleanOrderNo, no: cleanOrderNo }
                        : {}),
                      ...(cleanAssetCode !== undefined
                        ? { assetCode: cleanAssetCode, code: cleanAssetCode }
                        : {}),
                      ...(cleanSapCode !== undefined ? { sapCode: cleanSapCode, sap: cleanSapCode } : {}),
                      ...(ed.spec !== undefined ? { spec: ed.spec.trim() } : {}),
                      ...(ed.source !== undefined ? { source: ed.source.trim() } : {}),
                      ...(ed.date !== undefined ? { date: ed.date.trim() } : {}),
                      ...(ed.tax !== undefined ? { tax: ed.tax.trim() } : {}),
                      ...(ed.price !== undefined ? { price: ed.price.trim() } : {}),
                      ...(ed.location !== undefined ? { location: ed.location.trim() } : {}),
                      ...(ed.status !== undefined ? { status: ed.status.trim() } : {}),
                      ...(cleanStatusNote !== undefined
                        ? { statusNote: cleanStatusNote, note: cleanStatusNote }
                        : {}),
                    }
                  : {
                      ...(ed.status !== undefined ? { status: ed.status.trim() } : {}),
                      ...(cleanStatusNote !== undefined
                        ? { statusNote: cleanStatusNote, note: cleanStatusNote }
                        : {}),
                    }),
                exp: ed.expText.trim() || undefined,
                ...(ed.img !== undefined ? { img: ed.img } : {}),
              };
              if (targetRoom !== sourceRoom) {
                arr.splice(idx, 1);
                nextEq[sourceRoom] = arr;
                const destArr = Array.isArray(nextEq[targetRoom]) ? [...nextEq[targetRoom]] : [];
                destArr.push(updated);
                destArr.sort((a, b) => {
                  const na = parseInt(String(a.orderNo || a.orderNumber || a.no || '').replace(/\D/g, ''), 10);
                  const nb = parseInt(String(b.orderNo || b.orderNumber || b.no || '').replace(/\D/g, ''), 10);
                  return (isNaN(na) ? 999999 : na) - (isNaN(nb) ? 999999 : nb);
                });
                nextEq[targetRoom] = destArr;
              } else {
                arr[idx] = updated;
                nextEq[sourceRoom] = arr;
              }
              updatedRoomItemsToPush.push(updated);
            }
          });
          setEquipment(nextEq);
          setStored(chKeys.EQ, nextEq);
          if (isMaster) setStored(STORAGE_KEYS.EQ, nextEq);
          if (updatedRoomItemsToPush.length > 0) {
            await saveChannelBatchEquipmentToFirebase(channelId, updatedRoomItemsToPush).catch(
              () => {}
            );
          }
        }

        // 3. Apply bag / cart edits (supporting all EmergencyChecklistReportPreview fields & sub-items)
        if (listEdits.length > 0) {
          const updatedListItemsToPush: EquipmentItem[] = [];
          const nextLists: Record<string, ListConfig> = JSON.parse(JSON.stringify(lists || {}));
          listEdits.forEach((ed) => {
            const cat = ed.categoryType;
            const listCfg = nextLists[cat];
            if (!listCfg?.groups) return;
            const sourceGroup = ed.groupOrRoom;
            const targetGroup = canEditStructure && ed.targetGroupOrRoom ? ed.targetGroupOrRoom.trim() : sourceGroup;
            const arr = listCfg.groups[sourceGroup];
            if (!Array.isArray(arr)) return;
            const idx = arr.findIndex(
              (it, i) => it.id === ed.itemId || `${cat}_${sourceGroup}_${i}` === ed.itemId
            );
            if (idx >= 0) {
              const prevItem = arr[idx];
              const cleanSubItems = Array.isArray(ed.subItems) ? ed.subItems.filter((s) => s.trim() !== '') : undefined;
              const updated: EquipmentItem = {
                ...prevItem,
                id: prevItem.id || ed.itemId,
                type: cat,
                category: targetGroup,
                location: targetGroup,
                ...(canEditStructure
                  ? {
                      name: ed.name.trim() || prevItem.name,
                      qty: ed.qtyText.trim() || '1',
                      unitText: ed.unitText !== undefined ? ed.unitText.trim() : prevItem.unitText,
                      ...(ed.spec !== undefined ? { spec: ed.spec.trim() } : {}),
                      ...(ed.note !== undefined ? { note: ed.note.trim() } : {}),
                      ...(ed.checkType !== undefined ? { checkType: ed.checkType } : {}),
                      ...(cleanSubItems !== undefined ? { subItems: cleanSubItems } : {}),
                      ...(ed.subItemQuantities !== undefined ? { subItemQuantities: ed.subItemQuantities } : {}),
                      ...(ed.subExps !== undefined ? { subExps: ed.subExps } : {}),
                    }
                  : {
                      ...(ed.note !== undefined ? { note: ed.note.trim() } : {}),
                      ...(ed.subExps !== undefined ? { subExps: ed.subExps } : {}),
                    }),
                exp: ed.expText.trim() || undefined,
                ...(ed.img !== undefined ? { img: ed.img } : {}),
              };
              if (targetGroup !== sourceGroup) {
                arr.splice(idx, 1);
                if (!Array.isArray(listCfg.groups[targetGroup])) {
                  listCfg.groups[targetGroup] = [];
                }
                listCfg.groups[targetGroup].push(updated);
              } else {
                arr[idx] = updated;
              }
              updatedListItemsToPush.push(updated);
            }
          });

          updateChannelData({ lists: nextLists });
          if (updatedListItemsToPush.length > 0) {
            await saveChannelBatchEquipmentToFirebase(channelId, updatedListItemsToPush).catch(
              () => {}
            );
          }
        }

        void logAuditEvent({
          action: 'UPDATE',
          targetCollection: 'master_data',
          targetId: channelId,
          itemName: `แก้ไขข้อมูลกลาง ${edits.length} รายการ`,
          category: 'Admin Center · Master Data',
          oldValue: '-',
          newValue: edits
            .slice(0, 5)
            .map((e) => e.name)
            .join(', '),
          details: { channelId, count: edits.length },
          currentUser,
        });

        triggerGameToast(`บันทึกการแก้ไข ${edits.length} รายการเรียบร้อยแล้ว`);
        return { ok: true, count: edits.length };
      } catch (err: any) {
        return { ok: false, count: 0, message: err?.message || 'เกิดข้อผิดพลาดระหว่างบันทึก' };
      }
    },
    [
      activeChannelId,
      canEditStructure,
      currentUser,
      drugs,
      equipment,
      handleCaptureSystemSnapshot,
      lists,
      triggerGameToast,
      updateChannelData,
    ]
  );

  const handleBulkImportMasterData = useCallback(
    async (
      input: MasterDataBulkImportInput
    ): Promise<{ ok: boolean; count: number; message?: string }> => {
      if (!canEditStructure) {
        return { ok: false, count: 0, message: 'ผู้ดูแลระบบล็อกสิทธิ์การเพิ่มรายการใหม่ไว้' };
      }
      if (!input.items || input.items.length === 0) {
        return { ok: false, count: 0, message: 'ไม่มีรายการที่จะนำเข้า' };
      }
      const channelId = resolveWardId(activeChannelId);
      const isMaster = isDefaultWard(channelId);
      const chKeys = getChannelStorageKeys(channelId);
      const nowStamp = Date.now();

      try {
        await handleCaptureSystemSnapshot(
          `ก่อนนำเข้าแบบกลุ่ม ${input.items.length} รายการ (${input.categoryType})`
        );

        if (input.categoryType === 'drugs') {
          const cat: DrugItem['category'] =
            input.groupOrRoom === 'quarterly' || input.groupOrRoom === 'adhoc'
              ? input.groupOrRoom
              : 'monthly';
          const todayIso = new Date().toISOString().split('T')[0];
          const newDrugs: DrugItem[] = input.items.map((it, idx) => {
            const qtyNum = Number(String(it.qty).replace(/[^\d.-]/g, ''));
            const safeQty = Number.isFinite(qtyNum) ? Math.max(0, qtyNum) : 1;
            return {
              id: `drug_bulk_${nowStamp}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
              name: it.name,
              category: cat,
              remaining: safeQty,
              receivedDate: it.receivedDate || todayIso,
              receivedQty: it.receivedQty !== undefined ? Math.max(0, Number(it.receivedQty) || 0) : safeQty,
              minStock: it.minStock !== undefined ? Math.max(0, Number(it.minStock) || 0) : 5,
              batchRequest: it.batchRequest || '',
              unit: it.unit || 'amp',
              ...(it.lotNumber ? { lotNumber: it.lotNumber } : {}),
              expDate: it.exp || '',
              ...(it.exp ? { exp: it.exp } : {}),
              note: it.note || '',
            };
          });
          const nextDrugs = [...drugs, ...newDrugs];
          setDrugs(nextDrugs);
          setStored(chKeys.DRUGS, nextDrugs);
          if (isMaster) setStored(STORAGE_KEYS.DRUGS, nextDrugs);
          await persistClearedFlags({ drugsCleared: false }, channelId).catch(() => {});
          await saveChannelBatchDrugsToFirebase(channelId, newDrugs).catch(() => {});
        } else if (input.categoryType === 'room') {
          const defaultRoomId = input.groupOrRoom || 'or1';
          const nextEq: Record<string, EquipmentItem[]> = { ...equipment };
          const newEqItems: EquipmentItem[] = input.items.map((it, idx) => {
            const targetRoomId = it.roomId || defaultRoomId;
            const built: EquipmentItem = {
              id: `eq_${targetRoomId}_bulk_${nowStamp}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
              name: it.name,
              qty: it.qty || '1',
              ...(it.exp ? { exp: it.exp } : {}),
              ...(it.orderNo ? { orderNo: it.orderNo, orderNumber: it.orderNo, no: it.orderNo } : {}),
              ...(it.assetCode ? { assetCode: it.assetCode, code: it.assetCode } : {}),
              ...(it.sapCode ? { sapCode: it.sapCode, sap: it.sapCode } : {}),
              ...(it.spec ? { spec: it.spec } : {}),
              ...(it.source ? { source: it.source } : {}),
              ...(it.date ? { date: it.date } : {}),
              ...(it.tax ? { tax: it.tax } : {}),
              ...(it.price ? { price: it.price } : {}),
              ...(it.location ? { location: it.location } : {}),
              ...(it.statusNote ? { statusNote: it.statusNote, note: it.statusNote } : {}),
              ...(it.status ? { status: it.status } : {}),
              type: 'room',
              roomId: targetRoomId,
            };
            nextEq[targetRoomId] = [...(nextEq[targetRoomId] || []), built];
            return built;
          });
          setEquipment(nextEq);
          setStored(chKeys.EQ, nextEq);
          if (isMaster) setStored(STORAGE_KEYS.EQ, nextEq);
          await persistClearedFlags({ equipmentCleared: false }, channelId).catch(() => {});
          await saveChannelBatchEquipmentToFirebase(channelId, newEqItems).catch(() => {});
        } else {
          const cat = input.categoryType;
          const groupName = input.groupOrRoom || 'ทั่วไป';
          const newItems: EquipmentItem[] = input.items.map((it, idx) => ({
            id: `${cat}_bulk_${nowStamp}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
            name: it.name,
            qty: it.qty || '1',
            ...(it.unitText ? { unitText: it.unitText } : {}),
            ...(it.spec ? { spec: it.spec } : {}),
            ...(it.note ? { note: it.note } : {}),
            ...(it.checkType ? { checkType: it.checkType } : {}),
            ...(it.subItems ? { subItems: it.subItems } : {}),
            ...(it.subItemQuantities ? { subItemQuantities: it.subItemQuantities } : {}),
            ...(it.subExps ? { subExps: it.subExps } : {}),
            ...(it.exp ? { exp: it.exp } : {}),
            type: cat,
            category: groupName,
            location: groupName,
          }));
          const nextLists: Record<string, ListConfig> = JSON.parse(JSON.stringify(lists || {}));
          const curList = nextLists[cat] || {
            title: cat === 'bag' ? 'กระเป๋าฉุกเฉิน' : 'รถฉุกเฉิน',
            sheet: cat === 'bag' ? 'กระเป๋า Emergency' : 'รถ Emergency',
            groups: {},
          };
          const groups = { ...(curList.groups || {}) };
          groups[groupName] = [...(groups[groupName] || []), ...newItems];
          nextLists[cat] = { ...curList, groups };
          updateChannelData({
            lists: nextLists,
            ...(cat === 'bag' ? { bagCleared: false } : { cartCleared: false }),
          });
          await persistClearedFlags(
            cat === 'bag' ? { bagCleared: false } : { cartCleared: false },
            channelId
          ).catch(() => {});
          await saveChannelBatchEquipmentToFirebase(channelId, newItems).catch(() => {});
        }

        void logAuditEvent({
          action: 'ADD',
          targetCollection: input.categoryType,
          targetId: channelId,
          itemName: `นำเข้าแบบกลุ่ม ${input.items.length} รายการ`,
          category: `Admin Center · Bulk Import (${input.groupOrRoom})`,
          oldValue: '-',
          newValue: `${input.items.length} รายการ`,
          details: { channelId, categoryType: input.categoryType, count: input.items.length },
          currentUser,
        });

        triggerGameToast(`นำเข้า ${input.items.length} รายการเรียบร้อยแล้ว`);
        return { ok: true, count: input.items.length };
      } catch (err: any) {
        return { ok: false, count: 0, message: err?.message || 'เกิดข้อผิดพลาดในการนำเข้า' };
      }
    },
    [
      activeChannelId,
      currentUser,
      drugs,
      equipment,
      handleCaptureSystemSnapshot,
      lists,
      triggerGameToast,
      updateChannelData,
    ]
  );

  const drugsRefForQuickDelete = useRef(drugs);
  drugsRefForQuickDelete.current = drugs;
  const executeDrugsChangeRef = useRef(executeDrugsChange);
  executeDrugsChangeRef.current = executeDrugsChange;
  const executeDeleteRoomEquipmentRef = useRef(executeDeleteRoomEquipment);
  executeDeleteRoomEquipmentRef.current = executeDeleteRoomEquipment;
  const executeDeleteItemRef = useRef(executeDeleteItem);
  executeDeleteItemRef.current = executeDeleteItem;

  const handleQuickDeleteMasterItem = useCallback(
    async (row: MasterDataRowEdit): Promise<{ ok: boolean; message?: string }> => {
      if (!canDelete) {
        return { ok: false, message: 'ผู้ดูแลระบบล็อกสิทธิ์การลบรายการไว้' };
      }
      try {
        if (row.categoryType === 'drugs') {
          const nextDrugs = drugsRefForQuickDelete.current.filter((d) => d.id !== row.itemId);
          await executeDrugsChangeRef.current(nextDrugs);
        } else if (row.categoryType === 'room') {
          await executeDeleteRoomEquipmentRef.current(row.groupOrRoom, row.itemId);
        } else {
          await executeDeleteItemRef.current(row.categoryType, row.itemId);
        }
        return { ok: true, message: `ย้าย "${row.name}" ไปถังขยะแล้ว` };
      } catch (err: any) {
        return { ok: false, message: err?.message || 'ไม่สามารถลบรายการได้' };
      }
    },
    [canDelete]
  );

    const isSavingReportRef = useRef<boolean>(false);
    const [isSavingReport, setIsSavingReport] = useState<boolean>(false);

    // Submit equipment inspection to Google Apps Script and immediately open OfficialReportModal
    const handleSaveEquipmentAndPreview = async () => {
      if (isSavingReportRef.current) return;
      isSavingReportRef.current = true;
      setIsSavingReport(true);
      try {
        const now = new Date();
        const thaiYear = String(now.getFullYear() + 543);
        const day = ('0' + now.getDate()).slice(-2);
        const month = ('0' + (now.getMonth() + 1)).slice(-2);
        const dateFormatted = `${day}${month}${thaiYear}`;
        const uniqueSheet = `ครุภัณฑ์_ทุกห้อง_${dateFormatted}`;

        // 1. Send data to Google Apps Script Web App URL if configured
        if (apiUrl && apiUrl.trim()) {
          try {
            const isoDate = now.toISOString().split('T')[0];
            await sendInspectionToGas(apiUrl, {
              reportKey: buildReportSyncKey({
                type: 'equipment',
                location: 'ทุกห้อง',
                date: isoDate,
              }),
              type: 'equipment',
              sheet: 'ครุภัณฑ์',
              sheetName: uniqueSheet,
              title: 'ทะเบียนรายการครุภัณฑ์และอุปกรณ์',
              location: 'ทุกห้อง',
              date: isoDate,
              who: currentUser?.name || 'ผู้ดูแลระบบ (Admin)',
              user: currentUser?.username || 'admin',
              tax: '7',
              startNo: 1,
              rows: formattedEqItems.map((item, idx) => ({
                no: String(item.no || idx + 1),
                code: item.code || '-',
                sap: item.sap || '-',
                name: item.name,
                spec: item.spec || '-',
                source: item.source || '-',
                date: item.date || '-',
                qty: String(item.qty || '1'),
                tax: String(item.tax || '7'),
                price: String(item.price || '-'),
                location: item.location || '-',
                res: item.res,
                note: item.note || '',
              })),
            });
          } catch (err) {
            console.error('Failed to submit equipment inspection to GAS:', err);
          }
        }

        // 2. Save snapshot into inspection history (once)
        const newRecord: InspectionHistoryRecord = {
          id: `eq_${Date.now()}`,
          timestamp: new Date().toLocaleString('th-TH'),
          date: now.toISOString().split('T')[0],
          type: 'eq',
          title: 'ทะเบียนรายการครุภัณฑ์และอุปกรณ์ (ภาพรวมทุกห้อง)',
          who: currentUser?.name || 'ผู้ดูแลระบบ (Admin)',
          rows: formattedEqItems,
        };
        setHistoryRecords((prev) => [newRecord, ...prev.filter((r) => r.id !== newRecord.id)].slice(0, 50));
        await saveInspectionToFirebase(newRecord, activeChannelId).catch(() => {});

        // 3. Open OfficialReportModal with 'eq' tab active and eqItems populated
        setReportInitialRoundId(newRecord.id);
        setReportCategory('eq');
        setIsOfficialReportOpen(true);
      } finally {
        isSavingReportRef.current = false;
        setIsSavingReport(false);
      }
    };

    // Preview-only completion handler (opens Report Preview with snapshot, does NOT auto-submit to GAS, resets equipment checks)
    const handleConfirmEquipmentPreviewAndReset = async () => {
      if (isSavingReportRef.current) return;
      isSavingReportRef.current = true;
      setIsSavingReport(true);
      try {
        const now = new Date();
        const snapshotRows = formattedEqItems.map((row) => ({ ...row }));
        const newRecord: InspectionHistoryRecord = {
          id: `eq_${Date.now()}`,
          timestamp: new Date().toLocaleString('th-TH'),
          date: now.toISOString().split('T')[0],
          type: 'eq',
          title: 'ทะเบียนรายการครุภัณฑ์และอุปกรณ์ (ภาพรวมทุกห้อง)',
          who: currentUser?.name || 'ผู้ดูแลระบบ (Admin)',
          rows: snapshotRows,
        };
        setHistoryRecords((prev) => [newRecord, ...prev.filter((r) => r.id !== newRecord.id)].slice(0, 50));
        await saveInspectionToFirebase(newRecord, activeChannelId).catch(() => {});

        // Reset all room equipment check states back to unchecked ('') for the next round
        setGlobalChecks((prev) => {
          const nextGlobal = { ...prev };
          ROOMS.forEach((r) => {
            if (r.m && nextGlobal[r.id]) {
              const resetRoomChecks: Record<string, CheckItemState> = {};
              Object.entries(nextGlobal[r.id]).forEach(([k, val]) => {
                resetRoomChecks[k] = {
                  ...val,
                  result: '',
                  note: '',
                };
              });
              nextGlobal[r.id] = resetRoomChecks;
            }
          });
          setStored(getChannelChecksKey(activeChannelId), nextGlobal);
          return nextGlobal;
        });

        setIsRoomDrawerOpen(false);
        setReportInitialRoundId(newRecord.id);
        setReportCategory('eq');
        setIsOfficialReportOpen(true);
      } finally {
        isSavingReportRef.current = false;
        setIsSavingReport(false);
      }
    };

    const handleSaveEmergencyAndPreview = async (
      type: 'bag' | 'cart' | string,
      week: number,
      weekDatesFromComponent: Record<number, string>
    ) => {
      if (isSavingReportRef.current) return;
      isSavingReportRef.current = true;
      setIsSavingReport(true);
      try {
        const now = new Date();
        // Use the latest dates from the component (which should be synced to global anyway)
        const rawWeekDates = weekDatesFromComponent || emergencyWeekDates[type] || {};
        const finalWeekDates: Record<number, string> = {};
        [1, 2, 3, 4, 5].forEach((w) => {
          if (rawWeekDates[w] !== undefined && rawWeekDates[w] !== null && String(rawWeekDates[w]).trim() !== '') {
            finalWeekDates[w] = String(rawWeekDates[w]).trim();
          }
        });
        const items = type === 'bag' ? formattedBagItems : formattedCartItems;
        const title = type === 'bag'
          ? 'แบบฟอร์มตรวจสอบความพร้อม กระเป๋า Emergency'
          : 'แบบฟอร์มตรวจสอบความพร้อม รถ Emergency';

        // 1. Save to History (strictly once per click, deduplicated)
        const newRecord: InspectionHistoryRecord = {
          id: `${type}_wk${week}_${Date.now()}`,
          timestamp: new Date().toLocaleString('th-TH'),
          date: now.toISOString().split('T')[0],
          type: type as any,
          title: `${title} (สัปดาห์ที่ ${week})`,
          who: currentUser?.name || 'ผู้ดูแลระบบ (Admin)',
          rows: items.map(it => {
            const rowObj: any = {
              ...it,
              val: it.res === 'ใช้งานได้' ? getRealTargetCheckValue(it as any) : (it.res === 'ใช้งานไม่ได้' ? '✗' : ''),
              weekVals: it.weekVals || {} // Snapshot ALL weeks' values cleanly
            };
            if (rowObj.subItemQuantities === undefined) delete rowObj.subItemQuantities;
            if (rowObj.subExps === undefined) delete rowObj.subExps;
            return rowObj;
          }),
          weekDates: finalWeekDates,
        };

        setHistoryRecords((prev) => [newRecord, ...prev.filter((r) => r.id !== newRecord.id)].slice(0, 50));
        await saveInspectionToFirebase(newRecord, activeChannelId).catch(() => {});

        // 2. Open Modal
        setReportInitialRoundId(newRecord.id);
        setReportInitialWeek(week);
        setReportInitialWeekDates(finalWeekDates);
        setReportCategory(type as any);
        setIsOfficialReportOpen(true);
      } finally {
        isSavingReportRef.current = false;
        setIsSavingReport(false);
      }
    };

  // Bottom Sheet Drawer States for Google Sheets Config
  const [drawerActiveTab, setDrawerActiveTab] = useState<'sheets' | 'menu'>('sheets');
  const [inputSheetUrl, setInputSheetUrl] = useState<string>(sheetUrl);
  const [inputApiUrl, setInputApiUrl] = useState<string>(apiUrl);
  const [copiedGasCode, setCopiedGasCode] = useState(false);
  const [isTestingGas, setIsTestingGas] = useState(false);
  const [gasTestResult, setGasTestResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [savedConfigMsg, setSavedConfigMsg] = useState(false);
  const [showScriptPreview, setShowScriptPreview] = useState(false);

  useEffect(() => {
    setInputSheetUrl(sheetUrl);
    setInputApiUrl(apiUrl);
  }, [sheetUrl, apiUrl, isDrawerOpen]);

  const saveSheetsConfigWithAudit = useCallback(
    (newApi: string, newSheet: string) => {
      const trimmedSheet = newSheet.trim();
      const trimmedApi = newApi.trim();
      const prevSheet = sheetUrl;
      const prevApi = apiUrl;
      setSheetUrl(trimmedSheet);
      setStoredString(STORAGE_KEYS.SHEET_URL, trimmedSheet);
      setApiUrl(trimmedApi);
      setStoredString(STORAGE_KEYS.API_URL, trimmedApi);
      setInputSheetUrl(trimmedSheet);
      setInputApiUrl(trimmedApi);
      void logAuditEvent({
        action: 'SHEETS_SYNC',
        targetCollection: 'settings',
        targetId: resolveWardId(activeChannelId),
        itemName: 'การตั้งค่าเชื่อมต่อ Google Sheets / Apps Script',
        category: 'Google Sheets & GAS',
        oldValue: prevSheet || prevApi ? `Sheet: ${prevSheet || '-'} | GAS: ${prevApi || '-'}` : '-',
        newValue: `Sheet: ${trimmedSheet || '-'} | GAS: ${trimmedApi || '-'}`,
        details: { channelId: activeChannelId, sheetUrl: trimmedSheet, apiUrl: trimmedApi },
        currentUser,
      });
    },
    [activeChannelId, apiUrl, currentUser, sheetUrl]
  );

  const handleSaveSheetsConfig = () => {
    saveSheetsConfigWithAudit(inputApiUrl, inputSheetUrl);
    setSavedConfigMsg(true);
    setTimeout(() => setSavedConfigMsg(false), 3000);
  };

  const handleCopyGasCode = async () => {
    try {
      await navigator.clipboard.writeText(GAS_SCRIPT_V5);
      setCopiedGasCode(true);
      setTimeout(() => setCopiedGasCode(false), 4000);
    } catch (e) {
      const ta = document.createElement('textarea');
      ta.value = GAS_SCRIPT_V5;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopiedGasCode(true);
      setTimeout(() => setCopiedGasCode(false), 4000);
    }
  };

  const handleTestGasConnection = async () => {
    if (!inputApiUrl.trim()) {
      setGasTestResult({ ok: false, msg: 'กรุณากรอก Web App URL ของ Google Apps Script ก่อนกดทดสอบ' });
      return;
    }
    setIsTestingGas(true);
    setGasTestResult(null);
    try {
      const res = await testGasConnection(inputApiUrl.trim());
      setGasTestResult({ ok: res.ok, msg: res.message });
    } catch (e: any) {
      setGasTestResult({ ok: false, msg: e?.message || 'ไม่สามารถทดสอบการเชื่อมต่อได้' });
    } finally {
      setIsTestingGas(false);
    }
  };

  // Barcode / TMT / HIS Code Scanner Hook
  const {
    isBarcodeScannerOpen,
    setIsBarcodeScannerOpen,
    scannedItemResult,
    setScannedItemResult,
    scannedDrugQty,
    setScannedDrugQty,
    scannedCheckResult,
    setScannedCheckResult,
    scannedNote,
    setScannedNote,
    handleScanSuccess,
    handleSaveScannedDrug,
    handleSaveScannedCheck,
  } = useScanner({
    drugs,
    equipment,
    lists,
    globalChecks,
    onDrugsChange: handleDrugsChange,
    onToggleCheck: handleToggleCheck,
  });

  // Hierarchical Navigation History Back Stack
  useNavigationHistoryRoot();

  // Priority 1: Nested Popups & Confirmation Dialogs
  useHistoryLayer({
    id: 'nested:preview-image',
    isOpen: Boolean(previewImage),
    priority: 1,
    onClose: () => setPreviewImage(null),
  });
  useHistoryLayer({
    id: 'nested:zoomed-image',
    isOpen: Boolean(zoomedImgUrl),
    priority: 1,
    onClose: () => setZoomedImgUrl(null),
  });
  useHistoryLayer({
    id: 'nested:scanned-item',
    isOpen: Boolean(scannedItemResult),
    priority: 1,
    onClose: () => setScannedItemResult(null),
  });
  useHistoryLayer({
    id: 'nested:pending-pin',
    isOpen: Boolean(pendingPinAction),
    priority: 1,
    onClose: () => setPendingPinAction(null),
  });
  useHistoryLayer({
    id: 'nested:pending-clear',
    isOpen: Boolean(pendingClearCategory),
    priority: 1,
    onClose: () => setPendingClearCategory(null),
  });

  // Priority 2: Main Modals & Drawers
  useHistoryLayer({
    id: 'modal:official-report',
    isOpen: isOfficialReportOpen,
    priority: 2,
    onClose: () => setIsOfficialReportOpen(false),
  });
  useHistoryLayer({
    id: 'modal:profile',
    isOpen: isProfileOpen,
    priority: 2,
    onClose: () => setIsProfileOpen(false),
  });
  useHistoryLayer({
    id: 'modal:settings',
    isOpen: isSettingsOpen,
    priority: 2,
    onClose: () => setIsSettingsOpen(false),
  });
  useHistoryLayer({
    id: 'modal:notification',
    isOpen: isNotificationOpen,
    priority: 2,
    onClose: () => setIsNotificationOpen(false),
  });
  useHistoryLayer({
    id: 'modal:ha-audit',
    isOpen: isHaAuditModalOpen,
    priority: 2,
    onClose: () => setIsHaAuditModalOpen(false),
  });
  useHistoryLayer({
    id: 'modal:admin-center',
    isOpen: isAdminCenterOpen,
    priority: 2,
    onClose: () => setIsAdminCenterOpen(false),
  });
  useHistoryLayer({
    id: 'modal:channel-selector',
    isOpen: isChannelModalOpen,
    priority: 2,
    onClose: () => setIsChannelModalOpen(false),
  });
  useHistoryLayer({
    id: 'modal:barcode-scanner',
    isOpen: isBarcodeScannerOpen,
    priority: 2,
    onClose: () => setIsBarcodeScannerOpen(false),
  });
  useHistoryLayer({
    id: 'modal:main-drawer',
    isOpen: isDrawerOpen,
    priority: 2,
    onClose: () => {
      setDrawerView('main');
      setIsDrawerOpen(false);
    },
  });

  // Priority 1 (nested panels inside drawer): Cloud & Ward Members sub-views
  useHistoryLayer({
    id: 'subview:drawer-cloud',
    isOpen: isDrawerOpen && drawerView === 'cloud',
    priority: 1,
    onClose: () => setDrawerView('main'),
  });
  useHistoryLayer({
    id: 'subview:drawer-friends',
    isOpen: isDrawerOpen && drawerView === 'friends',
    priority: 1,
    onClose: () => setDrawerView('main'),
  });
  useHistoryLayer({
    id: 'subview:floormap-room',
    isOpen:
      (currentView === 'room_check' || currentView === 'eq_overview') &&
      isRoomDrawerOpen,
    priority: 3,
    onClose: () => {
      setIsRoomDrawerOpen(false);
    },
  });

  // Priority 4: Category Views -> back to Dashboard Home
  useHistoryLayer({
    id: 'view:category',
    isOpen: isAuthenticated && currentView !== 'home',
    priority: 4,
    onClose: () => {
      setIsRoomDrawerOpen(false);
      setSelectedRoomId(null);
      setCurrentView('home');
      setIsBottomBarVisible(true);
      setIsTopHeaderVisible(true);
    },
  });

  useEffect(() => {
    if (!previewImage) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPreviewImage(null);
      } else if (
        previewImage.images &&
        previewImage.images.length > 1 &&
        (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
      ) {
        const total = previewImage.images.length;
        const curr = previewImage.currentIndex ?? 0;
        const nextIdx = e.key === 'ArrowRight' ? (curr + 1) % total : (curr - 1 + total) % total;
        const nextImg = previewImage.images[nextIdx];
        setPreviewImage({
          ...previewImage,
          url: nextImg.url,
          label: nextImg.label,
          currentIndex: nextIdx,
        });
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [previewImage]);

  const isTopLevelModalActive = Boolean(
    isOfficialReportOpen ||
    isNotificationOpen ||
    isProfileOpen ||
    isSettingsOpen ||
    isBarcodeScannerOpen ||
    isDrawerOpen ||
    previewImage ||
    zoomedImgUrl ||
    isChannelModalOpen ||
    isAdminCenterOpen ||
    isHaAuditModalOpen ||
    scannedItemResult ||
    pendingClearCategory ||
    pendingPinAction
  );

  const isAnyModalActive = Boolean(isTopLevelModalActive || isExternalModalOpen);

  const shouldShowBottomBar = isBottomBarVisible && !isAnyModalActive;

  const isDark = theme === 'dark';

  // Primary authentication gate: render full-screen LoginScreen whenever unauthenticated
  if (!isAuthenticated) {
    return (
      <LoginScreen
        theme={theme}
        onToggleTheme={toggleTheme}
        firebaseUser={firebaseUser}
        savedProfile={firestoreProfile}
        authReady={authReady}
        isAdmin={isAdmin}
        onGoogleSignIn={signInWithGoogle}
        onConfirmWorkspace={handleConfirmWorkspace}
        onSwitchGoogleAccount={signOut}
        authLoading={authLoading}
        authError={authError}
      />
    );
  }

  return (
    <div
      ref={contentRef}
      className={`min-h-dvh w-full max-w-full overflow-x-clip font-sans relative transition-colors duration-300 ease-out flex flex-col ${
        isDark ? 'bg-[#131314] text-[#E3E3E3]' : 'bg-slate-50 text-slate-900'
      }`}
    >

      <link
        href="https://fonts.googleapis.com/css2?family=Teko:wght@700&display=swap"
        rel="stylesheet"
      />

      {/* Background Video (Soft Ambient Layer) */}
      <div className="fixed inset-0 z-0 overflow-hidden pointer-events-none">
        <video
          autoPlay
          loop
          muted
          playsInline
          className={`w-full h-full object-cover ${
            isDark ? 'opacity-15 brightness-75' : 'opacity-10 brightness-100'
          }`}
        >
          <source
            src="https://assets.mixkit.co/videos/preview/mixkit-surgeons-during-an-operation-41539-large.mp4"
            type="video/mp4"
          />
        </video>
        <div
          className={`absolute inset-0 ${
            isDark
              ? 'bg-gradient-to-b from-[#131314]/85 via-[#131314]/65 to-[#131314]/95'
              : 'bg-gradient-to-b from-slate-50/88 via-slate-50/65 to-slate-50/95'
          }`}
        />
      </div>

      {/* MAIN VIEW CONTENT CONTAINER (Native Document Scroll + overflow-x-clip so sticky sidebars & headers work cleanly across all viewports) */}
      <main className="relative w-full max-w-[1920px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 2xl:px-12 py-4 lg:py-6 flex-1 overflow-x-clip pb-28 md:pb-32">
        {quotaStatus.quotaExceeded && (
          <div className="mb-4 rounded-2xl border border-amber-300 dark:border-amber-500/35 bg-amber-50/95 dark:bg-amber-950/40 px-4 py-3 text-xs sm:text-sm text-amber-900 dark:text-amber-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-start gap-2.5 min-w-0">
              <AlertTriangle className="w-4 h-4 sm:w-5 sm:h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="font-bold">
                  โควตาการเขียนข้อมูล Cloud Firestore ประจำวันเต็มชั่วคราว — ระบบสลับมาบันทึกในหน่วยความจำในเครื่องให้อัตโนมัติแล้ว
                </p>
                <p className="text-xs sm:text-[13px] opacity-90 mt-0.5">
                  ข้อมูลทั้งหมดที่คุณแก้ไขยังคงปลอดภัยในเครื่อง และโควตาฟรีจะรีเซ็ตอัตโนมัติเวลา 15:00 น. (เวลาไทย)
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              <button
                type="button"
                onClick={() => clearQuotaExceededFlag()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>ลองซิงค์อีกครั้ง</span>
              </button>
              <a
                href="https://console.firebase.google.com/project/galvanic-crow-v83d0/firestore/databases/ai-studio-anesthesiacare-980ed80f-6020-4ed3-a9ce-1f56075434f1/data?openUpgradeDialog=true"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white dark:bg-[#282A2C] border border-amber-300 dark:border-amber-500/40 text-amber-900 dark:text-amber-200 font-bold text-xs hover:bg-amber-100/70 dark:hover:bg-[#333537] transition-colors"
              >
                <span>ตรวจสอบ/อัปเกรดแผน</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>
        )}
        {/* Minimalist Single Sticky Sub-view Header */}
        {currentView !== 'home' && (() => {
          const isSearchableSubView =
            currentView === 'drug_check' ||
            currentView === 'bag_check' ||
            currentView === 'cart_check';
          const searchPlaceholder =
            currentView === 'drug_check'
              ? 'ค้นหาชื่อยา, สารน้ำ, บาร์โค้ด...'
              : 'ค้นหาอุปกรณ์, ตำแหน่ง...';
          const isCompactHeader = !isTopHeaderVisible;
          return (
            <div
              className={`sticky top-0 z-40 flex items-center justify-between flex-wrap xl:flex-nowrap bg-white/95 dark:bg-[#131314]/95 backdrop-blur-md -mx-4 sm:-mx-6 lg:-mx-8 xl:-mx-10 2xl:-mx-12 px-4 sm:px-6 lg:px-8 xl:px-10 2xl:px-12 border-b border-slate-200/70 dark:border-white/[0.07] transition-[padding,gap,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] transform-gpu ${
                isCompactHeader
                  ? 'py-1.5 gap-1.5 mb-3 xl:py-2.5 xl:gap-2.5 xl:mb-4'
                  : 'py-2.5 gap-2.5 mb-4'
              } ${
                isRoomDrawerOpen || isExternalModalOpen
                  ? 'opacity-0 pointer-events-none'
                  : 'opacity-100 pointer-events-auto'
              }`}
            >
              <div className="order-1 flex items-center gap-2 min-w-0">
                <button
                  onClick={handleUiBackToHome}
                  type="button"
                  className="flex items-center gap-1 px-2 py-1 -ml-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-[#C4C7C5] dark:hover:text-[#E3E3E3] dark:hover:bg-[#282A2C] font-semibold text-xs sm:text-sm transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                >
                  <ChevronLeft className="w-4 h-4 stroke-[2.25] pointer-events-none" />
                  <span className="pointer-events-none">หน้าหลัก</span>
                </button>

                <span className="h-4 w-px bg-slate-200 dark:bg-white/10 shrink-0 hidden sm:block" aria-hidden="true" />

                <h1 className="text-sm sm:text-base font-bold text-slate-900 dark:text-[#E3E3E3] truncate min-w-0">
                  {currentView === 'drug_check' && 'คลังยา & สารน้ำ'}
                  {currentView === 'room_check' && 'ครุภัณฑ์ห้องผ่าตัด'}
                  {currentView === 'bag_check' && 'กระเป๋าฉุกเฉิน'}
                  {currentView === 'cart_check' && 'รถฉุกเฉิน'}
                  {currentView === 'eq_overview' && 'ภาพรวมครุภัณฑ์วิสัญญี'}
                </h1>
              </div>

              {isSearchableSubView && (
                <>
                  {/* Collapsible Search Row on Mobile Scroll Down (always visible on xl+ single-row bar) */}
                  <div
                    data-open={isTopHeaderVisible ? 'true' : 'false'}
                    className="order-4 w-full xl:order-3 xl:flex-1 xl:min-w-[220px] xl:max-w-[360px] 2xl:max-w-[460px] collapsible-grid xl:!grid-rows-[1fr] xl:!opacity-100 xl:!transform-none"
                  >
                    <div className="collapsible-inner">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <div className="relative flex-1 min-w-0">
                          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-[#A3A8AE]" />
                          <input
                            type="text"
                            value={subViewSearchQuery}
                            onChange={(e) => setSubViewSearchQuery(e.target.value)}
                            placeholder={searchPlaceholder}
                            className="w-full h-8.5 pl-8.5 pr-8 rounded-xl bg-slate-100/80 dark:bg-[#1E1F20] border border-transparent focus:border-slate-300 dark:focus:border-white/20 text-slate-900 dark:text-[#E3E3E3] text-[13px] font-medium outline-none transition placeholder:text-slate-400 dark:placeholder:text-[#A3A8AE]"
                          />
                          {subViewSearchQuery && (
                            <button
                              type="button"
                              onClick={() => setSubViewSearchQuery('')}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-[#E3E3E3] cursor-pointer"
                              aria-label="ล้างคำค้นหา"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                        <div ref={handleSubViewFilterHostRef} className="shrink-0 flex items-center" />
                      </div>
                    </div>
                  </div>

                  <div
                    ref={handleSubViewActionsHostRef}
                    className="order-5 w-full xl:w-auto xl:order-4 flex items-center justify-between xl:justify-end gap-1.5 sm:gap-2 flex-nowrap min-w-0 shrink-0"
                  />
                </>
              )}

              <div className="order-3 xl:order-5 flex items-center gap-1.5 shrink-0">
                {canAccessAdmin && (
                  <button
                    type="button"
                    onClick={() => setIsAdminCenterOpen(true)}
                    className="flex h-8 px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#1E1F20] dark:hover:bg-[#282A2C] text-slate-700 dark:text-[#C4C7C5] items-center justify-center gap-1.5 font-semibold text-xs transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                    title="ศูนย์ควบคุมหลังบ้าน (Admin Center)"
                    aria-label="ศูนย์ควบคุมหลังบ้าน"
                  >
                    <Shield className="w-3.5 h-3.5 pointer-events-none" />
                    <span className="hidden sm:inline pointer-events-none">หลังบ้าน</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsDrawerOpen(true);
                  }}
                  className="hidden md:flex w-8.5 h-8.5 rounded-xl hover:bg-slate-100 dark:hover:bg-[#282A2C] text-slate-600 dark:text-[#C4C7C5] items-center justify-center transition-colors cursor-pointer shrink-0"
                  title="เปิดเมนูระบบและตั้งค่า"
                  aria-label="เปิดเมนูระบบ"
                >
                  <Menu className="w-4 h-4 pointer-events-none" />
                </button>
              </div>
            </div>
          );
        })()}

        <NetworkStatusBanner />

        {/* 1. HOME DASHBOARD */}
        {currentView === 'home' && (
          <div key="home" className="view-enter">
            <ModernDashboard
              currentUser={currentUser}
              drugs={drugs}
              equipment={equipment}
              lists={lists}
              globalChecks={globalChecks}
              expiryAlerts={expiryAlerts}
              unreadBadgeCount={unreadNotificationCount}
              theme={theme}
              onToggleTheme={toggleTheme}
              activeCategory={activeCategory}
              activeCategoryIndex={activeCategoryIndex}
              onSelectCategory={(cat, idx) => setCategoryAndIndex(cat, idx)}
              onOpenChannelSelector={() => setIsChannelModalOpen(true)}
              onNavigate={(view) => {
                if (view === 'drug_check') {
                  setCategoryAndIndex('medicine', 0);
                } else if (view === 'room_check' || view === 'eq_overview') {
                  setSelectedRoomId(null);
                  setCategoryAndIndex('equipment', 1);
                } else if (view === 'bag_check') {
                  setCategoryAndIndex('bag', 2);
                } else if (view === 'cart_check') {
                  setCategoryAndIndex('cart', 3);
                }
                changeView(view as any);
              }}
              onSelectRoom={(roomId) => {
                setSelectedRoomId(roomId);
                setCategoryAndIndex('equipment', 1);
                setIsRoomDrawerOpen(typeof window !== 'undefined' && window.innerWidth < 1024);
                setCurrentView('room_check');
              }}
              onOpenNotifications={() => {
                markAlertsAsRead(expiryAlerts);
                setAlertSyncTick((t) => t + 1);
                setIsNotificationOpen(true);
              }}
              onOpenProfile={() => setIsSettingsOpen(true)}
              onOpenDrawer={() => setIsDrawerOpen(true)}
              onOpenMenu={() => setIsDrawerOpen(true)}
              onOpenReport={() => {
                setReportCategory('eq');
                setIsOfficialReportOpen(true);
              }}
              onOpenSheets={() => {
                if (canAccessAdmin) {
                  setAdminCenterInitialTab('backup');
                  setIsAdminCenterOpen(true);
                } else {
                  triggerGameToast('ยังไม่ได้ตั้งค่าลิงก์ Google Sheets กรุณาติดต่อผู้ดูแลระบบ');
                }
              }}
              sheetUrl={sheetUrl}
              onToggleCheck={handleToggleCheck}
              onOpenBarcodeScan={() => setIsBarcodeScannerOpen(true)}
              overallStats={overallStats}
              canExportSheets={canExportSheets}
              canAccessAdmin={canAccessAdmin}
              onOpenAdminCenter={() => setIsAdminCenterOpen(true)}
              isTopHeaderVisible={isTopHeaderVisible}
            />
          </div>
        )}

        {/* 2. DRUG & INVENTORY CHECK */}
        {currentView === 'drug_check' && (
          <div key="drug_check" className="view-enter">
            <DrugInventoryView
              currentUser={currentUser}
              onBack={handleUiBackToHome}
              sheetUrl={sheetUrl}
              apiUrl={apiUrl}
              drugs={drugs}
              onDrugsChange={handleDrugsChange}
              onOpenPreview={(subCategory, stockFilter) => {
                setReportCategory('drug');
                setReportDrugSubCategory(subCategory || 'all');
                setReportDrugStockFilter(stockFilter || 'all');
                setReportInitialWeekDates(emergencyWeekDates.drug);
                setIsOfficialReportOpen(true);
              }}
              canDelete={canDelete}
              canEditStructure={canEditStructure}
              expiryAlertDays={wardAppRules.expiryAlertDays || 90}
              searchQuery={subViewSearchQuery}
              onSearchQueryChange={setSubViewSearchQuery}
              checks={globalChecks['drug'] || {}}
              onToggleCheck={(itemKey, result, itemName, week, isMass, custom) =>
                handleToggleCheck('drug', itemKey, result, itemName, week, isMass, custom)
              }
              onUpdateNote={(itemKey, note) => handleUpdateNote('drug', itemKey, note)}
              weekDates={emergencyWeekDates.drug}
              onWeekDatesChange={(dates) => handleWeekDatesChange('drug', dates)}
              onClearWeekChecks={(week) => handleClearEmergencyWeek('drug', week)}
              onPassAllWeekChecks={(week, itemTargets) => handlePassAllEmergencyWeek('drug', week, itemTargets)}
              onOpenBarcodeScan={() => setIsBarcodeScannerOpen(true)}
              onZoomImage={(imgUrl) => setZoomedImgUrl(imgUrl)}
              onSaveItemToDb={handleSaveSingleDrugToDb}
              onSaveAllToDb={handleSaveAllDrugsToDb}
              prefillNewBarcode={pendingNewBarcode}
              filterHost={subViewFilterHost}
              actionsHost={subViewActionsHost}
            />
          </div>
        )}

        {/* 3. EMERGENCY BAG CHECK (กระเป๋าฉุกเฉิน Checklist View) */}
        {currentView === 'bag_check' && (
          <div key="bag_check" className="view-enter">
            <EmergencyChecklistView
              type="bag"
              title="ตรวจเช็กกระเป๋าฉุกเฉิน (Emergency Bag)"
              subtitle="ตรวจสอบอุปกรณ์และยาฉุกเฉินประจำกระเป๋า"
              listConfig={lists.bag}
              checks={globalChecks['bag'] || {}}
              onToggleCheck={(itemKey, result, itemName, week, isMass, custom) =>
                handleToggleCheck('bag', itemKey, result, itemName, week, isMass, custom)
              }
              onUpdateNote={(itemKey, note) => handleUpdateNote('bag', itemKey, note)}
              onUpdateExp={(itemKey, exp) => handleUpdateExp('bag', itemKey, exp)}
              onOpenBarcodeScan={() => setIsBarcodeScannerOpen(true)}
              onZoomImage={(imgUrl) => setZoomedImgUrl(imgUrl)}
              onBack={handleUiBackToHome}
              onAddItem={(newItem) => handleAddItem('bag', newItem)}
              onDeleteItem={handleDeleteItem}
              onEditItem={(item) => handleEditItem('bag', item)}
              weekDates={emergencyWeekDates.bag}
              onWeekDatesChange={(dates) => handleWeekDatesChange('bag', dates)}
              onSaveByWeek={(week, dates) => handleSaveEmergencyAndPreview('bag', week, dates)}
              onClearWeekChecks={(week) => handleClearEmergencyWeek('bag', week)}
              onPassAllWeekChecks={(week, itemTargets) => handlePassAllEmergencyWeek('bag', week, itemTargets)}
              isSavingReport={isSavingReport}
              onClearAll={(targetType, skipConfirm) => {
                if (skipConfirm) {
                  return new Promise<void>((resolve) => {
                    guardWithPin('ล้างข้อมูลกระเป๋าฉุกเฉินทั้งหมด', () => {
                      void executeClearInventory(targetType).finally(resolve);
                    });
                  });
                }
                return handleClearInventory(targetType, false);
              }}
              onResetBagToStandard22={canEditStructure ? handleResetBagToStandard22 : undefined}
              canDelete={canDelete}
              canEditStructure={canEditStructure}
              focusItemRequest={pendingFocusAlertItem}
              onFocusItemHandled={() => setPendingFocusAlertItem(null)}
              searchQuery={subViewSearchQuery}
              onSearchQueryChange={setSubViewSearchQuery}
              onSaveItemToDb={(item) => handleSaveSingleChecklistItemToDb('bag', item)}
              onSaveAllToDb={() => handleSaveAllChecklistToDb('bag')}
              filterHost={subViewFilterHost}
              actionsHost={subViewActionsHost}
            />
          </div>
        )}

        {/* 4. CRASH CART CHECK (รถฉุกเฉิน Checklist View) */}
        {currentView === 'cart_check' && (
          <div key="cart_check" className="view-enter">
            <EmergencyChecklistView
              type="cart"
              title="ตรวจเช็กรถฉุกเฉิน (Crash Cart)"
              subtitle="ตรวจสอบอุปกรณ์และยาประจำรถเข็นฉุกเฉินแต่ละชั้น"
              listConfig={lists.cart}
              checks={globalChecks['cart'] || {}}
              onToggleCheck={(itemKey, result, itemName, week, isMass, custom) =>
                handleToggleCheck('cart', itemKey, result, itemName, week, isMass, custom)
              }
              onUpdateNote={(itemKey, note) => handleUpdateNote('cart', itemKey, note)}
              onUpdateExp={(itemKey, exp) => handleUpdateExp('cart', itemKey, exp)}
              onOpenBarcodeScan={() => setIsBarcodeScannerOpen(true)}
              onZoomImage={(imgUrl) => setZoomedImgUrl(imgUrl)}
              onBack={handleUiBackToHome}
              onAddItem={(newItem) => handleAddItem('cart', newItem)}
              onDeleteItem={handleDeleteItem}
              onEditItem={(item) => handleEditItem('cart', item)}
              weekDates={emergencyWeekDates.cart}
              onWeekDatesChange={(dates) => handleWeekDatesChange('cart', dates)}
              onSaveByWeek={(week, dates) => handleSaveEmergencyAndPreview('cart', week, dates)}
              onClearWeekChecks={(week) => handleClearEmergencyWeek('cart', week)}
              onPassAllWeekChecks={(week, itemTargets) => handlePassAllEmergencyWeek('cart', week, itemTargets)}
              isSavingReport={isSavingReport}
              onClearAll={(targetType, skipConfirm) => {
                if (skipConfirm) {
                  return new Promise<void>((resolve) => {
                    guardWithPin('ล้างข้อมูลรถฉุกเฉินทั้งหมด', () => {
                      void executeClearInventory(targetType).finally(resolve);
                    });
                  });
                }
                return handleClearInventory(targetType, false);
              }}
              onResetCartToStandard44={handleResetCartToStandard44}
              canDelete={canDelete}
              canEditStructure={canEditStructure}
              focusItemRequest={pendingFocusAlertItem}
              onFocusItemHandled={() => setPendingFocusAlertItem(null)}
              searchQuery={subViewSearchQuery}
              onSearchQueryChange={setSubViewSearchQuery}
              onSaveItemToDb={(item) => handleSaveSingleChecklistItemToDb('cart', item)}
              onSaveAllToDb={() => handleSaveAllChecklistToDb('cart')}
              filterHost={subViewFilterHost}
              actionsHost={subViewActionsHost}
            />
          </div>
        )}

        {/* 5. ROOM EQUIPMENT CHECK (ผังห้องผ่าตัด FLOOR MAP - Clean Unified Layout) */}
        {(currentView === 'room_check' || currentView === 'eq_overview') && (
          <div key="room_check" className="space-y-4 view-enter">
            <FloorMap
              rooms={ROOMS}
              selectedRoomId={selectedRoomId}
              onSelectRoom={(id) => setSelectedRoomId(id)}
              equipment={equipment}
              globalChecks={globalChecks}
              theme={theme}
              onToggleCheck={handleToggleCheck}
              onUpdateNote={handleUpdateNote}
              onZoomImage={(imgUrl) => setZoomedImgUrl(imgUrl)}
              onOpenReport={handleSaveEquipmentAndPreview}
              onPreviewAndReset={handleConfirmEquipmentPreviewAndReset}
              isDrawerOpen={isRoomDrawerOpen}
              onDrawerOpenChange={handleRoomDrawerOpenChange}
              onEditEquipment={handleEditRoomEquipment}
              canEditStructure={canEditStructure}
              onDeleteEquipment={canDelete ? handleDeleteRoomEquipment : undefined}
              onClearAllEquipment={canDelete ? () => handleClearInventory('ครุภัณฑ์') : undefined}
              onPassAllEquipment={handlePassAllEquipmentThisRound}
              onClearAllEquipmentChecks={handleClearAllEquipmentChecks}
              onResetEquipmentToStandard={
                canEditStructure || hasAdminAccess ? handleResetEquipmentToStandard : undefined
              }
              onSaveItemToDb={handleSaveSingleEquipmentToDb}
              onSaveAllToDb={handleSaveAllEquipmentToDb}
            />
          </div>
        )}
      </main>

      {/* Interactive Bottom Sheet on Mobile, Slide-in Right Drawer Panel on Tablet/Desktop */}
      {shouldRenderDrawer && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center md:items-stretch md:justify-end pointer-events-none"
        >
          {/* Separate Solid Dimming Backdrop (never shares opacity with sheet panel) */}
          <div
            aria-hidden="true"
            className={`fixed inset-0 bg-black/55 transition-opacity duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
              isDrawerMounted
                ? 'opacity-100 pointer-events-auto'
                : 'opacity-0 pointer-events-none'
            }`}
            onClick={(e) => {
              if (e.target !== e.currentTarget) return;
              if (performance.now() - lastDrawerDragEndRef.current < 240) return;
              setIsDrawerOpen(false);
            }}
          />

          <div
            ref={drawerPanelRef}
            className={`relative z-10 w-full max-w-lg md:max-w-[400px] md:w-[380px] h-[88dvh] max-h-[88dvh] md:h-full md:max-h-full rounded-t-[2rem] md:rounded-t-none md:rounded-l-[2rem] flex flex-col border-t border-x md:border-t-0 md:border-l md:border-y-0 shadow-2xl overflow-hidden transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] will-change-transform select-none pointer-events-auto bg-white dark:bg-[#141416] border-neutral-200 dark:border-white/[0.08] text-neutral-900 dark:text-[#E3E3E3] ${
              isDrawerMounted
                ? 'translate-y-0 md:translate-x-0'
                : 'translate-y-full md:translate-y-0 md:translate-x-full'
            }`}
            onClick={(e) => e.stopPropagation()}
            onTouchStart={handleTouchStartDrawer}
            onTouchMove={handleTouchMoveDrawer}
            onTouchEnd={handleTouchEndDrawer}
            onMouseDown={handleMouseDownDrawer}
          >
            {/* Interactive Drag Handle + Header */}
            <div className="md:cursor-default cursor-grab active:cursor-grabbing flex-none bg-white dark:bg-[#141416]">
              <div className="md:hidden w-full pt-3 pb-1 flex justify-center touch-none select-none bg-white dark:bg-[#141416]">
                <div className="w-11 h-1.5 rounded-full bg-neutral-300 dark:bg-white/20 transition-colors" />
              </div>

              {/* Bottom Sheet Header - Static Profile Header Across All Views */}
              <div className="flex justify-between items-center px-5 py-3 border-b border-neutral-200/70 dark:border-white/[0.06] bg-white dark:bg-[#141416]">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsSettingsOpen(true);
                  }}
                  className="flex items-center gap-3 p-1.5 -m-1.5 rounded-2xl transition-colors cursor-pointer text-left group active:opacity-80 hover:bg-neutral-100 dark:hover:bg-[#1C1D1F]"
                  title="คลิกเพื่อแก้ไขรูปโปรไฟล์และข้อมูลผู้ใช้"
                >
                  <div className="relative">
                    <div className="w-10 h-10 rounded-full font-bold flex items-center justify-center text-sm overflow-hidden bg-neutral-900 text-white dark:bg-[#25262A]">
                      {currentUser?.avatarUrl || currentUser?.avatar ? (
                        <img
                          src={(currentUser.avatarUrl || currentUser.avatar) as string}
                          alt={currentUser?.displayName || currentUser?.name || 'User'}
                          className="w-full h-full object-cover"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        (currentUser?.displayName || currentUser?.name)?.charAt(0) || 'A'
                      )}
                    </div>
                    <div className="absolute -bottom-0.5 -right-0.5 w-3 h-3 bg-emerald-400 border-2 rounded-full border-white dark:border-[#141416]" />
                  </div>
                  <div>
                    <h3 className="text-[15px] font-bold leading-none text-neutral-900 dark:text-[#E3E3E3]">
                      {currentUser?.displayName || currentUser?.name || 'ผู้ใช้งาน'}
                    </h3>
                    <span className="text-xs font-medium inline-block mt-1 text-neutral-500 dark:text-[#A3A8AE]">
                      แก้ไขโปรไฟล์
                    </span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsDrawerOpen(false);
                  }}
                  className="hidden md:flex w-8 h-8 rounded-full items-center justify-center transition-colors cursor-pointer shrink-0 bg-neutral-100 hover:bg-neutral-200 text-neutral-600 dark:bg-[#1C1D1F] dark:hover:bg-[#25262A] dark:text-[#C4C7C5]"
                  title="ปิด"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            {/* Menu Content - Two-Pane Horizontal Sliding Track */}
            <div className="flex-1 min-h-0 overflow-hidden relative bg-white dark:bg-[#141416]">
              <div
                className={`absolute inset-0 flex w-[200%] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform ${
                  drawerView === 'main' ? 'translate-x-0' : '-translate-x-1/2'
                }`}
              >
                {/* Pane 0: Main Menu */}
                <div
                  ref={drawerBodyScrollRef}
                  aria-hidden={drawerView !== 'main'}
                  className="w-1/2 h-full p-5 overflow-y-auto overscroll-contain touch-pan-y space-y-2.5 shrink-0"
                >
                  {/* เพื่อนในวอร์ด (Ward Members & Online Presence) */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setLastSubDrawerView('friends');
                      setDrawerView('friends');
                    }}
                    className="w-full flex items-center justify-between gap-3 p-3.5 rounded-2xl text-sm font-semibold transition-[transform,background-color,color] duration-150 cursor-pointer active:scale-[0.985] bg-gradient-to-b from-neutral-50 to-neutral-100/90 hover:from-neutral-100 hover:to-neutral-200/80 text-neutral-900 dark:from-[#1E1F22] dark:to-[#18191B] dark:hover:from-[#25272B] dark:hover:to-[#1E1F22] dark:text-[#E3E3E3] shadow-[inset_0_1px_0_rgba(255,255,255,0.7)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="p-2 rounded-xl shrink-0 bg-white text-neutral-700 dark:bg-[#141416] dark:text-[#C4C7C5]">
                        <Users size={18} />
                      </div>
                      <div className="text-left min-w-0">
                        <div className="truncate">เพื่อนในวอร์ด</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0 tabular-nums text-neutral-700 dark:text-[#D1D5DB]">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                        <span>ออนไลน์ {wardOnlineCount}</span>
                      </span>
                      <ChevronRight size={18} className="text-neutral-400 dark:text-[#A3A8AE] shrink-0" />
                    </div>
                  </button>

                  {/* ระบบคลาวด์ */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setLastSubDrawerView('cloud');
                      setDrawerView('cloud');
                      if (!firebaseTestResult) {
                        void handleTestFirebaseConnection();
                      } else {
                        void fetchStorageUsage();
                      }
                    }}
                    className="w-full flex items-center justify-between gap-3 p-3.5 rounded-2xl text-sm font-semibold transition-[transform,background-color,color] duration-150 cursor-pointer active:scale-[0.985] bg-gradient-to-b from-neutral-50 to-neutral-100/90 hover:from-neutral-100 hover:to-neutral-200/80 text-neutral-900 dark:from-[#1E1F22] dark:to-[#18191B] dark:hover:from-[#25272B] dark:hover:to-[#1E1F22] dark:text-[#E3E3E3] shadow-[inset_0_1px_0_rgba(255,255,255,0.7)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="p-2 rounded-xl shrink-0 bg-white text-neutral-700 dark:bg-[#141416] dark:text-[#C4C7C5]">
                        <Cloud size={18} />
                      </div>
                      <div className="text-left min-w-0">
                        <div className="truncate">ระบบคลาวด์</div>
                        <div className="text-xs font-normal truncate text-neutral-500 dark:text-[#A3A8AE]">
                          {activeChannelId}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${
                          firebaseTestResult?.status === 'offline' || firebaseTestResult?.status === 'error'
                            ? 'text-rose-500 dark:text-rose-400'
                            : 'text-neutral-700 dark:text-[#D1D5DB]'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            firebaseTestResult?.status === 'offline' || firebaseTestResult?.status === 'error'
                              ? 'bg-rose-400'
                              : 'bg-emerald-400'
                          }`}
                        />
                        <span>
                          {firebaseTestResult?.status === 'offline' || firebaseTestResult?.status === 'error'
                            ? 'Offline'
                            : 'Online'}
                        </span>
                      </span>
                      <ChevronRight size={18} className="text-neutral-400 dark:text-[#A3A8AE] shrink-0" />
                    </div>
                  </button>

                  {/* Barcode Scan */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setIsDrawerOpen(false);
                      setIsBarcodeScannerOpen(true);
                    }}
                    className="w-full flex items-center justify-between gap-3 p-3.5 rounded-2xl text-sm font-semibold transition-[transform,background-color,color] duration-150 cursor-pointer active:scale-[0.985] bg-gradient-to-b from-neutral-50 to-neutral-100/90 hover:from-neutral-100 hover:to-neutral-200/80 text-neutral-900 dark:from-[#1E1F22] dark:to-[#18191B] dark:hover:from-[#25272B] dark:hover:to-[#1E1F22] dark:text-[#E3E3E3] shadow-[inset_0_1px_0_rgba(255,255,255,0.7)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="p-2 rounded-xl shrink-0 bg-white text-neutral-700 dark:bg-[#141416] dark:text-[#C4C7C5]">
                        <Barcode size={18} />
                      </div>
                      <div className="text-left min-w-0">
                        <div className="truncate">สแกนบาร์โค้ด</div>
                      </div>
                    </div>
                    <ChevronRight size={18} className="text-neutral-400 dark:text-[#A3A8AE] shrink-0" />
                  </button>

                  {/* PDF Report */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setIsDrawerOpen(false);
                      setReportCategory('eq');
                      setIsOfficialReportOpen(true);
                    }}
                    className="w-full flex items-center justify-between gap-3 p-3.5 rounded-2xl text-sm font-semibold transition-[transform,background-color,color] duration-150 cursor-pointer active:scale-[0.985] bg-gradient-to-b from-neutral-50 to-neutral-100/90 hover:from-neutral-100 hover:to-neutral-200/80 text-neutral-900 dark:from-[#1E1F22] dark:to-[#18191B] dark:hover:from-[#25272B] dark:hover:to-[#1E1F22] dark:text-[#E3E3E3] shadow-[inset_0_1px_0_rgba(255,255,255,0.7)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="p-2 rounded-xl shrink-0 bg-white text-neutral-700 dark:bg-[#141416] dark:text-[#C4C7C5]">
                        <FileText size={18} />
                      </div>
                      <div className="text-left min-w-0">
                        <div className="truncate">รายงาน PDF / A4</div>
                      </div>
                    </div>
                    <ChevronRight size={18} className="text-neutral-400 dark:text-[#A3A8AE] shrink-0" />
                  </button>

                  {/* Google Sheets */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setIsDrawerOpen(false);
                      const safeSheetUrl = sheetUrl?.trim() || '';
                      if (safeSheetUrl && /^https?:\/\//i.test(safeSheetUrl)) {
                        const opened = window.open(safeSheetUrl, '_blank', 'noopener,noreferrer');
                        if (!opened) {
                          navigator.clipboard?.writeText(safeSheetUrl).catch(() => {});
                          triggerGameToast('คัดลอกลิงก์ Google Sheets แล้ว (เบราว์เซอร์บล็อกหน้าต่างใหม่)');
                        }
                      } else if (canAccessAdmin) {
                        setAdminCenterInitialTab('backup');
                        setIsAdminCenterOpen(true);
                      } else {
                        triggerGameToast('ยังไม่ได้ตั้งค่าลิงก์ Google Sheets กรุณาติดต่อผู้ดูแลระบบ');
                      }
                    }}
                    className="w-full flex items-center justify-between gap-3 p-3.5 rounded-2xl text-sm font-semibold transition-[transform,background-color,color] duration-150 cursor-pointer active:scale-[0.985] bg-gradient-to-b from-neutral-50 to-neutral-100/90 hover:from-neutral-100 hover:to-neutral-200/80 text-neutral-900 dark:from-[#1E1F22] dark:to-[#18191B] dark:hover:from-[#25272B] dark:hover:to-[#1E1F22] dark:text-[#E3E3E3] shadow-[inset_0_1px_0_rgba(255,255,255,0.7)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="p-2 rounded-xl shrink-0 bg-white text-neutral-700 dark:bg-[#141416] dark:text-[#C4C7C5]">
                        <FileSpreadsheet size={18} />
                      </div>
                      <div className="text-left min-w-0">
                        <div className="truncate">Google Sheets</div>
                      </div>
                    </div>
                    <ExternalLink size={16} className="text-neutral-400 dark:text-[#A3A8AE] shrink-0" />
                  </button>

                  {/* สลับธีม */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      toggleTheme();
                    }}
                    className="w-full flex items-center justify-between p-3.5 rounded-2xl text-sm font-semibold transition-[transform,background-color,color] duration-150 cursor-pointer active:scale-[0.985] bg-gradient-to-b from-neutral-50 to-neutral-100/90 hover:from-neutral-100 hover:to-neutral-200/80 text-neutral-900 dark:from-[#1E1F22] dark:to-[#18191B] dark:hover:from-[#25272B] dark:hover:to-[#1E1F22] dark:text-[#E3E3E3] shadow-[inset_0_1px_0_rgba(255,255,255,0.7)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]"
                  >
                    <div className="flex items-center gap-3.5">
                      {isDark ? <Moon size={18} className="text-[#C4C7C5]" /> : <Sun size={18} className="text-neutral-700" />}
                      <span>สลับธีม ({isDark ? 'โหมดมืด' : 'โหมดสว่าง'})</span>
                    </div>
                    <span className="text-xs font-medium text-neutral-500 dark:text-[#A3A8AE]">สลับ</span>
                  </button>

                  {/* ออกจากระบบ / เปลี่ยนผู้ใช้งาน */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleLogout();
                    }}
                    className="w-full flex items-center justify-center gap-2 p-3.5 rounded-2xl text-sm font-semibold transition-[transform,background-color,color] duration-150 cursor-pointer active:scale-[0.985] card-surface-bad text-rose-700 dark:text-rose-300"
                  >
                    <LogOut size={18} />
                    <span>ออกจากระบบ / เปลี่ยนผู้ใช้งาน</span>
                  </button>
                </div>

                {/* Pane 1: Subview (Friends or Cloud) */}
                {(() => {
                  const activeSub = drawerView === 'main' ? lastSubDrawerView : drawerView;
                  return (
                    <div
                      aria-hidden={drawerView === 'main'}
                      className="w-1/2 h-full flex flex-col min-h-0 shrink-0"
                    >
                      <div className="flex items-center gap-2.5 px-5 py-2.5 border-b border-neutral-200/70 dark:border-white/[0.06] shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDrawerView('main');
                          }}
                          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer active:scale-95 shrink-0 bg-neutral-100 hover:bg-neutral-200 text-neutral-700 dark:bg-[#1C1D1F] dark:hover:bg-[#25262A] dark:text-[#E3E3E3]"
                        >
                          <ArrowLeft size={15} />
                          <span>ย้อนกลับ</span>
                        </button>
                        <div className="flex items-center gap-2 min-w-0">
                          {activeSub === 'friends' ? (
                            <Users size={15} className="text-neutral-700 dark:text-[#C4C7C5] shrink-0" />
                          ) : (
                            <Cloud size={15} className="text-neutral-700 dark:text-[#C4C7C5] shrink-0" />
                          )}
                          <h3 className="text-xs font-bold truncate text-neutral-900 dark:text-[#E3E3E3]">
                            {activeSub === 'friends'
                              ? `เพื่อนในวอร์ด (${wardMembers.length})`
                              : 'ระบบ Cloud & การเชื่อมต่อ'}
                          </h3>
                        </div>
                      </div>

                      {activeSub === 'friends' ? (
                        <div className="flex-1 flex flex-col min-h-0 bg-white dark:bg-[#141416]">
                          <WardMembersPanel
                            members={wardMembers}
                            currentUserUid={activePresenceUid}
                            wardName={activeChannel?.name}
                            wardId={resolveWardId(activeChannelId)}
                            isDark={isDark}
                          />
                        </div>
                      ) : (
                        <div
                          ref={drawerView === 'cloud' ? drawerBodyScrollRef : undefined}
                          className="p-5 overflow-y-auto flex-1 min-h-0 overscroll-contain touch-pan-y space-y-3.5 bg-white dark:bg-[#141416]"
                        >
                          {/* Google Sign-In / Sign-Out Card */}
                          <div className="p-4 rounded-2xl transition-colors bg-neutral-100/80 dark:bg-[#1C1D1F]">
                            {isAuthenticated && firebaseUser ? (
                              <div className="space-y-2.5">
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    {firebaseUser.photoURL ? (
                                      <img
                                        src={firebaseUser.photoURL}
                                        alt={firebaseUser.displayName || 'Google Avatar'}
                                        className="w-8 h-8 rounded-full shrink-0"
                                      />
                                    ) : (
                                      <div className="w-8 h-8 rounded-full bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">
                                        <ShieldCheck size={16} />
                                      </div>
                                    )}
                                    <div className="min-w-0">
                                      <p className="text-xs font-semibold dark:text-[#E3E3E3] truncate">
                                        {firebaseUser.displayName || currentUser.name}
                                      </p>
                                      <p className="text-xs text-neutral-500 dark:text-[#A3A8AE] truncate">
                                        {firebaseUser.email}
                                      </p>
                                    </div>
                                  </div>
                                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 shrink-0">
                                    {isAdmin ? 'Admin' : 'Google'}
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  disabled={authLoading}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void handleLogout();
                                  }}
                                  className="w-full py-2 px-3 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 dark:bg-[#221b1c] dark:hover:bg-[#2b2123] dark:text-rose-300 text-xs font-bold transition cursor-pointer disabled:opacity-50"
                                >
                                  {authLoading ? 'กำลังออกจากระบบ...' : 'ออกจากระบบบัญชี Google'}
                                </button>
                              </div>
                            ) : (
                              <div className="space-y-2.5">
                                <div className="flex items-center gap-2.5">
                                  <div className="p-2 rounded-xl bg-white text-neutral-700 dark:bg-[#141416] dark:text-[#C4C7C5] shrink-0">
                                    <Cloud size={16} />
                                  </div>
                                  <p className="text-xs font-bold dark:text-[#E3E3E3]">
                                    ห้องวอร์ด {activeChannelId}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  disabled={authLoading}
                                  onClick={async (e) => {
                                    e.stopPropagation();
                                    const user = await signInWithGoogle();
                                    if (user) {
                                      await handleTestFirebaseConnection();
                                    }
                                  }}
                                  className="w-full py-2 px-3 rounded-xl bg-white hover:bg-neutral-200 dark:bg-[#282A2C] dark:hover:bg-[#333538] text-neutral-800 dark:text-[#E3E3E3] text-xs font-bold transition active:scale-95 cursor-pointer disabled:opacity-50"
                                >
                                  {authLoading ? 'กำลังเชื่อมต่อ...' : 'เข้าสู่ระบบด้วย Google'}
                                </button>
                              </div>
                            )}
                            {authError && (
                              <p className="mt-2 text-xs font-semibold text-rose-500">{authError}</p>
                            )}
                          </div>

                          {/* สถานะคลาวด์ & การซิงค์ข้อมูล */}
                          <div className="p-4 rounded-2xl transition-colors bg-neutral-100/80 dark:bg-[#1C1D1F]">
                            <div className="flex items-center justify-between mb-3">
                              <div className="flex items-center gap-2.5">
                                <div className="p-2 rounded-xl bg-white text-neutral-700 dark:bg-[#141416] dark:text-[#C4C7C5]">
                                  <RefreshCw size={18} className={isTestingFirebase ? 'animate-spin' : ''} />
                                </div>
                                <p className="text-xs font-bold dark:text-[#E3E3E3]">สถานะคลาวด์ ({activeChannelId})</p>
                              </div>
                              <span
                                className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                                  firebaseTestResult
                                    ? firebaseTestResult.ok
                                      ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                                      : 'bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
                                    : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                                }`}
                              >
                                {firebaseTestResult
                                  ? firebaseTestResult.ok
                                    ? 'Online'
                                    : firebaseTestResult.status === 'offline'
                                    ? 'Offline'
                                    : 'Error'
                                  : 'Online'}
                              </span>
                            </div>

                            {firebaseTestResult && (
                              <div
                                className={`mb-2.5 p-2.5 rounded-xl text-xs font-bold flex items-start gap-2 ${
                                  firebaseTestResult.ok
                                    ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                                    : firebaseTestResult.status === 'needs_auth'
                                    ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                                    : 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
                                }`}
                              >
                                {firebaseTestResult.ok ? (
                                  <Check size={14} className="mt-0.5 shrink-0" />
                                ) : firebaseTestResult.status === 'needs_auth' ? (
                                  <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                                ) : (
                                  <X size={14} className="mt-0.5 shrink-0" />
                                )}
                                <span>{firebaseTestResult.msg}</span>
                              </div>
                            )}

                            <button
                              type="button"
                              disabled={isTestingFirebase}
                              onClick={handleTestFirebaseConnection}
                              className="w-full flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 dark:bg-[#282A2C] dark:hover:bg-[#333538] text-white dark:text-[#E3E3E3] text-xs font-bold transition active:scale-95 disabled:opacity-50 cursor-pointer"
                            >
                              <RefreshCw size={14} className={isTestingFirebase ? 'animate-spin' : ''} />
                              <span>{isTestingFirebase ? 'กำลังทดสอบ...' : 'ทดสอบการเชื่อมต่อ'}</span>
                            </button>

                            <a
                              href={`https://console.firebase.google.com/project/galvanic-crow-v83d0/firestore/databases/ai-studio-anesthesiacare-980ed80f-6020-4ed3-a9ce-1f56075434f1/data`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="mt-2 w-full flex items-center justify-center gap-1.5 py-2 rounded-xl bg-white dark:bg-[#141416] hover:bg-neutral-200 dark:hover:bg-[#25262A] text-neutral-700 dark:text-[#D1D5DB] text-xs font-bold transition cursor-pointer"
                            >
                              <ExternalLink size={13} />
                              <span>เปิด Firebase Console</span>
                            </a>
                          </div>

                          {/* พื้นที่จัดเก็บข้อมูล (Cloud Storage) */}
                          <div className={`p-4 rounded-2xl transition-colors space-y-3.5 ${isDark ? 'bg-[#1C1D1F]' : 'bg-neutral-100/80'}`}>
                            {(() => {
                              const formatStorageUsed = (bytes?: number, fallbackMB = 0) => {
                                const safeBytes =
                                  typeof bytes === 'number' && Number.isFinite(bytes) && bytes >= 0
                                    ? bytes
                                    : Math.max(0, fallbackMB * 1024 * 1024);
                                if (safeBytes < 1024 * 1024) {
                                  return `${(safeBytes / 1024).toFixed(2)} KB`;
                                }
                                return `${(safeBytes / (1024 * 1024)).toFixed(2)} MB`;
                              };

                              const formatPercent = (pct: number) => {
                                if (!pct || pct <= 0) return '0%';
                                if (pct < 0.01) return `${pct.toFixed(3)}%`;
                                return `${pct.toFixed(2)}%`;
                              };

                              const getBarColorClass = (pct: number, normalClass: string) => {
                                if (pct > 90) return 'bg-rose-500';
                                if (pct > 70) return 'bg-amber-500';
                                return normalClass;
                              };

                              const fb = storageUsage?.firebase || {
                                usedBytes: 0,
                                usedKB: 0,
                                usedMB: 0,
                                totalMB: 1024,
                                percent: 0,
                                docCount: 0,
                              };
                              const fbStorage = storageUsage?.firebaseStorage || {
                                usedBytes: 0,
                                usedKB: 0,
                                usedMB: 0,
                                totalMB: 5120,
                                percent: 0,
                                fileCount: 0,
                                mode: 'inline' as const,
                                bucketAvailable: false,
                              };
                              const gh = storageUsage?.github || {
                                usedBytes: 0,
                                usedKB: 0,
                                usedMB: 0,
                                totalMB: 1024,
                                percent: 0,
                                repoName: 'time165311-bot/checktest',
                              };

                              const fbBytes = fb.usedBytes ?? Math.round((fb.usedMB || 0) * 1024 * 1024);
                              const fbStorageBytes = fbStorage.usedBytes ?? Math.round((fbStorage.usedMB || 0) * 1024 * 1024);
                              const isBucketAvailable = fbStorage.mode === 'bucket' && fbStorage.bucketAvailable !== false;
                              const totalFirebaseBytes = isBucketAvailable ? fbBytes + fbStorageBytes : fbBytes;
                              const ghBytes = gh.usedBytes ?? Math.round((gh.usedMB || 0) * 1024 * 1024);

                              const fbBarColor = getBarColorClass(fb.percent, 'bg-emerald-500/80');
                              const fbStorageBarColor = getBarColorClass(fbStorage.percent, 'bg-neutral-500 dark:bg-[#8E918F]');
                              const ghBarColor = getBarColorClass(gh.percent, 'bg-neutral-700 dark:bg-[#C4C7C5]');

                              return (
                                <>
                                  <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-2.5 min-w-0">
                                      <div className={`p-2 rounded-xl shrink-0 ${isDark ? 'bg-[#141416] text-[#C4C7C5]' : 'bg-white text-neutral-700'}`}>
                                        <HardDrive size={16} />
                                      </div>
                                      <div className="min-w-0">
                                        <p className="text-xs font-bold dark:text-[#E3E3E3] truncate">
                                          พื้นที่จัดเก็บข้อมูล
                                        </p>
                                        <p className="text-xs text-neutral-500 dark:text-[#A3A8AE] truncate tabular-nums">
                                          {storageUsage ? `Firebase ${formatStorageUsed(totalFirebaseBytes)}` : 'Firestore & GitHub'}
                                        </p>
                                      </div>
                                    </div>
                                    <button
                                      type="button"
                                      disabled={isLoadingStorage}
                                      onClick={() => void fetchStorageUsage()}
                                      className={`p-2 rounded-xl text-xs font-bold transition cursor-pointer disabled:opacity-50 shrink-0 ${
                                        isDark
                                          ? 'bg-[#141416] text-[#C4C7C5] hover:bg-[#25262A]'
                                          : 'bg-white text-neutral-600 hover:bg-neutral-200'
                                      }`}
                                      title="รีเฟรชยอดความจุล่าสุด"
                                    >
                                      <RefreshCw size={13} className={isLoadingStorage ? 'animate-spin' : ''} />
                                    </button>
                                  </div>

                                  <div className="space-y-3">
                                    <div className={`p-3 rounded-xl space-y-1.5 ${isDark ? 'bg-[#141416]' : 'bg-white'}`}>
                                      <div className="flex items-center justify-between gap-2 text-xs">
                                        <span className="font-bold flex items-center gap-1.5 text-neutral-800 dark:text-[#E3E3E3]">
                                          <Database size={13} className="text-emerald-500 shrink-0" />
                                          <span>Firestore</span>
                                        </span>
                                        <span className="font-bold tabular-nums text-neutral-600 dark:text-[#D1D5DB] text-right">
                                          {isLoadingStorage && !storageUsage
                                            ? 'กำลังคำนวณ...'
                                            : `${formatStorageUsed(fbBytes, fb.usedMB)} / ${fb.totalMB.toLocaleString()} MB (${formatPercent(fb.percent)})`}
                                        </span>
                                      </div>
                                      <div className="w-full h-1.5 rounded-full bg-neutral-200 dark:bg-white/10 overflow-hidden">
                                        <div
                                          className={`h-full rounded-full transition-[width] duration-300 ${fbBarColor}`}
                                          style={{ width: `${Math.min(100, Math.max(fbBytes > 0 ? 2 : 0, fb.percent))}%` }}
                                        />
                                      </div>
                                      <div className="flex items-center justify-between text-xs text-neutral-500 dark:text-[#A3A8AE]">
                                        <span className="tabular-nums">{fb.docCount.toLocaleString()} รายการ</span>
                                        <span>1 GB</span>
                                      </div>
                                      {fb.error && (
                                        <p className="text-xs font-medium text-amber-600 dark:text-amber-400">
                                          {fb.error}
                                        </p>
                                      )}
                                    </div>

                                    <div className={`p-3 rounded-xl space-y-1.5 ${isDark ? 'bg-[#141416]' : 'bg-white'}`}>
                                      <div className="flex items-center justify-between gap-2 text-xs">
                                        <span className="font-bold flex items-center gap-1.5 text-neutral-800 dark:text-[#E3E3E3]">
                                          <ImageIcon size={13} className="text-neutral-500 dark:text-[#A3A8AE] shrink-0" />
                                          <span>Media</span>
                                        </span>
                                        <span className="font-bold tabular-nums text-neutral-600 dark:text-[#D1D5DB] text-right">
                                          {isLoadingStorage && !storageUsage
                                            ? 'กำลังคำนวณ...'
                                            : `${formatStorageUsed(fbStorageBytes, fbStorage.usedMB)} / ${fbStorage.totalMB.toLocaleString()} MB (${formatPercent(fbStorage.percent)})`}
                                        </span>
                                      </div>
                                      <div className="w-full h-1.5 rounded-full bg-neutral-200 dark:bg-white/10 overflow-hidden">
                                        <div
                                          className={`h-full rounded-full transition-[width] duration-300 ${fbStorageBarColor}`}
                                          style={{ width: `${Math.min(100, Math.max(fbStorageBytes > 0 ? 2 : 0, fbStorage.percent))}%` }}
                                        />
                                      </div>
                                      <div className="flex items-center justify-between text-xs text-neutral-500 dark:text-[#A3A8AE]">
                                        <span className="tabular-nums">{fbStorage.fileCount.toLocaleString()} ไฟล์</span>
                                        <span>Firestore</span>
                                      </div>
                                    </div>

                                    <div className={`p-3 rounded-xl space-y-1.5 ${isDark ? 'bg-[#141416]' : 'bg-white'}`}>
                                      <div className="flex items-center justify-between gap-2 text-xs">
                                        <span className="font-bold flex items-center gap-1.5 text-neutral-800 dark:text-[#E3E3E3] truncate">
                                          <GitBranch size={13} className="text-neutral-500 dark:text-[#A3A8AE] shrink-0" />
                                          <span className="truncate">GitHub</span>
                                        </span>
                                        <span className="font-bold tabular-nums text-neutral-600 dark:text-[#D1D5DB] shrink-0">
                                          {isLoadingStorage && !storageUsage
                                            ? 'กำลังโหลด...'
                                            : `${formatStorageUsed(ghBytes, gh.usedMB)} / ${gh.totalMB.toLocaleString()} MB (${formatPercent(gh.percent)})`}
                                        </span>
                                      </div>
                                      <div className="w-full h-1.5 rounded-full bg-neutral-200 dark:bg-white/10 overflow-hidden">
                                        <div
                                          className={`h-full rounded-full transition-[width] duration-300 ${ghBarColor}`}
                                          style={{ width: `${Math.min(100, Math.max(ghBytes > 0 ? 2 : 0, gh.percent))}%` }}
                                        />
                                      </div>
                                      <div className="flex items-center justify-between gap-2 text-xs text-neutral-500 dark:text-[#A3A8AE]">
                                        <span className="truncate">{gh.repoName}</span>
                                        <span className="shrink-0">
                                          {gh.fetchedAt
                                            ? `${new Date(gh.fetchedAt).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })}`
                                            : '1 GB'}
                                        </span>
                                      </div>
                                      {gh.error && (
                                        <p className="text-xs font-medium text-amber-600 dark:text-amber-400">
                                          {gh.error}
                                        </p>
                                      )}
                                    </div>
                                  </div>
                                </>
                              );
                            })()}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ONE UI BOTTOM NAVIGATION BAR */}
      <BottomBar
        currentView={currentView}
        theme={theme}
        sheetUrl={sheetUrl}
        onToggleTheme={toggleTheme}
        onNavigate={(view) => changeView(view as any)}
        onOpenReport={() => {
          setReportCategory('eq');
          setIsOfficialReportOpen(true);
        }}
        onOpenGoogleSheet={() => {
          if (canAccessAdmin) {
            setAdminCenterInitialTab('backup');
            setIsAdminCenterOpen(true);
          } else {
            setDrawerActiveTab('menu');
            setDrawerView('main');
            setIsDrawerOpen(true);
          }
        }}
        onOpenDrawer={() => {
          setDrawerActiveTab('menu');
          setIsDrawerOpen(true);
        }}
        onOpenBarcodeScanner={() => setIsBarcodeScannerOpen(true)}
        isDrawerOpen={isDrawerOpen}
        isVisible={shouldShowBottomBar}
        canExportSheets={canExportSheets}
      />

      {/* FULLSCREEN IMAGE LIGHTBOX PREVIEW MODAL */}
      {previewImage && (
        <div
          className="fixed inset-0 z-[60] bg-black/92 flex items-center justify-center p-4 animate-in fade-in"
          onClick={() => setPreviewImage(null)}
        >
          {/* Top Bar: Counter / Label & Close X */}
          <div className="fixed top-4 left-4 right-4 flex items-center justify-between gap-3 pointer-events-none">
            <div className="pointer-events-auto flex items-center gap-2 max-w-[75vw]">
              {previewImage.images && previewImage.images.length > 1 && (
                <span className="px-3 py-1.5 rounded-full bg-white/15 border border-white/20 text-white text-xs font-bold tabular-nums shrink-0">
                  รูปที่ {(previewImage.currentIndex ?? 0) + 1} / {previewImage.images.length}
                </span>
              )}
              {previewImage.label && (
                <span className="px-3 py-1.5 rounded-full bg-black/60 border border-white/15 text-slate-200 text-xs truncate">
                  {previewImage.label}
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setPreviewImage(null);
              }}
              className="pointer-events-auto p-2.5 rounded-full bg-white/15 hover:bg-white/30 text-white border border-white/20 shadow-lg cursor-pointer transition active:scale-90"
              title="ปิดรูปภาพ"
            >
              <X size={20} />
            </button>
          </div>

          {/* Left Navigation Arrow */}
          {previewImage.images && previewImage.images.length > 1 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                const list = previewImage.images!;
                const curr = previewImage.currentIndex ?? 0;
                const prevIdx = (curr - 1 + list.length) % list.length;
                const prevItem = list[prevIdx];
                setPreviewImage({
                  ...previewImage,
                  url: prevItem.url,
                  label: prevItem.label,
                  currentIndex: prevIdx,
                });
              }}
              className="fixed left-3 sm:left-6 top-1/2 -translate-y-1/2 z-10 p-2.5 sm:p-3 rounded-full bg-white/15 hover:bg-white/30 text-white border border-white/20 shadow-xl cursor-pointer transition active:scale-90"
              title="รูปก่อนหน้า"
            >
              <ChevronLeft size={24} />
            </button>
          )}

          {/* Full-resolution Image */}
          <img
            src={previewImage.url}
            alt={previewImage.label || 'Preview'}
            onClick={(e) => e.stopPropagation()}
            className="object-contain max-h-[85vh] max-w-[95vw] rounded-2xl shadow-2xl border border-white/10 select-none"
          />

          {/* Right Navigation Arrow */}
          {previewImage.images && previewImage.images.length > 1 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                const list = previewImage.images!;
                const curr = previewImage.currentIndex ?? 0;
                const nextIdx = (curr + 1) % list.length;
                const nextItem = list[nextIdx];
                setPreviewImage({
                  ...previewImage,
                  url: nextItem.url,
                  label: nextItem.label,
                  currentIndex: nextIdx,
                });
              }}
              className="fixed right-3 sm:right-6 top-1/2 -translate-y-1/2 z-10 p-2.5 sm:p-3 rounded-full bg-white/15 hover:bg-white/30 text-white border border-white/20 shadow-xl cursor-pointer transition active:scale-90"
              title="รูปถัดไป"
            >
              <ChevronRight size={24} />
            </button>
          )}
        </div>
      )}

      {/* ZOOMED IMAGE PREVIEW MODAL WITH ROTATION AND SAVE */}
      {zoomedImgUrl && (
        <ImageModal
          isOpen={!!zoomedImgUrl}
          imageUrl={zoomedImgUrl}
          onClose={() => setZoomedImgUrl(null)}
          onSave={handleSaveRotatedImage}
        />
      )}

      {/* SYSTEM MODALS */}
      {isOfficialReportOpen && (
        <OfficialReportModal
          isOpen={isOfficialReportOpen}
          onClose={() => {
            setIsOfficialReportOpen(false);
            setReportInitialWeek(undefined);
            setReportInitialWeekDates(undefined);
            setReportInitialRoundId(undefined);
            setReportDrugSubCategory('all');
            setReportDrugStockFilter('all');
          }}
          initialCategory={reportCategory}
          initialDrugSubCategory={reportDrugSubCategory}
          initialDrugStockFilter={reportDrugStockFilter}
          initialRoundId={reportInitialRoundId}
          initialWeek={reportInitialWeek}
          initialWeekDates={reportInitialWeekDates}
          eqItems={formattedEqItems}
          bagItems={formattedBagItems}
          cartItems={formattedCartItems}
          items={formattedEqItems}
          drugs={drugs}
          apiUrl={apiUrl}
          sheetUrl={sheetUrl}
          currentUser={currentUser}
          historyRecords={historyRecords}
          onDeleteHistoryRecord={async (recId, recCategory) => {
            setHistoryRecords((prev) => prev.filter((r) => r.id !== recId));
            await deleteInspectionFromFirebase(recId, activeChannelId);
            const targetCat = recCategory || reportCategory;
            setIsOfficialReportOpen(false);
            setReportInitialWeek(undefined);
            setReportInitialWeekDates(undefined);
            setReportInitialRoundId(undefined);
            if (targetCat === 'bag') {
              setCategoryAndIndex('bag', 2);
              changeView('bag_check');
            } else if (targetCat === 'cart') {
              setCategoryAndIndex('cart', 3);
              changeView('cart_check');
            } else if (targetCat === 'drug') {
              setCategoryAndIndex('medicine', 0);
              changeView('drug_check');
            } else {
              setCategoryAndIndex('equipment', 1);
              changeView('room_check');
            }
            triggerGameToast('ลบประวัติเรียบร้อย!');
          }}
          onDeleteAllHistoryRecords={async (category, recordIds) => {
            if (!recordIds || recordIds.length === 0) return;
            const idSet = new Set(recordIds);
            setHistoryRecords((prev) => prev.filter((r) => !idSet.has(r.id)));
            await deleteBatchInspectionsFromFirebase(recordIds, activeChannelId);
            setIsOfficialReportOpen(false);
            setReportInitialWeek(undefined);
            setReportInitialWeekDates(undefined);
            setReportInitialRoundId(undefined);
            if (category === 'bag') {
              setCategoryAndIndex('bag', 2);
              changeView('bag_check');
            } else if (category === 'cart') {
              setCategoryAndIndex('cart', 3);
              changeView('cart_check');
            } else if (category === 'drug') {
              setCategoryAndIndex('medicine', 0);
              changeView('drug_check');
            } else {
              setCategoryAndIndex('equipment', 1);
              changeView('room_check');
            }
            triggerGameToast('ลบประวัติทั้งหมดเรียบร้อย!');
          }}
        />
      )}

      {/* HA / JCI AUDIT REPORT & ACTIVITY TRAIL MODAL */}
      <HaAuditReportModal
        isOpen={isHaAuditModalOpen}
        onClose={() => setIsHaAuditModalOpen(false)}
        currentUser={currentUser}
        drugs={drugs}
        equipment={equipment}
        activeChannelName={activeChannel?.name || 'ห้องผ่าตัด OR (Master)'}
        wardId={activeChannelId}
      />

      {isBarcodeScannerOpen && (
        <BarcodeScannerModal
          isOpen={isBarcodeScannerOpen}
          onClose={() => setIsBarcodeScannerOpen(false)}
          onScanSuccess={handleScanSuccess}
        />
      )}

      {/* ⚠️ Bulk Clear Inventory Confirmation Modal */}
      {pendingClearCategory && (() => {
        const q = pendingClearCategory.toLowerCase();
        const displayCategoryName =
          q === 'cart' || q.includes('รถ')
            ? 'รถฉุกเฉิน'
            : q === 'bag' || q.includes('เป๋า') || q.includes('กระเป๋า')
            ? 'กระเป๋าฉุกเฉิน'
            : q.includes('drug') || q.includes('ยา')
            ? 'คลังยาและสารน้ำ'
            : q.includes('equipment') || q.includes('ครุ')
            ? 'ครุภัณฑ์ห้องผ่าตัด'
            : pendingClearCategory;
        return (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/60 animate-in fade-in duration-150">
            <div className="w-full max-w-md bg-white dark:bg-[#1E2024] rounded-3xl p-6 pb-7 shadow-2xl border border-rose-500/30 space-y-4">
              <div className="flex items-center gap-3 text-rose-500">
                <div className="p-3 rounded-2xl bg-rose-500/10">
                  <AlertTriangle className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-900 dark:text-white">ยืนยันการล้างข้อมูลยกชุด</h3>
                  <p className="text-xs text-rose-500 font-semibold">การกระทำนี้จะลบข้อมูลและไม่สามารถย้อนกลับได้</p>
                </div>
              </div>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                คุณต้องการล้างรายการทั้งหมดในหมวด <span className="font-bold text-rose-600 dark:text-rose-400">"{displayCategoryName}"</span> หรือไม่? ข้อมูลจะถูกลบและบันทึกในประวัติการแก้ไข
              </p>
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                  พิมพ์คำว่า <span className="font-bold text-rose-600 dark:text-rose-400">ลบทั้งหมด</span> เพื่อยืนยัน
                </label>
                <input
                  type="text"
                  value={clearCategoryConfirmText}
                  onChange={(e) => setClearCategoryConfirmText(e.target.value)}
                  placeholder="ลบทั้งหมด"
                  disabled={isClearingCategory}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-rose-500 disabled:opacity-50"
                />
              </div>
              <div className="flex gap-3 pt-2">
                <button
                  disabled={isClearingCategory}
                  onClick={() => {
                    setClearCategoryConfirmText('');
                    setPendingClearCategory(null);
                  }}
                  className="flex-1 py-2.5 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-bold hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-40"
                >
                  ยกเลิก
                </button>
                <button
                  disabled={clearCategoryConfirmText.trim() !== 'ลบทั้งหมด' || isClearingCategory}
                  onClick={() => {
                    if (clearCategoryConfirmText.trim() !== 'ลบทั้งหมด' || isClearingCategory) return;
                    const targetCat = pendingClearCategory;
                    setClearCategoryConfirmText('');
                    guardWithPin(`ล้างข้อมูลหมวด "${displayCategoryName}"`, () => {
                      setIsClearingCategory(true);
                      void executeClearInventory(targetCat).finally(() => {
                        setIsClearingCategory(false);
                      });
                    });
                  }}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold transition-colors shadow-lg shadow-rose-600/30 cursor-pointer"
                >
                  {isClearingCategory ? 'กำลังลบ...' : 'ยืนยันการลบ'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* 📱 Barcode Quick Action Sheet Modal */}
      {scannedItemResult && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/60 animate-in fade-in duration-150">
          <div className="w-full max-w-lg bg-white dark:bg-[#18191b] rounded-3xl p-6 pb-7 shadow-2xl border border-neutral-200 dark:border-white/10 space-y-5">
            {/* Header */}
            <div className="flex items-center justify-between pb-3 border-b border-neutral-200 dark:border-white/[0.08]">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-2xl bg-neutral-100 dark:bg-[#25262A] text-neutral-700 dark:text-[#C4C7C5]">
                  <Barcode className="w-6 h-6" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-full bg-neutral-100 dark:bg-[#25262A] text-neutral-600 dark:text-[#C4C7C5]">
                      {scannedItemResult.code}
                    </span>
                    {scannedItemResult.found ? (
                      <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-500 flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" /> พบข้อมูล
                      </span>
                    ) : (
                      <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-500">
                        ไม่พบในระบบ
                      </span>
                    )}
                  </div>
                  <h3 className="text-base font-bold text-neutral-900 dark:text-[#E3E3E3] mt-1">
                    ผลการสแกนบาร์โค้ด
                  </h3>
                </div>
              </div>
              <button
                onClick={() => setScannedItemResult(null)}
                className="p-2 hover:bg-neutral-100 dark:hover:bg-[#25262A] rounded-full text-neutral-400 hover:text-neutral-600 dark:hover:text-[#E3E3E3] transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Content when Found */}
            {scannedItemResult.found ? (
              <div className="space-y-4">
                <div className="p-4 rounded-2xl bg-neutral-50 dark:bg-[#141416] border border-neutral-200/80 dark:border-white/[0.07]">
                  <div className="flex items-center gap-2 mb-1.5">
                    <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-neutral-200/70 text-neutral-800 dark:bg-[#25262A] dark:text-[#E3E3E3]">
                      {scannedItemResult.type === 'drug' && 'คลังยาและสารน้ำ'}
                      {scannedItemResult.type === 'equipment' && `ครุภัณฑ์ประจำห้อง (${scannedItemResult.roomId?.toUpperCase()})`}
                      {scannedItemResult.type === 'bag' && 'กระเป๋าฉุกเฉิน'}
                      {scannedItemResult.type === 'cart' && 'รถฉุกเฉิน'}
                    </span>
                    {scannedItemResult.groupName && (
                      <span className="text-xs text-neutral-500 dark:text-[#A3A8AE]">
                        • {scannedItemResult.groupName}
                      </span>
                    )}
                  </div>
                  <h4 className="text-lg font-bold text-neutral-900 dark:text-[#E3E3E3]">
                    {scannedItemResult.item?.name}
                  </h4>
                  {scannedItemResult.item?.spec && (
                    <p className="text-xs text-neutral-500 dark:text-[#A3A8AE] mt-0.5">
                      ขนาด/สเปก: {scannedItemResult.item.spec}
                    </p>
                  )}
                  {scannedItemResult.item?.exp && (
                    <p className="text-xs text-amber-600 dark:text-amber-400 mt-1 font-semibold">
                      วันหมดอายุ: {scannedItemResult.item.exp}
                    </p>
                  )}
                </div>

                {/* Drug Quick Stock Adjustment */}
                {scannedItemResult.type === 'drug' && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold text-neutral-700 dark:text-[#D1D5DB]">
                        ปรับปรุงจำนวนคงเหลือ:
                      </span>
                      <span className="text-xs text-neutral-500 dark:text-[#A3A8AE]">
                        หน่วย: {scannedItemResult.item?.unit || 'ชิ้น'}
                      </span>
                    </div>
                    <div className="flex items-center justify-center gap-4 p-3 bg-neutral-100 dark:bg-[#141416] border border-neutral-200/70 dark:border-white/[0.07] rounded-2xl">
                      <button
                        onClick={() => setScannedDrugQty((prev) => Math.max(0, prev - 1))}
                        className="w-12 h-12 rounded-xl bg-white dark:bg-[#25262A] hover:bg-neutral-200 dark:hover:bg-[#303236] text-neutral-800 dark:text-[#E3E3E3] font-bold text-xl flex items-center justify-center shadow-sm transition active:scale-95 cursor-pointer"
                      >
                        -
                      </button>
                      <input
                        type="number"
                        min="0"
                        value={scannedDrugQty}
                        onChange={(e) => setScannedDrugQty(Math.max(0, parseInt(e.target.value) || 0))}
                        className="w-24 text-center text-2xl font-black bg-transparent text-neutral-900 dark:text-[#E3E3E3] focus:outline-none"
                      />
                      <button
                        onClick={() => setScannedDrugQty((prev) => prev + 1)}
                        className="w-12 h-12 rounded-xl bg-white dark:bg-[#25262A] hover:bg-neutral-200 dark:hover:bg-[#303236] text-neutral-800 dark:text-[#E3E3E3] font-bold text-xl flex items-center justify-center shadow-sm transition active:scale-95 cursor-pointer"
                      >
                        +
                      </button>
                    </div>

                    <div className="flex gap-2">
                      <button
                        onClick={() => {
                          handleSaveScannedDrug();
                          changeView('drug_check');
                        }}
                        className="flex-1 py-3 px-4 rounded-xl bg-neutral-200 dark:bg-[#1C1D1F] hover:bg-neutral-300 dark:hover:bg-[#25262A] dark:border dark:border-white/[0.08] text-neutral-800 dark:text-[#C4C7C5] font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
                      >
                        <ExternalLink className="w-4 h-4" /> ดูในคลังยา
                      </button>
                      <button
                        onClick={handleSaveScannedDrug}
                        className="flex-1 py-3 px-4 rounded-xl bg-neutral-900 hover:bg-neutral-800 dark:bg-[#282A2C] dark:hover:bg-[#333538] dark:border dark:border-white/15 text-white dark:text-[#E3E3E3] font-bold text-xs transition active:scale-95 cursor-pointer"
                      >
                        บันทึกจำนวนคงเหลือ
                      </button>
                    </div>
                  </div>
                )}

                {/* Equipment / Bag / Cart Check Quick Action */}
                {scannedItemResult.type !== 'drug' && (
                  <div className="space-y-3">
                    <span className="text-sm font-bold text-neutral-700 dark:text-[#C4C7C5]">
                      ลงผลการตรวจเช็ก:
                    </span>
                    <div className="grid grid-cols-2 gap-3">
                      <button
                        onClick={() => setScannedCheckResult('ปกติ')}
                        className={`py-3 px-4 rounded-2xl font-bold text-sm flex items-center justify-center gap-2 border transition cursor-pointer ${
                          scannedCheckResult === 'ปกติ'
                            ? 'bg-emerald-50/40 dark:bg-[#1b211d] border-emerald-600/50 dark:border-emerald-400/45 text-emerald-700 dark:text-emerald-300'
                            : 'border-neutral-200 dark:border-white/10 text-neutral-600 dark:text-[#C4C7C5] hover:bg-neutral-100 dark:hover:bg-[#25262A]'
                        }`}
                      >
                        <Check className="w-4 h-4" /> ปกติ
                      </button>
                      <button
                        onClick={() => setScannedCheckResult('ผิดปกติ')}
                        className={`py-3 px-4 rounded-2xl font-bold text-sm flex items-center justify-center gap-2 border transition cursor-pointer ${
                          scannedCheckResult === 'ผิดปกติ'
                            ? 'bg-rose-50/45 dark:bg-[#221b1c] border-rose-500/60 dark:border-rose-400/45 text-rose-700 dark:text-rose-300'
                            : 'border-neutral-200 dark:border-white/10 text-neutral-600 dark:text-[#C4C7C5] hover:bg-neutral-100 dark:hover:bg-[#25262A]'
                        }`}
                      >
                        <X className="w-4 h-4" /> ผิดปกติ
                      </button>
                    </div>
                    <div>
                      <input
                        type="text"
                        placeholder="หมายเหตุเพิ่มเติม (ถ้ามี)..."
                        value={scannedNote}
                        onChange={(e) => setScannedNote(e.target.value)}
                        className="w-full px-3 py-2.5 rounded-xl border border-neutral-200 dark:border-white/10 bg-neutral-50 dark:bg-[#141416] text-neutral-900 dark:text-[#E3E3E3] text-xs focus:border-neutral-400 dark:focus:border-white/30 focus:outline-none"
                      />
                    </div>
                    <button
                      onClick={handleSaveScannedCheck}
                      className="w-full py-3 px-4 rounded-xl bg-neutral-900 hover:bg-neutral-800 dark:bg-[#282A2C] dark:hover:bg-[#333538] dark:border dark:border-white/15 text-white dark:text-[#E3E3E3] font-bold text-sm transition active:scale-95 cursor-pointer"
                    >
                      บันทึกผลการตรวจสอบทันที
                    </button>
                  </div>
                )}
              </div>
            ) : (
              /* Content when Not Found */
              <div className="space-y-4 py-2 text-center">
                <div className="w-16 h-16 rounded-3xl bg-amber-500/10 text-amber-500 flex items-center justify-center mx-auto">
                  <Barcode className="w-8 h-8 opacity-60" />
                </div>
                <div>
                  <h4 className="text-base font-bold text-neutral-900 dark:text-[#E3E3E3]">
                    ไม่พบรายการที่มีรหัสนี้ในระบบ
                  </h4>
                  <p className="text-xs text-neutral-500 dark:text-[#A3A8AE] mt-1">
                    รหัสบาร์โค้ด: <span className="font-mono font-bold text-neutral-700 dark:text-[#C4C7C5]">{scannedItemResult.code}</span>
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row gap-2 pt-2">
                  <button
                    onClick={() => {
                      const code = scannedItemResult.code;
                      setScannedItemResult(null);
                      setPendingNewBarcode({ code, nonce: Date.now() });
                      changeView('drug_check');
                    }}
                    className="flex-1 py-3 px-4 rounded-xl bg-neutral-900 hover:bg-neutral-800 dark:bg-[#282A2C] dark:hover:bg-[#333538] dark:border dark:border-white/15 text-white dark:text-[#E3E3E3] font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
                  >
                    <Plus className="w-4 h-4 shrink-0" />
                    <span>เพิ่มรายการใหม่ด้วยรหัสนี้</span>
                  </button>
                  <button
                    onClick={() => {
                      setScannedItemResult(null);
                      setIsBarcodeScannerOpen(true);
                    }}
                    className="flex-1 py-3 px-4 rounded-xl bg-neutral-200 dark:bg-[#1C1D1F] hover:bg-neutral-300 dark:hover:bg-[#25262A] dark:border dark:border-white/[0.08] text-neutral-800 dark:text-[#C4C7C5] font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4 shrink-0" />
                    <span>ลองสแกนใหม่</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <NotificationModal
        isOpen={isNotificationOpen}
        currentUser={currentUser}
        onClose={() => setIsNotificationOpen(false)}
        alerts={expiryAlerts}
        onSelectAlert={(alert) => {
          setIsNotificationOpen(false);
          const catStr = String(alert.category || '');
          const targetView =
            catStr === 'bag'
              ? 'bag_check'
              : catStr === 'cart'
              ? 'cart_check'
              : catStr === 'drug'
              ? 'drug_check'
              : 'room_check';
          setPendingFocusAlertItem({
            category: alert.category,
            itemKey: alert.item.id || alert.item.name,
            itemName: alert.item.name,
            groupName: alert.groupName,
            nonce: Date.now(),
          });
          changeView(targetView);
        }}
        onNavigateToCategory={(cat) => {
          setIsNotificationOpen(false);
          const catStr = String(cat || '');
          changeView(
            catStr === 'bag'
              ? 'bag_check'
              : catStr === 'cart'
              ? 'cart_check'
              : catStr === 'drug'
              ? 'drug_check'
              : 'room_check'
          );
        }}
        onMarkAllAsRead={handleMarkAllAsRead}
        onOpenReport={() => {
          setIsNotificationOpen(false);
          setReportCategory('eq');
          setIsOfficialReportOpen(true);
        }}
      />

      {isProfileOpen && currentUser && (
        <ProfileModal
          isOpen={isProfileOpen}
          onClose={() => setIsProfileOpen(false)}
          currentUser={currentUser}
          historyRecords={historyRecords}
          hasAdminAccess={canAccessAdmin}
          onOpenAdminCenter={() => {
            setIsProfileOpen(false);
            setIsAdminCenterOpen(true);
          }}
          onLogout={handleLogout}
          onUpdateAvatar={(newAvatar) => {
            const targetUid =
              currentUser.uid || resolveCanonicalUid(firebaseUser?.uid || auth.currentUser?.uid) || '';
            const updated: User = {
              ...currentUser,
              avatar: newAvatar || undefined,
              avatarUrl: newAvatar || null,
            };
            setCurrentUser(updated);
            if (targetUid) saveCachedUserProfileForUid(targetUid, updated);
          }}
          onUpdatePosition={(newPos) => {
            const targetUid =
              currentUser.uid || resolveCanonicalUid(firebaseUser?.uid || auth.currentUser?.uid) || '';
            const updated: User = { ...currentUser, position: newPos };
            setCurrentUser(updated);
            if (targetUid) saveCachedUserProfileForUid(targetUid, updated);
          }}
          onUpdateSignature={(newSig) => {
            const targetUid =
              currentUser.uid || resolveCanonicalUid(firebaseUser?.uid || auth.currentUser?.uid) || '';
            const updated: User = {
              ...currentUser,
              signature: newSig || '',
              signatureDataUrl: newSig || null,
            };
            setCurrentUser(updated);
            if (targetUid) saveCachedUserProfileForUid(targetUid, updated);
          }}
          onUpdateUser={(updated) => {
            const targetUid =
              updated.uid ||
              currentUser.uid ||
              resolveCanonicalUid(firebaseUser?.uid || auth.currentUser?.uid) ||
              '';
            const resolvedAvatar = updated.avatarUrl ?? updated.avatar ?? null;
            const normalized: User = {
              ...updated,
              displayName: updated.displayName || updated.name,
              avatarUrl: resolvedAvatar,
              avatar: resolvedAvatar || undefined,
              signatureDataUrl: updated.signatureDataUrl ?? updated.signature ?? null,
              signature: updated.signatureDataUrl ?? updated.signature ?? '',
            };
            setCurrentUser(normalized);
            if (targetUid) saveCachedUserProfileForUid(targetUid, normalized);
            upsertKnownOperator(normalized);
          }}
        />
      )}

      <SettingsModal
        isOpen={isSettingsOpen}
        currentUser={currentUser}
        onClose={() => setIsSettingsOpen(false)}
        apiUrl={apiUrl}
        sheetUrl={sheetUrl}
        theme={theme}
        onToggleTheme={toggleTheme}
        expiryAlertDays={wardAppRules.expiryAlertDays || 90}
        onUpdateAvatar={(newAvatar) => {
          if (!currentUser) return;
          const targetUid =
            currentUser.uid || resolveCanonicalUid(firebaseUser?.uid || auth.currentUser?.uid) || '';
          const updated: User = {
            ...currentUser,
            avatar: newAvatar || undefined,
            avatarUrl: newAvatar || null,
          };
          setCurrentUser(updated);
          if (targetUid) saveCachedUserProfileForUid(targetUid, updated);
        }}
        onUpdatePosition={(newPos) => {
          if (!currentUser) return;
          const targetUid =
            currentUser.uid || resolveCanonicalUid(firebaseUser?.uid || auth.currentUser?.uid) || '';
          const updated: User = { ...currentUser, position: newPos };
          setCurrentUser(updated);
          if (targetUid) saveCachedUserProfileForUid(targetUid, updated);
        }}
        onUpdateSignature={(newSig) => {
          if (!currentUser) return;
          const targetUid =
            currentUser.uid || resolveCanonicalUid(firebaseUser?.uid || auth.currentUser?.uid) || '';
          const updated: User = {
            ...currentUser,
            signature: newSig || '',
            signatureDataUrl: newSig || null,
          };
          setCurrentUser(updated);
          if (targetUid) saveCachedUserProfileForUid(targetUid, updated);
        }}
        onUpdateUser={(updated) => {
          const targetUid =
            updated.uid ||
            currentUser.uid ||
            resolveCanonicalUid(firebaseUser?.uid || auth.currentUser?.uid) ||
            '';
          const resolvedAvatar = updated.avatarUrl ?? updated.avatar ?? null;
          const normalized: User = {
            ...updated,
            displayName: updated.displayName || updated.name,
            avatarUrl: resolvedAvatar,
            avatar: resolvedAvatar || undefined,
            signatureDataUrl: updated.signatureDataUrl ?? updated.signature ?? null,
            signature: updated.signatureDataUrl ?? updated.signature ?? '',
          };
          setCurrentUser(normalized);
          if (targetUid) saveCachedUserProfileForUid(targetUid, normalized);
          upsertKnownOperator(normalized);
        }}
        onSave={(newApi, newSheet, newTheme) => {
          saveSheetsConfigWithAudit(newApi, newSheet);
          setTheme(newTheme);
        }}
        onLogout={handleLogout}
      />

      {/* 🛡️ WARD ADMIN & OWNER CONTROL CENTER MODAL */}
      <AdminCenterModal
        isOpen={isAdminCenterOpen}
        initialTab={adminCenterInitialTab}
        onClose={() => {
          setIsAdminCenterOpen(false);
          setAdminCenterInitialTab('master');
        }}
        theme={theme}
        wardId={resolveWardId(activeChannelId)}
        activeChannel={activeChannel}
        channels={channels}
        currentUser={currentUser}
        allUsers={allUsers.length > 0 ? allUsers : [currentUser]}
        hasAdminAccess={hasAdminAccess}
        canAccessAdmin={canAccessAdmin}
        wardMembers={wardMembers}
        onUpdateWardMemberRole={async (targetUid, role, member) => {
          const targetWardId = resolveWardId(activeChannelId);
          const ok = await saveWardMemberRole(targetWardId, targetUid, role, {
            displayName: member?.displayName,
            email: member?.email,
            avatarUrl: member?.avatarUrl,
          });
          if (ok) {
            void logAuditEvent({
              action: 'PERMISSION_CHANGE',
              targetCollection: 'members',
              targetId: targetUid,
              itemName: member?.displayName || member?.email || targetUid,
              category: 'จัดการสิทธิ์สมาชิกวอร์ด',
              oldValue: `สิทธิ์ ${member?.role || 'staff'}`,
              newValue: `สิทธิ์ ${role}`,
              details: { wardId: targetWardId, role },
              currentUser,
            });
          }
          return ok;
        }}
        isAdmin={isAdmin}
        isSuperAdminUnlocked={isSuperAdminUnlocked}
        adminPasscodeConfigured={adminPasscodeConfigured}
        fetchAdminPasscodeStatus={fetchAdminPasscodeStatus}
        onVerifyPasscode={verifyMasterPasscode}
        onSetupPasscode={setupMasterPasscode}
        onChangePasscode={changeMasterPasscode}
        onLockSuperAdmin={() => {
          lockSuperAdmin();
          triggerGameToast('ล็อกออกโหมดผู้ดูแลระบบแล้ว');
        }}
        onGoogleSignIn={signInWithGoogle}
        authLoading={authLoading}
        authError={authError}
        wardPermissionLocks={wardPermissionLocks}
        onUpdatePermissionLocks={updatePermissionLocks}
        wardAppRules={wardAppRules}
        onUpdateWardAppRules={updateWardAppRules}
        wardSnapshots={wardSnapshots}
        onCaptureSnapshot={handleCaptureSystemSnapshot}
        onRestoreSnapshot={restoreSnapshot}
        onRemoveWardMember={removeWardMember}
        onBatchSaveMasterData={handleBatchSaveMasterData}
        onBulkImportMasterData={handleBulkImportMasterData}
        onQuickDeleteMasterItem={handleQuickDeleteMasterItem}
        superAdminToken={superAdminToken}
        pinConfig={pinConfig}
        trashItems={trashItems}
        onRestoreTrashItem={handleRestoreTrashItem}
        onDeleteAuditLog={(logId) => deleteAuditLogInFirebase(resolveWardId(activeChannelId), logId)}
        sheetUrl={sheetUrl}
        apiUrl={apiUrl}
        onSaveSheetsConfig={saveSheetsConfigWithAudit}
        onSwitchWard={async (code, options) => {
          const res = await switchWard(code, options);
          if (res.ok) {
            triggerGameToast(`เชื่อมต่อวอร์ด ${res.wardId} แล้ว`);
          }
          return res;
        }}
        onCreateWard={async (input) => {
          const res = await createWardWorkspace(input);
          if (res.ok && res.wardId) {
            triggerGameToast(`สร้างและเชื่อมต่อวอร์ด ${res.wardId} แล้ว`);
          }
          return res;
        }}
        onUpdateWardCode={async (oldCode, newCode) => {
          const res = await updateWardCode(oldCode, newCode);
          if (res.ok) {
            triggerGameToast(`เปลี่ยนรหัสห้องวอร์ดเป็น ${res.wardId} แล้ว`);
          }
          return res;
        }}
        onDeleteWard={(id) => {
          removeChannel(id);
          triggerGameToast(`ลบห้องวอร์ด ${id} แล้ว`);
        }}
        drugs={drugs}
        equipment={equipment}
        lists={lists}
        globalChecks={globalChecks}
        emergencyWeekDates={emergencyWeekDates}
        onImportBackupJson={handleImportBackupJson}
        onResetBagToStandard22={canEditStructure || hasAdminAccess ? handleResetBagToStandard22 : undefined}
        onResetCartToStandard44={canEditStructure || hasAdminAccess ? handleResetCartToStandard44 : undefined}
        onResetDrugsToStandard47={canEditStructure || hasAdminAccess ? handleResetDrugsToStandard47 : undefined}
        onResetEquipmentToStandard={
          canEditStructure || hasAdminAccess ? handleResetEquipmentToStandard : undefined
        }
        onUsersChange={(updatedUsers) => {
          setAllUsers(updatedUsers);
        }}
        onUpdateRole={(userId, role, targetUser) => {
          const baseList = allUsers.length > 0 ? allUsers : [currentUser];
          const target =
            baseList.find((u) => u.id === userId) ||
            (targetUser
              ? baseList.find((u) => u.name.trim().toLowerCase() === targetUser.name.trim().toLowerCase())
              : undefined);
          let next: User[];
          if (target) {
            next = baseList.map((u) => (u.id === target.id ? { ...u, role } : u));
          } else if (targetUser) {
            next = [{ ...targetUser, id: `op_${Date.now()}`, role }, ...baseList];
          } else {
            next = baseList;
          }
          setAllUsers(next);

          const targetName = target?.name || targetUser?.name || '';
          if (
            targetName &&
            currentUser?.name &&
            targetName.trim().toLowerCase() === currentUser.name.trim().toLowerCase()
          ) {
            const updatedCurrent = { ...currentUser, role };
            setCurrentUser(updatedCurrent);
          }

          if (target || targetUser) {
            void logAuditEvent({
              action: 'PERMISSION_CHANGE',
              targetCollection: 'users',
              targetId: target?.id || userId,
              itemName: targetName,
              category: 'จัดการผู้ปฏิบัติงาน',
              oldValue: `สิทธิ์ ${target?.role || targetUser?.role || 'user'}`,
              newValue: `สิทธิ์ ${role}`,
              details: { channelId: activeChannelId, role },
              currentUser,
            });
          }
        }}
        onClearOperatorSession={(operator) => {
          const opNameNorm = (operator.name || '').trim().toLowerCase();
          const next = allUsers.filter(
            (u) => u.id !== operator.id && u.name.trim().toLowerCase() !== opNameNorm
          );
          setAllUsers(next);
          void logAuditEvent({
            action: 'PERMISSION_CHANGE',
            targetCollection: 'users',
            targetId: operator.id,
            itemName: operator.name,
            category: 'จัดการผู้ปฏิบัติงาน',
            oldValue: operator.role,
            newValue: 'ล้าง Session ผู้ปฏิบัติงาน',
            details: { channelId: activeChannelId },
            currentUser,
          });
          if (
            opNameNorm &&
            currentUser?.name &&
            opNameNorm === currentUser.name.trim().toLowerCase()
          ) {
            void handleLogout();
          }
        }}
        onClearAllOperatorSessions={() => {
          const selfNameNorm = (currentUser?.name || '').trim().toLowerCase();
          const kept = allUsers.filter(
            (u) =>
              u.id === currentUser.id ||
              (selfNameNorm && u.name.trim().toLowerCase() === selfNameNorm)
          );
          setAllUsers(kept);
          void logAuditEvent({
            action: 'PERMISSION_CHANGE',
            targetCollection: 'users',
            targetId: resolveWardId(activeChannelId),
            itemName: 'ผู้ปฏิบัติงานทั้งหมดในห้องวอร์ด',
            category: 'จัดการผู้ปฏิบัติงาน',
            oldValue: `${allUsers.length} รายชื่อ`,
            newValue: 'ล้าง Session ทั้งหมด',
            details: { channelId: activeChannelId },
            currentUser,
          });
        }}
      />

      {/* 📍 Channel Selector Modal */}
      <ChannelSelectorModal
        isOpen={isChannelModalOpen}
        onClose={() => setIsChannelModalOpen(false)}
        channels={channels}
        activeChannelId={activeChannelId}
        personalScopeId={personalScopeId}
        onSelectChannel={(id) => {
          setActiveChannelId(id);
          setIsChannelModalOpen(false);
        }}
        onJoinWardCode={async (code) => {
          const res = await switchWard(code);
          if (res.ok) {
            triggerGameToast(`เชื่อมต่อวอร์ด ${res.wardId} แล้ว`);
          }
          return res;
        }}
        onCreateChannel={(name, duplicate, customCode) => {
          addChannel(name, duplicate, customCode);
        }}
        onRenameChannel={(id, newName) => {
          renameChannel(id, newName);
        }}
        onDeleteChannel={(id) => {
          removeChannel(id);
        }}
      />

      {/* 🔐 Optional 4-Digit Ward PIN Unlock Modal */}
      <PinUnlockModal
        isOpen={Boolean(pendingPinAction)}
        wardId={activeChannelId}
        actionLabel={pendingPinAction?.label}
        onVerifyPin={pinConfig.unlockWithPin}
        onUnlocked={() => {
          const nextRun = pendingPinAction?.run;
          setPendingPinAction(null);
          if (nextRun) {
            nextRun();
          }
        }}
        onCancel={() => setPendingPinAction(null)}
      />

      {/* 🎮 Game-style Centered Floating Toast */}
      {gameToast && (
        <div
          key={gameToast.id}
          className="fixed inset-0 z-[12000] pointer-events-none flex items-center justify-center px-4"
        >
          <div className="animate-game-toast flex items-center gap-2.5 px-5 py-3 rounded-2xl bg-slate-900 dark:bg-[#1E1F20] text-white border border-emerald-400/40 shadow-xl">
            <span className="w-6 h-6 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-emerald-400 flex items-center justify-center shrink-0">
              <Check size={14} strokeWidth={3} />
            </span>
            <span className="text-sm sm:text-base font-bold tracking-tight whitespace-nowrap">
              {gameToast.message}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
