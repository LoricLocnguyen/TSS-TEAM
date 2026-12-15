import { PointerEvent, useRef, useState } from 'react';
import { useOfficeStore } from '../../stores/officeStore';
import { clearMoveInput, moveInput } from '../../stores/localPlayerStore';
import { useCafeStore } from '../../stores/cafeStore';

/**
 * Joystick cảm ứng cho mobile (Phần 5, phạm vi nhỏ).
 * Chỉ hiện trên màn hình chạm hẹp và khi đã đăng nhập; kéo cần gạt để đi,
 * chạm nút E để ngồi/đứng/gọi cà phê, chạm F để bật camera theo nhân vật.
 * Không hiện trên desktop, không ảnh hưởng WASD.
 */
export function TouchJoystick() {
  const authed = useOfficeStore((s) => Boolean(s.auth));
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const activePointerRef = useRef<number | null>(null);
  const baseRef = useRef<HTMLDivElement | null>(null);

  if (!authed) return null;

  const radius = 34;

  const setFromPointer = (clientX: number, clientY: number) => {
    const base = baseRef.current;
    if (!base) return;
    const rect = base.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const len = Math.hypot(dx, dy);
    if (len > radius) {
      dx = (dx / len) * radius;
      dy = (dy / len) * radius;
    }
    setKnob({ x: dx, y: dy });

    clearMoveInput();
    const threshold = 10;
    if (dy < -threshold) moveInput.keys.add('forward');
    if (dy > threshold) moveInput.keys.add('backward');
    if (dx < -threshold) moveInput.keys.add('left');
    if (dx > threshold) moveInput.keys.add('right');
  };

  const release = () => {
    activePointerRef.current = null;
    setKnob({ x: 0, y: 0 });
    clearMoveInput();
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    activePointerRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    setFromPointer(e.clientX, e.clientY);
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (activePointerRef.current !== e.pointerId) return;
    setFromPointer(e.clientX, e.clientY);
  };

  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (activePointerRef.current !== e.pointerId) return;
    release();
  };

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-24 z-30 hidden max-md:block">
      <div className="flex items-end justify-between px-4">
        <div
          ref={baseRef}
          data-testid="touch-joystick"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={release}
          className="pointer-events-auto relative h-28 w-28 touch-none rounded-full border border-[#57BFC0]/50 bg-[#101B28]/70 shadow-lg"
          aria-label="Cần di chuyển cảm ứng"
        >
          <div
            className="absolute left-1/2 top-1/2 h-12 w-12 rounded-full border border-[#57BFC0]/70 bg-[#1C2E44]/90 shadow"
            style={{
              transform: `translate(calc(-50% + ${knob.x}px), calc(-50% + ${knob.y}px))`,
            }}
          />
        </div>

        <div className="pointer-events-auto flex flex-col gap-2">
          <button
            type="button"
            onClick={() => useCafeStore.getState().interact()}
            className="h-12 w-12 rounded-full border border-[#57BFC0]/70 bg-[#101B28]/85 text-sm font-bold text-[#A8DCDD] shadow-lg"
            aria-label="Ngồi, đứng dậy hoặc gọi cà phê"
          >
            E
          </button>
          <button
            type="button"
            onClick={() => {
              const st = (window as unknown as { __clbToggleFollow?: () => void }).__clbToggleFollow;
              // Dùng lại handler phím F qua custom event để khỏi thêm đường tắt khác.
              window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF', bubbles: true }));
              void st;
            }}
            className="h-12 w-12 rounded-full border border-[#2E4257] bg-[#101B28]/85 text-sm font-bold text-slate-200 shadow-lg"
            aria-label="Bật tắt camera theo nhân vật"
          >
            F
          </button>
        </div>
      </div>
    </div>
  );
}
