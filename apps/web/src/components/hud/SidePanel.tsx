import { FormEvent, useEffect, useMemo, useState } from 'react';
import { AGENT_ROLE_BY_KEY, AgentStatus, ReactionType, StepStatus } from '@clb/shared';
import { REACTION_EMOJI, STATUS_VISUAL } from '../../config/officeTheme';
import { triggerGuestReaction } from '../../services/guestActions';
import { emitGuestComment, emitGuestJoin } from '../../services/socketClient';
import { useOfficeStore } from '../../stores/officeStore';

type GuestTab = 'interact' | 'pipeline' | 'activity';

const REACTION_BUTTONS: Array<{ type: ReactionType; label: string }> = [
  { type: ReactionType.HEART, label: 'Thả tim' },
  { type: ReactionType.CLAP, label: 'Vỗ tay' },
  { type: ReactionType.COFFEE, label: 'Cà phê' },
  { type: ReactionType.FIRE, label: 'Rực cháy' },
];

const GUEST_STEP_BADGE: Record<StepStatus, { label: string; cls: string }> = {
  [StepStatus.PENDING]: {
    label: 'Chờ',
    cls: 'border-slate-600/50 bg-slate-800/70 text-slate-300',
  },
  [StepStatus.RUNNING]: {
    label: 'Đang làm',
    cls: 'border-sky-400/60 bg-sky-500/20 text-sky-200',
  },
  [StepStatus.AWAITING_HUMAN]: {
    label: 'Chờ duyệt',
    cls: 'border-amber-400/60 bg-amber-500/20 text-amber-200',
  },
  [StepStatus.COMPLETED]: {
    label: 'Xong',
    cls: 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200',
  },
  [StepStatus.REJECTED]: {
    label: 'Chỉnh sửa',
    cls: 'border-rose-400/60 bg-rose-500/20 text-rose-200',
  },
};

