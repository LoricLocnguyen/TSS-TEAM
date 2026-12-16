import { useEffect, useMemo, useState } from 'react';
import { AGENT_ROLE_BY_KEY, AgentStatus, ReactionType, StepStatus } from '@clb/shared';
import { REACTION_EMOJI, ROLE_VISUAL_STYLES, STATUS_VISUAL } from '../../config/officeTheme';
import { cafeItemLabel, cafePoseLabel, zoneForPosition } from '../../config/zones';
import { triggerGuestReaction } from '../../services/guestActions';
import { fetchAgentSummary, listHarnessRuns } from '../../services/harnessApi';
import { useOfficeStore } from '../../stores/officeStore';

const REACTION_LIST: Array<{ type: ReactionType; label: string }> = [
  { type: ReactionType.HEART, label: 'Thả tim' },
  { type: ReactionType.CLAP, label: 'Vỗ tay' },
  { type: ReactionType.COFFEE, label: 'Cà phê' },
  { type: ReactionType.FIRE, label: 'Rực cháy' },
];

function statusBadgeClass(status: string): string {
  switch (status) {
    case 'WAITING_APPROVAL':
    case 'WAITING_INPUT':
      return 'border-amber-400/50 bg-amber-950/60 text-amber-100';
    case 'RUNNING':
    case 'QUEUED':
    case 'VERIFYING':
      return 'border-sky-400/50 bg-sky-950/60 text-sky-100';
    case 'FAILED':
    case 'INTERRUPTED':
    case 'BLOCKED':
      return 'border-rose-400/50 bg-rose-950/60 text-rose-100';
    case 'SUCCEEDED':
      return 'border-emerald-400/50 bg-emerald-950/60 text-emerald-100';
    default:
      return 'border-slate-500/50 bg-slate-900/60 text-slate-200';
  }
}

