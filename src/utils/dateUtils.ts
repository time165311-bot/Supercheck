/**
 * Timezone-safe date utilities locked to Asia/Bangkok (UTC+7).
 * Prevents UTC midnight off-by-1-day edge cases in expiry calculations.
 */

export const BANGKOK_TIME_ZONE = 'Asia/Bangkok';

/**
 * Returns current calendar date in Asia/Bangkok as "YYYY-MM-DD".
 */
export function getBangkokTodayIso(): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: BANGKOK_TIME_ZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());

    const year = parts.find((p) => p.type === 'year')?.value;
    const month = parts.find((p) => p.type === 'month')?.value;
    const day = parts.find((p) => p.type === 'day')?.value;
    if (year && month && day) {
      return `${year}-${month}-${day}`;
    }
  } catch {
    // Fallback below
  }
  const nowUtcMs = Date.now() + 7 * 60 * 60 * 1000;
  return new Date(nowUtcMs).toISOString().slice(0, 10);
}

/**
 * Returns current timestamp in Bangkok ISO-like string or UTC ISO string.
 */
export function getBangkokYearCE(): number {
  return parseInt(getBangkokTodayIso().slice(0, 4), 10) || new Date().getFullYear();
}

/**
 * Parses common Thai Buddhist Era / Gregorian / short date formats into canonical "YYYY-MM-DD".
 * Supported inputs:
 * - "YYYY-MM-DD" (CE or BE >= 2400)
 * - "DD/MM/YYYY", "DD-MM-YYYY", "DD.MM.YYYY" (2-digit or 4-digit, CE or BE)
 * - "MM/YYYY", "MM/YY", "MM-YYYY" (normalized to first day of month "-01")
 */