export function SidePanel() {
  const sidePanelOpen = useOfficeStore((s) => s.sidePanelOpen);
  const setSidePanelOpen = useOfficeStore((s) => s.setSidePanelOpen);
  const pipelines = useOfficeStore((s) => s.pipelines);
  const activityFeed = useOfficeStore((s) => s.activityFeed);
  const agentIds = useOfficeStore((s) => s.agentIds);
  const agentsById = useOfficeStore((s) => s.agentsById);
  const selectedAgentId = useOfficeStore((s) => s.selectedAgentId);
  const selectAgent = useOfficeStore((s) => s.selectAgent);

  const guestName = useOfficeStore((s) => s.guestName);
  const setGuestName = useOfficeStore((s) => s.setGuestName);
  const guestSession = useOfficeStore((s) => s.guestSession);
  const setGuestSession = useOfficeStore((s) => s.setGuestSession);
  const visitCode = useOfficeStore((s) => s.visitCode);
  const tourActive = useOfficeStore((s) => s.tourActive);
  const setTourActive = useOfficeStore((s) => s.setTourActive);
  const selectedReactionTool = useOfficeStore((s) => s.selectedReactionTool);
  const setSelectedReactionTool = useOfficeStore((s) => s.setSelectedReactionTool);
  const reactionCountsByAgentId = useOfficeStore((s) => s.reactionCountsByAgentId);
  const reactionNotice = useOfficeStore((s) => s.reactionNotice);
  const guestComments = useOfficeStore((s) => s.guestComments);

  const [tab, setTab] = useState<GuestTab>('interact');
  const [nameDraft, setNameDraft] = useState(guestName);
  const [nameFeedback, setNameFeedback] = useState<{
    tone: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [commentInput, setCommentInput] = useState('');
  const [commentSending, setCommentSending] = useState(false);
  const [commentStatus, setCommentStatus] = useState<{
    tone: 'ok' | 'warn' | 'err';
    text: string;
  } | null>(null);

  useEffect(() => {
    setNameDraft(guestName);
  }, [guestName]);

  const selectedAgent = selectedAgentId ? agentsById[selectedAgentId] : undefined;
  const selectedRoleLabel = selectedAgent
    ? AGENT_ROLE_BY_KEY[selectedAgent.role]?.displayName || selectedAgent.role
    : 'Agent';
  const selectedCounts = selectedAgentId ? reactionCountsByAgentId[selectedAgentId] : undefined;

  const metrics = useMemo(() => {
    const runningPipelines = pipelines.filter((p) => p.status === 'RUNNING');
    const primary = runningPipelines[0] || pipelines[0] || null;
    const allSteps = primary ? primary.steps : [];
    const completedCount = allSteps.filter((s) => s.status === StepStatus.COMPLETED).length;
    const totalCount = allSteps.length;
    const pct = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;
    const onlineAgents = agentIds
      .map((id) => agentsById[id])
      .filter((a) => a && a.status !== AgentStatus.OFFLINE).length;

    return { primary, completedCount, totalCount, pct, onlineAgents };
  }, [agentIds, agentsById, pipelines]);

  if (!sidePanelOpen) {
    return (
      <button
        type="button"
        onClick={() => setSidePanelOpen(true)}
        className="absolute right-3 top-3 z-20 shrink-0 rounded-full border border-[#57BFC0]/60 bg-[#1C2E44]/95 px-3.5 py-1.5 text-xs font-bold text-[#A8DCDD] shadow-lg hover:bg-[#57BFC0] hover:text-slate-950"
      >
        🧳 Khách tham quan
      </button>
    );
  }

  const handleSaveGuestName = async (e: FormEvent) => {
    e.preventDefault();
    const clean = nameDraft.trim().replace(/\s+/g, ' ').slice(0, 30);
    if (!clean) {
      setNameFeedback({ tone: 'err', text: '⚠️ Vui lòng nhập tên hiển thị.' });
      return;
    }
    const ack = await emitGuestJoin(clean);
    if (!ack.ok) {
      setNameFeedback({
        tone: 'err',
        text:
          ack.message ||
          (ack.error === 'GUEST_NAME_IMPERSONATION'
            ? '⚠️ Tên này trùng hoặc chứa tên vai trò/thành viên CLB. Vui lòng chọn tên khác.'
            : `⚠️ Không thể đổi tên (${ack.error || 'lỗi kết nối'}).`),
      });
      return;
    }
    const acceptedName = ack.guestName || clean;
    setNameDraft(acceptedName);
    setGuestName(acceptedName);
    if (ack.guestSession) {
      setGuestSession(ack.guestSession);
    }
    setNameFeedback({ tone: 'ok', text: `Đã đặt tên: ${acceptedName}` });
    setTimeout(() => setNameFeedback(null), 2400);
  };

  const handleSendComment = async (e: FormEvent) => {
    e.preventDefault();
    const raw = commentInput.trim();
    if (!raw) {
      setCommentStatus({ tone: 'warn', text: '⚠️ Vui lòng nhập nội dung bình luận.' });
      return;
    }
    setCommentSending(true);
    setCommentStatus(null);
    const res = await emitGuestComment(guestName, raw);
    setCommentSending(false);

    if (!res.ok) {
      if (res.error === 'RATE_LIMITED') {
        setCommentStatus({
          tone: 'err',
          text: '⏳ Bạn gửi bình luận quá nhanh (tối đa 2 lần/giây). Vui lòng thử lại sau.',
        });
      } else {
        setCommentStatus({
          tone: 'err',
          text: `⚠️ Không gửi được bình luận (${res.error || 'lỗi kết nối'}).`,
        });
      }
      return;
    }

    setCommentInput('');
    if (res.filtered) {
      setCommentStatus({
        tone: 'warn',
        text: '⚠️ Bình luận có từ ngữ không phù hợp nên đã được hệ thống lọc thành ***.',
      });
    } else {
      setCommentStatus({ tone: 'ok', text: '✅ Đã gửi bình luận lên bảng chung.' });
      setTimeout(() => setCommentStatus(null), 2200);
    }
  };

  const strokeDashoffset = (276.5 * (1 - metrics.pct / 100)).toFixed(1);

  return (
    <aside
      data-testid="guest-side-panel"
      className="pointer-events-none absolute right-3 top-3 z-20 flex max-h-[calc(100%-24px)] max-md:max-h-[calc(100%-225px)] w-[min(335px,calc(100vw-24px))] md:w-[min(335px,32vw)] min-w-[265px] flex-col gap-2 overflow-hidden"
    >
      {/* Header panel khách */}
      <div className="pointer-events-auto flex items-center justify-between rounded-xl border border-[#57BFC0]/40 bg-[#1C2E44]/95 px-3 py-1.5 shadow-lg backdrop-blur">
        <div
          className="flex items-center gap-1.5 text-xs font-bold text-[#A8DCDD]"
          title={guestSession ? `Phiên khách: ${guestSession}` : undefined}
        >
          <span>🧳 Khách tham quan</span>
          {visitCode && (
            <span className="rounded bg-[#57BFC0]/20 px-1.5 py-0.5 text-[10px] text-[#A8DCDD]">
              {visitCode}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => setSidePanelOpen(false)}
          className="shrink-0 rounded-full border border-[#2E4257] bg-[#17263A] px-2.5 py-0.5 text-[11px] text-slate-200 hover:border-[#57BFC0]"
          aria-label="Thu gọn panel khách"
        >
          Thu gọn
        </button>
      </div>

      {/* Tên hiển thị & Tour tự động */}
      <div className="pointer-events-auto rounded-2xl border border-[#2E4257] bg-[#1C2E44]/95 p-3 shadow-xl backdrop-blur space-y-2">
        <form onSubmit={(e) => void handleSaveGuestName(e)} className="flex items-center gap-1.5">
          <input
            type="text"
            aria-label="Tên hiển thị khách"
            maxLength={30}
            value={nameDraft}
            onChange={(e) => setNameDraft(e.target.value)}
            placeholder="Khách #1234"
            className="min-w-0 flex-1 rounded-lg border border-[#2E4257] bg-[#101B28] px-2.5 py-1 text-xs text-white outline-none focus:border-[#57BFC0]"
          />
          <button
            type="submit"
            className="shrink-0 rounded-lg border border-[#57BFC0]/60 bg-[#57BFC0]/20 px-2.5 py-1 text-[11px] font-bold text-[#A8DCDD] hover:bg-[#57BFC0] hover:text-slate-950"
          >
            Đổi tên
          </button>
        </form>
        {nameFeedback && (
          <div
            data-testid="guest-name-feedback"
            className={`text-[10.5px] ${
              nameFeedback.tone === 'ok' ? 'text-emerald-300' : 'text-rose-300'
            }`}
          >
            {nameFeedback.text}
          </div>
        )}

        <button
          type="button"
          onClick={() => setTourActive(!tourActive)}
          className={`w-full rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors ${
            tourActive
              ? 'border-[#57BFC0] bg-[#57BFC0] text-slate-950'
              : 'border-[#2E4257] bg-[#17263A] text-[#A8DCDD] hover:border-[#57BFC0]'
          }`}
        >
          {tourActive ? '⏹ Đang chạy Tour tự động (kéo chuột để dừng)' : '🎬 Bật Tour tham quan tự động'}
        </button>
      </div>

      {/* Khung Tab chính */}
      <div className="pointer-events-auto flex min-h-0 flex-1 flex-col rounded-2xl border border-[#2E4257] bg-[#1C2E44]/95 p-3 shadow-2xl backdrop-blur">
        <div className="mb-2.5 grid grid-cols-3 gap-1 rounded-xl bg-[#101B28] p-1">
          <button
            type="button"
            onClick={() => setTab('interact')}
            className={`rounded-lg px-1.5 py-1 text-[11px] font-bold ${
              tab === 'interact' ? 'bg-[#57BFC0] text-slate-950' : 'text-slate-300 hover:bg-[#22364A]'
            }`}
          >
            🎭 Tương tác
          </button>
          <button
            type="button"
            onClick={() => setTab('pipeline')}
            className={`rounded-lg px-1.5 py-1 text-[11px] font-bold ${
              tab === 'pipeline' ? 'bg-[#57BFC0] text-slate-950' : 'text-slate-300 hover:bg-[#22364A]'
            }`}
          >
            🔄 Dây chuyền
          </button>
          <button
            type="button"
            onClick={() => setTab('activity')}
            className={`rounded-lg px-1.5 py-1 text-[11px] font-bold ${
              tab === 'activity' ? 'bg-[#57BFC0] text-slate-950' : 'text-slate-300 hover:bg-[#22364A]'
            }`}
          >
            ⚡ Hoạt động
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto pr-0.5 space-y-2.5">
          {tab === 'interact' && (
            <>
              {/* Thả icon cho agent */}
              <div className="rounded-xl border border-[#2E4257] bg-[#17263A] p-2.5 space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-bold text-white">
                    ✨ Thả icon cho <span className="text-[#A8DCDD]">{selectedRoleLabel}</span>
                  </span>
                  <span className="text-[10px] text-slate-400">Tối đa 2/giây</span>
                </div>

                <div className="grid grid-cols-4 gap-1.5">
                  {REACTION_BUTTONS.map((btn) => {
                    const count = selectedCounts ? selectedCounts[btn.type] || 0 : 0;
                    const armed = selectedReactionTool === btn.type;
                    return (
                      <button
                        key={btn.type}
                        type="button"
                        onClick={() => void triggerGuestReaction(btn.type, selectedAgentId)}
                        className={`flex flex-col items-center rounded-xl border py-1.5 text-center transition-transform active:scale-95 ${
                          armed
                            ? 'border-[#57BFC0] bg-[#57BFC0]/25'
                            : 'border-[#2E4257] bg-[#101B28] hover:border-[#57BFC0]'
                        }`}
                        title={`${btn.label} cho ${selectedRoleLabel}`}
                      >
                        <span className="text-base leading-none">{REACTION_EMOJI[btn.type]}</span>
                        <span className="mt-0.5 text-[10px] font-bold text-slate-300">{count}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Chế độ chọn icon trước rồi click agent trên 3D */}
                <div className="flex flex-wrap items-center gap-1 text-[10px] text-slate-400">
                  <span>Hoặc chọn công cụ thả:</span>
                  {REACTION_BUTTONS.map((btn) => {
                    const armed = selectedReactionTool === btn.type;
                    return (
                      <button
                        key={`arm-${btn.type}`}
                        type="button"
                        onClick={() => setSelectedReactionTool(armed ? null : btn.type)}
                        className={`rounded-full border px-1.5 py-0.5 text-[10px] ${
                          armed
                            ? 'border-[#57BFC0] bg-[#57BFC0] text-slate-950 font-bold'
                            : 'border-[#2E4257] bg-[#101B28] text-slate-300'
                        }`}
                      >
                        {REACTION_EMOJI[btn.type]}
                      </button>
                    );
                  })}
                  {selectedReactionTool && (
                    <span className="text-[#A8DCDD]">→ Bấm vào agent trong 3D để thả!</span>
                  )}
                </div>

                {reactionNotice && (
                  <div
                    data-testid="guest-reaction-notice"
                    className="rounded-lg border border-amber-400/50 bg-amber-950/70 px-2 py-1 text-[10.5px] text-amber-200"
                  >
                    {reactionNotice}
                  </div>
                )}
              </div>

              {/* Khung bình luận khách */}
              <div className="rounded-xl border border-[#2E4257] bg-[#17263A] p-2.5 space-y-2">
                <div className="text-[11px] font-bold text-white">💬 Bình luận khách tham quan</div>

                <div
                  data-testid="guest-comment-list"
                  className="flex max-h-[160px] min-h-[90px] flex-col gap-1.5 overflow-y-auto rounded-lg border border-[#2E4257]/70 bg-[#101B28] p-2"
                >
                  {guestComments.length === 0 ? (
                    <div className="my-auto text-center text-[11px] text-slate-400">
                      Chưa có bình luận nào. Hãy gửi lời chào tới văn phòng!
                    </div>
                  ) : (
                    guestComments.map((c) => (
                      <div
                        key={c.id}
                        className="animate-feed-in rounded-lg border border-[#57BFC0]/30 bg-[#1C2E44] px-2 py-1 text-[11px]"
                      >
                        <div className="flex items-center justify-between text-[10px]">
                          <b className="text-[#A8DCDD]">{c.guestName}</b>
                          <span className="text-slate-500">{c.time}</span>
                        </div>
                        <div className="mt-0.5 break-words text-slate-100">{c.content}</div>
                      </div>
                    ))
                  )}
                </div>

                <form onSubmit={(e) => void handleSendComment(e)} className="flex gap-1.5">
                  <input
                    type="text"
                    maxLength={200}
                    value={commentInput}
                    onChange={(e) => setCommentInput(e.target.value)}
                    placeholder="Viết bình luận (tối đa 200 ký tự)..."
                    className="min-w-0 flex-1 rounded-lg border border-[#2E4257] bg-[#101B28] px-2.5 py-1.5 text-xs text-white outline-none focus:border-[#57BFC0]"
                  />
                  <button
                    type="submit"
                    disabled={commentSending}
                    className="shrink-0 rounded-lg bg-[#57BFC0] px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-[#4FA9AA] disabled:opacity-50"
                  >
                    Gửi
                  </button>
                </form>

                {commentStatus && (
                  <div
                    data-testid="guest-comment-status"
                    className={`rounded-lg border px-2 py-1 text-[10.5px] ${
                      commentStatus.tone === 'ok'
                        ? 'border-emerald-500/50 bg-emerald-950/60 text-emerald-200'
                        : commentStatus.tone === 'warn'
                          ? 'border-amber-500/50 bg-amber-950/60 text-amber-200'
                          : 'border-rose-500/50 bg-rose-950/60 text-rose-200'
                    }`}
                  >
                    {commentStatus.text}
                  </div>
                )}
              </div>
            </>
          )}

          {tab === 'pipeline' && (
            <div data-testid="guest-pipeline-view" className="space-y-2.5">
              {/* Tóm tắt tiến độ */}
              <div className="flex items-center gap-3 rounded-xl border border-[#2E4257] bg-[#17263A] p-2.5">
                <svg width="58" height="58" viewBox="0 0 104 104" className="shrink-0">
                  <circle cx="52" cy="52" r="44" fill="none" stroke="#1a2650" strokeWidth="12" />
                  <circle
                    cx="52"
                    cy="52"
                    r="44"
                    fill="none"
                    stroke="#57BFC0"
                    strokeWidth="12"
                    strokeLinecap="round"
                    strokeDasharray="276.5"
                    strokeDashoffset={strokeDashoffset}
                    transform="rotate(-90 52 52)"
                    style={{ transition: 'stroke-dashoffset 0.4s ease' }}
                  />
                  <text x="52" y="59" textAnchor="middle" fill="#F4F1E8" fontSize="22" fontWeight="800">
                    {metrics.pct}%
                  </text>
                </svg>
                <div className="min-w-0 text-xs text-slate-300">
                  <div className="truncate font-bold text-white">
                    {metrics.primary ? metrics.primary.title : 'Chưa có dây chuyền'}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Hoàn tất: <b className="text-slate-100">{metrics.completedCount}/{metrics.totalCount}</b> bước
                  </div>
                  <div className="text-[10.5px] text-emerald-300">
                    {metrics.onlineAgents}/11 agent đang trực
                  </div>
                </div>
              </div>

              {/* Bảng dây chuyền bản rút gọn khách: CHỈ tiêu đề bước + trạng thái + vai trò, KHÔNG lộ input/output/rejectReason */}
              {pipelines.map((p) => (
                <div
                  key={p.id}
                  className="space-y-1.5 rounded-xl border border-[#2E4257] bg-[#17263A] p-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-bold text-white">{p.title}</span>
                    <span className="shrink-0 rounded-full bg-sky-500/20 px-2 py-0.5 text-[10px] font-bold text-sky-300">
                      {p.status}
                    </span>
                  </div>
                  {p.steps.map((step) => {
                    const badge = GUEST_STEP_BADGE[step.status] || GUEST_STEP_BADGE[StepStatus.PENDING];
                    const assignee = step.assignedAgent || agentsById[step.assignedAgentId];
                    const assigneeLabel = assignee
                      ? AGENT_ROLE_BY_KEY[assignee.role]?.displayName || assignee.role
                      : 'Chưa gán';
                    const isActive =
                      p.status === 'RUNNING' &&
                      (step.status === StepStatus.RUNNING || step.status === StepStatus.AWAITING_HUMAN);
                    return (
                      <div
                        key={step.id}
                        className={`rounded-lg border px-2 py-1 text-[11px] ${
                          isActive
                            ? 'border-sky-400/70 bg-sky-950/45'
                            : 'border-[#2E4257]/70 bg-[#101B28]/80'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-semibold text-slate-100">
                            {isActive ? '▶ ' : ''}
                            {step.stepOrder}. {step.title}
                          </span>
                          <span className={`shrink-0 rounded-full border px-1.5 py-0.5 text-[9px] font-bold ${badge.cls}`}>
                            {badge.label}
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-400">Phụ trách: {assigneeLabel}</div>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          )}

          {tab === 'activity' && (
            <div className="space-y-2.5">
              <div>
                <div className="mb-1.5 text-[11px] font-bold text-white">⚡ Hoạt động đang diễn ra</div>
                <div className="flex max-h-[165px] flex-col gap-1.5 overflow-y-auto pr-0.5">
                  {activityFeed.slice(0, 10).map((ev) => (
                    <div
                      key={ev.id}
                      className="animate-feed-in rounded-xl border border-[#2E4257] bg-[#17263A] px-2.5 py-1.5 text-[11px] text-slate-200"
                    >
                      <span className="mr-1.5 font-bold text-[#57BFC0]">{ev.time}</span>
                      <b className="text-white">{ev.actor}</b>{' '}
                      <span className="text-slate-300">{ev.text}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-1.5 text-[11px] font-bold text-white">👥 11 Agent CLB</div>
                <div className="grid max-h-[190px] grid-cols-1 gap-1 overflow-y-auto pr-0.5">
                  {agentIds.map((id) => {
                    const ag = agentsById[id];
                    if (!ag) return null;
                    const roleMeta = AGENT_ROLE_BY_KEY[ag.role];
                    const st = STATUS_VISUAL[ag.status] || STATUS_VISUAL[AgentStatus.OFFLINE];
                    const selected = selectedAgentId === ag.id;
                    const counts = reactionCountsByAgentId[ag.id];
                    const total = counts ? Object.values(counts).reduce((a, b) => a + b, 0) : 0;
                    return (
                      <button
                        key={ag.id}
                        type="button"
                        onClick={() => selectAgent(ag.id, true)}
                        className={`flex items-center justify-between rounded-lg border px-2.5 py-1 text-left text-xs transition-colors ${
                          selected
                            ? 'border-[#E5B95F] bg-[#1C3450]'
                            : 'border-transparent bg-[#17263A] hover:border-[#2E4257]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-slate-100">
                            {roleMeta.displayName}
                          </div>
                          <div className="truncate text-[10px] text-slate-400">{ag.realUserName}</div>
                        </div>
                        <div className="ml-2 flex items-center gap-1.5 shrink-0">
                          {total > 0 && (
                            <span className="rounded-full bg-[#57BFC0]/20 px-1.5 py-0.5 text-[9.5px] font-bold text-[#A8DCDD]">
                              ✨ {total}
                            </span>
                          )}
                          <span
                            className="h-2.5 w-2.5 rounded-full"
                            title={st.label}
                            style={{
                              backgroundColor: st.dotColor,
                              boxShadow: `0 0 6px ${st.glowColor}`,
                            }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
