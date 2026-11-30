import React, { useState } from 'react';
import {
  ArrowRight,
  Bell,
  CheckCircle2,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { AuditLogEntry, ExpiryAlertItem, User } from '../types';
import {
  DISMISSED_ALERTS_STORAGE_KEY,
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
  onOpenReport?: () => void;
  onOpenQuickReplace?: (alert: ExpiryAlertItem) => void;
  onClearLogs?: () => void;
  onDeleteSingleLog?: (logId: string) => void;
  onMarkAllAsRead?: () => void;
}

export const NotificationModal: React.FC<NotificationModalProps> = ({
  isOpen,
  currentUser,
  onClose,
  expiryAlerts = [],
  alerts = [],
  auditLogs = [],
  onNavigateToCategory,
  onOpenReport,
  onOpenQuickReplace,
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
  const [alertToDelete, setAlertToDelete] = useState<ExpiryAlertItem | null>(null);
  const [dismissedAlertKeys, setDismissedAlertKeys] = useState<string[]>(() =>
    getDismissedAlertKeys()
  );
  const [dismissingIds, setDismissingIds] = useState<string[]>([]);
  const [swipingId, setSwipingId] = useState<string | null>(null);
  const [swipeOffset, setSwipeOffset] = useState<number>(0);
  const touchStartXRef = React.useRef<number>(0);

  React.useEffect(() => {
    const syncDismissed = () => setDismissedAlertKeys(getDismissedAlertKeys());
    const handleStorage = (e: StorageEvent) => {
      if (!e.key || e.key === DISMISSED_ALERTS_STORAGE_KEY) syncDismissed();
    };
    window.addEventListener('storage', handleStorage);
    if (isOpen) {
      syncDismissed();
      markAlertsAsRead(effectiveExpiryAlerts);
      onMarkAllAsRead?.();
    }
    return () => window.removeEventListener('storage', handleStorage);
  }, [isOpen, effectiveExpiryAlerts, onMarkAllAsRead]);

  const visibleAlerts = getVisibleExpiryAlerts(effectiveExpiryAlerts, dismissedAlertKeys);

  const expiredCount = visibleAlerts.filter((a) => a.status === 'expired').length;
  const warningCount = visibleAlerts.filter((a) => a.status === 'warning').length;

  const filteredLogs = auditLogs.filter((log) => {
    if (dismissingIds.includes(log.id)) return false;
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

  const handleDismissSingle = (logId: string) => {
    if (onDeleteSingleLog) {
      onDeleteSingleLog(logId);
    }
  };

  const handleConfirmClearAll = () => {
    setShowClearConfirm(false);
    if (onClearLogs) {
      onClearLogs();
    }
  };

  const handleConfirmDeleteSingleLog = () => {
    if (!logToDelete) return;
    const id = logToDelete.id;
    setLogToDelete(null);
    if (onDeleteSingleLog) {
      onDeleteSingleLog(id);
    }
  };

  const handleConfirmDeleteAlert = () => {
    if (!alertToDelete) return;
    const key = getExpiryAlertKey(alertToDelete);
    const updated = dismissExpiryAlertKey(key);
    setDismissedAlertKeys(updated);
    setAlertToDelete(null);
  };

  // Touch Swipe handlers for Samsung-like swipe to dismiss
  const handleItemTouchStart = (logId: string, e: React.TouchEvent) => {
    setSwipingId(logId);
    touchStartXRef.current = e.touches[0].clientX;
    setSwipeOffset(0);
  };

  const handleItemTouchMove = (e: React.TouchEvent) => {
    if (!swipingId) return;
    const diff = e.touches[0].clientX - touchStartXRef.current;
    // Allow dragging rightwards or leftwards up to 200px
    setSwipeOffset(diff);
  };

  const handleItemTouchEnd = (logId: string) => {
    if (Math.abs(swipeOffset) > 85) {
      // Swiped past threshold -> trigger dismiss slide
      handleDismissSingle(logId);
    }
    setSwipingId(null);
    setSwipeOffset(0);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs select-none leading-normal">
      <div className="bg-white dark:bg-[#242526] rounded-2xl md:rounded-3xl w-full max-w-xl max-h-[88vh] flex flex-col shadow-2xl border border-[#e4e6eb] dark:border-[#3a3b3c] overflow-hidden animate-in fade-in zoom-in-95 duration-150 relative">
        {/* Header */}
        <div className="px-4 py-3 border-b border-[#e4e6eb] dark:border-[#3a3b3c] flex items-center justify-between gap-2.5 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-full bg-[#e7f3ff] dark:bg-[#1877f2]/20 text-[#1877f2] flex items-center justify-center shrink-0">
              <Bell className="w-4 h-4" />
            </div>
            <h2 className="text-[13px] sm:text-sm font-bold text-[#050505] dark:text-[#e4e6eb] truncate">
              {isAdmin ? 'แจ้งเตือน & ประวัติ' : 'แจ้งเตือนหมดอายุ'}
            </h2>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-[#e4e6eb] hover:bg-[#d8dadf] dark:bg-[#3a3b3c] dark:hover:bg-[#4e4f50] text-[#050505] dark:text-[#e4e6eb] flex items-center justify-center transition cursor-pointer shrink-0"
            title="ปิดหน้าต่าง"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Switcher (Admin only) */}
        {isAdmin && (
          <div className="flex border-b border-[#e4e6eb] dark:border-[#3a3b3c] px-4 gap-2 shrink-0 bg-[#f0f2f5] dark:bg-[#18191a] text-xs">
            <button
              onClick={() => setActiveTab('alerts')}
              className={`py-2 px-3 font-bold border-b-2 flex items-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'alerts'
                  ? 'border-[#1877f2] text-[#1877f2] dark:text-[#2d88ff]'
                  : 'border-transparent text-[#65676b] hover:text-[#050505] dark:text-[#b0b3b8] dark:hover:text-white'
              }`}
            >
              <span>หมดอายุ</span>
              {visibleAlerts.length > 0 && (
                <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-[#e4e6eb] dark:bg-[#3a3b3c] text-[#050505] dark:text-[#e4e6eb] font-bold">
                  {visibleAlerts.length}
                </span>
              )}
            </button>

            <button
              onClick={() => setActiveTab('history')}
              className={`py-2 px-3 font-bold border-b-2 flex items-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'history'
                  ? 'border-[#1877f2] text-[#1877f2] dark:text-[#2d88ff]'
                  : 'border-transparent text-[#65676b] hover:text-[#050505] dark:text-[#b0b3b8] dark:hover:text-white'
              }`}
            >
              <span>ประวัติ ({auditLogs.length})</span>
            </button>
          </div>
        )}

        {/* Body Content */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-2.5">
          {activeTab === 'alerts' ? (
            <div>
              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 pb-2 mb-2 border-b border-slate-100 dark:border-slate-800">
                <span>
                  หมดอายุแล้ว <b className="text-red-600 dark:text-red-400">{expiredCount}</b> · ใกล้หมด <b className="text-amber-600 dark:text-amber-400">{warningCount}</b>
                </span>
                <span className="text-[11px] text-slate-400">{visibleAlerts.length} รายการ</span>
              </div>

              {visibleAlerts.length === 0 ? (
                <div className="p-8 text-center bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800">
                  <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-1.5 opacity-80" />
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    ไม่มีรายการหมดอายุ
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    อุปกรณ์และยาทั้งหมดอยู่ในเกณฑ์ปกติ
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden bg-white dark:bg-slate-900">
                  {visibleAlerts.map((alert) => {
                    const isExpired = alert.status === 'expired';
                    const alertKey = getExpiryAlertKey(alert);
                    return (
                      <div
                        key={alertKey}
                        className="p-2.5 sm:p-3 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition flex items-center justify-between gap-2.5 text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold text-slate-900 dark:text-slate-100 flex flex-wrap items-center gap-1.5">
                            <span>{alert.item.name}</span>
                            {alert.subItemLabel && (
                              <span className="px-1.5 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 text-[10px] font-bold">
                                {alert.subItemLabel}
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-1 text-[11px]">
                            <span className="text-slate-500 dark:text-slate-400">
                              หมดอายุ: {alert.expDateStr || alert.item.exp || '-'}
                            </span>
                            <span
                              className={`font-semibold ${
                                isExpired
                                  ? 'text-red-600 dark:text-red-400'
                                  : 'text-amber-600 dark:text-amber-400'
                              }`}
                            >
                              ({isExpired
                                ? `เกินกำหนด ${Math.abs(alert.daysRemaining)} วัน`
                                : `เหลืออีก ${alert.daysRemaining} วัน`})
                            </span>
                            <span className="text-slate-400 text-[10px]">
                              • {alert.categoryTitle} ({alert.groupName})
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {onOpenQuickReplace && (
                            <button
                              onClick={() => {
                                onClose();
                                onOpenQuickReplace(alert);
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800 hover:bg-sky-100 text-xs font-semibold flex items-center gap-1 transition cursor-pointer"
                              title="เปลี่ยนของใหม่จากคลังยาและตั้งวันหมดอายุใหม่"
                            >
                              <RefreshCw className="w-3 h-3" />
                              <span>เปลี่ยนของใหม่</span>
                            </button>
                          )}

                          <button
                            onClick={() => {
                              onClose();
                              if (onNavigateToCategory) onNavigateToCategory(alert.category);
                            }}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium flex items-center gap-1 transition cursor-pointer"
                          >
                            <span>ตรวจ</span>
                            <ArrowRight className="w-3 h-3" />
                          </button>

                          <button
                            type="button"
                            onClick={() => setAlertToDelete(alert)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition cursor-pointer"
                            title="ลบการแจ้งเตือนนี้"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div>
              {/* Search & Actions Bar */}
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 absolute left-2.5 top-2 text-slate-400" />
                  <input
                    type="text"
                    value={searchFilter}
                    onChange={(e) => setSearchFilter(e.target.value)}
                    placeholder="ค้นหาชื่อผู้ทำ, การกระทำ..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 rounded-xl border border-slate-200 dark:border-slate-700 outline-none"
                  />
                </div>

                {onClearLogs && auditLogs.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowClearConfirm(true)}
                    title="ลบประวัติการทำงานทั้งหมดจนเคลียร์ว่างเปล่า"
                    className="px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/50 dark:hover:bg-rose-900 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-800 transition text-xs font-bold flex items-center gap-1 cursor-pointer shrink-0 shadow-2xs"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>ล้างทั้งหมด</span>
                  </button>
                )}
              </div>

              {/* In-app Clear All Confirmation Card */}
              {showClearConfirm && (
                <div className="mb-3 p-3.5 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 rounded-2xl animate-in fade-in slide-in-from-top-2 duration-150">
                  <div className="flex items-center gap-2 text-rose-800 dark:text-rose-200 font-bold text-xs">
                    <Trash2 className="w-4 h-4 text-rose-600" />
                    <span>ยืนยันลบประวัติการทำงานทั้งหมด?</span>
                  </div>
                  <p className="text-[11px] text-rose-700 dark:text-rose-300 mt-1">
                    ประวัติทั้งหมด {auditLogs.length} รายการจะถูกล้างจนว่างเปล่า
                  </p>
                  <div className="flex items-center gap-2 mt-2.5">
                    <button
                      type="button"
                      onClick={() => setShowClearConfirm(false)}
                      className="px-3 py-1 rounded-lg bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer"
                    >
                      ยกเลิก
                    </button>
                    <button
                      type="button"
                      onClick={handleConfirmClearAll}
                      className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition cursor-pointer shadow-xs"
                    >
                      ยืนยันการลบ
                    </button>
                  </div>
                </div>
              )}

              {/* Lean count indicator */}
              {filteredLogs.length > 0 && (
                <div className="text-[10px] text-slate-400 dark:text-slate-500 mb-1.5 flex items-center justify-end px-1">
                  <span>{filteredLogs.length} รายการ</span>
                </div>
              )}

              {filteredLogs.length === 0 ? (
                <div className="p-8 text-center bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800">
                  <CheckCircle2 className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-1.5" />
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    ไม่มีประวัติการทำงาน
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    ประวัติถูกล้างเคลียร์ว่างเปล่าแล้ว
                  </p>
                </div>
              ) : (
                <div className="space-y-1.5">
                  {filteredLogs.map((log) => {
                    const isBeingDismissed = dismissingIds.includes(log.id);
                    const isCurrentSwiping = swipingId === log.id;
                    const offset = isCurrentSwiping ? swipeOffset : 0;

                    return (
                      <div
                        key={log.id}
                        onTouchStart={(e) => handleItemTouchStart(log.id, e)}
                        onTouchMove={handleItemTouchMove}
                        onTouchEnd={() => handleItemTouchEnd(log.id)}
                        style={{
                          transform: isBeingDismissed
                            ? 'translateX(110%)'
                            : `translateX(${offset}px)`,
                          opacity: isBeingDismissed ? 0 : 1 - Math.min(Math.abs(offset) / 180, 0.7),
                        }}
                        className={`p-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs transition-all duration-300 relative group overflow-hidden ${
                          isBeingDismissed ? 'max-h-0 py-0 my-0 border-none opacity-0' : ''
                        }`}
                      >
                        {/* Background swipe red action highlight */}
                        {isCurrentSwiping && Math.abs(offset) > 20 && (
                          <div
                            className={`absolute inset-0 bg-rose-500/15 flex items-center px-4 ${
                              offset > 0 ? 'justify-start' : 'justify-end'
                            }`}
                          >
                            <Trash2 className="w-4 h-4 text-rose-600" />
                          </div>
                        )}

                        <div className="flex items-center justify-between gap-2 relative z-10">
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            {log.name} <span className="text-[10px] font-normal text-slate-400">(@{log.user})</span>
                          </span>
                          <div className="flex items-center gap-1.5">
                            <span className="text-[10px] text-slate-500 font-medium px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                              {log.action}
                            </span>
                            {/* Explicit Delete button with confirmation modal */}
                            <button
                              type="button"
                              onClick={() => setLogToDelete(log)}
                              title="ลบรายการนี้"
                              className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded transition cursor-pointer flex items-center gap-0.5"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span className="text-[10px]">ลบ</span>
                            </button>
                          </div>
                        </div>

                        <div className="text-slate-600 dark:text-slate-300 mt-1 text-xs relative z-10">
                          {log.details}
                        </div>

                        <div className="flex items-center justify-between text-[10px] text-slate-400 mt-1.5 relative z-10">
                          <span>📍 {log.location || 'ระบบทั่วไป'}</span>
                          <span>{log.time || log.timestamp || ''}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Confirmation Modal for Single Log Deletion */}
      {logToDelete && (
        <div className="fixed inset-0 z-60 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 max-w-sm w-full shadow-2xl border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center gap-2 text-rose-600 font-bold text-sm">
              <Trash2 className="w-4 h-4" />
              <span>ยืนยันการลบประวัติการทำงานนี้?</span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              คุณต้องการลบรายการ "{logToDelete.action} - {logToDelete.name}" (@{logToDelete.user}) ออกจากระบบอย่างถาวรหรือไม่?
            </p>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setLogToDelete(null)}
                className="px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteSingleLog}
                className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition cursor-pointer shadow-xs"
              >
                ยืนยันการลบ
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal for Alert Deletion */}
      {alertToDelete && (
        <div className="fixed inset-0 z-60 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 max-w-sm w-full shadow-2xl border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center gap-2 text-rose-600 font-bold text-sm">
              <Trash2 className="w-4 h-4" />
              <span>ยืนยันการลบการแจ้งเตือนนี้?</span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              คุณต้องการลบการแจ้งเตือน "{alertToDelete.item.name}" (หมดอายุ: {alertToDelete.item.exp || '-'}) ออกจากรายการแจ้งเตือนหรือไม่?
            </p>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setAlertToDelete(null)}
                className="px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteAlert}
                className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition cursor-pointer shadow-xs"
              >
                ยืนยันการลบ
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
