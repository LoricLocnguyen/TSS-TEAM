import { useCallback, useEffect, useMemo, useState } from 'react';
import { useOfficeStore } from '../../stores/officeStore';
import {
  applyHarnessChangeSet,
  approveHarnessChangeSet,
  archiveHarnessMemory,
  cancelHarnessRun,
  createHarnessMemory,
  fetchHarnessOverview,
  getHarnessRun,
  importKnowledgeSample,
  listHarnessAgents,
  listHarnessAuditLogs,
  listHarnessBudgets,
  listHarnessChangeSets,
  listHarnessCosts,
  listHarnessMemory,
  listHarnessModelRoutes,
  listHarnessRuns,
  listHarnessSkills,
  listHarnessTools,
  newIdempotencyKey,
  rejectHarnessChangeSet,
  requestHarnessChanges,
  undoHarnessChangeSet,
  updateHarnessAgent,
  updateHarnessMemory,
  updateHarnessSkill,
  upsertHarnessBudget,
  approveHarnessMemory,
} from '../../services/harnessApi';

type Section = 'overview' | 'approvals' | 'runs' | 'registry' | 'budget' | 'memory' | 'audit';

const SECTIONS: Array<{ id: Section; label: string }> = [
  { id: 'overview', label: '📊 Tổng quan' },
  { id: 'approvals', label: '✅ Hàng đợi duyệt' },
  { id: 'runs', label: '🧪 Run / Trace' },
  { id: 'registry', label: '🧩 Registry' },
  { id: 'budget', label: '💰 Budget / Cost' },
  { id: 'memory', label: '🧠 ProjectMemory' },
  { id: 'audit', label: '📜 Audit log' },
];

function formatDate(v?: string | null): string {
  if (!v) return '—';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('vi-VN');
}

function money(v: unknown): string {
  const n = Number(v || 0);
  return `$${n.toFixed(4)}`;
}

function badge(status: string): string {
  switch (status) {
    case 'PENDING_APPROVAL':
    case 'WAITING_APPROVAL':
    case 'PARTIALLY_APPROVED':
    case 'APPROVED':
    case 'WAITING_INPUT':
    case 'warning':
      return 'border-amber-400/50 bg-amber-950/50 text-amber-100';
    case 'RUNNING':
    case 'QUEUED':
    case 'VERIFYING':
      return 'border-sky-400/50 bg-sky-950/50 text-sky-100';
    case 'APPLIED':
    case 'SUCCEEDED':
    case 'PASS':
    case 'APPROVED_MEMORY':
    case 'ok':
    case 'up':
    case 'healthy':
      return 'border-emerald-400/50 bg-emerald-950/50 text-emerald-100';
    case 'BLOCK':
    case 'FAILED':
    case 'BLOCKED':
    case 'REJECTED':
    case 'INTERRUPTED':
    case 'exceeded':
    case 'down':
    case 'unhealthy':
      return 'border-rose-400/50 bg-rose-950/50 text-rose-100';
    default:
      return 'border-slate-500/50 bg-slate-900/50 text-slate-200';
  }
}

function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="rounded-xl border border-rose-500/60 bg-rose-950/50 p-3 text-xs text-rose-100" data-testid="harness-console-error">
      <div className="font-bold">Không tải được dữ liệu</div>
      <div className="mt-1 break-words">{message}</div>
      {onRetry && (
        <button type="button" onClick={onRetry} className="glass-btn-secondary mt-2 rounded px-3 py-1 text-xs">
          Thử lại
        </button>
      )}
    </div>
  );
}

function LoadingBox({ label = 'Đang tải dữ liệu Harness…' }: { label?: string }) {
  return (
    <div className="rounded-xl glass-message-public p-3 text-xs text-slate-300" data-testid="harness-console-loading">
      ⏳ {label}
    </div>
  );
}

function EmptyBox({ text }: { text: string }) {
  return (
    <div className="rounded-xl border border-dashed border-slate-600/60 p-4 text-center text-xs text-slate-400" data-testid="harness-console-empty">
      {text}
    </div>
  );
}

