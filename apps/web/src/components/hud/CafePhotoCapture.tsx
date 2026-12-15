import { useEffect, useRef, useState } from 'react';
import { CAFE_PHOTO_COUNTDOWN_MS } from '@clb/shared';
import { useOfficeStore } from '../../stores/officeStore';
import { emitAgentEmote } from '../../services/socketClient';
import { captureCafePhoto, downloadCafePhoto, isPhotoBlank } from '../../services/cafePhoto';

/** Nút chụp có đếm ngược 3 giây và gợi ý emote (Phần 6.2). */
export function CafePhotoCapture() {
  const [phase, setPhase] = useState<'idle' | 'counting' | 'done' | 'blank'>('idle');
  const [count, setCount] = useState(3);
  const timers = useRef<number[]>([]);

  useEffect(() => () => {
    for (const t of timers.current) window.clearTimeout(t);
  }, []);

  const start = () => {
    if (phase === 'counting') return;
    setPhase('counting');
    setCount(3);

    // Gợi ý emote nhẹ trong lúc đếm ngược; WASD hoặc đóng vẫn hủy đếm ở lần chụp sau.
    void emitAgentEmote('WAVE').catch(() => undefined);

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const total = reduced ? 0 : CAFE_PHOTO_COUNTDOWN_MS;
    const step = 1000;

    const tick2 = window.setTimeout(() => setCount(2), total > 0 ? step : 0);
    const tick1 = window.setTimeout(() => setCount(1), total > 0 ? step * 2 : 0);
    const shot = window.setTimeout(() => {
      const canvas = captureCafePhoto();
      if (isPhotoBlank(canvas) || !canvas) {
        setPhase('blank');
        setCount(3);
        return;
      }
      downloadCafePhoto(canvas);
      setPhase('done');
      setCount(3);
    }, total);
    timers.current = [tick2, tick1, shot];
  };

  const setEmoteWheel = useOfficeStore((s) => s.setEmoteWheelOpen);

  return (
    <div className="mt-2 space-y-1.5">
      <button
        type="button"
        data-testid="cafe-photo-shoot"
        disabled={phase === 'counting'}
        onClick={start}
        className="w-full rounded-xl bg-[#57BFC0] px-2 py-2 text-xs font-bold text-[#101B28] hover:bg-[#7ED3D4] disabled:opacity-60"
      >
        {phase === 'counting' ? `📸 ${count}… chuẩn bị!` : '📸 Chụp ảnh'}
      </button>
      <button
        type="button"
        onClick={() => setEmoteWheel(true)}
        className="w-full rounded-xl border border-[#2E4257] bg-[#17263A] px-2 py-1.5 text-[11px] font-semibold text-slate-100 hover:border-[#57BFC0]"
      >
        😉 Gợi ý: mở vòng emote (Q) rồi chụp
      </button>
      {phase === 'counting' && (
        <div data-testid="cafe-photo-count" className="text-center text-[11px] font-bold text-[#A8DCDD]">
          {count}…
        </div>
      )}
      {phase === 'done' && (
        <div data-testid="cafe-photo-done" className="text-center text-[11px] text-emerald-300">
          Đã tải PNG xuống máy của bạn.
        </div>
      )}
      {phase === 'blank' && (
        <div data-testid="cafe-photo-blank" className="text-center text-[11px] text-amber-200">
          Ảnh vừa chụp bị trống. Hãy bấm Chụp ảnh lại.
        </div>
      )}
    </div>
  );
}
