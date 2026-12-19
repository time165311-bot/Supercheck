import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Pencil, Trash2 } from 'lucide-react';

export interface ItemContextMenuProps {
  isOpen: boolean;
  x: number;
  y: number;
  itemName: string;
  onClose: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  canDelete?: boolean;
  editLabel?: string;
  deleteLabel?: string;
}

export const ItemContextMenu: React.FC<ItemContextMenuProps> = React.memo(
  ({
    isOpen,
    x,
    y,
    itemName,
    onClose,
    onEdit,
    onDelete,
    canDelete = true,
    editLabel = 'แก้ไขรายละเอียด',
    deleteLabel = 'ลบรายการนี้',
  }) => {
    const menuRef = useRef<HTMLDivElement>(null);
    const [pos, setPos] = useState<{ left: number; top: number }>({ left: x, top: y });

    useLayoutEffect(() => {
      if (!isOpen) return;
      const el = menuRef.current;
      const vw = typeof window !== 'undefined' ? window.innerWidth : 1200;
      const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
      const width = el?.offsetWidth || 204;
      const height = el?.offsetHeight || 110;
      const pad = 8;

      const clampedLeft = Math.max(pad, Math.min(x, vw - width - pad));
      const clampedTop = Math.max(pad, Math.min(y, vh - height - pad));
      setPos({ left: clampedLeft, top: clampedTop });
    }, [isOpen, x, y]);

    useEffect(() => {
      if (!isOpen) return;

      const handlePointerDown = (e: PointerEvent | MouseEvent) => {
        if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
          onClose();
        }
      };
      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onClose();
        }
      };
      const handleScrollOrResize = () => {
        onClose();
      };

      window.addEventListener('pointerdown', handlePointerDown, true);
      window.addEventListener('keydown', handleKeyDown, true);
      window.addEventListener('scroll', handleScrollOrResize, true);
      window.addEventListener('resize', handleScrollOrResize);
      return () => {
        window.removeEventListener('pointerdown', handlePointerDown, true);
        window.removeEventListener('keydown', handleKeyDown, true);
        window.removeEventListener('scroll', handleScrollOrResize, true);
        window.removeEventListener('resize', handleScrollOrResize);
      };
    }, [isOpen, onClose]);

    if (!isOpen || typeof document === 'undefined') return null;

    return createPortal(
      <div
        ref={menuRef}
        role="menu"
        aria-label={itemName || 'เมนูจัดการรายการ'}
        onClick={(e) => e.stopPropagation()}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        style={{ left: `${pos.left}px`, top: `${pos.top}px` }}
        className="fixed z-[1200] w-52 rounded-xl bg-white dark:bg-[#23252a] border border-slate-200/90 dark:border-zinc-700/90 shadow-xl py-1 text-xs font-sans text-slate-800 dark:text-[#E3E3E3] select-none"
      >
        {itemName && (
          <div className="px-3 py-1.5 border-b border-slate-100 dark:border-zinc-700/70 text-[11px] font-medium text-slate-400 dark:text-zinc-400 truncate">
            {itemName}
          </div>
        )}

        {onEdit && (
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onClose();
              onEdit();
            }}
            className="w-full px-3 py-2 text-left flex items-center gap-2 font-medium text-slate-700 dark:text-zinc-200 hover:bg-slate-100/80 dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            <Pencil size={13} className="text-slate-400 dark:text-zinc-400 shrink-0" />
            <span>{editLabel}</span>
          </button>
        )}

        {canDelete && onDelete && (
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onClose();
              onDelete();
            }}
            className={`w-full px-3 py-2 text-left flex items-center gap-2 font-semibold text-rose-600 dark:text-[#F28B82] hover:bg-rose-50 dark:hover:bg-rose-500/15 transition-colors cursor-pointer ${
              onEdit ? 'border-t border-slate-100 dark:border-zinc-700/70 mt-0.5 pt-2' : ''
            }`}
          >
            <Trash2 size={13} className="shrink-0" />
            <span>{deleteLabel}</span>
          </button>
        )}
      </div>,
      document.body
    );
  }
);

ItemContextMenu.displayName = 'ItemContextMenu';
