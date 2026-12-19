import React, { useState, useEffect } from 'react';
import { DrugItem, EquipmentItem, ListConfig, CheckItemState } from '../types';

interface DashboardChartProps {
  drugs: DrugItem[];
  equipment: Record<string, EquipmentItem[]>;
  lists: Record<'bag' | 'cart', ListConfig>;
  globalChecks: Record<string, Record<string, CheckItemState>>;
  overallStats: {
    grandTotal: number;
    grandChecked: number;
    grandNormal: number;
    grandDefective: number;
    completionPct: number;
  };
}

export const DashboardChart: React.FC<DashboardChartProps> = ({
  overallStats,
}) => {
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setIsLoaded(true), 80);
    return () => window.clearTimeout(timer);
  }, []);

  const total = overallStats.grandTotal;
  const pendingCount = Math.max(0, total - overallStats.grandChecked);
  const strokeWidth = 4;
  const radius = 15.9155;

  // Guard against division by zero when total === 0
  const normalSegment = total > 0 ? (overallStats.grandNormal / total) * 100 : 0;
  const defectiveSegment = total > 0 ? (overallStats.grandDefective / total) * 100 : 0;

  return (
    <div className="bg-white dark:bg-[#1E1F20] rounded-3xl p-5 shadow-xl border border-slate-200/80 dark:border-white/10 view-enter">
      <div className="flex justify-between items-center mb-4">
        <h2 className="text-sm font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-blue-500"></span>
          สถิติความพร้อมประจำวัน
        </h2>
        <span className="text-[11px] bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-300 font-semibold px-2.5 py-1 rounded-full">
          Real-time
        </span>
      </div>

      <div className="flex items-center justify-around py-2 gap-4">
        {/* SVG Clean Donut */}
        <div className="relative w-28 h-28 flex items-center justify-center filter drop-shadow-md shrink-0">
          <svg className="w-full h-full transform -rotate-90" viewBox="0 0 36 36">
            <circle
              cx="18"
              cy="18"
              r={radius}
              className="text-slate-100 dark:text-slate-800"
              strokeWidth={strokeWidth}
              stroke="currentColor"
              fill="none"
            />
            <circle
              cx="18"
              cy="18"
              r={radius}
              className="text-emerald-500 transition-[stroke-dasharray,stroke-dashoffset] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
              strokeDasharray={`${isLoaded ? normalSegment : 0}, 100`}
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              stroke="currentColor"
              fill="none"
            />
            {defectiveSegment > 0 && (
              <circle
                cx="18"
                cy="18"
                r={radius}
                className="text-rose-500 transition-[stroke-dasharray,stroke-dashoffset] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
                strokeDasharray={`${isLoaded ? defectiveSegment : 0}, 100`}
                strokeDashoffset={isLoaded ? `-${normalSegment}` : 0}
                strokeWidth={strokeWidth}
                strokeLinecap="round"
                stroke="currentColor"
                fill="none"
              />
            )}
          </svg>
          <div className="absolute text-center tabular-nums">
            <span className="text-xl font-black text-slate-800 dark:text-white block leading-none">
              {overallStats.completionPct}%
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold">
              ตรวจแล้ว
            </span>
          </div>
        </div>

        {/* Minimal Summary List */}
        <div className="space-y-2.5 min-w-[140px] flex-1 max-w-[200px]">
          <div className="flex items-center gap-2.5 bg-emerald-50/70 dark:bg-emerald-500/10 px-3 py-1.5 rounded-xl border border-emerald-100/70 dark:border-emerald-500/20">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0"></span>
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">ปกติพร้อมใช้</span>
            <span className="text-xs font-extrabold text-emerald-600 dark:text-emerald-400 ml-auto tabular-nums">{overallStats.grandNormal}</span>
          </div>
          <div className="flex items-center gap-2.5 bg-rose-50/70 dark:bg-rose-500/10 px-3 py-1.5 rounded-xl border border-rose-100/70 dark:border-rose-500/20">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500 shrink-0"></span>
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">ต้องตรวจสอบ</span>
            <span className="text-xs font-extrabold text-rose-600 dark:text-rose-400 ml-auto tabular-nums">{overallStats.grandDefective}</span>
          </div>
          <div className="flex items-center gap-2.5 bg-slate-100/80 dark:bg-slate-800/70 px-3 py-1.5 rounded-xl border border-slate-200/70 dark:border-slate-700/70">
            <span className="w-2.5 h-2.5 rounded-full bg-slate-400 shrink-0"></span>
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">รอตรวจเช็ก</span>
            <span className="text-xs font-extrabold text-slate-600 dark:text-slate-300 ml-auto tabular-nums">{pendingCount}</span>
          </div>
        </div>
      </div>
    </div>
  );
};
