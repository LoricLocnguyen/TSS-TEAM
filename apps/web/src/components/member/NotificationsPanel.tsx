import { useOfficeStore } from '../../stores/officeStore';

export function NotificationsPanel() {
  const notifications = useOfficeStore((s) => s.notifications);
  const guestComments = useOfficeStore((s) => s.guestComments);

  return (
    <div className="space-y-3 glass-panel-notifications p-3">
      <div>
        <div className="mb-1.5 text-[11px] font-bold text-[#A8DCDD]">
          🧳 Bình luận khách tham quan ({guestComments.length})
        </div>
        {guestComments.length === 0 ? (
          <div className="glass-panel-task glass-message-public p-2.5 text-center text-[11px] text-slate-400">
            Chưa có bình luận nào từ khách tham quan.
          </div>
        ) : (
          <div
            data-testid="member-guest-comments"
            className="flex max-h-[140px] flex-col gap-1.5 overflow-y-auto pr-0.5"
          >
            {guestComments.map((c) => (
              <div
                key={c.id}
                className="animate-feed-in glass-message-public rounded-xl px-2.5 py-1.5 text-[11px] text-slate-100"
              >
                <div className="flex items-center justify-between text-[10px]">
                  <b className="text-[#A8DCDD]">{c.guestName}</b>
                  <span className="text-slate-400">{c.time}</span>
                </div>
                <div className="mt-0.5 break-words">{c.content}</div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div>
        <div className="mb-1.5 text-[11px] font-bold text-[#57BFC0]">
          🔔 Thông báo hệ thống ({notifications.length})
        </div>
        {notifications.length === 0 ? (
          <div className="glass-panel-task glass-message-public p-3 text-center text-xs text-slate-400">
            Chưa có thông báo hệ thống nào trong phiên này. Mọi <code className="text-sky-300">system:notify</code> sẽ được lưu lại tại đây.
          </div>
        ) : (
          <div className="flex max-h-[200px] flex-col gap-1.5 overflow-y-auto pr-0.5">
            {notifications.map((n) => {
              const toneCls =
                n.kind === 'handoff'
                  ? 'border-sky-500/50 bg-sky-950/40'
                  : n.kind === 'success'
                    ? 'border-emerald-500/50 bg-emerald-950/40'
                    : n.kind === 'warn'
                      ? 'border-amber-500/50 bg-amber-950/40'
                      : 'border-[#2E4257] bg-[#17263A]';

              return (
                <div
                  key={n.id}
                  className={`animate-feed-in glass-message-public rounded-xl px-2.5 py-2 text-[11px] text-slate-100 ${toneCls}`}
                >
                  <div className="mb-0.5 flex items-center justify-between text-[10px] text-slate-400">
                    <span className="font-semibold uppercase text-[#57BFC0]">{n.kind || 'info'}</span>
                    <span>{n.time}</span>
                  </div>
                  <div className="break-words leading-relaxed">{n.text}</div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
