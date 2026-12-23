import React from 'react';
import { OfficialReportItemRow, formatAcquiredDate, formatThaiDate, formatRealQuantity } from './OfficialReportModal';
import { User } from '../types';
import { escapeHtml } from '../utils/safeUtils';

export interface EquipmentReportPreviewProps {
  items: OfficialReportItemRow[];
  date?: string;
  inspector?: string;
  clinicName?: string;
  signature?: string;
  mainDocHeading?: string;
  currentUser?: User | null;
}

function getEquipmentCheckStatus(item: OfficialReportItemRow): {
  isUsable: boolean;
  isUnusable: boolean;
  isNotFound: boolean;
} {
  const resStr = String(item.res || '').trim();
  const noteStr = String(item.note || '').trim();
  const isNotFound =
    resStr.includes('ไม่พบ') ||
    resStr.includes('สูญหาย') ||
    resStr.includes('ส่งคืน') ||
    noteStr.includes('สูญหาย') ||
    noteStr.includes('ส่งคืน');
  const isUnusable =
    !isNotFound &&
    (resStr.includes('ชำรุด') ||
      resStr.includes('ไม่ได้') ||
      resStr.includes('ผิดปกติ') ||
      resStr.includes('ไม่ปกติ'));
  const isUsable = !isNotFound && !isUnusable;
  return { isUsable, isUnusable, isNotFound };
}

interface EquipmentPreviewRowProps {
  item: OfficialReportItemRow;
  idx: number;
}

const cellBaseStyle: React.CSSProperties = {
  border: '1px solid #cbd5e1',
  padding: '4px 3px',
  verticalAlign: 'middle',
  lineHeight: '1.25',
  overflowWrap: 'anywhere',
  wordBreak: 'break-word',
};

const EQUIPMENT_COL_WIDTHS = [
  '3.5%',  // ลำดับ
  '12.5%', // หมายเลขพัสดุ
  '7.5%',  // รหัส SAP
  '14.5%', // รายการ
  '14.0%', // มาตรฐาน/สเปก
  '5.8%',  // แหล่งเงิน
  '5.7%',  // ว/ด/ป ได้มา
  '4.3%',  // จำนวน
  '3.7%',  // ภาษี%
  '8.0%',  // ราคา (บาท)
  '5.8%',  // สถานที่ตั้ง
  '4.9%',  // ใช้งานได้
  '4.9%',  // ใช้งานไม่ได้
  '4.9%',  // ไม่พบรายการ
] as const;

const perfRowStyle: React.CSSProperties = {
  contentVisibility: 'auto',
  containIntrinsicSize: '40px',
};

const EquipmentPreviewRow = React.memo<EquipmentPreviewRowProps>(({ item, idx }) => {
  const { isUsable, isUnusable, isNotFound } = getEquipmentCheckStatus(item);
  const itemImg = (item as { img?: string }).img;

  const formattedPrice = item.price
    ? String(item.price).replace(/\s*บาท\s*$/g, '').trim()
    : '-';

  return (
    <tr className="report-perf-row" style={perfRowStyle}>
      <td style={{ ...cellBaseStyle, textAlign: 'center', fontWeight: 'bold', fontSize: '8.5px' }}>{idx + 1}</td>
      <td style={{ ...cellBaseStyle, textAlign: 'center', fontFamily: 'monospace', fontSize: '7.5px', lineHeight: '1.2' }}>{item.code || '-'}</td>
      <td style={{ ...cellBaseStyle, textAlign: 'center', fontFamily: 'monospace', fontSize: '8px' }}>{item.sap || '-'}</td>
      <td style={{ ...cellBaseStyle, padding: '4px', textAlign: 'left', fontWeight: 500, fontSize: '8.5px' }}>
        <div className="flex items-center gap-1.5 min-w-0">
          {itemImg && (
            <img
              src={itemImg}
              alt={item.name}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              className="w-7 h-7 max-w-[28px] max-h-[28px] rounded object-cover shrink-0 bg-slate-100"
            />
          )}
          <span className="min-w-0" style={{ overflowWrap: 'anywhere', wordBreak: 'break-word' }}>{item.name}</span>
        </div>
      </td>
      <td style={{ ...cellBaseStyle, padding: '4px', textAlign: 'left', fontSize: '8.5px', color: '#4b5563' }}>{item.spec || '-'}</td>
      <td style={{ ...cellBaseStyle, textAlign: 'center', fontSize: '8px' }}>{item.source || '-'}</td>
      <td style={{ ...cellBaseStyle, textAlign: 'center', fontSize: '8px' }}>{formatAcquiredDate(item.date)}</td>
      <td style={{ ...cellBaseStyle, textAlign: 'center', fontSize: '8.5px' }}>{item.unitText || item.qty || '1'}</td>
      <td style={{ ...cellBaseStyle, textAlign: 'center', fontSize: '8.5px' }}>{item.tax || '7'}</td>
      <td style={{ ...cellBaseStyle, padding: '4px 3px', textAlign: 'right', fontWeight: 600, color: '#374151', fontSize: '8px' }}>{formattedPrice}</td>
      <td style={{ ...cellBaseStyle, padding: '4px 3px', textAlign: 'center', fontSize: '8px' }}>{item.location || '-'}</td>
      <td style={{ ...cellBaseStyle, textAlign: 'center', color: '#15803d', fontWeight: 'bold', fontSize: '12px' }}>{isUsable ? '✓' : ''}</td>
      <td style={{ ...cellBaseStyle, textAlign: 'center', color: '#b91c1c', fontWeight: 'bold', fontSize: '12px' }}>{isUnusable ? '✓' : ''}</td>
      <td style={{ ...cellBaseStyle, textAlign: 'center', color: '#b45309', fontWeight: 'bold', fontSize: '12px' }}>{isNotFound ? '✓' : ''}</td>
    </tr>
  );
});

