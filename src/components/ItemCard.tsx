import React from 'react';
import {
  Check,
  FileText,
  Minus,
  MoreVertical,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { DrugItem } from '../types';
import { sanitizeItemName } from '../utils/itemUtils';
import { normalizeExpDateToIso } from '../utils/dateUtils';
import { MinimalExpiryDatePicker, formatDisplayDmy } from './MinimalExpiryDatePicker';

export interface DrugItemCardProps {
  item: DrugItem;
  index: number;
  isExpired: boolean;
  isExpiringSoon: boolean;
  isLowStock: boolean;
  isCurrentYear: boolean;
  isSelected?: boolean;
  weekStatus?: 'normal' | 'defective' | '';
  isEditingExp?: boolean;
  isMenuOpen?: boolean;
  onToggleExpEditor?: (drugId: string | null) => void;
  onUpdateExp?: (drugId: string, expIso: string) => void;
  onToggleMenu?: (drugId: string | null) => void;
  onSelectDetail: (item: DrugItem) => void;
  onOpenMobileDetail?: (item: DrugItem) => void;
  onSelectCardOnly?: (item: DrugItem) => void;
  onHover?: () => void;
  onDeltaQty: (id: string, delta: number) => void;
  onEdit: (item: DrugItem) => void;
  onDelete: (item: DrugItem) => void;
  onZoomImage?: (imgUrl: string) => void;
  canDelete?: boolean;
}

export const DrugItemCard: React.FC<DrugItemCardProps> = React.memo(({
  item,
  index,
  isExpired,
  isExpiringSoon,
  isLowStock,
  isCurrentYear,
  isSelected = false,
  weekStatus = '',
  isEditingExp = false,
  isMenuOpen = false,
  onToggleExpEditor,
  onUpdateExp,
  onToggleMenu,
  onSelectDetail,
  onOpenMobileDetail,
  onSelectCardOnly,
  onHover,
  onDeltaQty,
  onEdit,
  onDelete,
  onZoomImage,
  canDelete = true,
}) => {
  const isOk = weekStatus === 'normal';
  const isBad = weekStatus === 'defective';

  const surfaceTone = isOk
    ? 'bg-white border-emerald-400/70 dark:bg-[#1a1b1e] dark:border-emerald-500/45 card-minimal-dark'
    : isBad || isExpired
    ? 'bg-white dark:bg-[#1a1b1e] card-minimal-dark border-rose-300 dark:border-rose-500/45 hover:border-blue-400'
    : isExpiringSoon || isLowStock
    ? 'bg-white dark:bg-[#1a1b1e] card-minimal-dark border-amber-200 dark:border-amber-500/35 hover:border-blue-400'
    : 'bg-white dark:bg-[#1a1b1e] card-minimal-dark border-slate-200 dark:border-zinc-800 hover:border-blue-400 dark:hover:border-[#A8C7FA]/60';

  const selectedRing = isSelected
    ? 'ring-2 ring-blue-500/70 dark:ring-[#A8C7FA]/70 z-10'
    : '';

  const statusLabel = isExpired
    ? 'หมดอายุ'
    : isExpiringSoon
    ? 'ใกล้หมดอายุ'
    : isLowStock
    ? 'สต็อกต่ำ'
    : 'พร้อมใช้';

  const statusTextTone = isExpired
    ? 'text-rose-600 dark:text-[#F28B82] font-bold'
    : isExpiringSoon || isLowStock
    ? 'text-amber-600 dark:text-[#FDD663] font-bold'
    : 'text-emerald-700 dark:text-[#81C995] font-semibold';

  const displayName = sanitizeItemName(item.name);
  const rawExp = String(item.expDate || item.exp || '').trim();
  const normalizedExpIso = normalizeExpDateToIso(rawExp);
  const hasValidExp = Boolean(rawExp && rawExp !== '-' && !/^no\s*exp$/i.test(rawExp));

  const selectWithoutModal = () => {
    if (onSelectCardOnly) onSelectCardOnly(item);
    else onSelectDetail(item);
  };

  return (
    <div
      onMouseEnter={onHover}
      onClick={() => onSelectDetail(item)}
      className={`w-full px-3 py-2.5 rounded-xl border transition-colors duration-150 space-y-2 text-slate-900 dark:text-zinc-100 relative cursor-pointer select-none card-perf ${surfaceTone} ${selectedRing}`}
    >
      {/* Top: Thumbnail / Index + Sanitized Title & EXP + Overflow Menu */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          {item.img ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onZoomImage?.(item.img!);
              }}
              className="w-9 h-9 rounded-lg overflow-hidden border border-slate-200 dark:border-white/10 shrink-0 cursor-pointer hover:opacity-85"
              title="ดูรูปภาพ"
            >
              <img
                src={item.img}
                alt={displayName}
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </button>
          ) : (
            <div className="w-9 h-9 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#282A2C] flex items-center justify-center text-slate-400 dark:text-[#8E918F] shrink-0 text-xs font-bold tabular-nums">
              {index + 1}
            </div>
          )}

          <div className="min-w-0 flex-1 space-y-0.5">
            <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-[#E3E3E3] leading-snug line-clamp-2">
              {item.img ? `${index + 1}. ` : ''}{displayName}
            </h3>

            <div className="flex items-center gap-1.5 flex-wrap text-[11px] leading-tight tabular-nums">
              {isEditingExp && onUpdateExp && onToggleExpEditor ? (
                <div
                  data-exp-editor-key={item.id}
                  className="flex items-center gap-1.5 shrink-0 flex-nowrap py-0.5 max-w-full"
                  onClick={(e) => e.stopPropagation()}
                >
                  <MinimalExpiryDatePicker
                    resetKey={item.id}
                    value={normalizedExpIso}
                    onChange={(val) => onUpdateExp(item.id, val)}
                    onClear={() => {
                      onUpdateExp(item.id, '');
                      onToggleExpEditor(null);
                    }}
                    compact={true}
                    showQuickPresets={false}
                    placeholder="เลือกวันหมดอายุ"
                    className="flex-1 min-w-0"
                  />
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleExpEditor(null);
                    }}
                    className="h-8 px-2.5 rounded-lg bg-slate-900 dark:bg-[#A8C7FA] text-white dark:text-[#131314] font-bold hover:opacity-90 cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 relative z-10"
                    title="เสร็จสิ้น"
                  >
                    <Check size={12} strokeWidth={2.5} />
                    <span>เสร็จสิ้น</span>
                  </button>
                </div>
              ) : (
                <>
                  {onToggleExpEditor ? (
                    <button
                      type="button"
                      data-exp-editor-key={item.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        selectWithoutModal();
                        onToggleExpEditor(item.id);
                      }}
                      className={`text-left cursor-pointer hover:underline tabular-nums transition-colors ${
                        hasValidExp
                          ? isExpired || isCurrentYear
                            ? 'text-rose-600 dark:text-[#F28B82] font-semibold'
                            : 'text-slate-600 dark:text-[#C4C7C5] font-semibold'
                          : 'text-slate-400 dark:text-[#8E918F] hover:text-blue-600 dark:hover:text-[#A8C7FA]'
                      }`}
                      title="แตะเพื่อแก้ไขวันหมดอายุ (EXP)"
                    >
                      {hasValidExp
                        ? `EXP ${normalizedExpIso ? formatDisplayDmy(normalizedExpIso) : rawExp}`
                        : '+ EXP'}
                    </button>
                  ) : (
                    hasValidExp && (
                      <span className={isExpired || isCurrentYear ? 'text-rose-600 dark:text-[#F28B82] font-semibold' : 'text-slate-500 dark:text-[#8E918F]'}>
                        EXP {normalizedExpIso ? formatDisplayDmy(normalizedExpIso) : rawExp}
                      </span>
                    )
                  )}
                  <span className="text-slate-300 dark:text-white/15" aria-hidden="true">·</span>
                  <span className="text-slate-500 dark:text-[#8E918F]">Min {item.minStock}</span>
                  <span className="text-slate-300 dark:text-white/15" aria-hidden="true">·</span>
                  <span className={statusTextTone}>{statusLabel}</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 lg:gap-1 shrink-0" data-item-menu-root="true" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelectDetail(item);
            }}
            aria-label={isOk ? `ยกเลิกสถานะตรวจผ่าน: ${displayName}` : `ตรวจผ่าน: ${displayName}`}
            aria-pressed={isOk}
            title={isOk ? 'ตรวจผ่านแล้ว (แตะเพื่อยกเลิก)' : 'แตะเพื่อทำเครื่องหมายตรวจผ่าน'}
            className="w-12 h-12 -my-2 mr-2 lg:w-5 lg:h-5 lg:my-0 lg:mr-0 rounded-full flex items-center justify-center shrink-0 touch-manipulation active:scale-95 transition cursor-pointer"
          >
            <span
              className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 pointer-events-none ${
                isOk
                  ? 'border border-emerald-500/40 text-emerald-600 dark:text-emerald-400'
                  : 'border border-slate-200/80 dark:border-zinc-700/70 text-transparent'
              }`}
            >
              <Check size={12} strokeWidth={2.75} />
            </span>
          </button>
          <div className="relative lg:hidden">
            <button
              type="button"
              onClick={() => onToggleMenu?.(isMenuOpen ? null : item.id)}
              aria-label={`ตัวเลือก: ${displayName}`}
              className="w-9 h-9 lg:w-7 lg:h-7 rounded-lg hover:bg-slate-100 dark:hover:bg-[#282A2C] text-slate-400 hover:text-slate-700 dark:hover:text-[#E3E3E3] flex items-center justify-center transition cursor-pointer touch-manipulation"
              title="แก้ไข / ลบ"
            >
              <MoreVertical size={15} />
            </button>

            {isMenuOpen && (
              <div className="absolute right-0 top-8 z-30 w-44 rounded-xl bg-white dark:bg-[#282A2C] border border-slate-200 dark:border-white/15 shadow-lg py-1 text-xs font-bold text-slate-800 dark:text-[#E3E3E3] animate-in fade-in duration-100">
                {onOpenMobileDetail && (
                  <button
                    type="button"
                    onClick={() => {
                      onToggleMenu?.(null);
                      onOpenMobileDetail(item);
                    }}
                    className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer"
                  >
                    <X size={13} />
                    <span>รายละเอียด / ชำรุด</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    onToggleMenu?.(null);
                    onEdit(item);
                  }}
                  className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer"
                >
                  <Pencil size={13} />
                  <span>แก้ไขรายละเอียด</span>
                </button>

                {onToggleExpEditor && (
                  <button
                    type="button"
                    onClick={() => {
                      onToggleMenu?.(null);
                      selectWithoutModal();
                      onToggleExpEditor(item.id);
                    }}
                    className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer"
                  >
                    <FileText size={13} />
                    <span>แก้ไขวันหมดอายุ</span>
                  </button>
                )}

                {canDelete && (
                  <button
                    type="button"
                    onClick={() => {
                      onToggleMenu?.(null);
                      onDelete(item);
                    }}
                    className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-rose-50 dark:hover:bg-rose-500/15 text-rose-600 dark:text-[#F28B82] border-t border-slate-100 dark:border-white/10 mt-0.5 pt-1.5 cursor-pointer"
                  >
                    <Trash2 size={13} />
                    <span>ลบรายการ</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bottom: Compact Stock Stepper */}
      <div
        className="flex items-center justify-between gap-1.5 pt-1.5 border-t border-slate-100 dark:border-white/10 relative z-10"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="inline-flex items-center gap-0.5 bg-slate-100 dark:bg-[#282A2C] rounded-lg p-0.5 border border-slate-200/80 dark:border-white/10 shrink-0">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              selectWithoutModal();
              onDeltaQty(item.id, -1);
            }}
            className="min-w-[30px] min-h-[34px] rounded bg-white dark:bg-[#1E1F20] text-slate-700 dark:text-[#E3E3E3] hover:bg-slate-200 dark:hover:bg-[#333537] flex items-center justify-center transition-colors duration-100 cursor-pointer relative z-10 select-none touch-manipulation"
            title="ลดจำนวน 1"
          >
            <Minus className="w-3.5 h-3.5 pointer-events-none" />
          </button>
          <span className="min-w-[34px] px-1 text-center font-extrabold text-xs text-slate-900 dark:text-[#E3E3E3] tabular-nums">
            {item.remaining}
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              selectWithoutModal();
              onDeltaQty(item.id, 1);
            }}
            className="min-w-[30px] min-h-[34px] rounded bg-white dark:bg-[#1E1F20] text-slate-700 dark:text-[#E3E3E3] hover:bg-slate-200 dark:hover:bg-[#333537] flex items-center justify-center transition-colors duration-100 cursor-pointer relative z-10 select-none touch-manipulation"
            title="เพิ่มจำนวน 1"
          >
            <Plus className="w-3.5 h-3.5 pointer-events-none" />
          </button>
        </div>

        <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 truncate tabular-nums">
          {item.unit || ''}
        </span>
      </div>
    </div>
  );
});

DrugItemCard.displayName = 'DrugItemCard';

export interface GenericItemCardProps {
  title: string;
  subtitle?: string;
  quantity?: number | string;
  unit?: string;
  statusLabel: string;
  statusVariant?: 'ok' | 'low' | 'danger' | 'neutral';
  onClick?: () => void;
  rightSlot?: React.ReactNode;
}

/**
 * Clean general-purpose memoized ItemCard aligned to tabular-nums,
 * zero backdrop-blur, zero transition-all, and locked shrink-0 badges.
 */
export const ItemCard: React.FC<GenericItemCardProps> = React.memo(({
  title,
  subtitle,
  quantity,
  unit,
  statusLabel,
  statusVariant = 'ok',
  onClick,
  rightSlot,
}) => {
  const badgeClasses =
    statusVariant === 'danger'
      ? 'bg-rose-500/12 text-rose-700 border border-rose-500/25 dark:bg-rose-500/15 dark:text-[#F28B82] dark:border-rose-500/30'
      : statusVariant === 'low'
      ? 'bg-amber-500/12 text-amber-700 border border-amber-500/25 dark:bg-amber-500/15 dark:text-[#FDD663] dark:border-amber-500/30'
      : statusVariant === 'neutral'
      ? 'bg-slate-100 text-slate-600 border border-slate-200 dark:bg-[#282A2C] dark:text-[#C4C7C5] dark:border-white/10'
      : 'bg-emerald-500/12 text-emerald-700 border border-emerald-500/25 dark:bg-emerald-500/15 dark:text-[#81C995] dark:border-emerald-500/30';

  return (
    <div
      onClick={onClick}
      className={`p-3.5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1E1F20] shadow-xs transition-colors duration-150 active:scale-[0.98] active:opacity-80 card-perf flex items-center justify-between gap-3 ${
        onClick ? 'cursor-pointer touch-manipulation' : ''
      }`}
    >
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="text-xs sm:text-sm md:text-base font-bold text-slate-900 dark:text-[#E3E3E3] truncate">
          {title}
        </p>
        {(subtitle || quantity !== undefined) && (
          <p className="text-[11px] md:text-xs text-slate-500 dark:text-[#8E918F] truncate tabular-nums">
            {quantity !== undefined ? `จำนวน: ${quantity}${unit ? ` ${unit}` : ''}` : ''}
            {quantity !== undefined && subtitle ? ' • ' : ''}
            {subtitle || ''}
          </p>
        )}
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <span className={`px-2.5 py-1 rounded-lg text-[10px] md:text-xs font-bold shrink-0 whitespace-nowrap ${badgeClasses}`}>
          {statusLabel}
        </span>
        {rightSlot}
      </div>
    </div>
  );
});

ItemCard.displayName = 'ItemCard';
