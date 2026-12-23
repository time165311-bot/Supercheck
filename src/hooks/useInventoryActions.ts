import { Dispatch, SetStateAction, useCallback, useRef } from 'react';
import {
  CheckItemState,
  DrugItem,
  EquipmentItem,
  ListConfig,
  User,
  WardDataSnapshot,
} from '../types';
import { ChannelData } from '../context/DataContext';
import {
  clearChannelDrugsInFirebase,
  clearChannelEquipmentInFirebase,
  saveChannelBatchDrugsToFirebase,
  saveChannelBatchEquipmentToFirebase,
  saveChannelDataToFirebase,
} from '../services/firebase';
import {
  getChannelChecksKey,
  getChannelDbKey,
  getChannelListsKey,
  getChannelWeekDatesKey,
  getStored,
  setStored,
  STORAGE_KEYS,
} from '../services/storage';
import { getChannelStorageKeys } from '../utils/helpers';
import { getLocalClearedFlags, persistClearedFlags } from './useChannelSync';
import { logAuditEvent } from '../services/auditLogger';
import { isDefaultWard, resolveWardId } from '../utils/wardUtils';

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

/**
 * Clears all items in a category ('bag' | 'cart') for the specified channel
 */
export function clearChannelCategory(
  channelId: string,
  targetType: 'bag' | 'cart'
): { nextChannelData: ChannelData; clearedCount: number } {
  const activeId = resolveWardId(channelId);
  const key = getChannelDbKey(activeId);

  const currentChannelData = getStored<ChannelData | null>(key, null) || {
    lists: {
      bag: { title: 'กระเป๋าฉุกเฉิน', sheet: 'กระเป๋า Emergency', groups: {} },
      cart: { title: 'รถฉุกเฉิน', sheet: 'รถ Emergency', groups: {} },
    },
    globalChecks: {},
    emergencyWeekDates: {},
  };

  const currentList = currentChannelData.lists?.[targetType] || {
    title: targetType === 'bag' ? 'กระเป๋าฉุกเฉิน' : 'รถฉุกเฉิน',
    sheet: targetType === 'bag' ? 'กระเป๋า Emergency' : 'รถ Emergency',
    groups: {},
  };

  let clearedCount = 0;
  if (currentList.groups) {
    Object.values(currentList.groups).forEach((items: any) => {
      if (Array.isArray(items)) clearedCount += items.length;
    });
  }

  const updatedLists = {
    ...currentChannelData.lists,
    [targetType]: {
      ...currentList,
      groups: {},
    },
  };

  const nextChannelData: ChannelData = {
    ...currentChannelData,
    lists: updatedLists,
  };

  setStored(key, nextChannelData);
  setStored(getChannelListsKey(activeId), updatedLists);
  if (isDefaultWard(activeId)) {
    setStored(STORAGE_KEYS.CUSTOM_LISTS, updatedLists);
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('channel_data_updated', {
        detail: { channelId: activeId, data: nextChannelData },
      })
    );
    window.dispatchEvent(
      new CustomEvent('items_updated', { detail: { type: targetType, count: 0 } })
    );
    window.dispatchEvent(new Event('storage'));
  }

  return { nextChannelData, clearedCount };
}

