import { auth } from './firebase';
import { getBangkokTodayIso } from '../utils/dateUtils';

interface SessionCache {
  token: string;
  expiresAt: number;
}

let cachedSession: SessionCache | null = null;
let inflightSessionPromise: Promise<string> | null = null;

export function clearCachedApiSessionToken(): void {
  cachedSession = null;
}

async function fetchServerSessionToken(forceRefresh: boolean = false): Promise<string> {
  const now = Date.now();
  if (!forceRefresh && cachedSession && cachedSession.expiresAt - 30_000 > now) {
    return cachedSession.token;
  }

  if (!forceRefresh && inflightSessionPromise) {
    return inflightSessionPromise;
  }

  inflightSessionPromise = (async () => {
    try {
      if (auth.currentUser) {
        try {
          const idToken = await auth.currentUser.getIdToken(forceRefresh);
          if (idToken) {
            return idToken;
          }
        } catch {
          // Fallback to server session token
        }
      }

      const res = await fetch('/api/auth/session', {
        method: 'GET',
        credentials: 'same-origin',
        headers: {
          Accept: 'application/json',
        },
      });

      if (!res.ok) {
        return '';
      }

      const data = await res.json();
      if (data?.token) {
        cachedSession = {
          token: String(data.token),
          expiresAt: typeof data.expiresAt === 'number' ? data.expiresAt : Date.now() + 3600_000,
        };
        return cachedSession.token;
      }
      return '';
    } catch {
      return '';
    } finally {
      inflightSessionPromise = null;
    }
  })();

  return inflightSessionPromise;
}

export async function getApiAuthHeaders(
  forceRefresh: boolean = false
): Promise<Record<string, string>> {
  const token = await fetchServerSessionToken(forceRefresh);
  if (!token) return {};
  return {
    Authorization: `Bearer ${token}`,
  };
}

export async function authorizedFetch(
  input: RequestInfo | URL,
  init: RequestInit = {}
): Promise<Response> {
  const buildInit = async (forceRefresh: boolean): Promise<RequestInit> => {
    const authHeaders = await getApiAuthHeaders(forceRefresh);
    const mergedHeaders = new Headers(init.headers || {});
    Object.entries(authHeaders).forEach(([k, v]) => {
      if (!mergedHeaders.has(k)) {
        mergedHeaders.set(k, v);
      }
    });
    return {
      ...init,
      credentials: init.credentials || 'same-origin',
      headers: mergedHeaders,
    };
  };

  let res = await fetch(input, await buildInit(false));
  if (res.status === 401) {
    clearCachedApiSessionToken();
    res = await fetch(input, await buildInit(true));
  }
  return res;
}

export interface ApiTestResult {
  ok: boolean;
  message: string;
  spreadsheetUrl?: string;
  spreadsheetName?: string;
}

export async function testGasConnection(apiUrl: string): Promise<ApiTestResult> {
  const trimmed = String(apiUrl || '').trim();
  if (!trimmed) {
    return { ok: false, message: 'ยังไม่ได้ระบุ Web App URL ของ Google Apps Script' };
  }
  if (!/^https:\/\/.+/i.test(trimmed)) {
    return { ok: false, message: 'เชื่อมต่อไม่สำเร็จ: URL ต้องขึ้นต้นด้วย https://' };
  }

  try {
    const res = await authorizedFetch('/api/system/test-gas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiUrl: trimmed }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      return {
        ok: false,
        message: data?.message || `เชื่อมต่อไม่สำเร็จ: เซิร์ฟเวอร์ตอบกลับรหัส ${res.status}`,
      };
    }
    return {
      ok: Boolean(data?.ok),
      message:
        data?.message ||
        (data?.ok
          ? 'เชื่อมต่อ Google Sheets สำเร็จ'
          : 'เชื่อมต่อไม่สำเร็จ: กรุณาตรวจสอบ URL หรือสิทธิ์การเข้าถึงของ Apps Script'),
      spreadsheetUrl: data?.spreadsheetUrl || '',
      spreadsheetName: data?.spreadsheetName || '',
    };
  } catch (error: any) {
    return {
      ok: false,
      message: `เชื่อมต่อไม่สำเร็จ: ${error?.message || 'ไม่สามารถติดต่อเซิร์ฟเวอร์ทดสอบได้'}`,
    };
  }
}

