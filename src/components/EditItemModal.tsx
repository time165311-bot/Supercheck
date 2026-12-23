import React, { useState, useRef, useEffect, useMemo } from 'react';
import { X, Save, Trash2, Upload, Image as ImageIcon, Plus, Minus, Layers, Hash, Calendar, RotateCcw, RotateCw, Pencil, SlidersHorizontal, AlertTriangle } from 'lucide-react';
import { EquipmentItem } from '../types';
import { getItemSubItemsInfo, getItemSizes, getItemReadingConfig, getDefaultCriteriaText, isO2TankItem, resolveItemUnitText, parseSubExps, findMatchingSubItemIndex } from '../utils/itemUtils';
import { normalizeExpDateToIso } from '../utils/dateUtils';
import { compressImageForFirestore } from '../utils/helpers';
import { MinimalExpiryDatePicker } from './MinimalExpiryDatePicker';
import { useHistoryLayer } from '../hooks/useNavigationHistory';
import { AnimatedModal } from './AnimatedModal';
import { generateSafeId } from '../utils/safeUtils';

export interface SubExpField {
  id: string;
  label: string;
  date: string;
  qty: number | string;
  hasNoExp?: boolean;
}

export interface EditItemModalProps {
  isOpen: boolean;
  onClose: () => void;
  item?: EquipmentItem | null;
  groups: string[];
  mode?: 'add' | 'edit';
  type?: 'bag' | 'cart' | string;
  onSave: (updatedItem: EquipmentItem) => void;
  onDelete?: (itemId: string) => void;
  canEditStructure?: boolean;
}

