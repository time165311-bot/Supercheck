import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Clock,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { AuditLogEntry, ExpiryAlertItem, User } from '../types';
import {
  DISMISSED_ALERTS_STORAGE_KEY,
  clearDismissedAlertKeys,
  dismissExpiryAlertKey,
  getDismissedAlertKeys,
  getExpiryAlertKey,
  getVisibleExpiryAlerts,
  markAlertsAsRead,
} from '../utils/alertUtils';

interface NotificationModalProps {
  isOpen: boolean;
  currentUser?: User | null;
  onClose: () => void;
  expiryAlerts?: ExpiryAlertItem[];
  alerts?: ExpiryAlertItem[];
  auditLogs?: AuditLogEntry[];
  onNavigateToCategory?: (category: 'bag' | 'cart' | 'ambulance') => void;
  onSelectAlert?: (alert: ExpiryAlertItem) => void;
  onOpenReport?: () => void;
  onOpenQuickReplace?: (alert: ExpiryAlertItem) => void;
  onClearLogs?: () => void;
  onDeleteSingleLog?: (logId: string) => void;
  onMarkAllAsRead?: () => void;
}

const THAI_MONTHS_SHORT = [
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
];

function formatShortThaiDayMonth(dateStr?: string): string {
  if (!dateStr) return '';
  const str = String(dateStr).trim();
  if (!str || str === '-' || str === 'null' || str === 'undefined') return '';

  // Already contains short Thai month (e.g. "1 ธ.ค." or "1 ธ.ค. 69")
  for (let i = 0; i < THAI_MONTHS_SHORT.length; i++) {
    if (str.includes(THAI_MONTHS_SHORT[i])) {
      const m = str.match(/(\d{1,2})/);
      return m ? `${parseInt(m[1], 10)} ${THAI_MONTHS_SHORT[i]}` : THAI_MONTHS_SHORT[i];
    }
  }

  // YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = str.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (isoMatch) {
    const monthIdx = parseInt(isoMatch[2], 10) - 1;
    const day = parseInt(isoMatch[3], 10);
    if (monthIdx >= 0 && monthIdx < 12 && day >= 1 && day <= 31) {
      return `${day} ${THAI_MONTHS_SHORT[monthIdx]}`;
    }
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = str.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
  if (dmyMatch) {
    const day = parseInt(dmyMatch[1], 10);
    const monthIdx = parseInt(dmyMatch[2], 10) - 1;
    if (monthIdx >= 0 && monthIdx < 12 && day >= 1 && day <= 31) {
      return `${day} ${THAI_MONTHS_SHORT[monthIdx]}`;
    }
  }

  return str;
}

function getShortCategoryName(category: ExpiryAlertItem['category']): string {
  if (category === 'bag') return 'กระเป๋าฉุกเฉิน';
  if (category === 'cart') return 'รถฉุกเฉิน';
  if (category === 'ambulance') return 'รถพยาบาล';
  return 'อุปกรณ์ฉุกเฉิน';
}

