import React, { useEffect, useState } from 'react';

interface SubmissionLoadingModalProps {
  isOpen: boolean;
  progressPercent: number;
  statusText: string;
}

export const SubmissionLoadingModal: React.FC<SubmissionLoadingModalProps> = ({
  isOpen,
  progressPercent,
  statusText,
}) => {
  const [displayNumber, setDisplayNumber] = useState(0);
  const [shouldRender, setShouldRender] = useState(isOpen);
  const [animateOpen, setAnimateOpen] = useState(false);

  // Smooth fade-in and fade-out mount cycle
  useEffect(() => {
    if (isOpen) {
      setShouldRender(true);
      const raf = window.requestAnimationFrame(() => setAnimateOpen(true));
      return () => window.cancelAnimationFrame(raf);
    }
    setAnimateOpen(false);
    const timer = window.setTimeout(() => setShouldRender(false), 185);
    return () => window.clearTimeout(timer);
  }, [isOpen]);

  // Smooth number-by-number ticker: 0 up to progressPercent
  useEffect(() => {
    if (!isOpen) {
      setDisplayNumber(0);
      return;
    }

    const interval = setInterval(() => {
      setDisplayNumber((prev) => {
        if (prev < progressPercent) {
          const diff = progressPercent - prev;
          const step = diff > 30 ? 3 : diff > 10 ? 2 : 1;
          return Math.min(prev + step, progressPercent);
        }
        return prev;
      });
    }, 18);

    return () => clearInterval(interval);
  }, [isOpen, progressPercent]);

  if (!shouldRender) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className={`fixed inset-0 z-[1000] flex flex-col items-center justify-center p-4 bg-black/80 backdrop-blur-[2px] select-none transition-opacity duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
        animateOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'
      }`}
    >
      <div
        className={`flex flex-col items-center transition-[transform,opacity] duration-[180ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
          animateOpen ? 'scale-100 opacity-100' : 'scale-95 opacity-0'
        }`}
      >
        <div className="relative w-28 h-28 flex items-center justify-center">
          <div className="absolute inset-0 rounded-full border-2 border-sky-500/20 opacity-40" />

          <svg className="w-full h-full transform -rotate-90 animate-spin [animation-duration:2.5s]" viewBox="0 0 100 100">
            <defs>
              <linearGradient id="loaderGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#38bdf8" />
                <stop offset="100%" stopColor="#2563eb" />
              </linearGradient>
            </defs>
            <circle
              cx="50"
              cy="50"
              r="38"
              className="stroke-white/10"
              strokeWidth="3.5"
              fill="transparent"
            />
            <circle
              cx="50"
              cy="50"
              r="38"
              stroke="url(#loaderGradient)"
              strokeWidth="4"
              strokeDasharray={2 * Math.PI * 38}
              strokeDashoffset={2 * Math.PI * 38 * 0.35}
              strokeLinecap="round"
              fill="transparent"
            />
          </svg>

          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-3xl font-bold text-white tabular-nums tracking-tight drop-shadow-md">
              {displayNumber}%
            </span>
          </div>
        </div>

        <p className="mt-5 text-sm font-medium text-white/90 drop-shadow-sm tracking-wide text-center max-w-xs">
          {statusText || 'กำลังบันทึกและส่งข้อมูล...'}
        </p>
      </div>
    </div>
  );
};
