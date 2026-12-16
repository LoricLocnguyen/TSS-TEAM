import { useLocalPlayerStore } from '../../stores/localPlayerStore';
import { useOfficeStore } from '../../stores/officeStore';

/**
 * Gợi ý phím cho thành viên: "WASD di chuyển · Shift chạy · F theo nhân vật".
 * Đặt ở góc dưới bên trái nên không che panel bên phải; bấm × để ẩn.
 */
export function MoveHint() {
  const auth = useOfficeStore((s) => s.auth);
  const followMode = useLocalPlayerStore((s) => s.followMode);
  const hintDismissed = useLocalPlayerStore((s) => s.hintDismissed);
  const toggleFollow = useLocalPlayerStore((s) => s.toggleFollow);
  const dismissHint = useLocalPlayerStore((s) => s.dismissHint);
  const showHint = useLocalPlayerStore((s) => s.showHint);

  if (!auth) return null;

  if (hintDismissed) {
    return (
      <div className="pointer-events-auto absolute left-3 top-[84px] z-[40] flex items-center gap-1.5">
        <button
          type="button"
          onClick={showHint}
          title="Hiện gợi ý phím"
          className="rounded-lg border border-[#2E4257] bg-[#101B28]/85 px-2 py-1 text-[11px] font-semibold text-slate-300"
        >
          ⌨️
        </button>
        {followMode && (
          <span className="rounded-lg border border-[#57BFC0]/60 bg-[#101B28]/85 px-2 py-1 text-[10px] font-semibold text-[#57BFC0]">
            🎥 Theo nhân vật
          </span>
        )}
      </div>
    );
  }

  return (
    <div className="pointer-events-auto absolute left-3 top-[84px] z-[40] flex max-w-[calc(100%-24px)] flex-wrap items-center gap-1.5 rounded-xl border border-[#2E4257] bg-[#101B28]/92 px-2.5 py-1.5 text-[11px] text-slate-300 shadow-lg">
      <span className="font-semibold text-slate-200">WASD di chuyển</span>
      <span className="text-slate-500">·</span>
      <span>Shift chạy</span>
      <span className="text-slate-500">·</span>
      <span>E ngồi / gọi cà phê (khi gần ghế/quầy)</span>
      <span className="text-slate-500">·</span>
      <span>Q biểu cảm</span>
      <span className="text-slate-500">·</span>
      <button
        type="button"
        onClick={toggleFollow}
        title="Bật/tắt camera bám theo nhân vật (phím F)"
        className={`rounded-md px-1.5 py-0.5 font-semibold transition-colors ${
          followMode
            ? 'bg-[#57BFC0] text-[#17263A]'
            : 'border border-[#2E4257] text-slate-200 hover:bg-[#22364A]'
        }`}
      >
        F theo nhân vật{followMode ? ' ✓' : ''}
      </button>
      <button
        type="button"
        onClick={dismissHint}
        title="Ẩn gợi ý"
        className="ml-0.5 rounded-md px-1 text-slate-400 hover:text-slate-100"
      >
        ✕
      </button>
    </div>
  );
}
