import { useMemo } from 'react';
import { AGENT_ROLE_BY_KEY, AgentStatus, ReactionType, StepStatus } from '@clb/shared';
import { REACTION_EMOJI, ROLE_VISUAL_STYLES, STATUS_VISUAL } from '../../config/officeTheme';
import { cafeItemLabel, cafePoseLabel, zoneForPosition } from '../../config/zones';
import { triggerGuestReaction } from '../../services/guestActions';
import { useOfficeStore } from '../../stores/officeStore';

const REACTION_LIST: Array<{ type: ReactionType; label: string }> = [
  { type: ReactionType.HEART, label: 'Thả tim' },
  { type: ReactionType.CLAP, label: 'Vỗ tay' },
  { type: ReactionType.COFFEE, label: 'Cà phê' },
  { type: ReactionType.FIRE, label: 'Rực cháy' },
];

export function SelectedAgentCard() {
  const selectedAgentId = useOfficeStore((s) => s.selectedAgentId);
  const agentsById = useOfficeStore((s) => s.agentsById);
  const pipelines = useOfficeStore((s) => s.pipelines);
  const auth = useOfficeStore((s) => s.auth);
  const reactionCounts = useOfficeStore((s) =>
    s.selectedAgentId ? s.reactionCountsByAgentId[s.selectedAgentId] : undefined,
  );
  const reactionNotice = useOfficeStore((s) => s.reactionNotice);

  const agent = selectedAgentId ? agentsById[selectedAgentId] : undefined;

  const activeStep = useMemo(() => {
    if (!agent) return null;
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
  }, [agent, pipelines]);

  if (!agent) return null;

  const roleMeta = AGENT_ROLE_BY_KEY[agent.role];
  const roleStyle = ROLE_VISUAL_STYLES[agent.role];
  const statusStyle = STATUS_VISUAL[agent.status] || STATUS_VISUAL[AgentStatus.OFFLINE];
  const totalReactions = reactionCounts
    ? Object.values(reactionCounts).reduce((sum, n) => sum + n, 0)
    : 0;

  return (
    <div
      data-testid="selected-agent-card"
      className={`pointer-events-auto absolute left-3 z-20 w-[min(285px,calc(100%-24px))] rounded-2xl border border-[#2E4257] bg-[#17263A]/95 p-3 shadow-2xl backdrop-blur ${
        auth ? 'hidden md:block md:bottom-3.5' : 'bottom-3.5'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-white" style={{ color: roleStyle.accentHex }}>
            {roleMeta.displayName}
          </h3>
          <div className="text-[11px] font-medium text-slate-300">{agent.realUserName}</div>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#2E4257] bg-[#1C2E44] px-2 py-0.5 text-[10.5px] font-semibold text-slate-200">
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

      {/* Bản rút gọn cho cả khách lẫn thành viên: không hiển thị inputPayload / outputPayload / rejectReason */}
      <div className="mt-2 space-y-1 text-[11px] text-slate-400">
        <div>
          Bàn số: <b className="text-slate-100">#{agent.deskIndex}</b> · Khu:{' '}
          <b className="text-slate-100">{roleStyle.zoneLabel}</b>
        </div>
        <div data-testid="selected-agent-zone">
          Đang ở: <b className="text-slate-100">{zoneForPosition(agent.position).label}</b>
        </div>
        {cafePoseLabel(agent.cafePose) && (
          <div data-testid="selected-agent-cafe" className="text-[#E5B95F]">
            ☕ <b className="text-[#F4E6C2]">{cafePoseLabel(agent.cafePose)}</b>
          </div>
        )}
        {cafeItemLabel(agent.cafeItem) && (
          <div data-testid="selected-agent-cafe-item" className="text-[#A8DCDD]">
            🧋 <b>{cafeItemLabel(agent.cafeItem)}</b>
          </div>
        )}
        <div className="line-clamp-2">
          Trạng thái việc: <b className="text-slate-100">{agent.currentAction}</b>
        </div>
        {activeStep && (
          <div className="mt-1.5 rounded-lg border border-sky-500/30 bg-sky-950/40 px-2 py-1 text-[10.5px] text-sky-200">
            📋 Bước {activeStep.step.stepOrder}: <b>{activeStep.step.title}</b>
            <div className="truncate text-[10px] text-sky-300/80">{activeStep.pipelineTitle}</div>
          </div>
        )}
      </div>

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