export interface UseInventoryActionsParams {
  activeChannelId: string;
  currentUser: User | null;
  canDelete?: boolean;
  drugs: DrugItem[];
  setDrugs: Dispatch<SetStateAction<DrugItem[]>>;
  equipment: Record<string, EquipmentItem[]>;
  setEquipment: Dispatch<SetStateAction<Record<string, EquipmentItem[]>>>;
  lists: Record<'bag' | 'cart' | string, ListConfig>;
  setLists: (
    newLists:
      | Record<'bag' | 'cart' | string, ListConfig>
      | ((prev: Record<'bag' | 'cart' | string, ListConfig>) => Record<'bag' | 'cart' | string, ListConfig>)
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
  setPendingClearCategory: Dispatch<SetStateAction<string | null>>;
  updateChannelData?: (
    updater: Partial<ChannelData> | ((prev: ChannelData) => Partial<ChannelData>)
  ) => void;
  onToast?: (message: string) => void;
  reRenderData: () => void;
}

export function useInventoryActions(params: UseInventoryActionsParams) {
  const {
    activeChannelId,
    currentUser,
    canDelete = true,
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
    onToast,
    reRenderData,
  } = params;

  const equipmentRef = useRef(equipment);
  equipmentRef.current = equipment;
  const listsRef = useRef(lists);
  listsRef.current = lists;
  const globalChecksRef = useRef(globalChecks);
  globalChecksRef.current = globalChecks;
  const weekDatesRef = useRef(emergencyWeekDates);
  weekDatesRef.current = emergencyWeekDates;
  const drugsRef = useRef(drugs);
  drugsRef.current = drugs;

  const executeClearInventory = useCallback(
    async (targetCategory: string): Promise<{ ok: boolean; clearedCount: number; cloudOk: boolean }> => {
      if (!canDelete) {
        setPendingClearCategory(null);
        onToast?.('ผู้ดูแลระบบล็อกสิทธิ์การลบรายการไว้');
        return { ok: false, clearedCount: 0, cloudOk: false };
      }
      const q = targetCategory.toLowerCase();
      const channelId = resolveWardId(activeChannelId);
      const isMaster = isDefaultWard(channelId);
      const chKeys = getChannelStorageKeys(channelId);
      let clearedCount = 0;
      let cloudOk = true;

      if (q.includes('ยา') || q.includes('drug')) {
        clearedCount = drugsRef.current.length;
        drugsRef.current = [];
        setDrugs([]);
        setStored(chKeys.DRUGS, []);
        if (isMaster) setStored(STORAGE_KEYS.DRUGS, []);
        const [flagOk, clearOk] = await Promise.all([
          persistClearedFlags({ drugsCleared: true }, channelId).then(() => true).catch(() => false),
          clearChannelDrugsInFirebase(channelId).catch(() => false),
        ]);
        cloudOk = Boolean(flagOk && clearOk);
        logAuditEvent({
          action: 'CLEAR_DRUGS',
          targetCollection: 'medicine',
          targetId: channelId,
          details: { category: 'drugs', channelId, clearedCount, cloudOk, note: 'ล้างข้อมูลคลังยาและสารน้ำทั้งหมด (ยืนยันโดยผู้ใช้)' },
          currentUser,
        });
        onToast?.(
          cloudOk
            ? `ลบรายการยาทั้งหมด ${clearedCount} รายการเรียบร้อยแล้ว`
            : `ล้างรายการยาในเครื่องแล้ว ${clearedCount} รายการ แต่ไม่สามารถซิงค์ขึ้นฐานข้อมูลได้`
        );
      } else if (q.includes('ครุภัณฑ์') || q.includes('equipment') || q.includes('ครุ')) {
        clearedCount = Object.values(equipmentRef.current).reduce(
          (sum, items) => sum + (Array.isArray(items) ? items.length : 0),
          0
        );
        equipmentRef.current = {};
        setEquipment({});
        setStored(chKeys.EQ, {});
        if (isMaster) setStored(STORAGE_KEYS.EQ, {});
        const [flagOk, clearOk] = await Promise.all([
          persistClearedFlags({ equipmentCleared: true }, channelId).then(() => true).catch(() => false),
          clearChannelEquipmentInFirebase(channelId, 'room').catch(() => false),
        ]);
        cloudOk = Boolean(flagOk && clearOk);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new Event('storage'));
        }
        reRenderData();
        logAuditEvent({
          action: 'CLEAR_EQUIPMENT',
          targetCollection: 'equipment',
          targetId: channelId,
          details: { category: 'equipment', channelId, clearedCount, cloudOk, note: 'ล้างข้อมูลครุภัณฑ์ทุกห้อง (ยืนยันโดยผู้ใช้)' },
          currentUser,
        });
        onToast?.(
          cloudOk
            ? `ลบรายการครุภัณฑ์ทั้งหมด ${clearedCount} รายการเรียบร้อยแล้ว`
            : `ล้างครุภัณฑ์ในเครื่องแล้ว ${clearedCount} รายการ แต่ไม่สามารถซิงค์ขึ้นฐานข้อมูลได้`
        );
      } else if (q.includes('รถ') || q.includes('cart') || q.includes('เป๋า') || q.includes('กระเป๋า') || q.includes('bag')) {
        const targetType: 'bag' | 'cart' = q.includes('รถ') || q.includes('cart') ? 'cart' : 'bag';
        const label = targetType === 'cart' ? 'รถฉุกเฉิน' : 'กระเป๋าฉุกเฉิน';
        const currentGroups = listsRef.current?.[targetType]?.groups || {};
        clearedCount = Object.values(currentGroups).reduce(
          (sum, items) => sum + (Array.isArray(items) ? items.length : 0),
          0
        );
        const { clearedCount: storedCleared } = clearChannelCategory(channelId, targetType);
        if (clearedCount === 0) clearedCount = storedCleared;

        const baseLists = listsRef.current || {};
        const currentList = baseLists[targetType] || {
          title: label,
          sheet: targetType === 'bag' ? 'กระเป๋า Emergency' : 'รถ Emergency',
          groups: {},
        };
        const nextLists = {
          ...baseLists,
          [targetType]: { ...currentList, groups: {} },
        };
        const nextGlobalChecks = {
          ...(globalChecksRef.current || {}),
          [targetType]: {},
        };
        const nextWeekDates = { ...(weekDatesRef.current || {}) };

        listsRef.current = nextLists;
        globalChecksRef.current = nextGlobalChecks;
        if (updateChannelData) {
          updateChannelData({ lists: nextLists, globalChecks: nextGlobalChecks });
        } else {
          setLists(nextLists);
          setGlobalChecks(nextGlobalChecks);
        }

        const nextDbPayload = {
          lists: nextLists,
          globalChecks: nextGlobalChecks,
          emergencyWeekDates: nextWeekDates,
        };
        setStored(getChannelDbKey(channelId), nextDbPayload);
        setStored(getChannelListsKey(channelId), nextLists);
        setStored(getChannelChecksKey(channelId), nextGlobalChecks);
        if (isMaster) {
          setStored(STORAGE_KEYS.CUSTOM_LISTS, nextLists);
        }

        reRenderData();

        const [docOk, clearOk, flagOk] = await Promise.all([
          saveChannelDataToFirebase(channelId, nextDbPayload).catch(() => false),
          clearChannelEquipmentInFirebase(channelId, targetType).catch(() => false),
          persistClearedFlags(
            targetType === 'cart' ? { cartCleared: true } : { bagCleared: true },
            channelId
          )
            .then(() => true)
            .catch(() => false),
        ]);
        cloudOk = Boolean(docOk && clearOk && flagOk);

        logAuditEvent({
          action: targetType === 'cart' ? 'CLEAR_CART' : 'CLEAR_BAG',
          targetCollection: targetType,
          targetId: channelId,
          details: { clearedCount, cloudOk, note: `ล้างข้อมูล${label} (ยืนยันโดยผู้ใช้)` },
          currentUser,
        });
        onToast?.(
          cloudOk
            ? `ลบรายการ${label}ทั้งหมด ${clearedCount} รายการเรียบร้อยแล้ว`
            : `ล้างรายการ${label}ในเครื่องแล้ว ${clearedCount} รายการ แต่ไม่สามารถซิงค์ขึ้นฐานข้อมูลได้`
        );
      }

      setPendingClearCategory(null);
      return { ok: true, clearedCount, cloudOk };
    },
    [
      activeChannelId,
      canDelete,
      currentUser,
      onToast,
      reRenderData,
      setDrugs,
      setEquipment,
      setGlobalChecks,
      setLists,
      setPendingClearCategory,
      updateChannelData,
    ]
  );

  const handleClearInventory = useCallback(
    async (targetCategory: string, skipConfirm?: boolean) => {
      if (!canDelete) {
        onToast?.('ผู้ดูแลระบบล็อกสิทธิ์การลบรายการไว้');
        return;
      }
      if (skipConfirm) {
        await executeClearInventory(targetCategory);
        return;
      }
      setPendingClearCategory(targetCategory);
    },
    [canDelete, executeClearInventory, onToast, setPendingClearCategory]
  );

  const createSnapshot = useCallback(
    (label: string): WardDataSnapshot => {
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
        },
      };
    },
    [activeChannelId, drugs, emergencyWeekDates, equipment, globalChecks, lists]
  );

  const restoreSnapshot = useCallback(
    async (snapshot: WardDataSnapshot): Promise<boolean> => {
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
          action: 'RESTORE',
          targetCollection: 'system',
          targetId: snapshot.id,
          itemName: snapshot.label || 'กู้คืนข้อมูลจาก Snapshot',
          details: { label: snapshot.label, channelId: targetChannel },
          currentUser,
        });

        return true;
      } catch (err) {
        console.error('Snapshot restore error:', err);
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

  return {
    handleClearInventory,
    executeClearInventory,
    createSnapshot,
    restoreSnapshot,
  };
}
