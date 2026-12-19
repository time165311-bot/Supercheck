import React, { useState, useEffect } from 'react';
import { X, RotateCcw, RotateCw, Save } from 'lucide-react';
import { AnimatedModal } from './AnimatedModal';

interface ImageModalProps {
  isOpen: boolean;
  imageUrl: string;
  onClose: () => void;
  onSave?: (newImageUrl: string) => void;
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

export const ImageModal: React.FC<ImageModalProps> = ({ isOpen, imageUrl, onClose, onSave }) => {
  const [currentImg, setCurrentImg] = useState(imageUrl);
  const [isRotating, setIsRotating] = useState(false);

  useEffect(() => {
    setCurrentImg(imageUrl);
  }, [imageUrl]);

  const handleRotate = async (clockwise: boolean) => {
    if (isRotating) return;
    setIsRotating(true);
    try {
      const rotated = await rotateImageBy90(currentImg, clockwise);
      setCurrentImg(rotated);
    } finally {
      setIsRotating(false);
    }
  };

  const handleSaveRotation = () => {
    if (onSave) {
      onSave(currentImg);
    }
    onClose();
  };

  return (
    <AnimatedModal
      isOpen={Boolean(isOpen && currentImg)}
      onClose={onClose}
      zIndexClass="z-50"
      ariaLabel="ดูรูปภาพขนาดใหญ่"
      backdropClassName="items-center justify-center p-4 bg-slate-950/90 backdrop-blur-[2px] cursor-zoom-out"
      panelClassName="relative max-w-4xl max-h-[90dvh] flex flex-col items-center cursor-default space-y-3"
    >
      {/* Top Control Bar */}
      <div className="flex items-center justify-between w-full gap-2 px-1">
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => handleRotate(false)}
            disabled={isRotating}
            className="px-3 py-1.5 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-white font-bold text-xs flex items-center gap-1.5 border border-slate-700 tap-press cursor-pointer shadow-md disabled:opacity-50"
            title="หมุนซ้าย 90°"
          >
            <RotateCcw size={14} />
            <span>หมุนซ้าย 90°</span>
          </button>
          <button
            type="button"
            onClick={() => handleRotate(true)}
            disabled={isRotating}
            className="px-3 py-1.5 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-white font-bold text-xs flex items-center gap-1.5 border border-slate-700 tap-press cursor-pointer shadow-md disabled:opacity-50"
            title="หมุนขวา 90°"
          >
            <RotateCw size={14} />
            <span>หมุนขวา 90°</span>
          </button>
          {onSave && currentImg !== imageUrl && (
            <button
              type="button"
              onClick={handleSaveRotation}
              className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-md tap-press cursor-pointer view-enter"
              title="บันทึกการหมุน"
            >
              <Save size={14} />
              <span>บันทึกการหมุน</span>
            </button>
          )}
        </div>

        <button
          type="button"
          aria-label="ปิดรูปภาพ"
          onClick={onClose}
          className="p-2 text-white hover:text-slate-200 rounded-full bg-slate-800/90 hover:bg-slate-700 border border-slate-700 tap-press cursor-pointer shadow-md"
          title="ปิด"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {currentImg && (
        <img
          src={currentImg}
          alt="รูปภาพขนาดใหญ่"
          decoding="async"
          className="max-w-full max-h-[80dvh] rounded-2xl object-contain shadow-2xl border border-slate-700 select-none transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]"
        />
      )}
    </AnimatedModal>
  );
};
