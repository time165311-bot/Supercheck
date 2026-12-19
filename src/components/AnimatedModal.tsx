import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export interface AnimatedModalProps {
  isOpen: boolean;
  onClose: () => void;
  children: React.ReactNode;
  zIndexClass?: string;
  backdropClassName?: string;
  panelClassName?: string;
  asForm?: boolean;
  onSubmit?: (e: React.FormEvent<HTMLFormElement>) => void;
  ariaLabel?: string;
  closeOnBackdrop?: boolean;
  closeOnEscape?: boolean;
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export const AnimatedModal: React.FC<AnimatedModalProps> = ({
  isOpen,
  onClose,
  children,
  zIndexClass = 'z-50',
  backdropClassName = 'items-center justify-center p-3 sm:p-4 bg-black/55 backdrop-blur-[2px]',
  panelClassName = '',
  asForm = false,
  onSubmit,
  ariaLabel,
  closeOnBackdrop = true,
  closeOnEscape = true,
}) => {
  const [shouldRender, setShouldRender] = useState(isOpen);
  const [animateOpen, setAnimateOpen] = useState(false);
  const panelRef = useRef<HTMLElement | null>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (isOpen) {
      prevFocusRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setShouldRender(true);
      let raf2 = 0;
      const raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(() => {
          setAnimateOpen(true);
        });
      });
      return () => {
        window.cancelAnimationFrame(raf1);
        if (raf2) window.cancelAnimationFrame(raf2);
      };
    }

    setAnimateOpen(false);
    const timer = window.setTimeout(() => {
      setShouldRender(false);
      if (prevFocusRef.current && document.body.contains(prevFocusRef.current)) {
        prevFocusRef.current.focus();
      }
      prevFocusRef.current = null;
    }, 185);
    return () => window.clearTimeout(timer);
  }, [isOpen]);

  // Escape key close + keyboard focus trap inside dialog
  useEffect(() => {
    if (!isOpen || !shouldRender) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && closeOnEscape) {
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key === 'Tab' && panelRef.current) {
        const focusable = Array.from(
          panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
        ).filter((el) => el.offsetParent !== null);
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey) {
          if (document.activeElement === first || !panelRef.current.contains(document.activeElement)) {
            e.preventDefault();
            last.focus();
          }
        } else if (document.activeElement === last || !panelRef.current.contains(document.activeElement)) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, shouldRender, closeOnEscape]);

  if (!shouldRender || typeof document === 'undefined') return null;

  const baseBackdropCls = `fixed inset-0 ${zIndexClass} flex select-none transition-opacity duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${backdropClassName} ${
    animateOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'
  }`;

  const basePanelCls = `transition-[transform,opacity] duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${panelClassName} ${
    animateOpen
      ? 'opacity-100 scale-100 translate-y-0'
      : 'opacity-0 scale-[0.97] translate-y-2 pointer-events-none'
  }`;

  const handleBackdropClick = () => {
    if (closeOnBackdrop) onClose();
  };

  const content = asForm ? (
    <div className={baseBackdropCls} onClick={handleBackdropClick}>
      <form
        ref={(el) => {
          panelRef.current = el;
        }}
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        onSubmit={onSubmit}
        onClick={(e) => e.stopPropagation()}
        className={basePanelCls}
      >
        {children}
      </form>
    </div>
  ) : (
    <div className={baseBackdropCls} onClick={handleBackdropClick}>
      <div
        ref={(el) => {
          panelRef.current = el;
        }}
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        onClick={(e) => e.stopPropagation()}
        className={basePanelCls}
      >
        {children}
      </div>
    </div>
  );

  return createPortal(content, document.body);
};
