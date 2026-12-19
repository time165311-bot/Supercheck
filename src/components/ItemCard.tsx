import React, { useState } from 'react';
import {
  Check,
  Minus,
  MoreVertical,
  Plus,
  X,
} from 'lucide-react';
import { DrugItem } from '../types';
import { sanitizeItemName } from '../utils/itemUtils';
import { normalizeExpDateToIso } from '../utils/dateUtils';
import { MinimalExpiryDatePicker, formatDisplayDmy } from './MinimalExpiryDatePicker';
import { FloatingActionMenu } from './FloatingActionMenu';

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
  onToggleDefect?: (item: DrugItem) => void;
  onOpenMobileDetail?: (item: DrugItem) => void;
  onSelectCardOnly?: (item: DrugItem) => void;
  onHover?: (drugId: string) => void;
  onHoverLeave?: () => void;
  onDeltaQty: (id: string, delta: number) => void;
  onEdit: (item: DrugItem) => void;
  onSaveToDatabase?: (item: DrugItem) => Promise<boolean | void> | boolean | void;
  onDelete: (item: DrugItem) => void;
  onZoomImage?: (imgUrl: string) => void;
  onContextMenu?: (e: React.MouseEvent, item: DrugItem) => void;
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
  onToggleDefect,
  onOpenMobileDetail,
  onSelectCardOnly,
  onHover,
  onHoverLeave,
  onDeltaQty,
  onEdit,
  onSaveToDatabase,
  onDelete,
  onZoomImage,
  onContextMenu,
  canDelete = true,
}) => {
  const [menuAnchorEl, setMenuAnchorEl] = useState<HTMLElement | null>(null);
  const isOk = weekStatus === 'normal';
  const isBad = weekStatus === 'defective';

  // Borderless 2D-tactile minimalist full-card gradients (Light & Dark tailored)
  const surfaceTone = isBad
    ? 'card-surface-bad'
    : isOk
    ? 'card-surface-ok'
    : isSelected
    ? 'card-surface-selected'
    : 'card-surface-default';

  const statusLabel = isBad
    ? 'ชำรุด'
    : isOk
    ? 'ตรวจแล้ว'
    : isExpired
    ? 'หมดอายุ'
    : isExpiringSoon
    ? 'ใกล้หมดอายุ'
    : isLowStock
    ? 'สต็อกต่ำ'
    : 'พร้อมใช้';

  const statusTextTone = isBad || isExpired
    ? 'text-rose-600 dark:text-[#F28B82] font-medium'
    : isExpiringSoon || isLowStock
    ? 'text-amber-600 dark:text-[#FDD663] font-medium'
    : isOk
    ? 'text-emerald-600 dark:text-[#81C995] font-medium'
    : 'text-slate-500 dark:text-zinc-400 font-medium';

  const displayName = sanitizeItemName(item.name);
  const rawExp = String(item.expDate || item.exp || '').trim();
  const normalizedExpIso = normalizeExpDateToIso(rawExp);
  const hasValidExp = Boolean(rawExp && rawExp !== '-' && !/^no\s*exp$/i.test(rawExp));

  const selectWithoutModal = () => {
    if (onSelectCardOnly) onSelectCardOnly(item);
    else onSelectDetail(item);
  };

  const handleCardSurfaceClick = () => {
    // On mobile/tablet (< lg), tapping the card itself toggles the checked frame cleanly
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      onSelectDetail(item);
      return;
    }
    selectWithoutModal();
  };

  return (
    <div
      onMouseEnter={onHover ? () => onHover(item.id) : undefined}
      onMouseLeave={onHoverLeave}
      onClick={handleCardSurfaceClick}
      onContextMenu={onContextMenu ? (e) => onContextMenu(e, item) : undefined}
      className={`w-full px-3.5 py-3 rounded-2xl transition-[background-image,box-shadow,transform] duration-200 active:scale-[0.99] space-y-2 text-slate-900 dark:text-zinc-100 relative cursor-pointer select-none list-card-perf ${surfaceTone}`}
    >
      {/* Top: Thumbnail / Quiet Index + Title & EXP + Status Toggles */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          {item.img && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onZoomImage?.(item.img!);
              }}
              className="w-9 h-9 rounded-lg overflow-hidden border border-slate-200/80 dark:border-white/10 shrink-0 cursor-pointer hover:opacity-85"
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
          )}

          <div className="min-w-0 flex-1 space-y-1">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F1F3F5] leading-snug line-clamp-2">
              <span className="text-slate-400 dark:text-[#9AA0A6] font-medium tabular-nums mr-1.5">
                {index + 1}.
              </span>
              {displayName}
            </h3>

            <div className="flex items-center gap-1.5 flex-wrap text-xs leading-tight tabular-nums">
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
                    className="h-8 px-2.5 rounded-lg bg-slate-900 dark:bg-[#282A2C] dark:border dark:border-white/15 text-white dark:text-[#E3E3E3] font-semibold hover:opacity-90 cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 relative z-10"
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
                            : 'text-slate-600 dark:text-[#D1D5DB] font-medium'
                          : 'text-slate-400 dark:text-[#A3A8AE] hover:text-slate-900 dark:hover:text-white'
                      }`}
                      title="แตะเพื่อแก้ไขวันหมดอายุ (EXP)"
                    >
                      {hasValidExp
                        ? `EXP ${normalizedExpIso ? formatDisplayDmy(normalizedExpIso) : rawExp}`
                        : '+ EXP'}
                    </button>
                  ) : (
                    hasValidExp && (
                      <span className={isExpired || isCurrentYear ? 'text-rose-600 dark:text-[#F28B82] font-semibold' : 'text-slate-600 dark:text-[#A3A8AE]'}>
                        EXP {normalizedExpIso ? formatDisplayDmy(normalizedExpIso) : rawExp}
                      </span>
                    )
                  )}
                  <span className="text-slate-300 dark:text-white/20" aria-hidden="true">·</span>
                  <span className="text-slate-500 dark:text-[#A3A8AE]">Min {item.minStock}</span>
                  <span className="text-slate-300 dark:text-white/20" aria-hidden="true">·</span>
                  <span className={`font-medium ${statusTextTone}`}>
                    {statusLabel}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0" data-item-menu-root="true" onClick={(e) => e.stopPropagation()}>
          {/* Desktop Quick Defect & Check Controls (hidden on mobile where tapping the card toggles frame highlight) */}
          {onToggleDefect && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleDefect(item);
              }}
              aria-label={isBad ? `ยกเลิกสถานะชำรุด: ${displayName}` : `แจ้งชำรุด: ${displayName}`}
              aria-pressed={isBad}
              title={isBad ? 'ชำรุด (คลิกเพื่อยกเลิก)' : 'ทำเครื่องหมายชำรุด / มีปัญหา'}
              className={`hidden lg:flex w-8 h-8 rounded-full items-center justify-center shrink-0 transition-colors cursor-pointer ${
                isBad
                  ? 'bg-rose-500/15 text-rose-600 dark:text-[#F28B82]'
                  : 'text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:text-zinc-500 dark:hover:text-[#F28B82] dark:hover:bg-rose-500/10'
              }`}
            >
              <X size={14} strokeWidth={2.5} className="pointer-events-none" />
            </button>
          )}

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelectDetail(item);
            }}
            aria-label={isOk ? `ยกเลิกสถานะตรวจผ่าน: ${displayName}` : `ตรวจผ่าน: ${displayName}`}
            aria-pressed={isOk}
            title={isOk ? 'ตรวจผ่านแล้ว (คลิกเพื่อยกเลิก)' : 'คลิกเพื่อทำเครื่องหมายตรวจผ่าน'}
            className="hidden lg:flex w-8 h-8 rounded-full items-center justify-center shrink-0 transition cursor-pointer hover:bg-emerald-50 dark:hover:bg-emerald-500/10"
          >
            <span
              className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 pointer-events-none transition-colors ${
                isOk
                  ? 'bg-emerald-500/15 border border-emerald-500/60 text-emerald-600 dark:text-emerald-400'
                  : 'border border-slate-300 dark:border-zinc-600 text-transparent hover:border-emerald-400'
              }`}
            >
              <Check size={12} strokeWidth={2.75} />
            </span>
          </button>

          {/* Mobile 3-dot Menu via viewport-safe Portal (never clipped at bottom) */}
          <div className="relative lg:hidden">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (isMenuOpen) {
                  setMenuAnchorEl(null);
                  onToggleMenu?.(null);
                } else {
                  setMenuAnchorEl(e.currentTarget);
                  onToggleMenu?.(item.id);
                }
              }}
              aria-label={`ตัวเลือก: ${displayName}`}
              aria-expanded={isMenuOpen}
              className="w-9 h-9 rounded-lg hover:bg-black/5 dark:hover:bg-white/[0.08] text-slate-500 dark:text-zinc-400 hover:text-slate-800 dark:hover:text-[#E3E3E3] flex items-center justify-center transition-colors cursor-pointer touch-manipulation"
              title="ตัวเลือก"
            >
              <MoreVertical size={16} />
            </button>

            <FloatingActionMenu
              isOpen={isMenuOpen}
              anchorEl={isMenuOpen ? menuAnchorEl : null}
              itemName={displayName}
              isDefective={isBad}
              canDelete={canDelete}
              onClose={() => {
                setMenuAnchorEl(null);
                onToggleMenu?.(null);
              }}
              onEdit={() => onEdit(item)}
              onSaveToDatabase={onSaveToDatabase ? () => onSaveToDatabase(item) : undefined}
              onToggleDefect={onToggleDefect ? () => onToggleDefect(item) : undefined}
              onDelete={() => onDelete(item)}
            />
          </div>
        </div>
      </div>

      {/* Bottom: Accessible Stock Stepper */}
      <div
        className="flex items-center justify-between gap-2 pt-0.5 relative z-10"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="inline-flex items-center rounded-xl border border-slate-200/85 dark:border-zinc-800 divide-x divide-slate-200/80 dark:divide-zinc-800 bg-transparent shrink-0 overflow-hidden">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDeltaQty(item.id, -1);
            }}
            aria-label={`ลดจำนวน ${displayName}`}
            className="w-9 h-9 text-slate-500 dark:text-zinc-400 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-zinc-800 dark:hover:text-white flex items-center justify-center transition-colors duration-100 cursor-pointer relative z-10 select-none touch-manipulation"
            title="ลดจำนวน 1"
          >
            <Minus className="w-3.5 h-3.5 pointer-events-none" />
          </button>
          <span className="min-w-[38px] px-2 text-center font-semibold text-[13px] text-slate-900 dark:text-[#F1F3F5] tabular-nums">
            {item.remaining}
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDeltaQty(item.id, 1);
            }}
            aria-label={`เพิ่มจำนวน ${displayName}`}
            className="w-9 h-9 text-slate-500 dark:text-zinc-300 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-zinc-800 dark:hover:text-white flex items-center justify-center transition-colors duration-100 cursor-pointer relative z-10 select-none touch-manipulation"
            title="เพิ่มจำนวน 1"
          >
            <Plus className="w-3.5 h-3.5 pointer-events-none" />
          </button>
        </div>

        <span className="text-xs font-medium text-slate-500 dark:text-[#A3A8AE] truncate tabular-nums">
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
        <p className="text-sm sm:text-[15px] font-bold text-slate-900 dark:text-[#F1F3F5] truncate">
          {title}
        </p>
        {(subtitle || quantity !== undefined) && (
          <p className="text-xs text-slate-500 dark:text-[#A3A8AE] truncate tabular-nums">
            {quantity !== undefined ? `จำนวน: ${quantity}${unit ? ` ${unit}` : ''}` : ''}
            {quantity !== undefined && subtitle ? ' • ' : ''}
            {subtitle || ''}
          </p>
        )}
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <span className={`px-2.5 py-1 rounded-lg text-xs font-bold shrink-0 whitespace-nowrap ${badgeClasses}`}>
          {statusLabel}
        </span>
        {rightSlot}
      </div>
    </div>
  );
});

ItemCard.displayName = 'ItemCard';
