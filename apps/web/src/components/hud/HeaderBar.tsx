import { FormEvent, useEffect, useRef, useState } from 'react';
import { AGENT_ROLE_BY_KEY } from '@clb/shared';
import { CAMERA_PRESETS, CameraPresetKey } from '../../config/officeTheme';
import { loginWithMemberCode, loginWithTelegram, TelegramAuthData } from '../../services/api';
import { useOfficeStore } from '../../stores/officeStore';
import { API_BASE_URL } from '../../config/env';
import { useSpatialAudioStore } from '../../hooks/useSpatialAudio';
import { useMascotStore } from '../../stores/mascotStore';

const TELEGRAM_BOT_USERNAME =
  import.meta.env.VITE_TELEGRAM_BOT_USERNAME || 'clb_ai_office_bot';

function formatClock(): string {
  const d = new Date();
  const days = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm} · ${days[d.getDay()]}`;
}

export function HeaderBar() {
  const [clockText, setClockText] = useState(formatClock);
  const [loginOpen, setLoginOpen] = useState(false);
  const [memberCode, setMemberCode] = useState('CLB-CONTENT');
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const telegramWidgetRef = useRef<HTMLDivElement>(null);
  const telegramWidgetLoaded = useRef(false);

  const cameraPreset = useOfficeStore((s) => s.cameraPreset);
  const setCameraPreset = useOfficeStore((s) => s.setCameraPreset);
  const showConnectionLines = useOfficeStore((s) => s.showConnectionLines);
  const toggleConnectionLines = useOfficeStore((s) => s.toggleConnectionLines);
  const autoRotate = useOfficeStore((s) => s.autoRotate);
  const toggleAutoRotate = useOfficeStore((s) => s.toggleAutoRotate);
  const dayMode = useOfficeStore((s) => s.dayMode);
  const toggleDayMode = useOfficeStore((s) => s.toggleDayMode);
  const tourActive = useOfficeStore((s) => s.tourActive);
  const setTourActive = useOfficeStore((s) => s.setTourActive);
  const connectionStatus = useOfficeStore((s) => s.connectionStatus);
  const roomMode = useOfficeStore((s) => s.roomMode);
  const visitCode = useOfficeStore((s) => s.visitCode);
  const auth = useOfficeStore((s) => s.auth);
  const setAuthSession = useOfficeStore((s) => s.setAuthSession);
  const selectAgent = useOfficeStore((s) => s.selectAgent);

  const spatialAudioEnabled = useSpatialAudioStore((s) => s.enabled);
  const toggleSpatialAudio = useSpatialAudioStore((s) => s.toggleEnabled);

  useEffect(() => {
    const id = setInterval(() => setClockText(formatClock()), 1000);
    return () => clearInterval(id);
  }, []);

  // Esc đóng popover đăng nhập
  useEffect(() => {
    if (!loginOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setLoginOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [loginOpen]);

  // Load Telegram Login Widget script
  useEffect(() => {
    if (loginOpen && !telegramWidgetLoaded.current && telegramWidgetRef.current) {
      const script = document.createElement('script');
      script.src = 'https://telegram.org/js/telegram-widget.js?22';
      script.async = true;
      script.onload = () => {
        // @ts-ignore - Telegram Widget API
        if (window.TelegramLoginWidget) {
          // @ts-ignore
          window.TelegramLoginWidget.onAuth(async (authData: TelegramAuthData) => {
            try {
              setLoginLoading(true);
              setLoginError(null);
              const session = await loginWithTelegram(authData);
              setAuthSession(session);
              selectAgent(session.agentId, true);
              setLoginOpen(false);
            } catch (err) {
              setLoginError((err as Error).message || 'Đăng nhập Telegram thất bại');
            } finally {
              setLoginLoading(false);
            }
          });
        }
        telegramWidgetLoaded.current = true;
      };
      document.body.appendChild(script);

      return () => {
        document.body.removeChild(script);
      };
    }
  }, [loginOpen, setAuthSession, selectAgent]);

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    if (!memberCode.trim()) return;
    setLoginLoading(true);
    setLoginError(null);
    try {
      const session = await loginWithMemberCode(memberCode);
      setAuthSession(session);
      selectAgent(session.agentId, true);
      setLoginOpen(false);
    } catch (err) {
      setLoginError((err as Error).message || 'Mã thành viên không hợp lệ');
    } finally {
      setLoginLoading(false);
    }
  };

  const statusDotClass =
    connectionStatus === 'connected'
      ? 'bg-emerald-400 shadow-[0_0_8px_#22c55e]'
      : connectionStatus === 'connecting'
        ? 'bg-amber-400 animate-pulse'
        : 'bg-rose-500';

  const statusLabel =
    connectionStatus === 'connected'
      ? `Realtime · ${roomMode === 'agents' ? 'room:agents' : 'room:guests'}`
      : connectionStatus === 'connecting'
        ? 'Đang kết nối...'
        : 'Mất kết nối';

  return (
    <header className="relative z-30 flex flex-wrap items-center gap-1.5 border-b border-[#2E4257] bg-[#17263A] px-2.5 py-1.5 md:gap-2 md:px-3.5 md:py-2.5">
      <div className="mr-1 text-base font-extrabold tracking-tight md:text-lg">
        🤖 CLB AI <span className="text-[#57BFC0]">OFFICE 3D</span>
      </div>

      <div className="hidden rounded-full border border-[#2E4257] bg-[#1C2E44] px-3 py-1 text-xs font-bold text-slate-200 sm:block">
        {clockText}
      </div>

      {/* Các nút góc nhìn đặt sẵn */}
      <div className="order-3 flex w-full items-center gap-1.5 overflow-x-auto pb-0.5 md:order-none md:w-auto md:flex-wrap md:overflow-visible md:pb-0">
        {(Object.keys(CAMERA_PRESETS) as CameraPresetKey[]).map((key) => {
          const active = cameraPreset === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setCameraPreset(key)}
              className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors md:px-3 md:text-xs ${
                active
                  ? 'border-[#57BFC0] bg-[#57BFC0] text-[#17263A]'
                  : 'border-[#2E4257] bg-[#1C2E44] text-slate-100 hover:border-[#57BFC0]'
              }`}
            >
              {CAMERA_PRESETS[key].label}
            </button>
          );
        })}

        <button
          type="button"
          onClick={toggleConnectionLines}
          className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors md:px-3 md:text-xs ${
            showConnectionLines
              ? 'border-[#57BFC0] bg-[#57BFC0]/20 text-[#9BC7A8]'
              : 'border-[#2E4257] bg-[#1C2E44] text-slate-300 hover:border-[#57BFC0]'
          }`}
        >
          🔗 Đường kết nối
        </button>

        <button
          type="button"
          onClick={toggleAutoRotate}
          className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors md:px-3 md:text-xs ${
            autoRotate
              ? 'border-[#57BFC0] bg-[#57BFC0] text-[#17263A] font-bold'
              : 'border-[#2E4257] bg-[#1C2E44] text-slate-200 hover:border-[#57BFC0]'
          }`}
        >
          🔄 {autoRotate ? 'Tự xoay: Bật' : 'Tự xoay: Tắt'}
        </button>

        <button
          type="button"
          onClick={toggleDayMode}
          className="shrink-0 rounded-full border border-[#2E4257] bg-[#1C2E44] px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:border-[#57BFC0] md:px-3 md:text-xs"
        >
          {dayMode ? '🌙 Chế độ đêm' : '☀️ Chế độ ngày'}
        </button>

        <button
          type="button"
          onClick={toggleSpatialAudio}
          className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors md:px-3 md:text-xs ${
            spatialAudioEnabled
              ? 'border-[#57BFC0] bg-[#57BFC0]/20 text-[#9BC7A8]'
              : 'border-[#2E4257] bg-[#1C2E44] text-slate-300 hover:border-[#57BFC0]'
          }`}
        >
          🔊 {spatialAudioEnabled ? 'Âm thanh: Bật' : 'Âm thanh: Tắt'}
        </button>

        <button
          type="button"
          onClick={() => setTourActive(!tourActive)}
          className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors md:px-3 md:text-xs ${
            tourActive
              ? 'border-[#57BFC0] bg-[#57BFC0] text-slate-950'
              : 'border-[#2E4257] bg-[#1C2E44] text-[#A8DCDD] hover:border-[#57BFC0]'
          }`}
        >
          {tourActive ? '⏹ Dừng tour' : '🎬 Tour tự động'}
        </button>

        <button
          type="button"
          data-testid="mascot-guide-button"
          onClick={() => useMascotStore.getState().startGuidedTour()}
          className="shrink-0 rounded-full border border-[#F06FC2]/70 bg-[#1C2E44] px-2.5 py-1 text-[11px] font-semibold text-pink-100 hover:bg-[#F06FC2] hover:text-[#17263A] md:px-3 md:text-xs"
        >
          🦊 Hướng dẫn
        </button>
      </div>

      {/* Trạng thái Socket + Chế độ Khách / Đăng nhập thành viên */}
      <div className="ml-auto flex items-center gap-1.5 md:gap-2">
        {!auth && (
          <div
            data-testid="guest-mode-badge"
            className="flex items-center gap-1 rounded-full border border-[#57BFC0]/60 bg-[#17263A] px-2.5 py-1 text-[11px] font-bold text-[#A8DCDD] md:text-xs"
          >
            <span>🧳 Khách tham quan</span>
            {visitCode && <span className="hidden text-[#A8DCDD] sm:inline">· {visitCode}</span>}
          </div>
        )}

        <div className="flex items-center gap-1.5 rounded-full border border-[#2E4257] bg-[#1C2E44] px-2.5 py-1 text-[11px] text-slate-300 md:px-3 md:text-xs">
          <span className={`inline-block h-2 w-2 rounded-full ${statusDotClass}`} />
          <span className="hidden sm:inline">{statusLabel}</span>
          <span className="sm:hidden">{roomMode === 'agents' ? 'Agent' : 'Khách'}</span>
        </div>

        {auth ? (
          <div className="flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-950/50 px-2.5 py-1 text-[11px] md:px-3 md:text-xs">
            <span className="font-bold text-emerald-300">
              {AGENT_ROLE_BY_KEY[auth.role]?.displayName || auth.role}
            </span>
            <button
              type="button"
              onClick={() => setAuthSession(null)}
              className="ml-1 rounded-full bg-slate-800 px-2 py-0.5 text-[10.5px] font-semibold text-slate-200 hover:bg-rose-700 md:px-2.5 md:text-[11px]"
            >
              Đăng xuất
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setLoginOpen((v) => !v)}
            className="rounded-full border border-[#57BFC0]/70 bg-[#1C2E44] px-2.5 py-1 text-[11px] font-semibold text-[#9BC7A8] hover:bg-[#57BFC0] hover:text-[#17263A] md:px-3 md:text-xs"
          >
            🔑 Đăng nhập
          </button>
        )}
      </div>

      {/* Popover đăng nhập tối thiểu bằng mã thành viên */}
      {loginOpen && !auth && (
        <form
          onSubmit={handleLogin}
          className="absolute right-3 top-full z-40 mt-2 w-72 max-w-[calc(100vw-24px)] rounded-2xl border border-[#2E4257] bg-[#17263A]/95 p-3.5 shadow-2xl backdrop-blur"
        >
          <div className="mb-1.5 text-xs font-bold text-slate-100">
            Đăng nhập thành viên (vào room:agents)
          </div>

          {/* Telegram Login Widget */}
          <div
            ref={telegramWidgetRef}
            className="mb-3"
            data-telegram-login={TELEGRAM_BOT_USERNAME}
            data-auth-url={`${API_BASE_URL}/auth/telegram-login`}
            data-request-access="write"
            data-size="large"
            data-radius="8"
          />

          <div className="relative mb-2.5">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-[#2E4257]" />
            </div>
            <div className="relative flex justify-center text-xs">
              <span className="bg-[#17263A]/95 px-2 text-slate-500">HOẶC</span>
            </div>
          </div>

          <p className="mb-2.5 text-[11px] text-slate-400">
            Nhập mã CLB-&lt;VAI TRÒ&gt;, ví dụ: <code className="text-sky-300">CLB-CONTENT</code>
          </p>
          <input
            type="text"
            value={memberCode}
            onChange={(e) => setMemberCode(e.target.value)}
            placeholder="CLB-CONTENT"
            className="mb-2 w-full rounded-lg border border-[#2E4257] bg-[#101B28] px-2.5 py-1.5 text-xs text-white outline-none focus:border-[#57BFC0]"
          />
          {loginError && <div className="mb-2 text-[11px] text-rose-400">{loginError}</div>}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setLoginOpen(false)}
              className="rounded-lg border border-[#2E4257] px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-800"
            >
              Đóng
            </button>
            <button
              type="submit"
              disabled={loginLoading}
              className="rounded-lg bg-[#57BFC0] px-3 py-1 text-xs font-bold text-[#17263A] hover:opacity-90 disabled:opacity-50"
            >
              {loginLoading ? 'Đang vào...' : 'Vào phòng'}
            </button>
          </div>
        </form>
      )}
    </header>
  );
}
