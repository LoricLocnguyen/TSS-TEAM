import { useEffect, useRef, useState } from 'react';
import { useOfficeStore } from '../../stores/officeStore';
import {
  fetchAdminAgents,
  fetchAdminGuests,
  fetchAdminStats,
  fetchCompletedPipelines,
  fetchAdminBackups,
  adminUpdateAgent,
  adminRegenerateCode,
  adminRotateAllMemberCodes,
  ContentFileResponse,
  downloadContentFile,
  fetchContentFile,
  saveKnowledgeContent,
} from '../../services/api';
import { HarnessAdminConsole } from './HarnessAdminConsole';

type AgentSummary = {
  id: string;
  role: string;
  realUserName: string;
  deskIndex: number;
  status: string;
  currentAction: string;
  lastActive: string;
  position: { x: number; z: number };
  telegramUserId: string | null;
};

type GuestSummary = {
  session: string;
  firstSeen: string;
  lastSeen: string;
  interactionCount: number;
  reactions: Record<string, number>;
  comments: number;
};

type PipelineSummary = {
  id: string;
  title: string;
  description: string | null;
  currentStep: number;
  status: string;
  steps: Array<{
    id: string;
    stepOrder: number;
    title: string;
    status: string;
    assignedAgentId: string;
    assignedAgentRole: string;
    startedAt: string | null;
    completedAt: string | null;
  }>;
  createdAt: string;
  updatedAt: string;
};

type BackupInfo = {
  filename: string;
  size: number;
  createdAt: string;
  recordCounts: Record<string, number>;
};

type SystemStats = {
  agents: { total: number; byStatus: Record<string, number>; byRole: Record<string, number> };
  guests: { uniqueSessions: number; totalInteractions: number };
  pipelines: { total: number };
  notifications: { pending: number };
  messages: { chat: number };
};

const STATUS_COLORS: Record<string, string> = {
  IDLE: 'text-green-400',
  BUSY: 'text-yellow-400',
  BREAK: 'text-orange-400',
  OFFLINE: 'text-slate-400',
};

function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleString('vi-VN');
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// Hỏi xác nhận ghi đè hồ sơ bot một lần cho mỗi phiên làm việc (sống qua các lần chuyển tab)
let knowledgeSaveConfirmedInSession = false;

const MAX_KNOWLEDGE_BYTES = 200 * 1024;

