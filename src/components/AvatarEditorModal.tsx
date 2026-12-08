import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  ImagePlus,
  RotateCcw,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { UserProfile } from '../types/messenger.ts';
import { deleteAvatar, uploadAvatar } from '../lib/api.ts';
import { Avatar } from './Avatar.tsx';

const ALLOWED_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
const CROP_VIEW_SIZE = 256;
const OUTPUT_SIZE = 512;

export const AvatarEditorModal: React.FC<{
  user: UserProfile;
  onClose: () => void;
  onAvatarUpdated: (user: UserProfile) => void;
}> = ({ user, onClose, onAvatarUpdated }) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [imageSrc, setImageSrc] = useState<string | null>(null);
  const [imgNatural, setImgNatural] = useState<{ w: number; h: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);

  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [showFinalPreview, setShowFinalPreview] = useState(false);

  useEffect(() => {
    return () => {
      if (imageSrc) URL.revokeObjectURL(imageSrc);
    };
  }, [imageSrc]);

  const handleSelectFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (!ALLOWED_TYPES.includes(file.type.toLowerCase())) {
      setError('Faqat JPG, JPEG, PNG yoki WebP formatidagi rasmlarni yuklash mumkin.');
      e.target.value = '';
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setError('Tanlangan rasm hajmi juda katta (maksimum 15 MB).');
      e.target.value = '';
      return;
    }

    if (imageSrc) URL.revokeObjectURL(imageSrc);
    const url = URL.createObjectURL(file);
    setImageSrc(url);
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    setShowFinalPreview(false);
    e.target.value = '';
  };

  // Compute clamped draw rectangle for square crop box
  const computeDrawMetrics = (boxSize: number) => {
    if (!imgNatural) return null;
    const baseScale = Math.max(boxSize / imgNatural.w, boxSize / imgNatural.h);
    const scale = baseScale * zoom;
    const drawW = imgNatural.w * scale;
    const drawH = imgNatural.h * scale;
    const maxOffsetX = Math.max(0, (drawW - boxSize) / 2);
    const maxOffsetY = Math.max(0, (drawH - boxSize) / 2);
    const clampedX = Math.max(-maxOffsetX, Math.min(maxOffsetX, offset.x * (boxSize / CROP_VIEW_SIZE)));
    const clampedY = Math.max(-maxOffsetY, Math.min(maxOffsetY, offset.y * (boxSize / CROP_VIEW_SIZE)));
    const dx = (boxSize - drawW) / 2 + clampedX;
    const dy = (boxSize - drawH) / 2 + clampedY;
    return { dx, dy, drawW, drawH };
  };

  // Update live circular preview canvas
  useEffect(() => {
    if (!imageSrc || !imgNatural || !imgRef.current || !previewCanvasRef.current) return;
    const canvas = previewCanvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const metrics = computeDrawMetrics(canvas.width);
    if (!metrics) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(imgRef.current, metrics.dx, metrics.dy, metrics.drawW, metrics.drawH);
  }, [imageSrc, imgNatural, zoom, offset, showFinalPreview]);

  const clampOffset = (nx: number, ny: number, z: number) => {
    if (!imgNatural) return { x: 0, y: 0 };
    const baseScale = Math.max(CROP_VIEW_SIZE / imgNatural.w, CROP_VIEW_SIZE / imgNatural.h);
    const scale = baseScale * z;
    const maxOffsetX = Math.max(0, (imgNatural.w * scale - CROP_VIEW_SIZE) / 2);
    const maxOffsetY = Math.max(0, (imgNatural.h * scale - CROP_VIEW_SIZE) / 2);
    return {
      x: Math.max(-maxOffsetX, Math.min(maxOffsetX, nx)),
      y: Math.max(-maxOffsetY, Math.min(maxOffsetY, ny)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (!imageSrc) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    dragStartRef.current = { x: e.clientX, y: e.clientY, ox: offset.x, oy: offset.y };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragging || !dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setOffset(clampOffset(dragStartRef.current.ox + dx, dragStartRef.current.oy + dy, zoom));
  };

  const handlePointerUp = () => {
    setDragging(false);
    dragStartRef.current = null;
  };

  const handleSave = async () => {
    if (!imgRef.current || !imgNatural) return;
    setError(null);
    setUploading(true);
    setProgress(5);

    try {
      const outCanvas = document.createElement('canvas');
      outCanvas.width = OUTPUT_SIZE;
      outCanvas.height = OUTPUT_SIZE;
      const ctx = outCanvas.getContext('2d');
      if (!ctx) throw new Error('Rasmni qayta ishlash imkoni boʻlmadi');

      const metrics = computeDrawMetrics(OUTPUT_SIZE);
      if (!metrics) throw new Error('Rasm oʻlchamlari aniqlanmadi');
      ctx.drawImage(imgRef.current, metrics.dx, metrics.dy, metrics.drawW, metrics.drawH);

      const blob = await new Promise<Blob>((resolve, reject) => {
        outCanvas.toBlob(
          (b) => {
            if (b) resolve(b);
            else reject(new Error('Rasmni eksport qilib boʻlmadi'));
          },
          'image/webp',
          0.9,
        );
      });

      const res = await uploadAvatar(blob, 'avatar.webp', setProgress);
      onAvatarUpdated(res.user);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Profil rasmini yuklashda xatolik yuz berdi');
    } finally {
      setUploading(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setError(null);
    setUploading(true);
    try {
      const res = await deleteAvatar();
      onAvatarUpdated(res.user);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Profil rasmini oʻchirishda xatolik');
    } finally {
      setUploading(false);
    }
  };

  const cropMetrics = computeDrawMetrics(CROP_VIEW_SIZE);

  return (
    <div className="fixed inset-0 z-50 bg-[#20263A]/50 dark:bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-3xl uz-glass overflow-hidden">
        <div className="p-4 border-b border-[#DCE2EF] dark:border-white/10 flex items-center justify-between bg-[#F5F6FA]/70 dark:bg-transparent">
          <div className="flex items-center gap-2">
            <Camera className="w-4 h-4 text-[#5578FF]" />
            <h3 className="font-display font-bold text-base text-[#20263A] dark:text-white">
              Profil rasmini boshqarish
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#737D94] hover:bg-[#E4E9F5] dark:hover:bg-white/10 hover:text-[#20263A] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {error && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-500">
              {error}
            </div>
          )}

          {!imageSrc ? (
            <div className="flex flex-col items-center text-center space-y-4 py-2">
              <div className="relative">
                {user.avatarUrl ? (
                  <img
                    src={user.avatarUrl}
                    alt={user.displayName}
                    referrerPolicy="no-referrer"
                    className="w-40 h-40 rounded-full object-cover ring-4 ring-[#5578FF]/30 shadow-xl"
                  />
                ) : (
                  <div className="w-40 h-40 rounded-full neon-gradient flex items-center justify-center text-4xl font-display font-bold text-white shadow-xl">
                    {user.displayName.slice(0, 2).toUpperCase()}
                  </div>
                )}
              </div>
              <div className="text-xs text-[#737D94] dark:text-slate-400">
                Qoʻllab-quvvatlanadigan formatlar: JPG, JPEG, PNG, WebP (maks. 5 MB)
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5 w-full">
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  disabled={uploading}
                  className="px-4 py-2.5 rounded-xl neon-gradient text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                >
                  <ImagePlus className="w-4 h-4" />
                  <span>{user.avatarUrl ? 'Rasmni almashtirish' : 'Yangi rasm tanlash'}</span>
                </button>
                {user.avatarUrl && (
                  <button
                    type="button"
                    onClick={handleRemoveAvatar}
                    disabled={uploading}
                    className="px-4 py-2.5 rounded-xl bg-rose-500/10 text-rose-500 text-xs font-semibold inline-flex items-center gap-2 hover:bg-rose-500/20 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Oʻchirish</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <img
                ref={imgRef}
                src={imageSrc}
                alt="Yuklanayotgan rasm"
                className="hidden"
                onLoad={(e) => {
                  const el = e.currentTarget;
                  setImgNatural({ w: el.naturalWidth, h: el.naturalHeight });
                }}
              />

              <div className="flex flex-col items-center gap-3">
                {showFinalPreview ? (
                  <div className="flex flex-col items-center gap-3 py-4">
                    <canvas
                      ref={previewCanvasRef}
                      width={160}
                      height={160}
                      className="w-40 h-40 rounded-full ring-4 ring-[#5578FF]/40 shadow-xl"
                    />
                    <span className="text-xs text-[#737D94] dark:text-slate-400">
                      Doira shaklidagi yakuniy koʻrinish
                    </span>
                  </div>
                ) : (
                  <div
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerUp}
                    style={{ width: CROP_VIEW_SIZE, height: CROP_VIEW_SIZE }}
                    className="relative rounded-2xl overflow-hidden bg-slate-900 select-none touch-none cursor-grab active:cursor-grabbing ring-1 ring-[#DCE2EF] dark:ring-white/10"
                  >
                    {cropMetrics && (
                      <img
                        src={imageSrc}
                        alt="Kesish maydoni"
                        draggable={false}
                        style={{
                          position: 'absolute',
                          left: cropMetrics.dx,
                          top: cropMetrics.dy,
                          width: cropMetrics.drawW,
                          height: cropMetrics.drawH,
                          maxWidth: 'none',
                        }}
                      />
                    )}
                    {/* Circular cutout overlay */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 rounded-full ring-[999px] ring-black/60 border-2 border-[#5578FF]/90"
                    />
                  </div>
                )}

                {!showFinalPreview && (
                  <div className="w-full space-y-2">
                    <div className="flex items-center gap-3">
                      <ZoomOut className="w-4 h-4 text-[#737D94] shrink-0" />
                      <input
                        type="range"
                        min={1}
                        max={3}
                        step={0.05}
                        value={zoom}
                        onChange={(e) => {
                          const nextZ = Number(e.target.value);
                          setZoom(nextZ);
                          setOffset((o) => clampOffset(o.x, o.y, nextZ));
                        }}
                        className="flex-1 accent-[#5578FF]"
                      />
                      <ZoomIn className="w-4 h-4 text-[#737D94] shrink-0" />
                      <button
                        type="button"
                        onClick={() => {
                          setZoom(1);
                          setOffset({ x: 0, y: 0 });
                        }}
                        title="Asl holatga qaytarish"
                        className="p-1.5 rounded-lg text-[#737D94] hover:bg-[#E4E9F5] dark:hover:bg-white/10 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <p className="text-[11px] text-center text-[#737D94] dark:text-slate-400">
                      Rasmni surib markazga joylashtiring va kattalashtiring
                    </p>
                  </div>
                )}
              </div>

              {!showFinalPreview && (
                <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#E9EDF6] dark:bg-white/[0.04] border border-[#DCE2EF] dark:border-transparent">
                  <div className="flex items-center gap-3">
                    <canvas
                      ref={previewCanvasRef}
                      width={48}
                      height={48}
                      className="w-11 h-11 rounded-full ring-1 ring-[#5578FF]/40 shrink-0"
                    />
                    <div className="text-xs">
                      <div className="font-semibold text-[#20263A] dark:text-white">
                        {user.displayName}
                      </div>
                      <div className="text-[#737D94]">Chatlardagi koʻrinishi</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowFinalPreview(true)}
                    className="text-xs font-medium text-[#5578FF] hover:underline cursor-pointer"
                  >
                    Kattaroq koʻrish
                  </button>
                </div>
              )}

              {showFinalPreview && (
                <button
                  type="button"
                  onClick={() => setShowFinalPreview(false)}
                  className="w-full py-2 rounded-xl bg-[#E9EDF6] dark:bg-white/[0.06] hover:bg-[#E4E9F5] text-xs font-medium text-[#20263A] dark:text-slate-200 cursor-pointer"
                >
                  Tahrirlashga qaytish
                </button>
              )}

              {uploading && (
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs text-[#737D94] font-mono-num">
                    <span>Yuklanmoqda...</span>
                    <span>{progress}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-[#DCE2EF] dark:bg-white/10 overflow-hidden">
                    <div
                      className="h-full neon-gradient transition-all"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  disabled={uploading}
                  className="px-3.5 py-2.5 rounded-xl bg-[#E9EDF6] dark:bg-white/[0.06] hover:bg-[#E4E9F5] text-xs font-medium text-[#20263A] dark:text-slate-200 cursor-pointer"
                >
                  Boshqa rasm
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    disabled={uploading}
                    className="px-3.5 py-2.5 rounded-xl text-xs font-medium text-[#737D94] hover:text-[#20263A] dark:hover:text-white cursor-pointer"
                  >
                    Bekor qilish
                  </button>
                  <button
                    type="button"
                    onClick={handleSave}
                    disabled={uploading || !imgNatural}
                    className="px-4 py-2.5 rounded-xl neon-gradient text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Check className="w-4 h-4" />
                    <span>Saqlash</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handleSelectFile}
            className="hidden"
          />
        </div>
      </div>
    </div>
  );
};

export const AvatarViewerModal: React.FC<{
  src?: string | null;
  name: string;
  subtitle?: string | null;
  type?: 'direct' | 'group' | 'channel';
  onClose: () => void;
}> = ({ src, name, subtitle, type = 'direct', onClose }) => (
  <div
    onClick={onClose}
    className="fixed inset-0 z-50 bg-[#20263A]/55 dark:bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
  >
    <div
      onClick={(e) => e.stopPropagation()}
      className="w-full max-w-sm rounded-3xl uz-glass p-6 text-center space-y-4"
    >
      <div className="flex justify-end">
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-lg text-[#737D94] hover:bg-[#E4E9F5] dark:hover:bg-white/10 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="flex justify-center">
        {src ? (
          <img
            src={src}
            alt={name}
            referrerPolicy="no-referrer"
            className="w-56 h-56 rounded-full object-cover ring-4 ring-[#5578FF]/30 shadow-2xl"
          />
        ) : (
          <Avatar src={null} name={name} size="xl" type={type} />
        )}
      </div>
      <div>
        <h3 className="font-display font-bold text-lg text-[#20263A] dark:text-white">{name}</h3>
        {subtitle && <p className="text-xs text-[#737D94] dark:text-slate-400 mt-1">{subtitle}</p>}
      </div>
    </div>
  </div>
);
