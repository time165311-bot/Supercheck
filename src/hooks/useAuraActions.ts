import { Dispatch, SetStateAction, useCallback, useRef } from 'react';
import {
  AuraDataSnapshot,
  CheckItemState,
  DrugItem,
  EquipmentItem,
  InspectionHistoryRecord,
  ListConfig,
  User,
  WardAiMemoryItem,
  WardChannel,
} from '../types';
import {
  clearChannelDrugsInFirebase,
  clearChannelEquipmentInFirebase,
  deleteChannelDrugItemInFirebase,
  deleteChannelEquipmentItemInFirebase,
  fetchChannelDataFromFirebase,
  fetchChannelDrugsFromFirebase,
  fetchChannelEquipmentFromFirebase,
  saveBatchWardUpdatesToFirebase,
  saveChannelBatchDrugsToFirebase,
  saveChannelBatchEquipmentToFirebase,
  saveChannelDataToFirebase,
  saveChannelDrugItemToFirebase,
  saveChannelEquipmentItemToFirebase,
  saveInspectionToFirebase,
  saveRestockRequisitionToFirebase,
  saveWardAiMemoryToFirebase,
  uploadOptimizedImageToFirebaseStorage,
} from '../services/firebase';
import {
  addDeletedItemIds,
  getChannelChecksKey,
  getChannelDbKey,
  getChannelListsKey,
  getChannelWeekDatesKey,
  getDeletedItemIds,
  makeItemTombstoneTokens,
  removeDeletedItemIds,
  setDeletedItemIds,
  setStored,
  STORAGE_KEYS,
} from '../services/storage';
import { getChannelStorageKeys } from '../utils/helpers';
import { getLocalClearedFlags, persistClearedFlags } from './useChannelSync';
import { clearChannelCategory } from '../services/aiEngine';
import { archiveDeletedItemToTrash, logAuditEvent } from '../services/auditLogger';
import { sendInspectionToGas, buildReportSyncKey } from '../services/api';
import {
  matchMedicalItemName,
  parseExpDateObj,
  getRealTargetCheckValue,
  sortItemsNaturally,
  upsertSubItemExpiryOnEquipmentItem,
  sanitizeItemName,
} from '../utils/itemUtils';
import {
  diffDaysFromBangkokToday,
  formatIsoToThaiDmyBE,
  normalizeExpDateToIso,
} from '../utils/dateUtils';
import { getWednesdaysInfoForMonth, getWednesdaysIsoDates } from '../utils/wednesdayUtils';
import { isDefaultWard, resolveWardId } from '../utils/wardUtils';

export interface UseAuraActionsParams {
  activeChannelId: string;
  activeChannel?: WardChannel;
  currentView: string;
  currentUser: User | null;
  apiUrl: string;
  canDelete?: boolean;
  canEditStructure?: boolean;
  canExportSheets?: boolean;
  drugs: DrugItem[];
  setDrugs: Dispatch<SetStateAction<DrugItem[]>>;
  equipment: Record<string, EquipmentItem[]>;
  setEquipment: Dispatch<SetStateAction<Record<string, EquipmentItem[]>>>;
  lists: Record<'bag' | 'cart' | 'ambulance' | string, ListConfig>;
  setLists: (
    newLists:
      | Record<'bag' | 'cart' | 'ambulance' | string, ListConfig>
      | ((prev: Record<'bag' | 'cart' | 'ambulance' | string, ListConfig>) => Record<'bag' | 'cart' | 'ambulance' | string, ListConfig>)
  ) => void;
  globalChecks: Record<string, Record<string, CheckItemState>>;
  setGlobalChecks: (
    newChecks:
      | Record<string, Record<string, CheckItemState>>
      | ((
          prev: Record<string, Record<string, CheckItemState>>
        ) => Record<string, Record<string, CheckItemState>>)
  ) => void;
  emergencyWeekDates: Record<string, Record<number, string>>;
  setEmergencyWeekDates: (
    newDates:
      | Record<string, Record<number, string>>
      | ((prev: Record<string, Record<number, string>>) => Record<string, Record<number, string>>)
  ) => void;
  formattedBagItems: any[];
  formattedCartItems: any[];
  formattedAmbulanceItems?: any[];
  setHistoryRecords: Dispatch<SetStateAction<InspectionHistoryRecord[]>>;
  setPendingClearCategory: Dispatch<SetStateAction<string | null>>;
  reRenderData: () => void;
}

export type NormalizedCheckResult = 'ปกติ' | 'ผิดปกติ';

export function normalizeCheckResultStatus(
  status?: string | null
): NormalizedCheckResult {
  const s = String(status || '').trim();
  if (s.includes('ผิด') || s.includes('ไม่') || s.includes('ชำรุด')) {
    return 'ผิดปกติ';
  }
  return 'ปกติ';
}

export interface BulkEquipmentImportRow {
  seq?: string;
  orderNumber: string;
  asset_number?: string;
  assetCode?: string;
  sap_code?: string;
  sapCode?: string;
  name: string;
  brand_model?: string;
  brandModel?: string;
  source_budget?: string;
  source?: string;
  acquired_date?: string;
  date?: string;
  quantity?: string | number;
  qty?: string | number;
  price?: string | number;
  location_official?: string;
  location?: string;
  handwritten_note?: string;
  is_marked_x?: boolean;
  status?: string;
  note?: string;
  isMarked?: boolean;
}

function matchRoomKeyword(text: string): string | null {
  const loc = text.toLowerCase();
  if (!loc.trim()) return null;
  if (/\bor\s*1\b|ห้องผ่าตัด\s*1\b/.test(loc)) return 'or1';
  if (/\bor\s*2\b|ห้องผ่าตัด\s*2\b/.test(loc)) return 'or2';
  if (/\bor\s*3\b|ห้องผ่าตัด\s*3\b/.test(loc)) return 'or3';
  if (/minor\s*1|ห้องเล็ก\s*1|\bmn\s*1\b/.test(loc)) return 'mn1';
  if (/minor\s*2|ห้องเล็ก\s*2|\bmn\s*2\b/.test(loc)) return 'mn2';
  if (/minor\s*3|ห้องเล็ก\s*3|\bmn\s*3\b/.test(loc)) return 'mn3';
  if (/pacu|พักฟื้น/.test(loc)) return 'pacu';
  if (/iv\s*fluid|ห้องเตรียม|เตรียมยา/.test(loc)) return 'prep';
  if (/sterile|ปราศจากเชื้อ|ห้องนึ่ง/.test(loc)) return 'ster';
  if (/จัดเครื่องมือ|\btool\b/.test(loc)) return 'tool';
  if (/จ่ายกลาง|supply|\bsup\b/.test(loc)) return 'sup';
  if (/เก็บของ|สำรอง|คลังเก็บ|\bstore\b|เราเก็บไว้|เราเบิกชื่อ/.test(loc)) return 'store';
  if (/ผ้า|linen/.test(loc)) return 'linen';
  if (/รับส่ง|recv|เวรเปล/.test(loc)) return 'recv';
  if (/nurse|station|เคาน์เตอร์/.test(loc)) return 'nurse';
  return null;
}

export function resolveRoomIdFromLocation(location?: string, status?: string, note?: string): string {
  // Prioritize handwritten note (e.g., OR1, OR2, ห้องพักฟื้น) if it explicitly specifies current room
  const fromNote = matchRoomKeyword(String(note || ''));
  if (fromNote) return fromNote;
  const fromLoc = matchRoomKeyword(String(location || ''));
  if (fromLoc) return fromLoc;
  const st = String(status || '').toLowerCase();
  if (st.includes('ส่งคืน')) return 'sup';
  if (st.includes('เก็บสำรอง')) return 'store';
  return 'anes';
}

