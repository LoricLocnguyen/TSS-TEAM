import { useEffect, useState } from 'react';
import { CAFE_JUKEBOX_TRACKS, CAFE_ITEMS, cafeItemDef } from '@clb/shared';
import { useCafeStore } from '../../stores/cafeStore';
import { useOfficeStore } from '../../stores/officeStore';
import { CafePhotoCapture } from './CafePhotoCapture';
import { emitCafeJukebox, sendLocalPosition } from '../../services/socketClient';
import { playerRuntime } from '../../stores/localPlayerStore';

/**
 * Menu gọi món ở quầy + jukebox + photo booth (Phần 6.2).
 * Đóng bằng Esc, bấm ra ngoài (nút đóng) hoặc đi xa điểm tương tác.
 * Guest không mở được vì các nút này chỉ hiện khi đã đăng nhập.
 */
export function CafeMenu() {
  const authed = useOfficeStore((s) => Boolean(s.auth));
  const menuOpen = useCafeStore((s) => s.menuOpen);
  const jukeboxOpen = useCafeStore((s) => s.jukeboxOpen);
  const photoOpen = useCafeStore((s) => s.photoOpen);
  const heldItem = useCafeStore((s) => s.heldItem);
  const jukebox = useOfficeStore((s) => s.jukebox);

  // Bấm ra ngoài bất kỳ popup cafe nào cũng đóng (kể cả khi đang ở trong vùng tương tác).
  useEffect(() => {
    if (!authed) return;
    const anyOpen = menuOpen || jukeboxOpen || photoOpen;
    if (!anyOpen) return;
    const onPointer = (e: PointerEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && t.closest('[data-testid="cafe-menu"],[data-testid="cafe-jukebox-panel"],[data-testid="cafe-photo-panel"],[data-testid="cafe-put-down"]')) return;
      useCafeStore.getState().closePopups();
    };
    document.addEventListener('pointerdown', onPointer, true);
    return () => document.removeEventListener('pointerdown', onPointer, true);
  }, [authed, menuOpen, jukeboxOpen, photoOpen]);

  // Guest chỉ xem trạng thái bài đang phát (không đổi bài, không mở menu).
  if (!authed) {
    const title = jukebox.trackId
      ? CAFE_JUKEBOX_TRACKS.find((t) => t.id === jukebox.trackId)?.title ?? jukebox.trackId
      : null;
    if (!jukebox.playing || !title) return null;
    return (
      <div
        data-testid="cafe-jukebox-now-guest"
        className="pointer-events-none absolute bottom-36 left-1/2 z-[40] -translate-x-1/2 rounded-full border border-[#2E4257] bg-[#101B28]/90 px-3 py-1 text-[11px] font-semibold text-[#A8DCDD]"
      >
        🎵 Đang phát: {title} · chỉ thành viên mới đổi bài được
      </div>
    );
  }

  const held = cafeItemDef(heldItem);

  return (
    <>
      {held && (
        <button
          type="button"
          data-testid="cafe-put-down"
          onClick={() => useCafeStore.getState().putDownItem()}
          className="pointer-events-auto absolute bottom-40 right-3 z-[43] rounded-full border border-[#57BFC0]/60 bg-[#101B28]/92 px-3 py-1.5 text-xs font-semibold text-[#A8DCDD] shadow-lg max-md:bottom-60"
          title="Đặt món xuống"
        >
          {held.icon} {held.heldLabel} · Đặt xuống
        </button>
      )}

      {menuOpen && (
        <div
          data-testid="cafe-menu"
          className="pointer-events-auto absolute bottom-44 left-1/2 z-[44] w-[min(340px,calc(100vw-24px))] -translate-x-1/2 rounded-2xl border border-[#2E4257] bg-[#101B28]/95 p-3 shadow-2xl"
        >
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-bold text-slate-100">☕ Menu cafe</span>
            <button
              type="button"
              onClick={() => useCafeStore.getState().setMenuOpen(false)}
              aria-label="Đóng menu"
              className="rounded-md px-1.5 py-0.5 text-slate-400 hover:text-slate-100"
            >
              ✕
            </button>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {CAFE_ITEMS.map((item) => (
              <button
                key={item.type}
                type="button"
                data-cafe-item={item.type}
                onClick={() => useCafeStore.getState().chooseItem(item.type)}
                className={`flex items-center gap-2 rounded-xl border px-2 py-2 text-left text-xs font-semibold ${
                  heldItem === item.type
                    ? 'border-[#57BFC0] bg-[#57BFC0]/20 text-white'
                    : 'border-[#2E4257] bg-[#17263A] text-slate-100 hover:border-[#57BFC0]'
                }`}
              >
                <span className="text-base">{item.icon}</span>
                {item.label}
              </button>
            ))}
          </div>
          {held && (
            <button
              type="button"
              onClick={() => useCafeStore.getState().putDownItem()}
              className="mt-2 w-full rounded-xl border border-amber-400/50 bg-amber-950/60 px-2 py-1.5 text-xs font-semibold text-amber-100 hover:bg-amber-950"
            >
              Đặt {held.label.toLowerCase()} xuống
            </button>
          )}
          <div className="mt-1.5 text-center text-[10px] text-slate-400">Esc hoặc đi xa quầy để đóng menu</div>
        </div>
      )}

      {jukeboxOpen && (
        <CafeJukeboxPanel
          trackId={jukebox.trackId}
          playing={jukebox.playing}
          onClose={() => useCafeStore.getState().setJukeboxOpen(false)}
        />
      )}

      {photoOpen && (
        <div
          data-testid="cafe-photo-panel"
          className="pointer-events-auto absolute bottom-44 left-1/2 z-[44] w-[min(320px,calc(100vw-24px))] -translate-x-1/2 rounded-2xl border border-[#2E4257] bg-[#101B28]/95 p-3 shadow-2xl"
        >
          <div className="mb-1 flex items-center justify-between">
            <span className="text-xs font-bold text-slate-100">📸 Photo booth CLB</span>
            <button
              type="button"
              onClick={() => useCafeStore.getState().setPhotoOpen(false)}
              aria-label="Đóng góc chụp"
              className="rounded-md px-1.5 py-0.5 text-slate-400 hover:text-slate-100"
            >
              ✕
            </button>
          </div>
          <div className="text-[11px] leading-snug text-slate-300">
            Đứng trong khung CLB, bấm Chụp ảnh để tải ảnh khung hình hiện tại kèm viền và ngày giờ.
          </div>
          <CafePhotoCapture />
        </div>
      )}
    </>
  );
}

