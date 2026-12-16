import { useEffect, useMemo, useRef } from 'react';
import { MASCOT_AVATAR_URL, MASCOT_DISPLAY_NAME, MASCOT_SUBTITLE } from '../../config/mascot';
import { MASCOT_FAQS, mascotFaqAnswer, MascotRole } from '../../config/mascotFaq';
import {
  MASCOT_TOUR_STEPS,
  markMascotTourSeen,
} from '../../config/mascotGuide';
import { AgentRole } from '@clb/shared';
import { useMascotStore } from '../../stores/mascotStore';
import { useOfficeStore } from '../../stores/officeStore';
import { prefersReducedMotion } from '../scene/CameraRig';

/**
 * Hộp thoại hướng dẫn của mascot Cáo TSS (Vòng 2).
 *
 * - Avatar + tên + nhãn phụ theo config duy nhất.
 * - Chế độ tour: từng bước có nút Quay lại / Tiếp tục / Bỏ qua tour / Đóng.
 *   Camera bay theo bước do CameraRig xử lý khi đọc mascotStore.
 * - Chế độ thoại nhanh: mở bằng E/click khi lại gần, có nút "Xem tour đầy đủ".
 * - FAQ: 6 nút hỏi sẵn, câu trả lời đổi theo quyền guest/thành viên/Giám đốc.
 * - Đóng bằng Esc, nút Đóng hoặc bấm ra ngoài. WASD bị chặn qua thuộc tính
 *   role="dialog" trên khung thoại (useMovementInput đã lọc dialog/modal).
 */

function roleOf(authRole: unknown): MascotRole {
  // auth.role có thể tới dưới dạng enum (AgentRole.DIRECTOR) hoặc chuỗi thô
  // 'DIRECTOR' từ session đã lưu; so sánh phải chịu được cả hai.
  if (!authRole) return 'guest';
  return String(authRole) === AgentRole.DIRECTOR ? 'director' : 'member';
}

export function MascotGuideButton() {
  const dialogOpen = useMascotStore((s) => s.dialogOpen);
  const startGuidedTour = useMascotStore((s) => s.startGuidedTour);
  if (dialogOpen) return null;
  return (
    <button
      type="button"
      onClick={startGuidedTour}
      className="pointer-events-auto absolute bottom-3 left-3 z-30 rounded-full border border-[#F06FC2]/70 bg-[#101B28]/90 px-3.5 py-2 text-xs font-bold text-pink-100 shadow-xl backdrop-blur transition-colors hover:bg-[#F06FC2] hover:text-[#101B28] md:bottom-4 md:left-[600px]"
      aria-label="Hướng dẫn"
    >
      🦊 Hướng dẫn
    </button>
  );
}

