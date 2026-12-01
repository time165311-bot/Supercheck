import React, { useState, useRef, useEffect } from 'react';
import {
  Camera,
  Check,
  Eraser,
  Key,
  RotateCw,
  ShieldCheck,
  Trash2,
  Upload,
  User as UserIcon,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { InspectionHistoryRecord, User } from '../types';
import { saveUserToFirebase } from '../services/firebase';
import { compressImageForFirestore } from '../utils/helpers';

const PRESET_AVATARS = [
  {
    label: 'แพทย์',
    url: 'https://images.unsplash.com/photo-1622253692010-333f2da6031d?auto=format&fit=crop&w=200&q=80',
  },
  {
    label: 'พยาบาล',
    url: 'https://images.unsplash.com/photo-1576765608535-5f04d1e3f289?auto=format&fit=crop&w=200&q=80',
  },
  {
    label: 'ผ่าตัด',
    url: 'https://images.unsplash.com/photo-1551076805-e1869033e561?auto=format&fit=crop&w=200&q=80',
  },
  {
    label: 'สเตทโทสโคป',
    url: 'https://images.unsplash.com/photo-1584982751601-97dcc096659c?auto=format&fit=crop&w=200&q=80',
  },
  {
    label: 'พยาบาลหญิง',
    url: 'https://images.unsplash.com/photo-1559839734-2b71ea197ec2?auto=format&fit=crop&w=200&q=80',
  },
  {
    label: 'เครื่องมือ',
    url: 'https://images.unsplash.com/photo-1583912267670-6575ad472688?auto=format&fit=crop&w=200&q=80',
  },
  {
    label: 'ดมยา',
    url: 'https://images.unsplash.com/photo-1516549655169-df83a0774514?auto=format&fit=crop&w=200&q=80',
  },
  {
    label: 'ไซริงค์',
    url: 'https://images.unsplash.com/photo-1584017911766-d451b3d0e843?auto=format&fit=crop&w=200&q=80',
  },
];

const POSITION_OPTIONS = [
  'พยาบาลวิสัญญี',
  'หัวหน้าพยาบาลวิสัญญี',
  'วิสัญญีแพทย์',
  'เจ้าหน้าที่ทั่วไป',
];

interface ProfileModalProps {
  isOpen: boolean;
  currentUser: User | null;
  historyRecords?: InspectionHistoryRecord[];
  onClose: () => void;
  onUpdateAvatar?: (newAvatar: string) => void;
  onUpdateUser?: (updatedUser: User) => void;
  onUpdateSignature?: (newSignature: string) => void;
  onUpdatePosition?: (newPosition: string) => void;
  onOpenPasswordModal?: () => void;
  onLogout?: () => void;
  hasAdminAccess?: boolean;
  onOpenAdminCenter?: () => void;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  isOpen,
  currentUser,
  onClose,
  onUpdateAvatar,
  onUpdateUser,
  onUpdateSignature,
  onUpdatePosition,
  onLogout,
  hasAdminAccess = false,
  onOpenAdminCenter,
}) => {
  const [tempName, setTempName] = useState<string>('');
  const [tempPosition, setTempPosition] = useState<string>('พยาบาลวิสัญญี');
  const [avatar, setAvatar] = useState<string>('');
  const [showAvatarPicker, setShowAvatarPicker] = useState<boolean>(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  // Cropper states
  const [rawImageForCrop, setRawImageForCrop] = useState<string | null>(null);
  const [cropZoom, setCropZoom] = useState<number>(1);
  const [cropRotation, setCropRotation] = useState<number>(0);
  const [cropPan, setCropPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const dragStartRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const loadedImageRef = useRef<HTMLImageElement | null>(null);

  // Digital Signature Pad States
  const [signature, setSignature] = useState<string>('');
  const [penColor, setPenColor] = useState<string>('#000000');
  const [isDrawing, setIsDrawing] = useState<boolean>(false);
  const hasDrawnStrokeRef = useRef<boolean>(false);
  const signatureClearedRef = useRef<boolean>(false);
  const signCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const signFileRef = useRef<HTMLInputElement | null>(null);

  const drawSignatureOnCanvas = (sigDataUrl: string) => {
    const canvas = signCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!sigDataUrl) return;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const ratio = Math.min(canvas.width / img.width, canvas.height / img.height, 1);
      const drawW = img.width * ratio;
      const drawH = img.height * ratio;
      const offsetX = (canvas.width - drawW) / 2;
      const offsetY = (canvas.height - drawH) / 2;
      ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
    };
    img.src = sigDataUrl;
  };

  // Sync state when modal opens
  useEffect(() => {
    if (!isOpen) return;
    const activeName =
      (typeof window !== 'undefined' ? localStorage.getItem('user_display_name') : null) ||
      currentUser?.name ||
      '';
    const activePos =
      (typeof window !== 'undefined' ? localStorage.getItem('user_display_position') : null) ||
      currentUser?.position ||
      'พยาบาลวิสัญญี';
    const savedSig =
      currentUser?.signature ||
      (currentUser?.id ? localStorage.getItem(`user_signature_${currentUser.id}`) : null) ||
      localStorage.getItem('user_signature_default') ||
      '';

    setTempName(activeName);
    setTempPosition(POSITION_OPTIONS.includes(activePos) ? activePos : 'พยาบาลวิสัญญี');
    setAvatar(currentUser?.avatar || '');
    setSignature(savedSig);
    setShowAvatarPicker(false);
    setRawImageForCrop(null);
    setNotice(null);
    hasDrawnStrokeRef.current = false;
    signatureClearedRef.current = false;

    const timer = window.setTimeout(() => {
      const canvas = signCanvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.strokeStyle = penColor;
        ctx.lineWidth = 2.4;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
      }
      if (savedSig) {
        drawSignatureOnCanvas(savedSig);
      } else {
        ctx?.clearRect(0, 0, canvas.width, canvas.height);
      }
    }, 40);

    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, currentUser]);

  // Update stroke style when ink color changes
  useEffect(() => {
    const canvas = signCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.strokeStyle = penColor;
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  }, [penColor]);

  // Image cropper effect
  useEffect(() => {
    if (!rawImageForCrop) return;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      loadedImageRef.current = img;
      setCropZoom(1);
      setCropRotation(0);
      setCropPan({ x: 0, y: 0 });
      drawCropPreview(img, 1, 0, { x: 0, y: 0 });
    };
    img.src = rawImageForCrop;
  }, [rawImageForCrop]);

  useEffect(() => {
    if (loadedImageRef.current && rawImageForCrop) {
      drawCropPreview(loadedImageRef.current, cropZoom, cropRotation, cropPan);
    }
  }, [cropZoom, cropRotation, cropPan, rawImageForCrop]);

  const drawCropPreview = (
    img: HTMLImageElement,
    zoom: number,
    rotation: number,
    pan: { x: number; y: number }
  ) => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const size = canvas.width;
    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.translate(size / 2, size / 2);
    ctx.rotate((rotation * Math.PI) / 180);
    ctx.scale(zoom, zoom);
    ctx.translate(pan.x, pan.y);
    const aspect = img.width / img.height;
    const drawW = aspect > 1 ? size * aspect : size;
    const drawH = aspect > 1 ? size : size / aspect;
    ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.restore();
  };

  const handleApplyCrop = () => {
    try {
      const canvas = previewCanvasRef.current;
      if (!canvas) return;
      const finalCanvas = document.createElement('canvas');
      finalCanvas.width = 160;
      finalCanvas.height = 160;
      const ctx = finalCanvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(canvas, 0, 0, 160, 160);
      const croppedDataUrl = finalCanvas.toDataURL('image/jpeg', 0.82);
      setAvatar(croppedDataUrl);
      setRawImageForCrop(null);
      setShowAvatarPicker(false);
    } catch {
      setRawImageForCrop(null);
    }
  };

  const getCanvasCoords = (e: React.MouseEvent | React.TouchEvent) => {
    const canvas = signCanvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    if ('touches' in e && e.touches.length > 0) {
      return {
        x: (e.touches[0].clientX - rect.left) * scaleX,
        y: (e.touches[0].clientY - rect.top) * scaleY,
      };
    }
    const me = e as React.MouseEvent;
    return {
      x: (me.clientX - rect.left) * scaleX,
      y: (me.clientY - rect.top) * scaleY,
    };
  };

  const handleStartSign = (e: React.MouseEvent | React.TouchEvent) => {
    e.preventDefault();
    const canvas = signCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.strokeStyle = penColor;
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    setIsDrawing(true);
    hasDrawnStrokeRef.current = true;
    signatureClearedRef.current = false;
    const { x, y } = getCanvasCoords(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
  };

  const handleDrawSign = (e: React.MouseEvent | React.TouchEvent) => {
    if (!isDrawing) return;
    e.preventDefault();
    const canvas = signCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { x, y } = getCanvasCoords(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const handleEndSign = () => {
    setIsDrawing(false);
  };

  const handleClearSignaturePad = () => {
    const canvas = signCanvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    }
    hasDrawnStrokeRef.current = false;
    signatureClearedRef.current = true;
    setSignature('');
  };

  const handleUploadSignatureFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    try {
      const compressed = await compressImageForFirestore(file, 800, 0.75);
      if (compressed) {
        hasDrawnStrokeRef.current = false;
        signatureClearedRef.current = false;
        setSignature(compressed);
        drawSignatureOnCanvas(compressed);
        return;
      }
    } catch {
      // fallback below
    }
    const reader = new FileReader();
    reader.onload = (ev) => {
      const dataUrl = ev.target?.result as string;
      if (dataUrl) {
        hasDrawnStrokeRef.current = false;
        signatureClearedRef.current = false;
        setSignature(dataUrl);
        drawSignatureOnCanvas(dataUrl);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveAll = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = tempName.trim();
    if (!trimmedName) {
      setNotice('กรุณาระบุชื่อผู้ปฏิบัติงาน');
      return;
    }

    setIsSaving(true);
    setNotice(null);

    let nextSignature = signature;
    if (hasDrawnStrokeRef.current && signCanvasRef.current) {
      try {
        const ctx = signCanvasRef.current.getContext('2d');
        if (ctx) {
          const imgData = ctx.getImageData(
            0,
            0,
            signCanvasRef.current.width,
            signCanvasRef.current.height
          );
          const hasPixels = imgData.data.some((v) => v !== 0);
          nextSignature = hasPixels ? signCanvasRef.current.toDataURL('image/png') : '';
        }
      } catch {
        // Keep current signature if canvas export fails
      }
    } else if (signatureClearedRef.current) {
      nextSignature = '';
    }

    const trimmedPos = tempPosition || 'พยาบาลวิสัญญี';

    try {
      localStorage.setItem('user_display_name', trimmedName);
      localStorage.setItem('user_display_position', trimmedPos);
      localStorage.setItem('user_name_default', trimmedName);
      localStorage.setItem('user_position_default', trimmedPos);
      localStorage.setItem('operatorName', trimmedName);
      localStorage.setItem('operatorRole', trimmedPos);
      if (currentUser?.id) {
        localStorage.setItem(`user_name_${currentUser.id}`, trimmedName);
        localStorage.setItem(`user_position_${currentUser.id}`, trimmedPos);
        if (nextSignature) {
          localStorage.setItem(`user_signature_${currentUser.id}`, nextSignature);
        } else {
          localStorage.removeItem(`user_signature_${currentUser.id}`);
        }
      }
      if (nextSignature) {
        localStorage.setItem('user_signature_default', nextSignature);
      } else {
        localStorage.removeItem('user_signature_default');
      }
    } catch {
      // Ignore storage errors
    }

    const updatedUser: User = {
      ...(currentUser || {
        id: 'usr_staff',
        username: 'staff',
        role: 'user',
        active: true,
        must: false,
        created: new Date().toISOString(),
        last: new Date().toISOString(),
      }),
      name: trimmedName,
      position: trimmedPos,
      avatar: avatar || '',
      signature: nextSignature || '',
    };

    try {
      const sessionRaw = localStorage.getItem('anesthesia_session');
      const sessionObj = sessionRaw ? JSON.parse(sessionRaw) : {};
      localStorage.setItem('anesthesia_session', JSON.stringify({ ...sessionObj, ...updatedUser }));
    } catch {
      // Ignore session sync error
    }

    void saveUserToFirebase(updatedUser).catch(() => {});

    onUpdateAvatar?.(avatar || '');
    onUpdatePosition?.(trimmedPos);
    onUpdateSignature?.(nextSignature || '');
    onUpdateUser?.(updatedUser);

    window.dispatchEvent(new CustomEvent('user_profile_updated', { detail: updatedUser }));
    window.dispatchEvent(new Event('storage'));

    setIsSaving(false);
    onClose();
  };

  if (!isOpen || !currentUser) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/50 backdrop-blur-xs select-none"
      onClick={onClose}
    >
      <form
        onSubmit={handleSaveAll}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md max-h-[92vh] flex flex-col rounded-2xl bg-white dark:bg-[#131314] text-slate-900 dark:text-[#E3E3E3] border border-gray-100 dark:border-white/10 shadow-2xl overflow-hidden leading-normal"
      >
        {/* Minimal Header */}
        <div className="px-5 py-4 border-b border-gray-100 dark:border-white/5 flex items-center justify-between shrink-0">
          <h2 className="text-base font-bold tracking-tight">โปรไฟล์ผู้ใช้งาน</h2>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-white/10 transition cursor-pointer"
            aria-label="ปิด"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-5">
          {notice && (
            <div className="mt-3 px-3 py-2 rounded-lg text-xs text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-500/10">
              {notice}
            </div>
          )}

          {/* Section 1: Avatar & Name */}
          <div className="py-4 border-b border-gray-100 dark:border-white/5 space-y-3">
            <div className="flex items-center gap-4">
              <div className="flex flex-col items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowAvatarPicker((prev) => !prev)}
                  className="relative w-16 h-16 rounded-full shrink-0 overflow-hidden bg-slate-100 dark:bg-[#1E1F20] flex items-center justify-center group cursor-pointer"
                  title="เปลี่ยนรูปโปรไฟล์"
                >
                  {avatar ? (
                    <img
                      src={avatar}
                      alt={tempName || 'Avatar'}
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div className="w-full h-full bg-blue-500/10 dark:bg-blue-500/20 text-blue-600 dark:text-[#A8C7FA] font-bold text-lg flex items-center justify-center select-none">
                      {tempName ? tempName.charAt(0).toUpperCase() : (currentUser?.name?.charAt(0) || 'A')}
                    </div>
                  )}
                  <span className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition flex items-center justify-center text-white">
                    <Camera className="w-4 h-4" />
                  </span>
                </button>
              </div>

              <div className="flex-1 min-w-0 space-y-1.5">
                <label className="block text-xs font-semibold text-slate-500 dark:text-[#8E918F]">
                  ชื่อผู้ปฏิบัติงาน
                </label>
                <input
                  type="text"
                  value={tempName}
                  onChange={(e) => {
                    setTempName(e.target.value);
                    if (notice) setNotice(null);
                  }}
                  placeholder="ระบุชื่อผู้ปฏิบัติงาน"
                  className="w-full px-3 py-2 rounded-xl bg-transparent border border-gray-200 dark:border-white/10 text-sm font-medium outline-none focus:border-blue-500 dark:focus:border-[#A8C7FA] transition"
                />
              </div>
            </div>

            {/* Inline Avatar Selector / Cropper (shown only on tap) */}
            {rawImageForCrop ? (
              <div className="pt-2 space-y-3">
                <div className="flex justify-center">
                  <div
                    className="w-40 h-40 rounded-full overflow-hidden cursor-grab active:cursor-grabbing touch-none bg-neutral-900"
                    onMouseDown={(e) => {
                      setIsDragging(true);
                      dragStartRef.current = { x: e.clientX - cropPan.x, y: e.clientY - cropPan.y };
                    }}
                    onMouseMove={(e) => {
                      if (!isDragging) return;
                      setCropPan({
                        x: e.clientX - dragStartRef.current.x,
                        y: e.clientY - dragStartRef.current.y,
                      });
                    }}
                    onMouseUp={() => setIsDragging(false)}
                    onMouseLeave={() => setIsDragging(false)}
                    onTouchStart={(e) => {
                      if (e.touches.length === 1) {
                        setIsDragging(true);
                        dragStartRef.current = {
                          x: e.touches[0].clientX - cropPan.x,
                          y: e.touches[0].clientY - cropPan.y,
                        };
                      }
                    }}
                    onTouchMove={(e) => {
                      if (!isDragging || e.touches.length !== 1) return;
                      setCropPan({
                        x: e.touches[0].clientX - dragStartRef.current.x,
                        y: e.touches[0].clientY - dragStartRef.current.y,
                      });
                    }}
                    onTouchEnd={() => setIsDragging(false)}
                  >
                    <canvas
                      ref={previewCanvasRef}
                      width={200}
                      height={200}
                      className="w-full h-full object-cover pointer-events-none"
                    />
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <ZoomOut className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <input
                    type="range"
                    min={0.5}
                    max={3}
                    step={0.05}
                    value={cropZoom}
                    onChange={(e) => setCropZoom(parseFloat(e.target.value))}
                    className="w-full accent-blue-600 h-1 cursor-pointer"
                  />
                  <ZoomIn className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <button
                    type="button"
                    onClick={() => setCropRotation((prev) => (prev + 90) % 360)}
                    className="p-1.5 rounded-lg text-slate-500 hover:bg-gray-100 dark:hover:bg-white/10 cursor-pointer"
                    title="หมุนภาพ"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setRawImageForCrop(null)}
                    className="px-3 py-1.5 text-xs text-slate-500 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="button"
                    onClick={handleApplyCrop}
                    className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>ใช้รูปนี้</span>
                  </button>
                </div>
              </div>
            ) : (
              showAvatarPicker && (
                <div className="pt-2 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-[#A8C7FA] hover:underline cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      <span>อัปโหลดรูปจากเครื่อง</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (!file) return;
                          try {
                            const compressed = await compressImageForFirestore(file, 1024, 0.72);
                            if (compressed) {
                              setRawImageForCrop(compressed);
                              return;
                            }
                          } catch {}
                          const reader = new FileReader();
                          reader.onload = (ev) => {
                            const dataUrl = ev.target?.result as string;
                            if (dataUrl) setRawImageForCrop(dataUrl);
                          };
                          reader.readAsDataURL(file);
                        }}
                      />
                    </label>
                    {avatar && (
                      <button
                        type="button"
                        onClick={() => {
                          setAvatar('');
                          setShowAvatarPicker(false);
                        }}
                        className="text-xs text-rose-500 hover:underline cursor-pointer"
                      >
                        ลบรูป
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    {PRESET_AVATARS.map((p, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          setAvatar(p.url);
                          setShowAvatarPicker(false);
                        }}
                        className={`p-1.5 rounded-xl flex flex-col items-center gap-1 transition cursor-pointer ${
                          avatar === p.url
                            ? 'ring-2 ring-blue-500'
                            : 'hover:bg-gray-50 dark:hover:bg-white/5'
                        }`}
                      >
                        <img
                          src={p.url}
                          alt={p.label}
                          className="w-10 h-10 rounded-full object-cover"
                          loading="lazy"
                        />
                        <span className="text-[10px] text-slate-600 dark:text-[#C4C7C5] truncate w-full text-center">
                          {p.label}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )
            )}
          </div>

          {/* Section 2: Position (4 Clean Pills Only) */}
          <div className="py-4 border-b border-gray-100 dark:border-white/5 space-y-2.5">
            <label className="block text-xs font-semibold text-slate-500 dark:text-[#8E918F]">
              ตำแหน่ง
            </label>
            <div className="flex flex-wrap gap-2">
              {POSITION_OPTIONS.map((opt) => {
                const active = tempPosition === opt;
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setTempPosition(opt)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition cursor-pointer ${
                      active
                        ? 'bg-blue-600 text-white'
                        : 'bg-gray-100 dark:bg-white/10 text-slate-700 dark:text-[#C4C7C5] hover:bg-gray-200 dark:hover:bg-white/15'
                    }`}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Section 3: Digital Signature A4 */}
          <div className="py-4 border-b border-gray-100 dark:border-white/5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-500 dark:text-[#8E918F]">
                ลายเซ็นดิจิทัล A4
              </label>

              <div className="flex items-center gap-2">
                {/* Ink Color Buttons (Black / Dark Blue) */}
                <button
                  type="button"
                  onClick={() => setPenColor('#000000')}
                  className={`w-4 h-4 rounded-full bg-black transition cursor-pointer ${
                    penColor === '#000000' ? 'ring-2 ring-offset-1 ring-blue-500' : 'opacity-60'
                  }`}
                  title="หมึกสีดำ"
                />
                <button
                  type="button"
                  onClick={() => setPenColor('#002B49')}
                  className={`w-4 h-4 rounded-full bg-[#002B49] transition cursor-pointer ${
                    penColor === '#002B49' ? 'ring-2 ring-offset-1 ring-blue-500' : 'opacity-60'
                  }`}
                  title="หมึกสีน้ำเงิน"
                />

                <span className="h-3.5 w-px bg-gray-200 dark:bg-white/10" />

                <button
                  type="button"
                  onClick={handleClearSignaturePad}
                  className="text-xs text-slate-500 hover:text-slate-800 dark:text-[#8E918F] dark:hover:text-white flex items-center gap-1 cursor-pointer"
                >
                  <Eraser className="w-3.5 h-3.5" />
                  <span>ล้าง</span>
                </button>

                <input
                  ref={signFileRef}
                  type="file"
                  accept="image/*"
                  onChange={handleUploadSignatureFile}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => signFileRef.current?.click()}
                  className="text-xs text-blue-600 dark:text-[#A8C7FA] hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>อัปโหลดรูป</span>
                </button>
              </div>
            </div>

            <div className="rounded-xl bg-white border border-gray-200 dark:border-white/10 overflow-hidden">
              <canvas
                ref={signCanvasRef}
                width={420}
                height={112}
                onMouseDown={handleStartSign}
                onMouseMove={handleDrawSign}
                onMouseUp={handleEndSign}
                onMouseLeave={handleEndSign}
                onTouchStart={handleStartSign}
                onTouchMove={handleDrawSign}
                onTouchEnd={handleEndSign}
                className="w-full h-28 touch-none cursor-crosshair block bg-white"
              />
            </div>
          </div>

          {/* Section 4: Admin Unlock Single Row */}
          {onOpenAdminCenter && (
            <div className="py-3.5 border-b border-gray-100 dark:border-white/5">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAdminCenter();
                }}
                className="w-full py-1.5 flex items-center justify-between text-xs font-medium text-slate-700 dark:text-[#E3E3E3] hover:text-blue-600 dark:hover:text-[#A8C7FA] transition cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  {hasAdminAccess ? (
                    <ShieldCheck className="w-4 h-4 text-emerald-500" />
                  ) : (
                    <Key className="w-4 h-4 text-slate-400" />
                  )}
                  <span>{hasAdminAccess ? 'เปิดศูนย์ควบคุม Admin' : 'ปลดล็อกสิทธิ์ Admin'}</span>
                </span>
                <span className="text-[11px] text-slate-400">
                  {hasAdminAccess ? 'ปลดล็อกแล้ว' : '→'}
                </span>
              </button>
            </div>
          )}
        </div>

        {/* Minimal Footer: Only [ออกจากระบบ] (left) and [บันทึก] (right) */}
        <div className="px-5 py-3.5 border-t border-gray-100 dark:border-white/5 flex items-center justify-between shrink-0">
          {onLogout ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                onLogout();
              }}
              className="px-2 py-2 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:opacity-80 transition cursor-pointer"
            >
              ออกจากระบบ
            </button>
          ) : (
            <span />
          )}

          <button
            type="submit"
            disabled={isSaving}
            className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition cursor-pointer disabled:opacity-50"
          >
            {isSaving ? 'กำลังบันทึก...' : 'บันทึก'}
          </button>
        </div>
      </form>
    </div>
  );
};
