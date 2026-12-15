import { useOfficeStore } from '../../stores/officeStore';
import { emitAgentEmote } from '../../services/socketClient';
import type { EmoteType } from '@clb/shared';

const EMOTES: Array<{ type: EmoteType; label: string; icon: string }> = [
  { type: 'WAVE', label: 'Vẫy tay', icon: '👋' },
  { type: 'CLAP', label: 'Vỗ tay', icon: '👏' },
  { type: 'HEART', label: 'Thả tim', icon: '❤️' },
  { type: 'LAUGH', label: 'Cười', icon: '😂' },
  { type: 'HOP', label: 'Nhảy nhẹ', icon: '✨' },
  { type: 'NOD', label: 'Gật đầu', icon: '👍' },
];

/** Vòng chọn nhanh biểu cảm bằng phím Q hoặc nút Emote (Phần 6.1). */
export function EmoteWheel() {
  const authed = useOfficeStore((s) => Boolean(s.auth));
  const open = useOfficeStore((s) => s.emoteWheelOpen);
  const setOpen = useOfficeStore((s) => s.setEmoteWheelOpen);

  if (!authed) return null;

  const choose = async (type: EmoteType) => {
    setOpen(false);
    await emitAgentEmote(type);
  };

  if (!open) {
    return (
      <button
        type="button"
        data-testid="emote-open"
        onClick={() => setOpen(true)}
        className="pointer-events-auto absolute bottom-40 left-3 z-[42] rounded-full border border-[#2E4257] bg-[#101B28]/92 px-3 py-1.5 text-xs font-semibold text-slate-200 shadow-lg max-md:bottom-56"
      >
        😀 Emote (Q)
      </button>
    );
  }

  return (
    <div
      data-testid="emote-wheel"
      className="pointer-events-auto absolute bottom-40 left-3 z-[42] w-[220px] rounded-2xl border border-[#2E4257] bg-[#101B28]/95 p-3 shadow-2xl max-md:bottom-56"
    >
      <div className="mb-2 flex items-center justify-between">
        <span className="text-xs font-bold text-slate-200">Biểu cảm</span>
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Đóng vòng biểu cảm"
          className="rounded-md px-1.5 py-0.5 text-slate-400 hover:text-slate-100"
        >
          ✕
        </button>
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        {EMOTES.map((emote) => (
          <button
            key={emote.type}
            type="button"
            data-emote={emote.type}
            onClick={() => void choose(emote.type)}
            className="flex flex-col items-center gap-0.5 rounded-xl border border-[#2E4257] bg-[#17263A] px-1 py-2 text-slate-200 hover:border-[#57BFC0] hover:bg-[#1C2E44]"
            title={emote.label}
          >
            <span className="text-lg leading-none">{emote.icon}</span>
            <span className="text-[10px] font-semibold">{emote.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