// ===================== OVERVIEW =====================
function OverviewSection({ token, refreshKey }: { token?: string; refreshKey: number }) {
  const [data, setData] = useState<any | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await fetchHarnessOverview(token));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  if (loading && !data) return <LoadingBox />;
  if (error && !data) return <ErrorBox message={error} onRetry={load} />;
  if (!data) return <EmptyBox text="Chưa có dữ liệu tổng quan" />;

  const runs = data.runs || {};
  const costs = data.costs || {};
  const health = data.health || {};
  const alerts = data.budgets?.alerts || [];

  return (
    <div className="space-y-3" data-testid="harness-overview">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs text-slate-400">Cập nhật: {formatDate(data.timestamp)}</div>
        <button type="button" onClick={() => void load()} disabled={loading} className="glass-btn-secondary rounded px-3 py-1 text-xs disabled:opacity-50">
          {loading ? 'Đang tải…' : '🔄 Làm mới'}
        </button>
      </div>
      {error && <ErrorBox message={error} onRetry={load} />}

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {[
          { label: 'Đang chạy', value: runs.running ?? 0, cls: 'text-sky-300' },
          { label: 'Chờ duyệt', value: runs.waitingApproval ?? 0, cls: 'text-amber-300' },
          { label: 'Lỗi', value: runs.failed ?? 0, cls: 'text-rose-300' },
          { label: 'Bị chặn', value: runs.blocked ?? 0, cls: 'text-purple-300' },
        ].map((c) => (
          <div key={c.label} className="min-w-0 rounded-xl glass-message-public p-3">
            <div className="text-[10.5px] text-slate-400">{c.label}</div>
            <div className={`mt-1 text-2xl font-bold ${c.cls}`}>{c.value}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="min-w-0 rounded-xl glass-message-public p-3">
          <div className="text-xs font-bold text-white">✅ Change set chờ duyệt</div>
          <div className="mt-1 text-2xl font-bold text-amber-300" data-testid="overview-pending-cs">{data.changeSets?.pending ?? 0}</div>
          <div className="mt-1 flex flex-wrap gap-1.5 text-[10.5px]">
            {Object.entries(data.changeSets?.pendingByRisk || {}).map(([risk, count]) => (
              <span key={risk} className="rounded border border-slate-600 px-1.5 py-0.5 text-slate-300">
                {risk}: {String(count)}
              </span>
            ))}
          </div>
        </div>
        <div className="min-w-0 rounded-xl glass-message-public p-3">
          <div className="text-xs font-bold text-white">💰 Token / chi phí</div>
          <div className="mt-1 space-y-1 text-[11px] text-slate-300">
            <div>
              Hôm nay: <b className="text-slate-100">{(costs.today?.tokens ?? 0).toLocaleString('vi-VN')} token</b> ·{' '}
              <b className="text-slate-100">{money(costs.today?.costUsd)}</b>
              {costs.today?.estimated && <span className="ml-1 rounded bg-amber-900/60 px-1 text-[9px] text-amber-200">ước tính</span>}
            </div>
            <div>
              Tháng này: <b className="text-slate-100">{(costs.month?.tokens ?? 0).toLocaleString('vi-VN')} token</b> ·{' '}
              <b className="text-slate-100">{money(costs.month?.costUsd)}</b>
              {costs.month?.estimated && <span className="ml-1 rounded bg-amber-900/60 px-1 text-[9px] text-amber-200">ước tính</span>}
            </div>
            {!costs.priceConfigured && (
              <div className="text-[10px] text-amber-300">Chưa cấu hình HARNESS_COST_PER_1K_TOKENS_USD — chi phí hiển thị 0 và đánh dấu ước tính.</div>
            )}
          </div>
        </div>
      </div>

      <div className="rounded-xl glass-message-public p-3">
        <div className="mb-1.5 text-xs font-bold text-white">🧠 Health hệ thống</div>
        <div className="flex flex-wrap gap-1.5 text-[10.5px]">
          <span className={`rounded border px-2 py-0.5 ${badge(health.status)}`}>Tổng: {health.status}</span>
          {Object.entries(health.checks || {}).map(([k, v]: [string, any]) => (
            <span key={k} className={`rounded border px-2 py-0.5 ${badge(v.status)}`}>
              {k}: {v.status}
              {v.latencyMs ? ` (${v.latencyMs}ms)` : ''}
            </span>
          ))}
        </div>
        <div className="mt-2 text-[10.5px] text-slate-400">
          Quyền duyệt nội dung (Content approver):{' '}
          <b className={data.config?.contentApproverEnabled ? 'text-amber-300' : 'text-emerald-300'}>
            {data.config?.contentApproverEnabled ? 'ĐANG BẬT' : 'TẮT (mặc định)'}
          </b>{' '}
          · Tự áp dụng rủi ro thấp: <b>{data.config?.autoApplyLow ? 'BẬT' : 'TẮT'}</b>
        </div>
      </div>

      <div className="rounded-xl glass-message-public p-3">
        <div className="mb-1.5 text-xs font-bold text-white">⚠️ Cảnh báo ngân sách ({alerts.length})</div>
        {alerts.length === 0 ? (
          <div className="text-[11px] text-slate-400">Chưa có cảnh báo ngân sách.</div>
        ) : (
          <div className="space-y-1">
            {alerts.map((b: any) => (
              <div key={b.id} className="flex flex-wrap items-center justify-between gap-1 rounded border border-amber-500/40 bg-amber-950/30 px-2 py-1 text-[10.5px]">
                <span className="break-words text-amber-100">
                  {b.scope}:{b.scopeKey} — {b.status}
                </span>
                <span className="text-amber-200">
                  {(b.usedTokens || 0).toLocaleString('vi-VN')} token / {money(b.usedCostUsd)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ===================== APPROVALS =====================
function ApprovalItem({ item, selected, pending, onToggle }: { item: any; selected: boolean; pending: boolean; onToggle: () => void }) {
  return (
    <div className="min-w-0 rounded-lg border border-white/10 bg-black/20 p-2" data-testid={`cs-item-${item.itemKey}`}>
      <div className="flex items-center justify-between gap-2">
        <label className="flex min-w-0 items-center gap-1.5 text-[11px] font-bold text-slate-200">
          {pending && <input type="checkbox" checked={selected} onChange={onToggle} className="accent-[#57BFC0]" />}
          <span className="break-words">{item.label || item.itemKey}</span>
          <span className="rounded bg-slate-800 px-1 text-[9px] text-slate-400">{item.itemKey}</span>
        </label>
        <span className="shrink-0 text-[9.5px] text-slate-400">
          {item.approved ? '✅ duyệt' : '—'} · {item.applied ? 'áp dụng' : 'chưa áp dụng'}{item.undone ? ' · hoàn tác' : ''}
        </span>
      </div>
      <div className="mt-1.5 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
        <div className="min-w-0 rounded border border-rose-500/25 bg-rose-950/20 p-1.5">
          <div className="text-[9.5px] font-bold uppercase text-rose-300">Trước</div>
          <div className="whitespace-pre-wrap break-words text-[11px] text-slate-300">{item.before ?? '(chưa có)'}</div>
        </div>
        <div className="min-w-0 rounded border border-emerald-500/25 bg-emerald-950/20 p-1.5">
          <div className="text-[9.5px] font-bold uppercase text-emerald-300">Sau</div>
          <div className="whitespace-pre-wrap break-words text-[11px] text-slate-100">{item.after ?? '(trống)'}</div>
        </div>
      </div>
    </div>
  );
}

function ApprovalsSection({ token, refreshKey }: { token?: string; refreshKey: number }) {
  const [rows, setRows] = useState<any[]>([]);
  const [agents, setAgents] = useState<any[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [riskFilter, setRiskFilter] = useState('');
  const [agentFilter, setAgentFilter] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'ok' | 'error'; message: string } | null>(null);

  const load = useCallback(async (keepSelection = true) => {
    setLoading(true);
    setError(null);
    try {
      const [list, agentList] = await Promise.all([
        listHarnessChangeSets(token, { status: statusFilter, riskLevel: riskFilter, agentId: agentFilter, limit: 100 }),
        agents.length ? Promise.resolve(agents) : listHarnessAgents(token),
      ]);
      setRows(list || []);
      if (!agents.length) setAgents(agentList || []);
      setSelectedId((prev) => (keepSelection && prev && (list || []).some((c: any) => c.id === prev) ? prev : (list || [])[0]?.id || null));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [token, statusFilter, riskFilter, agentFilter, agents]);

  useEffect(() => {
    // Giữ lựa chọn hiện tại khi realtime/socket làm mới, tránh nhảy sang change set khác giữa thao tác.
    void load(rows.length > 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load, refreshKey]);

  const selected = useMemo(() => rows.find((r) => r.id === selectedId) || null, [rows, selectedId]);

  useEffect(() => {
    setSelectedKeys([]);
  }, [selectedId]);

  const act = async (label: string, fn: () => Promise<any>) => {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      await fn();
      setNotice({ type: 'ok', message: `${label}: thành công` });
      setSelectedKeys([]);
      await load(true);
    } catch (e) {
      setNotice({ type: 'error', message: `${label} thất bại: ${(e as Error).message}` });
    } finally {
      setBusy(false);
    }
  };

  const handleApproveFull = () => {
    if (!selected) return;
    if (!window.confirm('Duyệt TOÀN BỘ change set này?')) return;
    void act('Duyệt toàn bộ', () => approveHarnessChangeSet(token, selected.id, { mode: 'full' }, newIdempotencyKey()));
  };
  const handleApprovePartial = () => {
    if (!selected || selectedKeys.length === 0) return;
    if (!window.confirm(`Duyệt một phần ${selectedKeys.length} mục đã chọn?`)) return;
    void act('Duyệt một phần', () => approveHarnessChangeSet(token, selected.id, { mode: 'partial', itemKeys: selectedKeys }, newIdempotencyKey()));
  };
  const handleReject = () => {
    if (!selected) return;
    const reason = window.prompt('Lý do TỪ CHỐI (bắt buộc):');
    if (!reason || !reason.trim()) return;
    if (!window.confirm('Từ chối change set này?')) return;
    void act('Từ chối', () => rejectHarnessChangeSet(token, selected.id, reason.trim(), newIdempotencyKey()));
  };
  const handleRequestChanges = () => {
    if (!selected) return;
    const reason = window.prompt('Yêu cầu sửa — nhập nội dung cần sửa:');
    if (!reason || !reason.trim()) return;
    void act('Yêu cầu sửa', () => requestHarnessChanges(token, selected.id, reason.trim(), newIdempotencyKey()));
  };
  const handleApply = () => {
    if (!selected) return;
    if (!window.confirm('Áp dụng change set vào nội dung thật? Thao tác có thể hoàn tác sau.')) return;
    void act('Áp dụng', () => applyHarnessChangeSet(token, selected.id, newIdempotencyKey()));
  };
  const handleUndo = () => {
    if (!selected) return;
    if (!window.confirm('Hoàn tác (undo) thay đổi đã áp dụng? Bản ghi cũ sẽ được khôi phục.')) return;
    void act('Hoàn tác', () => undoHarnessChangeSet(token, selected.id, newIdempotencyKey()));
  };

  const verification = selected?.verification || null;
  const findings: any[] = Array.isArray(verification?.findings) ? verification.findings : [];
  const checks: Record<string, any> = verification?.checks || {};

  return (
    <div className="space-y-2" data-testid="harness-approvals">
      <div className="flex flex-wrap gap-1.5">
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="glass-input rounded px-2 py-1 text-[11px]" data-testid="approval-filter-status">
          <option value="">Mọi trạng thái</option>
          {['PENDING_APPROVAL', 'PARTIALLY_APPROVED', 'APPROVED', 'APPLIED', 'REJECTED', 'CHANGES_REQUESTED', 'UNDONE'].map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        <select value={riskFilter} onChange={(e) => setRiskFilter(e.target.value)} className="glass-input rounded px-2 py-1 text-[11px]" data-testid="approval-filter-risk">
          <option value="">Mọi rủi ro</option>
          {['LOW', 'MEDIUM', 'HIGH'].map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        <select value={agentFilter} onChange={(e) => setAgentFilter(e.target.value)} className="glass-input min-w-0 rounded px-2 py-1 text-[11px]">
          <option value="">Mọi agent</option>
          {agents.map((a) => (
            <option key={a.id} value={a.agentId}>{a.agent?.role || a.agentId}</option>
          ))}
        </select>
        <button type="button" onClick={() => void load(false)} disabled={loading} className="glass-btn-secondary rounded px-2.5 py-1 text-[11px] disabled:opacity-50">
          {loading ? 'Đang tải…' : '🔄 Lọc / làm mới'}
        </button>
      </div>

      {notice && (
        <div className={`rounded-xl border p-2 text-[11px] ${notice.type === 'ok' ? 'border-emerald-500/50 bg-emerald-950/40 text-emerald-100' : 'border-rose-500/50 bg-rose-950/50 text-rose-100'}`} data-testid="approval-notice">
          {notice.type === 'ok' ? '✅ ' : '⚠️ '}{notice.message}
        </div>
      )}
      {error && <ErrorBox message={error} onRetry={() => void load(false)} />}
      {loading && rows.length === 0 && <LoadingBox label="Đang tải hàng đợi duyệt…" />}

      {!loading && rows.length === 0 && !error && <EmptyBox text="Không có change set phù hợp bộ lọc." />}

      {rows.length > 0 && (
        <div className="grid min-w-0 grid-cols-1 gap-2 xl:grid-cols-[minmax(0,240px)_minmax(0,1fr)]">
          <div className="max-h-[420px] space-y-1.5 overflow-y-auto pr-0.5" data-testid="approval-list">
            {rows.map((cs) => (
              <button
                key={cs.id}
                type="button"
                onClick={() => setSelectedId(cs.id)}
                data-testid={`approval-row-${cs.status}`}
                className={`w-full min-w-0 rounded-lg border p-2 text-left transition ${selectedId === cs.id ? 'border-[#57BFC0] bg-[#57BFC0]/10' : 'border-white/10 bg-black/15 hover:border-slate-500/60'}`}
              >
                <div className="flex items-start justify-between gap-1">
                  <span className="line-clamp-2 break-words text-[11.5px] font-bold text-white">{cs.title}</span>
                  <span className={`shrink-0 rounded border px-1.5 py-0.5 text-[9px] ${badge(cs.status)}`}>{cs.status}</span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-1 text-[9.5px] text-slate-400">
                  <span className="rounded bg-slate-800 px-1">{cs.kind}</span>
                  <span className={`rounded border px-1 ${badge(cs.riskLevel)}`}>{cs.riskLevel}</span>
                  <span className={`rounded border px-1 ${badge(cs.verificationStatus)}`}>{cs.verificationStatus}</span>
                  <span>{cs.agent?.role || ''}</span>
                </div>
                <div className="mt-0.5 text-[9.5px] text-slate-500">{formatDate(cs.createdAt)}</div>
              </button>
            ))}
          </div>

          {selected && (
            <div className="min-w-0 space-y-2 rounded-xl border border-white/10 bg-black/15 p-2.5" data-testid="approval-detail">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="break-words text-sm font-bold text-white">{selected.title}</div>
                  <div className="break-words text-[10.5px] text-slate-400">
                    {selected.summary} · Agent: {selected.agent?.role || selected.agentId} · {formatDate(selected.createdAt)}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1">
                  <span className={`rounded border px-1.5 py-0.5 text-[10px] ${badge(selected.status)}`}>{selected.status}</span>
                  <span className={`rounded border px-1.5 py-0.5 text-[10px] ${badge(selected.riskLevel)}`}>Rủi ro {selected.riskLevel}</span>
                  <span className={`rounded border px-1.5 py-0.5 text-[10px] ${badge(selected.verificationStatus)}`}>Verification {selected.verificationStatus}</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1.5 text-[10.5px] sm:grid-cols-4">
                <div className="rounded border border-white/10 p-1.5 text-slate-300">Token vào: <b>{selected.tokensIn ?? 0}</b></div>
                <div className="rounded border border-white/10 p-1.5 text-slate-300">Token ra: <b>{selected.tokensOut ?? 0}</b></div>
                <div className="rounded border border-white/10 p-1.5 text-slate-300">Chi phí: <b>{money(selected.costUsd)}</b></div>
                <div className="rounded border border-white/10 p-1.5 text-slate-300">Loại: <b>{selected.kind}</b></div>
              </div>

              {/* Verification + nguồn số liệu */}
              <div className="rounded-lg border border-white/10 p-2">
                <div className="text-[11px] font-bold text-white">🔎 Kiểm chứng & nguồn số liệu</div>
                <div className="mt-1 flex flex-wrap gap-1">
                  {Object.entries(checks).map(([k, v]) => (
                    <span key={k} className={`rounded border px-1.5 py-0.5 text-[9.5px] ${v ? 'border-emerald-500/40 text-emerald-200' : 'border-rose-500/40 text-rose-200'}`}>
                      {v ? '✓' : '✗'} {k}
                    </span>
                  ))}
                </div>
                {verification?.criticNote && <div className="mt-1 text-[10px] text-slate-400">Critic: {verification.criticNote}</div>}
                {findings.length > 0 ? (
                  <ul className="mt-1.5 space-y-1">
                    {findings.map((f, idx) => (
                      <li key={idx} className="break-words rounded border border-white/10 bg-black/20 p-1.5 text-[10.5px] text-slate-200">
                        <span className={`mr-1 rounded border px-1 text-[9px] ${badge(f.severity)}`}>{f.severity}</span>
                        <b>{f.rule}</b>: {f.message || f.detail || ''}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="mt-1 text-[10px] text-slate-400">Không có cảnh báo từ rule engine.</div>
                )}
              </div>

              {/* Items trước/sau */}
              <div className="space-y-1.5">
                {selected.items?.map((item: any) => (
                  <ApprovalItem
                    key={item.id}
                    item={item}
                    pending={selected.status === 'PENDING_APPROVAL'}
                    selected={selectedKeys.includes(item.itemKey)}
                    onToggle={() =>
                      setSelectedKeys((prev) =>
                        prev.includes(item.itemKey) ? prev.filter((k) => k !== item.itemKey) : [...prev, item.itemKey],
                      )
                    }
                  />
                ))}
              </div>

              {/* Lịch sử duyệt */}
              {selected.approvals?.length > 0 && (
                <div className="rounded-lg border border-white/10 p-2 text-[10.5px] text-slate-300">
                  <div className="mb-1 text-[11px] font-bold text-white">🖊️ Lịch sử duyệt</div>
                  {selected.approvals.map((ap: any) => (
                    <div key={ap.id} className="break-words border-b border-white/5 py-0.5 last:border-0">
                      {ap.approverRole} · <b>{ap.decision}</b> · {formatDate(ap.createdAt)}
                      {ap.reason ? ` — ${ap.reason}` : ''}
                    </div>
                  ))}
                </div>
              )}

              {/* Hành động */}
              <div className="flex flex-wrap gap-1.5">
                {selected.status === 'PENDING_APPROVAL' && (
                  <>
                    <button type="button" disabled={busy} onClick={handleApproveFull} data-testid="btn-approve-full" className="rounded border border-emerald-500/50 bg-emerald-950/50 px-2.5 py-1.5 text-[11px] font-bold text-emerald-100 disabled:opacity-50">
                      ✅ Duyệt toàn bộ
                    </button>
                    <button type="button" disabled={busy || selectedKeys.length === 0} onClick={handleApprovePartial} data-testid="btn-approve-partial" className="rounded border border-sky-500/50 bg-sky-950/50 px-2.5 py-1.5 text-[11px] font-bold text-sky-100 disabled:opacity-40">
                      ☑️ Duyệt phần đã chọn ({selectedKeys.length})
                    </button>
                    <button type="button" disabled={busy} onClick={handleRequestChanges} className="rounded border border-amber-500/50 bg-amber-950/40 px-2.5 py-1.5 text-[11px] font-bold text-amber-100 disabled:opacity-50">
                      ✏️ Yêu cầu sửa
                    </button>
                    <button type="button" disabled={busy} onClick={handleReject} data-testid="btn-reject" className="rounded border border-rose-500/50 bg-rose-950/50 px-2.5 py-1.5 text-[11px] font-bold text-rose-100 disabled:opacity-50">
                      ⛔ Từ chối
                    </button>
                  </>
                )}
                {(selected.status === 'APPROVED' || selected.status === 'PARTIALLY_APPROVED') && (
                  <button type="button" disabled={busy} onClick={handleApply} data-testid="btn-apply" className="rounded border border-emerald-500/60 bg-emerald-900/60 px-2.5 py-1.5 text-[11px] font-bold text-emerald-50 disabled:opacity-50">
                    🚀 Áp dụng
                  </button>
                )}
                {selected.status === 'APPLIED' && (
                  <button type="button" disabled={busy} onClick={handleUndo} data-testid="btn-undo" className="rounded border border-rose-500/50 bg-rose-950/50 px-2.5 py-1.5 text-[11px] font-bold text-rose-100 disabled:opacity-50">
                    ↩️ Hoàn tác
                  </button>
                )}
                {busy && <span className="self-center text-[10.5px] text-slate-400">Đang xử lý…</span>}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ===================== RUNS / TRACE =====================
function RunsSection({ token, refreshKey }: { token?: string; refreshKey: number }) {
  const [runs, setRuns] = useState<any[]>([]);
  const [agents, setAgents] = useState<any[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [agentFilter, setAgentFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<any | null>(null);
  const [loading, setLoading] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [rows, agentList] = await Promise.all([
        listHarnessRuns(token, {
          status: statusFilter,
          agentId: agentFilter,
          from: fromDate ? new Date(`${fromDate}T00:00:00`).toISOString() : undefined,
          to: toDate ? new Date(`${toDate}T23:59:59`).toISOString() : undefined,
          limit: 100,
        }),
        agents.length ? Promise.resolve(agents) : listHarnessAgents(token),
      ]);
      setRuns(rows || []);
      if (!agents.length) setAgents(agentList || []);
      if (!selectedId && rows?.[0]?.id) setSelectedId(rows[0].id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [token, statusFilter, agentFilter, fromDate, toDate, agents, selectedId]);

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter, agentFilter, fromDate, toDate, refreshKey]);

  const openRun = useCallback(
    async (id: string) => {
      setSelectedId(id);
      setDetailLoading(true);
      setError(null);
      try {
        setDetail(await getHarnessRun(token, id));
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setDetailLoading(false);
      }
    },
    [token],
  );

  useEffect(() => {
    if (selectedId) void openRun(selectedId);
    else setDetail(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  const cancelSelected = async () => {
    if (!detail || !window.confirm('Hủy run này?')) return;
    try {
      await cancelHarnessRun(token, detail.id);
      await load();
      await openRun(detail.id);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className="space-y-2" data-testid="harness-runs">
      <div className="flex flex-wrap items-end gap-1.5">
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="glass-input rounded px-2 py-1 text-[11px]" data-testid="run-filter-status">
          <option value="">Mọi trạng thái</option>
          {['QUEUED', 'RUNNING', 'VERIFYING', 'WAITING_APPROVAL', 'WAITING_INPUT', 'SUCCEEDED', 'FAILED', 'BLOCKED', 'CANCELLED', 'INTERRUPTED'].map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        <select value={agentFilter} onChange={(e) => setAgentFilter(e.target.value)} className="glass-input rounded px-2 py-1 text-[11px]">
          <option value="">Mọi agent</option>
          {agents.map((a) => (
            <option key={a.id} value={a.agentId}>{a.agent?.role || a.agentId}</option>
          ))}
        </select>
        <label className="text-[10px] text-slate-400">Từ <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="glass-input ml-1 rounded px-1.5 py-1 text-[10.5px]" /></label>
        <label className="text-[10px] text-slate-400">Đến <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="glass-input ml-1 rounded px-1.5 py-1 text-[10.5px]" /></label>
        <button type="button" onClick={() => void load()} disabled={loading} className="glass-btn-secondary rounded px-2.5 py-1 text-[11px] disabled:opacity-50">
          {loading ? 'Đang tải…' : '🔄 Lọc'}
        </button>
      </div>
      {error && <ErrorBox message={error} />}
      {loading && runs.length === 0 && <LoadingBox label="Đang tải danh sách run…" />}
      {!loading && runs.length === 0 && <EmptyBox text="Chưa có run nào phù hợp." />}

      {runs.length > 0 && (
        <div className="grid min-w-0 grid-cols-1 gap-2 lg:grid-cols-[minmax(0,250px)_minmax(0,1fr)]">
          <div className="max-h-[380px] space-y-1 overflow-y-auto pr-0.5">
            {runs.map((run) => (
              <button
                key={run.id}
                type="button"
                onClick={() => setSelectedId(run.id)}
                data-testid={`run-row-${run.status}`}
                className={`w-full min-w-0 rounded-lg border p-2 text-left ${selectedId === run.id ? 'border-[#57BFC0] bg-[#57BFC0]/10' : 'border-white/10 bg-black/15 hover:border-slate-500/60'}`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="truncate text-[11px] font-bold text-white">{run.agent?.role || run.agentId}</span>
                  <span className={`shrink-0 rounded border px-1.5 py-0.5 text-[9px] ${badge(run.status)}`}>{run.status}</span>
                </div>
                <div className="mt-0.5 truncate text-[10px] text-slate-400">{run.skillKey || '—'} · {formatDate(run.createdAt)}</div>
                {run.errorCode && <div className="truncate text-[9.5px] text-rose-300">{run.errorCode}</div>}
              </button>
            ))}
          </div>

          <div className="min-w-0 rounded-xl border border-white/10 bg-black/15 p-2.5" data-testid="run-detail">
            {detailLoading && <LoadingBox label="Đang tải chi tiết run/trace…" />}
            {!detailLoading && detail && (
              <div className="space-y-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="break-words text-sm font-bold text-white">{detail.agent?.role} · {detail.skillKey}</div>
                    <div className="text-[10px] text-slate-500 break-all">Run ID: {detail.id}</div>
                    <div className="mt-1 break-words rounded bg-black/30 p-1.5 text-[10.5px] text-slate-300">Mục tiêu: {detail.goal}</div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    <span className={`rounded border px-1.5 py-0.5 text-[10px] ${badge(detail.status)}`}>{detail.status}</span>
                    {['RUNNING', 'QUEUED', 'VERIFYING', 'WAITING_APPROVAL', 'WAITING_INPUT'].includes(detail.status) && (
                      <button type="button" onClick={() => void cancelSelected()} className="rounded border border-rose-500/50 bg-rose-950/40 px-2 py-1 text-[10px] text-rose-100">
                        Hủy run
                      </button>
                    )}
                  </div>
                </div>

                {detail.errorCode && (
                  <div className="rounded border border-rose-500/40 bg-rose-950/30 p-2 text-[10.5px] text-rose-100">
                    Lỗi: <b>{detail.errorCode}</b> — {detail.errorReason}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-1.5 text-[10.5px] sm:grid-cols-4">
                  <div className="rounded border border-white/10 p-1.5">Token: <b>{detail.tokensIn}+{detail.tokensOut}</b></div>
                  <div className="rounded border border-white/10 p-1.5">Chi phí: <b>{money(detail.costUsd)}</b>{detail.estimatedCost ? ' (ước tính)' : ''}</div>
                  <div className="rounded border border-white/10 p-1.5">Bắt đầu: <b>{formatDate(detail.startedAt)}</b></div>
                  <div className="rounded border border-white/10 p-1.5">Kết thúc: <b>{formatDate(detail.finishedAt)}</b></div>
                </div>

                <div>
                  <div className="mb-1 text-[11px] font-bold text-white">Các bước ({detail.steps?.length || 0})</div>
                  <div className="space-y-1">
                    {(detail.steps || []).map((s: any) => (
                      <div key={s.id} className="rounded border border-white/10 bg-black/20 p-1.5 text-[10.5px] text-slate-300">
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <span className="font-bold text-slate-100">Bước {s.stepIndex} · {s.skillKey}</span>
                          <span className={`rounded border px-1.5 text-[9px] ${badge(s.status)}`}>{s.status}</span>
                        </div>
                        <div className="mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5">
                          <span>Model: <b className="text-slate-100">{s.model || '—'}</b></span>
                          <span>Token: {s.tokensIn}+{s.tokensOut}</span>
                          <span>Chi phí: {money(s.costUsd)}{s.estimated ? ' (ước tính)' : ''}</span>
                          <span>Độ trễ: {s.latencyMs ?? 0} ms</span>
                          <span>Verification: {s.verificationStatus || '—'}</span>
                          {s.errorCode && <span className="text-rose-300">Lỗi: {s.errorCode}</span>}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-1 text-[11px] font-bold text-white">Tool calls ({detail.toolCalls?.length || 0}, đã lọc)</div>
                  <div className="space-y-1">
                    {(detail.toolCalls || []).map((tc: any) => (
                      <div key={tc.id} className="rounded border border-white/10 p-1.5 text-[10px] text-slate-300">
                        <b className="text-slate-100">{tc.toolKey}</b> · {tc.status} · rủi ro {tc.riskLevel} {tc.requiresApproval ? '· cần duyệt' : ''}
                        <div className="break-words text-slate-400">{tc.resultSummary}</div>
                      </div>
                    ))}
                    {(detail.toolCalls?.length || 0) === 0 && <div className="text-[10px] text-slate-500">Không có tool call.</div>}
                  </div>
                </div>

                <div>
                  <div className="mb-1 text-[11px] font-bold text-white">Verification ({detail.verificationResults?.length || 0})</div>
                  {(detail.verificationResults || []).map((v: any) => (
                    <div key={v.id} className="mb-1 rounded border border-white/10 p-1.5 text-[10px] text-slate-300">
                      <span className={`mr-1 rounded border px-1 ${badge(v.status)}`}>{v.status}</span>
                      source: {v.source} · critic độc lập: {String(v.criticIndependent)} · {v.criticNote}
                      <pre className="mt-1 max-h-28 overflow-auto whitespace-pre-wrap break-all text-[9.5px] text-slate-400">{JSON.stringify(v.findings, null, 1)}</pre>
                    </div>
                  ))}
                </div>

                <div>
                  <div className="mb-1 text-[11px] font-bold text-white">Change sets & người duyệt</div>
                  {(detail.changeSets || []).map((cs: any) => (
                    <div key={cs.id} className="mb-1 rounded border border-white/10 p-1.5 text-[10.5px] text-slate-300">
                      <div className="flex flex-wrap items-center gap-1">
                        <b className="text-slate-100">{cs.title}</b>
                        <span className={`rounded border px-1 text-[9px] ${badge(cs.status)}`}>{cs.status}</span>
                        <span className={`rounded border px-1 text-[9px] ${badge(cs.riskLevel)}`}>{cs.riskLevel}</span>
                      </div>
                      {(cs.approvals || []).map((ap: any) => (
                        <div key={ap.id} className="mt-0.5 text-[10px] text-slate-400">
                          Duyệt bởi {ap.approverRole} · {ap.decision} · {formatDate(ap.createdAt)}{ap.reason ? ` — ${ap.reason}` : ''}
                        </div>
                      ))}
                    </div>
                  ))}
                </div>

                <div>
                  <div className="mb-1 text-[11px] font-bold text-white">Trace ({detail.traceEvents?.length || 0})</div>
                  <div className="max-h-64 space-y-1 overflow-auto rounded border border-white/10 bg-black/25 p-1.5">
                    {(detail.traceEvents || []).map((e: any) => (
                      <div key={e.id} className="border-b border-white/5 pb-1 text-[10px] last:border-0">
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <b className="text-sky-200">{e.kind}</b>
                          <span className="text-slate-500">{formatDate(e.createdAt)}</span>
                        </div>
                        {e.message && <div className="break-words text-slate-300">{e.message}</div>}
                        {e.data && <div className="break-all text-[9.5px] text-slate-500">{JSON.stringify(e.data)}</div>}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ===================== REGISTRY =====================
function AgentProfileCard({ profile, token, onSaved }: { profile: any; token?: string; onSaved: () => void }) {
  const [enabled, setEnabled] = useState(Boolean(profile.enabled));
  const [maxSteps, setMaxSteps] = useState(String(profile.maxSteps ?? 5));
  const [maxTokens, setMaxTokens] = useState(String(profile.maxTokens ?? 4000));
  const [maxCostUsd, setMaxCostUsd] = useState(String(profile.maxCostUsd ?? 0.5));
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const save = async () => {
    setSaving(true);
    setMsg(null);
    try {
      await updateHarnessAgent(token, profile.id, {
        enabled,
        maxSteps: Number(maxSteps),
        maxTokens: Number(maxTokens),
        maxCostUsd: Number(maxCostUsd),
      });
      setMsg('Đã lưu + ghi audit');
      onSaved();
    } catch (e) {
      setMsg(`Lỗi: ${(e as Error).message}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-w-0 rounded-xl glass-message-public p-2.5" data-testid={`registry-agent-${profile.agent?.role}`}>
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="min-w-0">
          <span className="font-bold text-white">{profile.agent?.role}</span>{' '}
          <span className="text-[10.5px] text-slate-400">{profile.agent?.realUserName} · #{profile.agent?.deskIndex}</span>
        </div>
        <label className="flex items-center gap-1 text-[10.5px] text-slate-300">
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} /> Bật
        </label>
      </div>
      <div className="mt-1 text-[10px] text-slate-400 break-words">
        Model var: <code className="text-slate-300">{profile.primaryModelVar}</code>
        {profile.fallbackModelVar ? <> · fallback <code className="text-slate-300">{profile.fallbackModelVar}</code></> : null}
      </div>
      <div className="mt-1 flex flex-wrap gap-1 text-[9.5px]">
        {(profile.skills || []).map((s: any) => (
          <span key={s.skillId} className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-300">{s.skill?.key}</span>
        ))}
      </div>
      <div className="mt-2 grid grid-cols-3 gap-1 text-[10px]">
        <label className="text-slate-400">Bước tối đa
          <input value={maxSteps} onChange={(e) => setMaxSteps(e.target.value)} type="number" className="glass-input mt-0.5 w-full rounded px-1.5 py-1 text-[10.5px]" />
        </label>
        <label className="text-slate-400">Token tối đa
          <input value={maxTokens} onChange={(e) => setMaxTokens(e.target.value)} type="number" className="glass-input mt-0.5 w-full rounded px-1.5 py-1 text-[10.5px]" />
        </label>
        <label className="text-slate-400">USD tối đa
          <input value={maxCostUsd} onChange={(e) => setMaxCostUsd(e.target.value)} type="number" step="0.01" className="glass-input mt-0.5 w-full rounded px-1.5 py-1 text-[10.5px]" />
        </label>
      </div>
      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1">
        <button type="button" disabled={saving} onClick={() => void save()} className="glass-btn-secondary rounded px-2.5 py-1 text-[10.5px] disabled:opacity-50">
          {saving ? 'Đang lưu…' : '💾 Lưu'}
        </button>
        {msg && <span className="break-words text-[9.5px] text-slate-400">{msg}</span>}
      </div>
    </div>
  );
}

function SkillRow({ skill, token, onSaved }: { skill: any; token?: string; onSaved: () => void }) {
  const [enabled, setEnabled] = useState(Boolean(skill.enabled));
  const [maxSteps, setMaxSteps] = useState(String(skill.maxSteps ?? 3));
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const save = async () => {
    setSaving(true);
    setMsg(null);
    try {
      await updateHarnessSkill(token, skill.id, { enabled, maxSteps: Number(maxSteps) });
      setMsg('Đã lưu');
      onSaved();
    } catch (e) {
      setMsg(`Lỗi: ${(e as Error).message}`);
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-black/15 p-2 text-[10.5px]">
      <div className="min-w-0">
        <b className="text-slate-100">{skill.key}</b> <span className="text-slate-400">{skill.name}</span>
        <div className="break-words text-[9.5px] text-slate-500">
          Tier {skill.modelTier} · rủi ro {skill.riskLevel} · tools: {(skill.allowedTools || []).join(', ')}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <label className="flex items-center gap-1 text-slate-300"><input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} /> Bật</label>
        <label className="text-slate-400">Bước <input type="number" value={maxSteps} onChange={(e) => setMaxSteps(e.target.value)} className="glass-input w-14 rounded px-1 py-0.5 text-[10px]" /></label>
        <button type="button" disabled={saving} onClick={() => void save()} className="glass-btn-secondary rounded px-2 py-0.5 text-[10px] disabled:opacity-50">Lưu</button>
        {msg && <span className="text-[9.5px] text-slate-400">{msg}</span>}
      </div>
    </div>
  );
}

function RegistrySection({ token, refreshKey }: { token?: string; refreshKey: number }) {
  const [profiles, setProfiles] = useState<any[]>([]);
  const [skills, setSkills] = useState<any[]>([]);
  const [tools, setTools] = useState<any[]>([]);
  const [routes, setRoutes] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [p, s, t, r] = await Promise.all([
        listHarnessAgents(token),
        listHarnessSkills(token),
        listHarnessTools(token),
        listHarnessModelRoutes(token),
      ]);
      setProfiles(p || []);
      setSkills(s || []);
      setTools(t || []);
      setRoutes(r || []);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  if (loading && profiles.length === 0) return <LoadingBox label="Đang tải registry…" />;
  if (error && profiles.length === 0) return <ErrorBox message={error} onRetry={load} />;

  return (
    <div className="space-y-3" data-testid="harness-registry">
      {error && <ErrorBox message={error} onRetry={load} />}
      <div>
        <div className="mb-1.5 text-xs font-bold text-white">AgentProfile ({profiles.length}) — chỉ dùng tên biến môi trường, không lưu API key</div>
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
          {profiles.map((p) => (
            <AgentProfileCard key={p.id} profile={p} token={token} onSaved={() => void load()} />
          ))}
        </div>
      </div>
      <div>
        <div className="mb-1.5 text-xs font-bold text-white">Kỹ năng ({skills.length})</div>
        <div className="space-y-1.5">
          {skills.map((s) => (
            <SkillRow key={s.id} skill={s} token={token} onSaved={() => void load()} />
          ))}
        </div>
      </div>
      <div className="grid grid-cols-1 gap-2 lg:grid-cols-2">
        <div className="min-w-0 rounded-xl glass-message-public p-2.5">
          <div className="mb-1 text-xs font-bold text-white">Tool ({tools.length})</div>
          {tools.map((t) => (
            <div key={t.id} className="break-words border-b border-white/5 py-1 text-[10.5px] text-slate-300 last:border-0">
              <b>{t.key}</b> · {t.name} {t.requiresApproval ? '· cần duyệt' : ''}
              <div className="text-[9.5px] text-slate-500">{(t.allowedOperations || t.operations || []).join?.(', ') || t.description || ''}</div>
            </div>
          ))}
        </div>
        <div className="min-w-0 rounded-xl glass-message-public p-2.5">
          <div className="mb-1 text-xs font-bold text-white">Model route ({routes.length}) — biến môi trường</div>
          {routes.map((r) => (
            <div key={r.id} className="break-words border-b border-white/5 py-1 text-[10.5px] text-slate-300 last:border-0">
              <b>{r.key}</b> · primary <code>{r.primaryModelVar}</code> · fallback <code>{r.fallbackModelVar || '—'}</code> · max {r.maxTokens}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ===================== BUDGET / COST =====================
function BudgetSection({ token, refreshKey }: { token?: string; refreshKey: number }) {
  const [budgets, setBudgets] = useState<any[]>([]);
  const [costs, setCosts] = useState<any[]>([]);
  const [overview, setOverview] = useState<any | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'ok' | 'error'; message: string } | null>(null);
  const [scope, setScope] = useState('DAY');
  const [scopeKey, setScopeKey] = useState(new Date().toISOString().slice(0, 10));
  const [limitTokens, setLimitTokens] = useState('100000');
  const [limitCostUsd, setLimitCostUsd] = useState('1');
  const [alertThreshold, setAlertThreshold] = useState('0.8');
  const [enabled, setEnabled] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [b, c, o] = await Promise.all([
        listHarnessBudgets(token),
        listHarnessCosts(token, { limit: 40 }),
        fetchHarnessOverview(token),
      ]);
      setBudgets(b || []);
      setCosts(c || []);
      setOverview(o);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const submit = async () => {
    if (!scopeKey.trim()) {
      setNotice({ type: 'error', message: 'scopeKey là bắt buộc' });
      return;
    }
    setSaving(true);
    setNotice(null);
    try {
      await upsertHarnessBudget(token, {
        scope,
        scopeKey: scopeKey.trim(),
        limitTokens: limitTokens === '' ? null : Number(limitTokens),
        limitCostUsd: limitCostUsd === '' ? null : Number(limitCostUsd),
        alertThreshold: Number(alertThreshold),
        enabled,
      });
      setNotice({ type: 'ok', message: 'Đã lưu ngân sách + ghi audit' });
      await load();
    } catch (e) {
      setNotice({ type: 'error', message: (e as Error).message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-2" data-testid="harness-budget">
      {notice && (
        <div className={`rounded-xl border p-2 text-[11px] ${notice.type === 'ok' ? 'border-emerald-500/50 bg-emerald-950/40 text-emerald-100' : 'border-rose-500/50 bg-rose-950/50 text-rose-100'}`}>
          {notice.type === 'ok' ? '✅ ' : '⚠️ '}{notice.message}
        </div>
      )}
      {error && <ErrorBox message={error} onRetry={load} />}
      {overview && (
        <div className="grid grid-cols-2 gap-2 text-[11px]">
          <div className="rounded-xl glass-message-public p-2.5">
            <div className="text-slate-400">Hôm nay</div>
            <div className="text-lg font-bold text-white">{(overview.costs?.today?.tokens ?? 0).toLocaleString('vi-VN')} token</div>
            <div className="text-slate-300">{money(overview.costs?.today?.costUsd)} {overview.costs?.today?.estimated ? '(ước tính)' : ''}</div>
          </div>
          <div className="rounded-xl glass-message-public p-2.5">
            <div className="text-slate-400">Tháng này</div>
            <div className="text-lg font-bold text-white">{(overview.costs?.month?.tokens ?? 0).toLocaleString('vi-VN')} token</div>
            <div className="text-slate-300">{money(overview.costs?.month?.costUsd)} {overview.costs?.month?.estimated ? '(ước tính)' : ''}</div>
          </div>
        </div>
      )}
      {loading && budgets.length === 0 && <LoadingBox label="Đang tải ngân sách…" />}
      <div className="space-y-1.5">
        {budgets.map((b) => {
          const pct = Math.min(100, Math.round(Math.max(Number(b.tokenPct || 0), Number(b.costPct || 0)) * 100));
          return (
            <div key={b.id} className="min-w-0 rounded-xl glass-message-public p-2.5" data-testid="budget-row">
              <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
                <span className="break-words font-bold text-white">{b.scope} · {b.scopeKey}</span>
                <span className={`rounded border px-1.5 py-0.5 text-[9.5px] ${badge(b.status)}`}>{b.status}</span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded bg-slate-800">
                <div className={`h-full rounded ${b.status === 'exceeded' ? 'bg-rose-400' : b.status === 'warning' ? 'bg-amber-400' : 'bg-emerald-400'}`} style={{ width: `${pct}%` }} />
              </div>
              <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-slate-400">
                <span>Token: {(b.usedTokens || 0).toLocaleString('vi-VN')} / {b.limitTokens != null ? Number(b.limitTokens).toLocaleString('vi-VN') : '∞'}</span>
                <span>Chi phí: {money(b.usedCostUsd)} / {b.limitCostUsd != null ? money(b.limitCostUsd) : '∞'}{b.estimated ? ' · ước tính' : ''}</span>
                <span>Ngưỡng cảnh báo: {Math.round((b.alertThreshold || 0.8) * 100)}%</span>
                <span>{b.enabled ? 'Đang bật' : 'Đang tắt'}</span>
              </div>
            </div>
          );
        })}
        {!loading && budgets.length === 0 && <EmptyBox text="Chưa cấu hình trần ngân sách nào." />}
      </div>

      <div className="rounded-xl glass-message-public p-2.5">
        <div className="mb-1.5 text-xs font-bold text-white">Thêm / sửa trần ngân sách (chỉ Giám đốc)</div>
        <div className="grid grid-cols-2 gap-1.5 text-[10px] sm:grid-cols-3">
          <label className="text-slate-400">Scope
            <select value={scope} onChange={(e) => setScope(e.target.value)} className="glass-input mt-0.5 w-full rounded px-1.5 py-1 text-[10.5px]">
              {['RUN', 'AGENT', 'DAY', 'MONTH'].map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </label>
          <label className="text-slate-400">scopeKey (runId / agentId / YYYY-MM-DD / YYYY-MM)
            <input value={scopeKey} onChange={(e) => setScopeKey(e.target.value)} className="glass-input mt-0.5 w-full rounded px-1.5 py-1 text-[10.5px]" />
          </label>
          <label className="text-slate-400">Token tối đa
            <input value={limitTokens} onChange={(e) => setLimitTokens(e.target.value)} type="number" className="glass-input mt-0.5 w-full rounded px-1.5 py-1 text-[10.5px]" />
          </label>
          <label className="text-slate-400">USD tối đa
            <input value={limitCostUsd} onChange={(e) => setLimitCostUsd(e.target.value)} type="number" step="0.01" className="glass-input mt-0.5 w-full rounded px-1.5 py-1 text-[10.5px]" />
          </label>
          <label className="text-slate-400">Ngưỡng cảnh báo (0..1)
            <input value={alertThreshold} onChange={(e) => setAlertThreshold(e.target.value)} type="number" step="0.05" className="glass-input mt-0.5 w-full rounded px-1.5 py-1 text-[10.5px]" />
          </label>
          <label className="flex items-end gap-1 pb-1 text-slate-300">
            <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} /> Bật
          </label>
        </div>
        <button type="button" disabled={saving} onClick={() => void submit()} className="glass-btn-secondary mt-2 rounded px-2.5 py-1 text-[10.5px] disabled:opacity-50">
          {saving ? 'Đang lưu…' : '💾 Lưu ngân sách'}
        </button>
      </div>

      <div className="rounded-xl glass-message-public p-2.5">
        <div className="mb-1 text-xs font-bold text-white">Chi phí gần đây ({costs.length})</div>
        <div className="max-h-48 space-y-1 overflow-auto">
          {costs.map((c) => (
            <div key={c.id} className="flex flex-wrap justify-between gap-1 border-b border-white/5 py-0.5 text-[10px] text-slate-300">
              <span>{formatDate(c.createdAt)} · {c.model || 'model?'} · {c.tokensIn}+{c.tokensOut} tok{c.estimated ? ' · ước tính' : ''}</span>
              <span>{money(c.costUsd)}</span>
            </div>
          ))}
          {costs.length === 0 && <div className="text-[10px] text-slate-500">Chưa có bản ghi chi phí.</div>}
        </div>
      </div>
    </div>
  );
}

// ===================== PROJECT MEMORY =====================
function MemorySection({ token, refreshKey }: { token?: string; refreshKey: number }) {
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [type, setType] = useState('CLUB_INFO');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [source, setSource] = useState('CLB');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setItems((await listHarnessMemory(token)) || []);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const run = async (label: string, fn: () => Promise<any>) => {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      await fn();
      setNotice(`${label}: thành công`);
      await load();
    } catch (e) {
      setNotice(`${label} thất bại: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2" data-testid="harness-memory">
      <div className="rounded-xl border border-amber-500/50 bg-amber-950/30 p-2.5 text-[10.5px] text-amber-100" data-testid="memory-demo-warning">
        ⚠️ <b>Lưu ý knowledge.md mẫu:</b> nội dung mẫu shop cá / dữ liệu mẫu (isDemo) <b>chưa được dùng cho CLB</b> trong kiểm chứng hay prompt.
        Chỉ mục đã duyệt, còn hiệu lực và <code>isDemo=false</code> mới được dùng. Hãy thay bằng nội dung CLB thật rồi duyệt.
      </div>
      {notice && <div className="rounded-xl border border-slate-500/40 bg-black/20 p-2 text-[10.5px] text-slate-200">{notice}</div>}
      {error && <ErrorBox message={error} onRetry={load} />}
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            if (window.confirm('Nhập knowledge.md hiện tại dưới dạng MẪU (isDemo, chờ duyệt)?')) {
              void run('Nhập knowledge mẫu', () => importKnowledgeSample(token));
            }
          }}
          className="glass-btn-secondary rounded px-2.5 py-1 text-[10.5px] disabled:opacity-50"
        >
          📥 Nhập knowledge.md (mẫu)
        </button>
        <button type="button" onClick={() => void load()} disabled={loading} className="glass-btn-secondary rounded px-2.5 py-1 text-[10.5px] disabled:opacity-50">
          {loading ? 'Đang tải…' : '🔄 Làm mới'}
        </button>
      </div>

      {loading && items.length === 0 && <LoadingBox label="Đang tải ProjectMemory…" />}
      {items.map((m) => (
        <div key={m.id} className="min-w-0 rounded-xl glass-message-public p-2.5" data-testid="memory-row">
          <div className="flex flex-wrap items-start justify-between gap-1.5">
            <div className="min-w-0">
              <div className="break-words text-xs font-bold text-white">{m.title}</div>
              <div className="mt-0.5 flex flex-wrap gap-1 text-[9.5px]">
                <span className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-300">{m.type}</span>
                <span className={`rounded border px-1.5 py-0.5 ${badge(m.status)}`}>{m.status}</span>
                {m.isDemo && <span className="rounded border border-amber-500/60 bg-amber-950/50 px-1.5 py-0.5 text-amber-200">MẪU · không dùng cho CLB</span>}
                <span className="text-slate-500">nguồn: {m.source}</span>
              </div>
            </div>
          </div>
          <pre className="mt-1.5 max-h-28 overflow-auto whitespace-pre-wrap break-words rounded bg-black/25 p-1.5 text-[10px] text-slate-300">{m.content}</pre>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {m.status !== 'APPROVED' && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void run('Duyệt bộ nhớ', () => approveHarnessMemory(token, m.id))}
                className="rounded border border-emerald-500/50 bg-emerald-950/40 px-2 py-0.5 text-[10px] text-emerald-100 disabled:opacity-50"
              >
                ✅ Duyệt
              </button>
            )}
            {m.isDemo && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void run('Đánh dấu nội dung CLB thật', () => updateHarnessMemory(token, m.id, { isDemo: false }))}
                className="rounded border border-sky-500/50 bg-sky-950/40 px-2 py-0.5 text-[10px] text-sky-100 disabled:opacity-50"
              >
                🏷️ Đánh dấu là nội dung CLB thật (chờ duyệt lại)
              </button>
            )}
            {m.status !== 'ARCHIVED' && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void run('Archive bộ nhớ', () => archiveHarnessMemory(token, m.id))}
                className="rounded border border-rose-500/50 bg-rose-950/40 px-2 py-0.5 text-[10px] text-rose-100 disabled:opacity-50"
              >
                🗄️ Archive
              </button>
            )}
          </div>
        </div>
      ))}
      {!loading && items.length === 0 && <EmptyBox text="Chưa có mục ProjectMemory nào. Nhập knowledge.md mẫu hoặc tạo nội dung CLB thật bên dưới." />}

      <div className="rounded-xl glass-message-public p-2.5">
        <div className="mb-1.5 text-xs font-bold text-white">Tạo mục CLB thật (isDemo=false, chờ duyệt)</div>
        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
          <select value={type} onChange={(e) => setType(e.target.value)} className="glass-input rounded px-1.5 py-1 text-[10.5px]">
            {['CLUB_INFO', 'DECISION', 'FORBIDDEN', 'BRAND_VOICE', 'PAST_POST', 'MEETING_MINUTES', 'FAQ'].map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Tiêu đề" className="glass-input rounded px-1.5 py-1 text-[10.5px]" />
          <input value={source} onChange={(e) => setSource(e.target.value)} placeholder="Nguồn" className="glass-input rounded px-1.5 py-1 text-[10.5px]" />
        </div>
        <textarea value={content} onChange={(e) => setContent(e.target.value)} rows={3} placeholder="Nội dung thật của CLB…" className="glass-input mt-1.5 w-full rounded p-1.5 text-[10.5px]" />
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            if (!title.trim() || !content.trim()) {
              setNotice('Tiêu đề và nội dung là bắt buộc');
              return;
            }
            void run('Tạo bộ nhớ', async () => {
              await createHarnessMemory(token, { type, title, content, source, isDemo: false });
              setTitle('');
              setContent('');
            });
          }}
          className="glass-btn-secondary mt-1.5 rounded px-2.5 py-1 text-[10.5px] disabled:opacity-50"
        >
          💾 Tạo mục (chờ duyệt)
        </button>
      </div>
    </div>
  );
}

// ===================== AUDIT =====================
function AuditSection({ token, refreshKey }: { token?: string; refreshKey: number }) {
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actorId, setActorId] = useState('');
  const [action, setAction] = useState('');
  const [targetType, setTargetType] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const rows = await listHarnessAuditLogs(token, {
        actorId,
        action,
        targetType,
        from: fromDate ? new Date(`${fromDate}T00:00:00`).toISOString() : undefined,
        to: toDate ? new Date(`${toDate}T23:59:59`).toISOString() : undefined,
        limit: 200,
      });
      setLogs(rows || []);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [token, actorId, action, targetType, fromDate, toDate]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  return (
    <div className="space-y-2" data-testid="harness-audit">
      <div className="flex flex-wrap items-end gap-1.5">
        <input value={actorId} onChange={(e) => setActorId(e.target.value)} placeholder="actorId" className="glass-input w-32 rounded px-2 py-1 text-[10.5px]" />
        <input value={action} onChange={(e) => setAction(e.target.value)} placeholder="action (vd: changeset)" className="glass-input w-40 rounded px-2 py-1 text-[10.5px]" />
        <input value={targetType} onChange={(e) => setTargetType(e.target.value)} placeholder="targetType" className="glass-input w-32 rounded px-2 py-1 text-[10.5px]" />
        <label className="text-[10px] text-slate-400">Từ <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="glass-input ml-1 rounded px-1.5 py-1 text-[10.5px]" /></label>
        <label className="text-[10px] text-slate-400">Đến <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="glass-input ml-1 rounded px-1.5 py-1 text-[10.5px]" /></label>
        <button type="button" onClick={() => void load()} disabled={loading} className="glass-btn-secondary rounded px-2.5 py-1 text-[10.5px] disabled:opacity-50">
          {loading ? 'Đang tải…' : '🔄 Lọc'}
        </button>
      </div>
      {error && <ErrorBox message={error} onRetry={load} />}
      {loading && logs.length === 0 && <LoadingBox label="Đang tải audit log…" />}
      {!loading && logs.length === 0 && <EmptyBox text="Không có bản ghi audit phù hợp." />}
      <div className="space-y-1">
        {logs.map((l) => (
          <div key={l.id} className="min-w-0 rounded-lg border border-white/10 bg-black/15 p-1.5 text-[10px] text-slate-300" data-testid="audit-row">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <span className="break-words font-bold text-slate-100">{l.action}</span>
              <span className="text-slate-500">{formatDate(l.createdAt)}</span>
            </div>
            <div className="break-words text-slate-400">
              {l.actorRole || 'system'} {l.actorId ? `(${l.actorId})` : ''} → {l.targetType}:{l.targetId || '—'}
            </div>
            {l.metadata && <div className="break-all text-[9.5px] text-slate-500">{JSON.stringify(l.metadata)}</div>}
          </div>
        ))}
      </div>
    </div>
  );
}

export function HarnessAdminConsole() {
  const auth = useOfficeStore((s) => s.auth);
  const refreshNonce = useOfficeStore((s) => s.harnessRefreshNonce);
  const [section, setSection] = useState<Section>('overview');
  const token = auth?.token || undefined;

  return (
    <div className="min-w-0 space-y-3" data-testid="harness-admin-console">
      <div className="flex flex-wrap gap-1 rounded-xl glass-tabs p-1">
        {SECTIONS.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => setSection(s.id)}
            data-testid={`harness-tab-${s.id}`}
            className={`min-w-0 rounded-lg px-2 py-1.5 text-[10.5px] font-bold transition-colors ${
              section === s.id ? 'bg-[#57BFC0] text-[#17263A]' : 'text-slate-300 hover:bg-[#22364A]'
            }`}
          >
            <span className="break-words">{s.label}</span>
          </button>
        ))}
      </div>

      {section === 'overview' && <OverviewSection token={token} refreshKey={refreshNonce} />}
      {section === 'approvals' && <ApprovalsSection token={token} refreshKey={refreshNonce} />}
      {section === 'runs' && <RunsSection token={token} refreshKey={refreshNonce} />}
      {section === 'registry' && <RegistrySection token={token} refreshKey={refreshNonce} />}
      {section === 'budget' && <BudgetSection token={token} refreshKey={refreshNonce} />}
      {section === 'memory' && <MemorySection token={token} refreshKey={refreshNonce} />}
      {section === 'audit' && <AuditSection token={token} refreshKey={refreshNonce} />}
    </div>
  );
}
