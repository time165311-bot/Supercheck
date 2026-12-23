import React, { useState, useRef, useEffect } from 'react';
import {
  Camera,
  Check,
  Eraser,
  Moon,
  RotateCw,
  Sun,
  Trash2,
  Upload,
  User as UserIcon,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { ThemeMode, User } from '../types';
import { clearOperatorAuthStorage } from '../hooks/useAuth';
import {
  auth,
  fetchUserProfileFromFirebase,
  isAuthorizedMemberSession,
  resolveCanonicalUid,
  saveUserToFirebase,
} from '../services/firebase';
import {
  getKnownWardsForUid,
  saveCachedUserProfileForUid,
} from '../utils/wardUtils';
import { compressImageForFirestore, trimSignatureCanvas } from '../utils/helpers';
import { AnimatedModal } from './AnimatedModal';
import { PRESET_AVATARS } from '../utils/presetAvatars';

const POSITION_OPTIONS = [
  'พยาบาลวิสัญญี',
  'หัวหน้าพยาบาลวิสัญญี',
  'วิสัญญีแพทย์',
  'เจ้าหน้าที่ทั่วไป',
];

interface SettingsModalProps {
  isOpen: boolean;
  currentUser: User | null;
  onClose: () => void;
  onLogout?: () => void;
  onUpdateAvatar?: (newAvatar: string) => void;
  onUpdatePosition?: (newPosition: string) => void;
  onUpdateSignature?: (newSignature: string) => void;
  onUpdateUser?: (updatedUser: User) => void;
  // Legacy optional props for backward compatibility
  apiUrl?: string;
  sheetUrl?: string;
  theme?: ThemeMode;
  onToggleTheme?: () => void;
  expiryAlertDays?: number;
  onSave?: (newApiUrl: string, newSheetUrl: string, newTheme: ThemeMode) => void;
  onOpenPasswordModal?: () => void;
  onManualSync?: () => Promise<boolean>;
  onPullFromGoogleSheets?: () => Promise<{ success: boolean; message: string }>;
  onRestoreBackup?: (backupData: any) => void;
  hasAdminAccess?: boolean;
  onOpenAdminCenter?: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  currentUser,
  onClose,
  onLogout,
  onUpdateAvatar,
  onUpdatePosition,
  onUpdateSignature,
  onUpdateUser,
  apiUrl = '',
  sheetUrl = '',
  theme = 'light',
  onToggleTheme,
  expiryAlertDays,
  onSave,
}) => {
  // Profile states
  const [tempName, setTempName] = useState<string>('');
  const [tempPosition, setTempPosition] = useState<string>('พยาบาลวิสัญญี');
  const [avatar, setAvatar] = useState<string>('');
  const [showAvatarPicker, setShowAvatarPicker] = useState<boolean>(false);
  const [isSavingProfile, setIsSavingProfile] = useState<boolean>(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Image Cropper States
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

  useEffect(() => {
    if (!isOpen) return;

    const canonicalUid = isAuthorizedMemberSession(auth.currentUser)
      ? resolveCanonicalUid(auth.currentUser?.uid)
      : '';
    const uid = currentUser?.uid || currentUser?.id || canonicalUid || '';
    const activeName =
      currentUser?.displayName ||
      currentUser?.name ||
      auth.currentUser?.displayName ||
      '';
    const activePos = currentUser?.position || 'พยาบาลวิสัญญี';
    const initialAvatar = currentUser?.avatarUrl ?? currentUser?.avatar ?? '';
    const savedSig = currentUser?.signatureDataUrl ?? currentUser?.signature ?? '';

    setTempName(activeName);
    setTempPosition(activePos || 'พยาบาลวิสัญญี');
    setAvatar(initialAvatar || '');
    setSignature(savedSig || '');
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

    let cancelled = false;
    if (uid && canonicalUid === uid) {
      void fetchUserProfileFromFirebase(uid).then((fsProfile) => {
        if (cancelled || !fsProfile?.exists) return;
        if (fsProfile.displayName) setTempName(fsProfile.displayName);
        if (fsProfile.position && fsProfile.position.trim()) {
          setTempPosition(fsProfile.position.trim());
        }
        setAvatar(fsProfile.avatarUrl || '');
        const remoteSig = fsProfile.signatureDataUrl || '';
        setSignature(remoteSig);
        if (!hasDrawnStrokeRef.current && !signatureClearedRef.current) {
          drawSignatureOnCanvas(remoteSig);
        }
      });
    }

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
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

  const handleRemoveAvatar = () => {
    setAvatar('');
    setShowAvatarPicker(false);
    setRawImageForCrop(null);
    if (currentUser) {
      const canonicalUid = isAuthorizedMemberSession(auth.currentUser)
        ? resolveCanonicalUid(auth.currentUser?.uid)
        : '';
      const uid = currentUser.uid || currentUser.id || canonicalUid || '';
      const updatedUser: User = {
        ...currentUser,
        avatar: '',
        avatarUrl: null,
      };
      if (uid) {
        saveCachedUserProfileForUid(uid, updatedUser);
      }
      void saveUserToFirebase(updatedUser).catch(() => {});
      onUpdateAvatar?.('');
      onUpdateUser?.(updatedUser);
      window.dispatchEvent(new CustomEvent('user_profile_updated', { detail: updatedUser }));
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
    } catch {}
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

    setIsSavingProfile(true);
    setNotice(null);

    const trimmedPos = tempPosition || 'พยาบาลวิสัญญี';
    const canonicalUid = isAuthorizedMemberSession(auth.currentUser)
      ? resolveCanonicalUid(auth.currentUser?.uid)
      : '';
    const uid = canonicalUid || currentUser?.uid || currentUser?.id || '';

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
          nextSignature = hasPixels ? trimSignatureCanvas(signCanvasRef.current, 3) : '';
        }
      } catch {}
    } else if (signatureClearedRef.current) {
      nextSignature = '';
    }

    const joinedWards =
      currentUser?.joinedWards && currentUser.joinedWards.length > 0
        ? currentUser.joinedWards
        : uid
        ? getKnownWardsForUid(uid)
        : [];

    const updatedUser: User = {
      ...(currentUser || {
        id: uid || 'usr_staff',
        uid: uid || undefined,
        email: auth.currentUser?.email || undefined,
        username: (auth.currentUser?.email || uid || 'staff').split('@')[0],
        role: 'user',
        active: true,
        must: false,
        created: new Date().toISOString(),
        last: new Date().toISOString(),
      }),
      id: uid || currentUser?.id || 'usr_staff',
      uid: uid || currentUser?.uid,
      name: trimmedName,
      displayName: trimmedName,
      position: trimmedPos,
      avatar: avatar || '',
      avatarUrl: avatar || null,
      signature: nextSignature || '',
      signatureDataUrl: nextSignature || null,
      joinedWards,
      last: new Date().toISOString(),
    };

    if (uid) {
      saveCachedUserProfileForUid(uid, updatedUser);
    }

    try {
      const ok = await saveUserToFirebase(updatedUser, { joinedWards });
      if (!ok && auth.currentUser) {
        setNotice('ไม่สามารถบันทึกข้อมูลลงระบบคลาวด์ได้ กรุณาลองใหม่อีกครั้ง');
        setIsSavingProfile(false);
        return;
      }
    } catch (err: any) {
      setNotice(err?.message || 'ไม่สามารถบันทึกโปรไฟล์ลงฐานข้อมูลได้');
      setIsSavingProfile(false);
      return;
    }

    onUpdateAvatar?.(avatar || '');
    onUpdatePosition?.(trimmedPos);
    onUpdateSignature?.(nextSignature || '');
    onUpdateUser?.(updatedUser);

    window.dispatchEvent(new CustomEvent('user_profile_updated', { detail: updatedUser }));
    window.dispatchEvent(new CustomEvent('user_avatar_ring_updated'));
    window.dispatchEvent(new Event('storage'));

    onSave?.(apiUrl.trim(), sheetUrl.trim(), theme);
    setIsSavingProfile(false);
    onClose();
  };

  return (
    <AnimatedModal
      isOpen={isOpen}
      onClose={onClose}
      zIndexClass="z-[60]"
      backdropClassName="items-center justify-center p-3 sm:p-4 bg-black/55 leading-normal"
      panelClassName="w-full max-w-md flex flex-col rounded-2xl bg-white dark:bg-[#18191b] text-neutral-900 dark:text-[#E3E3E3] border border-neutral-200 dark:border-white/10 shadow-2xl overflow-hidden"
      asForm
      onSubmit={handleSaveAll}
    >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-neutral-200 dark:border-white/[0.08] bg-white dark:bg-[#18191b] flex items-center justify-between shrink-0">
          <h2 className="text-base font-bold tracking-tight">โปรไฟล์ผู้ใช้งาน</h2>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
            className="w-8 h-8 rounded-full flex items-center justify-center text-neutral-500 hover:text-neutral-700 dark:text-[#8E918F] dark:hover:text-[#E3E3E3] hover:bg-neutral-100 dark:hover:bg-[#25262A] transition cursor-pointer"
            aria-label="ปิด"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body - Fits on a single screen without scrolling */}
        <div className="flex-1 px-5 py-2 text-xs overflow-y-auto bg-white dark:bg-[#18191b]">
          {notice && (
            <div className="my-2 px-3 py-2 rounded-lg text-xs text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-500/10">
              {notice}
            </div>
          )}

          {/* Section 1: รูปโปรไฟล์ & ชื่อผู้ปฏิบัติงาน */}
          <div className="py-3.5 border-b border-gray-100 dark:border-white/5">
            <div className="flex items-center gap-3.5">
              <button
                type="button"
                onClick={() => setShowAvatarPicker((prev) => !prev)}
                className="relative w-14 h-14 sm:w-16 sm:h-16 rounded-full shrink-0 overflow-hidden bg-slate-100 dark:bg-[#1E1F20] flex items-center justify-center group cursor-pointer transition-transform duration-200 active:scale-90 hover:scale-105 shadow-xs"
                title="คลิกเพื่อเลือกหรือเปลี่ยนรูปโปรไฟล์"
              >
                {avatar ? (
                  <img
                    src={avatar}
                    alt={tempName || 'Avatar'}
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="w-full h-full bg-blue-500/10 dark:bg-blue-500/20 text-blue-600 dark:text-[#A8C7FA] font-bold text-lg sm:text-xl flex items-center justify-center select-none">
                    {tempName ? tempName.charAt(0).toUpperCase() : (currentUser?.name?.charAt(0) || 'A')}
                  </div>
                )}
                <span className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition flex items-center justify-center text-white">
                  <Camera className="w-4 h-4" />
                </span>
              </button>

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

            {/* Smooth Expand / Collapse Avatar Picker & Cropper Panel using CSS Grid Row Transition */}
            <div
              className={`grid transition-[grid-template-rows,opacity,margin] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                showAvatarPicker || rawImageForCrop
                  ? 'grid-rows-[1fr] opacity-100 mt-3 pt-3 border-t border-gray-100 dark:border-white/5'
                  : 'grid-rows-[0fr] opacity-0 mt-0 pt-0 border-t-0 pointer-events-none'
              }`}
            >
              <div className="overflow-hidden min-h-0">
              {rawImageForCrop ? (
                <div className="space-y-3">
                  <div className="flex justify-center">
                    <div
                      className="w-36 h-36 rounded-full overflow-hidden cursor-grab active:cursor-grabbing touch-none bg-neutral-900 shadow-inner"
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
                      className="px-3 py-1.5 rounded-lg bg-neutral-900 hover:bg-neutral-800 dark:bg-[#282A2C] dark:hover:bg-[#333538] dark:border dark:border-white/15 text-white dark:text-[#E3E3E3] text-xs font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>ใช้รูปนี้</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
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

                    {Boolean(avatar) && (
                      <button
                        type="button"
                        onClick={handleRemoveAvatar}
                        className="text-xs font-semibold text-rose-500 hover:text-rose-600 dark:text-rose-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                        title="ลบรูปโปรไฟล์และกลับไปใช้ตัวอักษรย่อ"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>ลบรูปโปรไฟล์</span>
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-4 gap-2 pt-1">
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
                            ? 'ring-2 ring-blue-500 bg-blue-50/50 dark:bg-blue-500/10'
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
              )}
              </div>
            </div>
          </div>

          {/* Section 2: ตำแหน่ง (4 ปุ่มเลือก) */}
          <div className="py-3 border-b border-gray-100 dark:border-white/5 space-y-2">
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
                        ? 'bg-neutral-900 dark:bg-[#282A2C] dark:border dark:border-white/20 text-white dark:text-[#E3E3E3] font-semibold'
                        : 'bg-neutral-100 dark:bg-white/[0.06] text-neutral-700 dark:text-[#C4C7C5] hover:bg-neutral-200 dark:hover:bg-white/[0.1]'
                    }`}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>
            <input
              type="text"
              value={tempPosition}
              onChange={(e) => setTempPosition(e.target.value)}
              placeholder="หรือพิมพ์ตำแหน่งงานเอง..."
              className="w-full px-3 py-2 rounded-xl bg-transparent border border-neutral-200 dark:border-white/10 text-xs font-medium outline-none focus:border-neutral-500 dark:focus:border-white/30 transition"
            />
          </div>

          {/* Section 3: ลายเซ็นดิจิทัล A4 */}
          <div className="py-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-neutral-500 dark:text-[#8E918F]">
                ลายเซ็นดิจิทัล A4
              </label>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPenColor('#000000')}
                  className={`w-4 h-4 rounded-full bg-black border border-neutral-300 dark:border-white/40 transition cursor-pointer ${
                    penColor === '#000000' ? 'ring-2 ring-offset-1 ring-neutral-700 dark:ring-neutral-300 dark:ring-offset-[#131314]' : 'opacity-60'
                  }`}
                  title="หมึกสีดำ"
                />
                <button
                  type="button"
                  onClick={() => setPenColor('#002B49')}
                  className={`w-4 h-4 rounded-full bg-[#002B49] border border-neutral-300 dark:border-white/40 transition cursor-pointer ${
                    penColor === '#002B49' ? 'ring-2 ring-offset-1 ring-neutral-700 dark:ring-neutral-300 dark:ring-offset-[#131314]' : 'opacity-60'
                  }`}
                  title="หมึกสีน้ำเงิน"
                />

                <span className="h-3.5 w-px bg-neutral-200 dark:bg-white/10" />

                <button
                  type="button"
                  onClick={handleClearSignaturePad}
                  className="text-xs text-neutral-500 hover:text-neutral-900 dark:text-[#8E918F] dark:hover:text-white flex items-center gap-1 cursor-pointer"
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
                  className="text-xs text-neutral-700 dark:text-[#E3E3E3] hover:underline flex items-center gap-1 cursor-pointer font-medium"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>อัปโหลดรูป</span>
                </button>
              </div>
            </div>

            <div className="relative rounded-xl keep-white-surface bg-[#F8F8F6] border border-neutral-200 dark:border-white/20 overflow-hidden shadow-xs">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute left-5 right-5 bottom-5 border-b border-dashed border-neutral-300"
              />
              <canvas
                ref={signCanvasRef}
                width={420}
                height={100}
                onMouseDown={handleStartSign}
                onMouseMove={handleDrawSign}
                onMouseUp={handleEndSign}
                onMouseLeave={handleEndSign}
                onTouchStart={handleStartSign}
                onTouchMove={handleDrawSign}
                onTouchEnd={handleEndSign}
                className="relative z-10 w-full h-24 touch-none cursor-crosshair block bg-transparent"
              />
            </div>
          </div>

          {/* Section 4: ธีมการแสดงผล & เกณฑ์แจ้งเตือนหมดอายุ */}
          <div className="py-3 border-t border-gray-100 dark:border-white/5 space-y-2.5">
            {onToggleTheme && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-neutral-500 dark:text-[#8E918F]">
                  ธีมการแสดงผล
                </span>
                <div className="inline-flex items-center p-0.5 rounded-xl bg-neutral-100 dark:bg-[#25262A] border border-neutral-200 dark:border-white/10">
                  <button
                    type="button"
                    onClick={() => {
                      if (theme !== 'light') onToggleTheme();
                    }}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition cursor-pointer ${
                      theme === 'light'
                        ? 'bg-white text-neutral-900 shadow-2xs'
                        : 'text-neutral-500 dark:text-[#A3A8AE]'
                    }`}
                  >
                    <Sun className="w-3.5 h-3.5" />
                    <span>สว่าง</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (theme !== 'dark') onToggleTheme();
                    }}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition cursor-pointer ${
                      theme === 'dark'
                        ? 'bg-[#333538] text-[#E3E3E3] shadow-2xs'
                        : 'text-neutral-500'
                    }`}
                  >
                    <Moon className="w-3.5 h-3.5" />
                    <span>มืด</span>
                  </button>
                </div>
              </div>
            )}

            {typeof expiryAlertDays === 'number' && expiryAlertDays > 0 && (
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-neutral-500 dark:text-[#8E918F]">
                  เกณฑ์แจ้งเตือนใกล้หมดอายุของวอร์ด
                </span>
                <span className="font-semibold text-amber-700 dark:text-[#FDD663] tabular-nums">
                  ล่วงหน้า {expiryAlertDays} วัน
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Section 4: ปุ่มด้านล่างสุด [ออกจากระบบ] & [บันทึก] */}
        <div className="px-5 py-3 border-t border-neutral-200 dark:border-white/[0.08] bg-white dark:bg-[#18191b] flex items-center justify-between shrink-0">
          {onLogout ? (
            <button
              type="button"
              onClick={() => {
                clearOperatorAuthStorage();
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
            disabled={isSavingProfile}
            className="px-5 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 dark:bg-[#282A2C] dark:hover:bg-[#333538] dark:border dark:border-white/15 text-white dark:text-[#E3E3E3] text-xs font-semibold transition cursor-pointer disabled:opacity-50"
          >
            {isSavingProfile ? 'กำลังบันทึก...' : 'บันทึก'}
          </button>
        </div>
    </AnimatedModal>
  );
};
