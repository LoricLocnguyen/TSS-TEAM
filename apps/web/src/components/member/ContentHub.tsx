import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { CONTENT_STAGES, CONTENT_STAGE_LABELS } from '@clb/shared';
import { useOfficeStore } from '../../stores/officeStore';
import {
  bulkApproveContent,
  createContentCaptionRun,
  createContentEntry,
  critiqueContentEntry,
  fetchContentCalendar,
  fetchContentFilters,
  getContentEntry,
  listContentEntries,
  moveContentEntry,
  suggestContentPlan,
  updateContentEntry,
} from '../../services/contentApi';
import {
  applyHarnessChangeSet,
  approveHarnessChangeSet,
  getHarnessChangeSet,
  listHarnessChangeSets,
  newIdempotencyKey,
  undoHarnessChangeSet,
} from '../../services/harnessApi';

function fmtBkk(value?: string | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('vi-VN', { timeZone: 'Asia/Bangkok', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}
function bkkToday(): string {
  return new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
}
function addDays(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
function statusTone(status: string): string {
  if (['PASS', 'APPROVED', 'APPLIED', 'PUBLISHED', 'MEASURED'].includes(status)) return 'border-emerald-400/50 bg-emerald-950/50 text-emerald-100';
  if (['BLOCK', 'BLOCKED', 'FAILED', 'REJECTED'].includes(status)) return 'border-rose-400/50 bg-rose-950/50 text-rose-100';
  if (['WARNING', 'PENDING_APPROVAL', 'PARTIALLY_APPROVED', 'VERIFY', 'WAITING_APPROVAL'].includes(status)) return 'border-amber-400/50 bg-amber-950/50 text-amber-100';
  return 'border-slate-500/50 bg-slate-900/50 text-slate-200';
}

export function ContentHub() {
  const auth = useOfficeStore((s) => s.auth);
  const setActiveMemberTab = useOfficeStore((s) => s.setActiveMemberTab);
  const token = auth?.token || undefined;
  const isDirector = String(auth?.role || '') === 'DIRECTOR';
  const canApprove = isDirector || String(auth?.role || '') === 'CONTENT';

  const [view, setView] = useState<'kanban' | 'calendar'>('kanban');
  const [entries, setEntries] = useState<any[]>([]);
  const [calendar, setCalendar] = useState<any | null>(null);
  const [filters, setFilters] = useState<any>({ stages: CONTENT_STAGES, channels: [], pillars: [], agents: [] });
  const [channelFilter, setChannelFilter] = useState('');
  const [pillarFilter, setPillarFilter] = useState('');
  const [agentFilter, setAgentFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [showDemo, setShowDemo] = useState(false);
  const [calMode, setCalMode] = useState<'week' | 'month'>('week');
  const [calDate, setCalDate] = useState(bkkToday());
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'error'; message: string } | null>(null);
  const [dragOverStage, setDragOverStage] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [newCard, setNewCard] = useState({ title: '', channel: 'facebook', pillar: '', scheduledAt: '', brief: '', caption: '' });
  const [creating, setCreating] = useState(false);

  const [detailId, setDetailId] = useState<string | null>(null);
  const [detail, setDetail] = useState<any | null>(null);
  const [linkedChangeSet, setLinkedChangeSet] = useState<any | null>(null);
  const [detailBusy, setDetailBusy] = useState(false);
  const [editForm, setEditForm] = useState<any>({ title: '', caption: '', brief: '', channel: '', pillar: '', scheduledAt: '' });
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [publishNote, setPublishNote] = useState('Đã đăng thủ công trên fanpage (ghi nhận bởi người có quyền)');
  const [metricsNote, setMetricsNote] = useState('Đo thủ công: số liệu nhập từ báo cáo kênh, chưa kết nối API');

  const [planOpen, setPlanOpen] = useState(false);
  const [planForm, setPlanForm] = useState({ count: 3, pillar: '', channel: 'facebook', weekStart: bkkToday() });
  const [planBusy, setPlanBusy] = useState(false);
  const [planResult, setPlanResult] = useState<any | null>(null);
  const [planError, setPlanError] = useState<string | null>(null);

  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkRows, setBulkRows] = useState<any[]>([]);
  const [bulkSelection, setBulkSelection] = useState<Record<string, { checked: boolean; keys: string[] }>>({});
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkNotice, setBulkNotice] = useState<string | null>(null);

  const demoParam = isDirector && showDemo ? 'true' : undefined;

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      if (view === 'kanban') {
        const rows = await listContentEntries(token, {
          channel: channelFilter,
          pillar: pillarFilter,
          agentId: agentFilter,
          status: statusFilter,
          isDemo: demoParam,
        });
        setEntries(rows || []);
      } else {
        const data = await fetchContentCalendar(token, {
          view: calMode,
          date: calDate,
          channel: channelFilter,
          pillar: pillarFilter,
          agentId: agentFilter,
          status: statusFilter,
          isDemo: demoParam,
        });
        setCalendar(data);
      }
    } catch (e) {
      setNotice({ type: 'error', message: `Không tải được nội dung: ${(e as Error).message}` });
    } finally {
      setLoading(false);
    }
  }, [token, view, channelFilter, pillarFilter, agentFilter, statusFilter, demoParam, calMode, calDate]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!token) return;
    fetchContentFilters(token).then((f) => setFilters(f || {})).catch(() => undefined);
  }, [token]);

  const overdueList = useMemo(() => {
    if (view === 'calendar' && calendar?.overdue) return calendar.overdue;
    return entries.filter((e) => e.overdue);
  }, [entries, calendar, view]);

  const loadDetail = useCallback(
    async (id: string, linkedCsId?: string | null) => {
      if (!token) return;
      try {
        const d = await getContentEntry(token, id);
        setDetail(d);
        setEditForm({
          title: d.title || '',
          caption: d.caption || '',
          brief: d.brief || '',
          channel: d.channel || '',
          pillar: d.pillar || '',
          scheduledAt: d.scheduledAt ? new Date(d.scheduledAt).toISOString().slice(0, 16) : '',
        });
        const csId = linkedCsId || d.sourceChangeSetId || null;
        if (csId) {
          const cs = await getHarnessChangeSet(token, csId).catch(() => d.changeSet || null);
          setLinkedChangeSet(cs);
          setSelectedKeys((cs?.items || []).map((i: any) => i.itemKey));
        } else {
          setLinkedChangeSet(null);
          setSelectedKeys([]);
        }
      } catch (e) {
        setNotice({ type: 'error', message: `Không tải được thẻ: ${(e as Error).message}` });
      }
    },
    [token],
  );

  const openDetail = async (id: string) => {
    setDetailId(id);
    setLinkedChangeSet(null);
    await loadDetail(id, null);
  };

  const doMove = async (id: string, toStatus: string) => {
    if (!token) return;
    setNotice(null);
    try {
      const body: Record<string, unknown> = { toStatus };
      if (toStatus === 'PUBLISHED') {
        body.manual = true;
        body.publishedNote = publishNote;
      }
      if (toStatus === 'MEASURED') {
        body.manual = true;
        body.metricsNote = metricsNote;
      }
      await moveContentEntry(token, id, body);
      setNotice({ type: 'ok', message: `Đã chuyển thẻ sang ${CONTENT_STAGE_LABELS[toStatus as keyof typeof CONTENT_STAGE_LABELS] || toStatus} (ghi ContentColumnLog + audit).` });
      await load();
      if (detailId === id) await loadDetail(id, linkedChangeSet?.id || null);
    } catch (e) {
      setNotice({ type: 'error', message: `Không chuyển được cột: ${(e as Error).message}` });
    }
  };

  const handleCreate = async () => {
    if (!token) return;
    if (!newCard.title.trim()) {
      setNotice({ type: 'error', message: 'Tiêu đề không được rỗng.' });
      return;
    }
    setCreating(true);
    setNotice(null);
    try {
      const body: Record<string, unknown> = {
        title: newCard.title.trim(),
        channel: newCard.channel || null,
        pillar: newCard.pillar || null,
        brief: newCard.brief || null,
        caption: newCard.caption || '',
        isDemo: isDirector ? showDemo : false,
      };
      if (newCard.scheduledAt) body.scheduledAt = new Date(newCard.scheduledAt).toISOString();
      const created = await createContentEntry(token, body);
      setCreateOpen(false);
      setNewCard({ title: '', channel: 'facebook', pillar: '', scheduledAt: '', brief: '', caption: '' });
      setNotice({ type: 'ok', message: `Đã tạo thẻ "${created.title}" ở cột Ý tưởng.` });
      await load();
    } catch (e) {
      setNotice({ type: 'error', message: `Tạo thẻ thất bại: ${(e as Error).message}` });
    } finally {
      setCreating(false);
    }
  };

  const saveDetail = async () => {
    if (!token || !detail) return;
    setDetailBusy(true);
    setNotice(null);
    try {
      await updateContentEntry(token, detail.id, {
        title: editForm.title,
        caption: editForm.caption,
        brief: editForm.brief,
        channel: editForm.channel || null,
        pillar: editForm.pillar || null,
        scheduledAt: editForm.scheduledAt ? new Date(editForm.scheduledAt).toISOString() : null,
      });
      setNotice({ type: 'ok', message: 'Đã lưu thẻ.' });
      await loadDetail(detail.id, linkedChangeSet?.id || null);
      await load();
    } catch (e) {
      setNotice({ type: 'error', message: `Lưu thẻ thất bại: ${(e as Error).message}` });
    } finally {
      setDetailBusy(false);
    }
  };

  const runCritique = async () => {
    if (!token || !detail) return;
    setDetailBusy(true);
    setNotice(null);
    try {
      await critiqueContentEntry(token, detail.id, {});
      setNotice({ type: 'ok', message: 'Agent phản biện đã chấm 6 tiêu chí và gắn vào thẻ.' });
      await loadDetail(detail.id, linkedChangeSet?.id || null);
      await load();
    } catch (e) {
      setNotice({ type: 'error', message: `Phản biện lỗi: ${(e as Error).message}` });
    } finally {
      setDetailBusy(false);
    }
  };

  const runAiCaption = async () => {
    if (!token || !detail) return;
    setDetailBusy(true);
    setNotice(null);
    try {
      const contentAgent = (filters.agents || []).find((a: any) => a.role === 'CONTENT');
      const agentId = contentAgent?.id || auth?.agentId;
      if (!agentId) throw new Error('Không tìm thấy agent Content.');
      if (!isDirector && auth?.role !== 'CONTENT') throw new Error('Chỉ Giám đốc hoặc thành viên Content được chạy agent Content.');
      const run = await createContentCaptionRun(token, {
        agentId,
        brief: detail.brief || detail.title,
        title: detail.title,
        channel: detail.channel || 'facebook',
        targetId: detail.id,
      });
      const cs = run?.changeSets?.[0] || null;
      if (!cs) {
        throw new Error(run?.errorCode ? `${run.errorCode}: ${run.errorReason || ''}` : 'Run không tạo được change set (kiểm tra model/FreeLLMAPI).');
      }
      const loadedCs = await getHarnessChangeSet(token, cs.id).catch(() => cs);
      setLinkedChangeSet(loadedCs);
      setSelectedKeys((loadedCs.items || []).map((i: any) => i.itemKey));
      setNotice({ type: 'ok', message: `Harness đã tạo change set ${cs.id} (${cs.verificationStatus}); chờ duyệt.` });
      await loadDetail(detail.id, cs.id);
      await load();
    } catch (e) {
      setNotice({ type: 'error', message: `AI đề xuất caption: ${(e as Error).message}` });
    } finally {
      setDetailBusy(false);
    }
  };

  const refreshLinked = async () => {
    if (!token) return;
    let csId = linkedChangeSet?.id || null;
    if (csId) {
      const cs = await getHarnessChangeSet(token, csId).catch(() => null);
      if (cs) setLinkedChangeSet(cs);
    }
    if (detailId) await loadDetail(detailId, csId);
    await load();
  };

  const approveLinked = async (mode: 'full' | 'partial') => {
    if (!token || !linkedChangeSet) return;
    if (mode === 'partial' && selectedKeys.length === 0) {
      setNotice({ type: 'error', message: 'Chọn ít nhất một mục để duyệt một phần.' });
      return;
    }
    setDetailBusy(true);
    setNotice(null);
    try {
      await approveHarnessChangeSet(
        token,
        linkedChangeSet.id,
        mode === 'partial' ? { mode: 'partial', itemKeys: selectedKeys } : { mode: 'full' },
        newIdempotencyKey(),
      );
      setNotice({ type: 'ok', message: mode === 'partial' ? `Đã duyệt một phần (${selectedKeys.length} mục).` : 'Đã duyệt toàn bộ change set.' });
      await refreshLinked();
    } catch (e) {
      setNotice({ type: 'error', message: `Duyệt thất bại: ${(e as Error).message}` });
    } finally {
      setDetailBusy(false);
    }
  };

  const applyLinked = async () => {
    if (!token || !linkedChangeSet) return;
    setDetailBusy(true);
    setNotice(null);
    try {
      await applyHarnessChangeSet(token, linkedChangeSet.id, newIdempotencyKey());
      setNotice({ type: 'ok', message: 'Đã áp dụng change set; thẻ/lịch đã cập nhật.' });
      await refreshLinked();
    } catch (e) {
      setNotice({ type: 'error', message: `Áp dụng thất bại: ${(e as Error).message}` });
    } finally {
      setDetailBusy(false);
    }
  };

  const undoLinked = async () => {
    if (!token || !linkedChangeSet) return;
    setDetailBusy(true);
    setNotice(null);
    try {
      await undoHarnessChangeSet(token, linkedChangeSet.id, newIdempotencyKey());
      setNotice({ type: 'ok', message: 'Đã hoàn tác change set; thẻ trở về trạng thái trước đó.' });
      await refreshLinked();
    } catch (e) {
      setNotice({ type: 'error', message: `Hoàn tác thất bại: ${(e as Error).message}` });
    } finally {
      setDetailBusy(false);
    }
  };

  const handleSuggestPlan = async () => {
    if (!token) return;
    setPlanBusy(true);
    setPlanError(null);
    setPlanResult(null);
    try {
      const res = await suggestContentPlan(token, {
        count: Number(planForm.count) || 3,
        pillar: planForm.pillar,
        channel: planForm.channel,
        weekStart: planForm.weekStart,
        isDemo: isDirector ? showDemo : false,
      });
      setPlanResult(res);
    } catch (e) {
      setPlanError((e as Error).message);
    } finally {
      setPlanBusy(false);
    }
  };

  const openBulk = async () => {
    if (!token) return;
    setBulkOpen(true);
    setBulkNotice(null);
    try {
      const rows = await listHarnessChangeSets(token, { status: 'PENDING_APPROVAL', limit: 100 });
      setBulkRows(rows || []);
      const sel: Record<string, { checked: boolean; keys: string[] }> = {};
      for (const cs of rows || []) sel[cs.id] = { checked: false, keys: (cs.items || []).map((i: any) => i.itemKey) };
      setBulkSelection(sel);
    } catch (e) {
      setBulkNotice(`Không tải được hàng đợi: ${(e as Error).message}`);
    }
  };

  const submitBulk = async () => {
    if (!token) return;
    const items = Object.entries(bulkSelection)
      .filter(([, v]) => v.checked && v.keys.length > 0)
      .map(([id, v]) => ({ changeSetId: id, itemKeys: v.keys }));
    if (items.length === 0) {
      setBulkNotice('Chọn ít nhất một bài sau khi xem trước từng bài. Không duyệt mù toàn bộ.');
      return;
    }
    setBulkBusy(true);
    setBulkNotice(null);
    try {
      const res = await bulkApproveContent(token, { previewed: true, items });
      setBulkNotice(`Đã duyệt ${res.approved} bài đã chọn (có xem trước từng bài).`);
      const rows = await listHarnessChangeSets(token, { status: 'PENDING_APPROVAL', limit: 100 });
      setBulkRows(rows || []);
      const sel: Record<string, { checked: boolean; keys: string[] }> = {};
      for (const cs of rows || []) sel[cs.id] = { checked: false, keys: (cs.items || []).map((i: any) => i.itemKey) };
      setBulkSelection(sel);
      await load();
    } catch (e) {
      setBulkNotice(`Duyệt hàng loạt thất bại: ${(e as Error).message}`);
    } finally {
      setBulkBusy(false);
    }
  };

  const renderCard = (entry: any) => (
    <div
      key={entry.id}
      draggable
      data-testid={`content-card-${entry.id}`}
      style={{ touchAction: 'none' }}
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', entry.id);
        e.dataTransfer.effectAllowed = 'move';
      }}
      onClick={() => void openDetail(entry.id)}
      className={`cursor-grab rounded-xl border bg-[#122033] p-2 text-left shadow-sm transition hover:border-[#57BFC0] active:cursor-grabbing ${entry.overdue ? 'border-amber-500/70' : 'border-white/10'}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-1">
        <span className="break-words text-[11.5px] font-bold text-slate-100">{entry.title}</span>
        {entry.isDemo && <span className="rounded border border-purple-400/50 bg-purple-950/50 px-1 text-[9px] text-purple-200">DEMO</span>}
      </div>
      <div className="mt-1 flex flex-wrap gap-1 text-[9.5px]">
        {entry.overdue && <span className="rounded border border-amber-500/60 bg-amber-950/50 px-1 text-amber-200">⚠️ Trễ lịch</span>}
        {entry.channel && <span className="rounded bg-slate-800 px-1 text-slate-300">{entry.channel}</span>}
        {entry.pillar && <span className="rounded bg-slate-800 px-1 text-slate-300">{entry.pillar}</span>}
        {entry.verification?.status && <span className={`rounded border px-1 ${statusTone(entry.verification.status)}`}>{entry.verification.status}</span>}
      </div>
      <div className="mt-1 space-y-0.5 text-[9.5px] text-slate-400">
        <div>📅 {fmtBkk(entry.scheduledAt)} (BKK)</div>
        <div>👤 {entry.ownerAgent?.realUserName || entry.ownerAgent?.role || 'Chưa giao'}</div>
        {entry.sourceChangeSetId && <div className="truncate">CS: {entry.sourceChangeSetId}</div>}
      </div>
    </div>
  );

  if (!auth) return null;

  return createPortal(
    <div
      data-testid="content-hub"
      className="fixed inset-0 z-[150] flex min-h-0 flex-col bg-[#0B1522]/97 text-slate-100 backdrop-blur-md"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-2.5">
        <div className="min-w-0">
          <div className="text-base font-bold text-white">🗂️ Kanban & Lịch nội dung CLB</div>
          <div className="text-[10.5px] text-slate-400">8 cột: Ý tưởng → Nghiên cứu → Nháp → Kiểm chứng → Chờ duyệt → Đã duyệt → Đã đăng → Đo hiệu quả · giờ Asia/Bangkok</div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" onClick={() => setView('kanban')} data-testid="content-view-kanban" className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${view === 'kanban' ? 'bg-[#57BFC0] text-[#17263A]' : 'glass-btn-secondary text-slate-200'}`}>🗂️ Kanban</button>
          <button type="button" onClick={() => setView('calendar')} data-testid="content-view-calendar" className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${view === 'calendar' ? 'bg-[#57BFC0] text-[#17263A]' : 'glass-btn-secondary text-slate-200'}`}>📅 Lịch tuần/tháng</button>
          <button type="button" onClick={() => setCreateOpen(true)} data-testid="btn-new-card" className="rounded-lg border border-emerald-500/50 bg-emerald-950/60 px-2.5 py-1 text-[11px] font-bold text-emerald-100">➕ Thẻ mới</button>
          <button type="button" onClick={() => setPlanOpen(true)} data-testid="btn-ai-plan" className="rounded-lg border border-sky-500/50 bg-sky-950/60 px-2.5 py-1 text-[11px] font-bold text-sky-100">🤖 AI đề xuất kế hoạch</button>
          <button type="button" onClick={() => void openBulk()} data-testid="btn-bulk-approve" className="rounded-lg border border-amber-500/50 bg-amber-950/50 px-2.5 py-1 text-[11px] font-bold text-amber-100">✅ Duyệt hàng loạt</button>
          <button type="button" onClick={() => void load()} disabled={loading} className="glass-btn-secondary rounded-lg px-2.5 py-1 text-[11px] disabled:opacity-50" data-testid="content-refresh">{loading ? 'Đang tải…' : '🔄 Làm mới'}</button>
          <button type="button" onClick={() => setActiveMemberTab('task')} data-testid="content-close" className="glass-btn-ghost rounded-lg px-2.5 py-1 text-[11px]">✕ Đóng</button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-b border-white/10 px-4 py-2 text-[10.5px]">
        <select value={channelFilter} onChange={(e) => setChannelFilter(e.target.value)} data-testid="content-filter-channel" className="glass-input rounded px-2 py-1 text-[11px]">
          <option value="">Mọi kênh</option>
          {Array.from(new Set([...(filters.channels || []), 'facebook', 'tiktok', 'zalo', 'youtube'])).map((c: any) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select value={pillarFilter} onChange={(e) => setPillarFilter(e.target.value)} data-testid="content-filter-pillar" className="glass-input rounded px-2 py-1 text-[11px]">
          <option value="">Mọi trụ cột</option>
          {(filters.pillars || []).map((p: any) => <option key={p} value={p}>{p}</option>)}
        </select>
        <select value={agentFilter} onChange={(e) => setAgentFilter(e.target.value)} data-testid="content-filter-agent" className="glass-input rounded px-2 py-1 text-[11px]">
          <option value="">Mọi phụ trách</option>
          {(filters.agents || []).map((a: any) => <option key={a.id} value={a.id}>{a.role} · {a.realUserName}</option>)}
        </select>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} data-testid="content-filter-status" className="glass-input rounded px-2 py-1 text-[11px]">
          <option value="">Mọi trạng thái</option>
          {CONTENT_STAGES.map((s) => <option key={s} value={s}>{CONTENT_STAGE_LABELS[s]}</option>)}
        </select>
        {isDirector && (
          <label className="flex items-center gap-1 text-purple-200">
            <input type="checkbox" checked={showDemo} onChange={(e) => setShowDemo(e.target.checked)} data-testid="content-show-demo" /> Hiện dữ liệu demo (isDemo)
          </label>
        )}
        {!isDirector && <span className="text-slate-500">Chỉ hiển thị dữ liệu chính thức (không gồm demo).</span>}
      </div>

      {notice && (
        <div className={`mx-4 mt-2 rounded-xl border px-3 py-1.5 text-[11px] ${notice.type === 'ok' ? 'border-emerald-500/50 bg-emerald-950/50 text-emerald-100' : 'border-rose-500/50 bg-rose-950/50 text-rose-100'}`} data-testid="content-notice">
          {notice.type === 'ok' ? '✅ ' : '⚠️ '}{notice.message}
        </div>
      )}

      {overdueList.length > 0 && (
        <div className="mx-4 mt-2 rounded-xl border border-amber-500/60 bg-amber-950/40 px-3 py-2 text-[11px] text-amber-100" data-testid="overdue-warning">
          ⚠️ <b>{overdueList.length} bài trễ lịch</b> (chưa đăng/đo, lịch dự kiến đã qua): {overdueList.slice(0, 6).map((e: any) => `${e.title} (${fmtBkk(e.scheduledAt)})`).join(' · ')}
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-auto p-4">
        {view === 'kanban' ? (
          <div className="flex min-w-max gap-2.5" data-testid="content-kanban">
            {CONTENT_STAGES.map((stage) => {
              const list = entries.filter((e) => e.status === stage);
              return (
                <div
                  key={stage}
                  data-testid={`content-col-${stage}`}
                  onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (dragOverStage !== stage) setDragOverStage(stage); }}
                  onDragLeave={() => setDragOverStage((prev) => (prev === stage ? null : prev))}
                  onDrop={(e) => { e.preventDefault(); setDragOverStage(null); const id = e.dataTransfer.getData('text/plain'); const entry = entries.find((x) => x.id === id); if (!id || !entry || entry.status === stage) return; void doMove(id, stage); }}
                  className={`flex min-h-[420px] w-[178px] shrink-0 flex-col rounded-2xl border p-2 ${dragOverStage === stage ? 'border-[#57BFC0] bg-[#57BFC0]/10' : 'border-white/10 bg-black/20'}`}
                >
                  <div className="mb-2 flex items-center justify-between gap-1">
                    <span className="text-[11.5px] font-bold text-[#A8DCDD]">{CONTENT_STAGE_LABELS[stage]}</span>
                    <span className="rounded-full bg-slate-800 px-1.5 text-[9.5px] text-slate-300">{list.length}</span>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    {list.map((entry) => renderCard(entry))}
                    {list.length === 0 && <div className="rounded-lg border border-dashed border-slate-700 p-3 text-center text-[10px] text-slate-500">Kéo thẻ vào đây</div>}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div data-testid="content-calendar">
            <div className="mb-2 flex flex-wrap items-center gap-1.5">
              <div className="flex overflow-hidden rounded-lg border border-white/15">
                <button type="button" onClick={() => setCalMode('week')} className={`px-2.5 py-1 text-[11px] font-bold ${calMode === 'week' ? 'bg-[#57BFC0] text-[#17263A]' : 'text-slate-300'}`}>Tuần</button>
                <button type="button" onClick={() => setCalMode('month')} className={`px-2.5 py-1 text-[11px] font-bold ${calMode === 'month' ? 'bg-[#57BFC0] text-[#17263A]' : 'text-slate-300'}`}>Tháng</button>
              </div>
              <button type="button" onClick={() => setCalDate((d) => addDays(d, calMode === 'week' ? -7 : -30))} className="glass-btn-secondary rounded px-2 py-1 text-[11px]">← Trước</button>
              <input type="date" value={calDate} onChange={(e) => setCalDate(e.target.value || bkkToday())} data-testid="calendar-date" className="glass-input rounded px-2 py-1 text-[11px]" />
              <button type="button" onClick={() => setCalDate((d) => addDays(d, calMode === 'week' ? 7 : 30))} className="glass-btn-secondary rounded px-2 py-1 text-[11px]">Sau →</button>
              <button type="button" onClick={() => setCalDate(bkkToday())} className="glass-btn-secondary rounded px-2 py-1 text-[11px]">Hôm nay (BKK)</button>
              {calendar && (
                <span className="ml-1 text-[10.5px] text-slate-400" data-testid="calendar-range">
                  {calendar.startDate} → {calendar.endDate} · Asia/Bangkok · {calendar.entries?.length || 0} bài · {calendar.overdue?.length || 0} trễ
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
              {(calendar?.days || []).map((day: any) => (
                <div key={day.date} className="min-h-[120px] rounded-xl border border-white/10 bg-black/20 p-2">
                  <div className="mb-1.5 flex items-center justify-between text-[10.5px]">
                    <b className="text-[#A8DCDD]">{day.date}</b>
                    <span className="text-slate-500">{day.entries.length} bài</span>
                  </div>
                  <div className="space-y-1.5">
                    {day.entries.map((entry: any) => renderCard(entry))}
                    {day.entries.length === 0 && <div className="text-[9.5px] text-slate-600">— trống —</div>}
                  </div>
                </div>
              ))}
            </div>
            {calendar && (calendar.overdue || []).length > 0 && (
              <div className="mt-3 rounded-xl border border-amber-500/50 bg-amber-950/30 p-2.5" data-testid="calendar-overdue-list">
                <div className="mb-1.5 text-[11px] font-bold text-amber-100">⚠️ Bài trễ lịch ({calendar.overdue.length})</div>
                <div className="flex flex-wrap gap-1.5">
                  {calendar.overdue.map((e: any) => <button type="button" key={e.id} onClick={() => void openDetail(e.id)} className="rounded border border-amber-500/40 px-2 py-1 text-[10px] text-amber-100">{e.title} · {fmtBkk(e.scheduledAt)}</button>)}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Modal: thẻ mới */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-auto bg-black/60 p-4" data-testid="create-card-modal">
          <div className="glass-panel w-full max-w-lg space-y-2 rounded-2xl p-4 text-slate-100">
            <div className="text-sm font-bold text-white">➕ Tạo thẻ nội dung</div>
            <label className="block text-[10.5px] text-slate-400">Tiêu đề *
              <input value={newCard.title} onChange={(e) => setNewCard({ ...newCard, title: e.target.value })} data-testid="new-card-title" className="glass-input mt-0.5 w-full rounded px-2 py-1.5 text-[12px]" />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block text-[10.5px] text-slate-400">Kênh
                <select value={newCard.channel} onChange={(e) => setNewCard({ ...newCard, channel: e.target.value })} className="glass-input mt-0.5 w-full rounded px-2 py-1.5 text-[12px]">
                  {['facebook', 'tiktok', 'zalo', 'youtube', 'instagram', 'threads', 'website', 'email'].map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
              <label className="block text-[10.5px] text-slate-400">Trụ cột nội dung
                <input value={newCard.pillar} onChange={(e) => setNewCard({ ...newCard, pillar: e.target.value })} placeholder="vd: Giáo dục AI" className="glass-input mt-0.5 w-full rounded px-2 py-1.5 text-[12px]" />
              </label>
            </div>
            <label className="block text-[10.5px] text-slate-400">Lịch dự kiến (giờ máy → lưu UTC, hiển thị BKK)
              <input type="datetime-local" value={newCard.scheduledAt} onChange={(e) => setNewCard({ ...newCard, scheduledAt: e.target.value })} data-testid="new-card-scheduled" className="glass-input mt-0.5 w-full rounded px-2 py-1.5 text-[12px]" />
            </label>
            <label className="block text-[10.5px] text-slate-400">Brief
              <textarea value={newCard.brief} onChange={(e) => setNewCard({ ...newCard, brief: e.target.value })} rows={2} className="glass-input mt-0.5 w-full rounded px-2 py-1.5 text-[12px]" />
            </label>
            <label className="block text-[10.5px] text-slate-400">Caption (có thể nhập sau)
              <textarea value={newCard.caption} onChange={(e) => setNewCard({ ...newCard, caption: e.target.value })} rows={3} className="glass-input mt-0.5 w-full rounded px-2 py-1.5 text-[12px]" />
            </label>
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setCreateOpen(false)} className="glass-btn-secondary rounded px-3 py-1.5 text-[11px]">Hủy</button>
              <button type="button" onClick={() => void handleCreate()} disabled={creating} data-testid="new-card-submit" className="rounded bg-[#57BFC0] px-3 py-1.5 text-[11px] font-bold text-[#17263A] disabled:opacity-50">{creating ? 'Đang tạo…' : 'Tạo thẻ'}</button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: chi tiết thẻ */}
      {detailId && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-auto bg-black/60 p-4" data-testid="content-detail">
          <div className="glass-panel w-full max-w-4xl space-y-3 rounded-2xl p-4 text-slate-100">
            {!detail ? (
              <div className="text-xs text-slate-300">⏳ Đang tải thẻ…</div>
            ) : (
              <>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="break-words text-base font-bold text-white">{detail.title} {detail.isDemo && <span className="rounded border border-purple-400/50 px-1 text-[10px] text-purple-200">DEMO</span>}</div>
                    <div className="text-[10px] text-slate-500 break-all">ID: {detail.id} · Trạng thái: <b className="text-slate-200">{detail.status}</b> · Duyệt: {detail.approvalStatus || '—'} · Nguồn số liệu: {detail.dataSource || '—'}</div>
                  </div>
                  <button type="button" onClick={() => setDetailId(null)} className="glass-btn-secondary rounded px-3 py-1 text-[11px]">Đóng</button>
                </div>

                <div className="grid gap-2 md:grid-cols-2">
                  <label className="block text-[10.5px] text-slate-400">Tiêu đề
                    <input value={editForm.title} onChange={(e) => setEditForm({ ...editForm, title: e.target.value })} data-testid="detail-title" className="glass-input mt-0.5 w-full rounded px-2 py-1.5 text-[12px]" />
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block text-[10.5px] text-slate-400">Kênh
                      <input value={editForm.channel} onChange={(e) => setEditForm({ ...editForm, channel: e.target.value })} className="glass-input mt-0.5 w-full rounded px-2 py-1.5 text-[12px]" />
                    </label>
                    <label className="block text-[10.5px] text-slate-400">Trụ cột
                      <input value={editForm.pillar} onChange={(e) => setEditForm({ ...editForm, pillar: e.target.value })} className="glass-input mt-0.5 w-full rounded px-2 py-1.5 text-[12px]" />
                    </label>
                  </div>
                  <label className="block text-[10.5px] text-slate-400">Lịch dự kiến (BKK hiển thị: {fmtBkk(detail.scheduledAt)})
                    <input type="datetime-local" value={editForm.scheduledAt} onChange={(e) => setEditForm({ ...editForm, scheduledAt: e.target.value })} className="glass-input mt-0.5 w-full rounded px-2 py-1.5 text-[12px]" />
                  </label>
                  <label className="block text-[10.5px] text-slate-400">Phụ trách
                    <div className="glass-input mt-0.5 rounded px-2 py-1.5 text-[12px]">{detail.ownerAgent?.role} · {detail.ownerAgent?.realUserName || '—'}</div>
                  </label>
                </div>
                <label className="block text-[10.5px] text-slate-400">Brief
                  <textarea value={editForm.brief} onChange={(e) => setEditForm({ ...editForm, brief: e.target.value })} rows={2} className="glass-input mt-0.5 w-full rounded px-2 py-1.5 text-[12px]" />
                </label>
                <label className="block text-[10.5px] text-slate-400">Caption
                  <textarea value={editForm.caption} onChange={(e) => setEditForm({ ...editForm, caption: e.target.value })} rows={4} data-testid="detail-caption" className="glass-input mt-0.5 w-full rounded px-2 py-1.5 text-[12px]" />
                </label>
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" disabled={detailBusy} onClick={() => void saveDetail()} data-testid="detail-save" className="rounded bg-[#57BFC0] px-3 py-1.5 text-[11px] font-bold text-[#17263A] disabled:opacity-50">💾 Lưu thẻ</button>
                  <button type="button" disabled={detailBusy} onClick={() => void runCritique()} data-testid="detail-critique" className="rounded border border-amber-500/50 bg-amber-950/50 px-3 py-1.5 text-[11px] font-bold text-amber-100 disabled:opacity-50">🧑‍⚖️ Agent phản biện (6 tiêu chí)</button>
                  <button type="button" disabled={detailBusy} onClick={() => void runAiCaption()} data-testid="detail-ai-caption" className="rounded border border-sky-500/50 bg-sky-950/50 px-3 py-1.5 text-[11px] font-bold text-sky-100 disabled:opacity-50">🤖 AI đề xuất caption qua Harness</button>
                  {CONTENT_STAGES.map((st) => st !== detail.status && (
                    <button key={st} type="button" disabled={detailBusy} onClick={() => void doMove(detail.id, st)} data-testid={`detail-move-${st}`} className="rounded border border-white/15 bg-black/30 px-2 py-1 text-[10px] text-slate-200 disabled:opacity-50">→ {CONTENT_STAGE_LABELS[st]}</button>
                  ))}
                </div>
                {detail.ownerAgentId && canApprove && (
                  <div className="rounded-xl border border-white/10 bg-black/20 p-2.5">
                    <div className="text-[11px] font-bold text-white">📌 Ghi nhận thủ công (chưa có token kênh ngoài, không giả lập đăng tự động)</div>
                    <div className="mt-1 grid gap-2 md:grid-cols-2">
                      <label className="block text-[10px] text-slate-400">Ghi chú đăng thủ công
                        <input value={publishNote} onChange={(e) => setPublishNote(e.target.value)} className="glass-input mt-0.5 w-full rounded px-2 py-1 text-[11px]" />
                      </label>
                      <label className="block text-[10px] text-slate-400">Ghi chú đo hiệu quả thủ công
                        <input value={metricsNote} onChange={(e) => setMetricsNote(e.target.value)} className="glass-input mt-0.5 w-full rounded px-2 py-1 text-[11px]" />
                      </label>
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {detail.status === 'APPROVED' && <button type="button" disabled={detailBusy} onClick={() => void doMove(detail.id, 'PUBLISHED')} data-testid="detail-manual-publish" className="rounded border border-emerald-500/50 bg-emerald-950/50 px-2.5 py-1 text-[10.5px] font-bold text-emerald-100">📣 Ghi nhận Đã đăng (thủ công)</button>}
                      {detail.status === 'PUBLISHED' && <button type="button" disabled={detailBusy} onClick={() => void doMove(detail.id, 'MEASURED')} data-testid="detail-manual-measure" className="rounded border border-emerald-500/50 bg-emerald-950/50 px-2.5 py-1 text-[10.5px] font-bold text-emerald-100">📊 Ghi nhận Đo hiệu quả (thủ công)</button>}
                      {detail.publishedNote && <span className="self-center text-[10px] text-slate-400">Đăng: {detail.publishedNote}</span>}
                      {detail.metricsNote && <span className="self-center text-[10px] text-slate-400">Số liệu: {detail.metricsNote}</span>}
                    </div>
                  </div>
                )}

                {/* Harness verification của change set (tách riêng khỏi Agent phản biện của thẻ) */}
                <div className="rounded-xl border border-white/10 bg-black/20 p-2.5" data-testid="detail-harness-verification">
                  <div className="text-[11.5px] font-bold text-white">🧪 Harness verification (change set)</div>
                  {linkedChangeSet ? (
                    <div className="mt-1 space-y-1 text-[10.5px]">
                      <div className="flex flex-wrap gap-1 text-[10px]">
                        <span className={`rounded border px-1.5 py-0.5 ${statusTone(linkedChangeSet.verificationStatus)}`}>Verification {linkedChangeSet.verificationStatus}</span>
                        <span className="rounded border border-white/15 px-1.5 py-0.5 text-slate-300">Nguồn: Harness rule engine</span>
                      </div>
                      {Array.isArray(linkedChangeSet.verification?.findings) && linkedChangeSet.verification.findings.length > 0 ? (
                        linkedChangeSet.verification.findings.map((f: any, idx: number) => (
                          <div key={`${f.rule || 'finding'}-${idx}`} className={`rounded border p-1.5 ${f.severity === 'BLOCK' ? 'border-rose-500/45 bg-rose-950/30 text-rose-100' : 'border-amber-500/40 bg-amber-950/30 text-amber-100'}`}>
                            <b>{f.severity} · {f.rule}</b> — {f.message}
                          </div>
                        ))
                      ) : (
                        <div className="text-emerald-200">Không có cảnh báo/chặn từ Harness rule engine.</div>
                      )}
                      {linkedChangeSet.verification?.criticNote && <div className="text-slate-400">Critic: {linkedChangeSet.verification.criticNote}</div>}
                      <div className="text-slate-500">Chỉ kết quả Harness verification này được dùng khi bấm Áp dụng. Agent phản biện của thẻ không ghi đè kết quả này.</div>
                    </div>
                  ) : (
                    <div className="mt-1 text-[10.5px] text-slate-400">Chưa có change set Harness gắn với thẻ.</div>
                  )}
                </div>

                {/* Agent phản biện của thẻ */}
                <div className="rounded-xl border border-white/10 bg-black/20 p-2.5" data-testid="detail-critique-result">
                  <div className="text-[11.5px] font-bold text-white">🧑‍⚖️ Agent phản biện (thẻ)</div>
                  {detail.critique ? (
                    <>
                      <div className="mt-1 flex flex-wrap gap-1 text-[10px]">
                        <span className={`rounded border px-1.5 py-0.5 ${statusTone(detail.critique.status)}`}>{detail.critique.status} · {detail.critique.score}/100</span>
                        <span className="rounded border border-sky-500/40 bg-sky-950/30 px-1.5 py-0.5 text-sky-100">
                          {detail.critique.evaluatedScope === 'PROPOSED_CHANGE_SET' ? 'Đang chấm nội dung đề xuất (chưa apply)' : 'Đang chấm bản hiện tại (trước apply)'}
                        </span>
                        <span className="rounded border border-white/15 px-1.5 py-0.5 text-slate-300">Nguồn đã duyệt: {(detail.critique.approvedMemoryIds || []).length}</span>
                        <span className="rounded border border-white/15 px-1.5 py-0.5 text-slate-300">Bị loại (mẫu/hết hiệu lực): {(detail.critique.ignoredMemoryIds || []).length}</span>
                      </div>
                      {detail.critique.scopeNote && <div className="mt-1 text-[10px] text-slate-400">{detail.critique.scopeNote}</div>}
                      <div className="mt-1.5 grid gap-1 md:grid-cols-2">
                        {(detail.critique.criteria || []).map((c: any) => (
                          <div key={c.key} className={`rounded border p-1.5 text-[10.5px] ${c.passed ? 'border-emerald-500/35 bg-emerald-950/20 text-emerald-100' : c.severity === 'BLOCK' ? 'border-rose-500/45 bg-rose-950/30 text-rose-100' : 'border-amber-500/40 bg-amber-950/30 text-amber-100'}`}>
                            <b>{c.passed ? '✓' : '✗'} {c.label}</b> <span className="opacity-75">({c.severity})</span>
                            <div className="opacity-85">{c.note}</div>
                          </div>
                        ))}
                      </div>
                    </>
                  ) : (
                    <div className="mt-1 text-[10.5px] text-slate-400">Chưa chấm. Bấm “Agent phản biện” để chấm theo 6 tiêu chí từ ProjectMemory đã duyệt.</div>
                  )}
                </div>

                {/* Linked change set */}
                <div className="rounded-xl border border-white/10 bg-black/20 p-2.5" data-testid="detail-changeset">
                  <div className="text-[11.5px] font-bold text-white">🧾 Change set liên quan</div>
                  {!linkedChangeSet ? (
                    <div className="mt-1 text-[10.5px] text-slate-400">Chưa có change set. Bấm “AI đề xuất caption qua Harness” (cần model giả/FreeLLMAPI) để tạo 3 item chờ duyệt.</div>
                  ) : (
                    <div className="mt-1 space-y-2">
                      <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
                        <b className="text-slate-100">{linkedChangeSet.title}</b>
                        <span className={`rounded border px-1.5 py-0.5 ${statusTone(linkedChangeSet.status)}`}>{linkedChangeSet.status}</span>
                        <span className={`rounded border px-1.5 py-0.5 ${statusTone(linkedChangeSet.verificationStatus)}`}>Verification {linkedChangeSet.verificationStatus}</span>
                        <span className="text-slate-500">ID {linkedChangeSet.id}</span>
                      </div>
                      {(linkedChangeSet.items || []).map((item: any) => {
                        const checked = selectedKeys.includes(item.itemKey);
                        return (
                          <div key={item.id || item.itemKey} data-testid={`detail-cs-item-${item.itemKey}`} className="rounded border border-white/10 bg-black/25 p-2 text-[10.5px]">
                            <label className="flex items-center gap-1.5 font-bold text-slate-200">
                              {linkedChangeSet.status === 'PENDING_APPROVAL' && (
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => setSelectedKeys((prev) => (checked ? prev.filter((k) => k !== item.itemKey) : [...prev, item.itemKey]))}
                                  data-testid={`detail-item-check-${item.itemKey}`}
                                />
                              )}
                              {item.label || item.itemKey} <span className="rounded bg-slate-800 px-1 text-[9px] text-slate-400">{item.itemKey}</span>
                              <span className="ml-auto text-[9px] font-normal text-slate-400">{item.approved ? '✅ đã duyệt' : 'chờ duyệt'} · {item.applied ? 'đã áp dụng' : 'chưa áp dụng'}{item.undone ? ' · hoàn tác' : ''}</span>
                            </label>
                            <div className="mt-1 grid gap-1 sm:grid-cols-2">
                              <div className="rounded border border-rose-500/25 bg-rose-950/20 p-1.5"><div className="text-[9px] font-bold uppercase text-rose-300">Trước</div><div className="whitespace-pre-wrap break-words text-slate-300">{item.before ?? '(chưa có)'}</div></div>
                              <div className="rounded border border-emerald-500/25 bg-emerald-950/20 p-1.5"><div className="text-[9px] font-bold uppercase text-emerald-300">Sau</div><div className="whitespace-pre-wrap break-words text-slate-100">{item.after ?? '(trống)'}</div></div>
                            </div>
                          </div>
                        );
                      })}
                      <div className="flex flex-wrap gap-1.5">
                        {linkedChangeSet.status === 'PENDING_APPROVAL' && (
                          <>
                            <button type="button" disabled={detailBusy} onClick={() => void approveLinked('partial')} data-testid="detail-btn-approve-partial" className="rounded border border-sky-500/50 bg-sky-950/50 px-2.5 py-1 text-[10.5px] font-bold text-sky-100 disabled:opacity-50">☑️ Duyệt một phần ({selectedKeys.length})</button>
                            <button type="button" disabled={detailBusy} onClick={() => void approveLinked('full')} data-testid="detail-btn-approve-full" className="rounded border border-emerald-500/50 bg-emerald-950/50 px-2.5 py-1 text-[10.5px] font-bold text-emerald-100 disabled:opacity-50">✅ Duyệt toàn bộ</button>
                          </>
                        )}
                        {(linkedChangeSet.status === 'APPROVED' || linkedChangeSet.status === 'PARTIALLY_APPROVED') && (
                          <button type="button" disabled={detailBusy} onClick={() => void applyLinked()} data-testid="detail-btn-apply" className="rounded border border-emerald-500/60 bg-emerald-900/60 px-2.5 py-1 text-[10.5px] font-bold text-emerald-50 disabled:opacity-50">🚀 Áp dụng</button>
                        )}
                        {linkedChangeSet.status === 'APPLIED' && (
                          <button type="button" disabled={detailBusy} onClick={() => void undoLinked()} data-testid="detail-btn-undo" className="rounded border border-rose-500/50 bg-rose-950/50 px-2.5 py-1 text-[10.5px] font-bold text-rose-100 disabled:opacity-50">↩️ Hoàn tác</button>
                        )}
                        {(linkedChangeSet.approvals || []).length > 0 && (
                          <span className="self-center text-[10px] text-slate-400">Duyệt bởi {linkedChangeSet.approvals[0].approverRole} · {linkedChangeSet.approvals[0].decision}</span>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Column log */}
                <div className="rounded-xl border border-white/10 bg-black/20 p-2.5" data-testid="detail-column-log">
                  <div className="text-[11.5px] font-bold text-white">🧭 ContentColumnLog ({detail.columnLogs?.length || 0})</div>
                  <div className="mt-1 max-h-32 space-y-0.5 overflow-auto text-[10px] text-slate-300">
                    {(detail.columnLogs || []).map((log: any) => (
                      <div key={log.id}>{fmtBkk(log.createdAt)} · <b>{log.fromStatus || '∅'} → {log.toStatus}</b> · {log.actorRole}{log.note ? ` · ${log.note}` : ''}</div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Modal: AI plan */}
      {planOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-auto bg-black/60 p-4" data-testid="ai-plan-modal">
          <div className="glass-panel w-full max-w-2xl space-y-3 rounded-2xl p-4 text-slate-100">
            <div className="flex items-center justify-between">
              <div className="text-sm font-bold text-white">🤖 AI đề xuất kế hoạch nội dung (từ ProjectMemory đã duyệt)</div>
              <button type="button" onClick={() => setPlanOpen(false)} className="glass-btn-secondary rounded px-2.5 py-1 text-[11px]">Đóng</button>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <label className="block text-[10px] text-slate-400">Số ý
                <input type="number" min={1} max={8} value={planForm.count} onChange={(e) => setPlanForm({ ...planForm, count: Number(e.target.value) })} className="glass-input mt-0.5 w-full rounded px-2 py-1 text-[11px]" />
              </label>
              <label className="block text-[10px] text-slate-400">Trụ cột
                <input value={planForm.pillar} onChange={(e) => setPlanForm({ ...planForm, pillar: e.target.value })} className="glass-input mt-0.5 w-full rounded px-2 py-1 text-[11px]" />
              </label>
              <label className="block text-[10px] text-slate-400">Kênh
                <select value={planForm.channel} onChange={(e) => setPlanForm({ ...planForm, channel: e.target.value })} className="glass-input mt-0.5 w-full rounded px-2 py-1 text-[11px]">
                  {['facebook', 'tiktok', 'zalo', 'youtube'].map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
              <label className="block text-[10px] text-slate-400">Tuần bắt đầu
                <input type="date" value={planForm.weekStart} onChange={(e) => setPlanForm({ ...planForm, weekStart: e.target.value })} className="glass-input mt-0.5 w-full rounded px-2 py-1 text-[11px]" />
              </label>
            </div>
            <button type="button" disabled={planBusy} onClick={() => void handleSuggestPlan()} data-testid="ai-plan-submit" className="rounded bg-[#57BFC0] px-3 py-1.5 text-[11px] font-bold text-[#17263A] disabled:opacity-50">{planBusy ? 'Đang gọi Harness…' : 'Đề xuất kế hoạch (tạo change set chờ duyệt, không tự vào lịch)'}</button>
            {planError && (
              <div className="rounded-xl border border-rose-500/50 bg-rose-950/50 p-2.5 text-[11px] text-rose-100" data-testid="ai-plan-error">
                ⛔ BLOCKED / lỗi: {planError}
                {planError.includes('MISSING_APPROVED_CLB_KNOWLEDGE') && <div className="mt-1">Chưa có ProjectMemory CLB thật đã duyệt. Giám đốc cần dán và duyệt knowledge CLB trong Admin Harness → ProjectMemory. Không dùng knowledge.md mẫu shop cá.</div>}
              </div>
            )}
            {planResult && (
              <div className="space-y-2" data-testid="ai-plan-result">
                <div className="rounded-xl border border-sky-500/40 bg-sky-950/30 p-2 text-[10.5px] text-sky-100">
                  {planResult.note || 'Đã tạo change set chờ duyệt; chưa vào lịch chính thức.'} · Đã dùng {(planResult.usedApprovedMemoryIds || []).length} memory đã duyệt, loại {(planResult.ignoredMemoryIds || []).length} memory mẫu/hết hiệu lực.
                  {planResult.cost && <span> · Token {planResult.cost.tokensIn}+{planResult.cost.tokensOut} · chi phí ${Number(planResult.cost.costUsd || 0).toFixed(4)} {planResult.cost.estimated ? '(ước tính)' : ''}</span>}
                </div>
                {(planResult.ideas || []).map((idea: any) => (
                  <div key={idea.changeSetId} className="rounded-xl border border-white/10 bg-black/25 p-2 text-[11px]">
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <b className="text-slate-100">{idea.proposedData?.title}</b>
                      <span className={`rounded border px-1.5 py-0.5 text-[9.5px] ${statusTone(idea.verificationStatus || '')}`}>{idea.verificationStatus} · chờ duyệt</span>
                    </div>
                    <div className="mt-1 whitespace-pre-wrap text-slate-300">{idea.proposedData?.caption}</div>
                    <div className="mt-1 text-[10px] text-slate-400">Lý do: {idea.proposedData?.reason} · Nguồn: {idea.proposedData?.source}</div>
                    <div className="text-[9.5px] text-slate-500">change set {idea.changeSetId} · chưa xếp lịch chính thức</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal: bulk approve có xem trước từng bài */}
      {bulkOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-auto bg-black/60 p-4" data-testid="bulk-approve-modal">
          <div className="glass-panel w-full max-w-3xl space-y-3 rounded-2xl p-4 text-slate-100">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-sm font-bold text-white">✅ Duyệt hàng loạt — xem trước từng bài</div>
                <div className="text-[10.5px] text-slate-400">Bắt buộc xem trước và chọn/bỏ chọn từng bài. Không duyệt mù toàn bộ.</div>
              </div>
              <button type="button" onClick={() => setBulkOpen(false)} className="glass-btn-secondary rounded px-2.5 py-1 text-[11px]">Đóng</button>
            </div>
            {bulkNotice && <div className="rounded-xl border border-amber-500/50 bg-amber-950/40 p-2 text-[11px] text-amber-100" data-testid="bulk-notice">{bulkNotice}</div>}
            {bulkRows.length === 0 && <div className="rounded-xl border border-dashed border-slate-600 p-3 text-center text-[11px] text-slate-400">Không có change set chờ duyệt.</div>}
            {bulkRows.map((cs) => {
              const sel = bulkSelection[cs.id] || { checked: false, keys: [] };
              return (
                <div key={cs.id} data-testid={`bulk-row-${cs.id}`} className={`rounded-xl border p-2.5 text-[11px] ${sel.checked ? 'border-[#57BFC0] bg-[#57BFC0]/10' : 'border-white/10 bg-black/20'}`}>
                  <label className="flex items-start gap-2 font-bold text-slate-100">
                    <input
                      type="checkbox"
                      checked={sel.checked}
                      data-testid={`bulk-check-${cs.id}`}
                      onChange={(e) => setBulkSelection((prev) => ({ ...prev, [cs.id]: { ...sel, checked: e.target.checked } }))}
                      className="mt-0.5 accent-[#57BFC0]"
                    />
                    <span className="min-w-0 flex-1 break-words">{cs.title}</span>
                    <span className={`shrink-0 rounded border px-1.5 py-0.5 text-[9.5px] ${statusTone(cs.status)}`}>{cs.status} · {cs.riskLevel}</span>
                  </label>
                  <div className="mt-1.5 grid gap-1.5 md:grid-cols-2">
                    {(cs.items || []).map((item: any) => {
                      const keyChecked = sel.keys.includes(item.itemKey);
                      return (
                        <div key={item.itemKey} className="rounded border border-white/10 bg-black/25 p-1.5">
                          <label className="flex items-center gap-1.5 text-[10px] font-bold text-slate-200">
                            <input
                              type="checkbox"
                              checked={keyChecked}
                              data-testid={`bulk-item-${cs.id}-${item.itemKey}`}
                              onChange={(e) => setBulkSelection((prev) => {
                                const cur = prev[cs.id] || { checked: true, keys: [] };
                                const keys = e.target.checked ? Array.from(new Set([...cur.keys, item.itemKey])) : cur.keys.filter((k) => k !== item.itemKey);
                                return { ...prev, [cs.id]: { checked: cur.checked || keys.length > 0, keys } };
                              })}
                              className="accent-[#57BFC0]"
                            />
                            {item.label || item.itemKey} <span className="text-[9px] font-normal text-slate-500">({item.itemKey})</span>
                          </label>
                          <div className="mt-1 text-[10px] text-rose-200"><span className="text-[9px] text-rose-300">Trước:</span> <span className="whitespace-pre-wrap break-words">{item.before ?? '(chưa có)'}</span></div>
                          <div className="mt-0.5 text-[10px] text-emerald-100"><span className="text-[9px] text-emerald-300">Sau:</span> <span className="whitespace-pre-wrap break-words">{item.after ?? '(trống)'}</span></div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setBulkOpen(false)} className="glass-btn-secondary rounded px-3 py-1.5 text-[11px]">Hủy</button>
              <button type="button" disabled={bulkBusy} onClick={() => void submitBulk()} data-testid="bulk-submit" className="rounded bg-[#57BFC0] px-3 py-1.5 text-[11px] font-bold text-[#17263A] disabled:opacity-50">{bulkBusy ? 'Đang duyệt…' : 'Duyệt các bài đã chọn'}</button>
            </div>
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}
