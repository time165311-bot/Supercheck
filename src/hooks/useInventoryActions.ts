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
    reRenderData,
  } = params;

  const equipmentRef = useRef(equipment);
  equipmentRef.current = equipment;

  const handleClearInventory = useCallback(
    async (targetCategory: string) => {
      if (!canDelete) return;
      setPendingClearCategory(targetCategory);
    },
    [canDelete, setPendingClearCategory]
  );

  const executeClearInventory = useCallback(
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
        await persistClearedFlags({ drugsCleared: true }, channelId).catch(() => {});
        await clearChannelDrugsInFirebase(channelId).catch(() => {});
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
    [activeChannelId, canDelete, currentUser, reRenderData, setDrugs, setEquipment, setPendingClearCategory]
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
