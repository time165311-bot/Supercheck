import React from 'react';
import { Minus, Pencil, Plus, Trash2 } from 'lucide-react';
import { DrugItem } from '../types';

export interface DrugItemCardProps {
  item: DrugItem;
  index: number;
  isExpired: boolean;
  isExpiringSoon: boolean;
  isLowStock: boolean;
  isCurrentYear: boolean;
  onSelectDetail: (item: DrugItem) => void;
  onDeltaQty: (id: string, delta: number) => void;
  onEdit: (item: DrugItem) => void;
  onDelete: (item: DrugItem) => void;
  canDelete?: boolean;
}

export const DrugItemCard: React.FC<DrugItemCardProps> = React.memo(({
  item,
  index,
  isExpired,
  isExpiringSoon,
  isLowStock,
  isCurrentYear,
  onSelectDetail,
  onDeltaQty,
  onEdit,
  onDelete,
  canDelete = true,
}) => {
  const borderTone = isExpired
    ? 'border-rose-300 dark:border-rose-500/40'
    : isExpiringSoon || isLowStock
    ? 'border-amber-200 dark:border-amber-500/35'
    : 'border-slate-200 dark:border-white/10 hover:border-slate-300 dark:hover:border-white/25';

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

  return (
    <div
      className={`px-3 py-2 rounded-xl border bg-white dark:bg-[#1E1F20] text-slate-900 dark:text-[#E3E3E3] transition-colors duration-150 card-perf flex items-center justify-between gap-2 ${borderTone}`}
    >
      {/* Left: Compact Info (Tap to view full Lot/TMT/HIS detail) */}
      <button
        type="button"
        onClick={() => onSelectDetail(item)}
        className="flex-1 min-w-0 text-left cursor-pointer active:opacity-80 touch-manipulation space-y-0.5"
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <h3 className="text-sm font-bold text-slate-900 dark:text-[#E3E3E3] truncate leading-snug">
            {index + 1}. {item.name}
          </h3>
          {(item.tmtCode || item.hospitalDrugCode) && (
            <span className="hidden sm:inline text-[11px] text-slate-400 dark:text-[#8E918F] font-mono shrink-0">
              {item.tmtCode || item.hospitalDrugCode}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-[#8E918F] flex-wrap tabular-nums leading-tight">
          <span>
            <b className="text-slate-800 dark:text-[#E3E3E3]">{item.remaining}</b> {item.unit || ''}
          </span>
          <span aria-hidden="true">·</span>
          <span>Min {item.minStock}</span>
          {item.expDate && (
            <>
              <span aria-hidden="true">·</span>
              <span className={isExpired || isCurrentYear ? 'text-rose-600 dark:text-[#F28B82] font-semibold' : ''}>
                EXP {item.expDate}
              </span>
            </>
          )}
          <span aria-hidden="true">·</span>
          <span className={statusTextTone}>{statusLabel}</span>
        </div>
      </button>

      {/* Right: Compact Stepper + Edit / Delete Icons */}
      <div className="flex items-center gap-1 shrink-0">
        <div className="flex items-center bg-slate-100 dark:bg-[#282A2C] rounded-lg p-0.5 border border-slate-200 dark:border-white/10 shrink-0">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDeltaQty(item.id, -1);
            }}
            className="w-7 h-7 rounded-md bg-white dark:bg-[#1E1F20] text-slate-700 dark:text-[#E3E3E3] hover:bg-slate-200 dark:hover:bg-[#333537] flex items-center justify-center transition-transform active:scale-95 cursor-pointer touch-manipulation"
            title="ลดจำนวน 1"
          >
            <Minus className="w-3 h-3" />
          </button>
          <span className="w-8 text-center font-extrabold text-xs text-slate-900 dark:text-[#E3E3E3] tabular-nums">
            {item.remaining}
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDeltaQty(item.id, 1);
            }}
            className="w-7 h-7 rounded-md bg-white dark:bg-[#1E1F20] text-slate-700 dark:text-[#E3E3E3] hover:bg-slate-200 dark:hover:bg-[#333537] flex items-center justify-center transition-transform active:scale-95 cursor-pointer touch-manipulation"
            title="เพิ่มจำนวน 1"
          >
            <Plus className="w-3 h-3" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => onEdit(item)}
          className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-[#E3E3E3] hover:bg-slate-100 dark:hover:bg-[#282A2C] flex items-center justify-center transition-colors cursor-pointer touch-manipulation"
          title="แก้ไขข้อมูลยา"
        >
          <Pencil className="w-3.5 h-3.5" />
        </button>

        {canDelete && (
          <button
            type="button"
            onClick={() => onDelete(item)}
            className="w-8 h-8 rounded-lg text-rose-500 dark:text-[#F28B82] hover:bg-rose-50 dark:hover:bg-rose-500/15 flex items-center justify-center transition-colors cursor-pointer touch-manipulation"
            title="ลบรายการยา"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}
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
  const cardClasses =
    'bg-white dark:bg-[#1E1F20] border-slate-200 dark:border-white/10 text-slate-900 dark:text-[#E3E3E3] hover:border-slate-300 dark:hover:border-white/25';
  void cardClasses;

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
