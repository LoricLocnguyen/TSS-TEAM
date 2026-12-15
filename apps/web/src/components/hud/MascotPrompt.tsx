import { useMascotStore } from '../../stores/mascotStore';

/**
 * Gợi ý "E — Trò chuyện với Cáo TSS" khi nhân vật người chơi đứng gần mascot.
 * Chỉ hiện với thành viên đã đăng nhập có nhân vật (guest không có nhân vật tự đi).
 */
export function MascotPrompt() {
  const nearPlayer = useMascotStore((s) => s.nearPlayer);
  const dialogOpen = useMascotStore((s) => s.dialogOpen);
  if (!nearPlayer || dialogOpen) return null;
  return (
    <div className="pointer-events-none absolute bottom-24 left-1/2 z-30 -translate-x-1/2 md:bottom-28">
      <div className="rounded-full border border-[#F06FC2]/70 bg-[#101B28]/90 px-4 py-2 text-xs font-bold text-pink-100 shadow-xl backdrop-blur">
        E — Trò chuyện với Cáo TSS
      </div>
    </div>
  );
}
