import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
  ReactNode,
} from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  User,
  WardChannel,
  CheckItemState,
  ListConfig,
  EquipmentItem,
  WardPermissionLocks,
  TrashItemRecord,
  WardMemberRecord,
  WardMemberRole,
  WardAppRules,
  WardSystemSnapshot,
  WardDataSnapshot,
} from '../types';
import {
  auth,
  saveUserToFirebase,
  saveJoinedWardsToFirebase,
  saveWardWorkspacePatchToFirebase,
  fetchChannelDataFromFirebase,
  deleteChannelInFirebase,
  ensureWardWorkspaceInitialized,
  subscribeWardWorkspace,
  DEFAULT_WARD_PERMISSION_LOCKS,
  subscribeWardAdminLocks,
  saveWardAdminLocksToFirebase,
  DEFAULT_WARD_APP_RULES,
  subscribeWardAppRules,
  saveWardAppRulesToFirebase,
  subscribeWardSnapshots,
  saveWardSnapshotToFirebase,
  deleteWardSnapshotFromFirebase,
  removeWardMemberFromFirebase,
  subscribeWardTrash,
  upsertWardMemberPresence,
  markWardMemberOffline,
  subscribeWardMemberDoc,
  subscribeWardMembers,
  checkWardExistsInFirebase,
  migrateWardCodeInFirebase,
  saveWardMemberRole,
  getIsQuotaExceeded,
  resolveCanonicalUid,
  isAuthorizedMemberSession,
} from '../services/firebase';
import { getChannelStorageKeys } from '../utils/helpers';
import { logAuditEvent } from '../services/auditLogger';
import {
  STORAGE_KEYS,
  getStored,
  setStored,
  getChannelDbKey,
  getChannelListsKey,
  getChannelChecksKey,
  getChannelWeekDatesKey,
  getInitialLists,
  getDeletedItemIds,
  setDeletedItemIds,
  filterListsMapByTombstones,
} from '../services/storage';
import { DEFAULT_LISTS } from '../constants/initialData';
import { sanitizeItemName, sortItemsNaturally } from '../utils/itemUtils';
import { buildResolvedListsMap } from '../utils/inventoryStats';
import {
  DEFAULT_WARD_ID,
  generatePinSalt,
  getActiveWardIdFromStorage,
  getCachedUserProfileForUid,
  getKnownWardsForUid,
  hashPinWithSalt,
  isDefaultWard,
  isPersonalScopeId,
  isValidFourDigitPin,
  isValidScopeId,
  isValidWardCodeInput,
  isWardSessionUnlocked,
  makePersonalScopeId,
  resolveWardId,
  saveActiveWardIdToStorage,
  saveCachedUserProfileForUid,
  saveKnownWardsForUid,
  saveLastWorkspaceForUid,
  setWardSessionUnlocked,
  verifyPinHash,
} from '../utils/wardUtils';

// Helper to deep clone and sanitize lists for a ward (retains items & subItems, strips check results)
export function sanitizeListsForChannel(
  sourceLists: Record<'bag' | 'cart' | string, ListConfig>
): Record<'bag' | 'cart' | string, ListConfig> {
  const cloned: Record<'bag' | 'cart' | string, ListConfig> = JSON.parse(
    JSON.stringify(sourceLists || {})
  );
  (['bag', 'cart'] as const).forEach((catKey) => {
    const cat = cloned[catKey];
    if (cat && cat.groups) {
      Object.keys(cat.groups).forEach((groupName) => {
        cat.groups[groupName] = cat.groups[groupName].map((item: any) => {
          const {
            res,
            result,
            val,
            weekVals,
            weeklyStatus,
            checkState,
            status,
            checked,
            ...cleanItem
          } = item;
          return cleanItem;
        });
      });
    }
  });
  return cloned;
}

