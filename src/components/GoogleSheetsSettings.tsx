import React, { useEffect, useState } from 'react';
import {
  FileSpreadsheet,
  Check,
  Copy,
  ExternalLink,
  RefreshCw,
  X,
  Code2,
} from 'lucide-react';
import { GAS_SCRIPT_V5 } from '../constants/initialData';
import { testGasConnection } from '../services/api';

export interface GoogleSheetsSettingsProps {
  sheetUrl?: string;
  apiUrl?: string;
  onSave?: (newApiUrl: string, newSheetUrl: string) => void;
  isDark?: boolean;
  onClose?: () => void;
  embeddedInDrawer?: boolean;
}

/**
 * GoogleSheetsSettings Component
 * Minimal Monochrome style for Light/Dark Mode with clean GAS V5 code block
 */
export const GoogleSheetsSettings: React.FC<GoogleSheetsSettingsProps> = ({
  sheetUrl = '',
  apiUrl = '',
  onSave,
  isDark = true,
  onClose,
  embeddedInDrawer = false,
}) => {
  const [inputSheetUrl, setInputSheetUrl] = useState<string>(sheetUrl);
  const [inputApiUrl, setInputApiUrl] = useState<string>(apiUrl);
  const [copiedGasCode, setCopiedGasCode] = useState<boolean>(false);
  const [isTestingGas, setIsTestingGas] = useState<boolean>(false);
  const [gasTestResult, setGasTestResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [savedConfigMsg, setSavedConfigMsg] = useState<boolean>(false);
  const [showScriptPreview, setShowScriptPreview] = useState<boolean>(true);

  useEffect(() => {
    setInputSheetUrl(sheetUrl);
  }, [sheetUrl]);

  useEffect(() => {
    setInputApiUrl(apiUrl);
  }, [apiUrl]);

  const handleSave = () => {
    const trimmedSheet = inputSheetUrl.trim();
    const trimmedApi = inputApiUrl.trim();
    if (onSave) {
      onSave(trimmedApi, trimmedSheet);
    }
    setSavedConfigMsg(true);
    setTimeout(() => setSavedConfigMsg(false), 3000);
  };

  const handleCopyGasCode = async () => {
    try {
      await navigator.clipboard.writeText(GAS_SCRIPT_V5);
      setCopiedGasCode(true);
      setTimeout(() => setCopiedGasCode(false), 4000);
    } catch {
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

  const handleTestGas = async () => {
    if (!inputApiUrl.trim()) {
      setGasTestResult({
        ok: false,
        msg: 'กรุณากรอก Web App URL ของ Google Apps Script ก่อนกดทดสอบ',
      });
      return;
    }
    setIsTestingGas(true);
    setGasTestResult(null);
    try {
      const res = await testGasConnection(inputApiUrl.trim());
      setGasTestResult({ ok: res.ok, msg: res.message });
    } catch (e: any) {
      setGasTestResult({
        ok: false,
        msg: e?.message || 'ไม่สามารถทดสอบการเชื่อมต่อได้ ตรวจสอบสิทธิ์ Access เป็น Anyone',
      });
    } finally {
      setIsTestingGas(false);
    }
  };

  return (
    <div
      className={`w-full transition-colors ${
        embeddedInDrawer
          ? isDark
            ? 'text-zinc-100'
            : 'text-slate-900'
          : isDark
          ? 'p-4 sm:p-5 rounded-2xl border bg-[#141416] border-white/[0.06] text-zinc-100 shadow-xl'
          : 'p-4 sm:p-5 rounded-2xl border bg-white border-slate-200 text-slate-900 shadow-lg'
      }`}
    >
      {/* Header (omitted when embedded inside Drawer sub-view which already has a top bar) */}
      {!embeddedInDrawer && (
        <div
          className={`flex items-center justify-between pb-3 mb-4 border-b ${
            isDark ? 'border-white/[0.06]' : 'border-slate-200'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <div
              className={`p-2 rounded-xl border ${
                isDark
                  ? 'bg-white/[0.04] border-white/[0.08] text-zinc-200'
                  : 'bg-slate-100 border-slate-200 text-slate-700'
              }`}
            >
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h3 className={`font-bold text-sm sm:text-base ${isDark ? 'text-white' : 'text-slate-900'}`}>
                ตั้งค่า Google Sheets & Apps Script
              </h3>
              <p className={`text-xs ${isDark ? 'text-zinc-400' : 'text-slate-500'}`}>
                ซิงค์ข้อมูล 4 หมวดอัตโนมัติ
              </p>
            </div>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className={`p-1.5 rounded-full transition-colors cursor-pointer ${
                isDark
                  ? 'hover:bg-white/[0.08] text-zinc-400'
                  : 'hover:bg-slate-100 text-slate-500'
              }`}
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
      )}

      <div className="space-y-4">
        {/* Field 1: Google Sheets URL */}
        <div className="space-y-1.5">
          <div className="flex justify-between items-center gap-2">
            <label className={`text-xs font-semibold ${isDark ? 'text-zinc-200' : 'text-slate-800'}`}>
              1. ลิงก์ Google Sheets
            </label>
            {inputSheetUrl && (
              <a
                href={inputSheetUrl}
                target="_blank"
                rel="noreferrer"
                className={`text-xs hover:underline flex items-center gap-1 font-medium ${
                  isDark ? 'text-zinc-300' : 'text-slate-700'
                }`}
              >
                <span>เปิดดูชีต</span>
                <ExternalLink size={12} />
              </a>
            )}
          </div>
          <input
            type="url"
            value={inputSheetUrl}
            onChange={(e) => setInputSheetUrl(e.target.value)}
            placeholder="https://docs.google.com/spreadsheets/d/..."
            className={`w-full px-3.5 py-2.5 text-xs rounded-xl border outline-none transition-colors font-mono ${
              isDark
                ? 'bg-white/[0.04] border-white/[0.08] text-zinc-100 placeholder:text-zinc-500 focus:border-white/25'
                : 'bg-slate-50 border-slate-300 text-slate-900 placeholder:text-slate-400 focus:border-slate-500'
            }`}
          />
        </div>

        {/* Field 2: Google Apps Script Web App URL */}
        <div className="space-y-1.5">
          <div className="flex justify-between items-center flex-wrap gap-1">
            <label className={`text-xs font-semibold ${isDark ? 'text-zinc-200' : 'text-slate-800'}`}>
              2. Apps Script Web App URL (/exec)
            </label>
            <button
              type="button"
              onClick={handleTestGas}
              disabled={isTestingGas || !inputApiUrl.trim()}
              className={`text-xs hover:underline flex items-center gap-1.5 font-medium disabled:opacity-40 cursor-pointer ${
                isDark ? 'text-zinc-300' : 'text-slate-700'
              }`}
            >
              <RefreshCw size={12} className={isTestingGas ? 'animate-spin' : ''} />
              <span>{isTestingGas ? 'กำลังทดสอบ...' : 'ทดสอบการเชื่อมต่อ'}</span>
            </button>
          </div>
          <input
            type="url"
            value={inputApiUrl}
            onChange={(e) => setInputApiUrl(e.target.value)}
            placeholder="https://script.google.com/macros/s/.../exec"
            className={`w-full px-3.5 py-2.5 text-xs rounded-xl border outline-none transition-colors font-mono ${
              isDark
                ? 'bg-white/[0.04] border-white/[0.08] text-zinc-100 placeholder:text-zinc-500 focus:border-white/25'
                : 'bg-slate-50 border-slate-300 text-slate-900 placeholder:text-slate-400 focus:border-slate-500'
            }`}
          />
          {gasTestResult && (
            <div
              className={`p-2.5 rounded-xl text-xs font-medium flex items-center gap-2 mt-1.5 border ${
                gasTestResult.ok
                  ? isDark
                    ? 'bg-white/[0.04] border-white/[0.1] text-zinc-200'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : isDark
                  ? 'bg-rose-500/10 border-rose-500/20 text-rose-300'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              {gasTestResult.ok ? (
                <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
              ) : (
                <X size={14} className="shrink-0" />
              )}
              <span>{gasTestResult.msg}</span>
            </div>
          )}
        </div>

        {/* Monochrome Buttons Row */}
        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            onClick={handleSave}
            className={`py-2.5 px-3 rounded-xl font-semibold text-xs transition-colors flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98] ${
              isDark
                ? 'keep-white-surface bg-white hover:bg-zinc-200 text-zinc-950'
                : 'bg-zinc-900 hover:bg-zinc-800 text-white'
            }`}
          >
            <Check size={15} />
            <span>{savedConfigMsg ? 'บันทึกสำเร็จ' : 'บันทึกการตั้งค่า'}</span>
          </button>

          <button
            type="button"
            onClick={handleCopyGasCode}
            className={`py-2.5 px-3 rounded-xl border font-semibold text-xs transition-colors flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98] ${
              isDark
                ? 'bg-white/[0.05] hover:bg-white/[0.09] border-white/[0.08] text-zinc-200'
                : 'bg-slate-100 hover:bg-slate-200 border-slate-300 text-slate-900'
            }`}
          >
            {copiedGasCode ? <Check size={15} className="text-emerald-400" /> : <Copy size={15} />}
            <span>{copiedGasCode ? 'คัดลอกแล้ว' : 'คัดลอกโค้ด V5'}</span>
          </button>
        </div>

        {/* Clean Monochrome Code Preview Block */}
        <div className="pt-2">
          <div className="flex items-center justify-between mb-2">
            <span
              className={`text-xs font-semibold flex items-center gap-1.5 ${
                isDark ? 'text-zinc-300' : 'text-slate-700'
              }`}
            >
              <Code2 size={14} className={isDark ? 'text-zinc-400' : 'text-slate-500'} />
              <span>โค้ด Apps Script V5</span>
            </span>
            <button
              type="button"
              onClick={() => setShowScriptPreview(!showScriptPreview)}
              className={`text-xs hover:underline cursor-pointer font-medium ${
                isDark ? 'text-zinc-400 hover:text-zinc-200' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {showScriptPreview ? 'ซ่อนโค้ด' : 'แสดงโค้ด'}
            </button>
          </div>

          {showScriptPreview && (
            <div
              className={`rounded-2xl overflow-hidden border text-xs font-mono ${
                isDark
                  ? 'border-white/[0.08] bg-[#0B0B0D]'
                  : 'border-slate-200 bg-zinc-950'
              }`}
            >
              <div
                className={`px-3.5 py-2 border-b flex justify-between items-center text-[11px] ${
                  isDark
                    ? 'bg-white/[0.03] border-white/[0.06] text-zinc-300'
                    : 'bg-zinc-900 border-zinc-800 text-zinc-300'
                }`}
              >
                <span className="font-medium text-zinc-200">Code.gs (Apps Script V5)</span>
                <span className="text-[10px] text-zinc-400">พร้อมใช้งาน</span>
              </div>
              <div className="p-3.5 max-h-52 overflow-y-auto space-y-1 text-[11px] leading-relaxed text-zinc-300 selection:bg-white/20 selection:text-white">
                <p className="text-zinc-500">// --- 1. Main Entry Points: doGet & doPost ---</p>
                <p>
                  <span className="text-zinc-400">function</span>{' '}
                  <span className="text-white font-semibold">doGet</span>(e) &#123;{' '}
                  <span className="text-zinc-400">return</span>{' '}
                  <span className="text-zinc-200">ok_</span>(&#123; status:{' '}
                  <span className="text-zinc-300">'online'</span>, version:{' '}
                  <span className="text-zinc-300">'5.0'</span> &#125;); &#125;
                </p>
                <p>
                  <span className="text-zinc-400">function</span>{' '}
                  <span className="text-white font-semibold">doPost</span>(e) &#123;
                </p>
                <p className="pl-4">
                  <span className="text-zinc-400">var</span> data = JSON.
                  <span className="text-zinc-200">parse</span>(e.postData.contents);
                </p>
                <p className="pl-4 text-zinc-500">// ตรวจสอบประเภทและแยกบันทึกตามหมวดอัตโนมัติ</p>
                <p className="pl-4">
                  <span className="text-zinc-400">if</span> (data.type ==={' '}
                  <span className="text-zinc-300">'eq'</span>) writeEquipmentReport_(ss, data);
                </p>
                <p className="pl-4">
                  <span className="text-zinc-400">else if</span> (data.type ==={' '}
                  <span className="text-zinc-300">'bag'</span>) writeEmergencyReport_(ss, data,{' '}
                  <span className="text-zinc-300">'bag'</span>);
                </p>
                <p className="pl-4">
                  <span className="text-zinc-400">else if</span> (data.type ==={' '}
                  <span className="text-zinc-300">'cart'</span>) writeEmergencyReport_(ss, data,{' '}
                  <span className="text-zinc-300">'cart'</span>);
                </p>
                <p className="pl-4">
                  <span className="text-zinc-400">else if</span> (data.type ==={' '}
                  <span className="text-zinc-300">'drug'</span>) writeDrugReport_(ss, data);
                </p>
                <p className="pl-4">
                  <span className="text-zinc-400">return</span>{' '}
                  <span className="text-zinc-200">ok_</span>(&#123; message:{' '}
                  <span className="text-zinc-300">'บันทึกข้อมูลเรียบร้อยแล้ว'</span> &#125;);
                </p>
                <p>&#125;</p>
                <p className="text-zinc-500 mt-2">// ฟังก์ชันสร้าง Sheet ย่อยอัตโนมัติ: getUniqueSheet_(ss, baseName)</p>
                <p className="text-zinc-500">// ปรับตั้งหน้ากระดาษ A4 Landscape + ตีกรอบเส้นขอบดำคมชัด</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default GoogleSheetsSettings;