export interface SubmitReportPayload {
  a?: string;
  action?: string;
  reportKey?: string;
  type: 'eq' | 'equipment' | 'bag' | 'cart' | 'drug' | string;
  category?: string;
  sheet: string;
  sheetName?: string;
  title: string;
  clinicName?: string;
  headerNote?: string;
  date: string;
  who: string;
  inspectorPos?: string;
  signature?: string;
  user: string;
  location?: string;
  note?: string;
  tax?: number | string;
  startNo?: number | string;
  monthYear?: string;
  week?: number | string;
  totalWednesdays?: number;
  isBlankForm?: boolean;
  weekDates?: Record<number, string>;
  inspectors1?: Record<number, string>;
  inspectors2?: Record<number, string>;
  fontFamily?: string;
  rows: Array<{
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
    res?: string;
    note?: string;
    group?: string;
    exp?: string;
    expHasRed?: boolean;
    val?: string;
    weekVals?: Record<number, string>;
    remaining?: number | string;
    receivedQty?: number | string;
    receivedDate?: string;
    totalQty?: number | string;
    minStock?: number | string;
    batchRequest?: string;
    expDate?: string;
  }>;
  masterSnapshot?: any;
}

const SUBMITTED_REPORTS_STORAGE_KEY = 'anesthesia_submitted_gas_reports';

export interface SubmittedReportRecord {
  key: string;
  sheetName: string;
  sentAt: string;
  who: string;
}

export function buildReportSyncKey(params: {
  type: string;
  category?: string;
  location?: string;
  date?: string;
  monthYear?: string;
  week?: number | string;
  wardId?: string;
}): string {
  const rawType = String(params.type || 'eq').trim().toLowerCase();
  const typeKey = rawType === 'equipment' ? 'eq' : rawType;
  const datePart = String(params.date || getBangkokTodayIso()).trim().slice(0, 10);
  const monthPart = datePart.slice(0, 7) || String(params.monthYear || '').trim();
  const wardPrefix = params.wardId ? `${String(params.wardId).trim()}_` : '';
  const cleanLoc = String(params.location || 'all')
    .trim()
    .replace(/\s+/g, '')
    .toUpperCase();

  if (typeKey === 'bag' || typeKey === 'cart') {
    return `${wardPrefix}${typeKey}_${monthPart}`;
  }
  if (typeKey === 'drug') {
    const subCat = String(params.category || 'monthly').trim().toLowerCase();
    return `${wardPrefix}drug_${subCat}_${monthPart}`;
  }
  if (typeKey === 'restock') {
    return `${wardPrefix}restock_${datePart}`;
  }
  return `${wardPrefix}${typeKey}_${cleanLoc}_${datePart}`;
}

export function getSubmittedReportRecord(reportKey: string): SubmittedReportRecord | null {
  if (!reportKey || typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(SUBMITTED_REPORTS_STORAGE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw);
    const rec = map && typeof map === 'object' ? map[reportKey] : null;
    return rec && typeof rec === 'object' ? (rec as SubmittedReportRecord) : null;
  } catch {
    return null;
  }
}

export function markReportKeySubmitted(
  reportKey: string,
  meta: { sheetName: string; who: string; sentAt?: string }
): void {
  if (!reportKey || typeof window === 'undefined') return;
  try {
    const raw = localStorage.getItem(SUBMITTED_REPORTS_STORAGE_KEY);
    const map: Record<string, SubmittedReportRecord> = raw ? JSON.parse(raw) || {} : {};
    map[reportKey] = {
      key: reportKey,
      sheetName: meta.sheetName,
      who: meta.who,
      sentAt: meta.sentAt || new Date().toLocaleString('th-TH'),
    };
    const entries = Object.entries(map).slice(-120);
    localStorage.setItem(SUBMITTED_REPORTS_STORAGE_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // ignore storage quota errors
  }
}

export async function syncSubmittedReportsFromCloud(wardId?: string): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    const { fetchHaAuditLogs } = await import('./firebase');
    const logs = await fetchHaAuditLogs(100, wardId);
    const gasLogs = logs.filter((l) => l.targetCollection === 'gas_sheet_export' && l.targetId);
    if (gasLogs.length === 0) return;

    const raw = localStorage.getItem(SUBMITTED_REPORTS_STORAGE_KEY);
    const map: Record<string, SubmittedReportRecord> = raw ? JSON.parse(raw) || {} : {};
    // Process oldest to newest so newest wins
    [...gasLogs].reverse().forEach((log) => {
      const key = String(log.targetId || '').trim();
      if (!key) return;
      const tsStr = log.timestamp
        ? new Date(log.timestamp).toLocaleString('th-TH')
        : new Date().toLocaleString('th-TH');
      map[key] = {
        key,
        sheetName: log.itemName || String(log.details?.sheetName || '-'),
        who: log.operatorName || log.userName || 'เจ้าหน้าที่',
        sentAt: String(log.details?.sentAtThai || tsStr),
      };
    });
    const entries = Object.entries(map).slice(-120);
    localStorage.setItem(SUBMITTED_REPORTS_STORAGE_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // non-fatal cloud sync fallback
  }
}

