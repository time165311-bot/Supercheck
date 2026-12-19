import React, { useState, useEffect, useRef } from 'react';
import { ArrowUp, ArrowDown } from 'lucide-react';

interface GlobalScrollButtonsProps {
  onNavigateHome?: () => void;
  showHomeButton?: boolean;
  isBottomBarVisible?: boolean;
  isAnyModalOpen?: boolean;
  scrollContainerRef?: React.RefObject<HTMLElement | null>;
}

export const GlobalScrollButtons: React.FC<GlobalScrollButtonsProps> = React.memo(({
  isBottomBarVisible = true,
  isAnyModalOpen = false,
  scrollContainerRef,
}) => {
  const [showButtons, setShowButtons] = useState(false);
  const [isScrolling, setIsScrolling] = useState(false);
  const showButtonsRef = useRef(false);
  const isScrollingRef = useRef(false);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rafIdRef = useRef<number | null>(null);

  useEffect(() => {
    const targetEl = scrollContainerRef?.current;

    const handleScroll = () => {
      if (rafIdRef.current !== null) return;
      rafIdRef.current = window.requestAnimationFrame(() => {
        rafIdRef.current = null;
        const scrollTop = targetEl ? targetEl.scrollTop : window.scrollY;
        const isScrolledDown = scrollTop > 150;

        if (showButtonsRef.current !== isScrolledDown) {
          showButtonsRef.current = isScrolledDown;
          setShowButtons(isScrolledDown);
        }

        if (isScrolledDown) {
          if (!isScrollingRef.current) {
            isScrollingRef.current = true;
            setIsScrolling(true);
          }
          if (hideTimerRef.current) {
            clearTimeout(hideTimerRef.current);
          }
          hideTimerRef.current = setTimeout(() => {
            isScrollingRef.current = false;
            setIsScrolling(false);
          }, 1600);
        } else {
          if (hideTimerRef.current) {
            clearTimeout(hideTimerRef.current);
            hideTimerRef.current = null;
          }
          if (isScrollingRef.current) {
            isScrollingRef.current = false;
            setIsScrolling(false);
          }
        }
      });
    };

    const listenTarget: HTMLElement | Window = targetEl || window;
    listenTarget.addEventListener('scroll', handleScroll, { passive: true });

    return () => {
      listenTarget.removeEventListener('scroll', handleScroll);
      if (rafIdRef.current !== null) window.cancelAnimationFrame(rafIdRef.current);
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    };
  }, [scrollContainerRef]);

  if (isAnyModalOpen) return null;

  const scrollToTop = () => {
    const el = scrollContainerRef?.current;
    if (el) {
      el.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const scrollToBottom = () => {
    const el = scrollContainerRef?.current;
    if (el) {
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    } else {
      window.scrollTo({
        top: Math.max(document.body.scrollHeight, document.documentElement.scrollHeight),
        behavior: 'smooth',
      });
    }
  };

  const isVisible = showButtons && isScrolling;

  return (
    <div
      style={{
        zIndex: 30,
        opacity: isVisible ? 1 : 0,
        pointerEvents: isVisible ? 'auto' : 'none',
        transform: isVisible ? 'translate3d(0, 0, 0) scale(1)' : 'translate3d(20px, 0, 0) scale(0.9)',
      }}
      className={`fixed right-4 lg:right-8 flex flex-col gap-2 items-center select-none transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none transform-gpu ${
        isBottomBarVisible
          ? 'bottom-[calc(96px+env(safe-area-inset-bottom,0px))] lg:bottom-28'
          : 'bottom-[calc(24px+env(safe-area-inset-bottom,0px))] lg:bottom-28'
      }`}
    >
      {/* 1. ปุ่ม [↑] (Scroll to Top) */}
      <button
        type="button"
        onClick={scrollToTop}
        className="w-11 h-11 rounded-2xl bg-white dark:bg-slate-800 text-blue-600 border border-blue-200 dark:border-slate-700 shadow-md transition-transform duration-150 active:scale-95 active:opacity-80 flex items-center justify-center cursor-pointer"
        title="เลื่อนขึ้นบนสุด"
      >
        <ArrowUp className="w-5 h-5 stroke-[2.5]" />
      </button>

      {/* 2. ปุ่ม [↓] (Scroll to Bottom) */}
      <button
        type="button"
        onClick={scrollToBottom}
        className="w-11 h-11 rounded-2xl bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 shadow-md transition-transform duration-150 active:scale-95 active:opacity-80 flex items-center justify-center cursor-pointer"
        title="เลื่อนลงล่างสุด"
      >
        <ArrowDown className="w-5 h-5 stroke-[2.5]" />
      </button>
    </div>
  );
});
