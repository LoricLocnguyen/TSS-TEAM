import { useState } from 'react';
import { AGENT_ROLE_BY_KEY, AgentStatus } from '@clb/shared';
import { ROLE_VISUAL_STYLES, STATUS_VISUAL } from '../../config/officeTheme';
import { CAFE_MOVE_TARGET } from '../../config/movement';
import { cafeItemLabel, cafePoseLabel, zoneForPosition } from '../../config/zones';
import { useCafeStore } from '../../stores/cafeStore';
import { emitAgentCommand } from '../../services/socketClient';
import { useOfficeStore } from '../../stores/officeStore';
import { transientPositionStore } from '../../stores/transientPositionStore';

export function MyAgentPanel() {
  const auth = useOfficeStore((s) => s.auth);
  const agentsById = useOfficeStore((s) => s.agentsById);
  const myCafePose = useCafeStore((s) => s.pose);
  const myCafeItem = useCafeStore((s) => s.heldItem);
  const [collapsed, setCollapsed] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!auth) return null;
  const agent = agentsById[auth.agentId];
  if (!agent) return null;

  const roleMeta = AGENT_ROLE_BY_KEY[agent.role];
  const roleStyle = ROLE_VISUAL_STYLES[agent.role];
  const statusStyle = STATUS_VISUAL[agent.status] || STATUS_VISUAL[AgentStatus.OFFLINE];
  const currentZone = zoneForPosition(agent.position);
  const poseLabel = cafePoseLabel(myCafePose ?? agent.cafePose ?? null);
  const itemLabel = cafeItemLabel(myCafeItem ?? agent.cafeItem ?? null);

  const runStatus = async (status: AgentStatus) => {
    setBusyAction(true);
    setErrorMsg(null);
    const res = await emitAgentCommand({
      agentId: agent.id,
      type: 'STATUS',
      payload: { status },
    });
    setBusyAction(false);
    if (!res.ok) setErrorMsg(res.error || 'Không đổi được trạng thái');
  };

  const runMove = async (target: 'desk' | 'meeting' | 'break' | 'cafe') => {
    setBusyAction(true);
    setErrorMsg(null);
    const position =
      target === 'desk'
        ? roleMeta.deskPosition
        : target === 'meeting'
          ? { x: 0, y: 0, z: 8.2, rotationY: 0 }
          : target === 'cafe'
            ? CAFE_MOVE_TARGET
            : { x: 11.4, y: 0, z: 8.6, rotationY: 0 };

    const label =
      target === 'desk'
        ? 'Bàn làm việc'
        : target === 'meeting'
          ? 'Phòng họp'
          : target === 'cafe'
            ? 'Phòng cafe'
            : 'Khu nghỉ';

    // Nút nhanh hủy hướng WASD đang giữ và trả quyền di chuyển cho server.
    transientPositionStore.clearManual(agent.id);

    const res = await emitAgentCommand({
      agentId: agent.id,
      type: 'MOVE',
      payload: { position, currentAction: `Đang di chuyển tới ${label}` },
    });
    setBusyAction(false);
    if (!res.ok) setErrorMsg(res.error || 'Không gửi được lệnh di chuyển');
  };

  const runFunAction = async (text: string) => {
    setBusyAction(true);
    setErrorMsg(null);
    const res = await emitAgentCommand({
      agentId: agent.id,
      type: 'ACTION',
      payload: { anim: 'Talking', text },
    });
    setBusyAction(false);
    if (!res.ok) setErrorMsg(res.error || 'Không thực hiện được hành động');
  };

  return (
    <section className="glass-panel-agent relative rounded-2xl p-3 pr-20">
      <button
        type="button"
        onClick={() => setCollapsed((v) => !v)}
        className="absolute right-2.5 top-2.5 z-10 shrink-0 glass-btn-secondary rounded-lg px-2 py-1 text-[10px] font-semibold text-slate-300"
        aria-label={collapsed ? 'Mở thẻ thành viên' : 'Thu gọn thẻ thành viên'}
      >
        {collapsed ? 'Mở' : 'Thu gọn'}
      </button>
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{
                backgroundColor: statusStyle.dotColor,
                boxShadow: `0 0 8px ${statusStyle.glowColor}`,
              }}
            />
            <span className="truncate text-xs font-extrabold" style={{ color: roleStyle.accentHex }}>
              {roleMeta.displayName}
            </span>
            <span className="glass-badge rounded-full px-2 py-0.5 text-[10px] font-semibold text-slate-200">
              {statusStyle.label}
            </span>
          </div>
          <div className="mt-0.5 truncate text-[11px] text-slate-300">
            {agent.realUserName} · <span className="text-slate-400">{agent.currentAction}</span>
          </div>
          <div className="mt-0.5 truncate text-[11px] text-[#57BFC0]" data-testid="my-agent-zone">
            📍 {currentZone.label}
            {poseLabel && (
              <span className="text-[#E5B95F]" data-testid="my-agent-cafe">
                {' '}
                · ☕ {poseLabel}
              </span>
            )}
            {itemLabel && (
              <span className="text-[#A8DCDD]" data-testid="my-agent-cafe-item">
                {' '}
                · 🧋 {itemLabel}
              </span>
            )}
          </div>
        </div>

      </div>

      {!collapsed && (
        <div className="mt-2.5 space-y-2 border-t border-white/10 pt-2.5">
          {/* Trạng thái */}
          <div>
            <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
              Trạng thái
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                disabled={busyAction}
                onClick={() => void runStatus(AgentStatus.IDLE)}
                className={`glass-btn rounded-lg px-2 py-1 text-[11px] font-semibold transition-colors ${
                  agent.status === AgentStatus.IDLE
                    ? 'glass-btn-primary text-slate-950'
                    : 'text-slate-200'
                }`}
              >
                Rảnh
              </button>
              <button
                type="button"
                disabled={busyAction}
                onClick={() => void runStatus(AgentStatus.BUSY)}
                className={`glass-btn rounded-lg px-2 py-1 text-[11px] font-semibold transition-colors ${
                  agent.status === AgentStatus.BUSY
                    ? 'bg-rose-500/20 text-rose-200 border-rose-400/50'
                    : 'text-slate-200'
                }`}
              >
                Đang làm
              </button>
              <button
                type="button"
                disabled={busyAction}
                onClick={() => void runStatus(AgentStatus.BREAK)}
                className={`glass-btn rounded-lg px-2 py-1 text-[11px] font-semibold transition-colors ${
                  agent.status === AgentStatus.BREAK
                    ? 'bg-amber-500/20 text-amber-200 border-amber-400/50'
                    : 'text-slate-200'
                }`}
              >
                Nghỉ
              </button>
            </div>
          </div>

          {/* Di chuyển nhanh */}
          <div>
            <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
              Di chuyển nhanh
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={busyAction}
                onClick={() => void runMove('desk')}
                className="glass-btn-secondary rounded-lg px-1.5 py-1 text-[11px] text-slate-200"
              >
                Về bàn mình
              </button>
              <button
                type="button"
                disabled={busyAction}
                onClick={() => void runMove('meeting')}
                className="glass-btn-secondary rounded-lg px-1.5 py-1 text-[11px] text-slate-200"
              >
                Phòng họp
              </button>
              <button
                type="button"
                disabled={busyAction}
                onClick={() => void runMove('break')}
                className="glass-btn-secondary rounded-lg px-1.5 py-1 text-[11px] text-slate-200"
              >
                Khu nghỉ
              </button>
              <button
                type="button"
                disabled={busyAction}
                onClick={() => void runMove('cafe')}
                className="glass-btn-secondary rounded-lg px-1.5 py-1 text-[11px] text-amber-100"
              >
                ☕ Cafe
              </button>
            </div>
          </div>

          {/* Hành động vui (agent:action) */}
          <div className="flex gap-1.5">
            <button
              type="button"
              disabled={busyAction}
              onClick={() => void runFunAction('👋 Vẫy tay chào mọi người!')}
              className="flex-1 glass-btn-secondary rounded-lg px-2 py-1 text-[11px] text-sky-200"
            >
              👋 Vẫy tay
            </button>
            <button
              type="button"
              disabled={busyAction}
              onClick={() => void runFunAction('💬 Xin chào cả nhà, chúc làm việc hiệu quả!')}
              className="flex-1 glass-btn-secondary rounded-lg px-2 py-1 text-[11px] text-sky-200"
            >
              💬 Nói câu chào
            </button>
          </div>

          {errorMsg && (
            <div className="glass-message-public rounded-lg px-2 py-1 text-[11px] text-rose-200">
              {errorMsg}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