export const NotificationModal: React.FC<NotificationModalProps> = ({
  isOpen,
  currentUser,
  onClose,
  expiryAlerts = [],
  alerts = [],
  auditLogs = [],
  onNavigateToCategory,
  onSelectAlert,
  onClearLogs,
  onDeleteSingleLog,
  onMarkAllAsRead,
}) => {
  const effectiveExpiryAlerts = expiryAlerts.length > 0 ? expiryAlerts : alerts;
  const isAdmin = currentUser?.role === 'admin';
  const [activeTab, setActiveTab] = useState<'alerts' | 'history'>('alerts');
  const [searchFilter, setSearchFilter] = useState('');
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [logToDelete, setLogToDelete] = useState<AuditLogEntry | null>(null);
  const [dismissedAlertKeys, setDismissedAlertKeys] = useState<string[]>(() =>
    getDismissedAlertKeys()
  );

  // Swipe state (shared cleanly for both alerts & admin audit logs)
  const [swipingId, setSwipingId] = useState<string | null>(null);
  const [swipeOffset, setSwipeOffset] = useState<number>(0);
  const [dismissingKey, setDismissingKey] = useState<string | null>(null);
  const touchStartXRef = useRef<number>(0);
  const touchStartYRef = useRef<number>(0);
  const swipeModeRef = useRef<'undecided' | 'horizontal' | 'vertical'>('undecided');
  const justSwipedRef = useRef<boolean>(false);

  const onMarkAllAsReadRef = useRef(onMarkAllAsRead);
  onMarkAllAsReadRef.current = onMarkAllAsRead;

  React.useEffect(() => {
    const syncDismissed = () => setDismissedAlertKeys(getDismissedAlertKeys());
    const handleStorage = (e: StorageEvent) => {
      if (!e.key || e.key === DISMISSED_ALERTS_STORAGE_KEY) syncDismissed();
    };
    window.addEventListener('storage', handleStorage);
    if (isOpen) {
      syncDismissed();
      markAlertsAsRead(effectiveExpiryAlerts);
      onMarkAllAsReadRef.current?.();
    }
    return () => window.removeEventListener('storage', handleStorage);
  }, [isOpen, effectiveExpiryAlerts]);

  const visibleAlerts = useMemo(
    () => getVisibleExpiryAlerts(effectiveExpiryAlerts, dismissedAlertKeys),
    [effectiveExpiryAlerts, dismissedAlertKeys]
  );

  const hiddenAlertsCount = Math.max(0, effectiveExpiryAlerts.length - visibleAlerts.length);
  const expiredCount = visibleAlerts.filter((a) => a.status === 'expired').length;
  const warningCount = visibleAlerts.filter((a) => a.status === 'warning').length;

  const filteredLogs = auditLogs.filter((log) => {
    if (!searchFilter.trim()) return true;
    const q = searchFilter.toLowerCase();
    return (
      log.action.toLowerCase().includes(q) ||
      log.details.toLowerCase().includes(q) ||
      log.name.toLowerCase().includes(q) ||
      log.user.toLowerCase().includes(q) ||
      (log.location && log.location.toLowerCase().includes(q))
    );
  });

  const handleAcknowledgeAll = () => {
    markAlertsAsRead(effectiveExpiryAlerts);
    onMarkAllAsRead?.();
    onClose();
  };

  const handleRestoreDismissed = () => {
    setDismissedAlertKeys(clearDismissedAlertKeys());
  };

  const handleCardClick = (alert: ExpiryAlertItem) => {
    if (justSwipedRef.current) {
      justSwipedRef.current = false;
      return;
    }
    onClose();
    if (onSelectAlert) {
      onSelectAlert(alert);
    } else if (onNavigateToCategory) {
      onNavigateToCategory(alert.category);
    }
  };

  // Touch Swipe handlers (Samsung One UI left/right swipe to hide)
  const handleTouchStart = (id: string, e: React.TouchEvent) => {
    setSwipingId(id);
    touchStartXRef.current = e.touches[0].clientX;
    touchStartYRef.current = e.touches[0].clientY;
    swipeModeRef.current = 'undecided';
    justSwipedRef.current = false;
    setSwipeOffset(0);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!swipingId) return;
    const dx = e.touches[0].clientX - touchStartXRef.current;
    const dy = e.touches[0].clientY - touchStartYRef.current;

    if (swipeModeRef.current === 'undecided') {
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        swipeModeRef.current = 'horizontal';
      } else if (Math.abs(dy) > 10) {
        swipeModeRef.current = 'vertical';
      }
    }

    if (swipeModeRef.current === 'horizontal') {
      justSwipedRef.current = true;
      setSwipeOffset(dx);
    }
  };

  const handleTouchEnd = (id: string, onSwipeSuccess: () => void) => {
    if (swipeModeRef.current === 'horizontal' && Math.abs(swipeOffset) > 80) {
      justSwipedRef.current = true;
      setDismissingKey(id);
      window.setTimeout(() => {
        onSwipeSuccess();
        setDismissingKey(null);
      }, 140);
    }
    setSwipingId(null);
    setSwipeOffset(0);
    swipeModeRef.current = 'undecided';
  };

  const handleConfirmClearAll = () => {
    setShowClearConfirm(false);
    onClearLogs?.();
  };

  const handleConfirmDeleteSingleLog = () => {
    if (!logToDelete) return;
    const id = logToDelete.id;
    setLogToDelete(null);
    onDeleteSingleLog?.(id);
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-2.5 sm:p-4 bg-black/30 backdrop-blur-xs select-none"
      onClick={onClose}
    >
      {/* Samsung One UI Glass & Squircle Notification Panel */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="backdrop-blur-2xl bg-[#F7F8FA]/95 dark:bg-[#1C1C1E]/85 border border-black/[0.04] dark:border-white/[0.08] rounded-[32px] w-full max-w-lg max-h-[88dvh] flex flex-col shadow-[0_24px_64px_rgba(0,0,0,0.18)] dark:shadow-[0_24px_64px_rgba(0,0,0,0.55)] overflow-hidden animate-in fade-in zoom-in-95 duration-150 relative"
      >
        {/* Mobile grab handle */}
        <div className="w-9 h-1 rounded-full bg-black/15 dark:bg-white/20 mx-auto mt-2.5 sm:hidden shrink-0" />

        {/* One UI Header */}
        <div className="px-6 pt-4 pb-3 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="text-[18px] font-bold tracking-tight text-slate-900 dark:text-white truncate">
              {isAdmin && activeTab === 'history' ? 'ประวัติการทำงาน' : 'แจ้งเตือนวันหมดอายุ'}
            </h2>
            {activeTab === 'alerts' ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                หมดอายุแล้ว{' '}
                <span className="font-semibold text-rose-600 dark:text-[#FF8A9B]">
                  {expiredCount}
                </span>{' '}
                · ใกล้หมด{' '}
                <span className="font-semibold text-amber-600 dark:text-[#FFCA64]">
                  {warningCount}
                </span>
              </p>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                บันทึกทั้งหมด {auditLogs.length} รายการ
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 rounded-full bg-[#EEF0F4] hover:bg-[#E2E5EC] dark:bg-white/[0.1] dark:hover:bg-white/[0.16] text-slate-700 dark:text-slate-200 flex items-center justify-center transition cursor-pointer shrink-0 active:scale-95"
            aria-label="ปิดหน้าต่างแจ้งเตือน"
            title="ปิด"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Admin Segmented Switcher (Alerts / History) */}
        {isAdmin && (
          <div className="px-6 pb-3 shrink-0">
            <div className="p-1 rounded-full bg-[#EEF0F4] dark:bg-white/[0.08] grid grid-cols-2 gap-1">
              <button
                type="button"
                onClick={() => setActiveTab('alerts')}
                className={`py-2 px-3 rounded-full text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                  activeTab === 'alerts'
                    ? 'bg-white text-slate-900 shadow-[0_2px_8px_rgba(0,0,0,0.04)] dark:bg-[#3A3A3C] dark:text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                หมดอายุ ({visibleAlerts.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('history')}
                className={`py-2 px-3 rounded-full text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                  activeTab === 'history'
                    ? 'bg-white text-slate-900 shadow-[0_2px_8px_rgba(0,0,0,0.04)] dark:bg-[#3A3A3C] dark:text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                ประวัติ ({auditLogs.length})
              </button>
            </div>
          </div>
        )}

        {/* Scrollable Notification Feed */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-5 pb-3">
          {activeTab === 'alerts' ? (
            visibleAlerts.length === 0 ? (
              <div className="py-12 px-6 text-center rounded-[26px] bg-white shadow-[0_2px_10px_rgba(0,0,0,0.03)] dark:bg-[#2C2C2E]/60">
                <div className="w-12 h-12 rounded-full bg-emerald-500/15 dark:bg-emerald-400/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto mb-3">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  ไม่มีรายการแจ้งเตือนหมดอายุ
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  อุปกรณ์และเวชภัณฑ์ทั้งหมดอยู่ในสถานะปกติ
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {visibleAlerts.map((alert) => {
                  const isExpired = alert.status === 'expired';
                  const alertKey = getExpiryAlertKey(alert);
                  const isSwiping = swipingId === alertKey;
                  const isDismissing = dismissingKey === alertKey;
                  const offset = isSwiping ? swipeOffset : 0;

                  const statusLabel =
                    alert.daysRemaining < 0
                      ? `เกินกำหนด ${Math.abs(alert.daysRemaining)} วัน`
                      : alert.daysRemaining === 0
                      ? 'หมดอายุวันนี้'
                      : `เหลืออีก ${alert.daysRemaining} วัน`;

                  const shortCategory = getShortCategoryName(alert.category);
                  const shortDate = formatShortThaiDayMonth(
                    alert.expDateStr || alert.item.exp
                  );

                  return (
                    <div
                      key={alertKey}
                      onClick={() => handleCardClick(alert)}
                      onTouchStart={(e) => handleTouchStart(alertKey, e)}
                      onTouchMove={handleTouchMove}
                      onTouchEnd={() =>
                        handleTouchEnd(alertKey, () => {
                          setDismissedAlertKeys(dismissExpiryAlertKey(alertKey));
                        })
                      }
                      style={{
                        transform: isDismissing
                          ? 'translateX(115%)'
                          : `translateX(${offset}px)`,
                        opacity: isDismissing
                          ? 0
                          : 1 - Math.min(Math.abs(offset) / 200, 0.7),
                      }}
                      className="rounded-[26px] px-4 py-3.5 bg-white shadow-[0_2px_10px_rgba(0,0,0,0.03)] hover:shadow-[0_4px_16px_rgba(0,0,0,0.06)] active:scale-[0.985] dark:bg-[#2C2C2E]/85 dark:hover:bg-[#3A3A3C]/90 dark:shadow-none transition-all duration-150 flex items-center gap-3.5 cursor-pointer relative overflow-hidden"
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleCardClick(alert);
                        }
                      }}
                    >
                      {/* Left Column: 40x40px crisp urgency circle */}
                      <div
                        className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                          isExpired
                            ? 'bg-red-50 text-red-600 dark:bg-[#FF6B81]/20 dark:text-[#FF8A9B]'
                            : 'bg-amber-50 text-amber-600 dark:bg-[#FFB020]/20 dark:text-[#FFCA64]'
                        }`}
                      >
                        {isExpired ? (
                          <AlertCircle className="w-5 h-5" />
                        ) : (
                          <Clock className="w-5 h-5" />
                        )}
                      </div>

                      {/* Center Column: Strictly 2 concise lines */}
                      <div className="min-w-0 flex-1">
                        {/* Line 1: Item Name + optional short sub-label */}
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-[14px] font-bold text-slate-900 dark:text-white truncate">
                            {alert.item.name}
                          </span>
                          {alert.subItemLabel && (
                            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#EEF0F4] dark:bg-white/[0.12] text-slate-700 dark:text-slate-100 shrink-0 whitespace-nowrap">
                              {alert.subItemLabel}
                            </span>
                          )}
                        </div>

                        {/* Line 2: Short urgency + location */}
                        <p className="text-[12.5px] mt-0.5 truncate">
                          <span
                            className={`font-semibold ${
                              isExpired
                                ? 'text-rose-600 dark:text-[#FF8A9B]'
                                : 'text-amber-600 dark:text-[#FFCA64]'
                            }`}
                          >
                            {statusLabel}
                          </span>
                          <span className="text-slate-500 dark:text-slate-400">
                            {' '}
                            • {shortCategory}
                          </span>
                        </p>
                      </div>

                      {/* Right Column: Short date + small > chevron */}
                      <div className="flex items-center gap-1 shrink-0 text-slate-400 dark:text-slate-500">
                        {shortDate && (
                          <span className="text-[11px] font-medium tabular-nums whitespace-nowrap">
                            {shortDate}
                          </span>
                        )}
                        <ChevronRight className="w-4 h-4 opacity-75 shrink-0" />
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : (
            /* Admin History Tab in matching One UI style */
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 absolute left-3.5 top-2.5 text-slate-400" />
                  <input
                    type="text"
                    value={searchFilter}
                    onChange={(e) => setSearchFilter(e.target.value)}
                    placeholder="ค้นหาชื่อผู้ทำ, การกระทำ..."
                    className="w-full pl-9 pr-3 py-2 text-xs bg-white dark:bg-[#2C2C2E]/85 text-slate-900 dark:text-white rounded-full outline-none border border-black/[0.04] dark:border-transparent shadow-[0_2px_8px_rgba(0,0,0,0.03)]"
                  />
                </div>
                {onClearLogs && auditLogs.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowClearConfirm(true)}
                    className="px-3.5 py-2 rounded-full bg-rose-500/15 hover:bg-rose-500/25 text-rose-600 dark:text-[#FF8A9B] text-xs font-bold transition cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    ล้างทั้งหมด
                  </button>
                )}
              </div>

              {showClearConfirm && (
                <div className="p-4 rounded-[26px] bg-rose-500/10 dark:bg-rose-500/15 space-y-2.5">
                  <div className="flex items-center gap-2 text-rose-700 dark:text-[#FF8A9B] font-bold text-xs">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>ยืนยันลบประวัติการทำงานทั้งหมด ({auditLogs.length} รายการ)?</span>
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowClearConfirm(false)}
                      className="px-4 py-1.5 rounded-full bg-[#EEF0F4] dark:bg-white/10 text-slate-700 dark:text-slate-200 text-xs font-semibold cursor-pointer"
                    >
                      ยกเลิก
                    </button>
                    <button
                      type="button"
                      onClick={handleConfirmClearAll}
                      className="px-4 py-1.5 rounded-full bg-rose-600 text-white text-xs font-bold cursor-pointer"
                    >
                      ยืนยันลบ
                    </button>
                  </div>
                </div>
              )}

              {filteredLogs.length === 0 ? (
                <div className="py-10 px-6 text-center rounded-[26px] bg-white shadow-[0_2px_10px_rgba(0,0,0,0.03)] dark:bg-[#2C2C2E]/60">
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    ไม่มีประวัติการทำงาน
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredLogs.map((log) => {
                    const isSwiping = swipingId === log.id;
                    const offset = isSwiping ? swipeOffset : 0;

                    return (
                      <div
                        key={log.id}
                        onTouchStart={(e) => handleTouchStart(log.id, e)}
                        onTouchMove={handleTouchMove}
                        onTouchEnd={() =>
                          handleTouchEnd(log.id, () => onDeleteSingleLog?.(log.id))
                        }
                        style={{
                          transform: `translateX(${offset}px)`,
                          opacity: 1 - Math.min(Math.abs(offset) / 200, 0.7),
                        }}
                        className="rounded-[26px] px-4 py-3.5 bg-white shadow-[0_2px_10px_rgba(0,0,0,0.03)] dark:bg-[#2C2C2E]/85 transition-all duration-150 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[13px] font-bold text-slate-900 dark:text-white truncate">
                            {log.name}
                          </span>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                              {log.action}
                            </span>
                            {onDeleteSingleLog && (
                              <button
                                type="button"
                                onClick={() => setLogToDelete(log)}
                                className="p-1.5 rounded-full text-slate-400 hover:text-rose-500 transition cursor-pointer"
                                title="ลบรายการนี้"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                          {log.details}
                        </p>
                        <div className="flex items-center justify-between text-[11px] text-slate-400 dark:text-slate-500 pt-0.5">
                          <span>{log.location || 'ระบบทั่วไป'}</span>
                          <span className="tabular-nums">{log.time || log.timestamp || ''}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* One UI Bottom Capsule Action Bar */}
        <div className="px-5 pt-2.5 pb-5 flex items-center justify-between gap-2.5 shrink-0">
          <div className="min-w-0">
            {activeTab === 'alerts' && hiddenAlertsCount > 0 && (
              <button
                type="button"
                onClick={handleRestoreDismissed}
                className="px-3.5 py-2.5 rounded-full bg-white shadow-[0_2px_8px_rgba(0,0,0,0.03)] hover:bg-[#EEF0F4] dark:bg-white/[0.08] dark:hover:bg-white/[0.14] text-slate-700 dark:text-slate-300 text-xs font-semibold transition cursor-pointer whitespace-nowrap"
              >
                แสดงที่ซ่อน ({hiddenAlertsCount})
              </button>
            )}
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {activeTab === 'alerts' && visibleAlerts.length > 0 && (
              <button
                type="button"
                onClick={handleAcknowledgeAll}
                className="px-5 py-2.5 rounded-full bg-blue-600 hover:bg-blue-500 dark:bg-[#0A84FF] dark:hover:bg-[#3399FF] text-white text-[13px] font-bold transition cursor-pointer active:scale-95 whitespace-nowrap shadow-[0_2px_10px_rgba(37,99,235,0.2)]"
              >
                รับทราบทั้งหมด
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 rounded-full bg-[#EEF0F4] hover:bg-[#E2E5EC] dark:bg-white/[0.12] dark:hover:bg-white/[0.18] text-slate-800 dark:text-white text-[13px] font-bold transition cursor-pointer active:scale-95 whitespace-nowrap"
            >
              ปิด
            </button>
          </div>
        </div>
      </div>

      {/* Confirmation Modal for Single Log Deletion (Admin) */}
      {logToDelete && (
        <div
          className="fixed inset-0 z-60 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in"
          onClick={(e) => {
            e.stopPropagation();
            setLogToDelete(null);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="backdrop-blur-2xl bg-white/90 dark:bg-[#2C2C2E]/95 rounded-[28px] p-5 max-w-sm w-full shadow-2xl space-y-3"
          >
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              ยืนยันลบประวัตินี้?
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              ต้องการลบ "{logToDelete.action} - {logToDelete.name}" ออกจากรายการหรือไม่
            </p>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setLogToDelete(null)}
                className="px-4 py-2 rounded-full bg-black/[0.07] dark:bg-white/10 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteSingleLog}
                className="px-4 py-2 rounded-full bg-rose-600 text-white text-xs font-bold cursor-pointer"
              >
                ยืนยันลบ
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