export function AdminPanel() {
  const auth = useOfficeStore((s) => s.auth);
  const adminSection = useOfficeStore((s) => s.adminSection);
  const setAdminSection = useOfficeStore((s) => s.setAdminSection);
  const [activeTab, setActiveTab] = useState<'agents' | 'guests' | 'pipelines' | 'stats' | 'backups' | 'content' | 'harness'>('agents');
  const [generatedCodes, setGeneratedCodes] = useState<{ title: string; codes: Array<{ role: string; code: string }> } | null>(null);
  const [rotatingAll, setRotatingAll] = useState(false);
  const [agents, setAgents] = useState<AgentSummary[]>([]);
  const [guests, setGuests] = useState<GuestSummary[]>([]);
  const [pipelines, setPipelines] = useState<PipelineSummary[]>([]);
  const [stats, setStats] = useState<SystemStats | null>(null);
  const [backups, setBackups] = useState<BackupInfo[]>([]);
  const [loading, setLoading] = useState(false);
  const [editingAgent, setEditingAgent] = useState<AgentSummary | null>(null);
  const [editName, setEditName] = useState('');
  const [editTelegramId, setEditTelegramId] = useState('');

  // ===== Tài liệu Content (knowledge.md / content-log.md) =====
  const [knowledgeFile, setKnowledgeFile] = useState<ContentFileResponse | null>(null);
  const [knowledgeDraft, setKnowledgeDraft] = useState('');
  const [logFile, setLogFile] = useState<ContentFileResponse | null>(null);
  const [contentLoading, setContentLoading] = useState(false);
  const [contentError, setContentError] = useState<string | null>(null);
  const [contentNotice, setContentNotice] = useState<{ type: 'ok' | 'error'; message: string } | null>(null);
  const [savingKnowledge, setSavingKnowledge] = useState(false);
  const [reloadingLog, setReloadingLog] = useState(false);
  const [downloadingKey, setDownloadingKey] = useState<'knowledge' | 'content-log' | null>(null);
  const logViewRef = useRef<HTMLPreElement | null>(null);

  const token = auth?.token || undefined;

  const loadContentFiles = async () => {
    setContentLoading(true);
    setContentError(null);
    setContentNotice(null);
    try {
      const [knowledge, log] = await Promise.all([
        fetchContentFile('knowledge', token),
        fetchContentFile('content-log', token),
      ]);
      setKnowledgeFile(knowledge);
      setKnowledgeDraft(knowledge.content);
      setLogFile(log);
    } catch (e) {
      setContentError((e as Error).message || 'Không tải được tài liệu content');
    } finally {
      setContentLoading(false);
    }
  };

  const handleSaveKnowledge = async () => {
    if (!knowledgeDraft.trim()) {
      setContentNotice({ type: 'error', message: 'Nội dung hồ sơ không được rỗng' });
      return;
    }
    if (!knowledgeSaveConfirmedInSession) {
      const ok = window.confirm(
        'Ghi đè hồ sơ CLB (knowledge.md) mà bot Content đang dùng?\nBản cũ sẽ được sao lưu tự động trong apps/content-bot/backups/.',
      );
      if (!ok) return;
      knowledgeSaveConfirmedInSession = true;
    }
    setSavingKnowledge(true);
    setContentNotice(null);
    try {
      const saved = await saveKnowledgeContent(knowledgeDraft, token);
      setKnowledgeFile({
        name: saved.name,
        content: saved.content,
        updatedAt: saved.updatedAt,
        size: saved.size,
      });
      setKnowledgeDraft(saved.content);
      setContentNotice({
        type: 'ok',
        message:
          'Đã lưu hồ sơ CLB lúc ' +
          formatDate(saved.updatedAt) +
          (saved.backup ? ` • Bản cũ: ${saved.backup}` : ''),
      });
    } catch (e) {
      setContentNotice({ type: 'error', message: 'Lưu thất bại: ' + (e as Error).message });
    } finally {
      setSavingKnowledge(false);
    }
  };

  const handleReloadLog = async () => {
    setReloadingLog(true);
    setContentNotice(null);
    try {
      const log = await fetchContentFile('content-log', token);
      setLogFile(log);
    } catch (e) {
      setContentNotice({ type: 'error', message: 'Tải lại nhật ký thất bại: ' + (e as Error).message });
    } finally {
      setReloadingLog(false);
    }
  };

  const handleDownload = async (key: 'knowledge' | 'content-log') => {
    setDownloadingKey(key);
    setContentNotice(null);
    try {
      const result = await downloadContentFile(key, token);
      setContentNotice({ type: 'ok', message: `Đã tải ${result.filename} (${formatBytes(result.size)})` });
    } catch (e) {
      setContentNotice({ type: 'error', message: 'Tải về thất bại: ' + (e as Error).message });
    } finally {
      setDownloadingKey(null);
    }
  };

  // Bài mới nhất nằm cuối file -> cuộn xuống cuối mỗi khi nạp lại nhật ký
  useEffect(() => {
    if (activeTab !== 'content' || !logFile) return;
    const el = logViewRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [activeTab, logFile]);

  const knowledgeBytes = new TextEncoder().encode(knowledgeDraft).length;

  // Check director role
  const isDirector = auth?.role === 'DIRECTOR';

  // Mở thẳng mục Harness khi bấm nút từ thẻ agent 3D.
  useEffect(() => {
    if (adminSection === 'harness') {
      setActiveTab('harness');
      setAdminSection(null);
    }
  }, [adminSection, setAdminSection]);

  useEffect(() => {
    if (!isDirector) return;
    if (activeTab === 'harness') return; // HarnessAdminConsole tự nạp dữ liệu riêng
    loadData();
  }, [isDirector, activeTab]);

  const loadData = async () => {
    setLoading(true);
    try {
      switch (activeTab) {
        case 'agents':
          const agentsData = await fetchAdminAgents(token);
          setAgents(agentsData);
          break;
        case 'guests':
          const guestsData = await fetchAdminGuests(token);
          setGuests(guestsData);
          break;
        case 'pipelines':
          const pipelinesData = await fetchCompletedPipelines(token);
          setPipelines(pipelinesData);
          break;
        case 'stats':
          const statsData = await fetchAdminStats(token);
          setStats(statsData);
          break;
        case 'backups':
          const backupsData = await fetchAdminBackups(token);
          setBackups(backupsData);
          break;
        case 'content':
          await loadContentFiles();
          break;
      }
    } catch (e) {
      console.error('Failed to load admin data:', e);
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateAgent = async (agent: AgentSummary) => {
    try {
      await adminUpdateAgent(agent.role, editName, editTelegramId || undefined, token);
      setEditingAgent(null);
      loadData();
    } catch (e) {
      alert('Cập nhật thất bại: ' + (e as Error).message);
    }
  };

  const handleRegenerateCode = async (role: string) => {
    if (!confirm(`Tạo mã thành viên mới cho ${role}? Mã cũ sẽ vô hiệu ngay.`)) return;
    try {
      const result = await adminRegenerateCode(role, token);
      // Mã mới chỉ hiện một lần trong hộp thoại cho Giám đốc; không ghi console/log.
      setGeneratedCodes({ title: `Mã mới cho ${result.agentRole}`, codes: [{ role: result.agentRole, code: result.code }] });
      loadData();
    } catch (e) {
      alert('Tạo mã thất bại: ' + (e as Error).message);
    }
  };

  const handleRotateAll = async () => {
    if (rotatingAll) return;
    const ok = confirm(
      'Rotate TOÀN BỘ mã thành viên (11 vai trò)?\nMã cũ sẽ vô hiệu ngay. Mã mới chỉ hiển thị MỘT LẦN trong hộp thoại này, không ghi log/audit.',
    );
    if (!ok) return;
    setRotatingAll(true);
    try {
      const result = await adminRotateAllMemberCodes(token);
      setGeneratedCodes({ title: `Đã rotate ${result.rotated} mã thành viên`, codes: result.codes.map((c) => ({ role: c.agentRole, code: c.code })) });
      loadData();
    } catch (e) {
      alert('Rotate mã thất bại: ' + (e as Error).message);
    } finally {
      setRotatingAll(false);
    }
  };

  if (!isDirector) {
    return (
      <div className="flex items-center justify-center h-full text-slate-400">
        <div className="text-center glass-message-public p-6 rounded-2xl">
          <div className="text-2xl font-bold mb-2">🔒 Chỉ Giám đốc</div>
          <div>Trang quản trị chỉ dành cho vai trò DIRECTOR</div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full w-full min-w-0 flex-col text-[#F4F1E8] p-4 glass-panel-admin">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <h1 className="text-xl font-bold text-white">⚙️ Trang Quản Trị (Director)</h1>
        <button
          onClick={loadData}
          disabled={loading}
          className="glass-btn-secondary px-3 py-1 text-xs rounded"
        >
          {loading ? 'Đang tải...' : 'Làm mới'}
        </button>
      </div>

      {/* Tabs */}
      <div className="glass-tabs mb-4 flex flex-wrap gap-1 border-b border-white/10">
        {[
          { id: 'agents', label: '👥 Nhân viên (11 vai trò)' },
          { id: 'guests', label: '👤 Khách' },
          { id: 'pipelines', label: '📋 Dây chuyền hoàn thành' },
          { id: 'stats', label: '📊 Thống kê' },
          { id: 'backups', label: '💾 Sao lưu' },
          { id: 'content', label: '📄 Tài liệu Content' },
          { id: 'harness', label: '🧠 Harness' },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id as typeof activeTab)}
            className={`shrink-0 whitespace-nowrap rounded-t border-b-2 px-2.5 py-1.5 text-[11px] transition ${
              activeTab === tab.id
                ? 'border-blue-500 text-blue-400'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Content */}
      <div className="min-w-0 flex-1 overflow-auto">
        {activeTab === 'agents' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/40 bg-rose-950/30 p-2.5">
              <div className="min-w-0 text-[10.5px] text-rose-100">
                <b>Bảo mật mã thành viên:</b> mã cũ có thể đã lộ. Rotate toàn bộ mã để vô hiệu ngay; audit chỉ ghi số lượng, không ghi mã.
              </div>
              <button
                type="button"
                onClick={() => void handleRotateAll()}
                disabled={rotatingAll}
                data-testid="rotate-all-member-codes"
                className="shrink-0 whitespace-nowrap rounded border border-rose-400/60 bg-rose-900/60 px-3 py-1.5 text-[10.5px] font-bold text-rose-50 disabled:opacity-50"
              >
                {rotatingAll ? 'Đang rotate…' : '🔐 Rotate toàn bộ mã (11)'}
              </button>
            </div>
            {agents.map((agent) => (
              <div
                key={agent.id}
                data-testid={`admin-agent-card-${agent.role}`}
                className="min-w-0 rounded-xl glass-message-public p-3"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-500/20 text-xs font-bold text-blue-400">
                    {agent.deskIndex}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="break-words font-semibold text-white">{agent.realUserName}</span>
                      <span className="whitespace-nowrap rounded bg-blue-500/20 px-2 py-0.5 text-xs text-blue-400">
                        {agent.role}
                      </span>
                      <span
                        className={`whitespace-nowrap rounded px-2 py-0.5 text-xs ${
                          STATUS_COLORS[agent.status] || 'text-slate-400'
                        }`}
                      >
                        {agent.status}
                      </span>
                    </div>
                    <div className="mt-1 min-w-0 break-words text-xs text-slate-400">
                      Hành động: {agent.currentAction || '—'}{' '}
                      <span className="whitespace-nowrap">• Cập nhật: {formatDate(agent.lastActive)}</span>
                    </div>
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap justify-end gap-2">
                  <button
                    onClick={() => {
                      setEditingAgent(agent);
                      setEditName(agent.realUserName);
                      setEditTelegramId(agent.telegramUserId || '');
                    }}
                    className="glass-btn-secondary whitespace-nowrap rounded px-3 py-1 text-xs"
                  >
                    ✏️ Gán người
                  </button>
                  <button
                    onClick={() => handleRegenerateCode(agent.role)}
                    className="whitespace-nowrap rounded border border-rose-500/50 bg-rose-950/30 px-3 py-1 text-xs text-rose-200 hover:bg-rose-950/50"
                  >
                    🔑 Mã mới
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {activeTab === 'guests' && (
          <div className="space-y-3">
            {guests.map((guest) => (
              <div
                key={guest.session}
                className="p-3 rounded-xl glass-message-public"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-mono text-sm text-blue-400">{guest.session.slice(0, 12)}...</div>
                    <div className="text-xs text-slate-400">
                      Lần đầu: {formatDate(guest.firstSeen)} • Lần cuối: {formatDate(guest.lastSeen)}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-lg font-bold text-white">{guest.interactionCount}</div>
                    <div className="text-xs text-slate-400">tương tác</div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 mt-2 text-xs">
                  {Object.entries(guest.reactions).map(([type, count]) => (
                    <span key={type} className="px-2 py-0.5 rounded bg-blue-500/20 text-slate-300">
                      {type}: {count}
                    </span>
                  ))}
                  {guest.comments > 0 && (
                    <span className="px-2 py-0.5 rounded bg-blue-500/20 text-slate-300">
                      💬 Bình luận: {guest.comments}
                    </span>
                  )}
                </div>
              </div>
            ))}
            {guests.length === 0 && (
              <div className="text-center py-8 text-slate-400">Chưa có khách truy cập</div>
            )}
          </div>
        )}

        {activeTab === 'pipelines' && (
          <div className="space-y-3">
            {pipelines.map((pipeline) => (
              <div
                key={pipeline.id}
                className="p-3 rounded-xl glass-message-public"
              >
                <div className="flex items-start justify-between mb-2">
                  <div>
                    <div className="font-semibold text-white">{pipeline.title}</div>
                    <div className="text-xs text-slate-400">
                      Tạo: {formatDate(pipeline.createdAt)} • Hoàn thành: {formatDate(pipeline.updatedAt)}
                    </div>
                    {pipeline.description && (
                      <div className="text-sm text-slate-300 mt-1">{pipeline.description}</div>
                    )}
                  </div>
                </div>
                <div className="space-y-1">
                  {pipeline.steps.map((step) => (
                    <div
                      key={step.id}
                      className="flex items-center gap-2 text-xs p-2 rounded bg-black/30"
                    >
                      <span className="w-6 text-center text-slate-400">B{step.stepOrder}</span>
                      <span className="flex-1 text-slate-300">{step.title}</span>
                      <span className="px-2 py-0.5 rounded bg-blue-500/20 text-blue-400">
                        {step.assignedAgentRole}
                      </span>
                      <span className={`px-2 py-0.5 rounded ${
                        step.status === 'COMPLETED' ? 'bg-green-900/30 text-green-400' :
                        step.status === 'REJECTED' ? 'bg-rose-900/30 text-rose-400' :
                        'bg-yellow-900/30 text-yellow-400'
                      }`}>
                        {step.status}
                      </span>
                      {step.startedAt && (
                        <span className="text-slate-500">▶ {formatDate(step.startedAt)}</span>
                      )}
                      {step.completedAt && (
                        <span className="text-slate-500">✓ {formatDate(step.completedAt)}</span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}
            {pipelines.length === 0 && (
              <div className="text-center py-8 text-slate-400">Chưa có dây chuyền nào hoàn thành</div>
            )}
          </div>
        )}

        {activeTab === 'stats' && stats && (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            {/* Agents */}
            <div className="rounded-xl glass-panel-sheet p-4">
              <h3 className="font-semibold text-white mb-3">👥 Nhân viên</h3>
              <div className="text-3xl font-bold text-blue-400">{stats.agents.total}</div>
              <div className="text-xs text-slate-400 mt-2 space-y-1">
                {Object.entries(stats.agents.byStatus).map(([status, count]) => (
                  <div key={status} className="flex justify-between">
                    <span className={STATUS_COLORS[status] || 'text-slate-400'}>{status}</span>
                    <span className="text-white">{count}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Guests */}
            <div className="rounded-xl glass-panel-sheet p-4">
              <h3 className="font-semibold text-white mb-3">👤 Khách</h3>
              <div className="text-3xl font-bold text-green-400">{stats.guests.uniqueSessions}</div>
              <div className="text-xs text-slate-400 mt-2 space-y-1">
                <div className="flex justify-between">
                  <span>Phiên duy nhất</span>
                  <span className="text-white">{stats.guests.uniqueSessions}</span>
                </div>
                <div className="flex justify-between">
                  <span>Tổng tương tác</span>
                  <span className="text-white">{stats.guests.totalInteractions}</span>
                </div>
              </div>
            </div>

            {/* Pipelines */}
            <div className="rounded-xl glass-panel-sheet p-4">
              <h3 className="font-semibold text-white mb-3">📋 Dây chuyền</h3>
              <div className="text-3xl font-bold text-yellow-400">{stats.pipelines.total}</div>
              <div className="text-xs text-slate-400 mt-2">Tổng số dây chuyền</div>
            </div>

            {/* Notifications */}
            <div className="rounded-xl glass-panel-sheet p-4">
              <h3 className="font-semibold text-white mb-3">🔔 Thông báo chờ</h3>
              <div className="text-3xl font-bold text-orange-400">{stats.notifications.pending}</div>
              <div className="text-xs text-slate-400 mt-2">Chưa đọc</div>
            </div>
          </div>
        )}

        {activeTab === 'backups' && (
          <div className="space-y-3">
            <div className="text-sm text-slate-400 mb-2">
              Thư mục sao lưu: <code className="text-slate-300">/tmp/clb-backups</code> • Giữ 7 ngày
            </div>
            {backups.map((backup) => (
              <div
                key={backup.filename}
                className="flex items-center justify-between p-3 rounded-xl glass-message-public"
              >
                <div>
                  <div className="font-mono text-sm text-white">{backup.filename}</div>
                  <div className="text-xs text-slate-400 mt-1">
                    {formatDate(backup.createdAt)} • {formatBytes(backup.size)}
                  </div>
                  {Object.keys(backup.recordCounts).length > 0 && (
                    <div className="text-xs text-slate-500 mt-1">
                      {Object.entries(backup.recordCounts).map(([table, count]) => (
                        <span key={table} className="mr-3">{table}: {count}</span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {backups.length === 0 && (
              <div className="text-center py-8 text-slate-400">
                Chưa có bản sao lưu nào. Chạy script backup.sh để tạo.
              </div>
            )}
          </div>
        )}

        {activeTab === 'content' && (
          <div className="space-y-4" data-testid="content-files-panel">
            {contentNotice && (
              <div
                data-testid="content-notice"
                className={`rounded-xl border p-2.5 text-xs ${
                  contentNotice.type === 'ok'
                    ? 'border-emerald-500/50 bg-emerald-950/50 text-emerald-100'
                    : 'border-rose-500/50 bg-rose-950/60 text-rose-100'
                }`}
              >
                {contentNotice.type === 'ok' ? '✅ ' : '⚠️ '}
                {contentNotice.message}
              </div>
            )}

            {contentLoading && (
              <div className="rounded-xl glass-message-public p-3 text-xs text-slate-300">
                ⏳ Đang tải tài liệu content...
              </div>
            )}

            {contentError && (
              <div
                data-testid="content-error"
                className="rounded-xl border border-rose-500/60 bg-rose-950/60 p-3 text-xs text-rose-100"
              >
                <div className="font-bold">Không tải được tài liệu content</div>
                <div className="mt-1 break-words">{contentError}</div>
                <button
                  onClick={loadContentFiles}
                  className="glass-btn-secondary mt-2 rounded px-3 py-1 text-xs"
                >
                  Thử lại
                </button>
              </div>
            )}

            {!contentLoading && !contentError && (
              <>
                {/* knowledge.md */}
                <section className="min-w-0 overflow-hidden rounded-2xl glass-panel p-3" data-testid="content-knowledge-section">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-white">📘 Hồ sơ CLB (knowledge.md)</h3>
                      <div className="mt-0.5 text-[11px] text-slate-400">
                        {knowledgeFile
                          ? `Cập nhật: ${formatDate(knowledgeFile.updatedAt)} • ${formatBytes(knowledgeFile.size)}`
                          : 'Chưa có dữ liệu'}
                        {' • '}
                        <span className={knowledgeBytes > MAX_KNOWLEDGE_BYTES ? 'text-rose-300' : 'text-slate-500'}>
                          {formatBytes(knowledgeBytes)} / {formatBytes(MAX_KNOWLEDGE_BYTES)}
                        </span>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        data-testid="knowledge-download"
                        onClick={() => handleDownload('knowledge')}
                        disabled={downloadingKey === 'knowledge' || !knowledgeFile}
                        className="glass-btn-secondary rounded px-3 py-1 text-xs disabled:opacity-50"
                      >
                        {downloadingKey === 'knowledge' ? 'Đang tải...' : '⬇️ Tải về (.md)'}
                      </button>
                      <button
                        type="button"
                        data-testid="knowledge-save"
                        onClick={handleSaveKnowledge}
                        disabled={savingKnowledge || !knowledgeFile}
                        className="glass-btn-primary rounded px-3 py-1 text-xs font-bold text-[#17263A] disabled:opacity-50"
                      >
                        {savingKnowledge ? 'Đang lưu...' : '💾 Lưu'}
                      </button>
                    </div>
                  </div>

                  <textarea
                    data-testid="knowledge-textarea"
                    value={knowledgeDraft}
                    onChange={(e) => setKnowledgeDraft(e.target.value)}
                    spellCheck={false}
                    rows={14}
                    placeholder="Nội dung hồ sơ CLB (markdown)..."
                    className="glass-input mt-2 w-full resize-y whitespace-pre-wrap rounded p-2.5 font-mono text-[11.5px] leading-relaxed text-slate-100"
                  />

                  <div className="mt-1.5 text-[11px] text-slate-500">
                    Ghi đè sẽ sao lưu bản cũ vào <code className="text-slate-400">apps/content-bot/backups/</code>.
                    Bot Content đọc bản mới ngay ở brief kế tiếp (không cần restart).
                  </div>
                </section>

                {/* content-log.md */}
                <section className="min-w-0 overflow-hidden rounded-2xl glass-panel p-3" data-testid="content-log-section">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-white">🗒️ Nhật ký bài đã chốt (content-log.md)</h3>
                      <div className="mt-0.5 text-[11px] text-slate-400">
                        {logFile
                          ? `Cập nhật: ${formatDate(logFile.updatedAt)} • ${formatBytes(logFile.size)} • chỉ đọc`
                          : 'Chưa có dữ liệu'}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        data-testid="content-log-reload"
                        onClick={handleReloadLog}
                        disabled={reloadingLog}
                        className="glass-btn-secondary rounded px-3 py-1 text-xs disabled:opacity-50"
                      >
                        {reloadingLog ? 'Đang tải...' : '🔄 Tải lại'}
                      </button>
                      <button
                        type="button"
                        data-testid="content-log-download"
                        onClick={() => handleDownload('content-log')}
                        disabled={downloadingKey === 'content-log' || !logFile}
                        className="glass-btn-secondary rounded px-3 py-1 text-xs disabled:opacity-50"
                      >
                        {downloadingKey === 'content-log' ? 'Đang tải...' : '⬇️ Tải về (.md)'}
                      </button>
                    </div>
                  </div>

                  <pre
                    ref={logViewRef}
                    data-testid="content-log-view"
                    className="glass-input mt-2 h-[min(38vh,380px)] overflow-auto whitespace-pre-wrap break-words rounded p-2.5 font-mono text-[11.5px] leading-relaxed text-slate-200"
                  >
                    {logFile && logFile.content.trim()
                      ? logFile.content
                      : 'Chưa có bài nào được chốt. Bot Content sẽ ghi vào đây khi bạn chốt bài trong Telegram.'}
                  </pre>

                  <div className="mt-1.5 text-[11px] text-slate-500">
                    Bài mới nhất nằm ở cuối nhật ký — bấm “Tải lại” sau khi bot chốt bài để xem bản mới nhất.
                  </div>
                </section>
              </>
            )}
          </div>
        )}

        {activeTab === 'harness' && <HarnessAdminConsole />}

        {/* Hộp thoại mã thành viên mới: chỉ hiển thị một lần, không ghi log */}
        {generatedCodes && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3" data-testid="generated-codes-modal">
            <div className="glass-panel-admin w-full max-w-lg min-w-0 rounded-2xl p-4">
              <h3 className="text-sm font-bold text-white">{generatedCodes.title}</h3>
              <div className="mt-1 rounded-lg border border-amber-500/50 bg-amber-950/40 p-2 text-[10.5px] text-amber-100">
                ⚠️ Mã mới chỉ hiển thị MỘT LẦN. Hãy sao chép và gửi riêng cho từng thành viên. Không dán vào chat nhóm, báo cáo hay commit. Đóng hộp thoại là không xem lại được.
              </div>
              <div className="mt-2 max-h-[50vh] space-y-1 overflow-y-auto">
                {generatedCodes.codes.map((c) => (
                  <div key={c.role} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-black/25 px-2 py-1.5 text-[11px]">
                    <span className="font-bold text-slate-200">{c.role}</span>
                    <code className="select-all break-all rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-emerald-200">{c.code}</code>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex justify-end">
                <button
                  type="button"
                  onClick={() => setGeneratedCodes(null)}
                  className="glass-btn-primary rounded px-4 py-1.5 text-xs font-bold text-[#17263A]"
                >
                  Tôi đã lưu mã, đóng
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Edit Agent Modal */}
        {editingAgent && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
            <div className="glass-panel-admin rounded-2xl p-4 w-full max-w-md">
              <h3 className="font-semibold text-white mb-4">Gán người cho {editingAgent.role}</h3>
              <div className="space-y-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Tên thành viên</label>
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="glass-input w-full px-3 py-2 rounded"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Telegram User ID (tùy chọn)</label>
                  <input
                    type="text"
                    value={editTelegramId}
                    onChange={(e) => setEditTelegramId(e.target.value)}
                    className="glass-input w-full px-3 py-2 rounded"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 mt-4">
                <button
                  onClick={() => setEditingAgent(null)}
                  className="glass-btn-secondary px-4 py-2 text-sm rounded"
                >
                  Hủy
                </button>
                <button
                  onClick={() => handleUpdateAgent(editingAgent)}
                  className="glass-btn-primary px-4 py-2 text-sm rounded text-slate-950"
                >
                  Lưu
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}