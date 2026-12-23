import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
  OfficialReportItemRow,
  formatAcquiredDate,
  formatThaiDate,
  stripEmojis,
  isCurrentYearExp,
  parseSubExpItems,
  formatRealQuantity,
  cleanQuantityUnit,
  formatStrictCountableNumbers,
} from './OfficialReportModal';
import { getMonthAndYearThai } from './DrugInventoryReportPreview';
import { Calendar, User as UserIcon } from 'lucide-react';
import { User } from '../types';
import { getWednesdaysInfoForMonth } from '../utils/wednesdayUtils';
import {
  formatReadingDisplay,
  getDefaultCriteriaText,
  getItemQuantityClassification,
  getItemReadingConfig,
  getRealTargetCheckValue,
  isO2TankItem,
  isReadingBelowMin,
  sanitizeItemName,
  sortItemsNaturally,
} from '../utils/itemUtils';
import { escapeHtml } from '../utils/safeUtils';

export function getWeekOfMonth(dateStr?: string): number {
  if (!dateStr) return 1;
  const isoMatch = String(dateStr).match(/\d{4}[-/.]\d{1,2}[-/.](\d{1,2})/);
  if (isoMatch) {
    const day = parseInt(isoMatch[1], 10);
    if (day <= 7) return 1;
    if (day <= 14) return 2;
    if (day <= 21) return 3;
    if (day <= 28) return 4;
    return 5;
  }
  const dmyMatch = String(dateStr).match(/^(\d{1,2})/);
  if (dmyMatch) {
    const day = parseInt(dmyMatch[1], 10);
    if (day <= 7) return 1;
    if (day <= 14) return 2;
    if (day <= 21) return 3;
    if (day <= 28) return 4;
    return 5;
  }
  return 1;
}

export function formatShortDmy(dateStr?: string): string {
  if (!dateStr || dateStr === '-') return '';
  const isoMatch = String(dateStr).match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (isoMatch) {
    const y = parseInt(isoMatch[1], 10);
    const m = String(parseInt(isoMatch[2], 10)).padStart(2, '0');
    const d = String(parseInt(isoMatch[3], 10)).padStart(2, '0');
    const shortYear = String(y < 2400 ? y + 543 : y).slice(-2);
    return `${d}/${m}/${shortYear}`;
  }
  const dmyMatch = String(dateStr).match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if (dmyMatch) {
    const d = String(parseInt(dmyMatch[1], 10)).padStart(2, '0');
    const m = String(parseInt(dmyMatch[2], 10)).padStart(2, '0');
    const y = parseInt(dmyMatch[3], 10);
    const shortYear = String(y < 2400 ? y + 543 : y).slice(-2);
    return `${d}/${m}/${shortYear}`;
  }
  return dateStr;
}

export { getWednesdaysInfoForMonth, calculateWednesdaysForMonth } from '../utils/wednesdayUtils';

export interface EmergencyChecklistReportPreviewProps {
  type: 'bag' | 'cart' | string;
  title?: string;
  items: OfficialReportItemRow[];
  date?: string;
  inspector?: string;
  agencyName?: string;
  activeWeek?: number;
  onActiveWeekChange?: (week: number) => void;
  weekDates?: { [key: number]: string };
  onWeekDatesChange?: (dates: { [key: number]: string }) => void;
  weekItemValues?: { [itemKey: string]: { [week: number]: string } };
  onWeekItemValuesChange?: (values: { [itemKey: string]: { [week: number]: string } }) => void;
  signature?: string;
  currentUser?: User | null;
  isBlankForm?: boolean;
  expiryAlertDays?: number;
}

interface EmergencyPreviewItemRowProps {
  item: OfficialReportItemRow;
  idx: number;
  weeks: number[];
  currentWeek: number;
  isBlankForm: boolean;
  rowWeekCustomValues?: { [week: number]: string };
  onCellValChange: (itemKey: string, week: number, val: string) => void;
  expiryAlertDays: number;
}