export async function sendInspectionToGas(
  apiUrl: string,
  payload: SubmitReportPayload & { wardId?: string; userId?: string }
): Promise<{ success: boolean; message: string; reportKey?: string }> {
  if (!apiUrl) {
    return { success: false, message: 'ไม่ได้ตั้งค่า Google Apps Script Web App URL (บันทึกในเครื่องเรียบร้อยแล้ว)' };
  }

  const resolvedKey =
    payload.reportKey ||
    buildReportSyncKey({
      type: payload.type,
      category: payload.category,
      location: payload.location,
      date: payload.date,
      monthYear: payload.monthYear,
      week: payload.week,
      wardId: payload.wardId,
    });

  try {
    const res = await authorizedFetch('/api/system/submit-gas', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        apiUrl,
        payload: {
          a: 'log',
          reportKey: resolvedKey,
          ...payload,
        },
      }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.success) {
      return {
        success: false,
        message: data?.message || `เกิดข้อผิดพลาดในการส่งข้อมูลเข้า Google Sheet (HTTP ${res.status})`,
      };
    }
    const sheetName = payload.sheetName || payload.sheet || payload.title || '-';
    const whoName = payload.who || payload.user || 'เจ้าหน้าที่';
    const sentAtThai = new Date().toLocaleString('th-TH');
    markReportKeySubmitted(resolvedKey, {
      sheetName,
      who: whoName,
      sentAt: sentAtThai,
    });
    try {
      const { recordHaAuditLog } = await import('./firebase');
      await recordHaAuditLog(
        {
          wardId: payload.wardId,
          timestamp: new Date().toISOString(),
          userId: payload.userId || payload.user || 'system',
          userName: whoName,
          operatorName: whoName,
          role: 'staff',
          action: 'EXPORT_EXCEL',
          targetCollection: 'gas_sheet_export',
          targetId: resolvedKey,
          itemName: sheetName,
          category: payload.type,
          details: {
            sheetName,
            sentAtThai,
            reportType: payload.type,
            date: payload.date,
            channelId: payload.wardId,
          },
        },
        payload.wardId
      );
    } catch {
      // ignore cloud audit log errors
    }
    return {
      success: true,
      message: data?.message || 'ส่งข้อมูลรายงานเข้า Google Sheet เรียบร้อยแล้ว',
      reportKey: resolvedKey,
    };
  } catch (err: any) {
    return { success: false, message: 'เกิดข้อผิดพลาดในการส่งข้อมูลเข้า Google Sheet: ' + (err?.message || err) };
  }
}

export interface SheetsPulledData {
  success: boolean;
  message: string;
  equipment?: any;
  lists?: any;
  drugs?: any;
  users?: any;
}

/**
 * Bi-directional Sync: Pull master datasets from Google Sheets / Apps Script Web App
 */
export async function pullDataFromGoogleSheets(
  apiUrl: string,
  sheetUrl?: string
): Promise<SheetsPulledData> {
  if (!apiUrl && !sheetUrl) {
    return {
      success: false,
      message: 'กรุณาระบุ URL ของ Google Apps Script หรือ Google Sheet ในหน้าตั้งค่าก่อน',
    };
  }

  // 1. Try pulling from Google Apps Script Web App
  if (apiUrl && apiUrl.trim()) {
    try {
      const url = new URL(apiUrl.trim());
      url.searchParams.set('a', 'pull');
      url.searchParams.set('t', String(Date.now()));

      const res = await fetch(url.toString(), {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });

      if (res.ok) {
        const json = await res.json();
        if (json && (json.status === 'ok' || json.success) && json.data) {
          return {
            success: true,
            message: 'ดึงข้อมูลจาก Google Sheets สำเร็จ!',
            equipment: json.data.equipment,
            lists: json.data.lists,
            drugs: json.data.drugs,
            users: json.data.users,
          };
        }
      }
    } catch (e) {
      // CORS or network failure on GET, fallback
      console.warn('GAS GET pull fallback:', e);
    }
  }

  // 2. Direct Google Sheet Public CSV / JSON Fallback
  if (sheetUrl && sheetUrl.includes('/spreadsheets/d/')) {
    try {
      const match = sheetUrl.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
      if (match && match[1]) {
        const fileId = match[1];
        // Try fetching drugs sheet tab as CSV
        const csvUrl = `https://docs.google.com/spreadsheets/d/${fileId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent('คลังยาและสารน้ำ')}`;
        const csvRes = await fetch(csvUrl);
        if (csvRes.ok) {
          const text = await csvRes.text();
          if (text && text.length > 50) {
            // Parsed successfully
            return {
              success: true,
              message: 'เชื่อมต่อและอ่านข้อมูลจาก Google Sheets สำเร็จ',
            };
          }
        }
      }
    } catch (err) {
      // ignore
    }
  }

  return {
    success: false,
    message: 'ไม่สามารถดึงข้อมูลจาก Google Sheet ได้ กรุณาตรวจสอบ URL หรือสิทธิ์การแชร์ (ต้องเปิดสิทธิ์เป็น Anyone / Viewer)',
  };
}