export function SelectedAgentCard() {
  const selectedAgentId = useOfficeStore((s) => s.selectedAgentId);
  const agentsById = useOfficeStore((s) => s.agentsById);
  const pipelines = useOfficeStore((s) => s.pipelines);
  const auth = useOfficeStore((s) => s.auth);
  const connectionStatus = useOfficeStore((s) => s.connectionStatus);
  const harness = useOfficeStore((s) => (s.selectedAgentId ? s.harnessStatusByAgentId[s.selectedAgentId] : undefined));
  const reactionCounts = useOfficeStore((s) =>
    s.selectedAgentId ? s.reactionCountsByAgentId[s.selectedAgentId] : undefined,
  );
  const reactionNotice = useOfficeStore((s) => s.reactionNotice);

  const [myRuns, setMyRuns] = useState<any[]>([]);
  const [directorSummary, setDirectorSummary] = useState<any | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const agent = selectedAgentId ? agentsById[selectedAgentId] : undefined;
  const authRole = String(auth?.role || '');
  const isDirector = authRole === 'DIRECTOR';
  const isMember = Boolean(auth?.token);
  const isOwnAgent = Boolean(auth && agent && auth.agentId === agent.id);

  const activeStep = useMemo(() => {
    if (!agent || !auth) return null;
    for (const p of pipelines) {
      if (p.status !== 'RUNNING') continue;
      const found = p.steps.find(
        (s) =>
          s.assignedAgentId === agent.id &&
          (s.status === StepStatus.RUNNING || s.status === StepStatus.AWAITING_HUMAN),
      );
      if (found) return { pipelineTitle: p.title, step: found };
    }
    return null;
  }, [agent, pipelines, auth]);

  // Member: chỉ tải run của agent mình. Director: tải tóm tắt cho agent đang chọn.
  useEffect(() => {
    let cancelled = false;
    setDetailError(null);
    setMyRuns([]);
    setDirectorSummary(null);
    if (!agent || !auth?.token) return;
    const token = auth.token;
    if (isDirector) {
      setDetailLoading(true);
      fetchAgentSummary(token, agent.id)
        .then((data) => {
          if (!cancelled) setDirectorSummary(data);
        })
        .catch((e: Error) => {
          if (!cancelled) setDetailError(e.message || 'Không tải được tóm tắt Harness');
        })
        .finally(() => {
          if (!cancelled) setDetailLoading(false);
        });
    } else if (isMember && isOwnAgent) {
      setDetailLoading(true);
      listHarnessRuns(token, { agentId: agent.id, limit: 5 })
        .then((rows) => {
          if (!cancelled) setMyRuns(rows || []);
        })
        .catch((e: Error) => {
          if (!cancelled) setDetailError(e.message || 'Không tải được run của bạn');
        })
        .finally(() => {
          if (!cancelled) setDetailLoading(false);
        });
    }
    return () => {
      cancelled = true;
    };
  }, [agent?.id, auth?.token, isDirector, isMember, isOwnAgent]);

  if (!agent) return null;

  const roleMeta = AGENT_ROLE_BY_KEY[agent.role];
  const roleStyle = ROLE_VISUAL_STYLES[agent.role];
  const statusStyle = STATUS_VISUAL[agent.status] || STATUS_VISUAL[AgentStatus.OFFLINE];
  const totalReactions = reactionCounts
    ? Object.values(reactionCounts).reduce((sum, n) => sum + n, 0)
    : 0;
  const harnessLabel = harness?.label || 'Rảnh';
  const harnessState = harness?.state || 'IDLE';
  const showInternalOffice = Boolean(auth); // guest chỉ thấy vai trò + trạng thái công khai

  const openAdminHarness = () => {
    const st = useOfficeStore.getState();
    st.setSidePanelOpen(true);
    st.setActiveMemberTab('admin');
    st.setAdminSection('harness');
  };

  return (
    <div
      data-testid="selected-agent-card"
      className={`pointer-events-auto absolute left-3 z-20 w-[min(320px,calc(100%-24px))] max-h-[min(72vh,620px)] overflow-y-auto rounded-2xl border border-[#2E4257] bg-[#17263A]/95 p-3 shadow-2xl backdrop-blur ${
        auth ? 'hidden md:block md:bottom-3.5' : 'bottom-3.5'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="break-words text-sm font-bold text-white" style={{ color: roleStyle.accentHex }}>
            {roleMeta.displayName}
          </h3>
          {showInternalOffice ? (
            <div className="break-words text-[11px] font-medium text-slate-300">{agent.realUserName}</div>
          ) : (
            <div className="text-[10.5px] text-slate-400">Khách tham quan · chỉ xem thông tin công khai</div>
          )}
        </div>
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#2E4257] bg-[#1C2E44] px-2 py-0.5 text-[10.5px] font-semibold text-slate-200">
          <span
            className="h-2 w-2 rounded-full"
            style={{
              backgroundColor: statusStyle.dotColor,
              boxShadow: `0 0 7px ${statusStyle.glowColor}`,
            }}
          />
          {statusStyle.label}
        </span>
      </div>

      {/* Trạng thái Harness thật (công khai cho mọi vai trò, không lộ nội dung) */}
      <div
        data-testid="selected-agent-harness-state"
        data-state={harnessState}
        className={`mt-2 flex flex-wrap items-center justify-between gap-1 rounded-lg border px-2 py-1.5 text-[11px] ${statusBadgeClass(harnessState)}`}
      >
        <span className="font-bold">🧠 Harness: {harnessLabel}</span>
        {connectionStatus === 'disconnected' && (
          <span className="text-[10px] font-semibold text-amber-200">⚠️ Mất kết nối — trạng thái có thể cũ</span>
        )}
      </div>

      <div className="mt-2 space-y-1 text-[11px] text-slate-400">
        <div>
          Bàn số: <b className="text-slate-100">#{agent.deskIndex}</b> · Khu:{' '}
          <b className="text-slate-100">{roleStyle.zoneLabel}</b>
        </div>
        {showInternalOffice && (
          <div data-testid="selected-agent-zone">
            Đang ở: <b className="text-slate-100">{zoneForPosition(agent.position).label}</b>
          </div>
        )}
        {showInternalOffice && cafePoseLabel(agent.cafePose) && (
          <div data-testid="selected-agent-cafe" className="text-[#E5B95F]">
            ☕ <b className="text-[#F4E6C2]">{cafePoseLabel(agent.cafePose)}</b>
          </div>
        )}
        {showInternalOffice && cafeItemLabel(agent.cafeItem) && (
          <div data-testid="selected-agent-cafe-item" className="text-[#A8DCDD]">
            🧋 <b>{cafeItemLabel(agent.cafeItem)}</b>
          </div>
        )}
        {showInternalOffice && (
          <div className="line-clamp-2">
            Trạng thái việc: <b className="text-slate-100">{agent.currentAction}</b>
          </div>
        )}
        {!auth && (
          <div className="rounded-lg border border-[#2E4257] bg-[#101B28]/60 px-2 py-1.5 text-[10.5px] text-slate-400">
            Đăng nhập bằng mã thành viên để xem công việc và đề xuất của agent.
          </div>
        )}
        {showInternalOffice && activeStep && (
          <div className="mt-1.5 rounded-lg border border-sky-500/30 bg-sky-950/40 px-2 py-1 text-[10.5px] text-sky-200">
            📋 Bước {activeStep.step.stepOrder}: <b>{activeStep.step.title}</b>
            <div className="truncate text-[10px] text-sky-300/80">{activeStep.pipelineTitle}</div>
          </div>
        )}
      </div>

      {/* Member: run của agent mình */}
      {isMember && !isDirector && isOwnAgent && (
        <div className="mt-2 rounded-lg border border-[#2E4257] bg-[#101B28]/60 p-2" data-testid="selected-agent-my-runs">
          <div className="mb-1 text-[10.5px] font-bold text-slate-200">Run gần đây của bạn</div>
          {detailLoading && <div className="text-[10px] text-slate-400">Đang tải…</div>}
          {!detailLoading && detailError && <div className="text-[10px] text-rose-300">{detailError}</div>}
          {!detailLoading && !detailError && myRuns.length === 0 && (
            <div className="text-[10px] text-slate-400">Chưa có run nào.</div>
          )}
          <div className="space-y-1">
            {myRuns.slice(0, 4).map((run) => (
              <div key={run.id} className="flex flex-wrap items-center justify-between gap-1 text-[10px]">
                <span className="truncate text-slate-300">{run.skillKey || 'run'}</span>
                <span className={`rounded border px-1.5 py-0.5 text-[9.5px] ${statusBadgeClass(run.status)}`}>
                  {run.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
      {isMember && !isDirector && !isOwnAgent && (
        <div className="mt-2 rounded-lg border border-[#2E4257] bg-[#101B28]/60 px-2 py-1.5 text-[10.5px] text-slate-400">
          Chỉ thành viên phụ trách agent này mới xem được run chi tiết.
        </div>
      )}

      {/* Director: run hiện tại, hàng đợi duyệt liên quan, chi phí hôm nay, nút mở Admin Harness */}
      {isDirector && (
        <div className="mt-2 space-y-1.5 rounded-lg border border-[#2E4257] bg-[#101B28]/60 p-2" data-testid="selected-agent-director-summary">
          {detailLoading && <div className="text-[10px] text-slate-400">Đang tải tóm tắt Harness…</div>}
          {!detailLoading && detailError && <div className="text-[10px] text-rose-300">{detailError}</div>}
          {!detailLoading && directorSummary && (
            <>
              <div className="text-[10.5px] text-slate-300">
                Run hiện tại:{' '}
                {directorSummary.currentRun ? (
                  <span className={`rounded border px-1.5 py-0.5 text-[9.5px] ${statusBadgeClass(directorSummary.currentRun.status)}`}>
                    {directorSummary.currentRun.status}
                  </span>
                ) : (
                  <span className="text-slate-500">Chưa có</span>
                )}
              </div>
              <div className="text-[10.5px] text-slate-300">
                Chờ duyệt liên quan: <b className="text-amber-200">{directorSummary.pendingChangeSets?.length || 0}</b>
              </div>
              <div className="text-[10.5px] text-slate-300">
                Chi phí hôm nay: <b className="text-slate-100">${Number(directorSummary.today?.costUsd || 0).toFixed(4)}</b>
                {directorSummary.today?.estimated && (
                  <span className="ml-1 rounded bg-amber-900/60 px-1 text-[9px] text-amber-200">ước tính</span>
                )}
                <span className="ml-1 text-slate-400">· {directorSummary.today?.tokens || 0} token</span>
              </div>
            </>
          )}
          <button
            type="button"
            onClick={openAdminHarness}
            data-testid="open-admin-harness"
            className="mt-1 w-full rounded-lg border border-[#57BFC0]/60 bg-[#57BFC0]/15 px-2 py-1.5 text-[10.5px] font-bold text-[#A8DCDD] hover:bg-[#57BFC0]/25"
          >
            ⚙️ Mở Admin Harness
          </button>
        </div>
      )}

      {/* Đếm tổng icon & thả nhanh cho agent đang chọn */}
      <div className="mt-2.5 border-t border-[#2E4257]/70 pt-2">
        <div className="mb-1.5 flex items-center justify-between text-[10.5px] text-slate-300">
          <span>Cổ vũ {roleMeta.displayName}</span>
          <span className="font-bold text-[#A8DCDD]" data-testid="agent-total-reactions">
            Tổng: {totalReactions} icon
          </span>
        </div>
        <div className="grid grid-cols-4 gap-1">
          {REACTION_LIST.map((item) => {
            const count = reactionCounts ? reactionCounts[item.type] || 0 : 0;
            return (
              <button
                key={item.type}
                type="button"
                title={`${item.label} cho ${roleMeta.displayName}`}
                onClick={() => void triggerGuestReaction(item.type, agent.id)}
                className="flex items-center justify-center gap-1 rounded-lg border border-[#2E4257] bg-[#1C2E44] px-1.5 py-1 text-[11px] font-semibold text-slate-100 transition-transform hover:border-[#57BFC0] active:scale-95"
              >
                <span>{REACTION_EMOJI[item.type]}</span>
                <span className="text-[10px] text-slate-300">{count}</span>
              </button>
            );
          })}
        </div>
        {reactionNotice && (
          <div className="mt-1.5 rounded-lg border border-amber-400/50 bg-amber-950/60 px-2 py-1 text-[10px] text-amber-200">
            {reactionNotice}
          </div>
        )}
      </div>
    </div>
  );
}