export function normalizeExpDateToIso(expStr?: string | null): string {
  if (!expStr) return '';
  const raw = String(expStr).trim();
  if (!raw || raw === '-' || raw === 'null' || raw === 'undefined') return '';

  const normalizeYear = (yNum: number): number => {
    if (yNum >= 2400) return yNum - 543; // Full BE e.g. 2570 -> 2027
    if (yNum < 100) {
      // Heuristic: >= 55 usually short Thai BE e.g. 69, 70, 71 -> 2569 - 543 = 2026
      return yNum >= 55 ? 2500 + yNum - 543 : 2000 + yNum;
    }
    return yNum;
  };

  // 1. YYYY-MM-DD (or YYYY/MM/DD)
  const isoMatch = raw.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (isoMatch) {
    const year = normalizeYear(parseInt(isoMatch[1], 10));
    const month = parseInt(isoMatch[2], 10);
    const day = parseInt(isoMatch[3], 10);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  // 1b. YYYY-MM or YYYY/MM (normalized to first day of month "-01")
  const ymMatch = raw.match(/^(\d{4})[-/.](\d{1,2})$/);
  if (ymMatch) {
    const year = normalizeYear(parseInt(ymMatch[1], 10));
    const month = parseInt(ymMatch[2], 10);
    if (month >= 1 && month <= 12) {
      return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-01`;
    }
  }


  // 2. DD/MM/YYYY or DD/MM/YY
  const dmyMatch = raw.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
  if (dmyMatch) {
    const day = parseInt(dmyMatch[1], 10);
    const month = parseInt(dmyMatch[2], 10);
    const year = normalizeYear(parseInt(dmyMatch[3], 10));
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  // 3. MM/YYYY or MM/YY
  const myMatch = raw.match(/^(\d{1,2})[-/.](\d{2,4})$/);
  if (myMatch) {
    const month = parseInt(myMatch[1], 10);
    const year = normalizeYear(parseInt(myMatch[2], 10));
    if (month >= 1 && month <= 12) {
      return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-01`;
    }
  }

  // 4. Thai short/full month names e.g. "15 ม.ค. 70", "ส.ค. 2571", "ต.ค. 69"
  const thaiMonths: Array<[RegExp, number]> = [
    [/ม\.ค\.|มกราคม/, 1],
    [/ก\.พ\.|กุมภาพันธ์/, 2],
    [/มี\.ค\.|มีนาคม/, 3],
    [/เม\.ย\.|เมษายน/, 4],
    [/พ\.ค\.|พฤษภาคม/, 5],
    [/มิ\.ย\.|มิถุนายน/, 6],
    [/ก\.ค\.|กรกฎาคม/, 7],
    [/ส\.ค\.|สิงหาคม/, 8],
    [/ก\.ย\.|กันยายน/, 9],
    [/ต\.ค\.|ตุลาคม/, 10],
    [/พ\.ย\.|พฤศจิกายน/, 11],
    [/ธ\.ค\.|ธันวาคม/, 12],
  ];
  for (const [rx, mNum] of thaiMonths) {
    if (rx.test(raw)) {
      const dmY = raw.match(/(\d{1,2})?\s*(?:ม\.ค\.|ก\.พ\.|มี\.ค\.|เม\.ย\.|พ\.ค\.|มิ\.ย\.|ก\.ค\.|ส\.ค\.|ก\.ย\.|ต\.ค\.|พ\.ย\.|ธ\.ค\.|มกราคม|กุมภาพันธ์|มีนาคม|เมษายน|พฤษภาคม|มิถุนายน|กรกฎาคม|สิงหาคม|กันยายน|ตุลาคม|พฤศจิกายน|ธันวาคม)\s*[-/.]?\s*(\d{2,4})/);
      if (dmY && dmY[2]) {
        const dNum = dmY[1] ? Math.min(31, Math.max(1, parseInt(dmY[1], 10))) : 1;
        const yNum = normalizeYear(parseInt(dmY[2], 10));
        return `${String(yNum).padStart(4, '0')}-${String(mNum).padStart(2, '0')}-${String(dNum).padStart(2, '0')}`;
      }
    }
  }

  return '';
}

/**
 * Computes exact whole-day difference (expiryDate - bangkokToday) without UTC timezone drift.
 * Positive = days until expiry, 0 = expires today in Bangkok, Negative = expired N days ago.
 */
export function diffDaysFromBangkokToday(dateStr?: string | null): number | null {
  const iso = normalizeExpDateToIso(dateStr);
  if (!iso) return null;

  const [y, m, d] = iso.split('-').map(Number);
  const [by, bm, bd] = getBangkokTodayIso().split('-').map(Number);
  if (!y || !m || !d || !by || !bm || !bd) return null;

  const expUtcMidnight = Date.UTC(y, m - 1, d);
  const bkkUtcMidnight = Date.UTC(by, bm - 1, bd);
  return Math.round((expUtcMidnight - bkkUtcMidnight) / (1000 * 60 * 60 * 24));
}

/**
 * Checks whether an expiration date falls within the current Bangkok calendar year.
 */
export function isCurrentYearExpBangkok(dateStr?: string | null): boolean {
  const iso = normalizeExpDateToIso(dateStr);
  const currentYear = getBangkokYearCE();
  if (iso) {
    return parseInt(iso.slice(0, 4), 10) === currentYear;
  }
  if (!dateStr) return false;
  const raw = String(dateStr).trim();
  const currentBE = currentYear + 543;
  return raw.includes(String(currentYear)) || raw.includes(String(currentBE));
}

export const THAI_SHORT_MONTHS_BE = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.',
] as const;

/**
 * Returns current Bangkok date details including CE ISO and Thai BE formats.
 */
export function getBangkokTodayBE(): {
  iso: string;
  dmyBE: string;
  thaiShortBE: string;
  yearCE: number;
  yearBE: number;
} {
  const iso = getBangkokTodayIso();
  const [y, m, d] = iso.split('-').map(Number);
  const yearCE = y || new Date().getFullYear();
  const yearBE = yearCE + 543;
  const monthIdx = Math.max(0, Math.min(11, (m || 1) - 1));
  const dd = String(d || 1).padStart(2, '0');
  const mm = String(m || 1).padStart(2, '0');
  return {
    iso,
    dmyBE: `${dd}/${mm}/${yearBE}`,
    thaiShortBE: `${d || 1} ${THAI_SHORT_MONTHS_BE[monthIdx]} ${yearBE}`,
    yearCE,
    yearBE,
  };
}

