import React, { useEffect, useState } from 'react';

export interface AnimatedModalProps {
  isOpen: boolean;
  onClose: () => void;
  children: React.ReactNode;
  zIndexClass?: string;
  backdropClassName?: string;
  panelClassName?: string;
  asForm?: boolean;
  onSubmit?: (e: React.FormEvent<HTMLFormElement>) => void;
}

export const AnimatedModal: React.FC<AnimatedModalProps> = ({
  isOpen,
  onClose,
  children,
  zIndexClass = 'z-50',
  backdropClassName = 'items-center justify-center p-3 sm:p-4 bg-black/50',
  panelClassName = '',
  asForm = false,
  onSubmit,
}) => {
  const [shouldRender, setShouldRender] = useState(isOpen);
  const [animateOpen, setAnimateOpen] = useState(false);

  useEffect(() => {
    if (isOpen) {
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
    }, 280);
    return () => window.clearTimeout(timer);
  }, [isOpen]);

  if (!shouldRender) return null;

  const baseBackdropCls = `fixed inset-0 ${zIndexClass} flex select-none transition-all duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${backdropClassName} ${
    animateOpen
      ? 'opacity-100 backdrop-blur-xs'
      : 'opacity-0 backdrop-blur-none pointer-events-none'
  }`;

  const basePanelCls = `transition-all duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] will-change-transform ${panelClassName} ${
    animateOpen
      ? 'opacity-100 scale-100 translate-y-0'
      : 'opacity-0 scale-95 translate-y-4 pointer-events-none'
  }`;

  if (asForm) {
    return (
      <div className={baseBackdropCls} onClick={onClose}>
        <form
          onSubmit={onSubmit}
          onClick={(e) => e.stopPropagation()}
          className={basePanelCls}
        >
          {children}
        </form>
      </div>
    );
  }

  return (
    <div className={baseBackdropCls} onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className={basePanelCls}>
        {children}
      </div>
    </div>
  );
};
