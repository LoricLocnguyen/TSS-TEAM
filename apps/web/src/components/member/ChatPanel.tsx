import { FormEvent, useEffect, useRef, useState } from 'react';
import { AGENT_ROLE_BY_KEY } from '@clb/shared';
import { ROLE_VISUAL_STYLES } from '../../config/officeTheme';
import { emitAgentCommand } from '../../services/socketClient';
import { useOfficeStore } from '../../stores/officeStore';

export function ChatPanel() {
  const auth = useOfficeStore((s) => s.auth);
  const agentIds = useOfficeStore((s) => s.agentIds);
  const agentsById = useOfficeStore((s) => s.agentsById);
  const chatLogs = useOfficeStore((s) => s.chatLogs);

  const [targetAgentId, setTargetAgentId] = useState<string>('');
  const [content, setContent] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [chatLogs.length]);

  if (!auth) return null;

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    const clean = content.trim();
    if (!clean) return;

    setSending(true);
    setErrorMsg(null);
    const res = await emitAgentCommand({
      agentId: auth.agentId,
      type: 'CHAT',
      payload: {
        content: clean,
        toAgentId: targetAgentId || null,
      },
    });
    setSending(false);
    if (res.ok) {
      setContent('');
    } else {
      setErrorMsg(res.error || 'Không gửi được tin nhắn');
    }
  };

  return (
    <div className="flex flex-col gap-2 glass-panel-chat p-2">
      <div
        ref={listRef}
        className="flex max-h-[250px] min-h-[150px] flex-col gap-1.5 overflow-y-auto glass-scrollbar rounded-lg p-2 glass-message-public"
      >
        {chatLogs.length === 0 ? (
          <div className="my-auto text-center text-[11px] text-slate-400">
            Chưa có tin nhắn nào trong phiên này. Tin nhắn từ Web và Telegram sẽ hiện ở đây.
          </div>
        ) : (
          chatLogs.map((msg) => {
            const fromAgent = agentsById[msg.fromAgentId];
            const toAgent = msg.toAgentId ? agentsById[msg.toAgentId] : undefined;
            const fromLabel = fromAgent
              ? AGENT_ROLE_BY_KEY[fromAgent.role]?.displayName || fromAgent.role
              : 'Agent';
            const toLabel = toAgent
              ? AGENT_ROLE_BY_KEY[toAgent.role]?.displayName || toAgent.role
              : null;
            const isPrivate = Boolean(msg.toAgentId);
            const isMine = msg.fromAgentId === auth.agentId;
            const accentHex = fromAgent
              ? ROLE_VISUAL_STYLES[fromAgent.role]?.accentHex
              : '#57BFC0';

            return (
              <div
                key={msg.id}
                className={`animate-feed-in rounded-lg border px-2.5 py-1.5 text-[11px] ${
                  isPrivate
                    ? 'border-[#57BFC0]/45 bg-[#13293B]/60'
                    : isMine
                      ? 'border-[#57BFC0]/45 bg-[#122652]'
                      : 'border-[#2E4257] bg-[#17263A]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-1 text-[10px]">
                  <div className="flex items-center gap-1">
                    <span className="font-bold" style={{ color: accentHex }}>
                      {fromLabel}
                    </span>
                    {isPrivate ? (
                      <span className="rounded bg-[#57BFC0]/25 px-1.5 py-0.5 font-semibold text-[#A8DCDD]">
                        Riêng → {toLabel || 'Thành viên'}
                      </span>
                    ) : (
                      <span className="rounded bg-slate-700/60 px-1.5 py-0.5 text-slate-300">
                        Cả văn phòng
                      </span>
                    )}
                  </div>
                  <span className="text-slate-500">{msg.time}</span>
                </div>
                <div className="mt-1 break-words text-slate-100">{msg.content}</div>
              </div>
            );
          })
        )}
      </div>

      <form onSubmit={handleSend} className="space-y-1.5">
        <div className="flex items-center gap-1.5">
          <label className="shrink-0 text-[11px] text-slate-400" htmlFor="chat-recipient">
            Gửi tới:
          </label>
          <select
            id="chat-recipient"
            value={targetAgentId}
            onChange={(e) => setTargetAgentId(e.target.value)}
            className="min-w-0 flex-1 rounded-lg glass-select px-2 py-1 text-[11px] text-white"
          >
            <option value="">Tất cả (cả văn phòng)</option>
            {agentIds
              .filter((id) => id !== auth.agentId)
              .map((id) => {
                const ag = agentsById[id];
                if (!ag) return null;
                return (
                  <option key={id} value={id}>
                    Riêng: {AGENT_ROLE_BY_KEY[ag.role]?.displayName || ag.role}
                  </option>
                );
              })}
          </select>
        </div>

        <div className="flex gap-1.5">
          <input
            type="text"
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Nhập tin nhắn qua agent của bạn..."
            className="min-w-0 flex-1 rounded-lg glass-input px-2.5 py-1.5 text-xs text-white"
          />
          <button
            type="submit"
            disabled={sending}
            className="glass-btn-primary px-3 py-1.5 text-xs font-bold text-[#17263A]"
          >
            Gửi
          </button>
        </div>

        {errorMsg && (
          <div className="rounded-lg border border-rose-500/60 bg-rose-950/80 px-2 py-1 text-[11px] text-rose-200">
            {errorMsg}
          </div>
        )}
      </form>
    </div>
  );
}
