import React, { useEffect, useState, useRef } from 'react';
import { WifiOff, Wifi } from 'lucide-react';

/**
 * Live network status banner with clinical slide-down transition.
 * Appears immediately when the device goes offline (e.g. OR dead zones)
 * and briefly confirms restoration when back online.
 */
export const NetworkStatusBanner: React.FC = () => {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine !== false : true
  );
  const [showReconnected, setShowReconnected] = useState<boolean>(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    const handleOffline = () => {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      setShowReconnected(false);
      setIsOnline(false);
    };

    const handleOnline = () => {
      setIsOnline(true);
      setShowReconnected(true);
      if (timerRef.current) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => {
        setShowReconnected(false);
        timerRef.current = null;
      }, 2800);
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const visible = !isOnline || showReconnected;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed top-0 inset-x-0 z-[1200] flex justify-center pointer-events-none px-3 pt-2 transition-[transform,opacity] duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
        visible ? 'translate-y-0 opacity-100' : '-translate-y-full opacity-0'
      }`}
    >
      <div
        className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold shadow-lg border backdrop-blur-md ${
          !isOnline
            ? 'bg-amber-950/92 text-amber-100 border-amber-500/45'
            : 'bg-emerald-950/92 text-emerald-100 border-emerald-500/45'
        }`}
      >
        {!isOnline ? (
          <>
            <WifiOff className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span>ออฟไลน์ — ระบบบันทึกในเครื่องไว้ให้ และจะซิงก์ต่อเมื่อมีสัญญาณ</span>
          </>
        ) : (
          <>
            <Wifi className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
            <span>เชื่อมต่ออินเทอร์เน็ตแล้ว</span>
          </>
        )}
      </div>
    </div>
  );
};