function CafeJukeboxPanel({
  trackId,
  playing,
  onClose,
}: {
  trackId: string | null;
  playing: boolean;
  onClose: () => void;
}) {
  const [muted, setMuted] = useState(() => {
    try { return sessionStorage.getItem('clb_cafe_jukebox_muted') !== '0'; } catch { return true; }
  });

  useEffect(() => {
    const onMute = (e: Event) => setMuted(Boolean((e as CustomEvent<boolean>).detail));
    window.addEventListener('clb-jukebox-mute', onMute);
    return () => window.removeEventListener('clb-jukebox-mute', onMute);
  }, []);

  const syncPosition = () => {
    // Gửi vị trí hiện tại lên server trước khi đổi bài để server kiểm khoảng cách đúng chỗ đứng.
    // (PlayerController chỉ gửi vị trí khi đang đi; đứng yên bấm nút sẽ không tự gửi.)
    sendLocalPosition({ x: playerRuntime.x, y: 0, z: playerRuntime.z, rotationY: playerRuntime.heading }, true);
  };
  const choose = async (id: string) => { syncPosition(); await new Promise((r) => setTimeout(r, 120)); await emitCafeJukebox(id, true); };
  const stop = async () => { syncPosition(); await new Promise((r) => setTimeout(r, 120)); await emitCafeJukebox(null, false); };
  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    try { sessionStorage.setItem('clb_cafe_jukebox_muted', next ? '1' : '0'); } catch { /* bỏ qua */ }
    window.dispatchEvent(new CustomEvent('clb-jukebox-mute', { detail: next }));
  };

  const trackTitle = (id: string) => CAFE_JUKEBOX_TRACKS.find((t) => t.id === id)?.title || id;

  return (
    <div
      data-testid="cafe-jukebox-panel"
      className="pointer-events-auto absolute bottom-44 left-1/2 z-[44] w-[min(340px,calc(100vw-24px))] -translate-x-1/2 rounded-2xl border border-[#2E4257] bg-[#101B28]/95 p-3 shadow-2xl"
    >
      <div className="mb-1 flex items-center justify-between">
        <span className="text-xs font-bold text-slate-100">🎵 Máy nhạc cafe</span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng máy nhạc"
          className="rounded-md px-1.5 py-0.5 text-slate-400 hover:text-slate-100"
        >
          ✕
        </button>
      </div>
      <div className="mb-2 text-[11px] text-slate-300" data-testid="cafe-jukebox-now">
        {playing && trackId ? `Đang phát: ${trackTitle(trackId)}` : 'Máy nhạc đang tắt'}
      </div>
      <div className="space-y-1.5">
        {CAFE_JUKEBOX_TRACKS.map((track) => (
          <button
            key={track.id}
            type="button"
            data-jukebox-track={track.id}
            onClick={() => void choose(track.id)}
            className={`w-full rounded-xl border px-2 py-1.5 text-left text-[11px] font-semibold ${
              trackId === track.id && playing
                ? 'border-[#57BFC0] bg-[#57BFC0]/20 text-white'
                : 'border-[#2E4257] bg-[#17263A] text-slate-100 hover:border-[#57BFC0]'
            }`}
          >
            ▶ {track.title}
            <span className="block text-[9px] font-normal text-slate-400">WebAudio tự sinh, không file nhạc</span>
          </button>
        ))}
      </div>
      <div className="mt-2 flex gap-1.5">
        <button
          type="button"
          onClick={() => void stop()}
          className="flex-1 rounded-xl border border-[#2E4257] bg-[#17263A] px-2 py-1.5 text-[11px] font-semibold text-slate-100 hover:border-[#57BFC0]"
        >
          ⏹ Tắt nhạc
        </button>
        <button
          type="button"
          data-testid="cafe-jukebox-mute"
          onClick={toggleMute}
                          className="flex-1 rounded-xl border border-[#2E4257] bg-[#17263A] px-2 py-1.5 text-[11px] font-semibold text-slate-100 hover:border-[#57BFC0]"
              >
              {muted ? '🔇 Bật tiếng cafe' : '🔊 Tắt tiếng cafe'}
        </button>
      </div>
      <div className="mt-1.5 text-center text-[10px] text-slate-400">Âm thanh chỉ phát khi bạn tự bật tiếng</div>
    </div>
  );
}
