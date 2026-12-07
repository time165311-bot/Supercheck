import { WardMemberRecord } from '../types';

export const WARD_ONLINE_THRESHOLD_MS = 2 * 60 * 1000; // 2 minutes

export interface WardMemberPresenceInfo {
  isOnline: boolean;
  label: string;
  lastSeenMs: number | null;
}

export function parsePresenceTimestampMs(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') {
    return Number.isFinite(value) && value > 0 ? value : null;
  }
  if (value instanceof Date) {
    const ms = value.getTime();
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof value === 'object') {
    const obj = value as Record<string, any>;
    if (typeof obj.toMillis === 'function') {
      try {
        const ms = obj.toMillis();
        return typeof ms === 'number' && Number.isFinite(ms) ? ms : null;
      } catch {
        return null;
      }
    }
    if (typeof obj.seconds === 'number' && Number.isFinite(obj.seconds)) {
      const nanoMs = typeof obj.nanoseconds === 'number' ? Math.floor(obj.nanoseconds / 1_000_000) : 0;
      return obj.seconds * 1000 + nanoMs;
    }
  }
  if (typeof value === 'string' && value.trim()) {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function formatThaiClockHHMM(date: Date): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function formatWardMemberPresence(
  member: Pick<WardMemberRecord, 'uid' | 'isOnline' | 'lastSeen' | 'updatedAt'>,
  currentUid?: string | null,
  nowMs: number = Date.now()
): WardMemberPresenceInfo {
  const isSelf = Boolean(currentUid && member.uid === currentUid);
  const lastSeenMs = parsePresenceTimestampMs(member.lastSeen ?? member.updatedAt);

  if (member.isOnline === true) {
    // Self with pending serverTimestamp write shows online immediately while tab is active
    if (isSelf && (lastSeenMs === null || nowMs - lastSeenMs <= WARD_ONLINE_THRESHOLD_MS)) {
      return { isOnline: true, label: 'ออนไลน์อยู่', lastSeenMs: lastSeenMs ?? nowMs };
    }
    if (lastSeenMs !== null && nowMs - lastSeenMs <= WARD_ONLINE_THRESHOLD_MS) {
      return { isOnline: true, label: 'ออนไลน์อยู่', lastSeenMs };
    }
  } else if (isSelf && member.isOnline === undefined) {
    return { isOnline: true, label: 'ออนไลน์อยู่', lastSeenMs: lastSeenMs ?? nowMs };
  }

  if (lastSeenMs === null) {
    return { isOnline: false, label: 'ออฟไลน์', lastSeenMs: null };
  }

  const diffMs = Math.max(0, nowMs - lastSeenMs);
  const diffMins = Math.floor(diffMs / 60_000);
  if (diffMins < 1) {
    return { isOnline: false, label: 'ออฟไลน์ล่าสุด เมื่อสักครู่', lastSeenMs };
  }
  if (diffMins < 60) {
    return { isOnline: false, label: `ออฟไลน์ล่าสุด ${diffMins} นาทีที่แล้ว`, lastSeenMs };
  }

  const lastDate = new Date(lastSeenMs);
  const nowDate = new Date(nowMs);
  const todayStart = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate()).getTime();
  const yesterdayStart = todayStart - 24 * 60 * 60 * 1000;
  const clockStr = formatThaiClockHHMM(lastDate);

  if (lastSeenMs >= todayStart) {
    const diffHours = Math.max(1, Math.floor(diffMins / 60));
    return { isOnline: false, label: `ออฟไลน์ล่าสุด ${diffHours} ชั่วโมงที่แล้ว`, lastSeenMs };
  }

  if (lastSeenMs >= yesterdayStart) {
    return { isOnline: false, label: `เมื่อวาน ${clockStr} น.`, lastSeenMs };
  }

  const shortDate = lastDate.toLocaleDateString('th-TH', {
    day: 'numeric',
    month: 'short',
  });
  return { isOnline: false, label: `ออฟไลน์ ${shortDate} ${clockStr} น.`, lastSeenMs };
}

export function formatRelativeActiveTime(lastStr?: string, isCurrentUser?: boolean): { label: string; isOnline: boolean } {
  if (isCurrentUser) {
    return { label: 'ออนไลน์อยู่', isOnline: true };
  }

  if (!lastStr) {
    return { label: 'ออฟไลน์', isOnline: false };
  }

  if (lastStr.includes('นาที') || lastStr.includes('ชม.') || lastStr.includes('ชั่วโมง') || lastStr.includes('วัน')) {
    return { label: lastStr.startsWith('ออฟไลน์') || lastStr.startsWith('ใช้งานล่าสุด') ? lastStr : `ออฟไลน์ล่าสุด ${lastStr}`, isOnline: false };
  }

  let lastDate: Date;
  if (lastStr.includes('วันนี้') || lastStr.includes('เมื่อวาน')) {
    const today = new Date();
    if (lastStr.includes('เมื่อวาน')) {
      today.setDate(today.getDate() - 1);
    }
    lastDate = today;
  } else {
    lastDate = new Date(lastStr);
  }

  if (isNaN(lastDate.getTime())) {
    return { label: `ออฟไลน์ล่าสุด ${lastStr}`, isOnline: false };
  }

  return formatWardMemberPresence(
    { uid: 'legacy', isOnline: true, lastSeen: lastDate.getTime() },
    null,
    Date.now()
  );
}