function getSafeSignatureSrc(sig?: string): string {
  const s = String(sig || '').trim();
  if (!s) return '';
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(s) || /^https?:\/\//i.test(s)) {
    return s;
  }
  return '';
}

export const EquipmentReportPreview: React.FC<EquipmentReportPreviewProps> = React.memo(({
  items = [],
  date: surveyDate = '',
  inspector = '',
  clinicName = 'คลินิกงานบริการผู้ป่วยในวิสัญญี',
  signature = '',
  mainDocHeading = 'ทะเบียนรายการครุภัณฑ์และอุปกรณ์',
  currentUser = null,
}) => {
  const effectiveItems = React.useMemo(() => {
    if (!items || !Array.isArray(items)) return [];
    return items.filter((it) => Boolean(it && (it.name || it.code || it.sap)));
  }, [items]);

  const rawInspector = (inspector || currentUser?.displayName || currentUser?.name || '-').trim();
  const safeSignatureSrc = getSafeSignatureSrc(signature);
  const inspectorSignName = rawInspector && rawInspector !== '-'
    ? rawInspector
    : '....................................................';

  return (
    <div
      className="w-full bg-white text-black"
      style={{
        width: '100%',
        boxSizing: 'border-box',
        color: '#000',
        background: '#fff',
      }}
    >
      {/* Header Section */}
      <div className="text-center pb-2 border-b border-gray-200" style={{ textAlign: 'center', width: '100%', margin: '0 auto 12px auto' }}>
        <h2 className="text-[18px] font-bold text-gray-800 mb-1" style={{ lineHeight: '1.4', fontWeight: 'bold' }}>
          {mainDocHeading}
        </h2>
        <p className="text-[12px] text-gray-500" style={{ lineHeight: '1.4' }}>
          {clinicName} • ณ วันที่ {formatThaiDate(surveyDate) || '1 พฤศจิกายน 2569'}
        </p>
      </div>

      {/* Metadata Section */}
      <div className="flex justify-between items-center text-[11px] font-semibold text-gray-700 px-1" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', marginBottom: '8px' }}>
        <div className="text-gray-800 font-bold">{clinicName}</div>
        <div className="flex gap-4 text-gray-600">
          <span>วัน, เดือน, ปี ที่สำรวจ: <strong className="text-gray-800">{formatThaiDate(surveyDate) || '1 พฤศจิกายน 2569'}</strong></span>
          <span>ผู้ตรวจ: <strong className="text-gray-800">{rawInspector}</strong></span>
        </div>
      </div>

      {/* Lightweight Standard CSS Table (14 Columns with 3-tier Parcel Inspection Header) */}
      <div className="rounded-lg border border-gray-300 w-full" style={{ width: '100%', boxSizing: 'border-box', overflowX: 'auto' }}>
        <table className="w-full" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '8.5px', backgroundColor: '#fff', tableLayout: 'fixed' }}>
          <colgroup>
            {EQUIPMENT_COL_WIDTHS.map((w, i) => (
              <col key={i} style={{ width: w }} />
            ))}
          </colgroup>
          <thead>
            <tr className="bg-slate-100 text-gray-800 font-bold">
              <th rowSpan={3} style={{ border: '1px solid #cbd5e1', padding: '4px 2px', textAlign: 'center', lineHeight: '1.2' }}>ลำดับ</th>
              <th rowSpan={3} style={{ border: '1px solid #cbd5e1', padding: '4px 2px', textAlign: 'center', lineHeight: '1.2' }}>หมายเลขพัสดุ</th>
              <th rowSpan={3} style={{ border: '1px solid #cbd5e1', padding: '4px 2px', textAlign: 'center', lineHeight: '1.2' }}>รหัส SAP</th>
              <th rowSpan={3} style={{ border: '1px solid #cbd5e1', padding: '4px 3px', textAlign: 'center', lineHeight: '1.2' }}>รายการ</th>
              <th rowSpan={3} style={{ border: '1px solid #cbd5e1', padding: '4px 3px', textAlign: 'center', lineHeight: '1.2' }}>มาตรฐาน/<br />สเปก</th>
              <th rowSpan={3} style={{ border: '1px solid #cbd5e1', padding: '4px 2px', textAlign: 'center', lineHeight: '1.2' }}>แหล่งเงิน</th>
              <th rowSpan={3} style={{ border: '1px solid #cbd5e1', padding: '4px 2px', textAlign: 'center', lineHeight: '1.2' }}>ว/ด/ป<br />ได้มา</th>
              <th rowSpan={3} style={{ border: '1px solid #cbd5e1', padding: '4px 1px', textAlign: 'center', lineHeight: '1.2' }}>จำนวน</th>
              <th rowSpan={3} style={{ border: '1px solid #cbd5e1', padding: '4px 1px', textAlign: 'center', lineHeight: '1.2' }}>ภาษี<br />%</th>
              <th rowSpan={3} style={{ border: '1px solid #cbd5e1', padding: '4px 2px', textAlign: 'center', lineHeight: '1.2' }}>ราคา<br />(บาท)</th>
              <th rowSpan={3} style={{ border: '1px solid #cbd5e1', padding: '4px 2px', textAlign: 'center', lineHeight: '1.2' }}>สถานที่<br />ตั้ง</th>
              <th colSpan={3} style={{ border: '1px solid #cbd5e1', padding: '3px 2px', textAlign: 'center', lineHeight: '1.2' }}>ผลการตรวจสอบพัสดุ</th>
            </tr>
            <tr className="bg-slate-100 text-gray-800 font-bold">
              <th colSpan={2} style={{ border: '1px solid #cbd5e1', padding: '3px 1px', textAlign: 'center', fontSize: '8px', lineHeight: '1.15' }}>พบรายการ</th>
              <th rowSpan={2} style={{ border: '1px solid #cbd5e1', padding: '3px 1px', textAlign: 'center', fontSize: '7.5px', lineHeight: '1.15' }}>ไม่พบ<br />รายการ</th>
            </tr>
            <tr className="bg-slate-100 text-gray-800 font-bold">
              <th style={{ border: '1px solid #cbd5e1', padding: '3px 1px', textAlign: 'center', fontSize: '7.5px', lineHeight: '1.15' }}>ใช้งาน<br />ได้</th>
              <th style={{ border: '1px solid #cbd5e1', padding: '3px 1px', textAlign: 'center', fontSize: '7.5px', lineHeight: '1.15' }}>ใช้งาน<br />ไม่ได้</th>
            </tr>
          </thead>
          <tbody className="text-gray-800">
            {effectiveItems.length > 0 ? (
              effectiveItems.map((item, idx) => (
                <EquipmentPreviewRow key={`${item.code || item.sap || item.name}_${idx}`} item={item} idx={idx} />
              ))
            ) : (
              <tr>
                <td colSpan={14} style={{ border: '1px solid #cbd5e1', padding: '24px 12px', textAlign: 'center', color: '#64748b' }}>
                  ยังไม่มีรายการครุภัณฑ์และอุปกรณ์ในหมวดนี้
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Signature Footer Section (Matches Google Sheets Equipment Export) */}
      <div
        className="grid grid-cols-2 gap-8 mt-8 pt-2 text-[11px] text-gray-800"
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: '32px',
          marginTop: '28px',
          textAlign: 'center',
          pageBreakInside: 'avoid',
          breakInside: 'avoid',
        }}
      >
        <div className="flex flex-col items-center justify-end">
          {safeSignatureSrc ? (
            <img
              src={safeSignatureSrc}
              alt="ลายเซ็นผู้ตรวจสอบ"
              style={{ maxHeight: '42px', maxWidth: '160px', objectFit: 'contain', marginBottom: '-6px' }}
            />
          ) : (
            <div style={{ height: '24px' }} />
          )}
          <div>ลงชื่อ .................................................... ผู้ตรวจสอบ</div>
          <div className="mt-1">({inspectorSignName})</div>
        </div>
        <div className="flex flex-col items-center justify-end">
          <div style={{ height: '24px' }} />
          <div>ลงชื่อ .................................................... หัวหน้างาน</div>
          <div className="mt-1">(....................................................)</div>
        </div>
      </div>
    </div>
  );
});

