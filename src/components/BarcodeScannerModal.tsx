import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { X, Camera, AlertCircle, Keyboard, Check, Flashlight, FlashlightOff } from 'lucide-react';

interface BarcodeScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onScanSuccess: (decodedText: string) => void;
}

export const BarcodeScannerModal: React.FC<BarcodeScannerModalProps> = ({
  isOpen,
  onClose,
  onScanSuccess,
}) => {
  const [activeTab, setActiveTab] = useState<'camera' | 'manual'>('camera');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [permissionDenied, setPermissionDenied] = useState<boolean>(false);
  const [manualCode, setManualCode] = useState<string>('');
  const [torchSupported, setTorchSupported] = useState<boolean>(false);
  const [torchOn, setTorchOn] = useState<boolean>(false);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const scanLockedRef = useRef<boolean>(false);
  const onScanSuccessRef = useRef(onScanSuccess);
  const onCloseRef = useRef(onClose);
  const readerElementId = 'barcode-scanner-reader-element';

  useEffect(() => {
    onScanSuccessRef.current = onScanSuccess;
    onCloseRef.current = onClose;
  }, [onScanSuccess, onClose]);

  const stopScanner = useCallback(async () => {
    const instance = scannerRef.current;
    scannerRef.current = null;
    setTorchOn(false);
    setTorchSupported(false);
    if (instance) {
      try {
        if (instance.isScanning) {
          await instance.stop();
        }
        await instance.clear();
      } catch {
        // Ignore teardown race errors
      }
    }
  }, []);

  const handleToggleTorch = async () => {
    const instance = scannerRef.current;
    if (!instance || !torchSupported) return;
    try {
      const next = !torchOn;
      await instance.applyVideoConstraints({
        advanced: [{ torch: next } as any],
      });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
      setTorchOn(false);
    }
  };

  useEffect(() => {
    if (!isOpen) {
      scanLockedRef.current = false;
      void stopScanner();
      setErrorMsg(null);
      setPermissionDenied(false);
      setManualCode('');
      return;
    }

    if (activeTab !== 'camera') {
      void stopScanner();
      return;
    }

    let isMounted = true;
    scanLockedRef.current = false;
    setErrorMsg(null);
    setPermissionDenied(false);

    const startScanner = async () => {
      try {
        // Single camera initialization (avoids double getUserMedia hardware flicker)
        const scanner = new Html5Qrcode(readerElementId);
        scannerRef.current = scanner;

        let cameraConfig: any = { facingMode: 'environment' };
        try {
          const cameras = await Html5Qrcode.getCameras();
          if (cameras && cameras.length > 0) {
            const backCamera =
              cameras.find((c) =>
                /back|rear|environment/i.test(c.label)
              ) || cameras[cameras.length - 1];
            if (backCamera) cameraConfig = backCamera.id;
          }
        } catch {
          // Fall back to facingMode: environment
        }

        if (!isMounted || scannerRef.current !== scanner) {
          try { await scanner.clear(); } catch {}
          return;
        }

        await scanner.start(
          cameraConfig,
          {
            fps: 10,
            qrbox: { width: 250, height: 180 },
            aspectRatio: 1.333333,
          },
          (decodedText) => {
            if (!isMounted || scanLockedRef.current) return;
            scanLockedRef.current = true;
            try {
              if (navigator.vibrate) navigator.vibrate(60);
            } catch {
              // ignore unsupported vibrate API
            }
            const clean = decodedText.trim();
            void stopScanner().finally(() => {
              onScanSuccessRef.current(clean);
              onCloseRef.current();
            });
          },
          () => {}
        );

        // Check torch/flashlight capability for low-light OR/storage rooms
        if (isMounted && scannerRef.current === scanner) {
          try {
            const caps = scanner.getRunningTrackCameraCapabilities() as any;
            if (caps?.torchFeature?.()?.isSupported?.()) {
              setTorchSupported(true);
            }
          } catch {
            // torch not supported on this device/browser
          }
        }
      } catch (err: any) {
        if (!isMounted) return;
        const msg = String(err?.message || err || '');
        const isPermErr =
          err?.name === 'NotAllowedError' ||
          err?.name === 'PermissionDeniedError' ||
          /permission|denied/i.test(msg);

        if (isPermErr) {
          setPermissionDenied(true);
          setErrorMsg('เบราว์เซอร์ไม่ได้รับสิทธิ์เปิดกล้อง กรุณาอนุญาตการใช้กล้องในการตั้งค่าเว็บแล้วลองใหม่');
        } else if (err?.name === 'NotFoundError') {
          setErrorMsg('ไม่พบกล้องบนอุปกรณ์นี้ กรุณาสลับไปใช้แท็บ "พิมพ์รหัสเอง"');
        } else {
          setErrorMsg('ไม่สามารถเปิดกล้องได้ในขณะนี้ กรุณาลองใหม่หรือสลับไปพิมพ์รหัสเอง');
        }
      }
    };

    const timer = setTimeout(() => {
      void startScanner();
    }, 120);

    return () => {
      isMounted = false;
      clearTimeout(timer);
      void stopScanner();
    };
  }, [isOpen, activeTab, stopScanner]);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCode.trim()) return;
    const clean = manualCode.trim();
    void stopScanner();
    onScanSuccessRef.current(clean);
    onCloseRef.current();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="relative w-full max-w-md bg-white dark:bg-[#1e1f20] rounded-3xl shadow-xl overflow-hidden border border-slate-200 dark:border-white/10">
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-slate-100 dark:border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2 text-slate-900 dark:text-white font-extrabold text-sm sm:text-base">
            <Camera className="w-5 h-5 text-blue-600 dark:text-[#A8C7FA] shrink-0" />
            <span>สแกนบาร์โค้ด / QR</span>
          </div>
          <div className="flex items-center gap-2">
            {activeTab === 'camera' && torchSupported && (
              <button
                type="button"
                onClick={handleToggleTorch}
                aria-label={torchOn ? 'ปิดไฟฉาย' : 'เปิดไฟฉาย'}
                title={torchOn ? 'ปิดไฟฉาย' : 'เปิดไฟฉาย'}
                className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                  torchOn
                    ? 'bg-amber-400 text-neutral-950'
                    : 'bg-neutral-100 dark:bg-[#25262A] text-neutral-600 dark:text-[#C4C7C5] hover:bg-neutral-200 dark:hover:bg-[#303236]'
                }`}
              >
                {torchOn ? <FlashlightOff className="w-4 h-4" /> : <Flashlight className="w-4 h-4" />}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                void stopScanner();
                onClose();
              }}
              aria-label="ปิดหน้าต่างสแกน"
              className="w-9 h-9 rounded-full bg-neutral-100 dark:bg-[#25262A] hover:bg-neutral-200 dark:hover:bg-[#303236] text-neutral-600 dark:text-[#C4C7C5] flex items-center justify-center transition-colors active:opacity-80 cursor-pointer"
              title="ปิดหน้าต่าง"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Balanced 2-Column Tab Selection: Camera vs Manual Entry */}
        <div className="px-5 py-3 grid grid-cols-2 gap-2.5 border-b border-neutral-100 dark:border-white/[0.07]">
          <button
            type="button"
            onClick={() => setActiveTab('camera')}
            className={`w-full py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors active:opacity-80 cursor-pointer whitespace-nowrap ${
              activeTab === 'camera'
                ? 'bg-neutral-900 dark:bg-[#282A2C] dark:border dark:border-white/15 text-white dark:text-[#E3E3E3]'
                : 'bg-neutral-100 dark:bg-[#1C1D1F] text-neutral-600 dark:text-[#A3A8AE] hover:bg-neutral-200 dark:hover:bg-[#25262A]'
            }`}
          >
            <Camera size={15} className="shrink-0" />
            <span>สแกนบาร์โค้ด / QR</span>
          </button>
          <button
            type="button"
            onClick={() => {
              stopScanner();
              setActiveTab('manual');
            }}
            className={`w-full py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors active:opacity-80 cursor-pointer whitespace-nowrap ${
              activeTab === 'manual'
                ? 'bg-neutral-900 dark:bg-[#282A2C] dark:border dark:border-white/15 text-white dark:text-[#E3E3E3]'
                : 'bg-neutral-100 dark:bg-[#1C1D1F] text-neutral-600 dark:text-[#A3A8AE] hover:bg-neutral-200 dark:hover:bg-[#25262A]'
            }`}
          >
            <Keyboard size={15} className="shrink-0" />
            <span>พิมพ์รหัสเอง</span>
          </button>
        </div>

        {/* Scanner Body */}
        <div className="p-4 flex flex-col items-center">
          {activeTab === 'camera' ? (
            <div className="w-full relative bg-black rounded-2xl overflow-hidden min-h-[240px] flex items-center justify-center border border-white/10">
              <div id={readerElementId} className="w-full h-full overflow-hidden" />

              {errorMsg && (
                <div className="absolute inset-0 bg-[#141416]/95 flex flex-col items-center justify-center p-6 text-center text-rose-400 gap-3">
                  <AlertCircle className="w-10 h-10 shrink-0" />
                  <p className="text-xs font-bold leading-relaxed">{errorMsg}</p>

                  {permissionDenied ? (
                    <div className="space-y-2 w-full">
                      <p className="text-xs text-[#D1D5DB]">
                        กรุณากดอนุญาตสิทธิ์กล้องในเบราว์เซอร์ หรือใช้วิธีพิมพ์รหัสบาร์โค้ดด้วยตนเองด้านล่าง
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          stopScanner();
                          setActiveTab('manual');
                        }}
                        className="w-full py-2.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 dark:bg-[#282A2C] dark:hover:bg-[#333538] dark:border dark:border-white/15 text-white dark:text-[#E3E3E3] font-bold text-xs transition cursor-pointer active:scale-95 inline-flex items-center justify-center gap-1.5"
                      >
                        <Keyboard className="w-3.5 h-3.5 shrink-0" />
                        <span>สลับไปใช้พิมพ์รหัสเอง</span>
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setErrorMsg(null);
                        stopScanner();
                      }}
                      className="px-4 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 font-bold text-xs border border-rose-500/40 transition cursor-pointer active:scale-95"
                    >
                      ลองใหม่อีกครั้ง
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : (
            /* Manual Barcode Input Mode */
            <form onSubmit={handleManualSubmit} className="w-full space-y-4 py-2">
              <div className="space-y-2">
                <label className="text-xs font-bold text-neutral-700 dark:text-[#C4C7C5]">
                  ป้อนหมายเลขบาร์โค้ด / รหัสรายการ
                </label>
                <div className="relative">
                  <input
                    type="text"
                    value={manualCode}
                    onChange={(e) => setManualCode(e.target.value)}
                    placeholder="เช่น 8851234567890 หรือ DRUG-001"
                    autoFocus
                    className="w-full px-4 py-3 rounded-2xl bg-neutral-100 dark:bg-[#141416] border border-neutral-200 dark:border-white/10 text-neutral-900 dark:text-[#E3E3E3] font-mono text-sm outline-none focus:border-neutral-400 dark:focus:border-white/30"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={!manualCode.trim()}
                className="w-full py-3 rounded-2xl bg-neutral-900 hover:bg-neutral-800 dark:bg-[#282A2C] dark:hover:bg-[#333538] dark:border dark:border-white/15 text-white dark:text-[#E3E3E3] font-bold text-xs flex items-center justify-center gap-2 transition disabled:opacity-50 cursor-pointer active:scale-95"
              >
                <Check size={16} />
                <span>ยืนยันรหัสบาร์โค้ด</span>
              </button>
            </form>
          )}

          <p className="text-xs text-neutral-500 dark:text-[#A3A8AE] mt-3 text-center">
            {activeTab === 'camera'
              ? 'ส่องกล้องไปที่รหัสบาร์โค้ดหรือ QR Code บนกล่องยา/อุปกรณ์ ระบบจะอ่านรหัสโดยอัตโนมัติ'
              : 'ป้อนหมายเลขหรือรหัสกำกับจากกล่องอุปกรณ์ แล้วกด ยืนยัน'}
          </p>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-neutral-100 dark:border-white/[0.07] bg-neutral-50 dark:bg-[#141416] flex justify-end">
          <button
            onClick={() => {
              stopScanner();
              onClose();
            }}
            className="px-4 py-2 rounded-xl bg-neutral-200 dark:bg-[#25262A] hover:bg-neutral-300 dark:hover:bg-[#303236] text-neutral-700 dark:text-[#E3E3E3] font-bold text-xs transition cursor-pointer active:scale-95"
          >
            ยกเลิก
          </button>
        </div>
      </div>
    </div>
  );
};
