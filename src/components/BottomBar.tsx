import React, { useState, useEffect, useRef } from 'react';
import { Home, FileText, Barcode, FileSpreadsheet, Menu, ExternalLink, Copy, Check, Settings } from 'lucide-react';

interface BottomBarProps {
  currentView: string;
  theme?: 'light' | 'dark';
  onToggleTheme?: () => void;
  onNavigate: (view: string) => void;
  onOpenReport: () => void;
  onOpenGoogleSheet: () => void;
  onOpenDrawer: () => void;
  onOpenBarcodeScanner: () => void;
  isDrawerOpen?: boolean;
  sheetUrl?: string;
  isVisible?: boolean;
  canExportSheets?: boolean;
}

export const BottomBar: React.FC<BottomBarProps> = React.memo(({
  currentView,
  theme = 'dark',
  onNavigate,
  onOpenReport,
  onOpenGoogleSheet,
  onOpenDrawer,
  onOpenBarcodeScanner,
  isDrawerOpen = false,
  sheetUrl = '',
  isVisible = true,
  canExportSheets = true,
}) => {
  const isDark = theme === 'dark';
  const trimmedSheetUrl = sheetUrl?.trim() || '';
  const [isSheetMenuOpen, setIsSheetMenuOpen] = useState(false);
  const [copiedSheetUrl, setCopiedSheetUrl] = useState(false);
  const sheetMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isVisible) setIsSheetMenuOpen(false);
  }, [isVisible]);

  useEffect(() => {
    if (!isSheetMenuOpen) return;
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      if (sheetMenuRef.current && !sheetMenuRef.current.contains(e.target as Node)) {
        setIsSheetMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsSheetMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown, { passive: true });
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [isSheetMenuOpen]);

  const handleCopySheetUrl = async () => {
    if (!trimmedSheetUrl) return;
    try {
      await navigator.clipboard.writeText(trimmedSheetUrl);
      setCopiedSheetUrl(true);
      window.setTimeout(() => setCopiedSheetUrl(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <nav
      aria-hidden={!isVisible}
      className={`fixed bottom-4 left-0 right-0 z-40 px-2.5 sm:px-3 pointer-events-none flex justify-center md:hidden ${
        isVisible ? 'opacity-100' : 'opacity-0'
      }`}
      style={{
        paddingBottom: 'env(safe-area-inset-bottom, 0px)',
        willChange: 'transform, opacity',
        transform: isVisible ? 'translate3d(0, 0, 0)' : 'translate3d(0, calc(100% + 28px), 0)',
        transition: 'transform 0.18s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.16s ease',
      }}
    >
      {/* ตัวแถบ Navigator หลัก: ทึบแสง 100%, โค้งมน 3xl, แบ่ง 5 ช่องเท่ากัน */}
      <div
        className={`${isVisible ? 'pointer-events-auto' : 'pointer-events-none'} relative w-full max-w-md shadow-lg rounded-2xl px-1.5 py-1.5 flex items-center justify-between border transition-colors duration-200 ${
          isDark
            ? 'bg-[#1E1F20] border-white/10 text-[#E3E3E3]'
            : 'bg-white border-slate-200 text-slate-800'
        }`}
      >
        {/* 1. หน้าหลัก */}
        <button
          onClick={() => onNavigate('home')}
          type="button"
          aria-label="หน้าหลัก"
          className={`flex-1 flex flex-col items-center justify-center gap-0.5 py-1.5 min-h-[44px] rounded-xl transition-colors cursor-pointer active:scale-95 ${
            currentView === 'home' && !isDrawerOpen
              ? isDark
                ? 'text-[#A8C7FA] bg-white/5'
                : 'text-blue-600 bg-blue-50/70'
              : isDark
              ? 'text-slate-400 hover:text-white'
              : 'text-slate-500 hover:text-slate-800'
          }`}
          title="หน้าหลัก"
        >
          <Home className="w-5 h-5" />
          <span className="text-[11px] font-semibold leading-none whitespace-nowrap">หน้าหลัก</span>
        </button>

        {/* 2. รายงาน */}
        <button
          onClick={onOpenReport}
          type="button"
          aria-label="รายงาน"
          className={`flex-1 flex flex-col items-center justify-center gap-0.5 py-1.5 min-h-[44px] rounded-xl transition-colors cursor-pointer active:scale-95 ${
            isDark ? 'text-slate-300 hover:text-white' : 'text-slate-600 hover:text-slate-900'
          }`}
          title="รายงาน"
        >
          <FileText className="w-5 h-5" />
          <span className="text-[11px] font-semibold leading-none whitespace-nowrap">รายงาน</span>
        </button>

        {/* 3. ปุ่มสแกนตรงกลาง */}
        <div className="flex-1 flex items-center justify-center">
          <button
            onClick={onOpenBarcodeScanner}
            type="button"
            aria-label="สแกนบาร์โค้ด"
            className="w-12 h-12 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white flex flex-col items-center justify-center shadow-md active:scale-95 transition-colors cursor-pointer"
            title="สแกนบาร์โค้ด"
          >
            <Barcode className="w-5 h-5 text-white shrink-0" />
            <span className="text-[10px] font-bold leading-none mt-0.5">สแกน</span>
          </button>
        </div>

        {/* 4. ชีต (Compact Menu Popover) */}
        <div ref={sheetMenuRef} className="relative flex-1 flex">
          {!canExportSheets ? (
            <button
              type="button"
              disabled
              aria-disabled="true"
              aria-label="ชีต (ถูกจำกัดสิทธิ์)"
              className={`flex-1 flex flex-col items-center justify-center gap-0.5 py-1.5 min-h-[44px] rounded-xl opacity-35 cursor-not-allowed ${
                isDark ? 'text-slate-500' : 'text-slate-400'
              }`}
              title="ผู้ดูแลระบบจำกัดสิทธิ์การใช้ Google Sheets"
            >
              <FileSpreadsheet className="w-5 h-5" />
              <span className="text-[11px] font-semibold leading-none whitespace-nowrap">ชีต</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                if (trimmedSheetUrl) {
                  setIsSheetMenuOpen((o) => !o);
                } else {
                  onOpenGoogleSheet();
                }
              }}
              aria-label="เมนู Google Sheets"
              aria-expanded={isSheetMenuOpen}
              className={`flex-1 flex flex-col items-center justify-center gap-0.5 py-1.5 min-h-[44px] rounded-xl transition-colors cursor-pointer active:scale-95 ${
                isSheetMenuOpen
                  ? isDark
                    ? 'text-[#81C995] bg-white/5'
                    : 'text-emerald-700 bg-emerald-50/80'
                  : isDark
                  ? 'text-slate-300 hover:text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
              title="จัดการและเปิด Google Sheets"
            >
              <FileSpreadsheet className="w-5 h-5" />
              <span className="text-[11px] font-semibold leading-none whitespace-nowrap">ชีต</span>
            </button>
          )}

          {isSheetMenuOpen && trimmedSheetUrl && (
            <div
              className={`absolute bottom-14 right-0 w-56 rounded-2xl border shadow-2xl p-1.5 space-y-0.5 z-50 text-xs font-semibold ${
                isDark
                  ? 'bg-[#23252a] border-white/15 text-[#E3E3E3]'
                  : 'bg-white border-slate-200 text-slate-800'
              }`}
            >
              <a
                href={trimmedSheetUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setIsSheetMenuOpen(false)}
                className={`w-full px-3 py-2.5 rounded-xl flex items-center gap-2.5 transition cursor-pointer ${
                  isDark ? 'hover:bg-white/10 text-[#81C995]' : 'hover:bg-emerald-50 text-emerald-700'
                }`}
              >
                <ExternalLink className="w-4 h-4 shrink-0" />
                <span>เปิด Google Sheets</span>
              </a>

              <button
                type="button"
                onClick={() => void handleCopySheetUrl()}
                className={`w-full px-3 py-2.5 rounded-xl flex items-center gap-2.5 text-left transition cursor-pointer ${
                  isDark ? 'hover:bg-white/10 text-[#E3E3E3]' : 'hover:bg-slate-100 text-slate-700'
                }`}
              >
                {copiedSheetUrl ? (
                  <Check className="w-4 h-4 shrink-0 text-emerald-500" />
                ) : (
                  <Copy className="w-4 h-4 shrink-0 opacity-70" />
                )}
                <span>{copiedSheetUrl ? 'คัดลอกลิงก์แล้ว' : 'คัดลอกลิงก์ Google Sheets'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsSheetMenuOpen(false);
                  onOpenGoogleSheet();
                }}
                className={`w-full px-3 py-2.5 rounded-xl flex items-center gap-2.5 text-left transition cursor-pointer border-t mt-0.5 pt-2.5 ${
                  isDark
                    ? 'border-white/10 hover:bg-white/10 text-[#C4C7C5]'
                    : 'border-slate-100 hover:bg-slate-100 text-slate-600'
                }`}
              >
                <Settings className="w-4 h-4 shrink-0 opacity-70" />
                <span>ตั้งค่า / แก้ไขลิงก์ชีต</span>
              </button>
            </div>
          )}
        </div>

        {/* 5. เมนู */}
        <button
          onClick={onOpenDrawer}
          type="button"
          aria-label="เปิดเมนู"
          className={`flex-1 flex flex-col items-center justify-center gap-0.5 py-1.5 min-h-[44px] rounded-xl transition-colors cursor-pointer active:scale-95 ${
            isDrawerOpen
              ? isDark
                ? 'text-[#A8C7FA] bg-white/5'
                : 'text-blue-600 bg-blue-50/70'
              : isDark
              ? 'text-slate-300 hover:text-white'
              : 'text-slate-600 hover:text-slate-900'
          }`}
          title="เปิดเมนู"
        >
          <Menu className="w-5 h-5" />
          <span className="text-[11px] font-semibold leading-none whitespace-nowrap">เมนู</span>
        </button>
      </div>
    </nav>
  );
});
