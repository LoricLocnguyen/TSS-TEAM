import { useCafeStore } from '../../stores/cafeStore';
import { useOfficeStore } from '../../stores/officeStore';

/**
 * Gợi ý phím E + thông báo ngắn trong phòng cafe (Phần 4).
 * Chỉ hiện cho thành viên đã đăng nhập; guest chỉ xem, không tương tác thay người khác.
 */
export function CafePrompt() {
  const authed = useOfficeStore((s) => Boolean(s.auth));
  const prompt = useCafeStore((s) => s.prompt);
  const message = useCafeStore((s) => s.message);
  const zoneToast = useCafeStore((s) => s.zoneToast);

  if (!authed) return null;

  return (
    <>
      <div className="pointer-events-none absolute inset-x-0 bottom-[86px] z-30 flex flex-col items-center gap-1.5 px-3">
        {prompt && (
          <div
            data-testid="cafe-prompt"
            className="rounded-xl border border-[#57BFC0]/60 bg-[#101B28]/92 px-3 py-1.5 text-[12px] font-semibold text-[#A8DCDD] shadow-lg"
          >
            <span className="mr-1 rounded-md bg-[#57BFC0] px-1.5 py-0.5 text-[11px] font-bold text-[#17263A]">
              E
            </span>
            {prompt.text.replace(/^E\s+/, '')}
          </div>
        )}
        {message && (
          <div
            data-testid="cafe-message"
            className="rounded-xl border border-amber-400/50 bg-amber-950/85 px-3 py-1.5 text-[11.5px] font-semibold text-amber-100 shadow-lg"
          >
            {message}
          </div>
        )}
      </div>

      {zoneToast && (
        <div
          data-testid="cafe-toast"
          className="pointer-events-none absolute left-1/2 top-4 z-30 -translate-x-1/2 rounded-xl border border-[#E5B95F]/60 bg-[#17263A]/95 px-3.5 py-1.5 text-[12px] font-bold text-[#F4E6C2] shadow-2xl"
        >
          {zoneToast.text}
        </div>
      )}
    </>
  );
}