const EmergencyPreviewItemRow = React.memo<EmergencyPreviewItemRowProps>(({
  item,
  idx,
  weeks,
  currentWeek,
  isBlankForm,
  rowWeekCustomValues,
  onCellValChange,
  expiryAlertDays,
}) => {
  const itemKey = `${item.name}|${item.code || ''}`;
  const isOk = item.res ? item.res.includes('ใช้งานได้') : (item as any).status === 'normal' || (item as any).checked;
  const isBad = item.res ? item.res.includes('ไม่ได้') : false;
  const isMiss = item.res ? item.res.includes('ไม่พบ') : false;

  const classification = getItemQuantityClassification({
    name: item.name,
    spec: item.spec,
    qty: item.qty,
    exp: item.exp,
    checkType: (item as any).checkType,
    subItems: (item as any).subItems,
    subExps: (item as any).subExps,
    subItemQuantities: (item as any).subItemQuantities,
  });

  let expStr = item.exp || (item as any).expDate || (item.note?.match(/Exp:\s*([^\s|]+)/)?.[1]) || '';
  if ((item as any).subExps && (item as any).subExps.length > 0 && (!expStr || !expStr.includes(','))) {
    expStr = (item as any).subExps
      .map((s: any) => {
        const isNo = s.hasNoExp || !s.exp || s.exp === '-' || String(s.exp).toLowerCase() === 'no exp';
        const dateVal = isNo ? '-' : s.exp;
        return s.label ? `${s.label.trim()}: ${dateVal}` : dateVal;
      })
      .join(', ');
  }

  const isO2Tank = isO2TankItem(item as any);
  const readingCfg = getItemReadingConfig(item as any);
  const realCheckVal = formatRealQuantity(item.qty, item.name, item.spec, item.exp, (item as any).subItemQuantities);
  const trimmedExp = String(expStr || '').trim();
  const isExpEmptyOrDash = !trimmedExp || trimmedExp === '-' || trimmedExp.toLowerCase() === 'no exp' || trimmedExp === 'null' || trimmedExp === 'undefined';
  const hasDateLikeExp = /\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}/.test(trimmedExp);
  const customCriteriaText =
    !isExpEmptyOrDash && !hasDateLikeExp && (Boolean(readingCfg) || isO2Tank || /[≥≤<>]/.test(trimmedExp))
      ? trimmedExp
      : isExpEmptyOrDash && isO2Tank
      ? (getDefaultCriteriaText(readingCfg) || 'แรงดัน ≥ 500 psi')
      : '';

  return (
    <tr className="report-perf-row" style={{ contentVisibility: 'auto', containIntrinsicSize: '40px' }}>
      <td
        className="border border-slate-300"
        style={{ textAlign: 'left', lineHeight: '1.4', padding: '6px 4px 6px 10px' }}
      >
        {idx + 1}. {sanitizeItemName(item.name || '-')}
      </td>
      <td
        className="border border-slate-300 font-bold text-center"
        style={{
          textAlign: 'center',
          whiteSpace: 'normal',
          overflowWrap: 'anywhere',
          wordBreak: 'break-word',
          lineHeight: '1.2',
          padding: '5px 3px',
          fontSize: '10px',
        }}
      >
        {(item as any).initialQtyText || (item as any).unitText || (item.qty && String(item.qty).trim() ? String(item.qty).trim() : '1')}
      </td>
      {weeks.map((w) => {
        const customVal = rowWeekCustomValues?.[w];
        const itemWeekVal = item.weekVals?.[w];
        const hasDefinedWeekVals =
          item.weekVals !== undefined &&
          Object.values(item.weekVals).some((v) => v !== undefined && String(v).trim() !== '');

        let displayVal = '';
        if (isBlankForm) {
          displayVal = '';
        } else if (customVal !== undefined && String(customVal).trim() !== '') {
          displayVal = String(customVal);
        } else if (itemWeekVal !== undefined && String(itemWeekVal).trim() !== '') {
          displayVal = String(itemWeekVal);
        } else if (currentWeek === w && item.weekVals === undefined && !hasDefinedWeekVals) {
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
            } else if ((item as any).subItemQuantities && (item as any).subItemQuantities.length > 1) {
              displayVal = (item as any).subItemQuantities.join(', ');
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
            displayVal = formatReadingDisplay(displayVal, readingCfg, true);
          } else if (classification.isType2) {
            const parts = displayVal.split(',').map((p) => p.trim());
            const isGeneric = parts.length > 0 && parts.every((p) => p === '1' || p === '✓');
            if (isGeneric) {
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

        const isValBad =
          displayVal === '✗' ||
          displayVal.toLowerCase() === 'fail' ||
          isReadingBelowMin(displayVal, readingCfg);
        const isValEmpty = displayVal === '' || displayVal === '-';
        const useMultilineInput =
          !isValEmpty &&
          (displayVal.includes('\n') || (Boolean(readingCfg) && (readingCfg!.count > 1 || displayVal.length >= 9)));

        return (
          <td
            key={w}
            className="border border-slate-300 p-0 text-center align-middle"
            style={{ textAlign: 'center', whiteSpace: 'normal', lineHeight: 1.2 }}
          >
            {isBlankForm ? (
              <div className="h-7"></div>
            ) : useMultilineInput ? (
              <textarea
                rows={Math.min(12, Math.max(2, displayVal.split('\n').length))}
                value={displayVal}
                placeholder="-"
                onChange={(e) => {
                  const normalized = e.target.value.replace(/\n+/g, ' ').replace(/\s+,/g, ',');
                  onCellValChange(itemKey, w, normalized);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    e.currentTarget.blur();
                  }
                }}
                className={`w-full text-center bg-transparent border-0 focus:ring-1 focus:ring-blue-500 rounded px-0.5 py-1 outline-none font-bold resize-none overflow-hidden leading-tight ${
                  isValBad ? 'text-rose-700 text-[9.5px]' : 'text-black text-[9.5px]'
                }`}
                style={{
                  color: isValBad ? '#be123c' : '#000000',
                  whiteSpace: 'normal',
                  lineHeight: 1.2,
                  minHeight: '28px',
                  display: 'block',
                }}
                title={`สัปดาห์ที่ ${w}`}
              />
            ) : (
              <input
                type="text"
                value={isValEmpty ? '' : displayVal}
                placeholder="-"
                onChange={(e) => onCellValChange(itemKey, w, e.target.value)}
                className={`w-full h-7 text-center bg-transparent border-0 focus:ring-1 focus:ring-blue-500 rounded px-0.5 outline-none font-bold ${
                  displayVal.length >= 12
                    ? 'text-[9px] tracking-tighter'
                    : displayVal.length >= 9
                    ? 'text-[9.5px] tracking-tight'
                    : isValBad
                    ? 'text-rose-700 text-xs'
                    : isValEmpty
                    ? 'text-slate-400 text-[11px]'
                    : 'text-black text-[11px]'
                }`}
                style={{ color: isValBad ? '#be123c' : isValEmpty ? '#94a3b8' : '#000000' }}
                title={`สัปดาห์ที่ ${w}`}
              />
            )}
          </td>
        );
      })}
      <td
        className="border border-slate-300 px-1.5 py-1 text-center align-middle"
        style={{
          textAlign: 'center',
          fontSize: '9.5pt',
          lineHeight: '1.25',
          whiteSpace: 'normal',
          overflowWrap: 'anywhere',
          wordBreak: 'break-word',
        }}
      >
        {isBlankForm ? (
          <span className="text-slate-300 font-normal">........................</span>
        ) : customCriteriaText ? (
          <span style={{ color: '#000000', fontWeight: 'normal' }}>{customCriteriaText}</span>
        ) : (() => {
            const subItems = parseSubExpItems(expStr, expiryAlertDays);
            if (subItems.length === 0) return '-';
            return (
              <div className="flex flex-col items-center justify-center gap-0.5 w-full">
                {subItems.map((sub, i) => (
                  <div
                    key={i}
                    className="w-full text-center"
                    style={{
                      color: sub.isRed ? '#DC2626' : '#000000',
                      fontWeight: sub.isRed ? 'bold' : 'normal',
                      whiteSpace: 'normal',
                      overflowWrap: 'anywhere',
                      wordBreak: 'break-word',
                    }}
                  >
                    {sub.label ? `${sub.label}: ${sub.formattedDate}` : sub.formattedDate}
                  </div>
                ))}
              </div>
            );
          })()}
      </td>
    </tr>
  );
});

