import { useMemo, useState } from 'react';
import { StepStatus } from '@clb/shared';
import { completeStepTwoPhase, rejectStep } from '../../services/api';
import { useOfficeStore } from '../../stores/officeStore';
import { PipelineRecord, PipelineStepRecord } from '../../types/office';

function formatDateTime(iso: string | null): string {
  if (!iso) return 'Chưa ghi nhận';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  return `${hh}:${mm} · ${dd}/${mo}`;
}

function renderInputRows(payload: unknown): Array<{ key: string; value: string }> {
  if (payload === null || payload === undefined) return [];
  if (typeof payload === 'string' || typeof payload === 'number' || typeof payload === 'boolean') {
    return [{ key: 'Dữ liệu', value: String(payload) }];
  }
  if (typeof payload === 'object' && !Array.isArray(payload)) {
    return Object.entries(payload as Record<string, unknown>).map(([k, v]) => ({
      key: k,
      value: typeof v === 'string' ? v : JSON.stringify(v),
    }));
  }
  return [{ key: 'Dữ liệu', value: JSON.stringify(payload) }];
}

export function MyTaskPanel() {
  const auth = useOfficeStore((s) => s.auth);
  const pipelines = useOfficeStore((s) => s.pipelines);
  const upsertPipeline = useOfficeStore((s) => s.upsertPipeline);

  const [outputNote, setOutputNote] = useState('');
  const [selectedTaskIdx, setSelectedTaskIdx] = useState(0);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const myTasks = useMemo(() => {
    if (!auth) return [];
    const list: Array<{ pipeline: PipelineRecord; step: PipelineStepRecord }> = [];
    for (const p of pipelines) {
      if (p.status !== 'RUNNING') continue;
      for (const s of p.steps) {
        if (
          s.assignedAgentId === auth.agentId &&
          (s.status === StepStatus.RUNNING || s.status === StepStatus.AWAITING_HUMAN)
        ) {
          list.push({ pipeline: p, step: s });
        }
      }
    }
    return list;
  }, [auth, pipelines]);

  if (!auth) return null;

  if (myTasks.length === 0) {
    return (
      <div className="space-y-2 glass-panel-task p-3">
        {successMsg && (
          <div className="rounded-lg border border-emerald-500/50 bg-emerald-950/70 px-2.5 py-1.5 text-[11px] text-emerald-200">
            {successMsg}
          </div>
        )}
        {errorMsg && (
          <div className="rounded-lg border border-rose-500/60 bg-rose-950/80 px-2.5 py-1.5 text-[11px] text-rose-200">
            {errorMsg}
          </div>
        )}
        <div className="rounded-xl glass-message-public p-4 text-center">
          <div className="text-2xl">📭</div>
          <div className="mt-1.5 text-xs font-bold text-slate-100">Bạn hiện không giữ bước nào</div>
          <div className="mt-1 text-[11px] text-slate-400">
            Khi dây chuyền bàn giao bước tới agent của bạn, nhiệm vụ sẽ tự động hiện tại đây.
          </div>
        </div>
      </div>
    );
  }

  const safeIdx = Math.min(selectedTaskIdx, myTasks.length - 1);
  const current = myTasks[safeIdx];
  const { pipeline, step } = current;
  const inputRows = renderInputRows(step.inputPayload);

  const handleComplete = async () => {
    setSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const updated = await completeStepTwoPhase(pipeline.id, step, auth.token, outputNote);
      upsertPipeline(updated);
      setOutputNote('');
      setRejectOpen(false);
      setSuccessMsg(`Đã hoàn thành bước '${step.title}'`);
    } catch (err) {
      setErrorMsg((err as Error).message || 'Không thể hoàn thành bước');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReject = async () => {
    const clean = rejectReason.trim();
    if (!clean) {
      setErrorMsg('Vui lòng nhập lý do trả lại bước');
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const updated = await rejectStep(pipeline.id, step.id, auth.token, clean);
      upsertPipeline(updated);
      setRejectReason('');
      setRejectOpen(false);
      setSuccessMsg(`Đã trả lại bước '${step.title}' về chờ xử lý`);
    } catch (err) {
      setErrorMsg((err as Error).message || 'Không thể trả lại bước');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-2.5">
      {myTasks.length > 1 && (
        <div className="space-y-1 rounded-lg border border-sky-500/30 bg-sky-950/40 px-2.5 py-1.5 text-[11px] text-sky-200">
          <div>Đang giữ {myTasks.length} bước — chọn bước để xử lý:</div>
          <div className="flex flex-wrap gap-1">
            {myTasks.map((t, idx) => (
              <button
                key={t.step.id}
                type="button"
                onClick={() => {
                  setSelectedTaskIdx(idx);
                  setRejectOpen(false);
                  setErrorMsg(null);
                  setSuccessMsg(null);
                }}
                className={`rounded px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                  idx === safeIdx
                    ? 'bg-[#57BFC0] text-[#17263A]'
                    : 'border border-[#2E4257] bg-[#17263A] text-slate-200 hover:border-[#57BFC0]'
                }`}
              >
                {t.pipeline.title}: B{t.step.stepOrder}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="rounded-xl border border-sky-500/40 bg-[#17263A] p-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wide text-[#57BFC0]">
              {pipeline.title} · Bước {step.stepOrder}/{pipeline.steps.length}
            </div>
            <h4 className="mt-0.5 text-sm font-bold text-white">{step.title}</h4>
          </div>
          <span
            className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
              step.status === StepStatus.AWAITING_HUMAN
                ? 'bg-amber-500/20 text-amber-300 border border-amber-400/40'
                : 'bg-sky-500/20 text-sky-300 border border-sky-400/40'
            }`}
          >
            {step.status}
          </span>
        </div>

        <div className="mt-1.5 text-[11px] text-slate-400">
          Thời gian nhận: <b className="text-slate-200">{formatDateTime(step.startedAt)}</b>
        </div>

        {step.rejectReason && (
          <div className="mt-2 rounded-lg border border-rose-500/50 bg-rose-950/60 px-2.5 py-1.5 text-[11px] text-rose-200">
            ↩️ <b>Lý do trả lại:</b> {step.rejectReason}
          </div>
        )}

        <div className="mt-2.5 rounded-lg border border-[#2E4257] bg-[#101B28] p-2">
          <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
            Input từ bước trước
          </div>
          {inputRows.length === 0 ? (
            <div className="text-[11px] text-slate-400">Không có dữ liệu đính kèm</div>
          ) : (
            <div className="space-y-1 text-[11px]">
              {inputRows.map((row) => (
                <div key={row.key} className="break-words text-slate-200">
                  <span className="font-semibold text-[#57BFC0]">{row.key}:</span>{' '}
                  {/^https?:\/\/\S+/i.test(row.value) ? (
                    <a
                      href={row.value}
                      target="_blank"
                      rel="noreferrer"
                      className="underline text-sky-300 hover:text-sky-200"
                    >
                      {row.value}
                    </a>
                  ) : (
                    row.value
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Nhập kết quả & hành động */}
        <div className="mt-2.5 space-y-2">
          <textarea
            rows={2}
            value={outputNote}
            onChange={(e) => setOutputNote(e.target.value)}
            placeholder="Nhập link sản phẩm hoặc ghi chú kết quả..."
            className="w-full rounded-lg border border-[#2E4257] bg-[#101B28] px-2.5 py-1.5 text-xs text-white outline-none focus:border-[#57BFC0]"
          />

          <div className="flex gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleComplete()}
              className="flex-1 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              {submitting ? 'Đang xử lý...' : '✅ Hoàn thành'}
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => {
                setRejectOpen((v) => !v);
                setErrorMsg(null);
              }}
              className="rounded-lg border border-amber-500/60 bg-amber-950/40 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-900/50 disabled:opacity-50"
            >
              ↩️ Trả lại
            </button>
          </div>

          {rejectOpen && (
            <div className="rounded-lg border border-amber-500/40 bg-[#101B28] p-2 space-y-1.5">
              <input
                type="text"
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Nhập lý do trả lại bước..."
                className="w-full rounded-lg border border-[#2E4257] bg-[#1C2E44] px-2 py-1 text-xs text-white outline-none focus:border-amber-400"
              />
              <div className="flex justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => setRejectOpen(false)}
                  className="rounded px-2 py-1 text-[11px] text-slate-400 hover:text-white"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleReject()}
                  className="rounded bg-amber-500 px-2.5 py-1 text-[11px] font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
                >
                  Xác nhận trả lại
                </button>
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-lg border border-rose-500/60 bg-rose-950/80 px-2.5 py-1.5 text-[11px] text-rose-200">
              {errorMsg}
            </div>
          )}
          {successMsg && (
            <div className="rounded-lg border border-emerald-500/50 bg-emerald-950/70 px-2.5 py-1.5 text-[11px] text-emerald-200">
              {successMsg}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
