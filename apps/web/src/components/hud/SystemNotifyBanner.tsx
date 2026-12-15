import { useOfficeStore } from '../../stores/officeStore';

export function SystemNotifyBanner() {
  const banner = useOfficeStore((s) => s.systemBanner);
  if (!banner) return null;

  const toneClass =
    banner.kind === 'handoff'
      ? 'border-sky-400/70 bg-sky-950/90 text-sky-100'
      : banner.kind === 'success'
        ? 'border-emerald-400/70 bg-emerald-950/90 text-emerald-100'
        : banner.kind === 'warn'
          ? 'border-amber-400/70 bg-amber-950/90 text-amber-100'
          : 'border-[#57BFC0]/70 bg-[#17263A]/95 text-slate-100';

  return (
    <div className="pointer-events-none absolute inset-x-3 top-3 z-30 flex justify-center">
      <div
        key={banner.id}
        className={`animate-feed-in flex max-w-[min(520px,100%)] items-center gap-2 rounded-2xl border px-4 py-2 text-center text-xs font-semibold shadow-2xl backdrop-blur ${toneClass}`}
      >
        <span>{banner.text}</span>
      </div>
    </div>
  );
}