export function useAuraActions(params: UseAuraActionsParams) {
  const {
    activeChannelId,
    activeChannel,
    currentView,
    currentUser,
    apiUrl,
    canDelete = true,
    canEditStructure = true,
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
    formattedBagItems,
    formattedCartItems,
    formattedAmbulanceItems = [],
    setHistoryRecords,
    setPendingClearCategory,
    reRenderData,
  } = params;

  const equipmentRef = useRef(equipment);
  equipmentRef.current = equipment;
  const globalChecksRef = useRef(globalChecks);
  globalChecksRef.current = globalChecks;

  const fetchFreshWardSnapshotFromFirestore = useCallback(
    async (channelId: string) => {
      const fallbackEq: Record<string, EquipmentItem[]> = {};
      Object.entries(equipmentRef.current || {}).forEach(([rId, arr]) => {
        fallbackEq[rId] = [...(arr || [])];
      });
      const fallbackLists: Record<string, ListConfig> = { ...lists };
      const fallbackGlobal: Record<string, Record<string, CheckItemState>> = {
        ...(globalChecksRef.current || {}),
      };
      let freshDrugs = [...drugs];

      try {
        const [remoteWardDoc, remoteDrugs, remoteEq] = await Promise.all([
          fetchChannelDataFromFirebase(channelId).catch(() => null),
          fetchChannelDrugsFromFirebase(channelId).catch(() => null),
          fetchChannelEquipmentFromFirebase(channelId).catch(() => null),
        ]);

        let freshTombstones = getDeletedItemIds(channelId);
        if (Array.isArray(remoteWardDoc?.deletedItemIds)) {
          freshTombstones = setDeletedItemIds(channelId, remoteWardDoc.deletedItemIds);
        }
        const tombstoneSet = new Set(freshTombstones);

        const freshLists: Record<string, ListConfig> = { ...fallbackLists };
        if (remoteWardDoc?.lists && typeof remoteWardDoc.lists === 'object') {
          Object.entries(remoteWardDoc.lists as Record<string, ListConfig>).forEach(([catKey, cfg]) => {
            if (cfg && typeof cfg === 'object' && cfg.groups && Object.keys(cfg.groups).length > 0) {
              freshLists[catKey] = cfg;
            }
          });
        }

        const freshGlobal: Record<string, Record<string, CheckItemState>> = { ...fallbackGlobal };
        if (remoteWardDoc?.globalChecks && typeof remoteWardDoc.globalChecks === 'object') {
          Object.entries(remoteWardDoc.globalChecks as Record<string, Record<string, CheckItemState>>).forEach(
            ([k, val]) => {
              if (val && typeof val === 'object') {
                freshGlobal[k] = val;
              }
            }
          );
        }

        if (Array.isArray(remoteDrugs) && remoteDrugs.length > 0) {
          freshDrugs = remoteDrugs.filter((d) => !tombstoneSet.has(d.id));
        }

        const freshEq: Record<string, EquipmentItem[]> = { ...fallbackEq };
        if (Array.isArray(remoteEq) && remoteEq.length > 0) {
          const roomItems = remoteEq.filter((it) => {
            const t = String(it.type || 'room').toLowerCase();
            return t !== 'bag' && t !== 'cart' && t !== 'ambulance' && (!it.id || !tombstoneSet.has(it.id));
          });
          if (roomItems.length > 0) {
            const grouped: Record<string, EquipmentItem[]> = {};
            roomItems.forEach((it) => {
              const rId = String(it.roomId || 'anes').trim() || 'anes';
              if (!grouped[rId]) grouped[rId] = [];
              grouped[rId].push(it);
            });
            Object.entries(grouped).forEach(([rId, arr]) => {
              freshEq[rId] = arr;
            });
          }
        }

        return {
          freshDrugs,
          freshEq,
          freshLists,
          freshGlobal,
          freshTombstones,
        };
      } catch {
        return {
          freshDrugs,
          freshEq: fallbackEq,
          freshLists: fallbackLists,
          freshGlobal: fallbackGlobal,
          freshTombstones: getDeletedItemIds(channelId),
        };
      }
    },
    [drugs, lists]
  );

  // Aura Smart Bulk Auto-Check Engine (100% Pass with true sub-item quantities & auto-calculated Wednesdays)
  const handleAuraBulkAutoCheck = useCallback(
    async (arg: { categories: ('bag' | 'cart' | 'ambulance')[]; weeks: number[]; onlyUnchecked?: boolean }) => {
      const categories: ('bag' | 'cart' | 'ambulance')[] =
        arg.categories.length > 0 ? arg.categories : ['bag', 'cart', 'ambulance'];
      const wedIsoMap = getWednesdaysIsoDates(new Date());
      const wedInfo = getWednesdaysInfoForMonth(new Date());
      const weeks = arg.weeks.length > 0 ? arg.weeks : wedInfo.weeks;
      const onlyUnchecked = Boolean(arg.onlyUnchecked);

      const nextWeekDates = { ...emergencyWeekDates };
      categories.forEach((cat) => {
        const catDates = { ...(nextWeekDates[cat] || {}) };
        weeks.forEach((wk) => {
          if (wedIsoMap[wk]) {
            catDates[wk] = wedIsoMap[wk];
          }
        });
        nextWeekDates[cat] = catDates;
      });

      setEmergencyWeekDates(nextWeekDates);
      setStored(getChannelWeekDatesKey(activeChannelId), nextWeekDates);

      let totalItemsChecked = 0;
      const nextGlobal = { ...globalChecks };

      categories.forEach((cat) => {
        const currentCatChecks = { ...(nextGlobal[cat] || {}) };
        const groups = lists[cat]?.groups || {};

        Object.entries(groups).forEach(([groupName, groupItems]) => {
          (groupItems as EquipmentItem[]).forEach((item, idx) => {
            const itemKey = item.id || `${cat}_${groupName}_${idx}`;
            const existing = currentCatChecks[itemKey] || { result: '', weekVals: {} };
            if (onlyUnchecked && String(existing.result || '').trim().length > 0) {
              return;
            }
            const nextWeekVals = { ...(existing.weekVals || {}) };

            const realTargetVal = getRealTargetCheckValue(item);

            weeks.forEach((wk) => {
              if (onlyUnchecked && String(nextWeekVals[wk] || '').trim().length > 0) return;
              nextWeekVals[wk] = realTargetVal;
            });

            currentCatChecks[itemKey] = {
              ...existing,
              result: 'ปกติ',
              weekVals: nextWeekVals,
            };
            totalItemsChecked++;
          });
        });

        nextGlobal[cat] = currentCatChecks;
      });

      setGlobalChecks(nextGlobal);
      setStored(getChannelChecksKey(activeChannelId), nextGlobal);

      const now = new Date();
      const primaryCat = categories[0];
      const primaryWeek = weeks[0] || 1;
      const finalWeekDates = nextWeekDates[primaryCat] || {};

      const itemsForSnapshot =
        primaryCat === 'bag'
          ? formattedBagItems
          : primaryCat === 'ambulance'
          ? formattedAmbulanceItems
          : formattedCartItems;
      const catTitle =
        primaryCat === 'bag'
          ? 'แบบฟอร์มตรวจสอบความพร้อม กระเป๋า Emergency'
          : primaryCat === 'ambulance'
          ? 'แบบฟอร์มตรวจสอบความพร้อม รถพยาบาลฉุกเฉิน'
          : 'แบบฟอร์มตรวจสอบความพร้อม รถ Emergency';
      const newRecord: InspectionHistoryRecord = {
        id: `${primaryCat}_wk${primaryWeek}_${Date.now()}`,
        timestamp: new Date().toLocaleString('th-TH'),
        date: now.toISOString().split('T')[0],
        type: primaryCat,
        title: `${catTitle} (สัปดาห์ที่ ${primaryWeek})`,
        who: currentUser?.name || 'ผู้ดูแลระบบ (Admin)',
        rows: itemsForSnapshot.map((it: any) => ({
          ...it,
          val: getRealTargetCheckValue(it as any),
          res: 'ใช้งานได้',
          weekVals: it.weekVals || {},
        })),
        weekDates: finalWeekDates,
      };

      setHistoryRecords((prev) => [newRecord, ...prev].slice(0, 50));
      saveInspectionToFirebase(newRecord, resolveWardId(activeChannelId)).catch((e) =>
        console.warn('Firebase history save error:', e)
      );

      void logAuditEvent({
        action: 'AURA_ACTION',
        targetCollection: primaryCat,
        targetId: resolveWardId(activeChannelId),
        itemName: `ตรวจเช็กอัตโนมัติ ${catTitle}`,
        category: primaryCat,
        newValue: `ปกติทั้งหมด ${totalItemsChecked} รายการ (สัปดาห์ ${weeks.join(', ')})`,
        details: {
          categories,
          weeks,
          totalItemsChecked,
          channelId: resolveWardId(activeChannelId),
          source: 'AuraAssistant',
        },
        currentUser,
      });

      return {
        success: true,
        categories,
        weeks,
        datesFormatted: wedInfo.dates,
        totalItemsChecked,
        primaryCategory: primaryCat,
        primaryWeek,
      };
    },
    [
      activeChannelId,
      currentUser,
      emergencyWeekDates,
      formattedAmbulanceItems,
      formattedBagItems,
      formattedCartItems,
      globalChecks,
      lists,
      setEmergencyWeekDates,
      setGlobalChecks,
      setHistoryRecords,
    ]
  );

  const handleAuraClearInventory = useCallback(
    async (targetCategory: string) => {
      if (!canDelete) return;
      setPendingClearCategory(targetCategory);
    },
    [canDelete, setPendingClearCategory]
  );

  const executeAuraClearInventory = useCallback(
    async (targetCategory: string) => {
      if (!canDelete) {
        setPendingClearCategory(null);
        return;
      }
      const q = targetCategory.toLowerCase();
      const channelId = resolveWardId(activeChannelId);
      const isMaster = isDefaultWard(channelId);
      const chKeys = getChannelStorageKeys(channelId);

      if (q.includes('ยา') || q.includes('drug')) {
        setDrugs([]);
        setStored(chKeys.DRUGS, []);
        if (isMaster) setStored(STORAGE_KEYS.DRUGS, []);
        await clearChannelDrugsInFirebase(channelId).catch(() => {});
        await persistClearedFlags({ drugsCleared: true }, channelId);
        logAuditEvent({
          action: 'CLEAR_DRUGS',
          targetCollection: 'medicine',
          targetId: channelId,
          details: { category: 'drugs', channelId, note: 'ล้างข้อมูลคลังยาและสารน้ำทั้งหมด (ยืนยันโดยผู้ใช้)' },
          currentUser,
        });
      } else if (q.includes('ครุภัณฑ์') || q.includes('equipment') || q.includes('ครุ')) {
        equipmentRef.current = {};
        setEquipment({});
        setStored(chKeys.EQ, {});
        if (isMaster) setStored(STORAGE_KEYS.EQ, {});
        await persistClearedFlags({ equipmentCleared: true }, channelId).catch(() => {});
        await clearChannelEquipmentInFirebase(channelId, 'room').catch(() => {});
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new Event('storage'));
        }
        reRenderData();
        logAuditEvent({
          action: 'CLEAR_EQUIPMENT',
          targetCollection: 'equipment',
          targetId: channelId,
          details: { category: 'equipment', channelId, note: 'ล้างข้อมูลครุภัณฑ์ทุกห้อง (ยืนยันโดยผู้ใช้)' },
          currentUser,
        });
      } else if (q.includes('พยาบาล') || q.includes('ambulance') || q.includes('รถพยาบาล')) {
        const { clearedCount } = clearChannelCategory(channelId, 'ambulance');
        const nextLists = {
          ...lists,
          ambulance: {
            ...(lists.ambulance || { title: 'รถพยาบาลฉุกเฉิน', sheet: 'รถ Ambulance', groups: {} }),
            groups: {},
          },
        };
        setLists(nextLists);
        setStored(getChannelListsKey(channelId), nextLists);
        if (isMaster) {
          setStored(STORAGE_KEYS.CUSTOM_LISTS, nextLists);
        }
        await clearChannelEquipmentInFirebase(channelId, 'ambulance').catch(() => {});
        await persistClearedFlags({ ambulanceCleared: true }, channelId);
        reRenderData();
        logAuditEvent({
          action: 'CLEAR_AMBULANCE',
          targetCollection: 'ambulance',
          targetId: channelId,
          details: { clearedCount, note: 'ล้างข้อมูลรถพยาบาลฉุกเฉิน (ยืนยันโดยผู้ใช้)' },
          currentUser,
        });
      } else if (q.includes('รถ') || q.includes('cart')) {
        const { clearedCount } = clearChannelCategory(channelId, 'cart');
        reRenderData();
        await clearChannelEquipmentInFirebase(channelId, 'cart').catch(() => {});
        await persistClearedFlags({ cartCleared: true }, channelId);
        logAuditEvent({
          action: 'CLEAR_CART',
          targetCollection: 'cart',
          targetId: channelId,
          details: { clearedCount, note: 'ล้างข้อมูลรถฉุกเฉิน (ยืนยันโดยผู้ใช้)' },
          currentUser,
        });
      } else if (q.includes('เป๋า') || q.includes('กระเป๋า') || q.includes('bag')) {
        const { clearedCount } = clearChannelCategory(channelId, 'bag');
        reRenderData();
        await clearChannelEquipmentInFirebase(channelId, 'bag').catch(() => {});
        await persistClearedFlags({ bagCleared: true }, channelId);
        logAuditEvent({
          action: 'CLEAR_BAG',
          targetCollection: 'bag',
          targetId: channelId,
          details: { clearedCount, note: 'ล้างข้อมูลกระเป๋าฉุกเฉิน (ยืนยันโดยผู้ใช้)' },
          currentUser,
        });
      }
      setPendingClearCategory(null);
    },
    [activeChannelId, canDelete, currentUser, lists, reRenderData, setDrugs, setEquipment, setLists, setPendingClearCategory]
  );

  const createAuraSnapshot = useCallback(
    (label: string): AuraDataSnapshot => {
      const currentFlags = getLocalClearedFlags(activeChannelId);
      return {
        id: `snap_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        label,
        createdAt: new Date().toISOString(),
        channelId: activeChannelId,
        drugs: JSON.parse(JSON.stringify(drugs)),
        equipment: JSON.parse(JSON.stringify(equipment)),
        lists: JSON.parse(JSON.stringify(lists)),
        globalChecks: JSON.parse(JSON.stringify(globalChecks)),
        emergencyWeekDates: JSON.parse(JSON.stringify(emergencyWeekDates)),
        clearedFlags: {
          drugsCleared: currentFlags.drugsCleared,
          equipmentCleared: currentFlags.equipmentCleared,
          bagCleared: currentFlags.bagCleared,
          cartCleared: currentFlags.cartCleared,
          ambulanceCleared: currentFlags.ambulanceCleared,
        },
      };
    },
    [activeChannelId, drugs, emergencyWeekDates, equipment, globalChecks, lists]
  );

  const restoreAuraSnapshot = useCallback(
    async (snapshot: AuraDataSnapshot): Promise<boolean> => {
      try {
        const targetChannel = resolveWardId(snapshot.channelId || activeChannelId);
        const isMaster = isDefaultWard(targetChannel);
        const chKeys = getChannelStorageKeys(targetChannel);

        if (snapshot.clearedFlags) {
          await persistClearedFlags(snapshot.clearedFlags, targetChannel);
        }

        if (snapshot.drugs && JSON.stringify(snapshot.drugs) !== JSON.stringify(drugs)) {
          setDrugs(snapshot.drugs);
          setStored(chKeys.DRUGS, snapshot.drugs);
          if (isMaster) setStored(STORAGE_KEYS.DRUGS, snapshot.drugs);
          if (snapshot.drugs.length === 0) {
            await clearChannelDrugsInFirebase(targetChannel).catch(() => {});
          } else {
            await saveChannelBatchDrugsToFirebase(targetChannel, snapshot.drugs).catch(() => {});
          }
        }

        if (snapshot.equipment && JSON.stringify(snapshot.equipment) !== JSON.stringify(equipment)) {
          equipmentRef.current = snapshot.equipment;
          setEquipment(snapshot.equipment);
          setStored(chKeys.EQ, snapshot.equipment);
          if (isMaster) setStored(STORAGE_KEYS.EQ, snapshot.equipment);
          const restoredRoomItems = Object.entries(snapshot.equipment).flatMap(([rId, items]) =>
            (items || []).map((it) => ({ ...it, roomId: it.roomId || rId, type: it.type || 'room' }))
          );
          if (restoredRoomItems.length === 0) {
            await persistClearedFlags({ equipmentCleared: true }, targetChannel).catch(() => {});
            await clearChannelEquipmentInFirebase(targetChannel, 'room').catch(() => {});
          } else {
            await persistClearedFlags({ equipmentCleared: false }, targetChannel).catch(() => {});
            await saveChannelBatchEquipmentToFirebase(targetChannel, restoredRoomItems).catch(() => {});
          }
        }

        const listsChanged = snapshot.lists && JSON.stringify(snapshot.lists) !== JSON.stringify(lists);
        const checksChanged =
          snapshot.globalChecks && JSON.stringify(snapshot.globalChecks) !== JSON.stringify(globalChecks);
        const datesChanged =
          snapshot.emergencyWeekDates &&
          JSON.stringify(snapshot.emergencyWeekDates) !== JSON.stringify(emergencyWeekDates);

        if (listsChanged && snapshot.lists) {
          setLists(snapshot.lists);
          setStored(getChannelListsKey(targetChannel), snapshot.lists);
          if (isMaster) {
            setStored(STORAGE_KEYS.CUSTOM_LISTS, snapshot.lists);
          }
        }
        if (checksChanged && snapshot.globalChecks) {
          setGlobalChecks(snapshot.globalChecks);
          setStored(getChannelChecksKey(targetChannel), snapshot.globalChecks);
        }
        if (datesChanged && snapshot.emergencyWeekDates) {
          setEmergencyWeekDates(snapshot.emergencyWeekDates);
          setStored(getChannelWeekDatesKey(targetChannel), snapshot.emergencyWeekDates);
        }

        if (listsChanged || checksChanged || datesChanged) {
          const nextChannelPayload = {
            lists: snapshot.lists || lists,
            globalChecks: snapshot.globalChecks || globalChecks,
            emergencyWeekDates: snapshot.emergencyWeekDates || emergencyWeekDates,
          };
          setStored(`anesthesia_db_${targetChannel}`, nextChannelPayload);
          await saveChannelDataToFirebase(targetChannel, nextChannelPayload).catch(() => {});
          reRenderData();
        }

        logAuditEvent({
          action: 'AURA_UNDO_RESTORE',
          targetCollection: 'system',
          targetId: snapshot.id,
          details: { label: snapshot.label, channelId: targetChannel },
          currentUser,
        });

        return true;
      } catch (err) {
        console.error('Aura Undo restore error:', err);
        return false;
      }
    },
    [
      activeChannelId,
      currentUser,
      drugs,
      emergencyWeekDates,
      equipment,
      globalChecks,
      lists,
      reRenderData,
      setDrugs,
      setEmergencyWeekDates,
      setEquipment,
      setGlobalChecks,
      setLists,
    ]
  );

  const handleAuraDirectClear = useCallback(
    async (targetCategory: string): Promise<AuraDataSnapshot> => {
      const snapshot = createAuraSnapshot(`ก่อนล้างข้อมูล ${targetCategory}`);
      if (!canDelete) {
        return snapshot;
      }
      await executeAuraClearInventory(targetCategory);
      return snapshot;
    },
    [canDelete, createAuraSnapshot, executeAuraClearInventory]
  );

  const executeDeleteAllEquipment = useCallback(async (): Promise<{
    success: boolean;
    deletedCount: number;
    syncedToCloud: boolean;
    error?: string;
    snapshot: AuraDataSnapshot;
  }> => {
    const channelId = resolveWardId(activeChannelId);
    const isMaster = isDefaultWard(channelId);
    const chKeys = getChannelStorageKeys(channelId);
    const deletedCount = Object.values(equipmentRef.current || {}).reduce(
      (sum, arr) => sum + (Array.isArray(arr) ? arr.filter((it) => it && it.name).length : 0),
      0
    );
    const snapshot = createAuraSnapshot(`ก่อนลบครุภัณฑ์ทั้งหมด (${deletedCount} รายการ)`);

    if (!canDelete) {
      return {
        success: false,
        deletedCount: 0,
        syncedToCloud: false,
        error: 'ผู้ดูแลระบบล็อกสิทธิ์การลบรายการสำหรับเจ้าหน้าที่ไว้',
        snapshot,
      };
    }

    // 1. Clear UI State, LocalStorage & Cleared Flag immediately BEFORE deleting cloud docs (prevents onSnapshot re-seeding race)
    equipmentRef.current = {};
    setEquipment({});
    setStored(chKeys.EQ, {});
    if (isMaster) {
      setStored(STORAGE_KEYS.EQ, {});
    }

    let syncedToCloud = false;
    let cloudError: string | undefined;

    // 2. Persist cleared flag first, then delete all ward room equipment documents from Firestore (writeBatch)
    try {
      await persistClearedFlags({ equipmentCleared: true }, channelId);
      syncedToCloud = await clearChannelEquipmentInFirebase(channelId, 'room');
    } catch (err: any) {
      cloudError = err?.message || 'ไม่สามารถลบข้อมูลใน Firestore ได้';
      syncedToCloud = false;
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('storage'));
    }
    reRenderData();
    setPendingClearCategory(null);

    void logAuditEvent({
      action: 'AURA_ACTION',
      targetCollection: 'equipment',
      targetId: channelId,
      itemName: `ครุภัณฑ์ทั้งหมด (${deletedCount} รายการ)`,
      category: 'ครุภัณฑ์ห้องผ่าตัด',
      oldValue: `${deletedCount} รายการ`,
      newValue: 'ล้างข้อมูลทั้งหมดแล้ว',
      details: {
        category: 'equipment',
        channelId,
        deletedCount,
        syncedToCloud,
        note: `ลบรายการครุภัณฑ์ทั้งหมด ${deletedCount} รายการผ่านน้องออร่า (ยืนยันโดยผู้ใช้)`,
      },
      currentUser,
    });

    return {
      success: true,
      deletedCount,
      syncedToCloud,
      error: cloudError,
      snapshot,
    };
  }, [activeChannelId, canDelete, createAuraSnapshot, currentUser, reRenderData, setEquipment, setPendingClearCategory]);

  const handleAuraUpdateItem = useCallback(
    async (arg: {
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
    }): Promise<{ success: boolean; updatedName: string; dbSaved?: boolean; error?: string }> => {
      const channelId = resolveWardId(activeChannelId);
      const isMaster = isDefaultWard(channelId);
      const chKeys = getChannelStorageKeys(channelId);
      const lotTag = arg.lotNumber && arg.lotNumber.trim() ? `Lot: ${arg.lotNumber.trim()}` : '';
      const extraNote = [lotTag, arg.note?.trim()].filter(Boolean).join(' | ');
      const normalizedStatus = arg.newStatus ? normalizeCheckResultStatus(arg.newStatus) : undefined;
      const cleanNewName =
        canEditStructure && arg.newName && arg.newName.trim() ? arg.newName.trim() : undefined;
      const safeMoveTo = canEditStructure ? arg.moveToRoomOrGroup : undefined;
      const safeNewQty = canEditStructure ? arg.newQty : undefined;

      const normalizedExp = (() => {
        if (arg.newExp === undefined) return undefined;
        const raw = String(arg.newExp).trim();
        if (!raw) return undefined;
        if (raw === '-' || /no\s*exp|ไม่มี/i.test(raw)) return '-';
        return normalizeExpDateToIso(raw) || raw;
      })();

      const { freshDrugs, freshEq, freshLists, freshGlobal, freshTombstones } =
        await fetchFreshWardSnapshotFromFirestore(channelId);

      if (arg.targetType === 'drug') {
        let updatedName = '';
        let prevSummary = '';
        let nextSummary = '';
        let updatedDrugItem: DrugItem | null = null;
        const nextDrugs = freshDrugs.map((d) => {
          if (d.id !== arg.itemId) return d;
          updatedName = cleanNewName || d.name;
          prevSummary = `คงเหลือ ${d.remaining}, EXP ${d.expDate || d.exp || '-'}`;
          const nextQtyNum =
            safeNewQty !== undefined && safeNewQty !== '' && !isNaN(Number(safeNewQty))
              ? Number(safeNewQty)
              : undefined;
          const mergedNote = extraNote
            ? d.note && !d.note.includes(extraNote)
              ? `${d.note} (${extraNote})`
              : extraNote
            : d.note;

          let nextLots = d.lots;
          if (normalizedExp && Array.isArray(d.lots) && d.lots.length > 0) {
            const targetLot = arg.lotNumber?.trim().toLowerCase();
            let lotUpdated = false;
            nextLots = d.lots.map((lot, idx) => {
              const matchesLot = targetLot
                ? String(lot.lotNumber || '').trim().toLowerCase() === targetLot
                : idx === 0;
              if (matchesLot && !lotUpdated) {
                lotUpdated = true;
                return { ...lot, expiryDate: normalizedExp };
              }
              return lot;
            });
          }

          updatedDrugItem = {
            ...d,
            ...(cleanNewName ? { name: cleanNewName } : {}),
            ...(normalizedExp ? { expDate: normalizedExp, exp: normalizedExp } : {}),
            ...(nextLots ? { lots: nextLots, batches: nextLots } : {}),
            ...(nextQtyNum !== undefined ? { remaining: nextQtyNum, totalQty: nextQtyNum } : {}),
            ...(safeMoveTo ? { location: safeMoveTo.trim() } : {}),
            note: (mergedNote || '').slice(0, 950),
          };
          nextSummary = `คงเหลือ ${updatedDrugItem.remaining}, EXP ${updatedDrugItem.expDate || '-'}`;
          return updatedDrugItem;
        });

        if (!updatedDrugItem) return { success: false, updatedName: '', dbSaved: false };
        setDrugs(nextDrugs);
        setStored(chKeys.DRUGS, nextDrugs);
        if (isMaster) setStored(STORAGE_KEYS.DRUGS, nextDrugs);
        const batchRes = await saveBatchWardUpdatesToFirebase(channelId, {
          drugsToSave: [updatedDrugItem],
        });
        void logAuditEvent({
          action: 'AURA_ACTION',
          targetCollection: 'drugs',
          targetId: arg.itemId,
          itemName: updatedName,
          category: 'คลังยา & สารน้ำ',
          oldValue: prevSummary,
          newValue: nextSummary,
          details: {
            name: updatedName,
            channelId,
            newExp: normalizedExp,
            lotNumber: arg.lotNumber,
            newQty: safeNewQty,
            dbSaved: batchRes.ok,
            source: 'AuraAssistant',
          },
          currentUser,
        });
        return {
          success: true,
          updatedName,
          dbSaved: batchRes.ok,
          ...(batchRes.ok ? {} : { error: batchRes.error || 'ไม่สามารถบันทึกข้อมูลลง Firestore ได้ในขณะนี้' }),
        };
      }

      if (arg.targetType === 'bag' || arg.targetType === 'cart' || arg.targetType === 'ambulance') {
        const cat = arg.targetType;
        const currentList = freshLists[cat];
        if (!currentList?.groups) return { success: false, updatedName: '', dbSaved: false };

        let updatedName = '';
        let prevSummary = '';
        let nextSummary = '';
        let matchedItemKey = '';
        let updatedEquipItem: EquipmentItem | null = null;
        let sourceGroup = '';
        let resolvedNextExp = normalizedExp;
        const nextGroups: Record<string, EquipmentItem[]> = {};

        Object.entries(currentList.groups).forEach(([gName, gItems]) => {
          const remainingInGroup: EquipmentItem[] = [];
          (gItems || []).forEach((it, idx) => {
            const itemKey = it.id || `${cat}_${gName}_${idx}`;
            if (!updatedEquipItem && (itemKey === arg.itemId || it.id === arg.itemId)) {
              updatedName = cleanNewName || it.name;
              matchedItemKey = itemKey;
              sourceGroup = gName;
              prevSummary = `จำนวน ${it.unitText || it.qty || '-'}, EXP ${it.exp || '-'}`;
              const mergedNote = extraNote
                ? it.note && !it.note.includes(extraNote)
                  ? `${it.note} (${extraNote})`
                  : extraNote
                : it.note;
              const targetGroup = safeMoveTo?.trim() || gName;

              let baseForUpdate: EquipmentItem = it;
              const subQtyNum =
                safeNewQty !== undefined && String(safeNewQty).trim() !== '' && !isNaN(Number(safeNewQty))
                  ? Number(safeNewQty)
                  : undefined;

              if (normalizedExp !== undefined || arg.subItemLabel) {
                const subRes = upsertSubItemExpiryOnEquipmentItem(it, {
                  subItemLabel: arg.subItemLabel,
                  exp: normalizedExp,
                  qty: arg.subItemLabel ? subQtyNum : undefined,
                  hasNoExp: normalizedExp === '-',
                });
                baseForUpdate = subRes.updatedItem;
                resolvedNextExp = subRes.resolvedExpString;
              }

              updatedEquipItem = {
                ...baseForUpdate,
                id: baseForUpdate.id || itemKey,
                type: cat,
                category: targetGroup,
                location: targetGroup,
                ...(cleanNewName ? { name: cleanNewName } : {}),
                ...(!arg.subItemLabel && safeNewQty !== undefined && String(safeNewQty).trim() !== ''
                  ? { qty: String(safeNewQty), unitText: String(safeNewQty) }
                  : {}),
                ...(mergedNote ? { note: mergedNote.slice(0, 950) } : {}),
              };
              nextSummary = `จำนวน ${updatedEquipItem.unitText || updatedEquipItem.qty || '-'}, EXP ${updatedEquipItem.exp || '-'}`;
              if (targetGroup === gName) {
                remainingInGroup.push(updatedEquipItem);
              }
            } else {
              remainingInGroup.push(it);
            }
          });
          nextGroups[gName] = remainingInGroup;
        });

        if (!updatedEquipItem) return { success: false, updatedName: '', dbSaved: false };
        const destGroup = safeMoveTo?.trim();
        if (destGroup && destGroup !== sourceGroup) {
          nextGroups[destGroup] = sortItemsNaturally([...(nextGroups[destGroup] || []), updatedEquipItem]);
        }

        const updatedLists = { ...freshLists, [cat]: { ...currentList, groups: nextGroups } };
        setLists(updatedLists);
        setStored(getChannelListsKey(channelId), updatedLists);
        if (isMaster) {
          setStored(STORAGE_KEYS.CUSTOM_LISTS, updatedLists);
        }

        let nextGlobal = freshGlobal;
        if (resolvedNextExp || normalizedStatus || extraNote) {
          const catChecks = { ...(freshGlobal[cat] || {}) };
          const existingCheck = catChecks[matchedItemKey] || { result: '', weekVals: {} };
          catChecks[matchedItemKey] = {
            ...existingCheck,
            ...(normalizedStatus ? { result: normalizedStatus } : {}),
            ...(resolvedNextExp ? { exp: resolvedNextExp } : {}),
            ...(extraNote ? { note: extraNote.slice(0, 950) } : {}),
          };
          nextGlobal = { ...freshGlobal, [cat]: catChecks };
          setGlobalChecks(nextGlobal);
          setStored(getChannelChecksKey(channelId), nextGlobal);
        }

        const channelPayload = {
          lists: updatedLists,
          globalChecks: nextGlobal,
          emergencyWeekDates,
          deletedItemIds: freshTombstones,
        };
        setStored(getChannelDbKey(channelId), channelPayload);
        const batchRes = await saveBatchWardUpdatesToFirebase(channelId, {
          equipmentToSave: [updatedEquipItem],
          wardPatch: channelPayload,
        });
        reRenderData();

        void logAuditEvent({
          action: 'AURA_ACTION',
          targetCollection: cat,
          targetId: matchedItemKey,
          itemName: updatedName,
          category: cat === 'bag' ? 'กระเป๋าฉุกเฉิน' : cat === 'ambulance' ? 'รถพยาบาลฉุกเฉิน' : 'รถฉุกเฉิน',
          oldValue: prevSummary,
          newValue: normalizedStatus ? `${nextSummary}, สถานะ ${normalizedStatus}` : nextSummary,
          details: {
            name: updatedName,
            newExp: resolvedNextExp,
            subItemLabel: arg.subItemLabel,
            lotNumber: arg.lotNumber,
            newQty: safeNewQty,
            newStatus: normalizedStatus,
            moveToRoomOrGroup: destGroup,
            dbSaved: batchRes.ok,
            source: 'AuraAssistant',
          },
          currentUser,
        });

        return {
          success: true,
          updatedName,
          dbSaved: batchRes.ok,
          ...(batchRes.ok ? {} : { error: batchRes.error || 'ไม่สามารถบันทึกข้อมูลลง Firestore ได้ในขณะนี้' }),
        };
      }

      if (arg.targetType === 'room') {
        const targetRoomId =
          arg.roomId ||
          Object.keys(freshEq).find((rId) =>
            (freshEq[rId] || []).some((it, idx) => it.id === arg.itemId || `${rId}_${idx}` === arg.itemId)
          );
        if (!targetRoomId || !freshEq[targetRoomId]) return { success: false, updatedName: '', dbSaved: false };

        let updatedName = '';
        let prevSummary = '';
        let nextSummary = '';
        let updatedRoomItem: EquipmentItem | null = null;
        let matchedKey = arg.itemId;
        const resolvedDestRoom =
          safeMoveTo?.trim()
            ? resolveRoomIdFromLocation(safeMoveTo, arg.newStatus, arg.note)
            : targetRoomId;

        const nextEq: Record<string, EquipmentItem[]> = { ...freshEq };
        const remainingSource: EquipmentItem[] = [];
        (freshEq[targetRoomId] || []).forEach((it, idx) => {
          const fbKey = `${targetRoomId}_${idx}`;
          if (!updatedRoomItem && (it.id === arg.itemId || fbKey === arg.itemId)) {
            matchedKey = it.id || fbKey;
            updatedName = cleanNewName || it.name;
            prevSummary = `ห้อง ${targetRoomId.toUpperCase()}, สถานะ ${it.status || 'ปกติ'}, EXP ${it.exp || '-'}`;
            const mergedNote = extraNote
              ? it.note && !it.note.includes(extraNote)
                ? `${it.note} (${extraNote})`
                : extraNote
              : it.note;
            updatedRoomItem = {
              ...it,
              id: it.id || fbKey,
              roomId: resolvedDestRoom,
              location: safeMoveTo?.trim() || it.location || resolvedDestRoom.toUpperCase(),
              type: it.type || 'room',
              ...(cleanNewName ? { name: cleanNewName } : {}),
              ...(arg.newStatus ? { status: arg.newStatus } : {}),
              ...(normalizedExp ? { exp: normalizedExp } : {}),
              ...(safeNewQty !== undefined && String(safeNewQty).trim() !== ''
                ? { qty: String(safeNewQty), unitText: String(safeNewQty) }
                : {}),
              ...(mergedNote ? { note: mergedNote.slice(0, 950) } : {}),
            };
            nextSummary = `ห้อง ${resolvedDestRoom.toUpperCase()}, สถานะ ${updatedRoomItem.status || 'ปกติ'}, EXP ${updatedRoomItem.exp || '-'}`;
            if (resolvedDestRoom === targetRoomId) {
              remainingSource.push(updatedRoomItem);
            }
          } else {
            remainingSource.push(it);
          }
        });

        if (!updatedRoomItem) return { success: false, updatedName: '', dbSaved: false };

        nextEq[targetRoomId] = remainingSource;
        if (resolvedDestRoom !== targetRoomId) {
          nextEq[resolvedDestRoom] = [...(nextEq[resolvedDestRoom] || []), updatedRoomItem];
        }

        equipmentRef.current = nextEq;
        setEquipment(nextEq);
        setStored(chKeys.EQ, nextEq);
        if (isMaster) setStored(STORAGE_KEYS.EQ, nextEq);

        let wardPatch: Record<string, any> | undefined;
        if (normalizedStatus || normalizedExp || extraNote) {
          const destChecks = { ...(freshGlobal[resolvedDestRoom] || {}) };
          const existingCheck =
            (freshGlobal[targetRoomId] || {})[matchedKey] ||
            destChecks[matchedKey] || { result: '', weekVals: {} };
          destChecks[matchedKey] = {
            ...existingCheck,
            ...(normalizedStatus ? { result: normalizedStatus } : {}),
            ...(normalizedExp ? { exp: normalizedExp } : {}),
            ...(extraNote ? { note: extraNote.slice(0, 950) } : {}),
          };
          const nextGlobal = { ...freshGlobal, [resolvedDestRoom]: destChecks };
          setGlobalChecks(nextGlobal);
          setStored(getChannelChecksKey(channelId), nextGlobal);
          wardPatch = {
            lists: freshLists,
            globalChecks: nextGlobal,
            emergencyWeekDates,
            deletedItemIds: freshTombstones,
          };
        }

        const batchRes = await saveBatchWardUpdatesToFirebase(channelId, {
          equipmentToSave: [updatedRoomItem],
          wardPatch,
        });

        void logAuditEvent({
          action: 'AURA_ACTION',
          targetCollection: 'equipment',
          targetId: matchedKey,
          itemName: updatedName,
          category: `ครุภัณฑ์ (${resolvedDestRoom.toUpperCase()})`,
          oldValue: prevSummary,
          newValue: nextSummary,
          details: {
            roomId: resolvedDestRoom,
            name: updatedName,
            newExp: normalizedExp,
            lotNumber: arg.lotNumber,
            newQty: safeNewQty,
            newStatus: normalizedStatus,
            moveToRoomOrGroup: resolvedDestRoom !== targetRoomId ? resolvedDestRoom : undefined,
            dbSaved: batchRes.ok,
            source: 'AuraAssistant',
          },
          currentUser,
        });

        return {
          success: true,
          updatedName,
          dbSaved: batchRes.ok,
          ...(batchRes.ok ? {} : { error: batchRes.error || 'ไม่สามารถบันทึกข้อมูลลง Firestore ได้ในขณะนี้' }),
        };
      }

      return { success: false, updatedName: '', dbSaved: false };
    },
    [
      activeChannelId,
      canEditStructure,
      currentUser,
      emergencyWeekDates,
      fetchFreshWardSnapshotFromFirestore,
      reRenderData,
      setDrugs,
      setEquipment,
      setGlobalChecks,
      setLists,
    ]
  );

  // ⚡ Atomic Multi-Item Batch Update across drugs, bag/cart/ambulance, and OR equipment
  const handleAuraBatchUpdateItems = useCallback(
    async (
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
    ): Promise<{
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
    }> => {
      const channelId = resolveWardId(activeChannelId);
      const isMaster = isDefaultWard(channelId);
      const chKeys = getChannelStorageKeys(channelId);
      const snapshot = createAuraSnapshot(`ก่อนแก้ไขแบบกลุ่ม (${items.length} รายการ)`);

      if (!items || items.length === 0) {
        return {
          success: false,
          dbSaved: false,
          updatedResults: [],
          failedItems: [],
          snapshot,
          error: 'ไม่มีรายการสำหรับอัปเดต',
        };
      }

      const { freshDrugs, freshEq, freshLists, freshGlobal, freshTombstones } =
        await fetchFreshWardSnapshotFromFirestore(channelId);

      let nextDrugs = [...freshDrugs];
      const nextEq: Record<string, EquipmentItem[]> = { ...freshEq };
      const nextLists: Record<string, ListConfig> = { ...freshLists };
      const nextGlobal: Record<string, Record<string, CheckItemState>> = { ...freshGlobal };

      let drugsChanged = false;
      let eqChanged = false;
      let listsChanged = false;
      let checksChanged = false;

      const drugsToSaveMap = new Map<string, DrugItem>();
      const equipmentToSaveMap = new Map<string, EquipmentItem>();

      const updatedResults: Array<{
        targetType: 'drug' | 'bag' | 'cart' | 'ambulance' | 'room';
        itemId: string;
        updatedName: string;
        locationLabel: string;
        newExp?: string;
        subItemLabel?: string;
        changesSummary: string[];
      }> = [];
      const failedItems: Array<{ name: string; reason: string }> = [];

      for (const arg of items) {
        const lotTag = arg.lotNumber && arg.lotNumber.trim() ? `Lot: ${arg.lotNumber.trim()}` : '';
        const extraNote = [lotTag, arg.note?.trim()].filter(Boolean).join(' | ');
        const normalizedStatus = arg.newStatus ? normalizeCheckResultStatus(arg.newStatus) : undefined;
        const cleanNewName =
          canEditStructure && arg.newName && arg.newName.trim() ? arg.newName.trim() : undefined;
        const safeMoveTo = canEditStructure ? arg.moveToRoomOrGroup : undefined;
        const safeNewQty = canEditStructure ? arg.newQty : undefined;

        const normalizedExp = (() => {
          if (arg.newExp === undefined) return undefined;
          const raw = String(arg.newExp).trim();
          if (!raw) return undefined;
          if (raw === '-' || /no\s*exp|ไม่มี/i.test(raw)) return '-';
          return normalizeExpDateToIso(raw) || raw;
        })();

        const changesSummary: string[] = [];
        if (arg.subItemLabel) changesSummary.push(`ชิ้นย่อย: ${arg.subItemLabel}`);
        if (cleanNewName) changesSummary.push(`ชื่อใหม่: ${cleanNewName}`);
        if (safeNewQty !== undefined && String(safeNewQty).trim() !== '') {
          changesSummary.push(`จำนวน: ${safeNewQty}`);
        }

        if (arg.targetType === 'drug') {
          const idx = nextDrugs.findIndex((d) => d.id === arg.itemId);
          if (idx === -1) {
            failedItems.push({
              name: arg.itemName || arg.itemId,
              reason: 'ไม่พบรายการยาในคลังยาปัจจุบัน',
            });
            continue;
          }
          const d = nextDrugs[idx];
          const updatedName = cleanNewName || d.name;
          const nextQtyNum =
            safeNewQty !== undefined && safeNewQty !== '' && !isNaN(Number(safeNewQty))
              ? Number(safeNewQty)
              : undefined;
          const mergedNote = extraNote
            ? d.note && !d.note.includes(extraNote)
              ? `${d.note} (${extraNote})`
              : extraNote
            : d.note;

          let nextLots = d.lots;
          if (normalizedExp && Array.isArray(d.lots) && d.lots.length > 0) {
            const targetLot = arg.lotNumber?.trim().toLowerCase();
            let lotUpdated = false;
            nextLots = d.lots.map((lot, lIdx) => {
              const matchesLot = targetLot
                ? String(lot.lotNumber || '').trim().toLowerCase() === targetLot
                : lIdx === 0;
              if (matchesLot && !lotUpdated) {
                lotUpdated = true;
                return { ...lot, expiryDate: normalizedExp };
              }
              return lot;
            });
          }

          const updatedDrugItem: DrugItem = {
            ...d,
            ...(cleanNewName ? { name: cleanNewName } : {}),
            ...(normalizedExp ? { expDate: normalizedExp, exp: normalizedExp } : {}),
            ...(nextLots ? { lots: nextLots, batches: nextLots } : {}),
            ...(nextQtyNum !== undefined ? { remaining: nextQtyNum, totalQty: nextQtyNum } : {}),
            ...(safeMoveTo ? { location: safeMoveTo.trim() } : {}),
            note: (mergedNote || '').slice(0, 950),
          };
          nextDrugs[idx] = updatedDrugItem;
          drugsToSaveMap.set(updatedDrugItem.id, updatedDrugItem);
          drugsChanged = true;

          if (normalizedExp) {
            changesSummary.push(`EXP: ${formatIsoToThaiDmyBE(normalizedExp) || normalizedExp}`);
          }
          if (arg.lotNumber) changesSummary.push(`Lot: ${arg.lotNumber}`);
          if (normalizedStatus) changesSummary.push(`สถานะ: ${normalizedStatus}`);
          if (arg.note) changesSummary.push(`หมายเหตุ: ${arg.note}`);

          updatedResults.push({
            targetType: 'drug',
            itemId: updatedDrugItem.id,
            updatedName,
            locationLabel: arg.locationLabel || 'คลังยา & สารน้ำ',
            newExp: normalizedExp,
            subItemLabel: arg.subItemLabel,
            changesSummary,
          });
          continue;
        }

        if (arg.targetType === 'bag' || arg.targetType === 'cart' || arg.targetType === 'ambulance') {
          const cat = arg.targetType;
          const currentList = nextLists[cat];
          if (!currentList?.groups) {
            failedItems.push({
              name: arg.itemName || arg.itemId,
              reason: `ไม่พบรายการในหมวด ${cat}`,
            });
            continue;
          }

          let updatedName = '';
          let matchedItemKey = '';
          let updatedEquipItem: EquipmentItem | null = null;
          let sourceGroup = '';
          let resolvedNextExp = normalizedExp;
          let resolvedSubLabel = arg.subItemLabel;
          const nextGroups: Record<string, EquipmentItem[]> = {};

          Object.entries(currentList.groups).forEach(([gName, gItems]) => {
            const remainingInGroup: EquipmentItem[] = [];
            (gItems || []).forEach((it, idx) => {
              const itemKey = it.id || `${cat}_${gName}_${idx}`;
              if (!updatedEquipItem && (itemKey === arg.itemId || it.id === arg.itemId)) {
                updatedName = cleanNewName || it.name;
                matchedItemKey = itemKey;
                sourceGroup = gName;
                const mergedNote = extraNote
                  ? it.note && !it.note.includes(extraNote)
                    ? `${it.note} (${extraNote})`
                    : extraNote
                  : it.note;
                const targetGroup = safeMoveTo?.trim() || gName;

                let baseForUpdate: EquipmentItem = it;
                const subQtyNum =
                  safeNewQty !== undefined && String(safeNewQty).trim() !== '' && !isNaN(Number(safeNewQty))
                    ? Number(safeNewQty)
                    : undefined;

                if (normalizedExp !== undefined || arg.subItemLabel) {
                  const subRes = upsertSubItemExpiryOnEquipmentItem(it, {
                    subItemLabel: arg.subItemLabel,
                    exp: normalizedExp,
                    qty: arg.subItemLabel ? subQtyNum : undefined,
                    hasNoExp: normalizedExp === '-',
                  });
                  baseForUpdate = subRes.updatedItem;
                  resolvedNextExp = subRes.resolvedExpString;
                  if (subRes.matchedLabel) {
                    resolvedSubLabel = subRes.matchedLabel;
                  }
                  if (subRes.insertedNewSubItem) {
                    changesSummary.push(`เพิ่มชิ้นย่อยอัตโนมัติ: ${subRes.matchedLabel}`);
                  }
                }

                updatedEquipItem = {
                  ...baseForUpdate,
                  id: baseForUpdate.id || itemKey,
                  type: cat,
                  category: targetGroup,
                  location: targetGroup,
                  ...(cleanNewName ? { name: cleanNewName } : {}),
                  ...(!arg.subItemLabel && safeNewQty !== undefined && String(safeNewQty).trim() !== ''
                    ? { qty: String(safeNewQty), unitText: String(safeNewQty) }
                    : {}),
                  ...(mergedNote ? { note: mergedNote.slice(0, 950) } : {}),
                };
                if (targetGroup === gName) {
                  remainingInGroup.push(updatedEquipItem);
                }
              } else {
                remainingInGroup.push(it);
              }
            });
            nextGroups[gName] = remainingInGroup;
          });

          if (!updatedEquipItem) {
            failedItems.push({
              name: arg.itemName || arg.itemId,
              reason: 'ไม่พบรายการที่ตรงกันในหมวดหมู่เป้าหมาย',
            });
            continue;
          }

          const destGroup = safeMoveTo?.trim();
          if (destGroup && destGroup !== sourceGroup) {
            nextGroups[destGroup] = sortItemsNaturally([...(nextGroups[destGroup] || []), updatedEquipItem]);
          }

          nextLists[cat] = { ...currentList, groups: nextGroups };
          listsChanged = true;
          equipmentToSaveMap.set((updatedEquipItem as EquipmentItem).id || matchedItemKey, updatedEquipItem);

          if (resolvedNextExp || normalizedStatus || extraNote) {
            const catChecks = { ...(nextGlobal[cat] || {}) };
            const existingCheck = catChecks[matchedItemKey] || { result: '', weekVals: {} };
            catChecks[matchedItemKey] = {
              ...existingCheck,
              ...(normalizedStatus ? { result: normalizedStatus } : {}),
              ...(resolvedNextExp ? { exp: resolvedNextExp } : {}),
              ...(extraNote ? { note: extraNote.slice(0, 950) } : {}),
            };
            nextGlobal[cat] = catChecks;
            checksChanged = true;
          }

          if (normalizedExp) {
            changesSummary.push(`EXP: ${formatIsoToThaiDmyBE(normalizedExp) || normalizedExp}`);
          }
          if (arg.lotNumber) changesSummary.push(`Lot: ${arg.lotNumber}`);
          if (normalizedStatus) changesSummary.push(`สถานะ: ${normalizedStatus}`);
          if (destGroup) changesSummary.push(`ย้ายไป: ${destGroup}`);
          if (arg.note) changesSummary.push(`หมายเหตุ: ${arg.note}`);

          const fallbackCatLabel =
            cat === 'bag' ? 'กระเป๋าฉุกเฉิน' : cat === 'ambulance' ? 'รถพยาบาลฉุกเฉิน' : 'รถฉุกเฉิน';
          updatedResults.push({
            targetType: cat,
            itemId: matchedItemKey,
            updatedName,
            locationLabel: arg.locationLabel || fallbackCatLabel,
            newExp: normalizedExp,
            subItemLabel: resolvedSubLabel,
            changesSummary,
          });
          continue;
        }

        if (arg.targetType === 'room') {
          const targetRoomId =
            arg.roomId ||
            Object.keys(nextEq).find((rId) =>
              (nextEq[rId] || []).some((it, idx) => it.id === arg.itemId || `${rId}_${idx}` === arg.itemId)
            );
          if (!targetRoomId || !nextEq[targetRoomId]) {
            failedItems.push({
              name: arg.itemName || arg.itemId,
              reason: 'ไม่พบครุภัณฑ์ในห้องผ่าตัดที่ระบุ',
            });
            continue;
          }

          let updatedName = '';
          let updatedRoomItem: EquipmentItem | null = null;
          let matchedKey = arg.itemId;
          const resolvedDestRoom =
            safeMoveTo?.trim()
              ? resolveRoomIdFromLocation(safeMoveTo, arg.newStatus, arg.note)
              : targetRoomId;

          const remainingSource: EquipmentItem[] = [];
          (nextEq[targetRoomId] || []).forEach((it, idx) => {
            const fbKey = `${targetRoomId}_${idx}`;
            if (!updatedRoomItem && (it.id === arg.itemId || fbKey === arg.itemId)) {
              matchedKey = it.id || fbKey;
              updatedName = cleanNewName || it.name;
              const mergedNote = extraNote
                ? it.note && !it.note.includes(extraNote)
                  ? `${it.note} (${extraNote})`
                  : extraNote
                : it.note;
              updatedRoomItem = {
                ...it,
                id: it.id || fbKey,
                roomId: resolvedDestRoom,
                location: safeMoveTo?.trim() || it.location || resolvedDestRoom.toUpperCase(),
                type: it.type || 'room',
                ...(cleanNewName ? { name: cleanNewName } : {}),
                ...(arg.newStatus ? { status: arg.newStatus } : {}),
                ...(normalizedExp ? { exp: normalizedExp } : {}),
                ...(safeNewQty !== undefined && String(safeNewQty).trim() !== ''
                  ? { qty: String(safeNewQty), unitText: String(safeNewQty) }
                  : {}),
                ...(mergedNote ? { note: mergedNote.slice(0, 950) } : {}),
              };
              if (resolvedDestRoom === targetRoomId) {
                remainingSource.push(updatedRoomItem);
              }
            } else {
              remainingSource.push(it);
            }
          });

          if (!updatedRoomItem) {
            failedItems.push({
              name: arg.itemName || arg.itemId,
              reason: 'ไม่พบครุภัณฑ์ที่ระบุ',
            });
            continue;
          }

          nextEq[targetRoomId] = remainingSource;
          if (resolvedDestRoom !== targetRoomId) {
            nextEq[resolvedDestRoom] = [...(nextEq[resolvedDestRoom] || []), updatedRoomItem];
          }
          eqChanged = true;
          equipmentToSaveMap.set((updatedRoomItem as EquipmentItem).id || matchedKey, updatedRoomItem);

          if (normalizedStatus || normalizedExp || extraNote) {
            const destChecks = { ...(nextGlobal[resolvedDestRoom] || {}) };
            const existingCheck =
              (nextGlobal[targetRoomId] || {})[matchedKey] ||
              destChecks[matchedKey] || { result: '', weekVals: {} };
            destChecks[matchedKey] = {
              ...existingCheck,
              ...(normalizedStatus ? { result: normalizedStatus } : {}),
              ...(normalizedExp ? { exp: normalizedExp } : {}),
              ...(extraNote ? { note: extraNote.slice(0, 950) } : {}),
            };
            nextGlobal[resolvedDestRoom] = destChecks;
            checksChanged = true;
          }

          if (normalizedExp) {
            changesSummary.push(`EXP: ${formatIsoToThaiDmyBE(normalizedExp) || normalizedExp}`);
          }
          if (arg.lotNumber) changesSummary.push(`Lot: ${arg.lotNumber}`);
          if (normalizedStatus) changesSummary.push(`สถานะ: ${normalizedStatus}`);
          if (resolvedDestRoom !== targetRoomId) changesSummary.push(`ย้ายห้อง: ${resolvedDestRoom.toUpperCase()}`);
          if (arg.note) changesSummary.push(`หมายเหตุ: ${arg.note}`);

          updatedResults.push({
            targetType: 'room',
            itemId: matchedKey,
            updatedName,
            locationLabel: arg.locationLabel || `ห้อง ${resolvedDestRoom.toUpperCase()}`,
            newExp: normalizedExp,
            subItemLabel: arg.subItemLabel,
            changesSummary,
          });
        }
      }

      if (updatedResults.length === 0) {
        return {
          success: false,
          dbSaved: false,
          updatedResults: [],
          failedItems,
          snapshot,
          error: 'ไม่พบรายการที่ตรงกันสำหรับการอัปเดต',
        };
      }

      // 1. Update local React state & localStorage in a single clean pass
      if (drugsChanged) {
        setDrugs(nextDrugs);
        setStored(chKeys.DRUGS, nextDrugs);
        if (isMaster) setStored(STORAGE_KEYS.DRUGS, nextDrugs);
      }
      if (eqChanged) {
        equipmentRef.current = nextEq;
        setEquipment(nextEq);
        setStored(chKeys.EQ, nextEq);
        if (isMaster) setStored(STORAGE_KEYS.EQ, nextEq);
      }
      if (listsChanged) {
        setLists(nextLists);
        setStored(getChannelListsKey(channelId), nextLists);
        if (isMaster) setStored(STORAGE_KEYS.CUSTOM_LISTS, nextLists);
      }
      if (checksChanged) {
        setGlobalChecks(nextGlobal);
        setStored(getChannelChecksKey(channelId), nextGlobal);
      }

      const wardPatch =
        listsChanged || checksChanged
          ? {
              lists: nextLists,
              globalChecks: nextGlobal,
              emergencyWeekDates,
              deletedItemIds: freshTombstones,
            }
          : undefined;
      if (wardPatch) {
        setStored(getChannelDbKey(channelId), wardPatch);
      }

      // 2. Commit all modified docs + ward workspace atomically in a single Firestore writeBatch
      const batchCommitRes = await saveBatchWardUpdatesToFirebase(channelId, {
        drugsToSave: Array.from(drugsToSaveMap.values()),
        equipmentToSave: Array.from(equipmentToSaveMap.values()),
        wardPatch,
      });

      reRenderData();

      // 3. Log audit trail entry for the batch operation
      void logAuditEvent({
        action: 'AURA_ACTION',
        targetCollection: updatedResults.length === 1 ? updatedResults[0].targetType : 'batch',
        targetId: updatedResults.length === 1 ? updatedResults[0].itemId : channelId,
        itemName:
          updatedResults.length === 1
            ? updatedResults[0].updatedName
            : `อัปเดตพร้อมกัน ${updatedResults.length} รายการ`,
        category:
          updatedResults.length === 1 ? updatedResults[0].locationLabel : 'อัปเดตแบบกลุ่ม (Aura Batch)',
        newValue: updatedResults
          .map((u) => `${u.updatedName} (${u.changesSummary.join(', ') || 'อัปเดตแล้ว'})`)
          .join(' | ')
          .slice(0, 1900),
        details: {
          channelId,
          count: updatedResults.length,
          items: updatedResults,
          dbSaved: batchCommitRes.ok,
          source: 'AuraAssistant_Batch',
        },
        currentUser,
      });

      return {
        success: true,
        dbSaved: batchCommitRes.ok,
        error: batchCommitRes.error,
        updatedResults,
        failedItems,
        snapshot,
      };
    },
    [
      activeChannelId,
      canEditStructure,
      createAuraSnapshot,
      currentUser,
      emergencyWeekDates,
      fetchFreshWardSnapshotFromFirestore,
      reRenderData,
      setDrugs,
      setEquipment,
      setGlobalChecks,
      setLists,
    ]
  );

  // 🧠 Save Ward AI Memory / Custom Glossary permanently to wards/{wardId}/ai_memory
  const handleAuraSaveWardMemory = useCallback(
    async (entry: {
      triggerPhrase: string;
      meaning: string;
      category?: string;
      ruleType?: string;
    }): Promise<{
      success: boolean;
      dbSaved: boolean;
      memoryItem?: WardAiMemoryItem;
      error?: string;
    }> => {
      const channelId = resolveWardId(activeChannelId);
      const saveRes = await saveWardAiMemoryToFirebase(channelId, {
        ...entry,
        createdBy: currentUser?.name || currentUser?.username || 'พยาบาลวิสัญญี',
      });
      if (saveRes.ok && saveRes.item) {
        void logAuditEvent({
          action: 'AURA_ACTION',
          targetCollection: 'ai_memory',
          targetId: saveRes.item.id,
          itemName: `${saveRes.item.triggerPhrase} → ${saveRes.item.meaning}`,
          category: 'ความจำ AI ประจำวอร์ด',
          newValue: `"${saveRes.item.triggerPhrase}" หมายถึง "${saveRes.item.meaning}"`,
          details: {
            channelId,
            memoryId: saveRes.item.id,
            category: saveRes.item.category,
            ruleType: saveRes.item.ruleType,
            dbSaved: true,
            source: 'AuraAssistant_Memory',
          },
          currentUser,
        });
        return {
          success: true,
          dbSaved: true,
          memoryItem: saveRes.item,
        };
      }
      return {
        success: false,
        dbSaved: false,
        error: saveRes.error || 'ไม่สามารถบันทึกความจำวอร์ดลง Firestore ได้',
      };
    },
    [activeChannelId, currentUser]
  );

  // 🎯 Targeted Specific Item Deletion across all 5 categories with Tombstones + Undo Snapshot
  const handleAuraDeleteSpecificItems = useCallback(
    async (
      targets: Array<{
        targetType: 'drug' | 'bag' | 'cart' | 'ambulance' | 'room';
        itemId: string;
        roomId?: string;
        name?: string;
        groupName?: string;
      }>
    ): Promise<{
      success: boolean;
      deletedCount: number;
      deletedLabels: string[];
      snapshot: AuraDataSnapshot;
    }> => {
      const channelId = resolveWardId(activeChannelId);
      const isMaster = isDefaultWard(channelId);
      const chKeys = getChannelStorageKeys(channelId);
      const snapshot = createAuraSnapshot(`ก่อนลบ ${targets.length} รายการเจาะจง`);

      if (!canDelete) {
        return { success: false, deletedCount: 0, deletedLabels: [], snapshot };
      }

      const deletedLabels: string[] = [];
      const newTombstones: string[] = [];
      const firebaseDeletes: Array<Promise<any>> = [];
      const trashArchives: Array<{
        targetType: 'drug' | 'bag' | 'cart' | 'ambulance' | 'room';
        category: string;
        groupOrRoomId: string;
        itemName: string;
        payload: Record<string, any>;
        tokens: string[];
      }> = [];

      let nextDrugs = [...drugs];
      let drugsChanged = false;
      const nextEq: Record<string, EquipmentItem[]> = {};
      Object.entries(equipmentRef.current || {}).forEach(([rId, arr]) => {
        nextEq[rId] = [...(arr || [])];
      });
      let eqChanged = false;
      const nextLists = { ...lists };
      let listsChanged = false;
      const nextGlobal = { ...globalChecks };
      let checksChanged = false;

      for (const target of targets) {
        if (target.targetType === 'drug') {
          const found = nextDrugs.find((d) => d.id === target.itemId);
          if (found) {
            nextDrugs = nextDrugs.filter((d) => d.id !== target.itemId);
            drugsChanged = true;
            deletedLabels.push(`${found.name} (คลังยา)`);
            const tokens = makeItemTombstoneTokens('drug', found as any, found.id);
            newTombstones.push(...tokens);
            trashArchives.push({
              targetType: 'drug',
              category: 'คลังยา & สารน้ำ',
              groupOrRoomId: found.category || 'monthly',
              itemName: found.name,
              payload: { ...found },
              tokens,
            });
            firebaseDeletes.push(deleteChannelDrugItemInFirebase(channelId, found.id).catch(() => false));
          }
          continue;
        }

        if (target.targetType === 'bag' || target.targetType === 'cart' || target.targetType === 'ambulance') {
          const cat = target.targetType;
          const cfg = nextLists[cat];
          if (!cfg?.groups) continue;
          const updatedGroups: Record<string, EquipmentItem[]> = {};
          let matchedInCat: EquipmentItem | null = null;
          let matchedKey = '';
          let matchedGroup = '';

          Object.entries(cfg.groups).forEach(([gName, items]) => {
            updatedGroups[gName] = (items || []).filter((it, idx) => {
              const fbKey = `${cat}_${gName}_${idx}`;
              const compKey = `${cat}_${it.category || gName}_${it.name}`;
              const isMatch =
                (target.itemId && (it.id === target.itemId || fbKey === target.itemId || compKey === target.itemId)) ||
                (target.name && it.name.trim().toLowerCase() === target.name.trim().toLowerCase() && (!target.groupName || gName === target.groupName));
              if (isMatch && !matchedInCat) {
                matchedInCat = it;
                matchedGroup = gName;
                matchedKey = it.id || fbKey;
                return false;
              }
              return true;
            });
          });

          if (matchedInCat) {
            listsChanged = true;
            nextLists[cat] = { ...cfg, groups: updatedGroups };
            const catLabel = cat === 'bag' ? 'กระเป๋าฉุกเฉิน' : cat === 'ambulance' ? 'รถพยาบาลฉุกเฉิน' : 'รถฉุกเฉิน';
            const removedObj = matchedInCat as EquipmentItem;
            deletedLabels.push(`${removedObj.name} (${catLabel})`);
            const tokens = makeItemTombstoneTokens(
              cat,
              { ...removedObj, category: removedObj.category || matchedGroup },
              matchedKey
            );
            newTombstones.push(...tokens);
            trashArchives.push({
              targetType: cat,
              category: catLabel,
              groupOrRoomId: matchedGroup,
              itemName: removedObj.name,
              payload: {
                ...removedObj,
                id: removedObj.id || matchedKey,
                category: removedObj.category || matchedGroup,
              },
              tokens,
            });
            if (nextGlobal[cat]?.[matchedKey]) {
              const catChecks = { ...nextGlobal[cat] };
              delete catChecks[matchedKey];
              nextGlobal[cat] = catChecks;
              checksChanged = true;
            }
            firebaseDeletes.push(deleteChannelEquipmentItemInFirebase(channelId, matchedKey).catch(() => false));
          }
          continue;
        }

        if (target.targetType === 'room') {
          const searchRooms = target.roomId && nextEq[target.roomId] ? [target.roomId] : Object.keys(nextEq);
          for (const rId of searchRooms) {
            const roomItems = nextEq[rId] || [];
            const matchIdx = roomItems.findIndex((it, idx) => {
              const fbKey = `${rId}_${idx}`;
              return (
                (target.itemId && (it.id === target.itemId || fbKey === target.itemId)) ||
                (target.name && it.name.trim().toLowerCase() === target.name.trim().toLowerCase())
              );
            });
            if (matchIdx !== -1) {
              const removed = roomItems[matchIdx];
              const resolvedKey = removed.id || `${rId}_${matchIdx}`;
              nextEq[rId] = roomItems.filter((_, idx) => idx !== matchIdx);
              eqChanged = true;
              deletedLabels.push(`${removed.name} (${rId.toUpperCase()})`);
              const tokens = makeItemTombstoneTokens(rId, { ...removed, category: rId }, resolvedKey);
              newTombstones.push(...tokens);
              trashArchives.push({
                targetType: 'room',
                category: `ครุภัณฑ์ (${rId.toUpperCase()})`,
                groupOrRoomId: rId,
                itemName: removed.name,
                payload: { ...removed, id: removed.id || resolvedKey, roomId: rId, type: 'room' },
                tokens,
              });
              if (nextGlobal[rId]?.[resolvedKey]) {
                const rChecks = { ...nextGlobal[rId] };
                delete rChecks[resolvedKey];
                nextGlobal[rId] = rChecks;
                checksChanged = true;
              }
              firebaseDeletes.push(deleteChannelEquipmentItemInFirebase(channelId, resolvedKey).catch(() => false));
              break;
            }
          }
        }
      }

      if (deletedLabels.length === 0) {
        return { success: false, deletedCount: 0, deletedLabels: [], snapshot };
      }

      const persistedTombstones = addDeletedItemIds(channelId, newTombstones);

      if (drugsChanged) {
        setDrugs(nextDrugs);
        setStored(chKeys.DRUGS, nextDrugs);
        if (isMaster) setStored(STORAGE_KEYS.DRUGS, nextDrugs);
      }
      if (eqChanged) {
        equipmentRef.current = nextEq;
        setEquipment(nextEq);
        setStored(chKeys.EQ, nextEq);
        if (isMaster) setStored(STORAGE_KEYS.EQ, nextEq);
      }
      if (listsChanged) {
        setLists(nextLists);
        setStored(getChannelListsKey(channelId), nextLists);
        if (isMaster) setStored(STORAGE_KEYS.CUSTOM_LISTS, nextLists);
      }
      if (checksChanged) {
        setGlobalChecks(nextGlobal);
        setStored(getChannelChecksKey(channelId), nextGlobal);
      }

      const channelPayload = {
        lists: nextLists,
        globalChecks: nextGlobal,
        emergencyWeekDates,
        deletedItemIds: persistedTombstones,
      };
      setStored(getChannelDbKey(channelId), channelPayload);
      await saveChannelDataToFirebase(channelId, channelPayload).catch(() => {});
      await Promise.all(firebaseDeletes);

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('channel_data_updated', { detail: { channelId, data: channelPayload } }));
        window.dispatchEvent(new Event('storage'));
      }
      reRenderData();

      for (const arc of trashArchives) {
        const trashId = await archiveDeletedItemToTrash({
          wardId: channelId,
          targetType: arc.targetType,
          category: arc.category,
          groupOrRoomId: arc.groupOrRoomId,
          itemName: arc.itemName,
          payload: arc.payload,
          tombstoneTokens: arc.tokens,
          currentUser,
        });
        void logAuditEvent({
          action: 'AURA_ACTION',
          targetCollection: arc.targetType,
          targetId: arc.payload.id || channelId,
          itemName: arc.itemName,
          category: arc.category,
          oldValue: arc.itemName,
          newValue: 'ถูกลบผ่าน Aura AI',
          trashId: trashId || undefined,
          restorablePayload: arc.payload,
          details: {
            channelId,
            deletedCount: deletedLabels.length,
            source: 'AuraAssistant',
          },
          currentUser,
        });
      }

      return {
        success: true,
        deletedCount: deletedLabels.length,
        deletedLabels,
        snapshot,
      };
    },
    [
      activeChannelId,
      canDelete,
      createAuraSnapshot,
      currentUser,
      drugs,
      emergencyWeekDates,
      globalChecks,
      lists,
      reRenderData,
      setDrugs,
      setEquipment,
      setGlobalChecks,
      setLists,
    ]
  );

  // ➕ Universal Add New Item across all 5 categories (with live Firestore state + smart sub-item insertion)
  const handleAuraAddNewItem = useCallback(
    async (arg: {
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
    }): Promise<{
      success: boolean;
      addedLabel: string;
      categoryLabel: string;
      snapshot: AuraDataSnapshot;
    }> => {
      const channelId = resolveWardId(activeChannelId);
      const isMaster = isDefaultWard(channelId);
      const chKeys = getChannelStorageKeys(channelId);
      const cleanName = String(arg.name || '').trim();
      const snapshot = createAuraSnapshot(`ก่อนเพิ่ม ${cleanName}`);
      if (!canEditStructure) {
        return {
          success: false,
          addedLabel: '',
          categoryLabel: 'ผู้ดูแลระบบล็อกสิทธิ์การเพิ่มรายการสำหรับเจ้าหน้าที่ไว้',
          snapshot,
        };
      }
      if (!cleanName) {
        return { success: false, addedLabel: '', categoryLabel: '', snapshot };
      }

      const { freshDrugs, freshEq, freshLists, freshGlobal } =
        await fetchFreshWardSnapshotFromFirestore(channelId);

      const normalizedExpArg = (() => {
        const raw = String(arg.expDate || '').trim();
        if (!raw || raw === '-' || /no\s*exp|ไม่มี/i.test(raw)) return '-';
        return normalizeExpDateToIso(raw) || raw;
      })();

      if (arg.category === 'drug') {
        const qtyNum = Math.max(1, parseInt(String(arg.qty || '1').replace(/\D/g, ''), 10) || 1);
        const groupText = String(arg.groupOrRoom || '').toLowerCase();
        const drugCategory: 'monthly' | 'quarterly' | 'adhoc' =
          groupText.includes('3') || groupText.includes('quarter') || groupText.includes('ไตรมาส')
            ? 'quarterly'
            : groupText.includes('ครั้งคราว') || groupText.includes('adhoc')
            ? 'adhoc'
            : 'monthly';
        const todayStr = new Date().toISOString().split('T')[0];
        const newDrug: DrugItem = {
          id: `drug_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
          name: cleanName,
          unit: String(arg.unit || 'หลอด').trim() || 'หลอด',
          totalQty: qtyNum,
          remaining: qtyNum,
          receivedDate: todayStr,
          receivedQty: qtyNum,
          minStock: Math.max(1, Math.min(5, Math.floor(qtyNum / 2) || 1)),
          batchRequest: '1',
          expDate: normalizedExpArg,
          exp: normalizedExpArg,
          spec: String(arg.spec || '').trim(),
          note: String(arg.note || arg.groupOrRoom || '').trim(),
          category: drugCategory,
          channelId,
        };
        const nextTombstones = removeDeletedItemIds(
          channelId,
          makeItemTombstoneTokens('drug', newDrug as any, newDrug.id)
        );
        const nextDrugs = [...freshDrugs, newDrug];
        setDrugs(nextDrugs);
        setStored(chKeys.DRUGS, nextDrugs);
        if (isMaster) setStored(STORAGE_KEYS.DRUGS, nextDrugs);
        await persistClearedFlags({ drugsCleared: false }, channelId).catch(() => {});
        await saveBatchWardUpdatesToFirebase(channelId, {
          drugsToSave: [newDrug],
          wardPatch: {
            lists: freshLists,
            globalChecks: freshGlobal,
            emergencyWeekDates,
            deletedItemIds: nextTombstones,
            drugsCleared: false,
          },
        });
        void logAuditEvent({
          action: 'AURA_ACTION',
          targetCollection: 'drugs',
          targetId: newDrug.id,
          itemName: cleanName,
          category: 'คลังยา & สารน้ำ',
          newValue: `เพิ่มยา ${qtyNum} ${newDrug.unit} (EXP ${newDrug.expDate})`,
          details: { channelId, source: 'AuraAssistant' },
          currentUser,
        });
        return { success: true, addedLabel: cleanName, categoryLabel: 'คลังยา & สารน้ำ', snapshot };
      }

      if (arg.category === 'bag' || arg.category === 'cart' || arg.category === 'ambulance') {
        const cat = arg.category;
        const catLabel =
          cat === 'bag' ? 'กระเป๋าฉุกเฉิน' : cat === 'ambulance' ? 'รถพยาบาลฉุกเฉิน' : 'รถฉุกเฉิน';
        const currentList = freshLists[cat] || {
          title: catLabel,
          sheet: cat === 'bag' ? 'กระเป๋า Emergency' : cat === 'ambulance' ? 'รถ Ambulance' : 'รถ Emergency',
          groups: {},
        };

        // Detect whether user is adding a new sub-item/size to an existing parent item (e.g., ET tube No. 6.5)
        let explicitSubLabel = String(arg.subItemLabel || '').trim();
        let parentSearchName = cleanName;
        if (!explicitSubLabel) {
          const embeddedSubMatch = cleanName.match(
            /^(.*?)\s+(?:เบอร์|ขนาด|ไซส์|No\.?)\s*([A-Za-z0-9.ก-๙-]+)$/i
          );
          if (embeddedSubMatch && embeddedSubMatch[1].trim() && embeddedSubMatch[2].trim()) {
            parentSearchName = embeddedSubMatch[1].trim();
            explicitSubLabel = embeddedSubMatch[2].trim();
          } else {
            const trailingNumMatch = cleanName.match(/^(.*?)\s+(\d+(?:\.\d+)?)$/);
            if (trailingNumMatch && trailingNumMatch[1].trim()) {
              parentSearchName = trailingNumMatch[1].trim();
              explicitSubLabel = trailingNumMatch[2].trim();
            }
          }
        }

        let matchedParentGroup = '';
        let matchedParentKey = '';
        let updatedParentItem: EquipmentItem | null = null;
        let resolvedAddedSubLabel = explicitSubLabel;
        const nextGroups: Record<string, EquipmentItem[]> = {};

        Object.entries(currentList.groups || {}).forEach(([gName, gItems]) => {
          const mappedItems = (gItems || []).map((it, idx) => {
            if (updatedParentItem) return it;
            const isMultiParent =
              it.checkType === 'sub_items' ||
              (Array.isArray(it.subItems) && it.subItems.length > 0) ||
              (Array.isArray(it.subExps) && it.subExps.length > 0);
            const matchesParent =
              Boolean(explicitSubLabel) &&
              isMultiParent &&
              (matchMedicalItemName(it.name, parentSearchName) ||
                matchMedicalItemName(it.name, cleanName));
            if (matchesParent) {
              matchedParentGroup = gName;
              matchedParentKey = it.id || `${cat}_${gName}_${idx}`;
              const parsedQty = parseInt(String(arg.qty || '').replace(/\D/g, ''), 10);
              const subRes = upsertSubItemExpiryOnEquipmentItem(it, {
                subItemLabel: explicitSubLabel,
                exp: normalizedExpArg,
                qty: Number.isFinite(parsedQty) && parsedQty > 0 ? parsedQty : undefined,
                hasNoExp: normalizedExpArg === '-',
              });
              updatedParentItem = {
                ...subRes.updatedItem,
                id: subRes.updatedItem.id || matchedParentKey,
                type: cat,
                category: it.category || gName,
                location: it.location || gName,
              };
              resolvedAddedSubLabel = subRes.matchedLabel || explicitSubLabel;
              return updatedParentItem;
            }
            return it;
          });
          nextGroups[gName] = mappedItems;
        });

        if (updatedParentItem) {
          const nextLists = { ...freshLists, [cat]: { ...currentList, groups: nextGroups } };
          setLists(nextLists);
          setStored(getChannelListsKey(channelId), nextLists);
          if (isMaster) setStored(STORAGE_KEYS.CUSTOM_LISTS, nextLists);
          const nextTombstones = removeDeletedItemIds(
            channelId,
            makeItemTombstoneTokens(cat, updatedParentItem, matchedParentKey)
          );
          const catChecks = { ...(freshGlobal[cat] || {}) };
          if ((updatedParentItem as EquipmentItem).exp) {
            catChecks[matchedParentKey] = {
              ...(catChecks[matchedParentKey] || { result: '', weekVals: {} }),
              exp: (updatedParentItem as EquipmentItem).exp,
            };
          }
          const nextGlobal = { ...freshGlobal, [cat]: catChecks };
          setGlobalChecks(nextGlobal);
          setStored(getChannelChecksKey(channelId), nextGlobal);

          const payload = {
            lists: nextLists,
            globalChecks: nextGlobal,
            emergencyWeekDates,
            deletedItemIds: nextTombstones,
            ...(cat === 'bag'
              ? { bagCleared: false }
              : cat === 'ambulance'
              ? { ambulanceCleared: false }
              : { cartCleared: false }),
          };
          setStored(getChannelDbKey(channelId), payload);
          await persistClearedFlags(
            cat === 'bag' ? { bagCleared: false } : cat === 'ambulance' ? { ambulanceCleared: false } : { cartCleared: false },
            channelId
          ).catch(() => {});
          await saveBatchWardUpdatesToFirebase(channelId, {
            equipmentToSave: [updatedParentItem],
            wardPatch: payload,
          });
          reRenderData();
          void logAuditEvent({
            action: 'AURA_ACTION',
            targetCollection: cat,
            targetId: matchedParentKey,
            itemName: `${(updatedParentItem as EquipmentItem).name} (${resolvedAddedSubLabel})`,
            category: `${catLabel} · ${matchedParentGroup}`,
            newValue: `เพิ่มชิ้นย่อย ${resolvedAddedSubLabel}, EXP ${normalizedExpArg}`,
            details: { channelId, groupName: matchedParentGroup, subItemLabel: resolvedAddedSubLabel, source: 'AuraAssistant' },
            currentUser,
          });
          return {
            success: true,
            addedLabel: `${(updatedParentItem as EquipmentItem).name} [${resolvedAddedSubLabel}] (${matchedParentGroup})`,
            categoryLabel: catLabel,
            snapshot,
          };
        }

        const groupName = String(arg.groupOrRoom || Object.keys(currentList.groups || {})[0] || 'ทั่วไป').trim();
        const newItem: EquipmentItem = {
          id: `${cat}_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
          name: cleanName,
          qty: String(arg.qty || '1').trim() || '1',
          unitText: String(arg.qty || '1').trim() || '1',
          exp: normalizedExpArg,
          spec: String(arg.spec || '').trim(),
          note: String(arg.note || '').trim(),
          category: groupName,
          location: groupName,
          type: cat,
          checkType: 'single',
        };
        const nextTombstones = removeDeletedItemIds(
          channelId,
          makeItemTombstoneTokens(cat, newItem, newItem.id)
        );
        nextGroups[groupName] = sortItemsNaturally([...(nextGroups[groupName] || []), newItem]);
        const nextLists = { ...freshLists, [cat]: { ...currentList, groups: nextGroups } };
        setLists(nextLists);
        setStored(getChannelListsKey(channelId), nextLists);
        if (isMaster) setStored(STORAGE_KEYS.CUSTOM_LISTS, nextLists);
        await persistClearedFlags(
          cat === 'bag' ? { bagCleared: false } : cat === 'ambulance' ? { ambulanceCleared: false } : { cartCleared: false },
          channelId
        ).catch(() => {});
        const payload = {
          lists: nextLists,
          globalChecks: freshGlobal,
          emergencyWeekDates,
          deletedItemIds: nextTombstones,
          ...(cat === 'bag'
            ? { bagCleared: false }
            : cat === 'ambulance'
            ? { ambulanceCleared: false }
            : { cartCleared: false }),
        };
        setStored(getChannelDbKey(channelId), payload);
        await saveBatchWardUpdatesToFirebase(channelId, {
          equipmentToSave: [newItem],
          wardPatch: payload,
        });
        reRenderData();
        void logAuditEvent({
          action: 'AURA_ACTION',
          targetCollection: cat,
          targetId: newItem.id || channelId,
          itemName: cleanName,
          category: `${catLabel} · ${groupName}`,
          newValue: `จำนวน ${newItem.qty}, EXP ${newItem.exp || '-'}`,
          details: { channelId, groupName, source: 'AuraAssistant' },
          currentUser,
        });
        return { success: true, addedLabel: `${cleanName} (${groupName})`, categoryLabel: catLabel, snapshot };
      }

      // Equipment room item
      const roomId = arg.groupOrRoom ? resolveRoomIdFromLocation(arg.groupOrRoom, arg.status, arg.note) : 'anes';
      const existingRoomItems = freshEq?.[roomId] || [];
      const newEqItem: EquipmentItem = {
        id: `eq_${roomId}_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        no: String(existingRoomItems.length + 1),
        name: cleanName,
        qty: String(arg.qty || '1').trim() || '1',
        spec: String(arg.spec || '').trim(),
        location: String(arg.groupOrRoom || roomId.toUpperCase()).trim(),
        roomId,
        type: 'room',
        status: String(arg.status || 'ปกติ').trim(),
        note: String(arg.note || '').trim(),
        exp: normalizedExpArg,
      };
      const nextTombstones = removeDeletedItemIds(
        channelId,
        makeItemTombstoneTokens(roomId, { ...newEqItem, category: roomId }, newEqItem.id)
      );
      const nextEq = { ...freshEq, [roomId]: [...existingRoomItems, newEqItem] };
      equipmentRef.current = nextEq;
      setEquipment(nextEq);
      setStored(chKeys.EQ, nextEq);
      if (isMaster) setStored(STORAGE_KEYS.EQ, nextEq);
      await persistClearedFlags({ equipmentCleared: false }, channelId).catch(() => {});
      await saveBatchWardUpdatesToFirebase(channelId, {
        equipmentToSave: [newEqItem],
        wardPatch: {
          lists: freshLists,
          globalChecks: freshGlobal,
          emergencyWeekDates,
          deletedItemIds: nextTombstones,
          equipmentCleared: false,
        },
      });
      reRenderData();
      void logAuditEvent({
        action: 'AURA_ACTION',
        targetCollection: 'equipment',
        targetId: newEqItem.id || channelId,
        itemName: cleanName,
        category: `ครุภัณฑ์ (${roomId.toUpperCase()})`,
        newValue: `จำนวน ${newEqItem.qty}, สถานะ ${newEqItem.status}`,
        details: { channelId, roomId, source: 'AuraAssistant' },
        currentUser,
      });
      return { success: true, addedLabel: `${cleanName} (${roomId.toUpperCase()})`, categoryLabel: 'ครุภัณฑ์ห้องผ่าตัด', snapshot };
    },
    [
      activeChannelId,
      canEditStructure,
      createAuraSnapshot,
      currentUser,
      emergencyWeekDates,
      fetchFreshWardSnapshotFromFirestore,
      reRenderData,
      setDrugs,
      setEquipment,
      setGlobalChecks,
      setLists,
    ]
  );

  // ⚡ Complete Smart Auto-Fill & Expiry + Min-Stock Verification Engine
  const handleAutoFillChecks = useCallback(
    async (arg: {
      items: any[];
      targetCategory?: 'bag' | 'cart' | 'ambulance' | 'drug';
      week?: number;
      onlyDiffs?: boolean;
      syncSheets?: boolean;
    }) => {
      const targetCat =
        arg.targetCategory ||
        (currentView === 'cart_check'
          ? 'cart'
          : currentView === 'ambulance_check'
          ? 'ambulance'
          : 'bag');
      const week = arg.week || 1;
      const onlyDiffs = arg.onlyDiffs ?? false;
      const items = arg.items || [];

      const today = new Date();
      today.setHours(0, 0, 0, 0);

      let updatedCount = 0;
      let normalCount = 0;
      let abnormalCount = 0;
      let expiredCount = 0;
      let lowStockCount = 0;

      const nextGlobal = { ...globalChecks };
      const actualCat: 'bag' | 'cart' | 'ambulance' =
        targetCat === 'cart' ? 'cart' : targetCat === 'ambulance' ? 'ambulance' : 'bag';
      const currentCatChecks = { ...(nextGlobal[actualCat] || {}) };
      const groups = (lists as any)[actualCat]?.groups || {};

      const existingListMap: Array<{ key: string; item: EquipmentItem }> = [];
      Object.entries(groups).forEach(([groupName, groupItems]) => {
        ((groupItems || []) as EquipmentItem[]).forEach((it, idx) => {
          existingListMap.push({
            key: it.id || `${actualCat}_${groupName}_${idx}`,
            item: it,
          });
        });
      });

      const abnormalNotes: string[] = [];

      items.forEach((parsed) => {
        const pName = (parsed.name || parsed.itemName || '').trim();
        if (!pName) return;

        const expCandidate = parsed.exp || parsed.expDate || parsed.expiryDate || '';
        let isExpired = parsed.status === 'EXPIRED' || parsed.status === 'expired';
        if (expCandidate && expCandidate !== '-') {
          const expObj = parseExpDateObj(String(expCandidate));
          if (expObj && expObj.getTime() < today.getTime()) {
            isExpired = true;
          }
        }

        const expectedNum = parseFloat(String(parsed.expected ?? parsed.minStock ?? ''));
        const actualNum = parseFloat(String(parsed.actual ?? parsed.quantity ?? parsed.remaining ?? ''));
        const isLowQty =
          !isNaN(expectedNum) && !isNaN(actualNum) && expectedNum > 0 && actualNum < expectedNum;

        const statusRaw = String(parsed.status || '').trim();
        const isDefect =
          isExpired ||
          isLowQty ||
          statusRaw === 'INCOMPLETE' ||
          statusRaw === 'EXPIRED' ||
          statusRaw === 'damaged' ||
          statusRaw === 'low' ||
          statusRaw.includes('ผิด') ||
          statusRaw.includes('ไม่ปกติ') ||
          Boolean(parsed.issue && String(parsed.issue).trim() !== '');

        if (isExpired) expiredCount++;
        if (isLowQty) lowStockCount++;

        if (isDefect) {
          abnormalCount++;
          const reasons: string[] = [];
          if (isExpired) reasons.push(`หมดอายุ (${expCandidate || '-'})`);
          if (isLowQty) reasons.push(`ไม่ครบ (${actualNum}/${expectedNum})`);
          if (parsed.issue && String(parsed.issue).trim()) reasons.push(String(parsed.issue).trim());
          abnormalNotes.push(`${pName}: ${reasons.join(', ') || 'ผิดปกติ'}`);
        } else {
          normalCount++;
        }

        if (onlyDiffs && !isDefect) {
          return;
        }

        const match = existingListMap.find((e) =>
          matchMedicalItemName(pName.toLowerCase(), e.item.name || '', e.item.spec || '')
        );

        if (match) {
          const existing = currentCatChecks[match.key] || { result: '', weekVals: {} };
          const nextWeekVals = { ...(existing.weekVals || {}) };
          const valToSet = isDefect
            ? String(parsed.actual ?? parsed.quantity ?? '0')
            : getRealTargetCheckValue(match.item);

          nextWeekVals[week] = valToSet;
          const noteText =
            parsed.issue ||
            (isExpired ? `หมดอายุ: ${expCandidate}` : isLowQty ? `จำนวนไม่ครบ (${actualNum}/${expectedNum})` : '') ||
            (expCandidate && expCandidate !== '-' ? `EXP: ${expCandidate}` : existing.note);

          currentCatChecks[match.key] = {
            ...existing,
            result: isDefect ? 'ผิดปกติ' : 'ปกติ',
            weekVals: nextWeekVals,
            note: noteText,
            exp: expCandidate && expCandidate !== '-' ? expCandidate : existing.exp,
          };
          updatedCount++;
        }
      });

      // Also scan global drugs inventory for expiry & minStock alerts for comprehensive Aura summary
      let drugExpiredOrNear = 0;
      let drugLowStock = 0;
      (drugs || []).forEach((d) => {
        const dExp = d.expDate || d.exp;
        if (dExp && dExp !== '-') {
          const dObj = parseExpDateObj(dExp);
          if (dObj && dObj.getTime() < today.getTime()) {
            drugExpiredOrNear++;
          }
        }
        const rem = Number(d.remaining ?? d.totalQty ?? 0);
        const min = Number(d.minStock ?? 0);
        if (min > 0 && rem <= min) {
          drugLowStock++;
        }
      });

      nextGlobal[actualCat] = currentCatChecks;
      setGlobalChecks(nextGlobal);
      setStored(getChannelChecksKey(activeChannelId), nextGlobal);

      const now = new Date();
      const catTitle =
        actualCat === 'bag'
          ? 'ตรวจเช็กกระเป๋าฉุกเฉิน (Auto-Fill)'
          : actualCat === 'ambulance'
          ? 'ตรวจเช็กรถพยาบาลฉุกเฉิน (Auto-Fill)'
          : 'ตรวจเช็กรถฉุกเฉิน (Auto-Fill)';
      const targetItemsList =
        actualCat === 'bag'
          ? formattedBagItems
          : actualCat === 'ambulance'
          ? formattedAmbulanceItems
          : formattedCartItems;
      const newRecord: InspectionHistoryRecord = {
        id: `${actualCat}_autofill_${Date.now()}`,
        timestamp: new Date().toLocaleString('th-TH'),
        date: now.toISOString().split('T')[0],
        type: actualCat,
        title: `${catTitle} สัปดาห์ที่ ${week}`,
        who: currentUser?.name || 'น้องออร่า (Aura Auto-Fill)',
        rows: targetItemsList.map((it: any) => ({
          ...it,
          val:
            currentCatChecks[it.itemKey || it.id || '']?.weekVals?.[week] ||
            getRealTargetCheckValue(it as any),
          res: currentCatChecks[it.itemKey || it.id || '']?.result || 'ปกติ',
          weekVals: currentCatChecks[it.itemKey || it.id || '']?.weekVals || {},
        })),
        weekDates: emergencyWeekDates[actualCat] || {},
      };

      setHistoryRecords((prev) => [newRecord, ...prev].slice(0, 50));
      saveInspectionToFirebase(newRecord, resolveWardId(activeChannelId)).catch((e) =>
        console.warn('Firebase save error:', e)
      );

      if (arg.syncSheets !== false && apiUrl && apiUrl.trim()) {
        try {
          const sheetPrefix =
            actualCat === 'bag' ? 'กระเป๋า' : actualCat === 'ambulance' ? 'รถพยาบาล' : 'รถ';
          const isoDate = now.toISOString().split('T')[0];
          const uniqueSheet = `${sheetPrefix}_สัปดาห์${week}_${isoDate}`;
          await sendInspectionToGas(apiUrl, {
            reportKey: buildReportSyncKey({
              type: actualCat,
              date: isoDate,
              week,
            }),
            type: actualCat,
            sheet: sheetPrefix,
            sheetName: uniqueSheet,
            title: catTitle,
            location: activeChannel?.name || 'ห้องผ่าตัด OR',
            date: isoDate,
            week,
            who: currentUser?.name || 'น้องออร่า (Aura Auto-Fill)',
            user: currentUser?.username || 'aura',
            rows: targetItemsList.map((it: any, idx: number) => ({
              no: String(idx + 1),
              name: it.name,
              val: currentCatChecks[it.itemKey || it.id || '']?.weekVals?.[week] || it.unitText || '1',
              res: currentCatChecks[it.itemKey || it.id || '']?.result || 'ปกติ',
              exp: currentCatChecks[it.itemKey || it.id || '']?.exp || it.exp || '-',
              note: currentCatChecks[it.itemKey || it.id || '']?.note || '-',
            })),
          });
        } catch (gasErr) {
          console.warn('Google Sheets sync warning:', gasErr);
        }
      }

      logAuditEvent({
        action: 'เช็คของ',
        targetCollection: targetCat,
        targetId: 'aura_autofill',
        details: {
          message: `Aura Auto-Fill อัปเดต ${updatedCount} รายการ (ปกติ ${normalCount} / ผิดปกติ ${abnormalCount})`,
          updatedCount,
          normalCount,
          abnormalCount,
          onlyDiffs,
        },
        currentUser,
      });

      const summaryLines = [
        `✅ บันทึกข้อมูลตารางลงระบบและ Cloud เรียบร้อยแล้วค่ะ (อัปเดต ${updatedCount} จุด)`,
        `• รายการปกติ: ${normalCount} รายการ`,
        `• รายการผิดปกติ/ต้องแก้ไข: ${abnormalCount} รายการ${expiredCount > 0 || lowStockCount > 0 ? ` (หมดอายุ ${expiredCount}, จำนวนต่ำกว่าเกณฑ์ ${lowStockCount})` : ''}`,
      ];
      if (abnormalNotes.length > 0) {
        summaryLines.push(`⚠️ จุดที่พบปัญหา:\n  - ${abnormalNotes.slice(0, 6).join('\n  - ')}`);
      }
      if (drugExpiredOrNear > 0 || drugLowStock > 0) {
        summaryLines.push(
          `💊 หมายเหตุคลังยารวม: พบยาหมดอายุ ${drugExpiredOrNear} รายการ, ต่ำกว่า Min Stock ${drugLowStock} รายการ`
        );
      }

      return {
        updatedCount,
        normalCount,
        abnormalCount,
        expiredCount,
        lowStockCount,
        targetCat,
        week,
        summaryText: summaryLines.join('\n'),
      };
    },
    [
      activeChannel?.name,
      activeChannelId,
      apiUrl,
      currentUser,
      currentView,
      drugs,
      emergencyWeekDates,
      formattedAmbulanceItems,
      formattedBagItems,
      formattedCartItems,
      globalChecks,
      lists,
      setGlobalChecks,
      setHistoryRecords,
    ]
  );

  const handleRestockRequest = useCallback(
    async (arg: { items: any[]; targetCategory?: string; notes?: string }) => {
      const items = arg.items || [];
      if (items.length === 0) return { success: false, count: 0 };

      const now = new Date();
      const restockRecord = {
        id: `REQ-${Date.now()}`,
        createdAt: now.toISOString(),
        dateFormatted: now.toLocaleString('th-TH'),
        requester: currentUser?.name || 'พยาบาลวิสัญญีประจำวอร์ด',
        category: arg.targetCategory || 'emergency',
        notes: arg.notes || 'ขอเบิกด่วนผ่านระบบ น้องออร่า Auto-Restock',
        items: items.map((it, idx) => ({
          no: idx + 1,
          name: it.name || it.itemName,
          neededQty: it.expected ? Math.max(1, (parseInt(it.expected) || 1) - (parseInt(it.actual) || 0)) : 1,
          unit: 'ชิ้น/หลอด',
          reason: it.issue || (it.status === 'EXPIRED' ? 'ยาหมดอายุ' : 'ของขาด/ชำรุด'),
        })),
      };

      await saveRestockRequisitionToFirebase({
        id: restockRecord.id,
        channelId: resolveWardId(activeChannelId),
        targetCategory: restockRecord.category,
        requestedBy: restockRecord.requester,
        status: 'pending',
        notes: restockRecord.notes,
        items: restockRecord.items,
        createdAt: restockRecord.createdAt,
      }).catch(() => {});

      if (apiUrl && apiUrl.trim()) {
        try {
          const isoDate = now.toISOString().split('T')[0];
          await sendInspectionToGas(apiUrl, {
            reportKey: buildReportSyncKey({
              type: 'restock',
              date: isoDate,
              location: restockRecord.id,
            }),
            type: 'restock',
            sheet: 'ใบเบิกยาและเวชภัณฑ์',
            sheetName: `เบิกด่วน_${isoDate}`,
            title: `ใบขอเบิกเวชภัณฑ์ฉุกเฉิน (${restockRecord.id})`,
            location: activeChannel?.name || 'ห้องผ่าตัด OR',
            date: isoDate,
            who: currentUser?.name || 'น้องออร่า (One-Click Restock)',
            user: currentUser?.username || 'nurse',
            rows: restockRecord.items.map((it) => ({
              no: String(it.no),
              name: it.name,
              qty: String(it.neededQty),
              unit: it.unit,
              reason: it.reason,
            })),
          });
        } catch (err) {
          console.warn('GAS restock send error:', err);
        }
      }

      logAuditEvent({
        action: 'เบิกยา',
        targetCollection: 'restock',
        targetId: restockRecord.id,
        details: {
          message: `สร้างใบขอเบิกเวชภัณฑ์ ${items.length} รายการผ่าน One-Click Restock`,
          requisitionId: restockRecord.id,
          itemCount: items.length,
          channelId: resolveWardId(activeChannelId),
        },
        currentUser,
      });

      return { success: true, count: items.length, requisitionId: restockRecord.id };
    },
    [activeChannel?.name, activeChannelId, apiUrl, currentUser]
  );

  const handleAttachEquipmentPhotos = useCallback(
    async (arg: {
      mappings: Array<{
        imageIndex: number;
        equipmentId: string;
        detectedNumber?: string;
        equipmentName?: string;
      }>;
      attachments: Array<{ index: number; dataUrl: string; fileName?: string }>;
    }): Promise<{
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
    }> => {
      const channelId = resolveWardId(activeChannelId);
      const isMaster = isDefaultWard(channelId);
      const chKeys = getChannelStorageKeys(channelId);

      const attByIndex = new Map<number, { index: number; dataUrl: string; fileName?: string }>();
      (arg.attachments || []).forEach((att) => {
        attByIndex.set(Number(att.index), att);
      });

      const nextEq: Record<string, EquipmentItem[]> = {};
      Object.entries(equipmentRef.current || {}).forEach(([roomId, items]) => {
        nextEq[roomId] = [...(items || [])];
      });

      const updatedItems: Array<{
        roomId: string;
        equipmentId: string;
        equipmentName: string;
        detectedNumber: string;
        imageIndex: number;
      }> = [];
      const failedItems: Array<{
        imageIndex: number;
        detectedNumber?: string;
        equipmentName?: string;
        reason: string;
      }> = [];
      const itemsToSync = new Map<string, EquipmentItem>();

      for (const mapping of arg.mappings || []) {
        const idxNum = Number(mapping.imageIndex);
        const att = attByIndex.get(idxNum) || (arg.attachments || [])[idxNum];
        if (!att || !att.dataUrl) {
          failedItems.push({
            imageIndex: idxNum,
            detectedNumber: mapping.detectedNumber,
            equipmentName: mapping.equipmentName,
            reason: 'ไม่พบข้อมูลไฟล์รูปภาพที่จับคู่',
          });
          continue;
        }

        const targetEqId = String(mapping.equipmentId || '').trim();
        const targetNum = String((mapping as any).orderNumber || mapping.detectedNumber || '').trim();
        const targetName = String(mapping.equipmentName || '').trim().toLowerCase();
        const targetNumInt = parseInt(targetNum, 10);

        let foundRoomId = '';
        let foundIndex = -1;

        // Pass 1: Match by exact equipmentId or fallback `${roomId}_${idx}`
        if (targetEqId) {
          for (const [roomId, roomList] of Object.entries(nextEq)) {
            const idx = roomList.findIndex(
              (it, i) => String(it.id || '') === targetEqId || `${roomId}_${i}` === targetEqId
            );
            if (idx !== -1) {
              foundRoomId = roomId;
              foundIndex = idx;
              break;
            }
          }
        }

        // Pass 2: Fallback match by equipment sequence orderNumber / no / code / sap (with numeric tolerance)
        if (foundIndex === -1 && targetNum) {
          for (const [roomId, roomList] of Object.entries(nextEq)) {
            const idx = roomList.findIndex((it) => {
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
                const itNoInt = parseInt(itNo, 10);
                const itOrderInt = parseInt(itOrder, 10);
                if (itNoInt === targetNumInt || itOrderInt === targetNumInt) {
                  return true;
                }
              }
              return false;
            });
            if (idx !== -1) {
              foundRoomId = roomId;
              foundIndex = idx;
              break;
            }
          }
        }

        // Pass 3: Fallback match by exact equipment name
        if (foundIndex === -1 && targetName) {
          for (const [roomId, roomList] of Object.entries(nextEq)) {
            const idx = roomList.findIndex(
              (it) => String(it.name || '').trim().toLowerCase() === targetName
            );
            if (idx !== -1) {
              foundRoomId = roomId;
              foundIndex = idx;
              break;
            }
          }
        }

        if (foundIndex === -1 || !foundRoomId) {
          failedItems.push({
            imageIndex: idxNum,
            detectedNumber: mapping.detectedNumber,
            equipmentName: mapping.equipmentName,
            reason: `ไม่พบครุภัณฑ์รหัส/เลขที่ ${targetNum || targetEqId || '-'} ในระบบ`,
          });
          continue;
        }

        const existingItem = nextEq[foundRoomId][foundIndex];
        const resolvedId = existingItem.id || `${foundRoomId}_${foundIndex}`;
        const optimizedImgUrl = await uploadOptimizedImageToFirebaseStorage(att.dataUrl, {
          wardId: channelId,
          folder: 'equipment',
          itemId: resolvedId,
        });
        const updatedItem: EquipmentItem = {
          ...existingItem,
          id: resolvedId,
          roomId: foundRoomId,
          type: existingItem.type || 'room',
          img: optimizedImgUrl || att.dataUrl,
        };

        nextEq[foundRoomId][foundIndex] = updatedItem;
        itemsToSync.set(`${foundRoomId}:${resolvedId}`, updatedItem);
        updatedItems.push({
          roomId: foundRoomId,
          equipmentId: resolvedId,
          equipmentName: existingItem.name || mapping.equipmentName || resolvedId,
          detectedNumber: targetNum || String(existingItem.no || existingItem.code || '-'),
          imageIndex: idxNum,
        });
      }

      if (itemsToSync.size > 0) {
        equipmentRef.current = nextEq;
        setEquipment(nextEq);
        setStored(chKeys.EQ, nextEq);
        if (isMaster) setStored(STORAGE_KEYS.EQ, nextEq);

        await Promise.all(
          Array.from(itemsToSync.values()).map((item) =>
            saveChannelEquipmentItemToFirebase(channelId, item).catch((err) =>
              console.warn('Firebase equipment photo sync warning:', err)
            )
          )
        );

        logAuditEvent({
          action: 'ATTACH_EQUIPMENT_PHOTOS',
          targetCollection: 'equipment',
          targetId: channelId,
          details: {
            channelId,
            count: updatedItems.length,
            items: updatedItems.map((u) => `${u.detectedNumber}: ${u.equipmentName} (${u.roomId})`),
            source: 'AuraAssistant',
          },
          currentUser,
        });
      }

      return { updatedItems, failedItems };
    },
    [activeChannelId, currentUser, equipment, setEquipment]
  );

  const handleBulkImportEquipment = useCallback(
    async (
      rawItems: BulkEquipmentImportRow[]
    ): Promise<{
      importedCount: number;
      minOrder: string;
      maxOrder: string;
      markedItems: BulkEquipmentImportRow[];
      roomCounts: Record<string, number>;
    }> => {
      const channelId = resolveWardId(activeChannelId);
      const isMaster = isDefaultWard(channelId);
      const chKeys = getChannelStorageKeys(channelId);

      const validRows = (rawItems || []).filter(
        (it) => it && typeof it === 'object' && String(it.name || '').trim().length > 0
      );

      // Sort 100% by numeric orderNumber without dropping any row
      const sortedRows = [...validRows].sort((a, b) => {
        const na = parseInt(String(a.orderNumber || '').replace(/\D/g, ''), 10);
        const nb = parseInt(String(b.orderNumber || '').replace(/\D/g, ''), 10);
        return (isNaN(na) ? 999999 : na) - (isNaN(nb) ? 999999 : nb);
      });

      const nextEq: Record<string, EquipmentItem[]> = {};
      Object.entries(equipmentRef.current || {}).forEach(([rId, list]) => {
        nextEq[rId] = [...(list || [])];
      });

      const nextGlobal = { ...(globalChecksRef.current || {}) };
      const usedIds = new Set<string>();
      const importedEquipmentList: EquipmentItem[] = [];
      const markedItems: BulkEquipmentImportRow[] = [];
      const roomCounts: Record<string, number> = {};

      sortedRows.forEach((row, idx) => {
        const orderStr = String(row.seq ?? row.orderNumber ?? '').trim() || String(idx + 1);
        const numericOrder = parseInt(orderStr.replace(/\D/g, ''), 10);
        const baseId = !isNaN(numericOrder)
          ? `eq_reg_${String(numericOrder).padStart(4, '0')}`
          : `eq_reg_row_${idx + 1}`;
        let itemId = baseId;
        let dupSuffix = 1;
        while (usedIds.has(itemId)) {
          itemId = `${baseId}_d${dupSuffix++}`;
        }
        usedIds.add(itemId);

        const assetCodeVal = String(row.asset_number ?? row.assetCode ?? '').trim().slice(0, 150);
        const sapCodeVal = String(row.sap_code ?? row.sapCode ?? '').trim().slice(0, 150);
        const brandModelVal = String(row.brand_model ?? row.brandModel ?? '').trim().slice(0, 1000);
        const sourceVal = String(row.source_budget ?? row.source ?? '').trim().slice(0, 150);
        const acquiredDateVal = String(row.acquired_date ?? row.date ?? '').trim().slice(0, 100);
        const qtyVal = String(row.quantity ?? row.qty ?? '1').trim().slice(0, 50) || '1';
        const noteStr = String(row.handwritten_note ?? row.note ?? '').trim().slice(0, 950);
        const rawLocationOfficial = String(row.location_official ?? row.location ?? '').trim();

        const roomId = resolveRoomIdFromLocation(rawLocationOfficial, row.status, noteStr);
        const cleanPrice =
          row.price !== undefined && row.price !== null
            ? String(row.price).replace(/,/g, '').trim().slice(0, 50)
            : '';
        const rawStatusStr = String(row.status || 'ปกติ').trim() || 'ปกติ';
        const locationStr = (rawLocationOfficial || roomId.toUpperCase()).slice(0, 200);
        const locWithoutWorkingRoom = locationStr.replace(/ห้องทำงาน/g, '');
        let statusStr = rawStatusStr;
        if (/ส่งคืน/.test(`${rawStatusStr} ${noteStr} ${locationStr}`)) {
          statusStr = 'ส่งคืน';
        } else if (
          /ชำรุด/.test(`${rawStatusStr} ${noteStr} ${locationStr}`) ||
          /ไม่ทำงาน/.test(`${rawStatusStr} ${noteStr} ${locWithoutWorkingRoom}`)
        ) {
          statusStr = 'ชำรุด';
        } else if (/เก็บสำรอง|เราเก็บไว้|เราเบิกชื่อ/.test(`${rawStatusStr} ${noteStr} ${locationStr}`)) {
          statusStr = 'เก็บสำรอง';
        } else if (/ให้ยืม/.test(`${rawStatusStr} ${noteStr} ${locationStr}`)) {
          statusStr = 'ให้ยืม';
        }
        const isMarked = Boolean(row.is_marked_x ?? row.isMarked ?? Boolean(noteStr));

        const newItem: EquipmentItem = {
          id: itemId,
          no: orderStr,
          orderNumber: orderStr,
          code: assetCodeVal,
          assetCode: assetCodeVal,
          sap: sapCodeVal,
          sapCode: sapCodeVal,
          name: String(row.name || '').trim().slice(0, 300),
          spec: brandModelVal,
          brandModel: brandModelVal.slice(0, 500),
          source: sourceVal,
          date: acquiredDateVal,
          qty: qtyVal,
          price: cleanPrice,
          location: locationStr,
          roomId,
          type: 'room',
          status: statusStr,
          note: noteStr,
          isMarked,
        };

        // Remove any previous copy of itemId from all rooms before inserting cleanly
        Object.keys(nextEq).forEach((rKey) => {
          nextEq[rKey] = (nextEq[rKey] || []).filter((existing) => existing.id !== itemId);
        });
        if (!nextEq[roomId]) nextEq[roomId] = [];
        nextEq[roomId].push(newItem);

        // Update globalChecks status
        const isDefective =
          statusStr.includes('ชำรุด') ||
          statusStr.includes('ไม่ทำงาน') ||
          statusStr.includes('ผิด');
        const isReturned = statusStr.includes('ส่งคืน');
        const roomChecks = { ...(nextGlobal[roomId] || {}) };
        roomChecks[itemId] = {
          ...(roomChecks[itemId] || { weekVals: {} }),
          result: isDefective ? 'ผิดปกติ' : isReturned ? '' : 'ปกติ',
          note: noteStr || (isReturned ? 'ส่งคืน' : ''),
        };
        nextGlobal[roomId] = roomChecks;

        importedEquipmentList.push(newItem);
        roomCounts[roomId] = (roomCounts[roomId] || 0) + 1;

        if (isMarked) {
          markedItems.push({
            ...row,
            orderNumber: orderStr,
            location: locationStr,
            status: statusStr,
            note: noteStr,
            isMarked: true,
          });
        }
      });

      // Keep every room list cleanly sorted by numeric orderNumber
      Object.keys(nextEq).forEach((rKey) => {
        nextEq[rKey] = [...nextEq[rKey]].sort((a, b) => {
          const na = parseInt(String(a.orderNumber || a.no || '').replace(/\D/g, ''), 10);
          const nb = parseInt(String(b.orderNumber || b.no || '').replace(/\D/g, ''), 10);
          return (isNaN(na) ? 999999 : na) - (isNaN(nb) ? 999999 : nb);
        });
      });

      if (importedEquipmentList.length > 0) {
        equipmentRef.current = nextEq;
        setEquipment(nextEq);
        setStored(chKeys.EQ, nextEq);
        if (isMaster) setStored(STORAGE_KEYS.EQ, nextEq);

        globalChecksRef.current = nextGlobal;
        setGlobalChecks(nextGlobal);
        setStored(getChannelChecksKey(channelId), nextGlobal);

        await persistClearedFlags({ equipmentCleared: false }, channelId).catch(() => {});
        await saveChannelBatchEquipmentToFirebase(channelId, importedEquipmentList).catch((err) =>
          console.warn('Firebase bulk equipment import error:', err)
        );
        await saveChannelDataToFirebase(channelId, {
          lists,
          globalChecks: nextGlobal,
          emergencyWeekDates,
        }).catch(() => {});

        logAuditEvent({
          action: 'ADD_EQUIPMENT',
          targetCollection: 'equipment',
          targetId: channelId,
          details: {
            channelId,
            importedCount: importedEquipmentList.length,
            markedCount: markedItems.length,
            firstOrder: sortedRows[0]?.orderNumber || '',
            lastOrder: sortedRows[sortedRows.length - 1]?.orderNumber || '',
            source: 'AuraAssistant_BulkImport',
          },
          currentUser,
        });
      }

      const firstOrder = sortedRows[0]?.orderNumber ? String(sortedRows[0].orderNumber).trim() : '1';
      const lastOrder =
        sortedRows[sortedRows.length - 1]?.orderNumber
          ? String(sortedRows[sortedRows.length - 1].orderNumber).trim()
          : String(sortedRows.length);

      return {
        importedCount: importedEquipmentList.length,
        minOrder: firstOrder,
        maxOrder: lastOrder,
        markedItems,
        roomCounts,
      };
    },
    [
      activeChannelId,
      currentUser,
      emergencyWeekDates,
      equipment,
      globalChecks,
      lists,
      setEquipment,
      setGlobalChecks,
    ]
  );

  // 🧹 Remove Duplicate Items cleanly across categories with Undo Snapshot + Trash Backup
  const handleAuraDeduplicate = useCallback(
    async (
      targetCategory?: string
    ): Promise<{
      success: boolean;
      removedCount: number;
      removedLabels: string[];
      snapshot: AuraDataSnapshot;
      error?: string;
    }> => {
      const channelId = resolveWardId(activeChannelId);
      const isMaster = isDefaultWard(channelId);
      const chKeys = getChannelStorageKeys(channelId);
      const snapshot = createAuraSnapshot(`ก่อนลบรายการซ้ำ (${targetCategory || 'all'})`);
      if (!canDelete) {
        return {
          success: false,
          removedCount: 0,
          removedLabels: [],
          snapshot,
          error: 'ผู้ดูแลระบบล็อกสิทธิ์การลบรายการไว้',
        };
      }

      const catLower = String(targetCategory || 'all').toLowerCase();
      const checkAll = !catLower || catLower === 'all';
      const includeDrugs = checkAll || /drug|ยา/.test(catLower);
      const includeBag = checkAll || /bag|เป๋า/.test(catLower);
      const includeCart = checkAll || /cart|รถฉุกเฉิน/.test(catLower);
      const includeAmb = checkAll || /amb|พยาบาล/.test(catLower);
      const includeRoom = checkAll || /eq|room|ครุ/.test(catLower);

      const removedLabels: string[] = [];
      const firebaseDeletes: Promise<any>[] = [];
      const tombstoneTokens: string[] = [];

      // 1. Drugs deduplication
      if (includeDrugs) {
        const seenDrugs = new Map<string, DrugItem>();
        const keptDrugs: DrugItem[] = [];
        const removedDrugs: DrugItem[] = [];
        drugs.forEach((d) => {
          const key = `${sanitizeItemName(d.name).toLowerCase()}__${String(d.category || 'monthly')}`;
          const existing = seenDrugs.get(key);
          if (!existing) {
            seenDrugs.set(key, d);
            keptDrugs.push(d);
          } else {
            // Keep one with image or higher stock, drop duplicate
            const dScore = (d.img ? 10 : 0) + Number(d.remaining || 0);
            const eScore = (existing.img ? 10 : 0) + Number(existing.remaining || 0);
            if (dScore > eScore) {
              const idx = keptDrugs.indexOf(existing);
              if (idx !== -1) keptDrugs[idx] = d;
              seenDrugs.set(key, d);
              removedDrugs.push(existing);
              removedLabels.push(`ยา: ${existing.name}`);
            } else {
              removedDrugs.push(d);
              removedLabels.push(`ยา: ${d.name}`);
            }
          }
        });
        if (removedDrugs.length > 0) {
          setDrugs(keptDrugs);
          setStored(chKeys.DRUGS, keptDrugs);
          if (isMaster) setStored(STORAGE_KEYS.DRUGS, keptDrugs);
          removedDrugs.forEach((rd) => {
            tombstoneTokens.push(...makeItemTombstoneTokens('drug', rd as any, rd.id));
            firebaseDeletes.push(deleteChannelDrugItemInFirebase(channelId, rd.id).catch(() => false));
          });
        }
      }

      // 2. Emergency Lists (bag, cart, ambulance) deduplication
      const nextLists = { ...lists };
      let listsChanged = false;
      (['bag', 'cart', 'ambulance'] as const).forEach((cat) => {
        if ((cat === 'bag' && !includeBag) || (cat === 'cart' && !includeCart) || (cat === 'ambulance' && !includeAmb)) {
          return;
        }
        const cfg = nextLists[cat];
        if (!cfg?.groups) return;
        const nextGroups: Record<string, EquipmentItem[]> = {};
        let catChanged = false;
        Object.entries(cfg.groups).forEach(([gName, gItems]) => {
          const seen = new Map<string, EquipmentItem>();
          const kept: EquipmentItem[] = [];
          (gItems || []).forEach((it) => {
            const key = `${sanitizeItemName(it.name).toLowerCase()}__${String(it.spec || '').trim().toLowerCase()}`;
            const existing = seen.get(key);
            if (!existing) {
              seen.set(key, it);
              kept.push(it);
            } else {
              const scoreIt = (it.img ? 10 : 0) + (it.exp && it.exp !== '-' ? 2 : 0);
              const scoreEx = (existing.img ? 10 : 0) + (existing.exp && existing.exp !== '-' ? 2 : 0);
              if (scoreIt > scoreEx) {
                const idx = kept.indexOf(existing);
                if (idx !== -1) kept[idx] = it;
                seen.set(key, it);
                tombstoneTokens.push(...makeItemTombstoneTokens(cat, existing, existing.id));
                if (existing.id) {
                  firebaseDeletes.push(deleteChannelEquipmentItemInFirebase(channelId, existing.id).catch(() => false));
                }
                removedLabels.push(`${cat === 'bag' ? 'กระเป๋า' : cat === 'ambulance' ? 'รถพยาบาล' : 'รถฉุกเฉิน'}: ${existing.name}`);
              } else {
                tombstoneTokens.push(...makeItemTombstoneTokens(cat, it, it.id));
                if (it.id) {
                  firebaseDeletes.push(deleteChannelEquipmentItemInFirebase(channelId, it.id).catch(() => false));
                }
                removedLabels.push(`${cat === 'bag' ? 'กระเป๋า' : cat === 'ambulance' ? 'รถพยาบาล' : 'รถฉุกเฉิน'}: ${it.name}`);
              }
              catChanged = true;
            }
          });
          nextGroups[gName] = kept;
        });
        if (catChanged) {
          nextLists[cat] = { ...cfg, groups: nextGroups };
          listsChanged = true;
        }
      });
      if (listsChanged) {
        setLists(nextLists);
        setStored(getChannelListsKey(channelId), nextLists);
        if (isMaster) setStored(STORAGE_KEYS.CUSTOM_LISTS, nextLists);
      }

      // 3. Equipment (OR rooms) deduplication
      if (includeRoom) {
        const nextEq: Record<string, EquipmentItem[]> = {};
        let eqChanged = false;
        Object.entries(equipmentRef.current || {}).forEach(([roomId, items]) => {
          const seen = new Map<string, EquipmentItem>();
          const kept: EquipmentItem[] = [];
          (items || []).forEach((it) => {
            const codeKey = String(it.code || it.assetCode || it.sap || it.sapCode || '').trim().toLowerCase();
            const key = codeKey
              ? `code:${codeKey}`
              : `${sanitizeItemName(it.name).toLowerCase()}__${String(it.spec || '').trim().toLowerCase()}`;
            const existing = seen.get(key);
            if (!existing) {
              seen.set(key, it);
              kept.push(it);
            } else {
              const scoreIt = (it.img ? 10 : 0) + (it.orderNumber || it.no ? 2 : 0);
              const scoreEx = (existing.img ? 10 : 0) + (existing.orderNumber || existing.no ? 2 : 0);
              if (scoreIt > scoreEx) {
                const idx = kept.indexOf(existing);
                if (idx !== -1) kept[idx] = it;
                seen.set(key, it);
                tombstoneTokens.push(...makeItemTombstoneTokens('room', existing, existing.id));
                if (existing.id) {
                  firebaseDeletes.push(deleteChannelEquipmentItemInFirebase(channelId, existing.id).catch(() => false));
                }
                removedLabels.push(`ครุภัณฑ์ (${roomId.toUpperCase()}): ${existing.name}`);
              } else {
                tombstoneTokens.push(...makeItemTombstoneTokens('room', it, it.id));
                if (it.id) {
                  firebaseDeletes.push(deleteChannelEquipmentItemInFirebase(channelId, it.id).catch(() => false));
                }
                removedLabels.push(`ครุภัณฑ์ (${roomId.toUpperCase()}): ${it.name}`);
              }
              eqChanged = true;
            }
          });
          nextEq[roomId] = kept;
        });
        if (eqChanged) {
          equipmentRef.current = nextEq;
          setEquipment(nextEq);
          setStored(chKeys.EQ, nextEq);
          if (isMaster) setStored(STORAGE_KEYS.EQ, nextEq);
        }
      }

      if (removedLabels.length > 0) {
        const persistedTombstones =
          tombstoneTokens.length > 0 ? addDeletedItemIds(channelId, tombstoneTokens) : getDeletedItemIds(channelId);
        const channelPayload = {
          lists: nextLists,
          globalChecks: globalChecksRef.current || globalChecks,
          emergencyWeekDates,
          deletedItemIds: persistedTombstones,
        };
        setStored(getChannelDbKey(channelId), channelPayload);
        await saveChannelDataToFirebase(channelId, channelPayload).catch(() => {});
        await Promise.all(firebaseDeletes);
        reRenderData();
        void logAuditEvent({
          action: 'AURA_ACTION',
          targetCollection: 'system',
          targetId: channelId,
          itemName: `ลบรายการซ้ำ (${removedLabels.length} รายการ)`,
          category: 'Deduplicate',
          newValue: removedLabels.slice(0, 8).join(', '),
          details: { channelId, count: removedLabels.length, source: 'AuraAssistant' },
          currentUser,
        });
      }

      return {
        success: true,
        removedCount: removedLabels.length,
        removedLabels,
        snapshot,
      };
    },
    [
      activeChannelId,
      canDelete,
      createAuraSnapshot,
      currentUser,
      drugs,
      emergencyWeekDates,
      globalChecks,
      lists,
      reRenderData,
      setDrugs,
      setEquipment,
      setLists,
    ]
  );

  // 🗑️ Remove Expired Items cleanly across Drugs & Emergency Checklists (moves to Trash + Undo Snapshot)
  const handleAuraRemoveExpired = useCallback(
    async (
      targetCategory?: string
    ): Promise<{
      success: boolean;
      removedCount: number;
      removedLabels: string[];
      snapshot: AuraDataSnapshot;
      error?: string;
    }> => {
      const channelId = resolveWardId(activeChannelId);
      const snapshot = createAuraSnapshot(`ก่อนลบรายการหมดอายุ (${targetCategory || 'all'})`);
      if (!canDelete) {
        return {
          success: false,
          removedCount: 0,
          removedLabels: [],
          snapshot,
          error: 'ผู้ดูแลระบบล็อกสิทธิ์การลบรายการไว้',
        };
      }

      const catLower = String(targetCategory || 'all').toLowerCase();
      const checkAll = !catLower || catLower === 'all';
      const includeDrugs = checkAll || /drug|ยา/.test(catLower);
      const includeBag = checkAll || /bag|เป๋า/.test(catLower);
      const includeCart = checkAll || /cart|รถฉุกเฉิน/.test(catLower);
      const includeAmb = checkAll || /amb|พยาบาล/.test(catLower);

      const targets: Array<{
        targetType: 'drug' | 'bag' | 'cart' | 'ambulance';
        itemId: string;
        name: string;
        groupName?: string;
      }> = [];

      if (includeDrugs) {
        drugs.forEach((d) => {
          const exp = d.expDate || d.exp;
          const diff = diffDaysFromBangkokToday(exp);
          if (diff !== null && diff < 0) {
            targets.push({ targetType: 'drug', itemId: d.id, name: d.name });
          }
        });
      }

      (['bag', 'cart', 'ambulance'] as const).forEach((cat) => {
        if ((cat === 'bag' && !includeBag) || (cat === 'cart' && !includeCart) || (cat === 'ambulance' && !includeAmb)) {
          return;
        }
        const groups = lists[cat]?.groups || {};
        Object.entries(groups).forEach(([gName, gItems]) => {
          (gItems || []).forEach((it, idx) => {
            const exp = it.exp;
            if (!exp || exp === '-') return;
            const diff = diffDaysFromBangkokToday(exp);
            if (diff !== null && diff < 0) {
              targets.push({
                targetType: cat,
                itemId: it.id || `${cat}_${gName}_${idx}`,
                name: it.name,
                groupName: gName,
              });
            }
          });
        });
      });

      if (targets.length === 0) {
        return { success: true, removedCount: 0, removedLabels: [], snapshot };
      }

      const delRes = await handleAuraDeleteSpecificItems(targets);
      return {
        success: delRes.success,
        removedCount: delRes.deletedCount,
        removedLabels: delRes.deletedLabels,
        snapshot: delRes.snapshot || snapshot,
      };
    },
    [activeChannelId, canDelete, createAuraSnapshot, drugs, handleAuraDeleteSpecificItems, lists]
  );

  // 📦 Direct Restock (adds qty to existing drug/item or creates a new item / restock requisition)
  const handleAuraRestockDirectItems = useCallback(
    async (arg: {
      targetCategory?: string;
      items: Array<{
        itemName: string;
        qty?: string | number;
        expDate?: string;
        lotNumber?: string;
        unit?: string;
      }>;
    }): Promise<{
      success: boolean;
      updatedLabels: string[];
      requisitionId?: string;
      snapshot: AuraDataSnapshot;
    }> => {
      const channelId = resolveWardId(activeChannelId);
      const isMaster = isDefaultWard(channelId);
      const chKeys = getChannelStorageKeys(channelId);
      const snapshot = createAuraSnapshot(`ก่อนเติมสต็อก (${arg.items.length} รายการ)`);
      const updatedLabels: string[] = [];

      const nextDrugs = [...drugs];
      const changedDrugs: DrugItem[] = [];
      const reqFallbackItems: Array<{ name: string; qty: number; reason: string }> = [];

      for (const reqItem of arg.items || []) {
        const queryName = String(reqItem.itemName || '').trim();
        if (!queryName) continue;
        const addQtyNum = Math.max(1, parseInt(String(reqItem.qty ?? '1').replace(/\D/g, ''), 10) || 1);
        const drugIdx = nextDrugs.findIndex((d) => matchMedicalItemName(d.name, queryName));
        if (drugIdx !== -1) {
          const existing = nextDrugs[drugIdx];
          const prevRem = Number(existing.remaining ?? 0);
          const nextRem = prevRem + addQtyNum;
          const nextExp =
            reqItem.expDate && reqItem.expDate !== '-'
              ? normalizeExpDateToIso(reqItem.expDate) || reqItem.expDate
              : existing.expDate || existing.exp || '-';
          const updatedDrug: DrugItem = {
            ...existing,
            remaining: nextRem,
            totalQty: Math.max(Number(existing.totalQty || 0), nextRem),
            receivedQty: addQtyNum,
            receivedDate: new Date().toISOString().split('T')[0],
            ...(nextExp ? { expDate: nextExp, exp: nextExp } : {}),
            ...(reqItem.lotNumber ? { lotNumber: reqItem.lotNumber } : {}),
          };
          nextDrugs[drugIdx] = updatedDrug;
          changedDrugs.push(updatedDrug);
          updatedLabels.push(`${updatedDrug.name} (+${addQtyNum} ➔ คงเหลือ ${nextRem} ${updatedDrug.unit || ''})`);
        } else {
          reqFallbackItems.push({
            name: queryName,
            qty: addQtyNum,
            reason: 'ขอเติมสต็อกผ่านน้องออร่า',
          });
        }
      }

      if (changedDrugs.length > 0) {
        setDrugs(nextDrugs);
        setStored(chKeys.DRUGS, nextDrugs);
        if (isMaster) setStored(STORAGE_KEYS.DRUGS, nextDrugs);
        await saveBatchWardUpdatesToFirebase(channelId, {
          drugsToSave: changedDrugs,
        }).catch(() => {});
        void logAuditEvent({
          action: 'AURA_ACTION',
          targetCollection: 'drugs',
          targetId: channelId,
          itemName: `เติมสต็อก ${changedDrugs.length} รายการ`,
          category: 'คลังยา & สารน้ำ',
          newValue: updatedLabels.join(', '),
          details: { channelId, source: 'AuraAssistant_Restock' },
          currentUser,
        });
      }

      let requisitionId: string | undefined;
      if (reqFallbackItems.length > 0) {
        const reqRes = await handleRestockRequest({
          items: reqFallbackItems,
          targetCategory: arg.targetCategory || 'drug',
          notes: `เติมสต็อกผ่านน้องออร่า (${activeChannel?.name || channelId})`,
        });
        requisitionId = reqRes.requisitionId;
        reqFallbackItems.forEach((it) => updatedLabels.push(`ออกใบเบิก: ${it.name} (${it.qty})`));
      }

      return {
        success: updatedLabels.length > 0,
        updatedLabels,
        requisitionId,
        snapshot,
      };
    },
    [activeChannel?.name, activeChannelId, createAuraSnapshot, currentUser, drugs, handleRestockRequest, setDrugs]
  );

  // ✅ Universal Check Manager (mark single/multi items normal/abnormal/untick, bulk pass W1-W5 or onlyUnchecked, or clear checks)
  const handleAuraManageChecks = useCallback(
    async (arg: {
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
    }): Promise<{
      success: boolean;
      updatedCount: number;
      summaryLines: string[];
      failedNames: string[];
      snapshot: AuraDataSnapshot;
    }> => {
      const channelId = resolveWardId(activeChannelId);
      const snapshot = createAuraSnapshot(`ก่อนปรับผลตรวจ (${arg.operation})`);
      const summaryLines: string[] = [];
      const failedNames: string[] = [];
      const wedInfo = getWednesdaysInfoForMonth(new Date());
      const wedIsoMap = getWednesdaysIsoDates(new Date());
      const resolvedWeeks =
        Array.isArray(arg.weeks) && arg.weeks.length > 0
          ? arg.weeks.map(Number).filter((w) => w >= 1 && w <= 5)
          : [Math.min(Math.max(1, Math.ceil(new Date().getDate() / 7)), Math.max(1, wedInfo.totalWednesdays))];

      const rawCats = (arg.categories || []).map((c) => String(c || '').toLowerCase());
      const wantAll = rawCats.length === 0 || rawCats.includes('all');
      const emergencyCats: ('bag' | 'cart' | 'ambulance')[] = [];
      if (wantAll || rawCats.some((c) => /bag|เป๋า/.test(c))) emergencyCats.push('bag');
      if (wantAll || rawCats.some((c) => /cart|รถฉุกเฉิน/.test(c))) emergencyCats.push('cart');
      if (wantAll || rawCats.some((c) => /amb|พยาบาล/.test(c))) emergencyCats.push('ambulance');
      const wantRoom = wantAll || rawCats.some((c) => /room|eq|ครุ|^or/.test(c));
      const onlyUnchecked = Boolean(arg.onlyUnchecked);

      if (arg.operation === 'bulk_pass') {
        let totalUpdated = 0;
        if (emergencyCats.length > 0) {
          const res = await handleAuraBulkAutoCheck({
            categories: emergencyCats,
            weeks: resolvedWeeks,
            onlyUnchecked,
          });
          totalUpdated += res.totalItemsChecked;
          summaryLines.push(
            `• ${emergencyCats.map((c) => (c === 'bag' ? 'กระเป๋าฉุกเฉิน' : c === 'ambulance' ? 'รถพยาบาลฉุกเฉิน' : 'รถฉุกเฉิน')).join(', ')}: ติ๊กผ่าน${onlyUnchecked ? 'รายการที่ยังไม่ตรวจ' : ''} ${res.totalItemsChecked} รายการ (W${resolvedWeeks.join(', W')})`
          );
        }
        if (wantRoom) {
          const nextGlobal = { ...(globalChecksRef.current || globalChecks) };
          let roomCount = 0;
          Object.entries(equipmentRef.current || {}).forEach(([roomId, eqItems]) => {
            const roomChecks = { ...(nextGlobal[roomId] || {}) };
            (eqItems || []).forEach((it, idx) => {
              const key = it.id || `${roomId}_${idx}`;
              const existingResult = String(roomChecks[key]?.result || '').trim();
              if (onlyUnchecked && existingResult.length > 0) return;
              roomChecks[key] = {
                ...(roomChecks[key] || { weekVals: {} }),
                result: 'ปกติ',
              };
              roomCount++;
            });
            nextGlobal[roomId] = roomChecks;
          });
          if (roomCount > 0) {
            setGlobalChecks(nextGlobal);
            setStored(getChannelChecksKey(channelId), nextGlobal);
            await saveChannelDataToFirebase(channelId, {
              lists,
              globalChecks: nextGlobal,
              emergencyWeekDates,
            }).catch(() => {});
            totalUpdated += roomCount;
            summaryLines.push(
              `• ครุภัณฑ์ทุกห้อง OR: ติ๊กปกติ${onlyUnchecked ? 'เฉพาะรายการที่เหลือ' : ''} ${roomCount} รายการ`
            );
          }
        }
        reRenderData();
        return { success: true, updatedCount: totalUpdated, summaryLines: summaryLines.length > 0 ? summaryLines : ['• ทุกรายการถูกตรวจเช็กครบแล้วค่ะ'], failedNames, snapshot };
      }

      if (arg.operation === 'clear_checks') {
        let clearedCount = 0;
        const nextGlobal = { ...(globalChecksRef.current || globalChecks) };
        emergencyCats.forEach((cat) => {
          const catChecks = { ...(nextGlobal[cat] || {}) };
          Object.keys(catChecks).forEach((k) => {
            const cur = catChecks[k];
            const nextWeekVals = { ...(cur.weekVals || {}) };
            if (Array.isArray(arg.weeks) && arg.weeks.length > 0) {
              resolvedWeeks.forEach((w) => {
                delete nextWeekVals[w];
              });
            } else {
              Object.keys(nextWeekVals).forEach((wk) => {
                delete nextWeekVals[Number(wk)];
              });
            }
            catChecks[k] = { ...cur, result: '', weekVals: nextWeekVals };
            clearedCount++;
          });
          nextGlobal[cat] = catChecks;
        });
        if (wantRoom) {
          Object.keys(equipmentRef.current || {}).forEach((roomId) => {
            const roomChecks = { ...(nextGlobal[roomId] || {}) };
            Object.keys(roomChecks).forEach((k) => {
              roomChecks[k] = { ...roomChecks[k], result: '' };
              clearedCount++;
            });
            nextGlobal[roomId] = roomChecks;
          });
        }
        setGlobalChecks(nextGlobal);
        setStored(getChannelChecksKey(channelId), nextGlobal);
        await saveChannelDataToFirebase(channelId, {
          lists,
          globalChecks: nextGlobal,
          emergencyWeekDates,
        }).catch(() => {});
        reRenderData();
        summaryLines.push(`• ล้างผลตรวจเช็ก ${clearedCount} รายการเรียบร้อยแล้ว`);
        return { success: true, updatedCount: clearedCount, summaryLines, failedNames, snapshot };
      }

      // mark_items OR untick (specific items in bag, cart, ambulance, or OR room)
      const isUntickStatus = (raw?: string): boolean => {
        if (arg.operation === 'untick') return true;
        const s = String(raw || '').trim().toLowerCase();
        return s.includes('ยกเลิก') || s === 'untick' || s === 'clear' || s === 'รอตรวจ' || s === 'empty';
      };

      const nextGlobal = { ...(globalChecksRef.current || globalChecks) };
      const nextWeekDates = { ...emergencyWeekDates };
      let updatedCount = 0;

      for (const reqItem of arg.items || []) {
        const queryName = String(reqItem.itemName || '').trim();
        if (!queryName) continue;
        const rawStatus = reqItem.status || arg.status || 'ปกติ';
        const doUntick = isUntickStatus(rawStatus);
        const normalizedResult = doUntick ? '' : normalizeCheckResultStatus(rawStatus);
        const targetCatRaw = String(reqItem.category || '').toLowerCase();
        const targetRoomHint = String(reqItem.roomId || '').toLowerCase();
        let matched = false;

        // Try emergency categories first if hinted or unspecified
        const catOrder: ('bag' | 'cart' | 'ambulance')[] = targetCatRaw.includes('amb')
          ? ['ambulance']
          : targetCatRaw.includes('cart')
          ? ['cart']
          : targetCatRaw.includes('bag')
          ? ['bag']
          : ['bag', 'cart', 'ambulance'];

        if (!targetCatRaw.includes('room') && !targetCatRaw.includes('eq') && !targetRoomHint) {
          for (const cat of catOrder) {
            const groups = lists[cat]?.groups || {};
            for (const [gName, gItems] of Object.entries(groups)) {
              const idx = (gItems || []).findIndex((it) => matchMedicalItemName(it.name, queryName));
              if (idx !== -1) {
                const it = gItems[idx];
                const itemKey = it.id || `${cat}_${gName}_${idx}`;
                const catChecks = { ...(nextGlobal[cat] || {}) };
                const prevCheck = catChecks[itemKey] || { result: '', weekVals: {} };
                const nextWeekVals = { ...(prevCheck.weekVals || {}) };
                if (doUntick) {
                  resolvedWeeks.forEach((wk) => {
                    delete nextWeekVals[wk];
                  });
                } else {
                  resolvedWeeks.forEach((wk) => {
                    nextWeekVals[wk] =
                      normalizedResult === 'ปกติ' ? getRealTargetCheckValue(it) : 'ผิดปกติ';
                  });
                }
                const hasRemainingWeeks = Object.values(nextWeekVals).some((v) => String(v || '').trim().length > 0);
                catChecks[itemKey] = {
                  ...prevCheck,
                  result: doUntick ? (hasRemainingWeeks ? prevCheck.result : '') : normalizedResult,
                  weekVals: nextWeekVals,
                  ...(reqItem.note !== undefined ? { note: reqItem.note } : {}),
                };
                nextGlobal[cat] = catChecks;
                if (!doUntick) {
                  const catDates = { ...(nextWeekDates[cat] || {}) };
                  resolvedWeeks.forEach((wk) => {
                    if (!catDates[wk] && wedIsoMap[wk]) catDates[wk] = wedIsoMap[wk];
                  });
                  nextWeekDates[cat] = catDates;
                }
                updatedCount++;
                summaryLines.push(
                  `• ${it.name} (${cat === 'bag' ? 'กระเป๋า' : cat === 'ambulance' ? 'รถพยาบาล' : 'รถฉุกเฉิน'} · W${resolvedWeeks.join(', W')}) ➔ **${doUntick ? 'ยกเลิกการติ๊กแล้ว' : normalizedResult}**`
                );
                matched = true;
                break;
              }
            }
            if (matched) break;
          }
        }

        // Try OR equipment rooms
        if (!matched) {
          for (const [roomId, eqItems] of Object.entries(equipmentRef.current || {})) {
            if (targetRoomHint && roomId.toLowerCase() !== targetRoomHint) continue;
            const idx = (eqItems || []).findIndex((it) => matchMedicalItemName(it.name, queryName));
            if (idx !== -1) {
              const it = eqItems[idx];
              const key = it.id || `${roomId}_${idx}`;
              const roomChecks = { ...(nextGlobal[roomId] || {}) };
              roomChecks[key] = {
                ...(roomChecks[key] || { weekVals: {} }),
                result: doUntick ? '' : normalizedResult,
                ...(reqItem.note !== undefined ? { note: reqItem.note } : {}),
              };
              nextGlobal[roomId] = roomChecks;
              updatedCount++;
              summaryLines.push(
                `• ${it.name} (ห้อง ${roomId.toUpperCase()}) ➔ **${doUntick ? 'ยกเลิกการติ๊กแล้ว' : normalizedResult}**${reqItem.note ? ` (${reqItem.note})` : ''}`
              );
              matched = true;
              break;
            }
          }
        }

        if (!matched) failedNames.push(queryName);
      }

      if (updatedCount > 0) {
        setGlobalChecks(nextGlobal);
        setStored(getChannelChecksKey(channelId), nextGlobal);
        setEmergencyWeekDates(nextWeekDates);
        setStored(getChannelWeekDatesKey(channelId), nextWeekDates);
        await saveChannelDataToFirebase(channelId, {
          lists,
          globalChecks: nextGlobal,
          emergencyWeekDates: nextWeekDates,
        }).catch(() => {});
        reRenderData();
        void logAuditEvent({
          action: 'AURA_ACTION',
          targetCollection: 'checks',
          targetId: channelId,
          itemName: `บันทึกผลตรวจ ${updatedCount} รายการ`,
          category: 'Checklists',
          newValue: summaryLines.join(' | ').slice(0, 200),
          details: { channelId, updatedCount, source: 'AuraAssistant_ManageChecks' },
          currentUser,
        });
      }

      return {
        success: updatedCount > 0,
        updatedCount,
        summaryLines,
        failedNames,
        snapshot,
      };
    },
    [
      activeChannelId,
      createAuraSnapshot,
      currentUser,
      emergencyWeekDates,
      globalChecks,
      handleAuraBulkAutoCheck,
      lists,
      reRenderData,
      setEmergencyWeekDates,
      setGlobalChecks,
    ]
  );

  // 🖼️ Attach Uploaded Photos to ANY Item (Drugs, Bag, Cart, Ambulance, or OR Equipment) OR Auto-match missing photos
  const handleAuraAssignPhotoToItems = useCallback(
    async (arg: {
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
    }): Promise<{
      success: boolean;
      updatedItems: Array<{ label: string; categoryLabel: string }>;
      failedReasons: string[];
      snapshot: AuraDataSnapshot;
    }> => {
      const channelId = resolveWardId(activeChannelId);
      const isMaster = isDefaultWard(channelId);
      const chKeys = getChannelStorageKeys(channelId);
      const snapshot = createAuraSnapshot('ก่อนแนบรูปภาพรายการ');
      const updatedItems: Array<{ label: string; categoryLabel: string }> = [];
      const failedReasons: string[] = [];

      const attByIndex = new Map<number, { index: number; dataUrl: string; fileName?: string }>();
      (arg.attachments || []).forEach((att) => attByIndex.set(Number(att.index), att));

      const nextDrugs = [...drugs];
      const nextLists = { ...lists };
      const nextEq: Record<string, EquipmentItem[]> = {};
      Object.entries(equipmentRef.current || {}).forEach(([rId, arr]) => {
        nextEq[rId] = [...(arr || [])];
      });

      let drugsChanged = false;
      let listsChanged = false;
      let eqChanged = false;
      const drugsToSync: DrugItem[] = [];
      const eqToSync: EquipmentItem[] = [];

      const effectiveMappings: typeof arg.mappings =
        Array.isArray(arg.mappings) && arg.mappings.length > 0
          ? arg.mappings
          : (arg.attachments || []).map((att, idx) => ({
              imageIndex: att.index ?? idx,
              itemName: att.fileName?.replace(/\.[^.]+$/, '') || '',
              category: arg.targetCategory || 'all',
            }));

      for (const mapping of effectiveMappings) {
        const idxNum = Number(mapping.imageIndex ?? 0);
        const att = attByIndex.get(idxNum) || (arg.attachments || [])[idxNum];
        if (!att?.dataUrl) {
          failedReasons.push(`ไม่พบไฟล์รูปที่ลำดับ #${idxNum + 1}`);
          continue;
        }

        const catHint = String(mapping.category || arg.targetCategory || 'all').toLowerCase();
        const queryName = String(mapping.itemName || '').trim();
        const eqIdHint = String(mapping.equipmentId || '').trim();
        const numHint = String(mapping.orderNumber || '').trim();
        const roomHint = String(mapping.roomId || '').trim().toLowerCase();

        let resolvedTarget:
          | { kind: 'drug'; idx: number }
          | { kind: 'list'; cat: 'bag' | 'cart' | 'ambulance'; group: string; idx: number }
          | { kind: 'room'; roomId: string; idx: number }
          | null = null;

        // 1. Try OR equipment by ID, orderNumber, or name
        if (catHint === 'all' || /eq|room|ครุ/.test(catHint)) {
          for (const [roomId, arr] of Object.entries(nextEq)) {
            if (roomHint && roomId.toLowerCase() !== roomHint) continue;
            const idx = (arr || []).findIndex((it, i) => {
              if (eqIdHint && (it.id === eqIdHint || `${roomId}_${i}` === eqIdHint)) return true;
              if (numHint && (String(it.orderNumber ?? '') === numHint || String(it.no ?? '') === numHint)) return true;
              if (queryName && matchMedicalItemName(it.name, queryName)) return true;
              return false;
            });
            if (idx !== -1) {
              resolvedTarget = { kind: 'room', roomId, idx };
              break;
            }
          }
        }

        // 2. Try Emergency bag / cart / ambulance
        if (!resolvedTarget && (catHint === 'all' || /bag|cart|amb|เป๋า|รถ/.test(catHint))) {
          const listCats: ('bag' | 'cart' | 'ambulance')[] = catHint.includes('amb')
            ? ['ambulance']
            : catHint.includes('cart')
            ? ['cart']
            : catHint.includes('bag')
            ? ['bag']
            : ['bag', 'cart', 'ambulance'];
          for (const cat of listCats) {
            const groups = nextLists[cat]?.groups || {};
            for (const [gName, gItems] of Object.entries(groups)) {
              const idx = (gItems || []).findIndex((it) =>
                queryName ? matchMedicalItemName(it.name, queryName) : Boolean(arg.autoMatchMissing && !it.img)
              );
              if (idx !== -1) {
                resolvedTarget = { kind: 'list', cat, group: gName, idx };
                break;
              }
            }
            if (resolvedTarget) break;
          }
        }

        // 3. Try Drugs
        if (!resolvedTarget && (catHint === 'all' || /drug|ยา/.test(catHint))) {
          const idx = nextDrugs.findIndex((d) =>
            queryName ? matchMedicalItemName(d.name, queryName) : Boolean(arg.autoMatchMissing && !d.img)
          );
          if (idx !== -1) {
            resolvedTarget = { kind: 'drug', idx };
          }
        }

        // 4. Auto-match first missing image equipment item if autoMatchMissing
        if (!resolvedTarget && arg.autoMatchMissing) {
          for (const [roomId, arr] of Object.entries(nextEq)) {
            const idx = (arr || []).findIndex((it) => !it.img);
            if (idx !== -1) {
              resolvedTarget = { kind: 'room', roomId, idx };
              break;
            }
          }
        }

        if (!resolvedTarget) {
          failedReasons.push(`ไม่พบรายการ "${queryName || numHint || eqIdHint || 'เป้าหมาย'}" สำหรับใส่รูป`);
          continue;
        }

        if (resolvedTarget.kind === 'drug') {
          const d = nextDrugs[resolvedTarget.idx];
          const url = await uploadOptimizedImageToFirebaseStorage(att.dataUrl, {
            wardId: channelId,
            folder: 'drugs',
            itemId: d.id,
          });
          const updated: DrugItem = { ...d, img: url || att.dataUrl };
          nextDrugs[resolvedTarget.idx] = updated;
          drugsToSync.push(updated);
          drugsChanged = true;
          updatedItems.push({ label: updated.name, categoryLabel: 'คลังยา & สารน้ำ' });
        } else if (resolvedTarget.kind === 'list') {
          const { cat, group, idx } = resolvedTarget;
          const cfg = nextLists[cat];
          const groupArr = [...(cfg.groups[group] || [])];
          const targetItem = groupArr[idx];
          const itemId = targetItem.id || `${cat}_${group}_${idx}`;
          const url = await uploadOptimizedImageToFirebaseStorage(att.dataUrl, {
            wardId: channelId,
            folder: 'equipment',
            itemId,
          });
          const updated: EquipmentItem = { ...targetItem, id: itemId, type: cat, img: url || att.dataUrl };
          groupArr[idx] = updated;
          nextLists[cat] = { ...cfg, groups: { ...cfg.groups, [group]: groupArr } };
          listsChanged = true;
          updatedItems.push({
            label: updated.name,
            categoryLabel: cat === 'bag' ? 'กระเป๋าฉุกเฉิน' : cat === 'ambulance' ? 'รถพยาบาลฉุกเฉิน' : 'รถฉุกเฉิน',
          });
        } else if (resolvedTarget.kind === 'room') {
          const { roomId, idx } = resolvedTarget;
          const targetItem = nextEq[roomId][idx];
          const itemId = targetItem.id || `${roomId}_${idx}`;
          const url = await uploadOptimizedImageToFirebaseStorage(att.dataUrl, {
            wardId: channelId,
            folder: 'equipment',
            itemId,
          });
          const updated: EquipmentItem = {
            ...targetItem,
            id: itemId,
            roomId,
            type: targetItem.type || 'room',
            img: url || att.dataUrl,
          };
          nextEq[roomId][idx] = updated;
          eqToSync.push(updated);
          eqChanged = true;
          updatedItems.push({ label: updated.name, categoryLabel: `ครุภัณฑ์ห้อง ${roomId.toUpperCase()}` });
        }
      }

      if (drugsChanged) {
        setDrugs(nextDrugs);
        setStored(chKeys.DRUGS, nextDrugs);
        if (isMaster) setStored(STORAGE_KEYS.DRUGS, nextDrugs);
        await Promise.all(drugsToSync.map((d) => saveChannelDrugItemToFirebase(channelId, d).catch(() => {})));
      }
      if (listsChanged) {
        setLists(nextLists);
        setStored(getChannelListsKey(channelId), nextLists);
        if (isMaster) setStored(STORAGE_KEYS.CUSTOM_LISTS, nextLists);
        await saveChannelDataToFirebase(channelId, {
          lists: nextLists,
          globalChecks: globalChecksRef.current || globalChecks,
          emergencyWeekDates,
        }).catch(() => {});
      }
      if (eqChanged) {
        equipmentRef.current = nextEq;
        setEquipment(nextEq);
        setStored(chKeys.EQ, nextEq);
        if (isMaster) setStored(STORAGE_KEYS.EQ, nextEq);
        await Promise.all(eqToSync.map((it) => saveChannelEquipmentItemToFirebase(channelId, it).catch(() => {})));
      }

      if (updatedItems.length > 0) {
        reRenderData();
        void logAuditEvent({
          action: 'AURA_ACTION',
          targetCollection: 'images',
          targetId: channelId,
          itemName: `อัปเดตรูปภาพ ${updatedItems.length} รายการ`,
          category: 'Photo Attachment',
          newValue: updatedItems.map((u) => u.label).join(', '),
          details: { channelId, count: updatedItems.length, source: 'AuraAssistant_ManageImages' },
          currentUser,
        });
      }

      return {
        success: updatedItems.length > 0,
        updatedItems,
        failedReasons,
        snapshot,
      };
    },
    [
      activeChannelId,
      createAuraSnapshot,
      currentUser,
      drugs,
      emergencyWeekDates,
      globalChecks,
      lists,
      reRenderData,
      setDrugs,
      setEquipment,
      setLists,
    ]
  );

  // 📦 Universal Multi-Category Batch Import & Update (Bag, Cart, Ambulance, Drugs, Equipment) with BE->CE normalization + Undo Snapshot
  const handleAuraBatchImportToCategory = useCallback(
    async (arg: {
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
    }): Promise<{
      success: boolean;
      importedCount: number;
      updatedCount: number;
      categoryLabel: string;
      targetCategory: 'bag' | 'cart' | 'ambulance' | 'drug' | 'equipment';
      snapshot: AuraDataSnapshot;
      error?: string;
    }> => {
      const cat = arg.targetCategory;
      const categoryLabel =
        cat === 'drug'
          ? 'คลังยาวิสัญญี'
          : cat === 'bag'
          ? 'กระเป๋าฉุกเฉิน'
          : cat === 'cart'
          ? 'รถฉุกเฉิน'
          : cat === 'ambulance'
          ? 'รถพยาบาลฉุกเฉิน'
          : 'ครุภัณฑ์ห้องผ่าตัด OR';
      const snapshot = createAuraSnapshot(`ก่อนนำเข้าข้อมูลเข้า${categoryLabel}`);

      if (!canEditStructure) {
        return {
          success: false,
          importedCount: 0,
          updatedCount: 0,
          categoryLabel,
          targetCategory: cat,
          snapshot,
          error: 'สิทธิ์ของผู้ปฏิบัติงานปัจจุบันถูกล็อกไม่ให้เพิ่มหรือแก้โครงสร้างรายการ (lockStaffEditStructure)',
        };
      }

      const rows = (arg.items || []).filter((it) => it && String(it.name || '').trim().length > 0);
      if (rows.length === 0) {
        return {
          success: false,
          importedCount: 0,
          updatedCount: 0,
          categoryLabel,
          targetCategory: cat,
          snapshot,
          error: 'ไม่พบรายการสำหรับบันทึก',
        };
      }

      const channelId = resolveWardId(activeChannelId);
      const isMaster = isDefaultWard(channelId);
      const chKeys = getChannelStorageKeys(channelId);
      let importedCount = 0;
      let updatedCount = 0;

      if (cat === 'drug') {
        const nextDrugs = [...drugs];
        const synced: DrugItem[] = [];
        const baseTs = Date.now();
        rows.forEach((r, idx) => {
          const cleanName = String(r.name || '').trim();
          const expNorm = r.exp && String(r.exp).trim() !== '-' ? normalizeExpDateToIso(String(r.exp)) || String(r.exp).trim() : '';
          const qtyNum = parseFloat(String(r.actual ?? r.qty ?? r.expected ?? '1').replace(/[^0-9.]/g, '')) || 1;
          const unitStr = String(r.unit || 'ชิ้น').trim() || 'ชิ้น';
          const hitIdx = nextDrugs.findIndex((d) => matchMedicalItemName(d.name, cleanName));
          if (hitIdx !== -1) {
            const cur = nextDrugs[hitIdx];
            const updated: DrugItem = {
              ...cur,
              remaining: qtyNum,
              totalQty: Math.max(Number(cur.totalQty || 0), qtyNum),
              unit: r.unit ? unitStr : cur.unit,
              ...(expNorm ? { expDate: expNorm } : {}),
              ...(r.lotNumber ? { lotNumber: r.lotNumber } : {}),
              ...(r.issue || r.note ? { note: [cur.note, r.issue || r.note].filter(Boolean).join(' · ') } : {}),
            };
            nextDrugs[hitIdx] = updated;
            synced.push(updated);
            updatedCount++;
          } else {
            const newDrug: DrugItem = {
              id: `drug_ai_${baseTs}_${idx}`,
              name: cleanName,
              spec: String(r.spec || unitStr).trim(),
              category: 'monthly',
              receivedDate: new Date().toISOString().split('T')[0],
              receivedQty: qtyNum,
              remaining: qtyNum,
              totalQty: qtyNum,
              minStock: Math.max(1, Math.floor(qtyNum / 2)),
              unit: unitStr,
              expDate: expNorm || '-',
              batchRequest: '',
              ...(r.lotNumber ? { lotNumber: r.lotNumber } : {}),
              note: String(r.issue || r.note || '').trim(),
            };
            nextDrugs.push(newDrug);
            synced.push(newDrug);
            importedCount++;
          }
        });
        setDrugs(nextDrugs);
        setStored(chKeys.DRUGS, nextDrugs);
        if (isMaster) setStored(STORAGE_KEYS.DRUGS, nextDrugs);
        await persistClearedFlags({ drugsCleared: false }, channelId).catch(() => {});
        await saveChannelBatchDrugsToFirebase(channelId, synced).catch(() => {});
      } else if (cat === 'equipment') {
        const nextEq: Record<string, EquipmentItem[]> = {};
        Object.entries(equipmentRef.current || {}).forEach(([rId, arr]) => {
          nextEq[rId] = [...(arr || [])];
        });
        const syncedEq: EquipmentItem[] = [];
        const baseTs = Date.now();
        rows.forEach((r, idx) => {
          const cleanName = String(r.name || '').trim();
          const roomId = resolveRoomIdFromLocation(r.roomId || r.groupName, r.status, r.note);
          if (!nextEq[roomId]) nextEq[roomId] = [];
          const hitIdx = nextEq[roomId].findIndex((it) => matchMedicalItemName(it.name, cleanName));
          const qtyStr = String(r.actual ?? r.qty ?? r.expected ?? '1').trim() || '1';
          const statusStr = r.status === 'INCOMPLETE' || /ชำรุด|ผิด/.test(String(r.status || '')) ? 'ชำรุด' : 'ปกติ';
          if (hitIdx !== -1) {
            const cur = nextEq[roomId][hitIdx];
            const updated: EquipmentItem = {
              ...cur,
              qty: qtyStr,
              status: statusStr,
              ...(r.note || r.issue ? { note: String(r.note || r.issue).trim() } : {}),
            };
            nextEq[roomId][hitIdx] = updated;
            syncedEq.push(updated);
            updatedCount++;
          } else {
            const newEq: EquipmentItem = {
              id: `eq_ai_${baseTs}_${idx}`,
              no: String(nextEq[roomId].length + 1),
              name: cleanName,
              spec: String(r.spec || '').trim(),
              qty: qtyStr,
              roomId,
              type: 'room',
              status: statusStr,
              note: String(r.note || r.issue || '').trim(),
            };
            nextEq[roomId].push(newEq);
            syncedEq.push(newEq);
            importedCount++;
          }
        });
        equipmentRef.current = nextEq;
        setEquipment(nextEq);
        setStored(chKeys.EQ, nextEq);
        if (isMaster) setStored(STORAGE_KEYS.EQ, nextEq);
        await persistClearedFlags({ equipmentCleared: false }, channelId).catch(() => {});
        await saveChannelBatchEquipmentToFirebase(channelId, syncedEq).catch(() => {});
      } else {
        // bag | cart | ambulance
        const defaultTitle =
          cat === 'bag' ? 'กระเป๋าฉุกเฉิน' : cat === 'ambulance' ? 'รถพยาบาลฉุกเฉิน' : 'รถฉุกเฉิน';
        const curConfig = lists[cat] || { title: defaultTitle, sheet: defaultTitle, groups: {} };
        const nextGroups: Record<string, EquipmentItem[]> = {};
        Object.entries(curConfig.groups || {}).forEach(([g, arr]) => {
          nextGroups[g] = [...((arr as EquipmentItem[]) || [])];
        });
        const fallbackGroupName = Object.keys(nextGroups)[0] || 'รายการทั่วไป';
        const nextGlobal = { ...(globalChecksRef.current || globalChecks) };
        const catChecks = { ...(nextGlobal[cat] || {}) };
        const wedInfo = getWednesdaysInfoForMonth(new Date());
        const currentWk = Math.min(Math.max(1, Math.ceil(new Date().getDate() / 7)), Math.max(1, wedInfo.totalWednesdays));
        const baseTs = Date.now();

        rows.forEach((r, idx) => {
          const cleanName = String(r.name || '').trim();
          const expNorm = r.exp && String(r.exp).trim() !== '-' ? normalizeExpDateToIso(String(r.exp)) || String(r.exp).trim() : '';
          const qtyStr = String(r.expected ?? r.qty ?? r.actual ?? '1').trim() || '1';
          const unitStr = String(r.unit || '').trim();
          const checkRes = r.status === 'EXPIRED' || r.status === 'INCOMPLETE' || /ผิด|หมด/.test(String(r.status || '')) ? 'ผิดปกติ' : 'ปกติ';
          let matched = false;

          for (const [gName, gArr] of Object.entries(nextGroups)) {
            const hitIdx = gArr.findIndex(
              (it) =>
                matchMedicalItemName(cleanName, it.name || '', it.spec || '') ||
                matchMedicalItemName(it.name || '', cleanName)
            );
            if (hitIdx !== -1) {
              const cur = gArr[hitIdx];
              const itemKey = cur.id || `${cat}_${gName}_${hitIdx}`;
              const updated: EquipmentItem = {
                ...cur,
                id: itemKey,
                ...(expNorm ? { exp: expNorm } : {}),
                ...(r.qty || r.expected ? { unitText: `${qtyStr}${unitStr ? ` ${unitStr}` : ''}`, qty: qtyStr } : {}),
                ...(r.issue || r.note ? { note: String(r.issue || r.note).trim() } : {}),
              };
              gArr[hitIdx] = updated;
              const prevChk = catChecks[itemKey] || { result: '', weekVals: {} };
              catChecks[itemKey] = {
                ...prevChk,
                result: checkRes,
                ...(expNorm ? { exp: expNorm } : {}),
                weekVals: { ...(prevChk.weekVals || {}), [currentWk]: String(r.actual ?? qtyStr) },
              };
              updatedCount++;
              matched = true;
              break;
            }
          }

          if (!matched) {
            const targetG = String(r.groupName || '').trim() || fallbackGroupName;
            if (!nextGroups[targetG]) nextGroups[targetG] = [];
            const newId = `${cat}_ai_${baseTs}_${idx}`;
            const newItem: EquipmentItem = {
              id: newId,
              no: String(nextGroups[targetG].length + 1),
              name: cleanName,
              spec: String(r.spec || '').trim(),
              qty: qtyStr,
              unitText: `${qtyStr}${unitStr ? ` ${unitStr}` : ''}`,
              exp: expNorm || undefined,
              type: cat,
              note: String(r.issue || r.note || '').trim(),
            };
            nextGroups[targetG].push(newItem);
            catChecks[newId] = {
              result: checkRes,
              weekVals: { [currentWk]: String(r.actual ?? qtyStr) },
              ...(expNorm ? { exp: expNorm } : {}),
            };
            importedCount++;
          }
        });

        const nextLists = {
          ...lists,
          [cat]: { ...curConfig, groups: nextGroups },
        };
        nextGlobal[cat] = catChecks;
        setLists(nextLists);
        setStored(getChannelListsKey(channelId), nextLists);
        if (isMaster) setStored(STORAGE_KEYS.CUSTOM_LISTS, nextLists);
        setGlobalChecks(nextGlobal);
        setStored(getChannelChecksKey(channelId), nextGlobal);
        await persistClearedFlags(
          cat === 'bag' ? { bagCleared: false } : cat === 'cart' ? { cartCleared: false } : { ambulanceCleared: false },
          channelId
        ).catch(() => {});
        await saveChannelDataToFirebase(channelId, {
          lists: nextLists,
          globalChecks: nextGlobal,
          emergencyWeekDates,
        }).catch(() => {});
      }

      reRenderData();
      void logAuditEvent({
        action: 'AURA_ACTION',
        targetCollection: cat === 'drug' ? 'medicine' : cat,
        targetId: channelId,
        itemName: `นำเข้า/อัปเดต ${importedCount + updatedCount} รายการ (${categoryLabel})`,
        category: categoryLabel,
        newValue: `เพิ่มใหม่ ${importedCount} · อัปเดต ${updatedCount}`,
        details: { channelId, importedCount, updatedCount, source: 'AuraAssistant_DirectCategoryImport' },
        currentUser,
      });

      return {
        success: importedCount + updatedCount > 0,
        importedCount,
        updatedCount,
        categoryLabel,
        targetCategory: cat,
        snapshot,
      };
    },
    [
      activeChannelId,
      canEditStructure,
      createAuraSnapshot,
      currentUser,
      drugs,
      emergencyWeekDates,
      globalChecks,
      lists,
      reRenderData,
      setDrugs,
      setEquipment,
      setGlobalChecks,
      setLists,
    ]
  );

  return {
    handleAuraBulkAutoCheck,
    handleAuraClearInventory,
    executeAuraClearInventory,
    executeDeleteAllEquipment,
    createAuraSnapshot,
    restoreAuraSnapshot,
    handleAuraDirectClear,
    handleAuraUpdateItem,
    handleAuraBatchUpdateItems,
    handleAuraSaveWardMemory,
    handleAuraDeleteSpecificItems,
    handleAuraAddNewItem,
    handleAutoFillChecks,
    handleRestockRequest,
    handleAttachEquipmentPhotos,
    handleBulkImportEquipment,
    handleAuraDeduplicate,
    handleAuraRemoveExpired,
    handleAuraRestockDirectItems,
    handleAuraManageChecks,
    handleAuraAssignPhotoToItems,
    handleAuraBatchImportToCategory,
  };
}
