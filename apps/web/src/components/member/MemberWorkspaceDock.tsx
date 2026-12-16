import { KeyboardEvent, PointerEvent, useEffect, useMemo, useRef, useState } from 'react';
import { AGENT_ROLE_BY_KEY, StepStatus } from '@clb/shared';
import { STATUS_VISUAL } from '../../config/officeTheme';
import { MemberTabKey, useOfficeStore } from '../../stores/officeStore';
import { AdminPanel } from './AdminPanel';
import { MemberHarnessPanel } from './MemberHarnessPanel';
import { ChatPanel } from './ChatPanel';
import { ContentHub } from './ContentHub';
import { MyAgentPanel } from './MyAgentPanel';
import { MyTaskPanel } from './MyTaskPanel';
import { NotificationsPanel } from './NotificationsPanel';
import { PipelineBoard } from './PipelineBoard';

type MobileSheetSnap = 'peek' | 'half' | 'full';

const DOCK_MIN_WIDTH = 360;
const DOCK_DEFAULT_WIDTH = 560;
const DOCK_MAX_RATIO = 0.9;
const DOCK_WIDTH_STORAGE_KEY = 'clb.memberDockWidth';

function maxDockWidth(): number {
  if (typeof window === 'undefined') return DOCK_DEFAULT_WIDTH;
  return Math.max(DOCK_MIN_WIDTH, Math.round(window.innerWidth * DOCK_MAX_RATIO));
}

function clampDockWidth(width: number): number {
  const rounded = Math.round(Number.isFinite(width) ? width : DOCK_DEFAULT_WIDTH);
  return Math.min(Math.max(rounded, DOCK_MIN_WIDTH), maxDockWidth());
}

function readStoredDockWidth(): number {
  if (typeof window === 'undefined') return DOCK_DEFAULT_WIDTH;
  try {
    const raw = window.localStorage.getItem(DOCK_WIDTH_STORAGE_KEY);
    if (!raw) return clampDockWidth(DOCK_DEFAULT_WIDTH);
    const parsed = Number.parseInt(raw, 10);
    if (!Number.isFinite(parsed)) return clampDockWidth(DOCK_DEFAULT_WIDTH);
    return clampDockWidth(parsed);
  } catch {
    return clampDockWidth(DOCK_DEFAULT_WIDTH);
  }
}