const rotateImageBy90 = (dataUrl: string, clockwise: boolean): Promise<string> => {
  return new Promise((resolve) => {
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(dataUrl);
        return;
      }
      const width = img.naturalWidth || img.width;
      const height = img.naturalHeight || img.height;

      canvas.width = height;
      canvas.height = width;

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.save();
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate((clockwise ? 90 : -90) * (Math.PI / 180));
      ctx.drawImage(img, -width / 2, -height / 2);
      ctx.restore();

      const rotatedDataUrl = canvas.toDataURL('image/jpeg', 0.88);
      resolve(rotatedDataUrl);
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
};

function toIsoDate(str?: string): string {
  if (!str) return '';
  const s = str.trim();
  if (!s || s === '-' || s.toLowerCase() === 'no exp') return '';
  const normalized = normalizeExpDateToIso(s);
  if (normalized) return normalized;
  return s;
}

function resolveModalCheckType(target?: EquipmentItem | null): 'single' | 'sub_items' {
  if (!target) return 'single';
  if (Array.isArray(target.subItems) && target.subItems.length > 1) return 'sub_items';
  if (Array.isArray(target.subExps) && target.subExps.length > 1) return 'sub_items';
  if (target.checkType === 'single') return 'single';
  if (target.checkType === 'sub_items') return 'sub_items';
  if (getItemSizes(target).length > 1) return 'sub_items';
  if (parseSubExps(target.exp).length > 1) return 'sub_items';
  return 'single';
}

function resolveExplicitNoExpFlag(rawVal?: string | null): boolean {
  const s = String(rawVal || '').trim();
  return s === '-' || /^no\s*exp$/i.test(s) || /ไม่มี|ไม่ระบุ/i.test(s);
}

function buildInitialSubExps(target?: EquipmentItem | null): SubExpField[] {
  const makeDefaultRows = (): SubExpField[] => [
    { id: generateSafeId('sub'), label: 'เบอร์ 1', date: '', qty: 1, hasNoExp: false },
    { id: generateSafeId('sub'), label: 'เบอร์ 2', date: '', qty: 1, hasNoExp: false },
  ];

  if (!target) return makeDefaultRows();

  const info = getItemSubItemsInfo(target);
  const parsedFromExp = parseSubExps(target.exp);

  if (
    info.isMulti ||
    info.subItems.length > 1 ||
    (Array.isArray(target.subItems) && target.subItems.length > 1) ||
    (Array.isArray(target.subExps) && target.subExps.length > 1)
  ) {
    return info.subItems.map((se, idx) => {
      const matchedParsedIdx =
        parsedFromExp.length > 0
          ? findMatchingSubItemIndex(parsedFromExp.map((p) => p.label), se.label)
          : -1;
      const rawDate = String(
        (se.date && se.date !== '-' ? se.date : '') ||
        (matchedParsedIdx >= 0 ? parsedFromExp[matchedParsedIdx]?.date : '') ||
        se.date ||
        ''
      ).trim();

      const isoSubDate = normalizeExpDateToIso(rawDate);
      const isExplicitNoExp =
        (se.hasNoExp === true && !isoSubDate && (rawDate === '' || resolveExplicitNoExpFlag(rawDate))) ||
        resolveExplicitNoExpFlag(rawDate);
      const isCustomNonDate = Boolean(rawDate && !isoSubDate && !isExplicitNoExp);

      return {
        id: generateSafeId(`sub_${idx}`),
        label: se.label,
        date: isExplicitNoExp ? (rawDate || '-') : isCustomNonDate ? rawDate : isoSubDate,
        qty: se.qty || 1,
        hasNoExp: isExplicitNoExp || isCustomNonDate,
      };
    });
  }

  if (parsedFromExp.length > 1) {
    return parsedFromExp.map((p, idx) => {
      const rawDate = String(p.date || '').trim();
      const isoSub = normalizeExpDateToIso(rawDate);
      const isExplicitNoExp = resolveExplicitNoExpFlag(rawDate);
      const isCustomNonDate = Boolean(rawDate && !isoSub && !isExplicitNoExp);
      return {
        id: generateSafeId(`sub_${idx}`),
        label: p.label || `ชิ้นที่ ${idx + 1}`,
        date: isExplicitNoExp ? (rawDate || '-') : isCustomNonDate ? rawDate : isoSub,
        qty: info.quantities[idx] || 1,
        hasNoExp: isExplicitNoExp || isCustomNonDate,
      };
    });
  }

  return makeDefaultRows();
}

export const EditItemModal: React.FC<EditItemModalProps> = ({
  isOpen,
  onClose,
  item,
  groups,
  mode,
  type = 'cart',
  onSave,
  onDelete,
  canEditStructure = true,
}) => {
  const isAddMode = mode === 'add' || (mode !== 'edit' && (!item || !item.id));
  const structureLocked = !isAddMode && !canEditStructure;

  // Form Fields
  const [name, setName] = useState(item?.name || '');
  const [category, setCategory] = useState(
    item?.location || item?.category || (groups.length > 0 ? groups[0] : 'ทั่วไป')
  );
  const [customCategory, setCustomCategory] = useState('');
  const [spec, setSpec] = useState(item?.spec || '');
  const [img, setImg] = useState(item?.img || '');
  const [unitText, setUnitText] = useState(() => resolveItemUnitText(item as any));

  const [checkType, setCheckType] = useState<'single' | 'sub_items'>(() => resolveModalCheckType(item));

  // Single Count fields (แบบที่ 1)
  const [qty, setQty] = useState<string>(() => {
    if (item?.qty !== undefined && item?.qty !== null) return String(item.qty);
    return '1';
  });
  const [noExp, setNoExp] = useState<boolean>(() => {
    const expStr = String(item?.exp || '').trim();
    if (!expStr || expStr.includes(',') || expStr.includes(':')) return false;
    if (resolveExplicitNoExpFlag(expStr)) return true;
    return !normalizeExpDateToIso(expStr);
  });
  const [singleExp, setSingleExp] = useState<string>(() => {
    const expStr = String(item?.exp || '').trim();
    if (!expStr || expStr.includes(',') || expStr.includes(':')) return '';
    if (resolveExplicitNoExpFlag(expStr)) return expStr || '-';
    return normalizeExpDateToIso(expStr) || expStr;
  });

  // Multiple Sub-items fields (แบบที่ 2)
  const [subExps, setSubExps] = useState<SubExpField[]>(() => buildInitialSubExps(item));

  // Custom Reading Configuration (e.g., O2 tank PSI)
  const [readingEnabled, setReadingEnabled] = useState<boolean>(false);
  const [readingUnit, setReadingUnit] = useState<string>('psi');
  const [readingMin, setReadingMin] = useState<string>('500');
  const [readingCount, setReadingCount] = useState<number>(2);
  const [readingDefaults, setReadingDefaults] = useState<string[]>(['', '']);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<boolean>(false);

  useHistoryLayer({
    id: `edit-item-modal:${mode || 'edit'}`,
    isOpen,
    priority: 2,
    onClose,
  });

  useHistoryLayer({
    id: 'edit-item-confirm-delete',
    isOpen: confirmDelete,
    priority: 1,
    onClose: () => setConfirmDelete(false),
  });

  // Notify system when modal opens/closes to hide bottom bar and floating buttons on mobile
  useEffect(() => {
    if (isOpen) {
      window.dispatchEvent(new CustomEvent('modal_state_change', { detail: { open: true } }));
    } else {
      window.dispatchEvent(new CustomEvent('modal_state_change', { detail: { open: false } }));
    }
    return () => {
      window.dispatchEvent(new CustomEvent('modal_state_change', { detail: { open: false } }));
    };
  }, [isOpen]);

  // Sync full modal form state whenever modal opens or item/mode changes
  useEffect(() => {
    if (!isOpen) return;
    setFormError(null);
    setConfirmDelete(false);

    if (isAddMode || !item) {
      setName('');
      setCategory(groups[0] || 'ทั่วไป');
      setCustomCategory('');
      setSpec('');
      setImg('');
      setQty('1');
      setUnitText('1');
      setCheckType('single');
      setNoExp(false);
      setSingleExp('');
      setSubExps(buildInitialSubExps(null));
      setReadingEnabled(false);
      setReadingUnit('psi');
      setReadingMin('500');
      setReadingCount(2);
      setReadingDefaults(['', '']);
      return;
    }

    const rawCat = item.location || item.category || (groups[0] || 'ทั่วไป');
    const inGroups = groups.length === 0 || groups.includes(rawCat);
    setName(item.name || '');
    setCategory(inGroups ? rawCat : '__custom__');
    setCustomCategory(inGroups ? '' : rawCat);
    setSpec(item.spec || '');
    setImg(item.img || '');
    setQty(item.qty !== undefined && item.qty !== null ? String(item.qty) : '1');
    setUnitText(resolveItemUnitText(item as any));

    const resolvedType = resolveModalCheckType(item);
    setCheckType(resolvedType);
    setSubExps(buildInitialSubExps(item));

    const readingCfg = getItemReadingConfig(item);
    if (readingCfg) {
      setReadingEnabled(true);
      setReadingUnit(readingCfg.unit || 'psi');
      setReadingMin(readingCfg.min !== null && Number.isFinite(readingCfg.min) ? String(readingCfg.min) : '');
      setReadingCount(readingCfg.count || 1);
      const parsedDefs = (readingCfg.defaultVal || '')
        .split(',')
        .map((p) => p.replace(/[^\d.-]/g, '').trim());
      setReadingDefaults(Array.from({ length: readingCfg.count || 1 }, (_, i) => parsedDefs[i] || ''));
    } else {
      setReadingEnabled(false);
      setReadingUnit('psi');
      setReadingMin('500');
      setReadingCount(2);
      setReadingDefaults(['', '']);
    }

    const expRaw = String(item.exp || '').trim();
    if (!expRaw || (resolvedType === 'sub_items' && (expRaw.includes(',') || expRaw.includes(':')))) {
      setNoExp(false);
      setSingleExp('');
    } else {
      const isoSingle = normalizeExpDateToIso(expRaw);
      const isExplicitNoExp = resolveExplicitNoExpFlag(expRaw);
      const isCustomNonDate = Boolean(!isoSingle && !isExplicitNoExp);
      setNoExp(isExplicitNoExp || isCustomNonDate);
      setSingleExp(isExplicitNoExp ? (expRaw || '-') : (isoSingle || expRaw));
    }
  }, [isOpen, item, isAddMode, groups]);

  // Add new sub-item / size row
  const handleAddSubExp = () => {
    const nextIndex = subExps.length + 1;
    setSubExps((prev) => [
      ...prev,
      {
        id: generateSafeId('sub'),
        label: `เบอร์ ${nextIndex}`,
        date: '',
        qty: 1,
        hasNoExp: false,
      },
    ]);
  };

  const handleRemoveSubExp = (id: string) => {
    if (subExps.length <= 1) {
      setFormError('ต้องมีรายการย่อยอย่างน้อย 1 รายการ');
      return;
    }
    setFormError(null);
    setSubExps((prev) => prev.filter((s) => s.id !== id));
  };

  const handleSubExpChange = (id: string, field: 'label' | 'date' | 'qty', val: string | number) => {
    setSubExps((prev) =>
      prev.map((s) => (s.id === id ? { ...s, [field]: val } : s))
    );
  };

  const handleSubExpNoExpToggle = (id: string, checked: boolean) => {
    setSubExps((prev) =>
      prev.map((s) =>
        s.id === id
          ? {
              ...s,
              hasNoExp: checked,
              date: checked ? '-' : '',
            }
          : s
      )
    );
  };

  // Image Upload Handler (auto-compressed <= 440k chars for Firestore safety)
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setFormError('ขนาดไฟล์รูปภาพเกิน 10MB กรุณาเลือกไฟล์ขนาดเล็กกว่านี้');
      return;
    }
    setFormError(null);
    try {
      const compressedBase64 = await compressImageForFirestore(file, 1024, 0.72);
      if (compressedBase64) setImg(compressedBase64);
    } catch {
      const reader = new FileReader();
      reader.onload = (event) => {
        const base64Str = event.target?.result as string;
        if (base64Str) setImg(base64Str);
      };
      reader.readAsDataURL(file);
    }
  };

  // Calculate total quantities for summary
  const totalSubQty = useMemo(() => {
    return subExps.reduce((acc, s) => {
      const q = parseInt(String(s.qty || '1').replace(/\D/g, ''), 10) || 1;
      return acc + q;
    }, 0);
  }, [subExps]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setFormError('กรุณากรอกชื่อรายการอุปกรณ์');
      return;
    }

    const finalCategory = category === '__custom__' ? customCategory.trim() : category;
    if (!finalCategory) {
      setFormError('กรุณาเลือกหรือระบุหมวดหมู่/ชั้นวาง');
      return;
    }
    setFormError(null);

    if (checkType === 'single') {
      // แบบที่ 1: ตรวจเช็กรวมตามจำนวนตั้งต้นปกติ (Single Count)
      const rawStd = unitText.trim() || qty.trim() || '1';
      const numericMatch = rawStd.match(/^(\d+)/);
      const finalQty = /^\d+$/.test(rawStd) ? rawStd : (numericMatch ? numericMatch[1] : (qty.trim() || '1'));
      const finalExp = (singleExp && singleExp.trim()) || '-';
      const finalUnitText = rawStd;
      const parsedMin = readingMin.trim() !== '' ? Number(readingMin.trim()) : NaN;
      const readingPatch = readingEnabled && readingUnit.trim()
        ? {
            readingUnit: readingUnit.trim().slice(0, 30),
            readingMin: Number.isFinite(parsedMin) ? parsedMin : null,
            readingCount: Math.max(1, Math.min(12, Math.round(readingCount || 1))),
            readingDefault: readingDefaults
              .slice(0, Math.max(1, Math.min(12, Math.round(readingCount || 1))))
              .map((v) => v.trim())
              .filter((v) => v !== '')
              .join(', '),
          }
        : {
            readingUnit: null,
            readingMin: null,
            readingCount: null,
            readingDefault: null,
          };

      onSave({
        ...(item || {}),
        name: name.trim(),
        location: finalCategory,
        category: finalCategory,
        spec: spec.trim(),
        qty: finalQty,
        unitText: finalUnitText,
        initialQtyText: finalUnitText,
        exp: finalExp,
        img: img.trim(),
        checkType: 'single',
        subItems: [],
        subExps: [],
        subItemQuantities: [],
        ...readingPatch,
      } as EquipmentItem);
    } else {
      // แบบที่ 2: ตรวจเช็กแยกตามชิ้นย่อย / แต่ละเบอร์ 4 สัปดาห์ (Multiple Sub-items / Weekly Batches)
      const validSubExps = subExps.length > 0 ? subExps : [
        { id: '1', label: 'ชิ้นที่ 1', date: '', qty: 1, hasNoExp: false },
      ];

      const cleanSubExps = validSubExps.map((s, idx) => {
        const lbl = s.label.trim() || `ชิ้นที่ ${idx + 1}`;
        const isNoExp = !!s.hasNoExp || !s.date || s.date === '-' || s.date.toLowerCase() === 'no exp';
        const parsedQ = parseInt(String(s.qty || '1').replace(/\D/g, ''), 10) || 1;
        return {
          label: lbl,
          exp: isNoExp ? '-' : s.date.trim(),
          qty: parsedQ,
          hasNoExp: isNoExp,
        };
      });

      const subLabels = cleanSubExps.map((s) => s.label);
      const subQuantities = cleanSubExps.map((s) => s.qty);
      const combinedExp = cleanSubExps.map((s) => `${s.label}: ${s.exp}`).join(', ');
      const totalCount = subQuantities.reduce((a, b) => a + b, 0);
      const combinedQty = subQuantities.length > 1 ? subQuantities.join(', ') : String(totalCount);
      
      // Smart unitText: If user didn't override, and all qtys are the same, use "อย่างละ X"
      let finalUnitText = unitText.trim();
      if (!finalUnitText || finalUnitText === combinedQty) {
        const allSame = subQuantities.length > 1 && subQuantities.every(q => q === subQuantities[0]);
        if (allSame) {
          finalUnitText = `อย่างละ ${subQuantities[0]}`;
        } else {
          finalUnitText = combinedQty;
        }
      }

      onSave({
        ...(item || {}),
        name: name.trim(),
        location: finalCategory,
        category: finalCategory,
        spec: spec.trim(),
        qty: combinedQty,
        unitText: finalUnitText,
        initialQtyText: finalUnitText,
        exp: combinedExp,
        img: img.trim(),
        checkType: 'sub_items',
        subItems: subLabels,
        subExps: cleanSubExps,
        subItemQuantities: subQuantities,
      });
    }

    onClose();
  };

  return (
    <AnimatedModal
      isOpen={isOpen}
      onClose={onClose}
      zIndexClass="z-50"
      backdropClassName="items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60"
      panelClassName="bg-white dark:bg-[#181A20] rounded-t-[2.5rem] sm:rounded-3xl border border-slate-200 dark:border-white/10 shadow-2xl w-full max-w-lg max-h-[90dvh] sm:max-h-[88dvh] flex flex-col font-sans overflow-hidden"
      ariaLabel={isAddMode ? 'เพิ่มรายการอุปกรณ์' : 'แก้ไขรายการอุปกรณ์'}
    >
        {/* Mobile Pull Bar */}
        <div className="sm:hidden w-12 h-1.5 bg-slate-200 dark:bg-white/10 rounded-full mx-auto mt-3 shrink-0" />

        {/* Modal Header */}
        <div className="flex justify-between items-center px-5 pt-3 sm:pt-4 pb-3 border-b border-slate-100 dark:border-white/5 shrink-0 bg-white dark:bg-[#181A20] z-10">
          <div className="flex items-center gap-2">
            <span className="p-1.5 rounded-xl bg-blue-50 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center">
              {isAddMode ? <Plus size={15} strokeWidth={2.5} /> : <Pencil size={15} />}
            </span>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white leading-tight">
                {isAddMode
                  ? `เพิ่มรายการอุปกรณ์ (${type === 'bag' ? 'กระเป๋าฉุกเฉิน' : 'รถฉุกเฉิน'})`
                  : 'แก้ไขรายการอุปกรณ์'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-300 mt-0.5">
                {isAddMode ? 'กำหนดข้อมูลและรูปแบบการตรวจเช็ก 4 สัปดาห์' : 'ปรับปรุงข้อมูลรายการอุปกรณ์และวันหมดอายุ'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition cursor-pointer tap-press"
          >
            <X size={18} />
          </button>
        </div>

        {/* Modal Body Form */}
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 overflow-hidden">
          <div className="flex-1 overflow-y-auto p-5 space-y-4 text-[13px] min-h-0">
            {structureLocked && (
              <div className="px-3.5 py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-xs font-semibold">
                ผู้ดูแลระบบเปิดล็อกโครงสร้างรายการไว้ — คุณสามารถอัปเดตวันหมดอายุ (EXP), สเปก และรูปภาพได้ตามปกติ
              </div>
            )}
            {/* 1. Item Name */}
            <div>
              <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1">
                ชื่อรายการอุปกรณ์ <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={name}
                disabled={structureLocked}
                onChange={(e) => setName(e.target.value)}
                placeholder="เช่น Laryngoscope set, Ambu bag, IV Catheter, 0.9% NSS"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-white/10 bg-white dark:bg-black/20 text-slate-900 dark:text-white outline-none focus:border-blue-500 transition font-bold disabled:opacity-60 disabled:cursor-not-allowed"
                required
              />
            </div>

            {/* 2. Category / Shelf Group */}
            <div>
              <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1">
                หมวดหมู่ / ชั้นวาง <span className="text-rose-500">*</span>
              </label>
              <select
                value={category}
                disabled={structureLocked}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-white/10 bg-white dark:bg-black/20 text-slate-900 dark:text-white outline-none focus:border-blue-500 transition font-bold disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {groups.map((g) => (
                  <option key={g} value={g}>{g}</option>
                ))}
                <option value="__custom__">+ สร้างหมวดหมู่ใหม่...</option>
              </select>
              {category === '__custom__' && (
                <input
                  type="text"
                  value={customCategory}
                  disabled={structureLocked}
                  onChange={(e) => setCustomCategory(e.target.value)}
                  placeholder="พิมพ์ชื่อหมวดหมู่ใหม่..."
                  className="w-full mt-2 px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-white/10 bg-white dark:bg-black/20 text-slate-900 dark:text-white outline-none focus:border-blue-500 font-bold disabled:opacity-60"
                  required
                />
              )}
            </div>

            {/* 3. รูปแบบการตรวจเช็ก (Check Type Selector) */}
            <div className="space-y-2 p-3 bg-slate-50 dark:bg-white/5 rounded-2xl border border-slate-200 dark:border-white/10">
              <label className="block text-slate-800 dark:text-slate-200 font-bold flex items-center gap-1.5 text-xs">
                <SlidersHorizontal size={14} className="text-blue-600 dark:text-blue-400" />
                <span>รูปแบบการตรวจเช็ก</span>
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                {/* Option 1: Single Count */}
                <button
                  type="button"
                  disabled={structureLocked}
                  onClick={() => setCheckType('single')}
                  className={`p-3 rounded-xl border text-left transition cursor-pointer flex flex-col justify-between disabled:opacity-60 disabled:cursor-not-allowed ${
                    checkType === 'single'
                      ? 'bg-blue-50/90 dark:bg-blue-950/40 border-blue-500 dark:border-blue-500 text-blue-950 dark:text-blue-100 ring-2 ring-blue-500/20 shadow-xs'
                      : 'bg-white dark:bg-black/20 border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="font-bold text-[13px] flex items-center gap-1.5">
                      <Hash size={14} className={checkType === 'single' ? 'text-blue-600' : 'text-slate-400'} />
                      <span>แบบที่ 1: ตรวจเช็กรวม</span>
                    </span>
                    <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                      checkType === 'single' ? 'border-blue-600 bg-blue-600' : 'border-slate-300'
                    }`}>
                      {checkType === 'single' && <div className="w-1.5 h-1.5 bg-white rounded-full" />}
                    </div>
                  </div>
                  <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-300">
                    นับรวมตามยอด เช่น 4 ชิ้น (แสดงปุ่ม -, + และสถานะเป้าหมาย 4/4 ในสัปดาห์)
                  </p>
                </button>

                {/* Option 2: Multiple Sub-items */}
                <button
                  type="button"
                  disabled={structureLocked}
                  onClick={() => setCheckType('sub_items')}
                  className={`p-3 rounded-xl border text-left transition cursor-pointer flex flex-col justify-between disabled:opacity-60 disabled:cursor-not-allowed ${
                    checkType === 'sub_items'
                      ? 'bg-purple-50/90 dark:bg-purple-950/40 border-purple-500 dark:border-purple-500 text-purple-950 dark:text-purple-100 ring-2 ring-purple-500/20 shadow-xs'
                      : 'bg-white dark:bg-black/20 border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="font-bold text-[13px] flex items-center gap-1.5">
                      <Layers size={14} className={checkType === 'sub_items' ? 'text-purple-600' : 'text-slate-400'} />
                      <span>แบบที่ 2: แยกตามชิ้นย่อย</span>
                    </span>
                    <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                      checkType === 'sub_items' ? 'border-purple-600 bg-purple-600' : 'border-slate-300'
                    }`}>
                      {checkType === 'sub_items' && <div className="w-1.5 h-1.5 bg-white rounded-full" />}
                    </div>
                  </div>
                  <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-300">
                    แยกชิ้นย่อย/แต่ละเบอร์ 4 สัปดาห์ และระบุ EXP แยกอิสระแต่ละชิ้น
                  </p>
                </button>
              </div>
            </div>

            {/* Shared Quantity Text Input (only shown separately for multi sub-items to avoid duplicate single qty inputs) */}
            {checkType === 'sub_items' && (
              <div className="p-3.5 bg-blue-50/30 dark:bg-blue-500/5 rounded-2xl border border-blue-100 dark:border-blue-500/20">
                <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1 flex items-center gap-1.5">
                  <Hash size={14} className="text-blue-600" />
                  <span>จำนวนตั้งต้นรวม (แสดงในรายงาน)</span>
                </label>
                <div className="space-y-1.5">
                  <input
                    type="text"
                    value={unitText}
                    disabled={structureLocked}
                    onChange={(e) => setUnitText(e.target.value)}
                    placeholder="เช่น อย่างละ 2, 1 set (1, 1, 2 อัน)"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-white/10 bg-white dark:bg-black/20 text-slate-900 dark:text-white outline-none focus:border-blue-500 font-bold text-sm disabled:opacity-60 disabled:cursor-not-allowed"
                  />
                  {!structureLocked && (
                    <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                      <span className="text-xs text-slate-500 dark:text-slate-400 font-bold">ป้ายกำกับด่วน:</span>
                      {['อย่างละ 1', 'อย่างละ 2', '1 set', '2 set'].map((p) => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => setUnitText(p)}
                          className={`px-2 py-0.5 rounded-md text-xs font-bold border transition cursor-pointer ${
                            unitText === p
                              ? 'bg-blue-600 text-white border-blue-600'
                              : 'bg-white dark:bg-white/5 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/10'
                          }`}
                        >
                          {p}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* 4. DETAILS SECTION BASED ON CHECK TYPE */}
            {checkType === 'single' ? (
              /* --- แบบที่ 1: ตรวจเช็กรวมตามจำนวนตั้งต้นปกติ (Single Count) --- */
              <div className="space-y-3.5 p-3.5 bg-white dark:bg-black/20 rounded-2xl border border-slate-200 dark:border-white/10 shadow-2xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1">
                      จำนวนตามมาตรฐาน / ตั้งต้น
                    </label>
                    <div className="space-y-1.5">
                      <input
                        type="text"
                        value={unitText}
                        disabled={structureLocked}
                        onChange={(e) => {
                          const val = e.target.value;
                          setUnitText(val);
                          const m = val.trim().match(/^(\d+)/);
                          setQty(m ? m[1] : val);
                        }}
                        placeholder="เช่น 1, 2 ขวด, 4 ชิ้น"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-white/10 bg-white dark:bg-black/20 text-slate-900 dark:text-white outline-none focus:border-blue-500 font-bold text-sm tabular-nums disabled:opacity-60 disabled:cursor-not-allowed"
                      />
                      {/* Presets */}
                      {!structureLocked && (
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs text-slate-500 dark:text-slate-400 font-bold">ยอดด่วน:</span>
                          {['1', '2', '3', '4', '5', '10'].map((p) => (
                            <button
                              key={p}
                              type="button"
                              onClick={() => {
                                setUnitText(p);
                                setQty(p);
                              }}
                              className={`px-2 py-0.5 rounded-md text-xs font-bold border transition cursor-pointer ${
                                unitText === p || qty === p
                                  ? 'bg-blue-600 text-white border-blue-600'
                                  : 'bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/10 hover:bg-slate-200'
                              }`}
                            >
                              {p}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1">
                      คุณลักษณะ / สเปกเพิ่มเติม
                    </label>
                    <input
                      type="text"
                      value={spec}
                      onChange={(e) => setSpec(e.target.value)}
                      placeholder="เช่น พร้อมใช้งาน, ขนาดมาตรฐาน"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-white/10 bg-white dark:bg-black/20 text-slate-900 dark:text-white outline-none focus:border-blue-500"
                    />
                  </div>
                </div>

                {/* Custom Reading Mode (e.g. O2 Tank PSI) */}
                <div className="pt-3 border-t border-slate-100 dark:border-white/5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-slate-700 dark:text-slate-200 font-bold text-xs">
                        ค่าบันทึกตรวจเช็ก / หน่วยวัด
                      </div>
                      <div className="text-[11px] text-slate-400 dark:text-slate-500">
                        เช่น O2 tank (psi), อุณหภูมิ (°C), แบตเตอรี่ (%)
                      </div>
                    </div>
                    <label className="flex items-center gap-1.5 cursor-pointer select-none text-xs font-bold text-blue-600 dark:text-blue-400 shrink-0 px-2.5 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-500/10 border border-blue-200/70 dark:border-blue-500/20">
                      <input
                        type="checkbox"
                        checked={readingEnabled}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setReadingEnabled(checked);
                          if (checked) {
                            setReadingUnit((u) => u || 'psi');
                            setReadingDefaults((prev) =>
                              Array.from({ length: Math.max(1, readingCount) }, (_, i) => prev[i] || '')
                            );
                          }
                        }}
                        className="w-3.5 h-3.5 rounded text-blue-600 cursor-pointer"
                      />
                      <span>เปิดใช้งาน</span>
                    </label>
                  </div>

                  {readingEnabled && (() => {
                    const isTankLabel = isO2TankItem({ name });
                    const slotNoun = isTankLabel ? 'ถัง' : 'ช่อง';
                    const parsedQtyMatch = String(unitText || qty || '').match(/(\d+)/);
                    const detectedQty = parsedQtyMatch ? parseInt(parsedQtyMatch[1], 10) : 0;
                    const canSyncQty = detectedQty >= 1 && detectedQty <= 12 && detectedQty !== readingCount;
                    const displayUnit = readingUnit.trim() || 'psi';
                    const filledPreview = readingDefaults
                      .slice(0, readingCount)
                      .map((v) => v.trim())
                      .filter(Boolean)
                      .map((v) => `${v} ${displayUnit}`)
                      .join(', ');
                    const minNum = readingMin.trim() !== '' ? Number(readingMin.trim()) : NaN;
                    const criteriaPreview = Number.isFinite(minNum)
                      ? getDefaultCriteriaText({ unit: displayUnit, min: minNum, count: readingCount, defaultVal: '' })
                      : '';
                    const setSlotCount = (nextCount: number) => {
                      const clamped = Math.max(1, Math.min(12, nextCount));
                      setReadingCount(clamped);
                      setReadingDefaults((prev) => Array.from({ length: clamped }, (_, i) => prev[i] || ''));
                    };
                    const removeSlotAt = (removeIdx: number) => {
                      if (readingCount <= 1) return;
                      const nextCount = readingCount - 1;
                      setReadingCount(nextCount);
                      setReadingDefaults((prev) => {
                        const base = Array.from({ length: readingCount }, (_, i) => prev[i] || '');
                        base.splice(removeIdx, 1);
                        return base;
                      });
                    };

                    return (
                      <div className="p-3.5 rounded-2xl bg-slate-50/90 dark:bg-white/[0.04] border border-slate-200 dark:border-white/10 space-y-3.5">
                        {/* Step 1: Unit & Min Threshold */}
                        <div className="space-y-2">
                          <div className="grid grid-cols-2 gap-2.5">
                            <div>
                              <label className="block text-[11px] text-slate-500 dark:text-slate-400 font-bold mb-1">
                                หน่วยวัด
                              </label>
                              <input
                                type="text"
                                value={readingUnit}
                                onChange={(e) => setReadingUnit(e.target.value.slice(0, 30))}
                                placeholder="psi"
                                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-white/10 bg-white dark:bg-black/25 text-xs font-bold outline-none focus:border-blue-500"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] text-slate-500 dark:text-slate-400 font-bold mb-1">
                                เกณฑ์ขั้นต่ำ (≥)
                              </label>
                              <input
                                type="number"
                                inputMode="decimal"
                                value={readingMin}
                                onChange={(e) => setReadingMin(e.target.value)}
                                placeholder="ไม่บังคับ เช่น 500"
                                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-white/10 bg-white dark:bg-black/25 text-xs font-bold tabular-nums outline-none focus:border-blue-500"
                              />
                            </div>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {['psi', '°C', '%', 'mmHg', 'V', 'bar'].map((u) => (
                              <button
                                key={u}
                                type="button"
                                onClick={() => setReadingUnit(u)}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                                  readingUnit === u
                                    ? 'bg-blue-600 text-white border-blue-600'
                                    : 'bg-white dark:bg-black/25 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/10 hover:border-blue-400'
                                }`}
                              >
                                {u}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Step 2: Dynamic Reading Slots */}
                        <div className="pt-3 border-t border-slate-200/70 dark:border-white/10 space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                              ช่องบันทึกค่า ({readingCount} {slotNoun})
                            </div>
                            <div className="flex items-center gap-1 bg-white dark:bg-black/25 rounded-lg border border-slate-200 dark:border-white/10 p-0.5">
                              <button
                                type="button"
                                disabled={readingCount <= 1}
                                onClick={() => setSlotCount(readingCount - 1)}
                                className="w-7 h-7 rounded-md flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                                aria-label="ลดจำนวนช่อง"
                              >
                                <Minus size={14} />
                              </button>
                              <span className="min-w-[2.2rem] text-center text-xs font-bold tabular-nums text-slate-900 dark:text-white">
                                {readingCount}
                              </span>
                              <button
                                type="button"
                                disabled={readingCount >= 12}
                                onClick={() => setSlotCount(readingCount + 1)}
                                className="w-7 h-7 rounded-md flex items-center justify-center text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-500/10 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                                aria-label="เพิ่มจำนวนช่อง"
                              >
                                <Plus size={14} />
                              </button>
                            </div>
                          </div>

                          {canSyncQty && (
                            <button
                              type="button"
                              onClick={() => setSlotCount(detectedQty)}
                              className="w-full py-1.5 px-2.5 rounded-lg bg-blue-50 dark:bg-blue-500/10 border border-blue-200/80 dark:border-blue-500/20 text-[11px] font-bold text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-500/20 transition-colors cursor-pointer"
                            >
                              ปรับเป็น {detectedQty} {slotNoun} ตามจำนวนรายการที่ระบุ
                            </button>
                          )}

                          <div className={`grid gap-2 ${readingCount === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}>
                            {Array.from({ length: readingCount }, (_, idx) => (
                              <div
                                key={idx}
                                className="rounded-xl bg-white dark:bg-black/25 border border-slate-200 dark:border-white/10 px-2.5 py-2 space-y-1 focus-within:border-blue-500"
                              >
                                <div className="flex items-center justify-between gap-1">
                                  <span className="text-[10.5px] font-bold text-slate-500 dark:text-slate-400">
                                    {slotNoun}ที่ {idx + 1}
                                  </span>
                                  {readingCount > 1 && (
                                    <button
                                      type="button"
                                      onClick={() => removeSlotAt(idx)}
                                      className="p-0.5 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer"
                                      aria-label={`ลบ${slotNoun}ที่ ${idx + 1}`}
                                      title={`ลบ${slotNoun}ที่ ${idx + 1}`}
                                    >
                                      <X size={12} />
                                    </button>
                                  )}
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="number"
                                    inputMode="decimal"
                                    value={readingDefaults[idx] || ''}
                                    onChange={(e) =>
                                      setReadingDefaults((prev) => {
                                        const next = Array.from({ length: readingCount }, (_, i) => prev[i] || '');
                                        next[idx] = e.target.value;
                                        return next;
                                      })
                                    }
                                    placeholder={isTankLabel ? '1450' : 'ค่าเริ่มต้น'}
                                    className="w-full min-w-0 bg-transparent text-sm font-bold tabular-nums text-slate-900 dark:text-white outline-none"
                                  />
                                  <span className="text-[11px] font-bold text-slate-400 dark:text-slate-500 shrink-0">
                                    {displayUnit}
                                  </span>
                                </div>
                              </div>
                            ))}
                          </div>

                          {readingCount < 12 && (
                            <button
                              type="button"
                              onClick={() => setSlotCount(readingCount + 1)}
                              className="w-full py-2 px-3 rounded-xl border border-dashed border-blue-300 dark:border-blue-500/40 bg-white/70 dark:bg-white/[0.02] text-xs font-bold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-500/10 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                            >
                              <Plus size={14} />
                              <span>เพิ่ม{slotNoun}ที่ {readingCount + 1}</span>
                            </button>
                          )}
                        </div>

                        {/* Step 3: Live Report Preview */}
                        {(filledPreview || criteriaPreview) && (
                          <div className="pt-2.5 border-t border-slate-200/70 dark:border-white/10 text-[11px] text-slate-600 dark:text-slate-300 space-y-0.5">
                            <div className="font-bold text-slate-500 dark:text-slate-400 text-[10.5px]">
                              ตัวอย่างที่จะแสดงในรายงาน
                            </div>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-bold text-slate-800 dark:text-white">
                              {filledPreview && <span>ค่าตรวจ: {filledPreview}</span>}
                              {criteriaPreview && <span className="text-blue-600 dark:text-blue-400">· เกณฑ์: {criteriaPreview}</span>}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>

                {/* Single EXP / Criteria Picker */}
                <div className="pt-2 border-t border-slate-100 dark:border-white/5 space-y-2">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <label className="text-slate-700 dark:text-slate-300 font-bold flex items-center gap-1">
                      <Calendar size={13} className="text-rose-500" />
                      <span>{noExp ? 'เกณฑ์ / ข้อความแทนวันหมดอายุ' : 'วันหมดอายุ (EXP)'}</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer select-none text-xs font-bold text-blue-600 dark:text-blue-400">
                      <input
                        type="checkbox"
                        checked={noExp}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setNoExp(checked);
                          if (checked) {
                            if (!singleExp || normalizeExpDateToIso(singleExp)) {
                              const suggested = readingEnabled && readingMin.trim() && Number.isFinite(Number(readingMin))
                                ? getDefaultCriteriaText({
                                    unit: readingUnit.trim() || 'psi',
                                    min: Number(readingMin),
                                    count: readingCount,
                                    defaultVal: '',
                                  })
                                : '-';
                              setSingleExp(suggested || '-');
                            }
                          } else if (singleExp === '-' || /^no\s*exp$/i.test(singleExp) || !normalizeExpDateToIso(singleExp)) {
                            setSingleExp('');
                          }
                        }}
                        className="w-3.5 h-3.5 rounded text-blue-600 cursor-pointer"
                      />
                      <span>ไม่มีวันหมดอายุ</span>
                    </label>
                  </div>

                  {noExp ? (
                    <div className="space-y-1.5">
                      <input
                        type="text"
                        value={singleExp}
                        onChange={(e) => setSingleExp(e.target.value)}
                        placeholder="เช่น - หรือ แรงดัน ≥ 500 psi"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-white/10 bg-white dark:bg-black/20 text-slate-900 dark:text-white text-[13px] font-bold outline-none focus:border-blue-500"
                      />
                      {readingEnabled && readingMin.trim() && Number.isFinite(Number(readingMin)) && (
                        <button
                          type="button"
                          onClick={() =>
                            setSingleExp(
                              getDefaultCriteriaText({
                                unit: readingUnit.trim() || 'psi',
                                min: Number(readingMin),
                                count: readingCount,
                                defaultVal: '',
                              })
                            )
                          }
                          className="text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                        >
                          ใส่เกณฑ์อัตโนมัติ: {getDefaultCriteriaText({
                            unit: readingUnit.trim() || 'psi',
                            min: Number(readingMin),
                            count: readingCount,
                            defaultVal: '',
                          })}
                        </button>
                      )}
                    </div>
                  ) : (
                    <MinimalExpiryDatePicker
                      value={singleExp}
                      onChange={setSingleExp}
                      onClear={() => setSingleExp('')}
                      showQuickPresets={true}
                    />
                  )}
                </div>
              </div>
            ) : (
              /* --- แบบที่ 2: ตรวจเช็กแยกตามชิ้นย่อย / แต่ละเบอร์ 4 สัปดาห์ (Multiple Sub-items) --- */
              <div className="space-y-3.5 p-3.5 bg-purple-50/40 dark:bg-purple-950/20 rounded-2xl border border-purple-200 dark:border-purple-500/20 shadow-2xs">
                <div className="flex items-center justify-between flex-wrap gap-2 pb-1 border-b border-purple-200/60 dark:border-white/5">
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-slate-800 dark:text-white text-[13px]">
                      รายการชิ้นย่อย / แต่ละเบอร์
                    </span>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-purple-100 dark:bg-purple-500/20 text-purple-700 dark:text-purple-300 font-bold">
                      {subExps.length} รายการ (รวม {totalSubQty} ชิ้น)
                    </span>
                  </div>

                  {/* Button + เพิ่มชิ้นย่อย/เบอร์ */}
                  {!structureLocked && (
                    <button
                      type="button"
                      onClick={handleAddSubExp}
                      className="px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs flex items-center gap-1.5 transition cursor-pointer shadow-xs active:scale-95"
                    >
                      <Plus size={14} className="stroke-[3]" />
                      <span>+ เพิ่มชิ้นย่อย/เบอร์</span>
                    </button>
                  )}
                </div>

                <p className="text-xs text-slate-500 dark:text-slate-300 font-medium leading-relaxed">
                  {structureLocked
                    ? 'สามารถอัปเดตวันหมดอายุ (EXP) และสเปกเพิ่มเติมของแต่ละชิ้นได้ตามปกติ:'
                    : 'ระบุชื่อย่อย/เบอร์, จำนวนตั้งต้นของชิ้นนั้น และวันหมดอายุ (EXP) ของแต่ละชิ้นได้แยกกันอย่างอิสระ:'}
                </p>

                {/* Sub-items List */}
                <div className="space-y-2.5 max-h-[320px] overflow-y-auto pr-0.5">
                  {subExps.map((sub, idx) => (
                    <div
                      key={sub.id}
                      className="p-3 bg-white dark:bg-black/40 rounded-xl border border-slate-200 dark:border-white/10 shadow-xs space-y-2 hover:border-purple-300 transition"
                    >
                      {/* Sub-item Row 1: Label & Quantity Stepper */}
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-purple-700 dark:text-purple-400 min-w-[22px] text-center">
                          #{idx + 1}
                        </span>

                        <input
                          type="text"
                          value={sub.label}
                          disabled={structureLocked}
                          onChange={(e) => handleSubExpChange(sub.id, 'label', e.target.value)}
                          placeholder="ชื่อย่อย/เบอร์ เช่น เบอร์ 3.0, ชิ้นที่ 1"
                          className="flex-1 min-w-[120px] px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-white/10 bg-white dark:bg-black/20 text-xs text-slate-900 dark:text-white outline-none focus:border-purple-500 font-bold disabled:opacity-60 disabled:cursor-not-allowed"
                          required
                        />

                        {/* Qty Stepper */}
                        <div className="flex items-center bg-slate-100 dark:bg-white/10 rounded-lg p-0.5 border border-slate-200 dark:border-white/10 shrink-0">
                          <button
                            type="button"
                            disabled={structureLocked}
                            onClick={() => {
                              const curr = parseInt(String(sub.qty || '1'), 10) || 1;
                              if (curr > 1) handleSubExpChange(sub.id, 'qty', curr - 1);
                            }}
                            className="w-6 h-6 rounded bg-white dark:bg-black/30 hover:bg-slate-200 text-slate-700 dark:text-white flex items-center justify-center font-bold text-xs cursor-pointer active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                            title="ลดจำนวน"
                          >
                            -
                          </button>
                          <span className="w-7 text-center font-bold text-xs text-purple-700 dark:text-purple-300 tabular-nums">
                            {sub.qty}
                          </span>
                          <button
                            type="button"
                            disabled={structureLocked}
                            onClick={() => {
                              const curr = parseInt(String(sub.qty || '1'), 10) || 1;
                              handleSubExpChange(sub.id, 'qty', curr + 1);
                            }}
                            className="w-6 h-6 rounded bg-white dark:bg-black/30 hover:bg-slate-200 text-slate-700 dark:text-white flex items-center justify-center font-bold text-xs cursor-pointer active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                            title="เพิ่มจำนวน"
                          >
                            +
                          </button>
                        </div>

                        {/* Delete sub-item */}
                        {!structureLocked && (
                          <button
                            type="button"
                            onClick={() => handleRemoveSubExp(sub.id)}
                            className="p-1.5 rounded-lg bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-500/20 transition cursor-pointer shrink-0"
                            title="ลบชิ้นย่อยนี้"
                          >
                            <Minus size={14} className="stroke-[2.5]" />
                          </button>
                        )}
                      </div>

                      {/* Sub-item Row 2: EXP Date Picker + ไม่มีวันหมดอายุ Toggle */}
                      <div className="flex items-center gap-2 pl-6">
                        {sub.hasNoExp ? (
                          <input
                            type="text"
                            value="-"
                            readOnly
                            disabled
                            className="flex-1 min-w-[120px] px-2.5 py-1 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-white/5 text-xs text-slate-500 dark:text-slate-400 h-8 font-bold cursor-not-allowed"
                          />
                        ) : (
                          <MinimalExpiryDatePicker
                            value={sub.date}
                            onChange={(val) => handleSubExpChange(sub.id, 'date', val)}
                            onClear={() => handleSubExpChange(sub.id, 'date', '')}
                            compact={true}
                            showQuickPresets={false}
                            className="flex-1 min-w-[165px]"
                          />
                        )}

                        <label className="flex items-center gap-1.5 cursor-pointer select-none text-xs font-bold text-slate-700 dark:text-slate-300 shrink-0 bg-slate-50 dark:bg-white/5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 hover:bg-slate-100 dark:hover:bg-white/10 transition">
                          <input
                            type="checkbox"
                            checked={!!sub.hasNoExp}
                            onChange={(e) => handleSubExpNoExpToggle(sub.id, e.target.checked)}
                            className="w-3.5 h-3.5 rounded text-purple-600 cursor-pointer"
                          />
                          <span>ไม่มีวันหมดอายุ</span>
                        </label>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Sub-items Spec Field */}
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1">
                    คุณลักษณะ / สเปกเพิ่มเติม
                  </label>
                  <input
                    type="text"
                    value={spec}
                    onChange={(e) => setSpec(e.target.value)}
                    placeholder="เช่น ชุดพร้อมใช้, เบอร์มาตรฐานสำหรับผู้ใหญ่/เด็ก"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-white/10 bg-white dark:bg-black/20 text-slate-900 dark:text-white outline-none focus:border-purple-500"
                  />
                </div>
              </div>
            )}

            {/* 5. Image Section */}
            <div className="space-y-1.5 pt-1">
              <label className="block text-slate-700 dark:text-slate-300 font-bold">รูปภาพอุปกรณ์</label>
              <div className="flex gap-2 items-center">
                <div className="relative flex-1">
                  <input
                    type="text"
                    value={img}
                    onChange={(e) => setImg(e.target.value)}
                    placeholder="วาง URL รูปภาพ..."
                    className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-300 dark:border-white/10 bg-white dark:bg-black/20 text-slate-900 dark:text-white text-xs outline-none focus:border-blue-500"
                  />
                  <ImageIcon size={14} className="absolute left-2.5 top-2.5 text-slate-400" />
                </div>

                <input
                  type="file"
                  ref={fileInputRef}
                  accept="image/*"
                  onChange={handleFileChange}
                  className="hidden"
                />

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/20 text-slate-700 dark:text-white font-bold text-xs border border-slate-200 dark:border-white/10 flex items-center gap-1 shrink-0 transition cursor-pointer"
                >
                  <Upload size={14} />
                  <span>อัปโหลด</span>
                </button>
              </div>

              {img && (
                <div className="mt-2 flex items-center justify-between p-2.5 bg-slate-50 dark:bg-white/5 rounded-xl border border-slate-200 dark:border-white/10">
                  <div className="flex items-center gap-2.5">
                    <img src={img} alt="Preview" decoding="async" className="w-10 h-10 rounded-lg object-cover border border-slate-300 dark:border-white/20 shadow-xs" />
                    <div>
                      <span className="text-xs text-emerald-600 dark:text-emerald-400 font-bold block">✓ รูปภาพพร้อมบันทึก</span>
                      <span className="text-xs text-slate-500 dark:text-[#A3A8AE]">หมุน 90° เพื่อปรับทิศทางภาพ</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={async () => {
                        const rotated = await rotateImageBy90(img, false);
                        setImg(rotated);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-200 dark:bg-white/10 hover:bg-slate-300 dark:hover:bg-white/20 text-slate-700 dark:text-white font-bold text-xs flex items-center gap-1 transition cursor-pointer"
                      title="หมุนซ้าย 90°"
                    >
                      <RotateCcw size={12} />
                      <span>ซ้าย</span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const rotated = await rotateImageBy90(img, true);
                        setImg(rotated);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-200 dark:bg-white/10 hover:bg-slate-300 dark:hover:bg-white/20 text-slate-700 dark:text-white font-bold text-xs flex items-center gap-1 transition cursor-pointer"
                      title="หมุนขวา 90°"
                    >
                      <RotateCw size={12} />
                      <span>ขวา</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Inline Error Alert Banner */}
          {formError && (
            <div className="mx-5 mb-2 px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-bold flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5">
                <AlertTriangle size={14} className="shrink-0" />
                <span>{formError}</span>
              </span>
              <button type="button" onClick={() => setFormError(null)} className="text-rose-500 hover:text-rose-700 cursor-pointer">
                <X size={14} />
              </button>
            </div>
          )}

          {/* Sticky Action Footer (Mobile Keyboard Friendly) */}
          <div className="sticky bottom-0 bg-white dark:bg-[#181A20] z-[100] border-t border-slate-100 dark:border-white/5 px-5 py-3 shadow-md flex items-center justify-between gap-2 flex-wrap shrink-0">
            {!isAddMode && onDelete && item ? (
              confirmDelete ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmDelete(false);
                      const resolvedKey =
                        item.id ||
                        (item as any).itemKey ||
                        `${type || 'item'}_${item.category || (item as any).groupName || item.roomId || ''}_${item.name}`;
                      onDelete(resolvedKey);
                    }}
                    className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs md:text-sm cursor-pointer transition"
                  >
                    ยืนยันลบถาวร
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="px-2.5 py-2 rounded-xl bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300 font-bold text-xs md:text-sm cursor-pointer transition"
                  >
                    ยกเลิกลบ
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-500/20 text-xs md:text-sm font-bold transition cursor-pointer"
                >
                  <Trash2 size={15} />
                  <span>ลบรายการ</span>
                </button>
              )
            ) : (
              <div />
            )}

            <div className="flex gap-2 ml-auto">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-white text-xs md:text-sm font-bold transition cursor-pointer hover:bg-slate-200 dark:hover:bg-white/20"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs md:text-sm font-bold transition shadow-md cursor-pointer active:scale-95"
              >
                {isAddMode ? <Plus size={15} className="stroke-[2.5]" /> : <Save size={15} />}
                <span>{isAddMode ? 'บันทึกรายการ' : 'บันทึกการแก้ไข'}</span>
              </button>
            </div>
          </div>
        </form>
    </AnimatedModal>
  );
};
