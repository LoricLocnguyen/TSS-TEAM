import { useEffect } from 'react';
import { HeaderBar } from './components/hud/HeaderBar';
import { SelectedAgentCard } from './components/hud/SelectedAgentCard';
import { SidePanel } from './components/hud/SidePanel';
import { SystemNotifyBanner } from './components/hud/SystemNotifyBanner';
import { MemberWorkspaceDock } from './components/member/MemberWorkspaceDock';
import { MoveHint } from './components/hud/MoveHint';
import { CafePrompt } from './components/hud/CafePrompt';
import { MascotGuideButton, MascotDialog } from './components/hud/MascotDialog';
import { MascotPrompt } from './components/hud/MascotPrompt';
import { CafeMenu } from './components/hud/CafeMenu';
import { EmoteWheel } from './components/hud/EmoteWheel';
import { Minimap } from './components/hud/Minimap';
import { TouchJoystick } from './components/hud/TouchJoystick';
import { OfficeSceneCanvas } from './components/scene/OfficeSceneCanvas';
import { fetchAgents, fetchPipelines } from './services/api';
import { syncGuestHistory } from './services/guestActions';
import { connectOfficeSocket, disconnectOfficeSocket } from './services/socketClient';
import { useMovementInput } from './hooks/useMovementInput';
import { useOfficeStore } from './stores/officeStore';

export function App() {
  const loadingInitial = useOfficeStore((s) => s.loadingInitial);
  const initialError = useOfficeStore((s) => s.initialError);
  const auth = useOfficeStore((s) => s.auth);
  const dayMode = useOfficeStore((s) => s.dayMode);
  const authToken = auth?.token || null;

  // WASD / Shift / F cho nhân vật của thành viên đang đăng nhập (guest: không gắn gì)
  useMovementInput();

  // Apply day/night mode class to document for glassmorphism CSS variables
  useEffect(() => {
    if (dayMode) {
      document.documentElement.classList.add('day-mode');
      document.body.classList.add('day-mode');
    } else {
      document.documentElement.classList.remove('day-mode');
      document.body.classList.remove('day-mode');
    }
  }, [dayMode]);

  // 1. Nạp dữ liệu thật ban đầu từ server (GET /api/agents + GET /api/pipelines; truyền token nếu đã đăng nhập)
  useEffect(() => {
    let cancelled = false;
    Promise.all([fetchAgents(), fetchPipelines(authToken)])
      .then(([agents, pipelines]) => {
        if (!cancelled) {
          useOfficeStore.getState().setInitialData(agents, pipelines);
        }
      })
      .catch((err: Error) => {
        if (!cancelled) {
          useOfficeStore.getState().setLoadingError(
            err.message || 'Không kết nối được server backend',
          );
        }
      });

    void syncGuestHistory();

    return () => {
      cancelled = true;
    };
  }, [authToken]);

  // 2. Kết nối Socket.io (guests mặc định, hoặc agents khi đã đăng nhập)
  useEffect(() => {
    connectOfficeSocket(authToken);
    return () => {
      disconnectOfficeSocket();
    };
  }, [authToken]);

  // 3. Nạp lịch sử chat + thông báo khi thành viên đăng nhập / F5
  useEffect(() => {
    if (!authToken) return;
    const store = useOfficeStore.getState();
    store.loadChatHistory(authToken, true);
    store.loadNotificationHistory(authToken, true);
  }, [authToken]);

  // 4. Tự dọn bong bóng chat / hiệu ứng handoff / reaction / banner hết hạn
  useEffect(() => {
    const timer = setInterval(() => {
      useOfficeStore.getState().pruneTransientOverlays();
    }, 450);
    return () => clearInterval(timer);
  }, []);

  // 5. Trạng thái Harness thật cho 3D: nạp ban đầu + đồng bộ định kỳ khi còn kết nối.
  // Mất kết nối thì giữ trạng thái cũ (không giả lập run mới).
  useEffect(() => {
    void useOfficeStore.getState().refreshHarnessStatus();
    const timer = setInterval(() => {
      const st = useOfficeStore.getState();
      if (st.connectionStatus === 'connected') void st.refreshHarnessStatus();
    }, 15000);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="flex h-full w-full flex-col bg-[#101B28] text-[#F4F1E8]">
      <HeaderBar />

      <main className="relative min-h-0 flex-1 overflow-hidden bg-[#101B28]">
        <OfficeSceneCanvas />

        <div className="pointer-events-none absolute left-3 top-3 z-10 hidden rounded-xl border border-[#2E4257] bg-[#101B28]/80 px-3 py-1.5 text-xs text-slate-300 md:block">
          🖱️ Kéo để xoay · Lăn chuột để zoom · Bấm vào nhân vật để xem chi tiết
        </div>

        <SystemNotifyBanner />
        <SelectedAgentCard />
        <MoveHint />
        <CafePrompt />
        <CafeMenu />
        <MascotPrompt />
        <MascotGuideButton />
        <MascotDialog />
        <Minimap />
        <EmoteWheel />
        <TouchJoystick />

        {/* Chưa đăng nhập: bản xem khách (Phần 4); Đã đăng nhập: giao diện thành viên đầy đủ (Phần 5) */}
        {auth ? <MemberWorkspaceDock /> : <SidePanel />}

        {loadingInitial && (
          <div className="absolute inset-0 z-40 flex items-center justify-center bg-[#101B28]">
            <div className="flex flex-col items-center gap-4 text-center">
              <div className="relative w-32 h-32">
                <svg viewBox="0 0 128 128" className="w-full h-full">
                  <defs>
                    <linearGradient id="clbGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#57BFC0" />
                      <stop offset="50%" stopColor="#c77dff" />
                      <stop offset="100%" stopColor="#E5B95F" />
                    </linearGradient>
                    <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
                      <feGaussianBlur stdDeviation="4" result="coloredBlur" />
                      <feMerge>
                        <feMergeNode in="coloredBlur" />
                        <feMergeNode in="SourceGraphic" />
                      </feMerge>
                    </filter>
                  </defs>
                  <circle cx="64" cy="64" r="58" fill="none" stroke="url(#clbGradient)" strokeWidth="6" filter="url(#glow)" strokeLinecap="round">
                    <animateTransform
                      attributeName="transform"
                      type="rotate"
                      from="0 64 64"
                      to="360 64 64"
                      dur="2s"
                      repeatCount="indefinite"
                    />
                  </circle>
                  <text x="64" y="72" fontFamily="Arial, sans-serif" fontSize="36" fontWeight="bold" fill="#ffffff" textAnchor="middle" dominantBaseline="middle">CLB</text>
                </svg>
              </div>
              <div className="glass-panel rounded-2xl px-6 py-4 text-sm font-semibold text-slate-100 shadow-2xl">
                Đang tải dữ liệu văn phòng 3D từ server...
              </div>
            </div>
          </div>
        )}

        {initialError && (
          <div className="absolute inset-x-4 bottom-20 z-40 mx-auto max-w-md rounded-2xl border border-rose-500/60 bg-rose-950/90 p-4 text-center text-xs text-rose-100 shadow-2xl">
            <div className="font-bold">Không thể nạp dữ liệu từ server</div>
            <div className="mt-1 text-rose-200">{initialError}</div>
          </div>
        )}
      </main>
    </div>
  );
}

export default App;