export const DEFAULT_CHANNELS: WardChannel[] = [
  {
    id: DEFAULT_WARD_ID,
    name: 'ห้องวิสัญญี (ANES-MASTER)',
    isDefault: true,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
];

export interface ChannelData {
  lists: Record<'bag' | 'cart' | string, ListConfig>;
  globalChecks: Record<string, Record<string, CheckItemState>>;
  emergencyWeekDates: Record<string, Record<number, string>>;
  deletedItemIds?: string[];
  bagCleared?: boolean;
  cartCleared?: boolean;
  equipmentCleared?: boolean;
  drugsCleared?: boolean;
  equipmentSeeded?: boolean;
  drugsSeeded?: boolean;
  pinEnabled?: boolean;
  pinHash?: string;
  pinSalt?: string;
}

export interface PinProtectionState {
  pinEnabled: boolean;
  isSessionUnlocked: boolean;
  unlockWithPin: (pin: string) => Promise<boolean>;
  lockSession: () => void;
  enableOrChangePin: (
    newPin: string,
    currentPin?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  disablePin: (currentPin: string) => Promise<{ ok: boolean; error?: string }>;
}

export interface DataContextType {
  userName: string;
  setUserName: (name: string) => void;
  userPosition: string;
  setUserPosition: (pos: string) => void;
  userProfile: User | null;
  setUserProfile: (user: User | null) => void;
  saveUserProfile: (name: string, position: string, avatar?: string) => Promise<User>;

  // Shared Ward Workspace Management
  channels: WardChannel[];
  activeChannelId: string;
  activeChannel: WardChannel;
  wardSyncReady: boolean;
  setActiveChannelId: (id: string) => void;
  switchWard: (
    wardCode: string,
    options?: { name?: string; duplicateFromMaster?: boolean }
  ) => Promise<{ ok: boolean; wardId: string; error?: string }>;
  addChannel: (
    name: string,
    duplicateFromMaster?: boolean,
    customCode?: string
  ) => WardChannel;
  createWardWorkspace: (input: {
    name: string;
    wardCode: string;
    duplicateFromMaster: boolean;
    switchToNew?: boolean;
  }) => Promise<{ ok: boolean; wardId?: string; channel?: WardChannel; error?: string }>;
  updateWardCode: (
    oldWardCode: string,
    newWardCode: string
  ) => Promise<{ ok: boolean; wardId: string; name?: string; error?: string }>;
  removeChannel: (id: string) => void;
  renameChannel: (id: string, newName: string) => void;
  batchAddItems: (type: 'bag' | 'cart' | string, items: any[]) => void;
  addBatchItemsToChannel: (
    channelId: string,
    items: any[],
    type?: 'bag' | 'cart' | string
  ) => void;
  batchUpdateItemQuantities: (
    channelId: string,
    updates: Array<{ itemName: string; newQty: string }>,
    targetType?: 'bag' | 'cart' | string
  ) => void;
  setItems: (type: 'bag' | 'cart' | string, items: any[]) => void;
  reRenderData: () => void;

  // Real-time Shared Ward Data & PIN Guard
  channelData: ChannelData;
  updateChannelData: (
    newData: Partial<ChannelData> | ((prev: ChannelData) => Partial<ChannelData>),
    options?: { skipRemoteSync?: boolean }
  ) => void;
  applySyncedLists: (
    nextLists: Record<'bag' | 'cart' | string, ListConfig>
  ) => void;
  pinConfig: PinProtectionState;

  // Owner / Super Admin Permission Locks, App Rules, Snapshots, Ward Members & Trash
  wardPermissionLocks: WardPermissionLocks;
  updatePermissionLocks: (
    patch: Partial<WardPermissionLocks>,
    options?: { superAdminToken?: string | null; operatorName?: string }
  ) => Promise<{ ok: boolean; error?: string }>;
  wardAppRules: WardAppRules;
  updateWardAppRules: (
    patch: Partial<WardAppRules>,
    operatorName?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  wardSnapshots: WardSystemSnapshot[];
  recordWardSnapshot: (
    snap: WardDataSnapshot,
    createdBy?: string
  ) => Promise<WardSystemSnapshot>;
  removeWardSnapshot: (id: string) => Promise<void>;
  removeWardMember: (targetUid: string) => Promise<{ ok: boolean; error?: string }>;
  trashItems: TrashItemRecord[];
  markTrashRestoredLocal: (trashId: string, restoredBy?: string, wardIdOverride?: string) => void;
  currentMemberRole: WardMemberRole | null;
  wardMembers: WardMemberRecord[];
  canAccessAdmin: boolean;
  personalScopeId: string;
}

const DataContext = createContext<DataContextType | undefined>(undefined);

const OWNER_BOOTSTRAP_EMAIL = 'time165311@gmail.com';

const normalizeMasterWardName = (id: string, name: string): string => {
  const trimmed = String(name || '').trim();
  if (id === DEFAULT_WARD_ID && (!trimmed || trimmed === 'ห้องวอร์ดกลาง (ANES-MASTER)' || trimmed === 'ห้องวอร์ดกลาง')) {
    return 'ห้องวิสัญญี (ANES-MASTER)';
  }
  return trimmed;
};

const normalizeUidWardList = (list: WardChannel[]): WardChannel[] => {
  const seen = new Set<string>();
  const normalized: WardChannel[] = [];
  for (const ch of list || []) {
    if (!ch || !ch.id) continue;
    const resolvedId = resolveWardId(ch.id);
    if (!resolvedId || isPersonalScopeId(resolvedId) || seen.has(resolvedId)) continue;
    seen.add(resolvedId);
    const label = normalizeMasterWardName(
      resolvedId,
      ch.name || (resolvedId === DEFAULT_WARD_ID ? 'ห้องวิสัญญี (ANES-MASTER)' : `ห้องวอร์ด ${resolvedId}`)
    );
    normalized.push({
      ...ch,
      id: resolvedId,
      name: label,
      isDefault: resolvedId === DEFAULT_WARD_ID,
    });
  }
  return normalized;
};

function readLocalChannelClearedFlags(wardId: string): {
  bagCleared?: boolean;
  cartCleared?: boolean;
  equipmentCleared?: boolean;
  drugsCleared?: boolean;
} {
  if (typeof window === 'undefined') return {};
  try {
    const resolved = resolveWardId(wardId);
    const key =
      resolved === DEFAULT_WARD_ID
        ? 'anesthesia_cleared_flags'
        : `anesthesia_cleared_flags_${resolved}`;
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function buildEmptyListsSkeleton(): Record<'bag' | 'cart' | string, ListConfig> {
  return {
    bag: { title: 'กระเป๋าฉุกเฉิน', sheet: 'กระเป๋า Emergency', groups: {} },
    cart: { title: 'รถฉุกเฉิน', sheet: 'รถ Emergency', groups: {} },
  };
}

export const DataProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const initialCanonicalUid = isAuthorizedMemberSession(auth.currentUser)
    ? resolveCanonicalUid(auth.currentUser?.uid) || null
    : null;
  const [currentAuthUid, setCurrentAuthUid] = useState<string | null>(initialCanonicalUid);

  // Strict UID-isolated personal operator profile (loaded from Firestore / UID-scoped cache)
  const [userProfile, setUserProfileState] = useState<User | null>(() => {
    return initialCanonicalUid ? getCachedUserProfileForUid(initialCanonicalUid) : null;
  });
  const [userName, setUserNameState] = useState<string>(() => {
    const cached = initialCanonicalUid ? getCachedUserProfileForUid(initialCanonicalUid) : null;
    return (
      cached?.displayName ||
      cached?.name ||
      auth.currentUser?.displayName ||
      ''
    );
  });
  const [userPosition, setUserPositionState] = useState<string>(() => {
    const cached = initialCanonicalUid ? getCachedUserProfileForUid(initialCanonicalUid) : null;
    return cached?.position || 'พยาบาลวิสัญญี';
  });

  // Known ward codes strictly isolated per UID (never pre-populates ANES-MASTER for new accounts)
  const [channels, setChannels] = useState<WardChannel[]>(() => {
    return initialCanonicalUid ? normalizeUidWardList(getKnownWardsForUid(initialCanonicalUid)) : [];
  });

  // Active workspace scope ID (personal or selected ward; empty until user authenticates)
  const [activeChannelId, setActiveChannelIdState] = useState<string>(() => {
    if (!initialCanonicalUid) return '';
    return getActiveWardIdFromStorage();
  });
  const [wardSyncReady, setWardSyncReady] = useState<boolean>(false);

  const [currentMemberRole, setCurrentMemberRole] = useState<WardMemberRole | null>(null);
  const [wardMembers, setWardMembers] = useState<WardMemberRecord[]>([]);

  const [channelData, setChannelData] = useState<ChannelData>(() => {
    const initialWardId = initialCanonicalUid ? getActiveWardIdFromStorage() : '';
    if (!initialWardId) {
      return {
        lists: buildEmptyListsSkeleton(),
        globalChecks: {},
        emergencyWeekDates: {},
        deletedItemIds: [],
      };
    }
    const isMaster = isDefaultWard(initialWardId);
    const key = getChannelDbKey(initialWardId);
    const localTombstones = getDeletedItemIds(initialWardId);
    const localFlags = readLocalChannelClearedFlags(initialWardId);
    const stored = getStored<ChannelData | null>(key, null);

    if (stored && stored.lists && (stored.lists.bag || stored.lists.cart)) {
      const mergedTombstones = Array.from(
        new Set([...localTombstones, ...(stored.deletedItemIds || [])])
      );
      if (mergedTombstones.length > localTombstones.length) {
        setDeletedItemIds(initialWardId, mergedTombstones);
      }
      const resolvedLists = buildResolvedListsMap({
        isMaster,
        flags: {
          bagCleared: localFlags.bagCleared ?? stored.bagCleared,
          cartCleared: localFlags.cartCleared ?? stored.cartCleared,
        },
        remoteLists: stored.lists,
        localLists: getStored<Record<string, ListConfig> | null>(
          getChannelListsKey(initialWardId),
          null
        ),
        defaultLists: DEFAULT_LISTS as Record<string, ListConfig>,
        tombstoneSet: new Set(mergedTombstones),
      });
      return {
        ...stored,
        lists: resolvedLists,
        globalChecks: stored.globalChecks || {},
        emergencyWeekDates: stored.emergencyWeekDates || {},
        deletedItemIds: mergedTombstones,
      };
    }

    const baseLists = isMaster
      ? filterListsMapByTombstones(
          sanitizeListsForChannel(getInitialLists()),
          localTombstones
        )
      : buildEmptyListsSkeleton();

    return {
      lists: baseLists,
      globalChecks: {},
      emergencyWeekDates: {},
      deletedItemIds: localTombstones,
    };
  });

  const [isSessionUnlocked, setIsSessionUnlocked] = useState<boolean>(() =>
    isWardSessionUnlocked(getActiveWardIdFromStorage(), channelData.pinHash)
  );
  const latestChannelDataRef = useRef<ChannelData>(channelData);
  latestChannelDataRef.current = channelData;
  const pendingRemotePatchRef = useRef<{ wardId: string; patch: Record<string, any> } | null>(null);
  const remotePatchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSyncedRemoteFieldHashesRef = useRef<Record<string, Record<string, string>>>({});
  const pendingLocalPersistRef = useRef<{
    wardId: string;
    data: ChannelData;
    writeLists: boolean;
    writeChecks: boolean;
    writeWeekDates: boolean;
  } | null>(null);
  const localPersistTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flushLocalStoragePersist = useCallback(() => {
    if (localPersistTimerRef.current) {
      clearTimeout(localPersistTimerRef.current);
      localPersistTimerRef.current = null;
    }
    const pending = pendingLocalPersistRef.current;
    if (!pending) return;
    pendingLocalPersistRef.current = null;
    const { wardId, data, writeLists, writeChecks, writeWeekDates } = pending;
    setStored(getChannelDbKey(wardId), data);
    if (writeLists) {
      setStored(getChannelListsKey(wardId), data.lists);
      if (isDefaultWard(wardId)) setStored(STORAGE_KEYS.CUSTOM_LISTS, data.lists);
    }
    if (writeChecks) {
      setStored(getChannelChecksKey(wardId), data.globalChecks);
      if (isDefaultWard(wardId)) setStored(STORAGE_KEYS.GLOBAL_CHECKS, data.globalChecks);
    }
    if (writeWeekDates) {
      setStored(getChannelWeekDatesKey(wardId), data.emergencyWeekDates);
      if (isDefaultWard(wardId)) setStored(STORAGE_KEYS.EMER_WEEK_DATES, data.emergencyWeekDates);
    }
  }, []);

  const flushPendingRemotePatch = useCallback(() => {
    if (remotePatchTimerRef.current) {
      clearTimeout(remotePatchTimerRef.current);
      remotePatchTimerRef.current = null;
    }
    const pending = pendingRemotePatchRef.current;
    if (!pending || Object.keys(pending.patch).length === 0) {
      pendingRemotePatchRef.current = null;
      return;
    }
    const { wardId, patch } = pending;
    pendingRemotePatchRef.current = null;

    // Diff-check each patch field against last synced snapshot so identical payloads skip Firestore writes
    const wardHashes = lastSyncedRemoteFieldHashesRef.current[wardId] || {};
    const changedPatch: Record<string, any> = {};
    const nextHashes: Record<string, string> = { ...wardHashes };
    for (const [k, v] of Object.entries(patch)) {
      let serialized = '';
      try {
        serialized = JSON.stringify(v);
      } catch {
        serialized = String(v);
      }
      if (wardHashes[k] !== serialized) {
        changedPatch[k] = v;
        nextHashes[k] = serialized;
      }
    }

    if (Object.keys(changedPatch).length === 0) {
      return;
    }

    lastSyncedRemoteFieldHashesRef.current[wardId] = nextHashes;
    void saveWardWorkspacePatchToFirebase(wardId, changedPatch).catch(() => {});
  }, []);

  useEffect(() => {
    const flushAll = () => {
      flushLocalStoragePersist();
      flushPendingRemotePatch();
    };
    window.addEventListener('pagehide', flushAll);
    window.addEventListener('beforeunload', flushAll);
    return () => {
      window.removeEventListener('pagehide', flushAll);
      window.removeEventListener('beforeunload', flushAll);
      flushAll();
    };
  }, [flushLocalStoragePersist, flushPendingRemotePatch]);

  // Sync DataContext strictly with canonical Firebase UID transitions
  useEffect(() => {
    const applyAuthUser = (fbUser: import('firebase/auth').User | null) => {
      const validSession = isAuthorizedMemberSession(fbUser);
      const uid = validSession ? resolveCanonicalUid(fbUser?.uid) || null : null;
      setCurrentAuthUid(uid);
      if (!uid) {
        setChannels([]);
        setActiveChannelIdState('');
        setUserProfileState(null);
        setUserNameState('');
        setUserPositionState('พยาบาลวิสัญญี');
        setCurrentMemberRole(null);
        setWardMembers([]);
        return;
      }

      const uidWards = normalizeUidWardList(getKnownWardsForUid(uid));
      setChannels(uidWards);

      const fallbackDisplayName =
        fbUser?.displayName || fbUser?.email?.split('@')[0] || '';

      const cached = getCachedUserProfileForUid(uid);
      if (cached) {
        setUserProfileState(cached);
        setUserNameState(cached.displayName || cached.name || fallbackDisplayName);
        setUserPositionState(cached.position || 'พยาบาลวิสัญญี');
      } else {
        setUserProfileState(null);
        setUserNameState(fallbackDisplayName);
        setUserPositionState('พยาบาลวิสัญญี');
      }

      const activeFromStorage = getActiveWardIdFromStorage();
      if (activeFromStorage) {
        setActiveChannelIdState(activeFromStorage);
      }
    };

    const unsubscribe = onAuthStateChanged(auth, applyAuthUser);
    return () => {
      unsubscribe();
    };
  }, []);

  // Listen to UID ward list & profile updates dispatched by useAuth / SettingsModal
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onUidWardsUpdated = (e: Event) => {
      const detail = (e as CustomEvent).detail as { uid?: string | null; wards?: WardChannel[] } | undefined;
      if (!detail || !detail.uid) {
        setChannels([]);
        return;
      }
      if (currentAuthUid && detail.uid !== currentAuthUid) return;
      setChannels(normalizeUidWardList(detail.wards || []));
    };

    const onProfileUpdated = (e: Event) => {
      const detail = (e as CustomEvent).detail as User | null | undefined;
      if (!detail) {
        if (detail === null) {
          setUserProfileState(null);
          setUserNameState('');
          setUserPositionState('พยาบาลวิสัญญี');
        }
        return;
      }
      if (currentAuthUid && detail.uid && detail.uid !== currentAuthUid) return;
      setUserProfileState(detail);
      if (detail.displayName || detail.name) {
        setUserNameState(detail.displayName || detail.name);
      }
      if (detail.position) {
        setUserPositionState(detail.position);
      }
    };

    window.addEventListener('uid_wards_updated', onUidWardsUpdated);
    window.addEventListener('user_profile_updated', onProfileUpdated);
    return () => {
      window.removeEventListener('uid_wards_updated', onUidWardsUpdated);
      window.removeEventListener('user_profile_updated', onProfileUpdated);
    };
  }, [currentAuthUid]);

  // Sync session unlock state whenever wardId or pinHash changes
  useEffect(() => {
    if (!channelData.pinEnabled || !channelData.pinHash) {
      setIsSessionUnlocked(true);
    } else {
      setIsSessionUnlocked(isWardSessionUnlocked(activeChannelId, channelData.pinHash));
    }
  }, [activeChannelId, channelData.pinEnabled, channelData.pinHash]);

  // 100% Real-Time Firestore Listener on `wards/{wardId}` (Desktop, Mobile & Incognito)
  useEffect(() => {
    const wardId = resolveWardId(activeChannelId);
    if (!wardId) {
      setWardSyncReady(false);
      return;
    }
    const isMaster = isDefaultWard(wardId);
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;

    setWardSyncReady(false);

    const startWardSync = async () => {
      try {
        await ensureWardWorkspaceInitialized(wardId);
      } catch {
        // Offline or network transient; still attach listener for cache + reconnect
      }
      if (cancelled) return;

      unsubscribe = subscribeWardWorkspace(wardId, (remoteDoc, meta) => {
        if (cancelled) return;
        setWardSyncReady(true);

        if (!remoteDoc) return;

        // Keep ward display name synced in this UID's known-wards list (only for non-personal wards the user joined)
        if (!isPersonalScopeId(wardId) && typeof remoteDoc.name === 'string' && remoteDoc.name.trim()) {
          const syncedName = normalizeMasterWardName(wardId, remoteDoc.name);
          setChannels((prev) => {
            const exists = prev.some((c) => resolveWardId(c.id) === wardId);
            if (!exists) return prev;
            const next = prev.map((c) =>
              resolveWardId(c.id) === wardId ? { ...c, name: syncedName } : c
            );
            if (currentAuthUid) {
              saveKnownWardsForUid(currentAuthUid, next);
            }
            return next;
          });
        }

        const remoteUpdatedMs = Date.parse(String(remoteDoc.updatedAt || '')) || 0;
        let localOfflineOverrideMs = 0;
        try {
          localOfflineOverrideMs = Number(localStorage.getItem(`anesthesia_offline_override_ts_${wardId}`) || '0') || 0;
        } catch {
          localOfflineOverrideMs = 0;
        }
        const isQuotaOrCache = getIsQuotaExceeded() || Boolean(meta.fromCache);
        const keepLocalOfflineSnapshot =
          localOfflineOverrideMs > 0 && (localOfflineOverrideMs > remoteUpdatedMs || isQuotaOrCache);

        if (!isQuotaOrCache && localOfflineOverrideMs > 0 && remoteUpdatedMs >= localOfflineOverrideMs) {
          try {
            localStorage.removeItem(`anesthesia_offline_override_ts_${wardId}`);
          } catch {}
        }

        const flagsKey =
          wardId === DEFAULT_WARD_ID
            ? 'anesthesia_cleared_flags'
            : `anesthesia_cleared_flags_${wardId}`;
        let curLocalFlags: Record<string, any> | null = null;
        try {
          const rawFlags = localStorage.getItem(flagsKey);
          if (rawFlags) curLocalFlags = JSON.parse(rawFlags);
        } catch {
          curLocalFlags = null;
        }
        const curLocalFlagsMs = Date.parse(String(curLocalFlags?.updatedAt || '')) || 0;
        const preferLocalFlags =
          keepLocalOfflineSnapshot || (curLocalFlagsMs > 0 && curLocalFlagsMs > remoteUpdatedMs);

        const localStoredForWard = preferLocalFlags
          ? getStored<ChannelData | null>(getChannelDbKey(wardId), null)
          : null;

        const remoteTombstones = Array.isArray(remoteDoc.deletedItemIds)
          ? remoteDoc.deletedItemIds
          : [];
        const resolvedTombstones = keepLocalOfflineSnapshot
          ? Array.isArray(localStoredForWard?.deletedItemIds)
            ? localStoredForWard!.deletedItemIds!
            : getDeletedItemIds(wardId)
          : meta.hasPendingWrites
          ? Array.from(new Set([...getDeletedItemIds(wardId), ...remoteTombstones]))
          : setDeletedItemIds(wardId, remoteTombstones);
        if (meta.hasPendingWrites || keepLocalOfflineSnapshot) {
          setDeletedItemIds(wardId, resolvedTombstones);
        }
        const tombstoneSet = new Set(resolvedTombstones);

        const bagCleared =
          preferLocalFlags && typeof localStoredForWard?.bagCleared === 'boolean'
            ? localStoredForWard.bagCleared
            : preferLocalFlags && typeof curLocalFlags?.bagCleared === 'boolean'
            ? curLocalFlags.bagCleared
            : Boolean(remoteDoc.bagCleared);
        const cartCleared =
          preferLocalFlags && typeof localStoredForWard?.cartCleared === 'boolean'
            ? localStoredForWard.cartCleared
            : preferLocalFlags && typeof curLocalFlags?.cartCleared === 'boolean'
            ? curLocalFlags.cartCleared
            : Boolean(remoteDoc.cartCleared);
        const equipmentCleared =
          preferLocalFlags && typeof localStoredForWard?.equipmentCleared === 'boolean'
            ? localStoredForWard.equipmentCleared
            : preferLocalFlags && typeof curLocalFlags?.equipmentCleared === 'boolean'
            ? curLocalFlags.equipmentCleared
            : Boolean(remoteDoc.equipmentCleared);
        const drugsCleared =
          preferLocalFlags && typeof localStoredForWard?.drugsCleared === 'boolean'
            ? localStoredForWard.drugsCleared
            : preferLocalFlags && typeof curLocalFlags?.drugsCleared === 'boolean'
            ? curLocalFlags.drugsCleared
            : Boolean(remoteDoc.drugsCleared);
        const equipmentSeeded =
          preferLocalFlags && typeof localStoredForWard?.equipmentSeeded === 'boolean'
            ? localStoredForWard.equipmentSeeded
            : preferLocalFlags && typeof curLocalFlags?.equipmentSeeded === 'boolean'
            ? curLocalFlags.equipmentSeeded
            : Boolean(remoteDoc.equipmentSeeded);
        const drugsSeeded =
          preferLocalFlags && typeof localStoredForWard?.drugsSeeded === 'boolean'
            ? localStoredForWard.drugsSeeded
            : preferLocalFlags && typeof curLocalFlags?.drugsSeeded === 'boolean'
            ? curLocalFlags.drugsSeeded
            : Boolean(remoteDoc.drugsSeeded);

        // Mirror cleared flags into device local cache without letting stale remote docs overwrite newer local overrides
        try {
          const resolvedUpdatedAt = keepLocalOfflineSnapshot
            ? new Date(Math.max(localOfflineOverrideMs, curLocalFlagsMs)).toISOString()
            : preferLocalFlags && curLocalFlags?.updatedAt
            ? curLocalFlags.updatedAt
            : remoteDoc.updatedAt || new Date().toISOString();
          localStorage.setItem(
            flagsKey,
            JSON.stringify({
              bagCleared,
              cartCleared,
              equipmentCleared,
              drugsCleared,
              equipmentSeeded,
              drugsSeeded,
              updatedAt: resolvedUpdatedAt,
            })
          );
        } catch {
          // Ignore quota errors
        }

        const remoteListsRaw =
          keepLocalOfflineSnapshot && localStoredForWard?.lists && typeof localStoredForWard.lists === 'object'
            ? localStoredForWard.lists
            : remoteDoc.lists && typeof remoteDoc.lists === 'object'
            ? remoteDoc.lists
            : {};
        const remoteHasAnyLists =
          Boolean(remoteListsRaw.bag?.groups && Object.keys(remoteListsRaw.bag.groups).length > 0) ||
          Boolean(remoteListsRaw.cart?.groups && Object.keys(remoteListsRaw.cart.groups).length > 0);

        let nextLists: Record<'bag' | 'cart' | string, ListConfig>;
        if (remoteHasAnyLists || bagCleared || cartCleared) {
          nextLists = {
            bag: {
              title: remoteListsRaw.bag?.title || DEFAULT_LISTS.bag.title,
              sheet: remoteListsRaw.bag?.sheet || DEFAULT_LISTS.bag.sheet,
              groups: bagCleared ? {} : remoteListsRaw.bag?.groups || {},
            },
            cart: {
              title: remoteListsRaw.cart?.title || DEFAULT_LISTS.cart.title,
              sheet: remoteListsRaw.cart?.sheet || DEFAULT_LISTS.cart.sheet,
              groups: cartCleared ? {} : remoteListsRaw.cart?.groups || {},
            },
          };
          nextLists = filterListsMapByTombstones(nextLists, tombstoneSet);
        } else if (isMaster) {
          // Brand-new ANES-MASTER with empty lists & not cleared -> display canonical defaults in state only (never auto-write inside onSnapshot)
          nextLists = filterListsMapByTombstones(
            sanitizeListsForChannel(DEFAULT_LISTS as Record<string, ListConfig>),
            tombstoneSet
          );
        } else {
          nextLists = buildEmptyListsSkeleton();
        }

        const nextGlobalChecks =
          keepLocalOfflineSnapshot && localStoredForWard?.globalChecks && typeof localStoredForWard.globalChecks === 'object'
            ? (localStoredForWard.globalChecks as Record<string, Record<string, CheckItemState>>)
            : remoteDoc.globalChecks && typeof remoteDoc.globalChecks === 'object'
            ? (remoteDoc.globalChecks as Record<string, Record<string, CheckItemState>>)
            : {};
        const nextWeekDates =
          remoteDoc.emergencyWeekDates && typeof remoteDoc.emergencyWeekDates === 'object'
            ? (remoteDoc.emergencyWeekDates as Record<string, Record<number, string>>)
            : {};

        // Record actual remote hashes so unchanged remote fields won't trigger duplicate writes later
        // (while keeping locally-overridden flags dirty when keepLocalOfflineSnapshot/preferLocalFlags is active)
        try {
          lastSyncedRemoteFieldHashesRef.current[wardId] = {
            ...(lastSyncedRemoteFieldHashesRef.current[wardId] || {}),
            lists: JSON.stringify(
              keepLocalOfflineSnapshot
                ? remoteDoc.lists || {}
                : nextLists
            ),
            globalChecks: JSON.stringify(
              keepLocalOfflineSnapshot
                ? remoteDoc.globalChecks || {}
                : nextGlobalChecks
            ),
            emergencyWeekDates: JSON.stringify(nextWeekDates),
            deletedItemIds: JSON.stringify(
              keepLocalOfflineSnapshot ? remoteTombstones : resolvedTombstones
            ),
            bagCleared: JSON.stringify(Boolean(remoteDoc.bagCleared)),
            cartCleared: JSON.stringify(Boolean(remoteDoc.cartCleared)),
            equipmentCleared: JSON.stringify(Boolean(remoteDoc.equipmentCleared)),
            drugsCleared: JSON.stringify(Boolean(remoteDoc.drugsCleared)),
          };
        } catch {
          // Ignore serialization errors
        }

        const pendingForWard =
          pendingRemotePatchRef.current && pendingRemotePatchRef.current.wardId === wardId
            ? pendingRemotePatchRef.current.patch
            : null;

        const mergedLists = pendingForWard?.lists !== undefined
          ? pendingForWard.lists
          : nextLists;
        const mergedGlobalChecks = pendingForWard?.globalChecks !== undefined
          ? (pendingForWard.globalChecks as Record<string, Record<string, CheckItemState>>)
          : nextGlobalChecks;
        const mergedWeekDates = pendingForWard?.emergencyWeekDates !== undefined
          ? (pendingForWard.emergencyWeekDates as Record<string, Record<number, string>>)
          : nextWeekDates;

        const nextData: ChannelData = {
          lists: mergedLists,
          globalChecks: mergedGlobalChecks,
          emergencyWeekDates: mergedWeekDates,
          deletedItemIds: resolvedTombstones,
          bagCleared,
          cartCleared,
          equipmentCleared,
          drugsCleared,
          equipmentSeeded,
          drugsSeeded,
          pinEnabled: Boolean(remoteDoc.pinEnabled),
          pinHash: typeof remoteDoc.pinHash === 'string' ? remoteDoc.pinHash : undefined,
          pinSalt: typeof remoteDoc.pinSalt === 'string' ? remoteDoc.pinSalt : undefined,
        };

        setChannelData(nextData);
        if (!pendingForWard && !keepLocalOfflineSnapshot) {
          setStored(getChannelDbKey(wardId), nextData);
          setStored(getChannelListsKey(wardId), mergedLists);
          setStored(getChannelChecksKey(wardId), mergedGlobalChecks);
          setStored(getChannelWeekDatesKey(wardId), mergedWeekDates);
          if (isMaster) {
            setStored(STORAGE_KEYS.CUSTOM_LISTS, mergedLists);
            setStored(STORAGE_KEYS.GLOBAL_CHECKS, mergedGlobalChecks);
            setStored(STORAGE_KEYS.EMER_WEEK_DATES, mergedWeekDates);
          }
        }

        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('channel_data_updated', {
              detail: { channelId: wardId, data: nextData, fromRemote: true },
            })
          );
        }
      });
    };

    void startWardSync();

    return () => {
      cancelled = true;
      try {
        unsubscribe?.();
      } catch {
        // Ignore cleanup failure
      }
    };
  }, [activeChannelId, currentAuthUid]);

  // Real-time Ward Member Permissions listener (`wards/{wardId}/members/{uid}`) + member presence
  const personalScopeId = currentAuthUid ? makePersonalScopeId(currentAuthUid) : '';
  const fbUser = auth.currentUser;
  const isOwnerEmail = Boolean(
    fbUser?.emailVerified && (fbUser.email || '').toLowerCase().trim() === OWNER_BOOTSTRAP_EMAIL
  );
  const resolvedActiveScope = resolveWardId(activeChannelId);
  const isPersonalWorkspace = Boolean(
    currentAuthUid &&
      (resolvedActiveScope === personalScopeId ||
        resolvedActiveScope === `PERSONAL_${currentAuthUid}`)
  );
  const canAccessAdmin = Boolean(
    currentAuthUid && (isOwnerEmail || currentMemberRole === 'admin' || isPersonalWorkspace)
  );

  const latestUserProfileRef = useRef<User | null>(userProfile);
  useEffect(() => {
    latestUserProfileRef.current = userProfile;
  }, [userProfile]);

  const lastPresenceSentRef = useRef<string>('');

  useEffect(() => {
    const wardId = resolveWardId(activeChannelId);
    if (!wardId || !currentAuthUid) {
      setCurrentMemberRole(null);
      return;
    }

    let cancelled = false;
    const prof = latestUserProfileRef.current;
    const presenceKey = `${wardId}|${currentAuthUid}|${prof?.displayName || prof?.name || ''}|${prof?.position || ''}|${prof?.avatarUrl || prof?.avatar || ''}`;
    if (lastPresenceSentRef.current !== presenceKey) {
      lastPresenceSentRef.current = presenceKey;
      void upsertWardMemberPresence(wardId, prof, { isOnline: true }).catch(() => {});
    }

    const unsubMember = subscribeWardMemberDoc(wardId, currentAuthUid, (member) => {
      if (cancelled) return;
      setCurrentMemberRole(member?.role ?? null);
    });

    const handlePageHide = () => {
      void markWardMemberOffline(wardId, currentAuthUid).catch(() => {});
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('pagehide', handlePageHide);
      window.addEventListener('beforeunload', handlePageHide);
    }

    return () => {
      cancelled = true;
      if (typeof window !== 'undefined') {
        window.removeEventListener('pagehide', handlePageHide);
        window.removeEventListener('beforeunload', handlePageHide);
      }
      unsubMember();
    };
  }, [
    activeChannelId,
    currentAuthUid,
    userProfile?.displayName,
    userProfile?.name,
    userProfile?.position,
    userProfile?.avatarUrl,
    userProfile?.avatar,
  ]);

  useEffect(() => {
    const wardId = resolveWardId(activeChannelId);
    if (!wardId || !currentAuthUid) {
      setWardMembers([]);
      return;
    }
    const unsubMembers = subscribeWardMembers(wardId, (members) => {
      setWardMembers(members);
    });
    return () => {
      unsubMembers();
    };
  }, [activeChannelId, currentAuthUid]);

  // Optimistic 0ms React state update with 2000ms debounced localStorage & Firestore background sync
  const updateChannelData = useCallback(
    (
      newData: Partial<ChannelData> | ((prev: ChannelData) => Partial<ChannelData>),
      options?: { skipRemoteSync?: boolean }
    ) => {
      const wardId = resolveWardId(activeChannelId);
      const prevSnapshot = latestChannelDataRef.current;
      const patch = typeof newData === 'function' ? newData(prevSnapshot) : newData;
      const updated: ChannelData = { ...prevSnapshot, ...patch };
      latestChannelDataRef.current = updated;

      const remotePatch: Record<string, any> = {};
      if (patch.lists !== undefined) remotePatch.lists = patch.lists;
      if (patch.globalChecks !== undefined) remotePatch.globalChecks = patch.globalChecks;
      if (patch.emergencyWeekDates !== undefined) {
        remotePatch.emergencyWeekDates = patch.emergencyWeekDates;
      }
      let hasCriticalStructuralChange = false;
      if (patch.deletedItemIds !== undefined) {
        const cleanIds = setDeletedItemIds(wardId, patch.deletedItemIds || []);
        updated.deletedItemIds = cleanIds;
        remotePatch.deletedItemIds = cleanIds;
        hasCriticalStructuralChange = true;
      }
      if (patch.bagCleared !== undefined) {
        remotePatch.bagCleared = patch.bagCleared;
        hasCriticalStructuralChange = true;
      }
      if (patch.cartCleared !== undefined) {
        remotePatch.cartCleared = patch.cartCleared;
        hasCriticalStructuralChange = true;
      }
      if (patch.equipmentCleared !== undefined) {
        remotePatch.equipmentCleared = patch.equipmentCleared;
        hasCriticalStructuralChange = true;
      }
      if (patch.drugsCleared !== undefined) {
        remotePatch.drugsCleared = patch.drugsCleared;
        hasCriticalStructuralChange = true;
      }
      if (patch.equipmentSeeded !== undefined) {
        remotePatch.equipmentSeeded = patch.equipmentSeeded;
        hasCriticalStructuralChange = true;
      }
      if (patch.drugsSeeded !== undefined) {
        remotePatch.drugsSeeded = patch.drugsSeeded;
        hasCriticalStructuralChange = true;
      }

      const prevLocal = pendingLocalPersistRef.current;
      if (prevLocal && prevLocal.wardId !== wardId) {
        flushLocalStoragePersist();
      }
      pendingLocalPersistRef.current = {
        wardId,
        data: updated,
        writeLists: Boolean(patch.lists) || Boolean(prevLocal?.wardId === wardId && prevLocal.writeLists),
        writeChecks: Boolean(patch.globalChecks) || Boolean(prevLocal?.wardId === wardId && prevLocal.writeChecks),
        writeWeekDates: Boolean(patch.emergencyWeekDates) || Boolean(prevLocal?.wardId === wardId && prevLocal.writeWeekDates),
      };
      if (localPersistTimerRef.current) clearTimeout(localPersistTimerRef.current);
      localPersistTimerRef.current = setTimeout(
        flushLocalStoragePersist,
        hasCriticalStructuralChange ? 20 : 180
      );

      if (!options?.skipRemoteSync && Object.keys(remotePatch).length > 0) {
        if (pendingRemotePatchRef.current && pendingRemotePatchRef.current.wardId !== wardId) {
          flushPendingRemotePatch();
        }
        pendingRemotePatchRef.current = {
          wardId,
          patch: {
            ...(pendingRemotePatchRef.current?.wardId === wardId
              ? pendingRemotePatchRef.current.patch
              : {}),
            ...remotePatch,
          },
        };
        if (remotePatchTimerRef.current) clearTimeout(remotePatchTimerRef.current);
        remotePatchTimerRef.current = setTimeout(
          flushPendingRemotePatch,
          hasCriticalStructuralChange ? 150 : 2000
        );
      }

      if (
        !options?.skipRemoteSync &&
        (getIsQuotaExceeded() || (typeof navigator !== 'undefined' && navigator.onLine === false)) &&
        Object.keys(remotePatch).length > 0
      ) {
        try {
          localStorage.setItem(`anesthesia_offline_override_ts_${wardId}`, String(Date.now()));
        } catch {}
      }

      setChannelData(updated);
    },
    [activeChannelId, flushLocalStoragePersist, flushPendingRemotePatch]
  );

  // Hydrates React state + local cache from real-time overlay without echoing back to Firestore
  const applySyncedLists = useCallback(
    (nextLists: Record<'bag' | 'cart' | string, ListConfig>) => {
      const wardId = resolveWardId(activeChannelId);
      const updated = { ...latestChannelDataRef.current, lists: nextLists };
      latestChannelDataRef.current = updated;
      setStored(getChannelDbKey(wardId), updated);
      setStored(getChannelListsKey(wardId), nextLists);
      if (isDefaultWard(wardId)) {
        setStored(STORAGE_KEYS.CUSTOM_LISTS, nextLists);
      }
      setChannelData(updated);
    },
    [activeChannelId]
  );

  const activeChannel = React.useMemo(() => {
    const resolved = resolveWardId(activeChannelId);
    if (isPersonalScopeId(resolved)) {
      return {
        id: resolved,
        name: 'พื้นที่ส่วนตัว (Personal)',
        isDefault: false,
        createdAt: new Date().toISOString(),
      };
    }
    const found = channels.find((c) => resolveWardId(c.id) === resolved);
    if (found) return found;
    return {
      id: resolved,
      name: resolved === DEFAULT_WARD_ID ? DEFAULT_CHANNELS[0].name : `ห้องวอร์ด ${resolved}`,
      isDefault: resolved === DEFAULT_WARD_ID,
      createdAt: new Date().toISOString(),
    };
  }, [channels, activeChannelId]);

  const setActiveChannelId = useCallback(
    (id: string) => {
      const resolved = saveActiveWardIdToStorage(id);
      setActiveChannelIdState(resolved);

      if (resolved && !isPersonalScopeId(resolved) && currentAuthUid) {
        setChannels((prev) => {
          if (prev.some((c) => resolveWardId(c.id) === resolved)) return prev;
          const next = normalizeUidWardList([
            ...prev,
            {
              id: resolved,
              name: resolved === DEFAULT_WARD_ID ? DEFAULT_CHANNELS[0].name : `ห้องวอร์ด ${resolved}`,
              isDefault: resolved === DEFAULT_WARD_ID,
              createdAt: new Date().toISOString(),
            },
          ]);
          saveKnownWardsForUid(currentAuthUid, next);
          return next;
        });
      }

      if (typeof window !== 'undefined' && resolved) {
        const key = getChannelDbKey(resolved);
        const localTombstones = getDeletedItemIds(resolved);
        const stored = getStored<ChannelData | null>(key, null);
        if (stored && stored.lists) {
          setChannelData({
            ...stored,
            lists: filterListsMapByTombstones(stored.lists, localTombstones),
            globalChecks: stored.globalChecks || {},
            emergencyWeekDates: stored.emergencyWeekDates || {},
            deletedItemIds: localTombstones,
          });
        }
        window.dispatchEvent(new Event('storage'));
      }
    },
    [currentAuthUid]
  );

  const switchWard = useCallback(
    async (
      wardCode: string,
      options?: { name?: string; duplicateFromMaster?: boolean }
    ): Promise<{ ok: boolean; wardId: string; error?: string }> => {
      const rawTrimmed = String(wardCode || '').trim();
      if (!rawTrimmed) {
        return { ok: false, wardId: activeChannelId, error: 'กรุณาระบุรหัสห้องวอร์ด' };
      }
      if (!isValidScopeId(rawTrimmed)) {
        return {
          ok: false,
          wardId: activeChannelId,
          error: 'รหัสห้องวอร์ดต้องมี 2–48 ตัวอักษร (ใช้ A-Z, 0-9, _ หรือ - เท่านั้น)',
        };
      }

      const targetWardId = resolveWardId(rawTrimmed);
      const isPersonal = isPersonalScopeId(targetWardId);
      const existingRemote = await fetchChannelDataFromFirebase(targetWardId).catch(() => null);

      const displayName =
        options?.name?.trim() ||
        existingRemote?.name ||
        (isPersonal
          ? 'พื้นที่ส่วนตัว (Personal)'
          : targetWardId === DEFAULT_WARD_ID
          ? DEFAULT_CHANNELS[0].name
          : `ห้องวอร์ด ${targetWardId}`);

      if (!existingRemote) {
        const masterData = getStored<ChannelData | null>(getChannelDbKey(DEFAULT_WARD_ID), null);
        const sourceLists = masterData?.lists || channelData.lists || getInitialLists();
        const seedLists =
          options?.duplicateFromMaster !== false
            ? sanitizeListsForChannel(sourceLists)
            : buildEmptyListsSkeleton();
        await ensureWardWorkspaceInitialized(targetWardId, {
          name: displayName,
          lists: seedLists,
          globalChecks: {},
          emergencyWeekDates: {},
          deletedItemIds: [],
        });
      }

      const uid =
        currentAuthUid ||
        (isAuthorizedMemberSession(auth.currentUser) ? resolveCanonicalUid(auth.currentUser?.uid) : '');
      if (!isPersonal && uid) {
        setChannels((prev) => {
          const hasWard = prev.some((c) => resolveWardId(c.id) === targetWardId);
          const next = normalizeUidWardList(
            hasWard
              ? prev.map((c) =>
                  resolveWardId(c.id) === targetWardId ? { ...c, name: displayName } : c
                )
              : [
                  ...prev,
                  {
                    id: targetWardId,
                    name: displayName,
                    isDefault: targetWardId === DEFAULT_WARD_ID,
                    createdAt: new Date().toISOString(),
                  },
                ]
          );
          saveKnownWardsForUid(uid, next);
          void saveJoinedWardsToFirebase(next, {
            displayName: userName,
            position: userPosition,
          }).catch(() => {});
          return next;
        });
      }

      if (uid) {
        saveLastWorkspaceForUid(uid, {
          mode: isPersonal ? 'personal' : 'ward',
          scopeId: targetWardId,
          wardCode: isPersonal ? undefined : targetWardId,
          label: displayName,
          updatedAt: new Date().toISOString(),
        });
      }

      setActiveChannelId(targetWardId);
      return { ok: true, wardId: targetWardId };
    },
    [activeChannelId, channelData.lists, currentAuthUid, setActiveChannelId, userName, userPosition]
  );

  const addChannel = (
    name: string,
    duplicateFromMaster: boolean = true,
    customCode?: string
  ): WardChannel => {
    const cleanName = name.trim() || 'ห้องวอร์ดใหม่';
    const rawCode =
      customCode && isValidWardCodeInput(customCode)
        ? resolveWardId(customCode)
        : `WARD-${Date.now().toString(36).toUpperCase()}`;

    const newChan: WardChannel = {
      id: rawCode,
      name: cleanName,
      isDefault: rawCode === DEFAULT_WARD_ID,
      createdAt: new Date().toISOString(),
    };

    const nextChannels = normalizeUidWardList([...channels, newChan]);
    setChannels(nextChannels);
    const uid =
      currentAuthUid ||
      (isAuthorizedMemberSession(auth.currentUser) ? resolveCanonicalUid(auth.currentUser?.uid) : '');
    if (uid) {
      saveKnownWardsForUid(uid, nextChannels);
      void saveJoinedWardsToFirebase(nextChannels, {
        displayName: userName,
        position: userPosition,
      }).catch(() => {});
    }

    const masterData = getStored<ChannelData | null>(getChannelDbKey(DEFAULT_WARD_ID), null);
    const sourceLists = masterData?.lists || channelData.lists || getInitialLists();
    const cleanLists = duplicateFromMaster
      ? sanitizeListsForChannel(sourceLists)
      : buildEmptyListsSkeleton();

    const newChannelData: ChannelData = {
      lists: cleanLists,
      globalChecks: {},
      emergencyWeekDates: {},
      deletedItemIds: [],
    };

    setStored(getChannelDbKey(rawCode), newChannelData);
    setStored(getChannelListsKey(rawCode), cleanLists);
    setStored(getChannelChecksKey(rawCode), {});
    setStored(getChannelWeekDatesKey(rawCode), {});

    void ensureWardWorkspaceInitialized(rawCode, {
      name: cleanName,
      lists: cleanLists,
      globalChecks: {},
      emergencyWeekDates: {},
      deletedItemIds: [],
    }).catch(() => {});

    setActiveChannelId(rawCode);
    setChannelData(newChannelData);

    return newChan;
  };

  const removeChannel = (id: string) => {
    const resolved = resolveWardId(id);
    if (isDefaultWard(resolved)) return;

    const nextChannels = normalizeUidWardList(
      channels.filter((c) => resolveWardId(c.id) !== resolved)
    );
    setChannels(nextChannels);
    const uid =
      currentAuthUid ||
      (isAuthorizedMemberSession(auth.currentUser) ? resolveCanonicalUid(auth.currentUser?.uid) : '');
    if (uid) {
      saveKnownWardsForUid(uid, nextChannels);
      void saveJoinedWardsToFirebase(nextChannels, {
        displayName: userName,
        position: userPosition,
      }).catch(() => {});
    }

    if (typeof window !== 'undefined') {
      localStorage.removeItem(getChannelDbKey(resolved));
      localStorage.removeItem(getChannelListsKey(resolved));
      localStorage.removeItem(getChannelChecksKey(resolved));
      localStorage.removeItem(getChannelWeekDatesKey(resolved));
    }

    void deleteChannelInFirebase(resolved).catch(() => false);

    if (resolveWardId(activeChannelId) === resolved) {
      const fallbackScope =
        nextChannels[0]?.id || (uid ? makePersonalScopeId(uid) : '');
      if (fallbackScope) {
        setActiveChannelId(fallbackScope);
      }
    }
  };

  const renameChannel = (id: string, newName: string) => {
    const trimmed = newName.trim();
    if (!trimmed) return;
    const resolved = resolveWardId(id);
    const nextChannels = channels.map((c) =>
      resolveWardId(c.id) === resolved ? { ...c, name: trimmed } : c
    );
    setChannels(nextChannels);
    const uid =
      currentAuthUid ||
      (isAuthorizedMemberSession(auth.currentUser) ? resolveCanonicalUid(auth.currentUser?.uid) : '');
    if (uid) {
      saveKnownWardsForUid(uid, nextChannels);
      void saveJoinedWardsToFirebase(nextChannels, {
        displayName: userName,
        position: userPosition,
      }).catch(() => {});
    }
    void saveWardWorkspacePatchToFirebase(resolved, { name: trimmed }).catch(() => {});
  };

  const createWardWorkspace = useCallback(
    async (input: {
      name: string;
      wardCode: string;
      duplicateFromMaster: boolean;
      switchToNew?: boolean;
    }): Promise<{ ok: boolean; wardId?: string; channel?: WardChannel; error?: string }> => {
      const cleanName = String(input.name || '').trim();
      if (!cleanName) {
        return { ok: false, error: 'กรุณาระบุชื่อห้องวอร์ด' };
      }

      const formattedCode = String(input.wardCode || '')
        .trim()
        .toUpperCase()
        .replace(/\s+/g, '-');
      if (!formattedCode || !isValidWardCodeInput(formattedCode) || isPersonalScopeId(formattedCode)) {
        return {
          ok: false,
          error: 'รหัสเข้าห้องต้องมี 2–48 ตัวอักษร (ใช้ A-Z, 0-9, _ หรือ - เท่านั้น)',
        };
      }

      const targetCode = resolveWardId(formattedCode);
      if (!targetCode) {
        return { ok: false, error: 'รหัสเข้าห้องไม่ถูกต้อง' };
      }

      if (channels.some((c) => resolveWardId(c.id) === targetCode)) {
        return {
          ok: false,
          error: `รหัสห้อง "${targetCode}" มีอยู่ในรายการแล้ว กรุณาใช้รหัสอื่น`,
        };
      }

      const existsCheck = await checkWardExistsInFirebase(targetCode);
      if (existsCheck.exists) {
        return {
          ok: false,
          error: `รหัสห้อง "${targetCode}" ถูกใช้งานแล้วใน Firestore กรุณาใช้รหัสอื่น`,
        };
      }

      const hasValidGroups = (l?: Record<string, ListConfig>) =>
        Boolean(
          (l?.bag?.groups && Object.keys(l.bag.groups).length > 0) ||
            (l?.cart?.groups && Object.keys(l.cart.groups).length > 0)
        );

      let seedLists: Record<'bag' | 'cart' | string, ListConfig>;
      if (input.duplicateFromMaster) {
        const masterCached = getStored<ChannelData | null>(getChannelDbKey(DEFAULT_WARD_ID), null);
        let sourceLists: Record<string, ListConfig> | undefined = hasValidGroups(masterCached?.lists)
          ? masterCached?.lists
          : undefined;
        if (!sourceLists) {
          const remoteMaster = await fetchChannelDataFromFirebase(DEFAULT_WARD_ID).catch(() => null);
          if (hasValidGroups(remoteMaster?.lists)) {
            sourceLists = remoteMaster.lists;
          }
        }
        if (!sourceLists && hasValidGroups(channelData.lists)) {
          sourceLists = channelData.lists;
        }
        if (!sourceLists) {
          sourceLists = getInitialLists();
        }
        seedLists = sanitizeListsForChannel(sourceLists);
      } else {
        seedLists = buildEmptyListsSkeleton();
      }

      const created = await ensureWardWorkspaceInitialized(targetCode, {
        name: cleanName,
        lists: seedLists,
        globalChecks: {},
        emergencyWeekDates: {},
        deletedItemIds: [],
      });

      if (!created) {
        return {
          ok: false,
          error: 'ไม่สามารถสร้างห้องวอร์ดใหม่บน Firestore ได้ กรุณาตรวจสอบการเชื่อมต่อ',
        };
      }

      const uid =
        currentAuthUid ||
        (isAuthorizedMemberSession(auth.currentUser) ? resolveCanonicalUid(auth.currentUser?.uid) : '');
      if (uid) {
        await saveWardMemberRole(targetCode, uid, 'admin', {
          displayName:
            userName || auth.currentUser?.displayName || 'Admin',
          email: null,
          avatarUrl: userProfile?.avatarUrl ?? userProfile?.avatar ?? null,
        }).catch(() => false);
      }

      const newChan: WardChannel = {
        id: targetCode,
        name: cleanName,
        isDefault: targetCode === DEFAULT_WARD_ID,
        createdAt: new Date().toISOString(),
      };

      const newChannelData: ChannelData = {
        lists: seedLists,
        globalChecks: {},
        emergencyWeekDates: {},
        deletedItemIds: [],
      };

      setStored(getChannelDbKey(targetCode), newChannelData);
      setStored(getChannelListsKey(targetCode), seedLists);
      setStored(getChannelChecksKey(targetCode), {});
      setStored(getChannelWeekDatesKey(targetCode), {});

      const nextChannels = normalizeUidWardList([...channels, newChan]);
      setChannels(nextChannels);
      if (uid) {
        saveKnownWardsForUid(uid, nextChannels);
        void saveJoinedWardsToFirebase(nextChannels, {
          displayName: userName,
          position: userPosition,
        }).catch(() => {});
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('uid_wards_updated', { detail: { uid, wards: nextChannels } })
          );
        }
      }

      if (input.switchToNew !== false) {
        if (uid) {
          saveLastWorkspaceForUid(uid, {
            mode: 'ward',
            scopeId: targetCode,
            wardCode: targetCode,
            label: cleanName,
            updatedAt: new Date().toISOString(),
          });
        }
        setActiveChannelId(targetCode);
        setChannelData(newChannelData);
      }

      void logAuditEvent({
        action: 'CREATE',
        targetCollection: 'wards',
        targetId: targetCode,
        wardId: targetCode,
        operatorName: userName || 'Admin',
        itemName: `สร้างห้องวอร์ดใหม่: ${cleanName} (${targetCode})`,
        category: 'จัดการห้องวอร์ด',
        oldValue: '-',
        newValue: input.duplicateFromMaster ? 'นำเข้าข้อมูลมาตรฐานเริ่มต้น' : 'โครงสร้างว่าง',
        details: { wardId: targetCode, name: cleanName, duplicateFromMaster: input.duplicateFromMaster },
        currentUser: userProfile,
      });

      return { ok: true, wardId: targetCode, channel: newChan };
    },
    [channelData.lists, channels, currentAuthUid, setActiveChannelId, userName, userPosition, userProfile]
  );

  const updateWardCode = useCallback(
    async (
      oldWardCode: string,
      newWardCode: string
    ): Promise<{ ok: boolean; wardId: string; name?: string; error?: string }> => {
      const resolvedOld = resolveWardId(oldWardCode);
      if (!resolvedOld || isPersonalScopeId(resolvedOld)) {
        return {
          ok: false,
          wardId: resolvedOld || activeChannelId,
          error: 'ไม่สามารถแก้ไขรหัสของพื้นที่ส่วนตัวได้',
        };
      }

      const formattedNew = String(newWardCode || '')
        .trim()
        .toUpperCase()
        .replace(/\s+/g, '-');
      if (!formattedNew || !isValidWardCodeInput(formattedNew) || isPersonalScopeId(formattedNew)) {
        return {
          ok: false,
          wardId: resolvedOld,
          error: 'รหัสห้องใหม่ต้องมี 2–48 ตัวอักษร (ใช้ A-Z, 0-9, _ หรือ - เท่านั้น)',
        };
      }

      const resolvedNew = resolveWardId(formattedNew);
      if (resolvedNew === resolvedOld) {
        return { ok: false, wardId: resolvedOld, error: 'รหัสห้องใหม่ต้องไม่ซ้ำกับรหัสเดิม' };
      }

      if (channels.some((c) => resolveWardId(c.id) === resolvedNew)) {
        return {
          ok: false,
          wardId: resolvedOld,
          error: `รหัสห้อง "${resolvedNew}" มีอยู่ในรายการแล้ว กรุณาใช้รหัสอื่น`,
        };
      }

      flushLocalStoragePersist();
      flushPendingRemotePatch();

      const oldChan = channels.find((c) => resolveWardId(c.id) === resolvedOld);
      const oldName = oldChan?.name || activeChannel.name || `ห้องวอร์ด ${resolvedOld}`;
      const derivedNewName = oldName.includes(`(${resolvedOld})`)
        ? oldName.replace(`(${resolvedOld})`, `(${resolvedNew})`)
        : oldName;

      const migrationRes = await migrateWardCodeInFirebase(resolvedOld, resolvedNew, {
        nextName: derivedNewName,
        fallbackWardData: {
          ...latestChannelDataRef.current,
          name: oldName,
        },
        deleteOldAfterMigrate: resolvedOld !== DEFAULT_WARD_ID,
      });

      if (!migrationRes.ok) {
        return { ok: false, wardId: resolvedOld, error: migrationRes.error };
      }

      // Copy localStorage caches so offline / instant hydration keeps all items & settings
      if (typeof window !== 'undefined') {
        try {
          const oldKeys = getChannelStorageKeys(resolvedOld);
          const newKeys = getChannelStorageKeys(resolvedNew);
          const pairs: Array<[string, string]> = [
            [getChannelDbKey(resolvedOld), getChannelDbKey(resolvedNew)],
            [getChannelListsKey(resolvedOld), getChannelListsKey(resolvedNew)],
            [getChannelChecksKey(resolvedOld), getChannelChecksKey(resolvedNew)],
            [getChannelWeekDatesKey(resolvedOld), getChannelWeekDatesKey(resolvedNew)],
            [oldKeys.EQ, newKeys.EQ],
            [oldKeys.DRUGS, newKeys.DRUGS],
            [
              resolvedOld === DEFAULT_WARD_ID
                ? 'anesthesia_cleared_flags'
                : `anesthesia_cleared_flags_${resolvedOld}`,
              resolvedNew === DEFAULT_WARD_ID
                ? 'anesthesia_cleared_flags'
                : `anesthesia_cleared_flags_${resolvedNew}`,
            ],
            [`anesthesia_ward_app_rules_${resolvedOld}`, `anesthesia_ward_app_rules_${resolvedNew}`],
            [`anesthesia_ward_snapshots_${resolvedOld}`, `anesthesia_ward_snapshots_${resolvedNew}`],
          ];
          pairs.forEach(([fromKey, toKey]) => {
            const val = localStorage.getItem(fromKey);
            if (val !== null) {
              localStorage.setItem(toKey, val);
            }
          });
          setDeletedItemIds(resolvedNew, getDeletedItemIds(resolvedOld));
        } catch {
          // Ignore storage quota issues
        }
      }

      const finalName = migrationRes.name || derivedNewName;
      const updatedEntry: WardChannel = {
        id: resolvedNew,
        name: finalName,
        isDefault: resolvedNew === DEFAULT_WARD_ID,
        createdAt: oldChan?.createdAt || new Date().toISOString(),
      };

      const uid =
        currentAuthUid ||
        (isAuthorizedMemberSession(auth.currentUser) ? resolveCanonicalUid(auth.currentUser?.uid) : '');
      const hasOldInList = channels.some((c) => resolveWardId(c.id) === resolvedOld);
      const nextChannels = normalizeUidWardList(
        hasOldInList
          ? channels.map((c) => (resolveWardId(c.id) === resolvedOld ? updatedEntry : c))
          : [...channels, updatedEntry]
      );
      setChannels(nextChannels);

      if (uid) {
        saveKnownWardsForUid(uid, nextChannels);
        void saveJoinedWardsToFirebase(nextChannels, {
          displayName: userName,
          position: userPosition,
        }).catch(() => {});
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('uid_wards_updated', { detail: { uid, wards: nextChannels } })
          );
        }
        saveLastWorkspaceForUid(uid, {
          mode: 'ward',
          scopeId: resolvedNew,
          wardCode: resolvedNew,
          label: finalName,
          updatedAt: new Date().toISOString(),
        });
      }

      if (resolveWardId(activeChannelId) === resolvedOld) {
        setActiveChannelId(resolvedNew);
      }

      void logAuditEvent({
        action: 'UPDATE',
        targetCollection: 'wards',
        targetId: resolvedNew,
        wardId: resolvedNew,
        operatorName: userName || 'Admin',
        itemName: `เปลี่ยนรหัสห้องวอร์ด ${resolvedOld} -> ${resolvedNew}`,
        category: 'จัดการห้องวอร์ด',
        oldValue: resolvedOld,
        newValue: resolvedNew,
        details: { oldWardId: resolvedOld, newWardId: resolvedNew, name: finalName },
        currentUser: userProfile,
      });

      return { ok: true, wardId: resolvedNew, name: finalName };
    },
    [
      activeChannel.name,
      activeChannelId,
      channels,
      currentAuthUid,
      flushLocalStoragePersist,
      flushPendingRemotePatch,
      setActiveChannelId,
      userName,
      userPosition,
      userProfile,
    ]
  );

  const addBatchItemsToChannel = (
    channelId: string,
    newItems: any[],
    targetType: 'bag' | 'cart' | string = 'bag'
  ) => {
    const targetWardId = resolveWardId(channelId || activeChannelId);
    const key = getChannelDbKey(targetWardId);
    const isActiveTarget = targetWardId === resolveWardId(activeChannelId);
    const currentData = isActiveTarget
      ? latestChannelDataRef.current
      : getStored<ChannelData | null>(key, null) || latestChannelDataRef.current;

    const currentList = currentData.lists?.[targetType] || {
      title: targetType === 'bag' ? 'กระเป๋าฉุกเฉิน' : 'รถฉุกเฉิน',
      sheet: targetType === 'bag' ? 'กระเป๋า Emergency' : 'รถ Emergency',
      groups: {},
    };

    const updatedGroups: Record<string, EquipmentItem[]> = { ...(currentList.groups || {}) };
    const defaultGroupName = 'อุปกรณ์และเวชภัณฑ์ฉุกเฉิน';

    const existingIds = new Set<string>();
    Object.values(updatedGroups).forEach((arr) => {
      (arr || []).forEach((ex) => {
        if (ex?.id) existingIds.add(ex.id);
      });
    });

    newItems.forEach((item, index) => {
      const groupName = item.groupName || item.category || item.group || defaultGroupName;
      if (!updatedGroups[groupName]) {
        updatedGroups[groupName] = [];
      }

      let resolvedId =
        item.id && !existingIds.has(item.id)
          ? String(item.id)
          : `${targetType}_${Date.now()}_${index}_${Math.random().toString(36).substring(2, 7)}`;
      while (existingIds.has(resolvedId)) {
        resolvedId = `${targetType}_${Date.now()}_${index}_${Math.random().toString(36).substring(2, 7)}`;
      }
      existingIds.add(resolvedId);

      const formattedItem: EquipmentItem = {
        id: resolvedId,
        name: sanitizeItemName(item.name || `รายการที่ ${index + 1}`),
        qty: String(item.unitText || item.qty || '1'),
        unitText: String(item.unitText || item.qty || '1'),
        groupName,
        location: item.location || groupName,
        category: groupName,
        exp: item.exp || item.expDate || '-',
        code: item.code || `OCR-${Math.floor(1000 + Math.random() * 9000)}`,
        spec: item.spec || 'มาตรฐานทางการแพทย์',
        subItems:
          Array.isArray(item.subItems) && item.subItems.length > 0 ? item.subItems : undefined,
        subItemQuantities:
          Array.isArray(item.subItemQuantities) && item.subItemQuantities.length > 0
            ? item.subItemQuantities
            : Array.isArray(item.subItems) && item.subItems.length > 0
            ? item.subItems.map(() => 1)
            : undefined,
        checkType:
          Array.isArray(item.subItems) && item.subItems.length > 1 ? 'sub_items' : 'single',
      };

      updatedGroups[groupName].push(formattedItem);
    });

    Object.keys(updatedGroups).forEach((groupName) => {
      updatedGroups[groupName] = sortItemsNaturally(updatedGroups[groupName]);
    });

    const updatedLists = {
      ...currentData.lists,
      [targetType]: {
        ...currentList,
        groups: updatedGroups,
      },
    };

    const nextChannelData: ChannelData = {
      ...currentData,
      lists: updatedLists,
    };

    if (isActiveTarget) {
      latestChannelDataRef.current = nextChannelData;
      setChannelData(nextChannelData);
    }

    setStored(key, nextChannelData);
    setStored(getChannelListsKey(targetWardId), updatedLists);
    if (isDefaultWard(targetWardId)) {
      setStored(STORAGE_KEYS.CUSTOM_LISTS, updatedLists);
    }

    void saveWardWorkspacePatchToFirebase(targetWardId, {
      lists: updatedLists,
      ...(targetType === 'bag' ? { bagCleared: false } : {}),
      ...(targetType === 'cart' ? { cartCleared: false } : {}),
    }).catch(() => {});

    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('channel_data_updated', {
          detail: { channelId: targetWardId, data: nextChannelData },
        })
      );
      window.dispatchEvent(
        new CustomEvent('items_updated', {
          detail: { type: targetType, count: newItems.length },
        })
      );
    }
  };

  const batchUpdateItemQuantities = (
    channelId: string,
    updates: Array<{ itemName: string; newQty: string }>,
    targetType: 'bag' | 'cart' | string = 'bag'
  ) => {
    const targetWardId = resolveWardId(channelId || activeChannelId);
    const key = getChannelDbKey(targetWardId);
    const isActiveTarget = targetWardId === resolveWardId(activeChannelId);
    const currentData = isActiveTarget
      ? latestChannelDataRef.current
      : getStored<ChannelData | null>(key, null) || latestChannelDataRef.current;

    const currentList = currentData.lists?.[targetType];
    if (!currentList || !currentList.groups) return;

    const updatedGroups: Record<string, EquipmentItem[]> = {};

    Object.entries(currentList.groups).forEach(([groupName, items]) => {
      updatedGroups[groupName] = items.map((it) => {
        const matchingUpdate = updates.find(
          (u) =>
            u.itemName.toLowerCase().trim() === it.name.toLowerCase().trim() ||
            it.name.toLowerCase().includes(u.itemName.toLowerCase().trim()) ||
            u.itemName.toLowerCase().includes(it.name.toLowerCase().trim())
        );
        if (matchingUpdate) {
          return {
            ...it,
            qty: matchingUpdate.newQty,
            unitText: matchingUpdate.newQty,
          };
        }
        return it;
      });
    });

    const updatedLists = {
      ...currentData.lists,
      [targetType]: {
        ...currentList,
        groups: updatedGroups,
      },
    };

    const nextChannelData: ChannelData = {
      ...currentData,
      lists: updatedLists,
    };

    if (isActiveTarget) {
      latestChannelDataRef.current = nextChannelData;
      setChannelData(nextChannelData);
    }

    setStored(key, nextChannelData);
    setStored(getChannelListsKey(targetWardId), updatedLists);
    if (isDefaultWard(targetWardId)) {
      setStored(STORAGE_KEYS.CUSTOM_LISTS, updatedLists);
    }

    void saveWardWorkspacePatchToFirebase(targetWardId, { lists: updatedLists }).catch(() => {});

    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('channel_data_updated', {
          detail: { channelId: targetWardId, data: nextChannelData },
        })
      );
      window.dispatchEvent(
        new CustomEvent('items_updated', {
          detail: { type: targetType, count: updates.length },
        })
      );
    }
  };

  const batchAddItems = (type: 'bag' | 'cart' | string, items: any[]) => {
    addBatchItemsToChannel(activeChannelId, items, type);
  };

  const setItems = (type: 'bag' | 'cart' | string, items: any[]) => {
    addBatchItemsToChannel(activeChannelId, items, type);
  };

  const reRenderData = () => {
    const key = getChannelDbKey(activeChannelId);
    const stored = getStored<ChannelData | null>(key, null);
    if (stored) {
      setChannelData({ ...stored });
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('channel_data_updated', { detail: { channelId: activeChannelId } })
      );
    }
  };

  // Optional 4-digit Edit Protection PIN controls
  const unlockWithPin = useCallback(
    async (pin: string): Promise<boolean> => {
      if (!channelData.pinEnabled || !channelData.pinHash) {
        setIsSessionUnlocked(true);
        return true;
      }
      const ok = await verifyPinHash(pin, channelData.pinSalt, channelData.pinHash);
      if (ok) {
        setWardSessionUnlocked(activeChannelId, channelData.pinHash);
        setIsSessionUnlocked(true);
      }
      return ok;
    },
    [activeChannelId, channelData.pinEnabled, channelData.pinHash, channelData.pinSalt]
  );

  const lockSession = useCallback(() => {
    setWardSessionUnlocked(activeChannelId, null);
    if (channelData.pinEnabled) {
      setIsSessionUnlocked(false);
    }
  }, [activeChannelId, channelData.pinEnabled]);

  const enableOrChangePin = useCallback(
    async (
      newPin: string,
      currentPin?: string
    ): Promise<{ ok: boolean; error?: string }> => {
      if (!isValidFourDigitPin(newPin)) {
        return { ok: false, error: 'กรุณาระบุรหัส PIN เป็นตัวเลข 4 หลักเท่านั้น' };
      }
      if (channelData.pinEnabled && channelData.pinHash) {
        const verified = await verifyPinHash(
          currentPin || '',
          channelData.pinSalt,
          channelData.pinHash
        );
        if (!verified) {
          return { ok: false, error: 'รหัส PIN ปัจจุบันไม่ถูกต้อง' };
        }
      }
      const salt = generatePinSalt();
      const digest = await hashPinWithSalt(newPin, salt);
      const wardId = resolveWardId(activeChannelId);

      const saved = await saveWardWorkspacePatchToFirebase(wardId, {
        pinEnabled: true,
        pinHash: digest,
        pinSalt: salt,
      }).catch(() => false);

      if (!saved) {
        return { ok: false, error: 'ไม่สามารถบันทึกรหัส PIN บน Cloud ได้ กรุณาลองใหม่' };
      }

      setWardSessionUnlocked(wardId, digest);
      setIsSessionUnlocked(true);
      setChannelData((prev) => ({
        ...prev,
        pinEnabled: true,
        pinHash: digest,
        pinSalt: salt,
      }));
      return { ok: true };
    },
    [activeChannelId, channelData.pinEnabled, channelData.pinHash, channelData.pinSalt]
  );

  const disablePin = useCallback(
    async (currentPin: string): Promise<{ ok: boolean; error?: string }> => {
      if (channelData.pinEnabled && channelData.pinHash) {
        const verified = await verifyPinHash(
          currentPin,
          channelData.pinSalt,
          channelData.pinHash
        );
        if (!verified) {
          return { ok: false, error: 'รหัส PIN ไม่ถูกต้อง ไม่สามารถปิดการล็อกได้' };
        }
      }
      const wardId = resolveWardId(activeChannelId);
      const saved = await saveWardWorkspacePatchToFirebase(wardId, {
        pinEnabled: false,
        pinHash: '',
        pinSalt: '',
      }).catch(() => false);

      if (!saved) {
        return { ok: false, error: 'ไม่สามารถยกเลิกรหัส PIN บน Cloud ได้ กรุณาลองใหม่' };
      }

      setWardSessionUnlocked(wardId, null);
      setIsSessionUnlocked(true);
      setChannelData((prev) => ({
        ...prev,
        pinEnabled: false,
        pinHash: '',
        pinSalt: '',
      }));
      return { ok: true };
    },
    [activeChannelId, channelData.pinEnabled, channelData.pinHash, channelData.pinSalt]
  );

  const pinConfig: PinProtectionState = {
    pinEnabled: Boolean(channelData.pinEnabled && channelData.pinHash),
    isSessionUnlocked: !channelData.pinEnabled || !channelData.pinHash || isSessionUnlocked,
    unlockWithPin,
    lockSession,
    enableOrChangePin,
    disablePin,
  };

  // Ward Permission Locks (dual-synced via Firestore admin_config/locks & /api/admin/locks/:wardId)
  const [wardPermissionLocks, setWardPermissionLocks] = useState<WardPermissionLocks>(
    DEFAULT_WARD_PERMISSION_LOCKS
  );
  const [trashItems, setTrashItems] = useState<TrashItemRecord[]>([]);
  const restoredTrashStorageKey = useCallback(
    (wardId: string) => `anesthesia_restored_trash_${resolveWardId(wardId)}`,
    []
  );
  const readLocalRestoredTrashMap = useCallback(
    (wardId: string): Record<string, { restoredAt: string; restoredBy: string }> => {
      try {
        const raw = getStored<Record<string, { restoredAt: string; restoredBy: string }>>(
          restoredTrashStorageKey(wardId),
          {}
        );
        return raw && typeof raw === 'object' ? raw : {};
      } catch {
        return {};
      }
    },
    [restoredTrashStorageKey]
  );
  const markTrashRestoredLocal = useCallback(
    (trashId: string, restoredBy?: string, wardIdOverride?: string) => {
      if (!trashId) return;
      const wardId = resolveWardId(wardIdOverride || activeChannelId);
      const stamp = new Date().toISOString();
      const actor = restoredBy || userName || 'Admin';
      const existingMap = readLocalRestoredTrashMap(wardId);
      const nextMap = {
        ...existingMap,
        [trashId]: { restoredAt: stamp, restoredBy: actor },
      };
      setStored(restoredTrashStorageKey(wardId), nextMap);
      setTrashItems((prev) =>
        prev.map((item) =>
          item.id === trashId
            ? { ...item, restoredAt: item.restoredAt || stamp, restoredBy: item.restoredBy || actor }
            : item
        )
      );
    },
    [activeChannelId, readLocalRestoredTrashMap, restoredTrashStorageKey, userName]
  );
  const firestoreLocksRef = useRef<WardPermissionLocks | null>(null);
  const serverLocksRef = useRef<WardPermissionLocks | null>(null);

  const reconcileWardLocks = useCallback(() => {
    const fsLocks = firestoreLocksRef.current;
    const srvLocks = serverLocksRef.current;
    if (fsLocks && srvLocks) {
      const fsTs = Date.parse(fsLocks.updatedAt || '') || 0;
      const srvTs = Date.parse(srvLocks.updatedAt || '') || 0;
      setWardPermissionLocks(srvTs > fsTs ? srvLocks : fsLocks);
    } else if (fsLocks) {
      setWardPermissionLocks(fsLocks);
    } else if (srvLocks) {
      setWardPermissionLocks(srvLocks);
    } else {
      setWardPermissionLocks(DEFAULT_WARD_PERMISSION_LOCKS);
    }
  }, []);

  useEffect(() => {
    const wardId = resolveWardId(activeChannelId);
    firestoreLocksRef.current = null;
    serverLocksRef.current = null;
    if (!wardId) {
      setWardPermissionLocks(DEFAULT_WARD_PERMISSION_LOCKS);
      setTrashItems([]);
      return;
    }

    let active = true;
    const unsubLocks = subscribeWardAdminLocks(wardId, (locks) => {
      if (!active) return;
      firestoreLocksRef.current = locks;
      reconcileWardLocks();
    });

    fetch(`/api/admin/locks/${encodeURIComponent(wardId)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data?.locks) return;
        serverLocksRef.current = {
          lockStaffDeleteItems: Boolean(data.locks.lockStaffDeleteItems),
          lockStaffEditStructure: Boolean(data.locks.lockStaffEditStructure),
          lockGoogleSheetsExport: Boolean(data.locks.lockGoogleSheetsExport),
          updatedAt: data.locks.updatedAt || '',
          updatedBy: data.locks.updatedBy || '',
        };
        reconcileWardLocks();
      })
      .catch(() => {});

    const unsubTrash = subscribeWardTrash(wardId, (items) => {
      if (!active) return;
      const localRestored = readLocalRestoredTrashMap(wardId);
      const merged = items.map((item) => {
        const localMeta = localRestored[item.id];
        if (localMeta && !item.restoredAt) {
          return {
            ...item,
            restoredAt: localMeta.restoredAt,
            restoredBy: item.restoredBy || localMeta.restoredBy,
          };
        }
        return item;
      });
      setTrashItems(merged);
    });

    return () => {
      active = false;
      unsubLocks();
      unsubTrash();
    };
  }, [activeChannelId, readLocalRestoredTrashMap, reconcileWardLocks]);

  const updatePermissionLocks = useCallback(
    async (
      patch: Partial<WardPermissionLocks>,
      options?: { superAdminToken?: string | null; operatorName?: string }
    ): Promise<{ ok: boolean; error?: string }> => {
      const wardId = resolveWardId(activeChannelId);
      const actorName = options?.operatorName || userName || 'Admin';
      const prevLocks = { ...wardPermissionLocks };
      const nextLocks: WardPermissionLocks = {
        lockStaffDeleteItems:
          typeof patch.lockStaffDeleteItems === 'boolean'
            ? patch.lockStaffDeleteItems
            : prevLocks.lockStaffDeleteItems,
        lockStaffEditStructure:
          typeof patch.lockStaffEditStructure === 'boolean'
            ? patch.lockStaffEditStructure
            : prevLocks.lockStaffEditStructure,
        lockGoogleSheetsExport:
          typeof patch.lockGoogleSheetsExport === 'boolean'
            ? patch.lockGoogleSheetsExport
            : prevLocks.lockGoogleSheetsExport,
        updatedAt: new Date().toISOString(),
        updatedBy: actorName,
      };

      setWardPermissionLocks(nextLocks);
      serverLocksRef.current = nextLocks;

      let serverSaved = false;
      try {
        let bearer = options?.superAdminToken || null;
        if (!bearer && auth.currentUser) {
          bearer = await auth.currentUser.getIdToken();
        }
        if (bearer) {
          const res = await fetch(`/api/admin/locks/${encodeURIComponent(wardId)}`, {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${bearer}`,
            },
            body: JSON.stringify({ ...nextLocks, updatedBy: actorName }),
          });
          serverSaved = res.ok;
        }
      } catch {
        serverSaved = false;
      }

      let firestoreSaved = false;
      if (auth.currentUser) {
        const fsRes = await saveWardAdminLocksToFirebase(wardId, nextLocks);
        firestoreSaved = fsRes.ok;
        if (fsRes.ok) {
          firestoreLocksRef.current = nextLocks;
        }
      }

      if (!serverSaved && !firestoreSaved) {
        setWardPermissionLocks(prevLocks);
        return {
          ok: false,
          error: 'ไม่สามารถบันทึกการตั้งค่าสิทธิ์ได้ กรุณาปลดล็อกสิทธิ์ Admin แล้วลองใหม่',
        };
      }

      void logAuditEvent({
        action: 'PERMISSION_CHANGE',
        targetCollection: `wards/${wardId}/admin_config`,
        targetId: 'locks',
        wardId,
        operatorName: actorName,
        itemName: `สิทธิ์การเข้าถึงห้องวอร์ด ${wardId}`,
        category: 'สิทธิ์ระบบ',
        oldValue: `ลบ:${prevLocks.lockStaffDeleteItems ? 'ล็อก' : 'เปิด'}, โครงสร้าง:${
          prevLocks.lockStaffEditStructure ? 'ล็อก' : 'เปิด'
        }, Sheets:${prevLocks.lockGoogleSheetsExport ? 'ล็อก' : 'เปิด'}`,
        newValue: `ลบ:${nextLocks.lockStaffDeleteItems ? 'ล็อก' : 'เปิด'}, โครงสร้าง:${
          nextLocks.lockStaffEditStructure ? 'ล็อก' : 'เปิด'
        }, Sheets:${nextLocks.lockGoogleSheetsExport ? 'ล็อก' : 'เปิด'}`,
        details: {
          channelId: wardId,
          oldValue: prevLocks,
          newValue: nextLocks,
        },
        currentUser: userProfile,
      });

      return { ok: true };
    },
    [activeChannelId, userName, userProfile, wardPermissionLocks]
  );

  // Ward App Rules (Expiry Alert Threshold, PDF Header, Ward Notice Banner)
  const [wardAppRules, setWardAppRules] = useState<WardAppRules>(DEFAULT_WARD_APP_RULES);
  const [wardSnapshots, setWardSnapshots] = useState<WardSystemSnapshot[]>([]);

  useEffect(() => {
    const wardId = resolveWardId(activeChannelId);
    if (!wardId) {
      setWardAppRules(DEFAULT_WARD_APP_RULES);
      return;
    }

    // Immediate local cache hydration
    try {
      const cached = getStored<WardAppRules | null>(`anesthesia_ward_app_rules_${wardId}`, null);
      if (cached) {
        setWardAppRules({ ...DEFAULT_WARD_APP_RULES, ...cached, wardId });
      } else {
        setWardAppRules(DEFAULT_WARD_APP_RULES);
      }
    } catch {
      setWardAppRules(DEFAULT_WARD_APP_RULES);
    }

    const unsubRules = subscribeWardAppRules(wardId, (remoteRules) => {
      if (!remoteRules) return;
      const merged: WardAppRules = { ...DEFAULT_WARD_APP_RULES, ...remoteRules, wardId };
      setWardAppRules(merged);
      setStored(`anesthesia_ward_app_rules_${wardId}`, merged);
    });

    return () => {
      unsubRules();
    };
  }, [activeChannelId]);

  const updateWardAppRules = useCallback(
    async (
      patch: Partial<WardAppRules>,
      operatorName?: string
    ): Promise<{ ok: boolean; error?: string }> => {
      const wardId = resolveWardId(activeChannelId);
      const actorName = operatorName || userName || 'Admin';
      const nextRules: WardAppRules = {
        ...DEFAULT_WARD_APP_RULES,
        ...wardAppRules,
        ...patch,
        id: 'app_rules',
        wardId,
        updatedAt: new Date().toISOString(),
        updatedBy: actorName,
      };
      const prevRules = wardAppRules;
      setWardAppRules(nextRules);
      setStored(`anesthesia_ward_app_rules_${wardId}`, nextRules);

      const res = await saveWardAppRulesToFirebase(wardId, nextRules);
      if (!res.ok) {
        if (res.permissionDenied) {
          setWardAppRules(prevRules);
          setStored(`anesthesia_ward_app_rules_${wardId}`, prevRules);
          return {
            ok: false,
            error: 'ไม่มีสิทธิ์แก้ไขกฎการทำงานของวอร์ด (ต้องเป็น Admin ของห้อง)',
          };
        }
        return {
          ok: false,
          error:
            res.error ||
            'บันทึกการตั้งค่าในเครื่องนี้แล้ว แต่ยังไม่ได้ซิงค์ขึ้น Cloud (โควตาเต็มหรือออฟไลน์)',
        };
      }

      void logAuditEvent({
        action: 'UPDATE',
        targetCollection: `wards/${wardId}/admin_config`,
        targetId: 'app_rules',
        wardId,
        operatorName: actorName,
        itemName: `กฎการทำงานหน้าบ้าน (${wardId})`,
        category: 'ตั้งค่าแอป',
        oldValue: `แจ้งเตือน ${prevRules.expiryAlertDays} วัน · ประกาศ ${prevRules.noticeEnabled ? 'เปิด' : 'ปิด'}`,
        newValue: `แจ้งเตือน ${nextRules.expiryAlertDays} วัน · ประกาศ ${nextRules.noticeEnabled ? 'เปิด' : 'ปิด'}`,
        details: { wardId, expiryAlertDays: nextRules.expiryAlertDays, noticeEnabled: nextRules.noticeEnabled },
        currentUser: userProfile,
      });
      return { ok: true };
    },
    [activeChannelId, userName, userProfile, wardAppRules]
  );

  // Ward System Snapshots (5 latest checkpoints per ward)
  useEffect(() => {
    const wardId = resolveWardId(activeChannelId);
    if (!wardId) {
      setWardSnapshots([]);
      return;
    }

    const storageKey = `anesthesia_ward_snapshots_${wardId}`;
    const localList = getStored<WardSystemSnapshot[]>(storageKey, []);
    setWardSnapshots(Array.isArray(localList) ? localList.slice(0, 5) : []);

    const unsubSnaps = subscribeWardSnapshots(
      wardId,
      (remoteSnaps) => {
        if (!remoteSnaps || remoteSnaps.length === 0) return;
        const currentLocal = getStored<WardSystemSnapshot[]>(storageKey, []);
        const byId = new Map<string, WardSystemSnapshot>();
        [...currentLocal, ...remoteSnaps].forEach((s) => {
          if (s && s.id) byId.set(s.id, s);
        });
        const merged = Array.from(byId.values())
          .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
          .slice(0, 5);
        setWardSnapshots(merged);
        setStored(storageKey, merged);
      },
      canAccessAdmin
    );

    return () => {
      unsubSnaps();
    };
  }, [activeChannelId, canAccessAdmin]);

  const recordWardSnapshot = useCallback(
    async (snap: WardDataSnapshot, createdBy?: string): Promise<WardSystemSnapshot> => {
      const wardId = resolveWardId(snap.channelId || activeChannelId);
      const storageKey = `anesthesia_ward_snapshots_${wardId}`;

      const roomEqCount = Object.values(snap.equipment || {}).reduce(
        (sum, arr) => sum + (Array.isArray(arr) ? arr.length : 0),
        0
      );
      const listEqCount = ['bag', 'cart'].reduce((sum, cat) => {
        const groups = snap.lists?.[cat]?.groups || {};
        return (
          sum +
          Object.values(groups).reduce(
            (gSum, items) => gSum + (Array.isArray(items) ? items.length : 0),
            0
          )
        );
      }, 0);

      const snapMeta: WardSystemSnapshot = {
        id: snap.id || `snap_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        wardId,
        label: snap.label || 'จุดกู้คืนระบบอัตโนมัติ',
        createdAt: snap.createdAt || new Date().toISOString(),
        createdBy: createdBy || userName || 'Admin',
        drugCount: Array.isArray(snap.drugs) ? snap.drugs.length : 0,
        equipmentCount: roomEqCount + listEqCount,
        snapshot: snap,
      };

      const prevLocal = getStored<WardSystemSnapshot[]>(storageKey, []);
      const nextList = [snapMeta, ...prevLocal.filter((s) => s.id !== snapMeta.id)]
        .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
        .slice(0, 5);

      setWardSnapshots(nextList);
      setStored(storageKey, nextList);

      if (canAccessAdmin) {
        void saveWardSnapshotToFirebase(wardId, snapMeta).catch(() => {});
      }

      return snapMeta;
    },
    [activeChannelId, canAccessAdmin, userName]
  );

  const removeWardSnapshot = useCallback(
    async (id: string): Promise<void> => {
      const wardId = resolveWardId(activeChannelId);
      const storageKey = `anesthesia_ward_snapshots_${wardId}`;
      const nextList = getStored<WardSystemSnapshot[]>(storageKey, []).filter((s) => s.id !== id);
      setWardSnapshots(nextList);
      setStored(storageKey, nextList);
      if (canAccessAdmin) {
        await deleteWardSnapshotFromFirebase(wardId, id).catch(() => false);
      }
    },
    [activeChannelId, canAccessAdmin]
  );

  const removeWardMember = useCallback(
    async (targetUid: string): Promise<{ ok: boolean; error?: string }> => {
      const wardId = resolveWardId(activeChannelId);
      const res = await removeWardMemberFromFirebase(wardId, targetUid);
      if (res.ok) {
        setWardMembers((prev) => prev.filter((m) => m.uid !== targetUid));
        void logAuditEvent({
          action: 'PERMISSION_CHANGE',
          targetCollection: `wards/${wardId}/members`,
          targetId: targetUid,
          wardId,
          operatorName: userName || 'Admin',
          itemName: `นำสมาชิก ${targetUid} ออกจากห้องวอร์ด`,
          category: 'จัดการสมาชิกวอร์ด',
          oldValue: 'สมาชิกในวอร์ด',
          newValue: 'นำออกจากห้องวอร์ดแล้ว',
          details: { wardId, targetUid },
          currentUser: userProfile,
        });
      }
      return res;
    },
    [activeChannelId, userName, userProfile]
  );

  // Strict UID-isolated Personal Operator Profile handlers
  const setUserName = (name: string) => {
    const trimmed = name.trim();
    setUserNameState(trimmed);
    setUserProfileState((prev) => {
      if (!prev) return null;
      const updated = { ...prev, name: trimmed, displayName: trimmed };
      if (currentAuthUid) saveCachedUserProfileForUid(currentAuthUid, updated);
      return updated;
    });
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('user_profile_updated', { detail: { name: trimmed, uid: currentAuthUid } }));
    }
  };

  const setUserPosition = (pos: string) => {
    const trimmed = pos.trim();
    setUserPositionState(trimmed);
    setUserProfileState((prev) => {
      if (!prev) return null;
      const updated = { ...prev, position: trimmed };
      if (currentAuthUid) saveCachedUserProfileForUid(currentAuthUid, updated);
      return updated;
    });
  };

  const setUserProfile = (user: User | null) => {
    setUserProfileState(user);
    if (user) {
      const resolvedName = user.displayName || user.name;
      if (resolvedName) {
        setUserNameState(resolvedName);
      }
      if (user.position) {
        setUserPositionState(user.position);
      }
      const uid = user.uid || user.id || currentAuthUid;
      if (uid) {
        saveCachedUserProfileForUid(uid, user);
      }
      try {
        localStorage.setItem(STORAGE_KEYS.SESSION, JSON.stringify(user));
      } catch {}
    } else {
      setUserNameState('');
      setUserPositionState('พยาบาลวิสัญญี');
    }
  };

  const saveUserProfile = async (
    name: string,
    position: string,
    avatar?: string
  ): Promise<User> => {
    const uid =
      currentAuthUid ||
      (isAuthorizedMemberSession(auth.currentUser) ? resolveCanonicalUid(auth.currentUser?.uid) : '') ||
      '';
    const trimmedName =
      name.trim() || auth.currentUser?.displayName || 'เจ้าหน้าที่วิสัญญี';
    const trimmedPos = position.trim() || 'พยาบาลวิสัญญี';
    const nextAvatar = avatar !== undefined ? avatar : userProfile?.avatarUrl ?? userProfile?.avatar ?? null;

    const updatedUser: User = {
      ...(userProfile || {
        id: uid || 'local_operator',
        uid: uid || undefined,
        email: auth.currentUser?.email || undefined,
        authProvider: 'google' as const,
        firebaseUid: auth.currentUser?.uid,
        username: (auth.currentUser?.email || uid || 'staff').split('@')[0],
        role: 'user',
        active: true,
        must: false,
        created: new Date().toISOString(),
        last: new Date().toISOString(),
      }),
      name: trimmedName,
      displayName: trimmedName,
      position: trimmedPos,
      avatar: nextAvatar || undefined,
      avatarUrl: nextAvatar,
      joinedWards: channels,
      last: new Date().toISOString(),
    };

    setUserNameState(trimmedName);
    setUserPositionState(trimmedPos);
    setUserProfileState(updatedUser);

    if (uid) {
      saveCachedUserProfileForUid(uid, updatedUser);
    }
    try {
      localStorage.setItem(STORAGE_KEYS.SESSION, JSON.stringify(updatedUser));
    } catch {}

    await saveUserToFirebase(updatedUser, { joinedWards: channels });
    if (activeChannelId) {
      void upsertWardMemberPresence(activeChannelId, updatedUser).catch(() => {});
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('user_profile_updated', { detail: updatedUser }));
      window.dispatchEvent(new CustomEvent('user_avatar_ring_updated'));
      window.dispatchEvent(new Event('storage'));
    }

    return updatedUser;
  };

  return (
    <DataContext.Provider
      value={{
        userName,
        setUserName,
        userPosition,
        setUserPosition,
        userProfile,
        setUserProfile,
        saveUserProfile,
        channels,
        activeChannelId,
        activeChannel,
        wardSyncReady,
        setActiveChannelId,
        switchWard,
        addChannel,
        createWardWorkspace,
        updateWardCode,
        removeChannel,
        renameChannel,
        batchAddItems,
        addBatchItemsToChannel,
        batchUpdateItemQuantities,
        setItems,
        reRenderData,
        channelData,
        updateChannelData,
        applySyncedLists,
        pinConfig,
        wardPermissionLocks,
        updatePermissionLocks,
        wardAppRules,
        updateWardAppRules,
        wardSnapshots,
        recordWardSnapshot,
        removeWardSnapshot,
        removeWardMember,
        trashItems,
        markTrashRestoredLocal,
        currentMemberRole,
        wardMembers,
        canAccessAdmin,
        personalScopeId,
      }}
    >
      {children}
    </DataContext.Provider>
  );
};

export const useDataContext = (): DataContextType => {
  const context = useContext(DataContext);
  if (!context) {
    const uid = isAuthorizedMemberSession(auth.currentUser)
      ? resolveCanonicalUid(auth.currentUser?.uid)
      : '';
    const cached = uid ? getCachedUserProfileForUid(uid) : null;
    const fallbackName =
      cached?.displayName ||
      cached?.name ||
      auth.currentUser?.displayName ||
      '';
    const fallbackPos = cached?.position || 'พยาบาลวิสัญญี';
    return {
      userName: fallbackName,
      setUserName: () => {},
      userPosition: fallbackPos,
      setUserPosition: () => {},
      userProfile: cached,
      setUserProfile: () => {},
      saveUserProfile: async (n, p, a) => ({
        id: uid || 'local_operator',
        uid: uid || undefined,
        username: 'staff',
        name: n,
        displayName: n,
        role: 'user',
        position: p,
        active: true,
        must: false,
        created: '',
        last: '',
        avatar: a,
        avatarUrl: a ?? null,
      }),
      channels: [],
      activeChannelId: '',
      activeChannel: {
        id: '',
        name: 'พื้นที่ส่วนตัว (Personal)',
        isDefault: false,
        createdAt: '',
      },
      wardSyncReady: false,
      setActiveChannelId: () => {},
      switchWard: async (code) => ({ ok: true, wardId: resolveWardId(code) }),
      addChannel: (n) => ({
        id: `WARD-${Date.now().toString(36).toUpperCase()}`,
        name: n,
        isDefault: false,
        createdAt: '',
      }),
      createWardWorkspace: async (input) => ({
        ok: true,
        wardId: resolveWardId(input.wardCode),
        channel: {
          id: resolveWardId(input.wardCode),
          name: input.name,
          isDefault: false,
          createdAt: '',
        },
      }),
      updateWardCode: async (_old, newCode) => ({
        ok: true,
        wardId: resolveWardId(newCode),
      }),
      removeChannel: () => {},
      renameChannel: () => {},
      batchAddItems: () => {},
      addBatchItemsToChannel: () => {},
      batchUpdateItemQuantities: () => {},
      setItems: () => {},
      reRenderData: () => {},
      channelData: {
        lists: buildEmptyListsSkeleton(),
        globalChecks: {},
        emergencyWeekDates: {},
        deletedItemIds: [],
      },
      updateChannelData: () => {},
      applySyncedLists: () => {},
      pinConfig: {
        pinEnabled: false,
        isSessionUnlocked: true,
        unlockWithPin: async () => true,
        lockSession: () => {},
        enableOrChangePin: async () => ({ ok: true }),
        disablePin: async () => ({ ok: true }),
      },
      wardPermissionLocks: DEFAULT_WARD_PERMISSION_LOCKS,
      updatePermissionLocks: async () => ({ ok: true }),
      wardAppRules: DEFAULT_WARD_APP_RULES,
      updateWardAppRules: async () => ({ ok: true }),
      wardSnapshots: [],
      recordWardSnapshot: async (snap) => ({
        id: snap.id,
        wardId: snap.channelId || '',
        label: snap.label,
        createdAt: snap.createdAt,
        drugCount: Array.isArray(snap.drugs) ? snap.drugs.length : 0,
        equipmentCount: 0,
        snapshot: snap,
      }),
      removeWardSnapshot: async () => {},
      removeWardMember: async () => ({ ok: false }),
      trashItems: [],
      markTrashRestoredLocal: () => {},
      currentMemberRole: null,
      wardMembers: [],
      canAccessAdmin: false,
      personalScopeId: uid ? makePersonalScopeId(uid) : '',
    };
  }
  return context;
};

export default DataContext;