export function MascotDialog() {
  const dialogOpen = useMascotStore((s) => s.dialogOpen);
  const mode = useMascotStore((s) => s.mode);
  const tourIndex = useMascotStore((s) => s.tourIndex);
  const faqId = useMascotStore((s) => s.faqId);
  const setFaqId = useMascotStore((s) => s.setFaqId);
  const setTourIndex = useMascotStore((s) => s.setTourIndex);
  const startGuidedTour = useMascotStore((s) => s.startGuidedTour);
  const closeDialog = useMascotStore((s) => s.closeDialog);
  const auth = useOfficeStore((s) => s.auth);
  const agentsById = useOfficeStore((s) => s.agentsById);
  // Session nào chỉ giữ token + agentId (thiếu role) vẫn phải nhận đúng vai:
  // lấy role từ nhân vật đã đăng nhập trong danh sách agent.
  const authRole = auth?.role ?? (auth?.agentId ? agentsById[auth.agentId]?.role ?? null : null);

  const panelRef = useRef<HTMLDivElement>(null);
  const role = roleOf(authRole);
  const step = MASCOT_TOUR_STEPS[Math.min(tourIndex, MASCOT_TOUR_STEPS.length - 1)];
  const isTour = mode === 'tour';
  const isLast = tourIndex >= MASCOT_TOUR_STEPS.length - 1;

  const finishTour = () => {
    markMascotTourSeen();
    closeDialog();
    useOfficeStore.getState().setCameraPreset('overview');
  };

  const skipTour = () => {
    markMascotTourSeen();
    closeDialog();
    useOfficeStore.getState().setCameraPreset('overview');
  };

  const next = () => {
    if (isLast) finishTour();
    else setTourIndex(tourIndex + 1);
  };

  const prev = () => {
    if (tourIndex > 0) setTourIndex(tourIndex - 1);
  };

  // Esc đóng thoại/tour. CameraRig trả camera về Toàn cảnh khi tour đóng.
  useEffect(() => {
    if (!dialogOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        markMascotTourSeen();
        closeDialog();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dialogOpen, closeDialog]);

  // Đưa focus vào khung thoại để WASD không làm nhân vật đi (lớp bảo vệ qua sự kiện)
  useEffect(() => {
    if (dialogOpen) panelRef.current?.focus({ preventScroll: true });
  }, [dialogOpen]);

  const faqAnswer = useMemo(
    () => (faqId ? mascotFaqAnswer(faqId, role) : null),
    [faqId, role],
  );

  if (!dialogOpen) return null;

  const title = isTour ? step.title : 'Chào bạn!';
  const body = faqAnswer
    ? faqAnswer
    : isTour
      ? step.text
      : 'Mình là Cáo TSS, hướng dẫn viên của văn phòng CLB AI Agent. Bạn muốn mình dẫn đi một vòng, hay hỏi nhanh vài điều về văn phòng?';

  return (
    <div
      className="absolute inset-0 z-40 flex items-end justify-start p-3 md:items-center md:p-6"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          markMascotTourSeen();
          closeDialog();
        }
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="Hướng dẫn viên Cáo TSS"
        className="pointer-events-auto w-full max-w-md rounded-2xl border border-[#2E4257] bg-[#101B28]/95 shadow-2xl backdrop-blur outline-none"
      >
        {/* Đầu hộp thoại: avatar + tên + nhãn phụ */}
        <div className="flex items-center gap-3 border-b border-[#2E4257] px-4 py-3">
          <img
            src={MASCOT_AVATAR_URL}
            alt=""
            className="h-14 w-14 shrink-0 rounded-full border-2 border-[#F06FC2]/70 bg-[#1C2E44] object-cover"
          />
          <div className="min-w-0 flex-1">
            <div className="text-base font-extrabold text-slate-50">{MASCOT_DISPLAY_NAME}</div>
            <div className="text-xs font-semibold text-pink-300">{MASCOT_SUBTITLE}</div>
          </div>
          <button
            type="button"
            onClick={() => {
              markMascotTourSeen();
              closeDialog();
            }}
            className="shrink-0 rounded-full border border-[#2E4257] bg-[#1C2E44] px-2.5 py-1 text-xs font-semibold text-slate-200 hover:bg-slate-700"
            aria-label="Đóng"
          >
            ✕ Đóng
          </button>
        </div>

        {/* Thân: nội dung bước tour hoặc câu trả lời FAQ */}
        <div className="px-4 py-3">
          <div className="mb-1 text-sm font-bold text-[#57BFC0]">
            {faqAnswer ? MASCOT_FAQS.find((f) => f.id === faqId)?.question : title}
            {isTour && !faqAnswer ? (
              <span className="ml-2 text-[11px] font-semibold text-slate-400">
                Bước {tourIndex + 1}/{MASCOT_TOUR_STEPS.length}
              </span>
            ) : null}
          </div>
          <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-100">{body}</p>

          {/* FAQ: 6 nút hỏi sẵn */}
          <div className="mt-3">
            <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-400">
              Hỏi nhanh Cáo TSS
            </div>
            <div className="flex flex-wrap gap-1.5">
              {MASCOT_FAQS.map((faq) => (
                <button
                  key={faq.id}
                  type="button"
                  onClick={() => setFaqId(faq.id === faqId ? null : faq.id)}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    faq.id === faqId
                      ? 'border-[#F06FC2] bg-[#F06FC2] text-[#101B28]'
                      : 'border-[#2E4257] bg-[#1C2E44] text-slate-200 hover:border-[#F06FC2]'
                  }`}
                >
                  {faq.question}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Chân: điều hướng tour */}
        <div className="flex flex-wrap items-center gap-2 border-t border-[#2E4257] px-4 py-3">
          {isTour ? (
            <>
              <button
                type="button"
                onClick={prev}
                disabled={tourIndex === 0}
                className="rounded-full border border-[#2E4257] bg-[#1C2E44] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-40"
              >
                ← Quay lại
              </button>
              <button
                type="button"
                onClick={next}
                className="rounded-full bg-[#57BFC0] px-3.5 py-1.5 text-xs font-bold text-[#17263A] hover:opacity-90"
              >
                {isLast ? 'Kết thúc tour ✓' : 'Tiếp tục →'}
              </button>
              <button
                type="button"
                onClick={skipTour}
                className="rounded-full border border-[#2E4257] bg-transparent px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-700"
              >
                Bỏ qua tour
              </button>
              <span className="ml-auto hidden text-[10px] text-slate-500 md:block">
                {prefersReducedMotion() ? 'Camera di chuyển chậm (reduced-motion)' : 'Esc để thoát tour'}
              </span>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={startGuidedTour}
                className="rounded-full bg-[#57BFC0] px-3.5 py-1.5 text-xs font-bold text-[#17263A] hover:opacity-90"
              >
                Xem tour đầy đủ →
              </button>
              <button
                type="button"
                onClick={() => {
                  markMascotTourSeen();
                  closeDialog();
                }}
                className="rounded-full border border-[#2E4257] bg-[#1C2E44] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
              >
                Đóng
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
