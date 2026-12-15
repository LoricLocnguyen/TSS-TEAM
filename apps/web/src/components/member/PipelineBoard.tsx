import { useMemo, useState } from 'react';
import { AGENT_ROLE_BY_KEY, AgentRole, StepStatus } from '@clb/shared';
import { completeStepTwoPhase, rejectStep } from '../../services/api';
import { useOfficeStore } from '../../stores/officeStore';
import { PipelineRecord, PipelineStepRecord } from '../../types/office';

const STEP_STATUS_BADGE: Record<StepStatus, { label: string; cls: string }> = {
  [StepStatus.PENDING]: {
    label: 'Chờ',
    cls: 'border-slate-600/50 bg-slate-800/70 text-slate-300',
  },
  [StepStatus.RUNNING]: {
    label: 'Đang chạy',
    cls: 'border-sky-400/60 bg-sky-500/20 text-sky-200',
  },
  [StepStatus.AWAITING_HUMAN]: {
    label: 'Chờ xác nhận',
    cls: 'border-amber-400/60 bg-amber-500/20 text-amber-200',
  },
  [StepStatus.COMPLETED]: {
    label: 'Hoàn tất',
    cls: 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200',
  },
  [StepStatus.REJECTED]: {
    label: 'Trả lại',
    cls: 'border-rose-400/60 bg-rose-500/20 text-rose-200',
  },
};