export const EmergencyChecklistReportPreview: React.FC<EmergencyChecklistReportPreviewProps> = React.memo(({
  type,
  items = [],
  date: surveyDate = '',
  inspector = '',
  signature = '',
  agencyName = 'คลินิกงานบริการผู้ป่วยในวิสัญญี',
  activeWeek: propActiveWeek,
  onActiveWeekChange,
  weekDates: propWeekDates,
  onWeekDatesChange,
  weekItemValues: propWeekItemValues,
  onWeekItemValuesChange,
  currentUser = null,
  isBlankForm = false,
  expiryAlertDays = 90,
}) => {
  const inspectorRole = currentUser?.role === 'admin' ? 'ผู้ดูแลระบบ' : 'เจ้าหน้าที่';
  const rawInspector = (inspector || currentUser?.displayName || currentUser?.name || '-').trim();

  // Sanitize agencyName
  const cleanAgency = React.useMemo(() => {
    let a = String(agencyName || '').trim();
    a = a.replace(/^หน่วยงาน\s*:?\s*/g, '');
    a = a.replace(/^แบบฟอร์ม.*$/g, '');
    if (!a || a.includes('แบบฟอร์ม')) {
      a = 'คลินิกงานบริการผู้ป่วยในวิสัญญี';
    }
    return a;
  }, [agencyName]);

  // Dynamic Wednesday Calculation for selected month/year
  const wedInfo = useMemo(() => {
    return getWednesdaysInfoForMonth(surveyDate);
  }, [surveyDate]);

  const { dates: defaultWednesdays, totalWednesdays: actualWednesdays, monthNameThai, yearBE } = wedInfo;

  // Dynamic Wednesday Calculation for selected month/year
  const totalWednesdays = isBlankForm ? 5 : actualWednesdays;
  const weeks = useMemo(
    () => Array.from({ length: totalWednesdays }, (_, i) => i + 1),
    [totalWednesdays]
  );

  const currentWeek = useMemo(() => {
    const rawWk = propActiveWeek || getWeekOfMonth(surveyDate);
    return rawWk > totalWednesdays ? totalWednesdays : rawWk;
  }, [propActiveWeek, surveyDate, totalWednesdays]);

  const { month, year } = useMemo(() => {
    if (isBlankForm) {
      return { month: '....................................................', year: '............' };
    }
    if (monthNameThai && yearBE) {
      return { month: monthNameThai, year: String(yearBE) };
    }
    return getMonthAndYearThai(surveyDate);
  }, [monthNameThai, yearBE, surveyDate, isBlankForm]);

  const shortDate = formatShortDmy(surveyDate);

  const [internalWeekDates, setInternalWeekDates] = useState<{ [key: number]: string }>(() => {
    const initial: { [key: number]: string } = {};
    for (let wk = 1; wk <= 5; wk++) {
      initial[wk] = defaultWednesdays[wk] || '';
    }
    return initial;
  });

  const resolvedWeekDates = useMemo(() => {
    const dates = propWeekDates || internalWeekDates;
    const formatted: Record<number, string> = {};
    for (let wk = 1; wk <= totalWednesdays; wk++) {
      const d = dates[wk];
      const hasWeekVal = (items || []).some((it) => {
        const key = `${it.name}|${it.code || ''}`;
        const custom = propWeekItemValues?.[key]?.[wk];
        return Boolean((custom && String(custom).trim() !== '' && custom !== '-') || (it.weekVals?.[wk] && String(it.weekVals[wk]).trim() !== '' && it.weekVals[wk] !== '-'));
      });
      if (isBlankForm) {
        formatted[wk] = '...../...../.....';
      } else if (d && d.trim() && d !== '-' && !d.includes('....') && (hasWeekVal || wk === currentWeek)) {
        formatted[wk] = formatShortDmy(d);
      } else if (hasWeekVal || wk === currentWeek) {
        formatted[wk] = defaultWednesdays[wk] || shortDate || '-';
      } else {
        formatted[wk] = '-';
      }
    }
    return formatted;
  }, [propWeekDates, internalWeekDates, defaultWednesdays, totalWednesdays, isBlankForm, items, propWeekItemValues, currentWeek, shortDate]);

  const handleDateChange = (wk: number, val: string) => {
    const updated = { ...resolvedWeekDates, [wk]: val };
    if (onWeekDatesChange) {
      onWeekDatesChange(updated);
    } else {
      setInternalWeekDates(updated);
    }
  };

  const [internalWeekValues, setInternalWeekValues] = useState<{ [itemKey: string]: { [week: number]: string } }>({});
  const resolvedWeekValues = propWeekItemValues || internalWeekValues;

  const defaultInspector1 = (inspector || currentUser?.displayName || currentUser?.name || '').trim();
  const [inspectors1, setInspectors1] = useState<{ [week: number]: string }>(() => {
    const init: { [week: number]: string } = {};
    for (let w = 1; w <= 5; w++) init[w] = defaultInspector1;
    return init;
  });

  useEffect(() => {
    setInspectors1((prev) => {
      const next = { ...prev };
      for (let w = 1; w <= 5; w++) {
        if (!next[w] || next[w] === '-' || next[w] === 'ผู้ดูแลระบบ (Admin)') {
          next[w] = defaultInspector1;
        }
      }
      return next;
    });
  }, [defaultInspector1]);

  const [inspectors2, setInspectors2] = useState<{ [week: number]: string }>({
    1: '', 2: '', 3: '', 4: '', 5: '',
  });

  const handleCellValChange = useCallback((itemKey: string, week: number, val: string) => {
    if (onWeekItemValuesChange) {
      const updated = {
        ...resolvedWeekValues,
        [itemKey]: {
          ...(resolvedWeekValues[itemKey] || {}),
          [week]: val,
        },
      };
      onWeekItemValuesChange(updated);
    } else {
      setInternalWeekValues((prev) => ({
        ...prev,
        [itemKey]: {
          ...(prev[itemKey] || {}),
          [week]: val,
        },
      }));
    }
  }, [resolvedWeekValues, onWeekItemValuesChange]);

  const headingTitle =
    type === 'cart'
      ? `ตารางตรวจเช็ครถ Emergency ประจำเดือน ${month} พ.ศ. ${year}`
      : `ตารางตรวจเช็คกระเป๋า Emergency ประจำเดือน ${month} พ.ศ. ${year}`;

  const cleanTypeItems = React.useMemo(() => {
    const seen = new Set<string>();
    return (items || []).filter((item) => {
      if (!item || !item.name) return false;
      const codeUpper = String(item.code || '').toUpperCase();
      const locLower = String(item.location || '').toLowerCase();
      if (codeUpper.startsWith('DRUG-') || codeUpper.startsWith('EQ-') || locLower.startsWith('or ') || locLower.includes('คลังยา')) {
        return false;
      }
      if (type === 'bag' && locLower.includes('รถฉุกเฉิน')) {
        return false;
      }
      const dedupeKey = `${item.group || ''}|${item.name}|${item.code || ''}`;
      if (seen.has(dedupeKey)) return false;
      seen.add(dedupeKey);
      return true;
    });
  }, [items, type]);

  const groupedItems = React.useMemo(() => {
    const groups: { [g: string]: OfficialReportItemRow[] } = {};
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

    // Natural Sort within each group
    Object.keys(groups).forEach((gName) => {
      groups[gName] = sortItemsNaturally(groups[gName]);
    });

    return groups;
  }, [cleanTypeItems]);

  const colWidths = useMemo(() => {
    if (totalWednesdays === 4) {
      return { item: '31%', qty: '11%', week: '9.5%', exp: '20%' };
    }
    return { item: '26%', qty: '10.5%', week: '8.7%', exp: '20%' };
  }, [totalWednesdays]);

  return (
    <div
      className="a4-page-sheet a4-print-container paper-preview sheet-preview isolate !bg-white !text-black"
      style={{
        width: '100%',
        margin: '0 auto',
        padding: '8px 16px',
        boxSizing: 'border-box',
        overflow: 'visible',
        background: '#ffffff',
        borderRadius: '8px',
        backgroundColor: '#ffffff',
        color: '#000000',
        fontFamily: "'TH Sarabun PSK', 'Sarabun', Tahoma, sans-serif",
      }}
    >
      <style>{`
        .a4-print-container table {
          background-color: #ffffff;
          color: #000000;
          border-color: #cbd5e1;
          border-collapse: collapse;
        }
        .a4-print-container th,
        .a4-print-container td {
          color: #000000;
          border-color: #cbd5e1;
          white-space: normal;
          word-break: keep-all;
          padding: 6px 4px;
          line-height: 1.3;
          font-size: 11px;
          vertical-align: middle;
        }
        .a4-print-container .nowrap {
          white-space: nowrap !important;
        }
        .a4-print-container th,
        .a4-print-container thead tr,
        .a4-print-container tfoot tr {
          background-color: #f1f5f9 !important;
          color: #000000 !important;
        }
        .a4-print-container input {
          background-color: transparent !important;
          color: #000000 !important;
        }
        .a4-print-container input::placeholder {
          color: #94a3b8 !important;
        }
      `}</style>

      {/* Week Selector Toolbar */}
      <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-200 flex-wrap gap-2 text-xs">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="font-bold text-neutral-700 mr-1 flex items-center gap-1">
            <Calendar className="w-3.5 h-3.5 text-neutral-700" />
            รอบสัปดาห์ที่ตรวจ ({totalWednesdays} สัปดาห์):
          </span>
          {weeks.map((w) => (
            <button
              key={w}
              type="button"
              onClick={() => onActiveWeekChange && onActiveWeekChange(w)}
              className={`px-2.5 py-1 rounded font-semibold transition cursor-pointer text-xs ${
                currentWeek === w
                  ? 'bg-neutral-900 text-white shadow-xs'
                  : 'bg-neutral-100 hover:bg-neutral-200 text-neutral-700'
              }`}
            >
              สัปดาห์ที่ {w} {currentWeek === w ? '✓' : ''}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3 text-xs text-slate-600 font-medium">
          <span>
            จำนวนรวม: <b>{cleanTypeItems.length}</b> รายการ
          </span>
          <span className="text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 font-semibold">
            รอบตรวจสัปดาห์ที่ {currentWeek} ({resolvedWeekDates[currentWeek] || shortDate || '-'})
          </span>
        </div>
      </div>

      {/* 1. Header Layout */}
      <div className="text-center mb-2" style={{ backgroundColor: '#ffffff', background: '#ffffff', overflow: 'visible', textAlign: 'center', width: '100%', margin: '0 auto 6px auto' }}>
        <h2 className="text-2xl font-bold tracking-wide" style={{ fontSize: '18pt', color: '#000000', lineHeight: '1.3', overflow: 'visible', fontWeight: 'bold', margin: 0 }}>
          {headingTitle}
        </h2>
      </div>

      <div className="flex justify-between items-center text-sm font-medium mb-2.5" style={{ fontSize: '12px', color: '#000000', backgroundColor: '#ffffff', background: '#ffffff', overflow: 'visible', display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', marginBottom: '8px' }}>
        <div>
          <span style={{ color: '#000000', lineHeight: '1.4', fontWeight: 'bold', fontSize: '12pt' }}>
            หน่วยงาน/วอร์ด: {isBlankForm ? '....................................................' : cleanAgency}
          </span>
        </div>
        <div className="flex items-center gap-4" style={{ display: 'flex', gap: '24px' }}>
          <span className="flex items-center gap-1" style={{ color: '#000000', lineHeight: '1.4' }}>
            <Calendar className="w-4 h-4" style={{ color: '#000000' }} />
            {isBlankForm 
              ? 'ประจำเดือน: ............................................ พ.ศ. ............'
              : `ประจำเดือน: ${month} พ.ศ. ${year}`}
          </span>
          {!isBlankForm && inspector && (
            <span className="flex items-center gap-1 font-medium" style={{ color: '#000000', lineHeight: '1.4' }}>
              <UserIcon className="w-4 h-4" style={{ color: '#000000' }} />
              ผู้ตรวจ: {inspector}
            </span>
          )}
        </div>
      </div>

      <div style={{ width: '100%', boxSizing: 'border-box', overflow: 'hidden' }}>
      <table
        className="border-collapse border border-slate-400"
        style={{
          width: '100%',
          tableLayout: 'fixed',
          borderCollapse: 'collapse',
          fontSize: '10.5px',
          lineHeight: '1.35',
          color: '#000000',
          backgroundColor: '#ffffff',
          margin: '0 auto'
        }}
      >
        <colgroup>
          <col style={{ width: colWidths.item }} />
          <col style={{ width: colWidths.qty }} />
          {weeks.map((w) => (
            <col key={`col_wk_${w}`} style={{ width: colWidths.week }} />
          ))}
          <col style={{ width: colWidths.exp }} />
        </colgroup>
        <thead>
          <tr className="font-bold text-center" style={{ fontSize: '10pt', backgroundColor: '#f1f5f9', color: '#000000' }}>
            {/* Col 1: รายการ */}
            <th
              rowSpan={2}
              className="border border-slate-400"
              style={{ textAlign: 'center', verticalAlign: 'middle', padding: '5px 4px', lineHeight: '1.3' }}
            >
              รายการ
            </th>
            {/* Col 2: จำนวนตั้งต้น */}
            <th
              rowSpan={2}
              className="border border-slate-400"
              style={{ textAlign: 'center', verticalAlign: 'middle', padding: '5px 2px', lineHeight: '1.25' }}
            >
              จำนวนตั้งต้น
            </th>
            {/* Col 3: สัปดาห์ที่ตรวจ (Colspan dynamically 4 or 5) */}
            <th
              colSpan={totalWednesdays}
              className="border border-slate-400"
              style={{ verticalAlign: 'middle', lineHeight: '1.3', padding: '5px 2px', textAlign: 'center' }}
            >
              สัปดาห์ที่ตรวจ
            </th>
            {/* Col 4: วันหมดอายุ (EXP) */}
            <th
              rowSpan={2}
              className="border border-slate-400"
              style={{ textAlign: 'center', verticalAlign: 'middle', padding: '5px 3px', lineHeight: '1.25' }}
            >
              วันหมดอายุ (EXP)
            </th>
          </tr>
          {/* Header Row 2: dynamic weeks header */}
          <tr className="text-center text-xs" style={{ fontSize: '9pt', backgroundColor: '#f1f5f9', color: '#000000' }}>
            {weeks.map((w) => {
              const wkDate = resolvedWeekDates[w] || '-';
              return (
                <th
                  key={w}
                  className="border border-slate-400 px-0.5 py-1 text-center font-bold"
                  style={{ backgroundColor: '#f1f5f9', color: '#0f172a' }}
                >
                  <div className="font-bold text-[10px] text-black leading-tight">สัปดาห์ที่ {w}</div>
                  <div style={{ color: '#0f172a', fontSize: '9px', fontWeight: 600 }}>
                    {isBlankForm ? '.../.../...' : wkDate}
                  </div>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {Object.entries(groupedItems).map(([gName, groupRows], gIdx) => (
            <React.Fragment key={gName || gIdx}>
              {/* Category Banner Row */}
              <tr className="font-bold" style={{ backgroundColor: '#f1f5f9', color: '#000000' }}>
                <td
                  colSpan={3 + totalWednesdays}
                  className="border border-slate-300 p-1.5 pl-3 text-left font-bold"
                  style={{ textAlign: 'left', paddingLeft: '12px', backgroundColor: '#f1f5f9', color: '#000000' }}
                >
                  {stripEmojis(gName)}
                </td>
              </tr>
              {/* Group items rows */}
              {groupRows.map((item, idx) => {
                const itemKey = `${item.name}|${item.code || ''}`;
                return (
                  <EmergencyPreviewItemRow
                    key={`${itemKey}_${idx}`}
                    item={item}
                    idx={idx}
                    weeks={weeks}
                    currentWeek={currentWeek}
                    isBlankForm={isBlankForm}
                    rowWeekCustomValues={resolvedWeekValues[itemKey]}
                    onCellValChange={handleCellValChange}
                    expiryAlertDays={expiryAlertDays}
                  />
                );
              })}
              </React.Fragment>
            ))}
  
            {/* Table Footer Row 1: ผู้ตรวจสอบ 1 */}
            <tr style={{ backgroundColor: '#f8fafc', fontWeight: 'bold' }}>
              <td
                className="border border-slate-400 font-bold"
                style={{ textAlign: 'left', paddingLeft: '10px', verticalAlign: 'middle', height: '36px' }}
              >
                ผู้ตรวจสอบ 1
              </td>
              <td className="border border-slate-400" style={{ textAlign: 'center', verticalAlign: 'middle' }}>
                -
              </td>
              {weeks.map((w) => {
                const hasActivity = !!resolvedWeekDates[w] && resolvedWeekDates[w] !== '...../...../.....' && !!cleanTypeItems.some((it) => {
                  const ik = `${it.name}|${it.code || ''}`;
                  return it.weekVals?.[w] || resolvedWeekValues[ik]?.[w];
                });
                const val = isBlankForm ? '' : (inspectors1[w] !== undefined && inspectors1[w] !== '' ? inspectors1[w] : (hasActivity ? defaultInspector1 : ''));
                return (
                  <td key={w} className="border border-slate-400 p-0 text-center" style={{ verticalAlign: 'middle' }}>
                    {isBlankForm ? (
                      <div className="h-8"></div>
                    ) : (
                      <input
                        type="text"
                        value={val}
                        placeholder=""
                        onChange={(e) => setInspectors1((prev) => ({ ...prev, [w]: e.target.value }))}
                        className="w-full h-8 text-center bg-transparent border-0 focus:ring-1 focus:ring-blue-500 rounded text-[10px] p-0.5 font-bold text-slate-800"
                        title={`ผู้ตรวจสอบ 1 สัปดาห์ที่ ${w}`}
                      />
                    )}
                  </td>
                );
              })}
              <td className="border border-slate-400" style={{ textAlign: 'center', verticalAlign: 'middle' }}>
                -
              </td>
            </tr>
  
            {/* Table Footer Row 2: ผู้ตรวจสอบ 2 */}
            <tr style={{ backgroundColor: '#f8fafc', fontWeight: 'bold' }}>
              <td
                className="border border-slate-400 font-bold"
                style={{ textAlign: 'left', paddingLeft: '10px', verticalAlign: 'middle', height: '36px' }}
              >
                ผู้ตรวจสอบ 2
              </td>
              <td className="border border-slate-400" style={{ textAlign: 'center', verticalAlign: 'middle' }}>
                -
              </td>
              {weeks.map((w) => {
                const val = isBlankForm ? '' : (inspectors2[w] || '');
                return (
                  <td key={w} className="border border-slate-400 p-0 text-center" style={{ verticalAlign: 'middle' }}>
                    {isBlankForm ? (
                      <div className="h-8"></div>
                    ) : (
                      <input
                        type="text"
                        value={val}
                        placeholder=""
                        onChange={(e) => setInspectors2((prev) => ({ ...prev, [w]: e.target.value }))}
                        className="w-full h-8 text-center bg-transparent border-0 focus:ring-1 focus:ring-blue-500 rounded text-[10px] p-0.5 font-bold text-slate-800"
                        title={`ผู้ตรวจสอบ 2 สัปดาห์ที่ ${w}`}
                      />
                    )}
                  </td>
                );
              })}
              <td className="border border-slate-400" style={{ textAlign: 'center', verticalAlign: 'middle' }}>
                -
              </td>
            </tr>
        </tbody>
      </table>
      </div>
    </div>
  );
});

export function generateEmergencyPrintHtml(
  type: 'bag' | 'cart' | string,
  items: OfficialReportItemRow[],
  options: {
    date?: string;
    inspector?: string;
    agencyName?: string;
    activeWeek?: number;
    weekDates?: { [key: number]: string };
    weekItemValues?: { [itemKey: string]: { [week: number]: string } };
    signature?: string;
    orientation?: 'landscape' | 'portrait';
    currentUser?: User | null;
    isBlankForm?: boolean;
    expiryAlertDays?: number;
  } = {}
): string {
  const {
    date = '',
    inspector = '',
    agencyName = 'คลินิกงานบริการผู้ป่วยในวิสัญญี',
    weekDates = {},
    weekItemValues = {},
    orientation = 'landscape',
    currentUser = null,
    isBlankForm = false,
    expiryAlertDays = 90,
  } = options;

  const wedInfo = getWednesdaysInfoForMonth(date || new Date().toISOString());
  const { dates: defaultPrintWednesdays, monthNameThai, yearBE } = wedInfo;

  const totalWednesdays = isBlankForm ? 5 : (wedInfo.totalWednesdays || 5);
  const weeks = Array.from({ length: totalWednesdays }, (_, i) => i + 1);

  const activeWeek = options.activeWeek && options.activeWeek <= 5 ? options.activeWeek : 1;

  const printInspectorRaw = (inspector || currentUser?.displayName || currentUser?.name || '-').trim();

  const cleanPrintAgency = (() => {
    let a = String(agencyName || '').trim();
    a = a.replace(/^หน่วยงาน\s*:?\s*/g, '');
    a = a.replace(/^แบบฟอร์ม.*$/g, '');
    if (!a || a.includes('แบบฟอร์ม')) {
      a = 'คลินิกงานบริการผู้ป่วยในวิสัญญี';
    }
    return a;
  })();

  const month = isBlankForm ? '....................................................' : (monthNameThai || getMonthAndYearThai(date || new Date().toISOString()).month);
  const year = isBlankForm ? '............' : String(yearBE || getMonthAndYearThai(date || new Date().toISOString()).year);

  const headingTitle =
    type === 'cart'
      ? `ตารางตรวจเช็ครถ Emergency ประจำเดือน ${month} พ.ศ. ${year}`
      : `ตารางตรวจเช็คกระเป๋า Emergency ประจำเดือน ${month} พ.ศ. ${year}`;

  const resolvedPrintWeekDates: Record<number, string> = {};
  for (let w = 1; w <= totalWednesdays; w++) {
    const rawVal = weekDates[w];
    const hasWeekVal = (items || []).some((it) => {
      const key = `${it.name}|${it.code || ''}`;
      const custom = weekItemValues?.[key]?.[w];
      return Boolean((custom && String(custom).trim() !== '' && custom !== '-') || (it.weekVals?.[w] && String(it.weekVals[w]).trim() !== '' && it.weekVals[w] !== '-'));
    });
    if (isBlankForm) {
      resolvedPrintWeekDates[w] = 'วันที่ ...../...../.....';
    } else if (rawVal && rawVal.trim() && rawVal !== '-' && !rawVal.includes('....') && (hasWeekVal || w === activeWeek)) {
      resolvedPrintWeekDates[w] = formatShortDmy(rawVal);
    } else if (hasWeekVal || w === activeWeek) {
      resolvedPrintWeekDates[w] = defaultPrintWednesdays[w] || formatShortDmy(date) || '-';
    } else {
      resolvedPrintWeekDates[w] = '-';
    }
  }

  // Group items by section (with foreign-category & duplicate guard)
  const cleanPrintItems = items.filter((item) => {
    if (!item || !item.name) return false;
    const codeUpper = String(item.code || '').toUpperCase();
    const locLower = String(item.location || '').toLowerCase();
    if (codeUpper.startsWith('DRUG-') || codeUpper.startsWith('EQ-') || locLower.startsWith('or ') || locLower.includes('คลังยา')) {
      return false;
    }
    if (type === 'bag' && locLower.includes('รถฉุกเฉิน')) {
      return false;
    }
    return true;
  });

  const groups: { [g: string]: OfficialReportItemRow[] } = {};
  cleanPrintItems.forEach((item) => {
    let gName = item.group;
    if (!gName && item.location) {
      const match = item.location.match(/\((.*?)\)/);
      if (match) gName = match[1];
    }
    if (!gName) gName = 'เวชภัณฑ์และอุปกรณ์ทั่วไป';
    if (!groups[gName]) groups[gName] = [];
    groups[gName].push(item);
  });

  // Natural Sort within each group
  Object.keys(groups).forEach(gName => {
    groups[gName] = sortItemsNaturally(groups[gName]);
  });

  const printColWidths =
    totalWednesdays === 4
      ? { item: '31%', qty: '11%', week: '9.5%', exp: '20%' }
      : { item: '26%', qty: '10.5%', week: '8.7%', exp: '20%' };

  const tableBodyHtml = Object.entries(groups)
    .map(([gName, groupRows]) => {
      const groupHeader = `
        <tr style="background-color: #f1f5f9; font-weight: bold;">
          <td colspan="${3 + totalWednesdays}" style="padding: 4px 8px; text-align: left; border: 1px solid #000; font-size: 10pt;">
            ${escapeHtml(stripEmojis(gName))}
          </td>
        </tr>
      `;

      const rowsHtml = groupRows
        .map((item, idx) => {
          const itemKey = `${item.name}|${item.code || ''}`;
          const isOk = item.res ? item.res.includes('ใช้งานได้') : (item as any).status === 'normal' || (item as any).checked;
          const isBad = item.res ? item.res.includes('ไม่ได้') : false;
          const isMiss = item.res ? item.res.includes('ไม่พบ') : false;
          const classification = getItemQuantityClassification({
            name: item.name,
            spec: item.spec,
            qty: item.qty,
            exp: item.exp,
            checkType: (item as any).checkType,
            subItems: (item as any).subItems,
            subExps: (item as any).subExps,
            subItemQuantities: (item as any).subItemQuantities,
          });

          let expStr = item.exp || (item as any).expDate || (item.note?.match(/Exp:\s*([^\s|]+)/)?.[1]) || '';
          if ((item as any).subExps && (item as any).subExps.length > 0 && (!expStr || !expStr.includes(','))) {
            expStr = (item as any).subExps
              .map((s: any) => {
                const isNo = s.hasNoExp || !s.exp || s.exp === '-' || String(s.exp).toLowerCase() === 'no exp';
                const dateVal = isNo ? '-' : s.exp;
                return s.label ? `${s.label.trim()}: ${dateVal}` : dateVal;
              })
              .join(', ');
          }

          const isO2Tank = isO2TankItem(item as any);
          const readingCfg = getItemReadingConfig(item as any);
          const trimmedExp = String(expStr || '').trim();
          const isExpEmptyOrDash = !trimmedExp || trimmedExp === '-' || trimmedExp.toLowerCase() === 'no exp' || trimmedExp === 'null' || trimmedExp === 'undefined';
          const hasDateLikeExp = /\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}/.test(trimmedExp);
          const customCriteriaText =
            !isExpEmptyOrDash && !hasDateLikeExp && (Boolean(readingCfg) || isO2Tank || /[≥≤<>]/.test(trimmedExp))
              ? trimmedExp
              : isExpEmptyOrDash && isO2Tank
              ? (getDefaultCriteriaText(readingCfg) || 'แรงดัน ≥ 500 psi')
              : '';

          const expCellHtml = isBlankForm
            ? '<span style="color: #94a3b8; font-weight: normal;">........................</span>'
            : customCriteriaText
            ? escapeHtml(customCriteriaText)
            : (() => {
                const subItems = parseSubExpItems(expStr, expiryAlertDays);
                if (subItems.length === 0) return '-';
                return subItems.map((sub) => {
                  const text = sub.label ? `${sub.label}: ${sub.formattedDate}` : sub.formattedDate;
                  const colorStyle = sub.isRed ? 'color: #DC2626 !important; font-weight: bold;' : 'color: #000000 !important; font-weight: normal;';
                  return `<div style="${colorStyle} white-space: normal; overflow-wrap: anywhere; word-break: break-word; line-height: 1.25;">${escapeHtml(text)}</div>`;
                }).join('');
              })();

          const realCheckVal = formatRealQuantity(item.qty, item.name, item.spec, item.exp, (item as any).subItemQuantities);

          const weekCells = weeks
            .map((w) => {
              const customVal = weekItemValues[itemKey]?.[w];
              const itemWeekVal = item.weekVals?.[w];
              const hasDefinedWeekVals =
                item.weekVals !== undefined &&
                Object.values(item.weekVals).some((v) => v !== undefined && String(v).trim() !== '');

              let displayVal = '';
              if (isBlankForm) {
                displayVal = '';
              } else if (customVal !== undefined && String(customVal).trim() !== '') {
                displayVal = String(customVal);
              } else if (itemWeekVal !== undefined && String(itemWeekVal).trim() !== '') {
                displayVal = String(itemWeekVal);
              } else if (activeWeek === w && item.weekVals === undefined && !hasDefinedWeekVals) {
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
                  } else if ((item as any).subItemQuantities && (item as any).subItemQuantities.length > 1) {
                    displayVal = (item as any).subItemQuantities.join(', ');
                  } else {
                    displayVal = String(realCheckVal || item.qty || '1');
                  }
                } else if (isBad) {
                  displayVal = '✗';
                } else if (isMiss) {
                  displayVal = '?';
                }
              }

              if (!isBlankForm && displayVal !== '' && displayVal !== '-' && displayVal !== '✗' && displayVal !== '?') {
                if (readingCfg) {
                  displayVal = formatReadingDisplay(displayVal, readingCfg, true);
                } else if (classification.isType2) {
                  const parts = displayVal.split(',').map((p) => p.trim());
                  const isGeneric = parts.length > 0 && parts.every((p) => p === '1' || p === '✓');
                  if (isGeneric) {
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

              const isValBad =
                displayVal === '✗' ||
                displayVal.toLowerCase() === 'fail' ||
                isReadingBelowMin(displayVal, readingCfg);
              const isValEmpty = displayVal === '-' || displayVal === '';
              const isMultiline = displayVal.includes('\n');

              const cellStyle = isValBad
                ? `color: #b91c1c; font-weight: bold; font-size: ${isMultiline ? '8pt' : '9pt'};`
                : isValEmpty
                ? 'color: #94a3b8;'
                : isMultiline
                ? 'color: #000000; font-weight: bold; font-size: 7.5pt; line-height: 1.2;'
                : displayVal.length >= 12
                ? 'color: #000000; font-weight: bold; font-size: 7.5pt; letter-spacing: -0.2px;'
                : displayVal.length >= 9
                ? 'color: #000000; font-weight: bold; font-size: 8pt; letter-spacing: -0.1px;'
                : 'color: #000000; font-weight: bold; font-size: 9pt;';

              const finalDisplayVal = isBlankForm ? '' : displayVal;
              const cellHtml = escapeHtml(finalDisplayVal).replace(/\n/g, '<br/>');

              return `<td style="text-align: center; border: 1px solid #000; padding: 3px 2px; white-space: normal; line-height: 1.2; overflow-wrap: anywhere; ${cellStyle}">${cellHtml}</td>`;
            })
            .join('');

          return `
            <tr>
              <td style="text-align: left; padding-left: 6px; border: 1px solid #000; overflow-wrap: anywhere;">${idx + 1}. ${escapeHtml(sanitizeItemName(item.name || '-'))}</td>
              <td style="text-align: center; border: 1px solid #000; font-weight: bold; white-space: normal; overflow-wrap: anywhere; word-break: break-word; line-height: 1.2; padding: 3px 2px; font-size: 8.5pt;">${escapeHtml((item as any).initialQtyText || (item as any).unitText || (item.qty && String(item.qty).trim() ? String(item.qty).trim() : '1'))}</td>
              ${weekCells}
              <td style="text-align: center; border: 1px solid #000; font-size: 8.5pt; line-height: 1.25; padding: 3px 2px; white-space: normal; overflow-wrap: anywhere; word-break: break-word;">
                ${expCellHtml}
              </td>
            </tr>
          `;
        })
        .join('');

      return groupHeader + rowsHtml;
    })
    .join('');

  const printFooterRows = `
    <tr style="background-color: #f8fafc; font-weight: bold;">
      <td style="text-align: left; padding-left: 6px; border: 1px solid #000; font-weight: bold; height: 26px;">ผู้ตรวจสอบ 1</td>
      <td style="text-align: center; border: 1px solid #000;">-</td>
      ${weeks.map((w) => {
        const isWeekActive = !!weekDates[w] || cleanPrintItems.some((it) => it.weekVals?.[w] || weekItemValues[`${it.name}|${it.code || ''}`]?.[w]);
        const val = isBlankForm ? '' : (isWeekActive ? printInspectorRaw : '');
        return `<td style="text-align: center; border: 1px solid #000; font-size: 8.5pt;">${escapeHtml(val)}</td>`;
      }).join('')}
      <td style="text-align: center; border: 1px solid #000;">-</td>
    </tr>
    <tr style="background-color: #f8fafc; font-weight: bold;">
      <td style="text-align: left; padding-left: 6px; border: 1px solid #000; font-weight: bold; height: 26px;">ผู้ตรวจสอบ 2</td>
      <td style="text-align: center; border: 1px solid #000;">-</td>
      ${weeks.map(() => `<td style="text-align: center; border: 1px solid #000; font-size: 8.5pt;">${isBlankForm ? '' : '-'}</td>`).join('')}
      <td style="text-align: center; border: 1px solid #000;">-</td>
    </tr>
  `;

  return `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>${escapeHtml(headingTitle)}</title>
        <style>
          @import url('https://fonts.googleapis.com/css2?family=Sarabun:wght@300;400;600;700&display=swap');
          @page { size: A4 ${orientation}; margin: 8mm; }
          * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
          body { font-family: 'TH Sarabun PSK', 'Sarabun', Tahoma, sans-serif; margin: 0; padding: 0; color: #000; background: #fff; font-size: 10.5pt; line-height: 1.25; }
          .title-area { text-align: center; margin-bottom: 6px; }
          .title-area h2 { margin: 0; font-size: 15pt; font-weight: bold; }
          .meta-bar { display: flex; justify-content: space-between; font-size: 10pt; margin-bottom: 6px; }
          table { width: 100%; table-layout: fixed; border-collapse: collapse; font-size: 9.5pt; }
          thead { display: table-header-group !important; }
          tr { page-break-inside: avoid !important; break-inside: avoid !important; }
          th, td { border: 1px solid #000; padding: 4px 3px; line-height: 1.25 !important; vertical-align: middle; overflow-wrap: anywhere; }
          th { background-color: #f1f5f9; font-weight: bold; text-align: center; }
          .ha-print-footer { margin-top: 8px; display: flex; justify-content: space-between; font-size: 8.5pt; color: #475569; }
        </style>
      </head>
      <body>
        <div class="title-area">
          <h2>${escapeHtml(headingTitle)}</h2>
        </div>
        <div class="meta-bar">
          <span><strong>หน่วยงาน/วอร์ด:</strong> ${isBlankForm ? '....................................................' : escapeHtml(cleanPrintAgency)}</span>
          <span><strong>ประจำเดือน:</strong> ${escapeHtml(month)} <strong>พ.ศ.</strong> ${escapeHtml(year)}</span>
        </div>
        <table>
          <colgroup>
            <col style="width: ${printColWidths.item};" />
            <col style="width: ${printColWidths.qty};" />
            ${weeks.map(() => `<col style="width: ${printColWidths.week};" />`).join('')}
            <col style="width: ${printColWidths.exp};" />
          </colgroup>
          <thead>
            <tr>
              <th rowspan="2">รายการ</th>
              <th rowspan="2">จำนวนตั้งต้น</th>
              <th colspan="${totalWednesdays}">สัปดาห์ที่ตรวจ</th>
              <th rowspan="2">วันหมดอายุ (EXP)</th>
            </tr>
            <tr>
              ${weeks.map(w => `<th>สัปดาห์ที่ ${w}<br><small style="font-size:8pt; font-weight:normal;">${escapeHtml(resolvedPrintWeekDates[w] || 'ว/ด/ป')}</small></th>`).join('')}
            </tr>
          </thead>
          <tbody>
            ${tableBodyHtml ? (tableBodyHtml + printFooterRows) : `<tr><td colspan="${3 + totalWednesdays}" style="text-align:center; padding: 20px;">ไม่มีข้อมูลรายการ</td></tr>`}
          </tbody>
        </table>
        <div class="ha-print-footer">
          <span>พิมพ์เอกสารเมื่อ: ${escapeHtml(new Date().toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' }))}</span>
          <span>ผู้พิมพ์/ผู้ตรวจ: ${escapeHtml(isBlankForm ? '-' : printInspectorRaw)}</span>
        </div>
      </body>
    </html>
  `;
}