export function generateEquipmentPrintHtml(
  items: OfficialReportItemRow[],
  options: {
    date?: string;
    inspector?: string;
    clinicName?: string;
    signature?: string;
    mainDocHeading?: string;
    orientation?: 'landscape' | 'portrait';
    currentUser?: User | null;
  } = {}
): string {
  const effectivePrintItems = (items && Array.isArray(items))
    ? items.filter((i) => Boolean(i && (i.name || i.code || i.sap)))
    : [];
  const {
    date = '',
    inspector = '',
    clinicName = 'คลินิกงานบริการผู้ป่วยในวิสัญญี',
    signature = '',
    mainDocHeading = 'ทะเบียนรายการครุภัณฑ์และอุปกรณ์',
    orientation = 'landscape',
    currentUser = null,
  } = options;

  const rawPrintInspector = (inspector || currentUser?.displayName || currentUser?.name || '-').trim();
  const safePrintSig = getSafeSignatureSrc(signature);
  const printInspectorSignName = rawPrintInspector && rawPrintInspector !== '-'
    ? rawPrintInspector
    : '....................................................';

  const printColWidthsHtml = EQUIPMENT_COL_WIDTHS.map((w) => `<col style="width: ${w};" />`).join('');

  const rowsHtml = effectivePrintItems
    .map((item, idx) => {
      const { isUsable, isUnusable, isNotFound } = getEquipmentCheckStatus(item);
      const printPrice = item.price ? String(item.price).replace(/\s*บาท\s*$/g, '').trim() : '-';

      return `
        <tr>
          <td style="text-align: center; border: 1px solid #000;">${idx + 1}</td>
          <td style="text-align: center; border: 1px solid #000; font-family: monospace; font-size: 8.5pt; overflow-wrap: anywhere; word-break: break-word;">${escapeHtml(item.code || '-')}</td>
          <td style="text-align: center; border: 1px solid #000; font-family: monospace; font-size: 8.5pt; overflow-wrap: anywhere; word-break: break-word;">${escapeHtml(item.sap || '-')}</td>
          <td style="text-align: left; border: 1px solid #000; padding-left: 4px; overflow-wrap: anywhere; word-break: break-word;">${escapeHtml(item.name || '-')}</td>
          <td style="text-align: left; border: 1px solid #000; padding-left: 4px; font-size: 9pt; overflow-wrap: anywhere; word-break: break-word;">${escapeHtml(item.spec || '-')}</td>
          <td style="text-align: center; border: 1px solid #000; font-size: 8.5pt; overflow-wrap: anywhere; word-break: break-word;">${escapeHtml(item.source || '-')}</td>
          <td style="text-align: center; border: 1px solid #000; font-size: 8.5pt;">${escapeHtml(formatAcquiredDate(item.date))}</td>
          <td style="text-align: center; border: 1px solid #000; font-size: 9pt;">${escapeHtml(item.unitText || item.qty || '1')}</td>
          <td style="text-align: center; border: 1px solid #000;">${escapeHtml(item.tax || '7')}</td>
          <td style="text-align: right; border: 1px solid #000; padding-right: 4px; font-weight: 500; font-size: 8.5pt; overflow-wrap: anywhere;">${escapeHtml(printPrice)}</td>
          <td style="text-align: center; border: 1px solid #000; padding: 3px 2px; font-size: 8.5pt; overflow-wrap: anywhere; word-break: break-word;">${escapeHtml(item.location || '-')}</td>
          <td style="text-align: center; border: 1px solid #000; font-weight: bold; color: #15803d; font-size: 12pt;">${isUsable ? '✓' : ''}</td>
          <td style="text-align: center; border: 1px solid #000; font-weight: bold; color: #b91c1c; font-size: 12pt;">${isUnusable ? '✓' : ''}</td>
          <td style="text-align: center; border: 1px solid #000; font-weight: bold; color: #b45309; font-size: 12pt;">${isNotFound ? '✓' : ''}</td>
        </tr>
      `;
    })
    .join('');

  return `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>${escapeHtml(mainDocHeading)}</title>
        <style>
          @import url('https://fonts.googleapis.com/css2?family=Sarabun:wght@300;400;600;700&display=swap');
          @page { size: A4 ${orientation}; margin: 10mm; }
          * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
          body { font-family: 'TH Sarabun PSK', 'Sarabun', Tahoma, sans-serif; margin: 0; padding: 0; color: #000; background: #fff; font-size: 11pt; line-height: 1.3; }
          .title-area { text-align: center; margin-bottom: 8px; }
          .title-area h2 { margin: 0; font-size: 18pt; font-weight: bold; }
          .meta-header { display: flex; justify-content: space-between; align-items: center; font-size: 11pt; font-weight: 600; margin-bottom: 8px; }
          table { width: 100%; table-layout: fixed; border-collapse: collapse; font-size: 9.5pt; }
          thead { display: table-header-group !important; }
          tr { page-break-inside: avoid !important; break-inside: avoid !important; }
          th, td { border: 1px solid #000; padding: 4px 3px; vertical-align: middle; line-height: 1.25; overflow-wrap: anywhere; word-break: break-word; }
          th { background-color: #f1f5f9; font-weight: bold; text-align: center; }
          .signature-grid { margin-top: 28px; display: flex; justify-content: space-around; align-items: flex-end; gap: 32px; page-break-inside: avoid !important; break-inside: avoid !important; font-size: 11pt; }
          .signature-col { flex: 1; text-align: center; }
          .signature-img-wrap { height: 42px; display: flex; align-items: flex-end; justify-content: center; margin-bottom: -4px; }
          .signature-img { max-height: 42px; max-width: 170px; object-fit: contain; }
          .ha-print-footer { margin-top: 14px; display: flex; justify-content: space-between; font-size: 9pt; color: #475569; }
        </style>
      </head>
      <body>
        <div class="title-area">
          <h2>${escapeHtml(mainDocHeading)}</h2>
          <p>ณ วันที่ ${escapeHtml(formatThaiDate(date) || '1 พฤศจิกายน 2569')}</p>
        </div>
        <div class="meta-header">
          <div><strong>${escapeHtml(clinicName)}</strong></div>
          <div>
            <span>วัน, เดือน, ปี ที่สำรวจ: ${escapeHtml(formatThaiDate(date) || '1 พฤศจิกายน 2569')}</span>
            <span style="margin-left: 18px;">ผู้ตรวจ: <strong>${escapeHtml(rawPrintInspector)}</strong></span>
          </div>
        </div>
        <table>
          <colgroup>${printColWidthsHtml}</colgroup>
          <thead>
            <tr>
              <th rowspan="3">ลำดับ</th>
              <th rowspan="3">หมายเลขพัสดุ</th>
              <th rowspan="3">รหัส SAP</th>
              <th rowspan="3">รายการ</th>
              <th rowspan="3">มาตรฐาน/<br />สเปก</th>
              <th rowspan="3">แหล่งเงิน</th>
              <th rowspan="3">ว/ด/ป<br />ได้มา</th>
              <th rowspan="3">จำนวน</th>
              <th rowspan="3">ภาษี<br />%</th>
              <th rowspan="3">ราคา<br />(บาท)</th>
              <th rowspan="3">สถานที่<br />ตั้ง</th>
              <th colspan="3">ผลการตรวจสอบพัสดุ</th>
            </tr>
            <tr>
              <th colspan="2">พบรายการ</th>
              <th rowspan="2" style="font-size: 8.5pt;">ไม่พบ<br />รายการ</th>
            </tr>
            <tr>
              <th style="font-size: 8.5pt;">ใช้งาน<br />ได้</th>
              <th style="font-size: 8.5pt;">ใช้งาน<br />ไม่ได้</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml || '<tr><td colspan="14" style="text-align:center; padding: 20px;">ไม่มีข้อมูลรายการ</td></tr>'}
          </tbody>
        </table>
        <div class="signature-grid">
          <div class="signature-col">
            <div class="signature-img-wrap">
              ${safePrintSig ? `<img class="signature-img" src="${escapeHtml(safePrintSig)}" alt="ลายเซ็นผู้ตรวจสอบ" />` : ''}
            </div>
            <div>ลงชื่อ .................................................... ผู้ตรวจสอบ</div>
            <div style="margin-top: 4px;">(${escapeHtml(printInspectorSignName)})</div>
          </div>
          <div class="signature-col">
            <div class="signature-img-wrap"></div>
            <div>ลงชื่อ .................................................... หัวหน้างาน</div>
            <div style="margin-top: 4px;">(....................................................)</div>
          </div>
        </div>
        <div class="ha-print-footer">
          <span>พิมพ์เอกสารเมื่อ: ${escapeHtml(new Date().toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' }))}</span>
          <span>ผู้พิมพ์/ผู้ตรวจ: ${escapeHtml(rawPrintInspector)}</span>
        </div>
      </body>
    </html>
  `;
}