/**
 * Formats any supported expiry date (ISO CE, DMY CE/BE, MM/YY) to "DD/MM/YYYY" in Buddhist Era (+543).
 */
export function formatIsoToThaiDmyBE(expStr?: string | null): string {
  const iso = normalizeExpDateToIso(expStr);
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || m < 1 || m > 12 || d < 1 || d > 31) return '';
  const yearBE = y < 2400 ? y + 543 : y;
  return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${yearBE}`;
}

/**
 * Formats any supported expiry date to "D ม.ค. 2571" in Buddhist Era (+543).
 */
export function formatIsoToThaiShortBE(expStr?: string | null): string {
  const iso = normalizeExpDateToIso(expStr);
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || m < 1 || m > 12 || d < 1 || d > 31) return '';
  const yearBE = y < 2400 ? y + 543 : y;
  return `${d} ${THAI_SHORT_MONTHS_BE[m - 1]} ${yearBE}`;
}

/**
 * Formats an expiry string (single date, multi sub-exp string, or inline ISO date) into Buddhist Era (+543) for UI/chat display.
 */
export function formatAnyExpDisplayBE(expStr?: string | null): string {
  if (!expStr) return '';
  const raw = String(expStr).trim();
  if (!raw || raw === '-' || /^no\s*exp$/i.test(raw) || /ไม่มี|ไม่ระบุ/i.test(raw) || raw === 'null' || raw === 'undefined') {
    return '';
  }
  const directBE = formatIsoToThaiDmyBE(raw);
  if (directBE) return directBE;

  // Convert any embedded ISO dates (YYYY-MM-DD, YYYY-MM) and Gregorian DMY dates (DD/MM/YYYY CE)
  return raw
    .replace(/\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/g, (_match, yStr, mStr, dStr) => {
      const yNum = parseInt(yStr, 10);
      const mNum = parseInt(mStr, 10);
      const dNum = parseInt(dStr, 10);
      if (mNum < 1 || mNum > 12 || dNum < 1 || dNum > 31) return _match;
      const yearBE = yNum < 2400 ? yNum + 543 : yNum;
      return `${String(dNum).padStart(2, '0')}/${String(mNum).padStart(2, '0')}/${yearBE}`;
    })
    .replace(/\b(\d{4})[-/.](\d{1,2})\b(?![-/.]\d)/g, (_match, yStr, mStr) => {
      const yNum = parseInt(yStr, 10);
      const mNum = parseInt(mStr, 10);
      if (mNum < 1 || mNum > 12) return _match;
      const yearBE = yNum < 2400 ? yNum + 543 : yNum;
      return `01/${String(mNum).padStart(2, '0')}/${yearBE}`;
    })
    .replace(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})\b/g, (_match, dStr, mStr, yStr) => {
      const dNum = parseInt(dStr, 10);
      const mNum = parseInt(mStr, 10);
      const yNum = parseInt(yStr, 10);
      if (mNum < 1 || mNum > 12 || dNum < 1 || dNum > 31) return _match;
      const yearBE = yNum >= 1900 && yNum < 2400 ? yNum + 543 : yNum;
      return `${String(dNum).padStart(2, '0')}/${String(mNum).padStart(2, '0')}/${yearBE}`;
    });
}

/**
 * Parses common Thai Buddhist Era / Gregorian / short date formats into a local Date
 * normalized cleanly to calendar year/month/day without shifting by UTC timezone offsets.
 */
export function parseBangkokDate(dateStr?: string | null): Date | null {
  const iso = normalizeExpDateToIso(dateStr);
  if (iso) {
    const [y, m, d] = iso.split('-').map(Number);
    if (y && m && d) {
      const dt = new Date(y, m - 1, d);
      return isNaN(dt.getTime()) ? null : dt;
    }
  }
  if (!dateStr || !dateStr.trim() || dateStr === '-' || /no\s*exp/i.test(dateStr) || /ไม่มี/i.test(dateStr)) {
    return null;
  }
  const fallback = new Date(dateStr.trim());
  return isNaN(fallback.getTime()) ? null : fallback;
}


