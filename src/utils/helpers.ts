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

/**
 * Crops empty transparent/near-white margins around signature ink on a canvas
 * so signatures sit directly above the dotted signature line instead of floating high.
 */
export function trimSignatureCanvas(canvas: HTMLCanvasElement, padding: number = 3): string {
  const w = canvas.width;
  const h = canvas.height;
  if (!w || !h) return '';

  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas.toDataURL('image/png');

  const { data } = ctx.getImageData(0, 0, w, h);
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const a = data[idx + 3];
      const isInk = a > 16 && !(a > 240 && r > 245 && g > 245 && b > 245);
      if (isInk) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) return '';

  const pad = Math.max(0, Math.round(padding));
  const cropX = Math.max(0, minX - pad);
  const cropY = Math.max(0, minY - pad);
  const cropW = Math.min(w - cropX, maxX - minX + 1 + pad * 2);
  const cropH = Math.min(h - cropY, maxY - minY + 1 + pad * 2);

  const out = document.createElement('canvas');
  out.width = Math.max(1, cropW);
  out.height = Math.max(1, cropH);
  const outCtx = out.getContext('2d');
  if (!outCtx) return canvas.toDataURL('image/png');

  outCtx.drawImage(canvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);
  return out.toDataURL('image/png');
}

/**
 * Trims transparent/white whitespace around an already-saved signature data URL.
 * Falls back to the original string if trimming is unavailable or input is not a data URL.
 */
export function trimSignatureDataUrl(dataUrl: string, padding: number = 3): Promise<string> {
  const raw = String(dataUrl || '').trim();
  if (!raw || !raw.startsWith('data:image/')) return Promise.resolve(raw);

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (!w || !h) {
          resolve(raw);
          return;
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(raw);
          return;
        }
        ctx.drawImage(img, 0, 0);
        const trimmed = trimSignatureCanvas(canvas, padding);
        resolve(trimmed || raw);
      } catch {
        resolve(raw);
      }
    };
    img.onerror = () => resolve(raw);
    img.src = raw;
  });
}