export function MemberWorkspaceDock() {
  const auth = useOfficeStore((s) => s.auth);
  const agentsById = useOfficeStore((s) => s.agentsById);
  const pipelines = useOfficeStore((s) => s.pipelines);
  const sidePanelOpen = useOfficeStore((s) => s.sidePanelOpen);
  const setSidePanelOpen = useOfficeStore((s) => s.setSidePanelOpen);
  const activeTab = useOfficeStore((s) => s.activeMemberTab);
  const setActiveTab = useOfficeStore((s) => s.setActiveMemberTab);
  const unreadChats = useOfficeStore((s) => s.unreadChats);
  const unreadNotifications = useOfficeStore((s) => s.unreadNotifications);

  const [mobileSnap, setMobileSnap] = useState<MobileSheetSnap>('peek');
  const [mobileSection, setMobileSection] = useState<'agent' | MemberTabKey>('agent');
  const dragStartYRef = useRef<number | null>(null);

  // ===== Kéo giãn panel desktop (localStorage, kéo mượt bằng requestAnimationFrame) =====
  const [dockWidth, setDockWidth] = useState(readStoredDockWidth);
  const [resizingDock, setResizingDock] = useState(false);
  const [hoveringDockHandle, setHoveringDockHandle] = useState(false);
  const dockDragRef = useRef<{ startX: number; startWidth: number } | null>(null);
  const dockRafRef = useRef<number | null>(null);
  const dockPendingWidthRef = useRef<number | null>(null);

  const persistDockWidth = (width: number) => {
    try {
      window.localStorage.setItem(DOCK_WIDTH_STORAGE_KEY, String(width));
    } catch {
      // localStorage có thể bị chặn — bỏ qua, panel vẫn dùng được
    }
  };

  const cancelDockFrame = () => {
    if (dockRafRef.current !== null) {
      cancelAnimationFrame(dockRafRef.current);
      dockRafRef.current = null;
    }
    dockPendingWidthRef.current = null;
  };

  useEffect(
    () => () => {
      cancelDockFrame();
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
    },
    [],
  );

  const handleDockResizeStart = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const aside = e.currentTarget.closest('aside');
    const startWidth = aside ? aside.getBoundingClientRect().width : dockWidth;
    dockDragRef.current = { startX: e.clientX, startWidth };
    setResizingDock(true);
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'col-resize';
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // trình duyệt cũ không hỗ trợ pointer capture
    }
  };

  const handleDockResizeMove = (e: PointerEvent<HTMLDivElement>) => {
    const drag = dockDragRef.current;
    if (!drag) return;
    const next = clampDockWidth(drag.startWidth + (drag.startX - e.clientX));
    dockPendingWidthRef.current = next;
    if (dockRafRef.current === null) {
      dockRafRef.current = requestAnimationFrame(() => {
        dockRafRef.current = null;
        if (dockPendingWidthRef.current !== null) {
          setDockWidth(dockPendingWidthRef.current);
          dockPendingWidthRef.current = null;
        }
      });
    }
  };

  const finishDockResize = (e?: PointerEvent<HTMLDivElement>) => {
    if (!dockDragRef.current) return;
    const finalWidth = clampDockWidth(dockPendingWidthRef.current ?? dockWidth);
    dockDragRef.current = null;
    cancelDockFrame();
    setDockWidth(finalWidth);
    persistDockWidth(finalWidth);
    setResizingDock(false);
    document.body.style.userSelect = '';
    document.body.style.cursor = '';
    if (e) {
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // ignore
      }
    }
  };

  const resetDockWidth = () => {
    const width = clampDockWidth(DOCK_DEFAULT_WIDTH);
    setDockWidth(width);
    persistDockWidth(width);
  };

  const handleDockResizeKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Home') {
      e.preventDefault();
      resetDockWidth();
      return;
    }
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const step = e.shiftKey ? 60 : 20;
    const width = clampDockWidth(dockWidth + (e.key === 'ArrowLeft' ? step : -step));
    setDockWidth(width);
    persistDockWidth(width);
  };

  const myTaskCount = useMemo(() => {
    if (!auth) return 0;
    let count = 0;
    for (const p of pipelines) {
      if (p.status !== 'RUNNING') continue;
      for (const s of p.steps) {
        if (
          s.assignedAgentId === auth.agentId &&
          (s.status === StepStatus.RUNNING || s.status === StepStatus.AWAITING_HUMAN)
        ) {
          count++;
        }
      }
    }
    return count;
  }, [auth, pipelines]);

  if (!auth) return null;

  const myAgent = agentsById[auth.agentId];
  const myRoleLabel = myAgent
    ? AGENT_ROLE_BY_KEY[myAgent.role]?.displayName || myAgent.role
    : AGENT_ROLE_BY_KEY[auth.role]?.displayName || auth.role;
  const statusVisual = myAgent ? STATUS_VISUAL[myAgent.status] : null;

  const isDirector = String(auth.role || '') === 'DIRECTOR';
  const tabs: Array<{ key: MemberTabKey; label: string; badge: number }> = [
    { key: 'task', label: '📌 Nhiệm vụ', badge: myTaskCount },
    { key: 'pipelines', label: '🔄 Dây chuyền', badge: 0 },
    { key: 'content', label: '🗂️ Nội dung', badge: 0 },
    { key: 'chat', label: '💬 Chat', badge: unreadChats },
    { key: 'notifications', label: '🔔 Báo', badge: unreadNotifications },
    // Chỉ Giám đốc thấy Quản trị đầy đủ; thành viên thường/Content chỉ có tab Harness của riêng mình.
    ...(isDirector
      ? [{ key: 'admin' as MemberTabKey, label: '⚙️ Quản trị', badge: 0 }]
      : [{ key: 'myharness' as MemberTabKey, label: '🧠 Harness', badge: 0 }]),
  ];

  const handleDragStart = (e: PointerEvent<HTMLDivElement>) => {
    dragStartYRef.current = e.clientY;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if pointer capture is unavailable
    }
  };

  const handleDragCancel = () => {
    dragStartYRef.current = null;
  };

  const handleDragEnd = (e: PointerEvent<HTMLDivElement>) => {
    if (dragStartYRef.current === null) return;
    const dy = e.clientY - dragStartYRef.current;
    dragStartYRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }

    if (dy < -30) {
      setMobileSnap((prev) => (prev === 'peek' ? 'half' : 'full'));
    } else if (dy > 30) {
      setMobileSnap((prev) => (prev === 'full' ? 'half' : 'peek'));
    } else {
      setMobileSnap((prev) => (prev === 'peek' ? 'half' : prev === 'half' ? 'full' : 'peek'));
    }
  };

  const mobileHeightClass =
    mobileSnap === 'peek'
      ? 'h-[60px]'
      : mobileSnap === 'half'
        ? 'h-[48dvh]'
        : 'h-[78dvh]';

  return (
    <>
      {/* Desktop Dock: kéo giãn 360px – 90vw, mặc định 560px */}
      {!sidePanelOpen ? (
        <button
          type="button"
          onClick={() => setSidePanelOpen(true)}
          className="absolute right-3 top-3 z-20 hidden shrink-0 rounded-full glass-btn-primary px-3.5 py-1.5 text-xs font-bold text-[#17263A] shadow-lg md:inline-flex"
        >
          🎛️ Bảng thành viên
          {myTaskCount + unreadChats + unreadNotifications > 0 && (
            <span className="ml-1.5 rounded-full bg-rose-500 px-1.5 text-[10px] text-white">
              {myTaskCount + unreadChats + unreadNotifications}
            </span>
          )}
        </button>
      ) : (
        <aside
          data-testid="member-dock"
          style={{ width: `${dockWidth}px`, maxWidth: '90vw' }}
          className="pointer-events-none absolute right-3 top-3 z-20 hidden max-h-[calc(100%-24px)] min-w-[360px] flex-col gap-2.5 md:flex"
        >
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Kéo để đổi chiều rộng bảng thành viên (nhấp đúp để về 560px)"
            aria-valuemin={DOCK_MIN_WIDTH}
            aria-valuemax={maxDockWidth()}
            aria-valuenow={Math.round(dockWidth)}
            tabIndex={0}
            data-testid="member-dock-resize-handle"
            onPointerDown={handleDockResizeStart}
            onPointerMove={handleDockResizeMove}
            onPointerUp={finishDockResize}
            onPointerCancel={finishDockResize}
            onLostPointerCapture={finishDockResize}
            onDoubleClick={resetDockWidth}
            onKeyDown={handleDockResizeKeyDown}
            onMouseEnter={() => setHoveringDockHandle(true)}
            onMouseLeave={() => setHoveringDockHandle(false)}
            onFocus={() => setHoveringDockHandle(true)}
            onBlur={() => setHoveringDockHandle(false)}
            className="group pointer-events-auto absolute -left-2 bottom-0 top-0 z-10 w-2 cursor-col-resize touch-none select-none outline-none"
          >
            <div
              style={{
                backgroundColor: resizingDock
                  ? '#57BFC0'
                  : hoveringDockHandle
                    ? 'rgba(87, 191, 192, 0.7)'
                    : 'transparent',
                boxShadow: resizingDock ? '0 0 8px rgba(87, 191, 192, 0.85)' : 'none',
              }}
              className="absolute inset-y-0 left-1/2 w-[3px] -translate-x-1/2 rounded-full transition-colors"
            />
          </div>

          <div className="pointer-events-auto relative flex items-center justify-between rounded-xl glass-dock px-3 py-1.5 pr-20 shadow-lg">
            <span className="text-xs font-bold text-sky-200">🎛️ Điều khiển thành viên</span>
            <button
              type="button"
              onClick={() => setSidePanelOpen(false)}
              className="glass-btn-ghost absolute right-2.5 top-1.5 shrink-0 px-2.5 py-0.5 text-[11px] z-10"
              aria-label="Thu gọn bảng thành viên"
            >
              Thu gọn
            </button>
          </div>

          <div className="pointer-events-auto">
            <MyAgentPanel />
          </div>

          <div className="pointer-events-auto flex min-h-0 flex-1 flex-col rounded-2xl glass-panel p-3 shadow-2xl">
            <div className="mb-2.5 grid grid-cols-3 gap-1 rounded-xl glass-tabs p-1">
              {tabs.map((t) => {
                const active = activeTab === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setActiveTab(t.key)}
                    className={`relative rounded-lg px-1 py-1.5 text-[10.5px] font-bold transition-colors ${
                      active
                        ? 'bg-[#57BFC0] text-[#17263A]'
                        : 'text-slate-300 hover:bg-[#22364A]'
                    }`}
                  >
                    <span className="truncate">{t.label}</span>
                    {t.badge > 0 && (
                      <span className="ml-1 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full glass-badge px-1 text-[9px] text-white">
                        {t.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto pr-0.5">
              {activeTab === 'task' && <MyTaskPanel />}
              {activeTab === 'pipelines' && <PipelineBoard />}
              {activeTab === 'content' && <ContentHub />}
              {activeTab === 'chat' && <ChatPanel />}
              {activeTab === 'notifications' && <NotificationsPanel />}
              {activeTab === 'admin' && (isDirector ? <AdminPanel /> : <MemberHarnessPanel />)}
              {activeTab === 'myharness' && <MemberHarnessPanel />}
            </div>
          </div>
        </aside>
      )}

      {/* Mobile Bottom Sheet (< 768px, kiểm ở 375px): kéo/chạm để mở, giữ phần trên cho canvas 3D */}
      <div
        data-testid="mobile-member-sheet"
        className={`fixed inset-x-0 bottom-0 z-30 flex flex-col rounded-t-2xl border-t glass-sheet transition-all duration-200 md:hidden ${mobileHeightClass}`}
      >
        <div
          onPointerDown={handleDragStart}
          onPointerUp={handleDragEnd}
          onPointerCancel={handleDragCancel}
          className="flex cursor-grab flex-col items-center px-3 pb-2 pt-2 active:cursor-grabbing touch-none"
        >
          <div className="mb-1.5 h-1.5 w-12 rounded-full bg-slate-500/70" />
          <div className="flex w-full items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5 truncate">
              {statusVisual && (
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: statusVisual.dotColor }}
                />
              )}
              <span className="font-bold text-white">{myRoleLabel}</span>
              <span className="text-[11px] text-slate-400">
                · {statusVisual?.label || 'Trực tuyến'}
              </span>
            </div>
            <span className="shrink-0 rounded-full border border-[#2E4257] bg-[#1C2E44] px-2 py-0.5 text-[10px] font-semibold text-[#57BFC0]">
              {mobileSnap === 'peek'
                ? '▲ Mở bảng'
                : mobileSnap === 'half'
                  ? '▲ Phóng to'
                  : '▼ Thu nhỏ'}
            </span>
          </div>
        </div>

        {mobileSnap !== 'peek' && (
          <>
            <div className="mx-3 mb-2 flex flex-wrap gap-1 rounded-xl bg-[#101B28] p-1">
              <button
                type="button"
                onClick={() => setMobileSection('agent')}
                className={`min-w-[64px] flex-1 whitespace-nowrap rounded-lg px-1.5 py-1 text-[10px] font-bold ${
                  mobileSection === 'agent'
                    ? 'bg-[#57BFC0] text-[#17263A]'
                    : 'text-slate-300'
                }`}
              >
                🤖 Agent
              </button>
              {tabs.map((t) => {
                const active = mobileSection === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => {
                      setMobileSection(t.key);
                      setActiveTab(t.key);
                    }}
                    className={`min-w-[64px] flex-1 whitespace-nowrap rounded-lg px-1.5 py-1 text-[10px] font-bold ${
                      active ? 'bg-[#57BFC0] text-[#17263A]' : 'text-slate-300'
                    }`}
                  >
                    {t.label.split(' ')[0]}{' '}
                    {t.badge > 0 && (
                      <span className="rounded-full bg-rose-500 px-1 text-[9px] text-white">
                        {t.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
              {mobileSection === 'agent' && <MyAgentPanel />}
              {mobileSection === 'task' && <MyTaskPanel />}
              {mobileSection === 'pipelines' && <PipelineBoard />}
              {mobileSection === 'content' && <ContentHub />}
              {mobileSection === 'chat' && <ChatPanel />}
              {mobileSection === 'notifications' && <NotificationsPanel />}
              {mobileSection === 'admin' && (isDirector ? <AdminPanel /> : <MemberHarnessPanel />)}
              {mobileSection === 'myharness' && <MemberHarnessPanel />}
            </div>
          </>
        )}
      </div>
    </>
  );
}
