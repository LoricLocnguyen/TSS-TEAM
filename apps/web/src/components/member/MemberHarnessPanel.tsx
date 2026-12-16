import { useCallback, useEffect, useState } from 'react';
import { useOfficeStore } from '../../stores/officeStore';
import {
  applyHarnessChangeSet,
  approveHarnessChangeSet,
  listHarnessChangeSets,
  listHarnessRuns,
  newIdempotencyKey,
  undoHarnessChangeSet,
} from '../../services/harnessApi';

function formatDate(v?: string | null): string {
  if (!v) return '—';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('vi-VN');
}

/**
 * Tab Harness cho thành viên không phải Giám đốc: chỉ run + change set của chính mình.
 * Thành viên Content có thể duyệt/áp dụng/hoàn tác nội dung khi Giám đốc đã bật
 * HARNESS_CONTENT_APPROVER_ENABLED; nếu chưa bật, backend trả 403 và UI hiện lỗi rõ.
 */
export function MemberHarnessPanel() {
  const auth = useOfficeStore((s) => s.auth);
  const refreshNonce = useOfficeStore((s) => s.harnessRefreshNonce);
  const token = auth?.token || undefined;
  const isContent = String(auth?.role || '') === 'CONTENT';
  const [runs, setRuns] = useState<any[]>([]);
  const [changeSets, setChangeSets] = useState<any[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'ok' | 'error'; message: string } | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const [r, c] = await Promise.all([
        listHarnessRuns(token, { limit: 20 }),
        listHarnessChangeSets(token, { limit: 50 }),
      ]);
      setRuns(r || []);
      setChangeSets(c || []);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load, refreshNonce]);

  const act = async (label: string, fn: () => Promise<any>) => {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      await fn();
      setNotice({ type: 'ok', message: `${label}: thành công` });
      await load();
    } catch (e) {
      setNotice({ type: 'error', message: `${label} thất bại: ${(e as Error).message}` });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-w-0 space-y-3" data-testid="member-harness-panel">
      <div className="rounded-xl border border-[#2E4257] bg-[#101B28]/60 p-2 text-[10.5px] text-slate-300">
        Bạn chỉ thấy run và change set của chính mình. Mọi lượt đều có nhật ký.
        {isContent
          ? ' Quyền duyệt nội dung chỉ hoạt động khi Giám đốc đã bật HARNESS_CONTENT_APPROVER_ENABLED (mặc định tắt) và chỉ với nội dung rủi ro thấp/trung bình.'
          : ' Chỉ thành viên Content (khi Giám đốc bật quyền duyệt) và Giám đốc mới duyệt được change set.'}
      </div>

      {notice && (
        <div className={`rounded-xl border p-2 text-[10.5px] ${notice.type === 'ok' ? 'border-emerald-500/50 bg-emerald-950/40 text-emerald-100' : 'border-rose-500/50 bg-rose-950/50 text-rose-100'}`} data-testid="member-harness-notice">
          {notice.type === 'ok' ? '✅ ' : '⚠️ '}{notice.message}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-rose-500/50 bg-rose-950/50 p-2 text-[10.5px] text-rose-100">
          Không tải được Harness: {error}
          <button type="button" onClick={() => void load()} className="glass-btn-secondary ml-2 rounded px-2 py-0.5 text-[10px]">Thử lại</button>
        </div>
      )}
      <div className="flex items-center justify-between gap-2">
        <div className="text-xs font-bold text-white">Run của tôi ({runs.length})</div>
        <button type="button" onClick={() => void load()} disabled={loading} className="glass-btn-secondary rounded px-2.5 py-1 text-[10px] disabled:opacity-50">
          {loading ? 'Đang tải…' : '🔄 Làm mới'}
        </button>
      </div>
      {loading && runs.length === 0 && <div className="rounded-xl glass-message-public p-3 text-xs text-slate-300">⏳ Đang tải…</div>}
      {!loading && runs.length === 0 && <div className="rounded-xl border border-dashed border-slate-600/60 p-3 text-center text-[11px] text-slate-400">Chưa có run nào.</div>}
      <div className="space-y-1.5">
        {runs.map((run) => (
          <div key={run.id} className="min-w-0 rounded-xl glass-message-public p-2 text-[10.5px] text-slate-300">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <b className="text-slate-100">{run.skillKey || 'run'}</b>
              <span className="rounded border border-white/20 px-1.5 py-0.5 text-[9.5px]">{run.status}</span>
            </div>
            <div className="mt-1 break-words text-slate-400">Mục tiêu: {run.goal}</div>
            <div className="mt-0.5 flex flex-wrap gap-x-2 text-[9.5px] text-slate-500">
              <span>{formatDate(run.createdAt)}</span>
              <span>Token: {run.tokensIn}+{run.tokensOut}</span>
              <span>Chi phí: ${Number(run.costUsd || 0).toFixed(4)}</span>
              {run.errorCode && <span className="text-rose-300">{run.errorCode}</span>}
            </div>
          </div>
        ))}
      </div>

      <div className="text-xs font-bold text-white">Đề xuất / change set của tôi ({changeSets.length})</div>
      {!loading && changeSets.length === 0 && <div className="rounded-xl border border-dashed border-slate-600/60 p-3 text-center text-[11px] text-slate-400">Chưa có change set nào.</div>}
      <div className="space-y-1.5">
        {changeSets.map((cs) => {
          const open = expandedId === cs.id;
          return (
            <div key={cs.id} className="min-w-0 rounded-xl glass-message-public p-2 text-[10.5px] text-slate-300">
              <button type="button" className="flex w-full min-w-0 items-start justify-between gap-2 text-left" onClick={() => setExpandedId(open ? null : cs.id)}>
                <span className="min-w-0 break-words font-bold text-slate-100">{cs.title}</span>
                <span className="shrink-0 rounded border border-white/20 px-1.5 py-0.5 text-[9.5px]">{cs.status}</span>
              </button>
              <div className="mt-1 flex flex-wrap gap-1 text-[9.5px] text-slate-400">
                <span>{cs.kind}</span><span>· rủi ro {cs.riskLevel}</span><span>· {cs.verificationStatus}</span><span>· {formatDate(cs.createdAt)}</span>
              </div>
              {open && (
                <div className="mt-2 space-y-1.5">
                  {(cs.items || []).map((item: any) => (
                    <div key={item.id} className="rounded border border-white/10 bg-black/20 p-1.5 text-[10px]">
                      <div className="font-bold text-slate-200">{item.label || item.itemKey}</div>
                      {item.before != null && <div className="whitespace-pre-wrap break-words text-rose-200">Trước: {item.before}</div>}
                      <div className="whitespace-pre-wrap break-words text-emerald-100">Sau: {item.after ?? '(trống)'}</div>
                    </div>
                  ))}
                  {isContent && (
                    <div className="flex flex-wrap gap-1.5">
                      {cs.status === 'PENDING_APPROVAL' && (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              if (!window.confirm('Duyệt toàn bộ đề xuất nội dung này?')) return;
                              void act('Duyệt nội dung', () => approveHarnessChangeSet(token, cs.id, { mode: 'full' }, newIdempotencyKey()));
                            }}
                            className="rounded border border-emerald-500/50 bg-emerald-950/40 px-2 py-1 text-[10px] font-bold text-emerald-100 disabled:opacity-50"
                          >
                            ✅ Duyệt
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              const reason = window.prompt('Lý do từ chối (bắt buộc):');
                              if (!reason || !reason.trim()) return;
                              void act('Từ chối', async () => {
                                const { rejectHarnessChangeSet } = await import('../../services/harnessApi');
                                return rejectHarnessChangeSet(token, cs.id, reason.trim(), newIdempotencyKey());
                              });
                            }}
                            className="rounded border border-rose-500/50 bg-rose-950/40 px-2 py-1 text-[10px] font-bold text-rose-100 disabled:opacity-50"
                          >
                            ⛔ Từ chối
                          </button>
                        </>
                      )}
                      {(cs.status === 'APPROVED' || cs.status === 'PARTIALLY_APPROVED') && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            if (!window.confirm('Áp dụng change set vào nội dung?')) return;
                            void act('Áp dụng', () => applyHarnessChangeSet(token, cs.id, newIdempotencyKey()));
                          }}
                          className="rounded border border-emerald-500/60 bg-emerald-900/50 px-2 py-1 text-[10px] font-bold text-emerald-50 disabled:opacity-50"
                        >
                          🚀 Áp dụng
                        </button>
                      )}
                      {cs.status === 'APPLIED' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            if (!window.confirm('Hoàn tác thay đổi đã áp dụng?')) return;
                            void act('Hoàn tác', () => undoHarnessChangeSet(token, cs.id, newIdempotencyKey()));
                          }}
                          className="rounded border border-rose-500/50 bg-rose-950/40 px-2 py-1 text-[10px] font-bold text-rose-100 disabled:opacity-50"
                        >
                          ↩️ Hoàn tác
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
