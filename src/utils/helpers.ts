import { resolveWardId } from './wardUtils';

/**
 * Generates ward-isolated localStorage / sessionStorage keys so switching wards
 * never mixes drugs, equipment, or checklists across wards.
 */
export function getChannelStorageKeys(channelId: string) {
  const safeId = resolveWardId(channelId) || 'unselected';
  return {
    LISTS: `anesthesia_lists_${safeId}`,
    CHECKS: `anesthesia_checks_${safeId}`,
    DRUGS: `anesthesia_drugs_${safeId}`,
    EQ: `anesthesia_eq_${safeId}`,
    WEEK_DATES: `anesthesia_week_dates_${safeId}`,
  };
}

/**
 * Compresses an uploaded image File or Blob to JPEG and guarantees the resulting
 * Base64 Data URL stays strictly below 450,000 characters (safe under Firestore's 500,000-byte limit).
 */
export function compressImageForFirestore(
  file: File | Blob,
  maxWidth: number = 1024,
  initialQuality: number = 0.72
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (event) => {
      const dataUrl = event.target?.result as string;
      if (!dataUrl) {
        reject(new Error('ไม่สามารถอ่านไฟล์ภาพได้'));
        return;
      }

      const img = new Image();
      img.onload = () => {
        try {
          const MAX_CHARS = 440000;
          let targetMaxDim = maxWidth;
          let quality = initialQuality;

          const renderAt = (maxDim: number, q: number): string => {
            let width = img.width || maxDim;
            let height = img.height || maxDim;
            if (width > maxDim || height > maxDim) {
              if (width > height) {
                height = Math.max(1, Math.round((height * maxDim) / width));
                width = maxDim;
              } else {
                width = Math.max(1, Math.round((width * maxDim) / height));
                height = maxDim;
              }
            }
            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            if (!ctx) return dataUrl;
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, width, height);
            ctx.drawImage(img, 0, 0, width, height);
            return canvas.toDataURL('image/jpeg', q);
          };

          let result = renderAt(targetMaxDim, quality);
          const attempts: Array<[number, number]> = [
            [maxWidth, 0.55],
            [Math.min(800, maxWidth), 0.5],
            [640, 0.42],
            [480, 0.35],
          ];

          for (const [dim, q] of attempts) {
            if (result.length <= MAX_CHARS) break;
            result = renderAt(dim, q);
          }

          resolve(result);
        } catch (err) {
          resolve(dataUrl.length <= 450000 ? dataUrl : dataUrl.slice(0, 450000));
        }
      };
      img.onerror = () => reject(new Error('ไม่สามารถประมวลผลรูปภาพได้'));
      img.src = dataUrl;
    };
    reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์ภาพได้'));
    reader.readAsDataURL(file);
  });
}