export function PipelineBoard() {
  const pipelines = useOfficeStore((s) => s.pipelines);
  const auth = useOfficeStore((s) => s.auth);
  const agentsById = useOfficeStore((s) => s.agentsById);
  const upsertPipeline = useOfficeStore((s) => s.upsertPipeline);

  const [showCompleted, setShowCompleted] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyStepId, setBusyStepId] = useState<string | null>(null);
  const [directorRejectStepId, setDirectorRejectStepId] = useState<string | null>(null);
  const [directorReason, setDirectorReason] = useState('');

  const { running, completed } = useMemo(() => {
    const r: PipelineRecord[] = [];
    const c: PipelineRecord[] = [];
    for (const p of pipelines) {
      if (p.status === 'RUNNING') r.push(p);
      else c.push(p);
    }
    return { running: r, completed: c };
  }, [pipelines]);

  const visibleList = showCompleted ? [...running, ...completed] : running;
  const isDirector = auth?.role === AgentRole.DIRECTOR;

  const handleDirectorComplete = async (pipeline: PipelineRecord, step: PipelineStepRecord) => {
    if (!auth) return;
    setBusyStepId(step.id);
    setActionError(null);
    try {
      const updated = await completeStepTwoPhase(
        pipeline.id,
        step,
        auth.token,
        'Giám đốc xác nhận hoàn thành trên Web',
      );
      upsertPipeline(updated);
    } catch (err) {
      setActionError((err as Error).message || 'Không thể hoàn thành bước');
    } finally {
      setBusyStepId(null);
    }
  };

  const handleDirectorReject = async (pipelineId: string, stepId: string) => {
    if (!auth) return;
    const reason = directorReason.trim();
    if (!reason) {
      setActionError('Vui lòng nhập lý do trả lại');
      return;
    }
    setBusyStepId(stepId);
    setActionError(null);
    try {
      const updated = await rejectStep(pipelineId, stepId, auth.token, reason);
      upsertPipeline(updated);
      setDirectorRejectStepId(null);
      setDirectorReason('');
    } catch (err) {
      setActionError((err as Error).message || 'Không thể trả lại bước');
    } finally {
      setBusyStepId(null);
    }
  };

  return (
    <div className="space-y-2.5 glass-panel-pipeline p-3">
      <div className="flex items-center justify-between text-[11px] text-slate-300">
        <span>
          Đang chạy: <b className="text-white">{running.length}</b> dây chuyền
        </span>
        {completed.length > 0 && (
          <button
            type="button"
            onClick={() => setShowCompleted((v) => !v)}
            className="glass-btn-secondary rounded-full px-2.5 py-0.5 text-[10px] text-slate-300"
          >
            {showCompleted ? 'Ẩn đã xong' : `Xem cả đã xong (${completed.length})`}
          </button>
        )}
      </div>

      {actionError && (
        <div className="glass-message-public rounded-lg px-2.5 py-1.5 text-[11px] text-rose-200">
          {actionError}
        </div>
      )}

      {visibleList.length === 0 && (
        <div className="glass-panel-task glass-message-public p-3 text-center text-xs text-slate-400">
          Hiện chưa có dây chuyền nào đang chạy.
        </div>
      )}

      {visibleList.map((pipeline) => {
        const doneCount = pipeline.steps.filter((s) => s.status === StepStatus.COMPLETED).length;
        const total = pipeline.steps.length;
        const pct = total > 0 ? Math.round((doneCount / total) * 100) : 0;

        return (
          <div
            key={pipeline.id}
            className="glass-panel-pipeline p-2.5 space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate text-xs font-bold text-white">{pipeline.title}</div>
                <div className="text-[10px] text-slate-400">
                  Tiến độ: <b className="text-sky-300">{doneCount}/{total} bước</b> ({pct}%)
                </div>
              </div>
              <span
                className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  pipeline.status === 'COMPLETED'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-sky-500/20 text-sky-300'
                }`}
              >
                {pipeline.status}
              </span>
            </div>

            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#1a2650]">
              <div
                className="h-full rounded-full bg-[#57BFC0] transition-all duration-300"
                style={{ width: `${pct}%` }}
              />
            </div>

            <div className="space-y-1.5">
              {pipeline.steps.map((step) => {
                const isActive =
                  pipeline.status === 'RUNNING' &&
                  (step.stepOrder === pipeline.currentStep ||
                    step.status === StepStatus.RUNNING ||
                    step.status === StepStatus.AWAITING_HUMAN);
                const badge = STEP_STATUS_BADGE[step.status] || STEP_STATUS_BADGE[StepStatus.PENDING];
                const assignee = step.assignedAgent || agentsById[step.assignedAgentId];
                const assigneeLabel = assignee
                  ? AGENT_ROLE_BY_KEY[assignee.role]?.displayName || assignee.role
                  : 'Chưa gán';
                const canDirectorAct =
                  isDirector &&
                  (step.status === StepStatus.RUNNING || step.status === StepStatus.AWAITING_HUMAN);

                return (
                  <div
                    key={step.id}
                    className={`glass-message-public rounded-lg px-2 py-1.5 text-[11px] transition-colors ${
                      isActive
                        ? 'border-sky-400/70 bg-sky-950/45 shadow-sm'
                        : 'border-[#2E4257]/70 bg-[#101B28]/80'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="min-w-0 font-semibold text-slate-100">
                        {isActive ? '▶ ' : ''}
                        {step.stepOrder}. {step.title}
                      </div>
                      <span className={`shrink-0 rounded-full border px-1.5 py-0.5 text-[9px] font-bold ${badge.cls}`}>
                        {badge.label}
                      </span>
                    </div>

                    <div className="mt-0.5 flex items-center justify-between gap-1 text-[10px] text-slate-400">
                      <span>
                        Phụ trách: <b className="text-slate-200">{assigneeLabel}</b>
                      </span>
                      {auth?.agentId === step.assignedAgentId && isActive && (
                        <span className="text-sky-300 font-semibold">Bước của bạn</span>
                      )}
                    </div>

                    {step.rejectReason && (
                      <div className="mt-1 glass-message-public rounded px-1.5 py-0.5 text-[10px] text-rose-200">
                        ↩️ Lý do trả lại: {step.rejectReason}
                      </div>
                    )}

                    {canDirectorAct && (
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          disabled={busyStepId === step.id}
                          onClick={() => void handleDirectorComplete(pipeline, step)}
                          className="glass-btn-primary rounded px-2 py-0.5 text-[10px] font-bold text-slate-950 disabled:opacity-50"
                        >
                          Duyệt xong (GĐ)
                        </button>
                        <button
                          type="button"
                          disabled={busyStepId === step.id}
                          onClick={() => {
                            setDirectorRejectStepId(
                              directorRejectStepId === step.id ? null : step.id,
                            );
                          }}
                          className="glass-btn-secondary rounded border border-amber-500/50 px-2 py-0.5 text-[10px] text-amber-200 hover:bg-amber-900/40"
                        >
                          Trả lại (GĐ)
                        </button>
                      </div>
                    )}

                    {canDirectorAct && directorRejectStepId === step.id && (
                      <div className="mt-1.5 flex gap-1">
                        <input
                          type="text"
                          value={directorReason}
                          onChange={(e) => setDirectorReason(e.target.value)}
                          placeholder="Lý do trả lại..."
                          className="glass-input min-w-0 flex-1 rounded px-1.5 py-0.5 text-[10px] text-white outline-none"
                        />
                        <button
                          type="button"
                          disabled={busyStepId === step.id}
                          onClick={() => void handleDirectorReject(pipeline.id, step.id)}
                          className="glass-btn-primary rounded px-2 py-0.5 text-[10px] font-bold text-slate-950"
                        >
                          Gửi
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
