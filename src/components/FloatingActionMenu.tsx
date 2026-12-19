import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CheckCircle2, CloudUpload, Pencil, Trash2 } from 'lucide-react';

export interface FloatingActionMenuProps {
  isOpen: boolean;
  anchorEl: HTMLElement | null;
  itemName?: string;
  isDefective?: boolean;
  canDelete?: boolean;
  onClose: () => void;
  onEdit: () => void;
  onToggleDefect?: () => void;
  onSaveToDatabase?: () => Promise<boolean | void> | boolean | void;
  onDelete?: () => void;
}

/**
 * Viewport-safe portal action menu anchored to a trigger button.
 * Automatically flips upward near the bottom of the screen so primary
 * actions like "แก้ไขรายละเอียด" and "บันทึกเข้าฐานข้อมูล" are never clipped.
 */
export const FloatingActionMenu: React.FC<FloatingActionMenuProps> = ({
  isOpen,
  anchorEl,
  itemName,
  isDefective = false,
  canDelete = false,
  onClose,
  onEdit,
  onToggleDefect,
  onSaveToDatabase,
  onDelete,
}) => {
  const menuRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ left: number; top: number; ready: boolean }>({
    left: 12,
    top: 12,
    ready: false,
  });

  useLayoutEffect(() => {
    if (!isOpen || !anchorEl || typeof window === 'undefined') {
      setCoords((prev) => (prev.ready ? { ...prev, ready: false } : prev));
      return;
    }
    const anchor = anchorEl.getBoundingClientRect();
    const menuEl = menuRef.current;
    const menuW = menuEl?.offsetWidth || 208;
    const menuH = menuEl?.offsetHeight || 190;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const pad = 10;

    // Align right edge of menu with right edge of trigger, clamped inside viewport
    let left = anchor.right - menuW;
    if (left < pad) left = pad;
    if (left + menuW > vw - pad) left = vw - menuW - pad;

    // Prefer opening below; if not enough space below, flip above
    const spaceBelow = vh - anchor.bottom - pad;
    const spaceAbove = anchor.top - pad;
    let top: number;
    if (spaceBelow >= menuH || spaceBelow >= spaceAbove) {
      top = Math.min(anchor.bottom + 6, vh - menuH - pad);
    } else {
      top = Math.max(pad, anchor.top - menuH - 6);
    }

    setCoords({ left, top, ready: true });
  }, [isOpen, anchorEl]);

  useEffect(() => {
    if (!isOpen) return;
    const openedAt = performance.now();
    const handlePointerDown = (e: PointerEvent | MouseEvent) => {
      const target = e.target as Node | null;
      if (menuRef.current?.contains(target)) return;
      if (anchorEl?.contains(target)) return;
      onClose();
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    const handleScroll = (e: Event) => {
      if (performance.now() - openedAt < 180) return;
      const target = e.target as Node | null;
      if (target && menuRef.current?.contains(target)) return;
      onClose();
    };
    const handleResize = () => onClose();

    window.addEventListener('pointerdown', handlePointerDown, true);
    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown, true);
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleResize);
    };
  }, [isOpen, anchorEl, onClose]);

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      data-floating-action-menu="true"
      aria-label={itemName || 'ตัวเลือกรายการ'}
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      style={{
        left: `${coords.left}px`,
        top: `${coords.top}px`,
        visibility: coords.ready ? 'visible' : 'hidden',
      }}
      className="popover-enter fixed z-[1250] w-52 rounded-2xl bg-white dark:bg-[#1E1F21] border border-slate-200 dark:border-white/[0.1] shadow-2xl py-1.5 text-xs font-sans text-slate-800 dark:text-[#E3E3E3] select-none"
    >
      <button
        type="button"
        role="menuitem"
        onClick={(e) => {
          e.stopPropagation();
          onClose();
          onEdit();
        }}
        className="w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 font-semibold text-slate-900 dark:text-[#E3E3E3] hover:bg-slate-100 dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
      >
        <Pencil size={14} className="text-slate-500 dark:text-zinc-400 shrink-0" />
        <span>แก้ไขรายละเอียด</span>
      </button>

      {onSaveToDatabase && (
        <button
          type="button"
          role="menuitem"
          onClick={(e) => {
            e.stopPropagation();
            onClose();
            void onSaveToDatabase();
          }}
          className="w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 font-medium text-slate-800 dark:text-[#E3E3E3] hover:bg-slate-100 dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
        >
          <CloudUpload size={14} className="text-slate-500 dark:text-zinc-400 shrink-0" />
          <span>บันทึกเข้าฐานข้อมูล</span>
        </button>
      )}

      {onToggleDefect && (
        <button
          type="button"
          role="menuitem"
          onClick={(e) => {
            e.stopPropagation();
            onClose();
            onToggleDefect();
          }}
          className={`w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 font-medium transition-colors cursor-pointer ${
            isDefective
              ? 'text-emerald-700 dark:text-[#81C995] hover:bg-emerald-50 dark:hover:bg-white/[0.06]'
              : 'text-amber-700 dark:text-[#FDD663] hover:bg-amber-50 dark:hover:bg-white/[0.06]'
          }`}
        >
          {isDefective ? (
            <>
              <CheckCircle2 size={14} className="shrink-0" />
              <span>ยกเลิกสถานะชำรุด</span>
            </>
          ) : (
            <>
              <AlertTriangle size={14} className="shrink-0" />
              <span>แจ้งชำรุด</span>
            </>
          )}
        </button>
      )}

      {canDelete && onDelete && (
        <button
          type="button"
          role="menuitem"
          onClick={(e) => {
            e.stopPropagation();
            onClose();
            onDelete();
          }}
          className="w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 font-semibold text-rose-600 dark:text-[#F28B82] hover:bg-rose-50 dark:hover:bg-rose-500/12 border-t border-slate-100 dark:border-white/[0.07] mt-1 pt-2.5 transition-colors cursor-pointer"
        >
          <Trash2 size={14} className="shrink-0" />
          <span>ลบรายการ</span>
        </button>
      )}
    </div>,
    document.body
  );
};
