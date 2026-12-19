import React, { useState } from 'react';
import { Check, RefreshCw, X, AlertCircle } from 'lucide-react';
import { EquipmentItem } from '../types';
import { MinimalExpiryDatePicker } from './MinimalExpiryDatePicker';
import { AnimatedModal } from './AnimatedModal';

interface QuickReplaceModalProps {
  isOpen: boolean;
  item: EquipmentItem | null;
  category: 'bag' | 'cart';
  groupName: string;
  itemIndex: number;
  onClose: () => void;
  onConfirm: (category: 'bag' | 'cart', groupName: string, itemIndex: number, newExp: string) => void;
}

export const QuickReplaceModal: React.FC<QuickReplaceModalProps> = ({
  isOpen,
  item,
  category,
  groupName,
  itemIndex,
  onClose,
  onConfirm,
}) => {
  const [newExpDate, setNewExpDate] = useState(() => {
    const d = new Date();
    d.setFullYear(d.getFullYear() + 1);
    return d.toISOString().split('T')[0];
  });
  const [formError, setFormError] = useState<string>('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newExpDate) {
      setFormError('กรุณาระบุวันหมดอายุใหม่');
      return;
    }
    setFormError('');
    onConfirm(category, groupName, itemIndex, newExpDate);
    onClose();
  };

  if (!item) return null;

  return (
    <AnimatedModal
      isOpen={isOpen}
      onClose={() => {
        setFormError('');
        onClose();
      }}
      zIndexClass="z-50"
      ariaLabel="เปลี่ยนของใหม่ / อัปเดตวันหมดอายุ"
      backdropClassName="items-center justify-center p-4 bg-slate-950/70 backdrop-blur-[2px]"
      panelClassName="bg-white dark:bg-slate-900 rounded-3xl p-5 sm:p-6 max-w-sm w-full shadow-xl border border-slate-200 dark:border-slate-800 space-y-4 text-[13px]"
    >
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <RefreshCw className="w-4 h-4 text-sky-600 dark:text-sky-400" />
          <h3 className="font-bold text-slate-900 dark:text-white text-[15px]">
            เปลี่ยนของใหม่ / อัปเดตวันหมดอายุ
          </h3>
        </div>
        <button
          type="button"
          aria-label="ปิดหน้าต่าง"
          onClick={() => {
            setFormError('');
            onClose();
          }}
          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Item Info */}
      <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700">
        <div className="font-bold text-slate-900 dark:text-white">{item.name}</div>
        <div className="text-xs text-slate-500 dark:text-slate-300 mt-0.5">
          ตำแหน่ง: {category === 'bag' ? 'กระเป๋า Emergency' : 'รถ Emergency'} ({groupName})
        </div>
        <div className="text-xs text-red-600 dark:text-red-400 font-medium mt-1 flex items-center whitespace-nowrap tabular-nums">
          <span>วันหมดอายุเดิม: {item.exp || 'ไม่ได้ระบุ'}</span>
        </div>
      </div>

      {/* Date Selector Form */}
      <form onSubmit={handleSubmit} className="space-y-3">
        <div>
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-200 mb-1.5">
            ระบุวันหมดอายุของล็อตใหม่
          </label>
          <MinimalExpiryDatePicker
            value={newExpDate}
            onChange={(val) => {
              setNewExpDate(val);
              if (formError) setFormError('');
            }}
            showQuickPresets={true}
          />
        </div>

        {formError && (
          <div
            role="alert"
            className="flex items-center gap-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 rounded-xl px-3 py-2"
          >
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{formError}</span>
          </div>
        )}

        <p className="text-xs text-slate-500 dark:text-slate-300 leading-relaxed">
          * ระบบจะบันทึกการเปลี่ยนของใหม่ในเครื่องทันที โดยไม่ต้องส่งรายงานเข้า Google Sheets
        </p>

        {/* Action buttons */}
        <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={() => {
              setFormError('');
              onClose();
            }}
            className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 font-medium tap-press cursor-pointer"
          >
            ยกเลิก
          </button>
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-semibold tap-press cursor-pointer flex items-center gap-1"
          >
            <Check className="w-3.5 h-3.5" />
            <span>ยืนยันเปลี่ยนของใหม่</span>
          </button>
        </div>
      </form>
    </AnimatedModal>
  );
};
