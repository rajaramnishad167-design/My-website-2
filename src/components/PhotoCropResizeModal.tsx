import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Loader2,
  Maximize2,
  RotateCw,
  SlidersHorizontal,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

export type CropAspectPreset = '4:3' | '1:1' | '16:9';
export type ResizeWidthPreset = 800 | 1200 | 1600;

interface PhotoCropResizeModalProps {
  open: boolean;
  imageSrc: string;
  title?: string;
  subtitle?: string;
  defaultAspect?: CropAspectPreset;
  showArchMask?: boolean;
  confirmLabel?: string;
  onCancel: () => void;
  onConfirm: (croppedDataUrl: string, mimeType: string) => void | Promise<void>;
}

const ASPECT_RATIOS: Record<CropAspectPreset, number> = {
  '4:3': 4 / 3,
  '1:1': 1,
  '16:9': 16 / 9,
};

export const PhotoCropResizeModal: React.FC<PhotoCropResizeModalProps> = ({
  open,
  imageSrc,
  title = 'फ्रंट फोटो क्रॉप व रिसाइज़ करें',
  subtitle = 'फोटो को खींचकर (Drag) और ज़ूम करके मेहराब फ्रेम में सही सेट करें।',
  defaultAspect = '4:3',
  showArchMask = true,
  confirmLabel = 'क्रॉप व सेव करें',
  onCancel,
  onConfirm,
}) => {
  const [aspect, setAspect] = useState<CropAspectPreset>(defaultAspect);
  const [outputWidth, setOutputWidth] = useState<ResizeWidthPreset>(1200);
  const [zoom, setZoom] = useState<number>(1);
  const [rotation, setRotation] = useState<number>(0);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [boxSize, setBoxSize] = useState<{ w: number; h: number }>({ w: 480, h: 360 });
  const [dragging, setDragging] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState('');

  const cropBoxRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const dragStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);

  useEffect(() => {
    if (open) {
      setAspect(defaultAspect);
      setOutputWidth(1200);
      setZoom(1);
      setRotation(0);
      setPan({ x: 0, y: 0 });
      setError('');
      setProcessing(false);
    }
  }, [open, imageSrc, defaultAspect]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !processing) onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, processing, onCancel]);

  // Measure the crop box dimensions accurately whenever aspect or viewport changes
  useEffect(() => {
    if (!open) return;
    const updateSize = () => {
      const el = cropBoxRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setBoxSize({ w: rect.width, h: rect.height });
      }
    };
    updateSize();
    const observer = new ResizeObserver(updateSize);
    if (cropBoxRef.current) observer.observe(cropBoxRef.current);
    window.addEventListener('resize', updateSize);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', updateSize);
    };
  }, [open, aspect]);

  const rotatedNatural = useMemo(() => {
    const isSwapped = rotation % 180 !== 0;
    return {
      w: isSwapped ? naturalSize.h : naturalSize.w,
      h: isSwapped ? naturalSize.w : naturalSize.h,
    };
  }, [naturalSize, rotation]);

  const baseScale = useMemo(() => {
    if (!rotatedNatural.w || !rotatedNatural.h || !boxSize.w || !boxSize.h) return 1;
    return Math.max(boxSize.w / rotatedNatural.w, boxSize.h / rotatedNatural.h);
  }, [rotatedNatural, boxSize]);

  const clampPan = useCallback(
    (nextX: number, nextY: number, nextZoom = zoom) => {
      if (!rotatedNatural.w || !rotatedNatural.h) return { x: 0, y: 0 };
      const dispW = rotatedNatural.w * baseScale * nextZoom;
      const dispH = rotatedNatural.h * baseScale * nextZoom;
      const maxX = Math.max(0, (dispW - boxSize.w) / 2);
      const maxY = Math.max(0, (dispH - boxSize.h) / 2);
      return {
        x: Math.max(-maxX, Math.min(maxX, nextX)),
        y: Math.max(-maxY, Math.min(maxY, nextY)),
      };
    },
    [rotatedNatural, baseScale, boxSize, zoom]
  );

  // Re-clamp pan if zoom, rotation, or aspect changes
  useEffect(() => {
    setPan((prev) => clampPan(prev.x, prev.y, zoom));
  }, [zoom, rotation, aspect, clampPan]);

  if (!open) return null;

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!naturalSize.w) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      panX: pan.x,
      panY: pan.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging || !dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setPan(clampPan(dragStartRef.current.panX + dx, dragStartRef.current.panY + dy));
  };

  const handlePointerUp = () => {
    setDragging(false);
    dragStartRef.current = null;
  };

  const handleWheelZoom = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.1 : -0.1;
    setZoom((prev) => Number(Math.max(1, Math.min(3, prev + delta)).toFixed(2)));
  };

  const handleApplyCrop = async () => {
    const img = imgRef.current;
    if (!img || !img.naturalWidth || !img.naturalHeight) {
      setError('कृपया फोटो लोड होने की प्रतीक्षा करें।');
      return;
    }

    setError('');
    setProcessing(true);

    try {
      const aspectVal = ASPECT_RATIOS[aspect];
      const outW = outputWidth;
      const outH = Math.round(outW / aspectVal);

      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Canvas rendering is not supported.');
      }

      ctx.fillStyle = '#070E1D';
      ctx.fillRect(0, 0, outW, outH);

      const ratio = boxSize.w > 0 ? outW / boxSize.w : 1;
      const outBaseScale = Math.max(outW / rotatedNatural.w, outH / rotatedNatural.h);
      const drawScale = outBaseScale * zoom;

      ctx.save();
      ctx.translate(outW / 2 + pan.x * ratio, outH / 2 + pan.y * ratio);
      ctx.rotate((rotation * Math.PI) / 180);
      ctx.drawImage(
        img,
        (-img.naturalWidth * drawScale) / 2,
        (-img.naturalHeight * drawScale) / 2,
        img.naturalWidth * drawScale,
        img.naturalHeight * drawScale
      );
      ctx.restore();

      const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
      await onConfirm(dataUrl, 'image/jpeg');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'फोटो क्रॉप करने में समस्या आई।');
    } finally {
      setProcessing(false);
    }
  };

  const previewScale = baseScale * zoom;
  const outputHeight = Math.round(outputWidth / ASPECT_RATIOS[aspect]);

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/90 p-3 sm:p-6 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="flex max-h-[94vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#D6B26C]/40 bg-[#101E3A] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#D6B26C]/20 bg-[#0B152B] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <SlidersHorizontal className="h-5 w-5 text-[#D6B26C]" />
            <div>
              <h3 className="font-display text-2xl font-semibold text-[#FBE6B2]">
                {title}
              </h3>
              <p className="text-xs text-[#9EB0CE]">{subtitle}</p>
            </div>
          </div>

          <button
            type="button"
            disabled={processing}
            onClick={onCancel}
            aria-label="बंद करें"
            className="rounded-lg p-2 text-[#9EB0CE] hover:bg-[#16274B] hover:text-[#FBE6B2] disabled:opacity-50"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Interactive Crop Frame */}
          <div className="flex flex-col items-center justify-center rounded-xl border border-[#D6B26C]/25 bg-[#070E1D] p-4">
            <div
              ref={cropBoxRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onWheel={handleWheelZoom}
              style={{ aspectRatio: String(ASPECT_RATIOS[aspect]) }}
              className={`relative w-full max-w-[480px] overflow-hidden border-2 border-[#D6B26C] bg-[#0B152B] select-none touch-none ${
                showArchMask && aspect === '4:3'
                  ? 'rounded-t-[130px] rounded-b-xl'
                  : 'rounded-xl'
              } ${dragging ? 'cursor-grabbing' : 'cursor-grab'}`}
            >
              <img
                ref={imgRef}
                src={imageSrc}
                alt="Crop preview"
                draggable={false}
                onLoad={(e) => {
                  const target = e.currentTarget;
                  setNaturalSize({
                    w: target.naturalWidth,
                    h: target.naturalHeight,
                  });
                  setPan({ x: 0, y: 0 });
                }}
                style={{
                  position: 'absolute',
                  left: '50%',
                  top: '50%',
                  width: naturalSize.w ? `${naturalSize.w}px` : 'auto',
                  height: naturalSize.h ? `${naturalSize.h}px` : 'auto',
                  maxWidth: 'none',
                  maxHeight: 'none',
                  transform: `translate(-50%, -50%) translate(${pan.x}px, ${pan.y}px) rotate(${rotation}deg) scale(${previewScale})`,
                  transformOrigin: 'center center',
                }}
              />

              {/* Subtle rule-of-thirds composition guide */}
              <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3 opacity-35">
                <div className="border-r border-b border-[#FBE6B2]/40" />
                <div className="border-r border-b border-[#FBE6B2]/40" />
                <div className="border-b border-[#FBE6B2]/40" />
                <div className="border-r border-b border-[#FBE6B2]/40" />
                <div className="border-r border-b border-[#FBE6B2]/40" />
                <div className="border-b border-[#FBE6B2]/40" />
                <div className="border-r border-[#FBE6B2]/40" />
                <div className="border-r border-[#FBE6B2]/40" />
                <div />
              </div>
            </div>

            <p className="mt-2.5 text-[11px] text-[#9EB0CE]">
              माउस या उंगली से फोटो को खिसकाएं (Drag) और नीचे स्लाइडर से ज़ूम/रिसाइज़ करें।
            </p>
          </div>

          {/* Controls Grid: Zoom, Rotate, Aspect Ratio, Resize Output Resolution */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Zoom & Rotation */}
            <div className="rounded-xl border border-[#D6B26C]/20 bg-[#0B152B] p-4 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#DCE2EE]">ज़ूम / स्केल (Zoom)</span>
                <span className="font-semibold text-[#D6B26C] tabular-nums">
                  {Math.round(zoom * 100)}%
                </span>
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() =>
                    setZoom((prev) => Number(Math.max(1, prev - 0.15).toFixed(2)))
                  }
                  aria-label="Zoom out"
                  className="rounded-lg border border-[#D6B26C]/30 bg-[#070E1D] p-1.5 text-[#FBE6B2] hover:border-[#D6B26C]"
                >
                  <ZoomOut className="h-4 w-4" />
                </button>
                <input
                  type="range"
                  min={1}
                  max={3}
                  step={0.02}
                  value={zoom}
                  onChange={(e) => setZoom(Number(e.target.value))}
                  className="w-full accent-[#D6B26C]"
                />
                <button
                  type="button"
                  onClick={() =>
                    setZoom((prev) => Number(Math.min(3, prev + 0.15).toFixed(2)))
                  }
                  aria-label="Zoom in"
                  className="rounded-lg border border-[#D6B26C]/30 bg-[#070E1D] p-1.5 text-[#FBE6B2] hover:border-[#D6B26C]"
                >
                  <ZoomIn className="h-4 w-4" />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setRotation((r) => (r + 90) % 360)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6B26C]/30 bg-[#070E1D] px-3 py-1.5 text-xs font-medium text-[#FBE6B2] hover:border-[#D6B26C]"
                >
                  <RotateCw className="h-3.5 w-3.5 text-[#D6B26C]" />
                  <span>90° घुमाएं</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setZoom(1);
                    setRotation(0);
                    setPan({ x: 0, y: 0 });
                  }}
                  className="rounded-lg border border-[#D6B26C]/20 bg-[#070E1D] px-3 py-1.5 text-xs text-[#9EB0CE] hover:text-[#FBE6B2]"
                >
                  रीसेट करें
                </button>
              </div>
            </div>

            {/* Aspect Ratio & Output Resize Dimensions */}
            <div className="rounded-xl border border-[#D6B26C]/20 bg-[#0B152B] p-4 space-y-3">
              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-[#DCE2EE]">
                  फ्रेम अनुपात (Crop Aspect)
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: '4:3', label: '4:3 मेहराब' },
                      { id: '1:1', label: '1:1 चौकोर' },
                      { id: '16:9', label: '16:9 वाइड' },
                    ] as const
                  ).map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setAspect(preset.id)}
                      className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                        aspect === preset.id
                          ? 'border-[#D6B26C] bg-[#D6B26C] text-[#101E3A]'
                          : 'border-[#D6B26C]/25 bg-[#070E1D] text-[#DCE2EE] hover:border-[#D6B26C]/55'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1 font-medium text-[#DCE2EE]">
                    <Maximize2 className="h-3.5 w-3.5 text-[#D6B26C]" />
                    <span>रिसाइज़ आकार (Output Size)</span>
                  </span>
                  <span className="text-[#D6B26C] tabular-nums">
                    {outputWidth} × {outputHeight} px
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { w: 800, label: 'मानक (800px)' },
                      { w: 1200, label: 'HD (1200px)' },
                      { w: 1600, label: 'Ultra (1600px)' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.w}
                      type="button"
                      onClick={() => setOutputWidth(opt.w)}
                      className={`rounded-lg border px-2 py-1.5 text-xs font-medium transition-colors ${
                        outputWidth === opt.w
                          ? 'border-[#D6B26C] bg-[#D6B26C]/20 text-[#FBE6B2]'
                          : 'border-[#D6B26C]/20 bg-[#070E1D] text-[#9EB0CE] hover:border-[#D6B26C]/50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {error && (
            <p className="text-xs font-medium text-red-300" role="alert">
              {error}
            </p>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#D6B26C]/20 bg-[#0B152B] px-5 py-4">
          <span className="text-xs text-[#9EB0CE] tabular-nums">
            आउटपुट: {outputWidth} × {outputHeight} px · JPEG
          </span>

          <div className="flex items-center gap-3">
            <button
              type="button"
              disabled={processing}
              onClick={onCancel}
              className="rounded-lg border border-[#D6B26C]/30 px-4 py-2 text-xs font-medium text-[#DCE2EE] hover:border-[#D6B26C] disabled:opacity-50"
            >
              रद्द करें
            </button>

            <button
              type="button"
              disabled={processing || !naturalSize.w}
              onClick={handleApplyCrop}
              className="inline-flex items-center gap-2 rounded-lg bg-[#D6B26C] px-5 py-2.5 text-xs font-semibold text-[#101E3A] hover:bg-[#E5C787] disabled:opacity-60"
            >
              {processing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>प्रोसेस हो रहा है...</span>
                </>
              ) : (
                <>
                  <Check className="h-4 w-4" />
                  <span>{confirmLabel}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
