import { useEffect, useMemo, useRef, useState } from 'react';
import { AGENT_ROLE_BY_KEY } from '@clb/shared';
import { FLOOR } from '../../config/officeLayout';
import { ROLE_VISUAL_STYLES } from '../../config/officeTheme';
import { useOfficeStore } from '../../stores/officeStore';
import { transientPositionStore } from '../../stores/transientPositionStore';

const W = 232;
const H = 138;

function project(x: number, z: number): { px: number; py: number } {
  const rangeX = FLOOR.maxX - FLOOR.minX;
  const rangeZ = FLOOR.maxZ - FLOOR.minZ;
  return {
    px: ((x - FLOOR.minX) / rangeX) * W,
    py: ((z - FLOOR.minZ) / rangeZ) * H,
  };
}

const ZONES_UI = [
  { key: 'desks', label: 'Bàn việc', rect: { minX: -19, maxX: 20.4, minZ: -13.4, maxZ: 13.4 }, preset: 'desks' as const },
  { key: 'meeting', label: 'Phòng họp', rect: { minX: -3.6, maxX: 3.6, minZ: 7.4, maxZ: 13.4 }, preset: 'meeting' as const },
  { key: 'lounge', label: 'Thư giãn', rect: { minX: 8.8, maxX: 14.2, minZ: 6.8, maxZ: 9.6 }, preset: 'lounge' as const },
  { key: 'cafe', label: 'Cafe', rect: { minX: 20.6, maxX: 34.5, minZ: -13.4, maxZ: 13.4 }, preset: 'cafe' as const },
];

interface Dot {
  id: string;
  px: number;
  py: number;
  color: string;
  label: string;
  isMine: boolean;
  offline: boolean;
}

/**
 * Bản đồ nhỏ góc trái dưới (Phần 6.1).
 * Cập nhật tối đa 10 lần/giây từ transientPositionStore, không re-render cảnh 3D.
 * Bấm chấm agent hoặc tên khu chỉ bay camera, không dịch chuyển nhân vật.
 * Thu gọn được và nhớ trạng thái trong bộ nhớ phiên; mobile nép lên trên joystick.
 */
export function Minimap() {
  const open = useOfficeStore((s) => s.minimapOpen);
  const setOpen = useOfficeStore((s) => s.setMinimapOpen);
  const agentIds = useOfficeStore((s) => s.agentIds);
  const agentsById = useOfficeStore((s) => s.agentsById);
  const myAgentId = useOfficeStore((s) => s.auth?.agentId ?? null);
  const selectAgent = useOfficeStore((s) => s.selectAgent);
  const setCameraPreset = useOfficeStore((s) => s.setCameraPreset);
  const [dots, setDots] = useState<Dot[]>([]);
  const timerRef = useRef<number | null>(null);

  // Nhớ trạng thái thu gọn qua phiên trình duyệt.
  useEffect(() => {
    try {
      const saved = window.sessionStorage.getItem('clb_minimap_open');
      if (saved === '0') setOpen(false);
      if (saved === '1') setOpen(true);
    } catch {
      // bỏ qua nếu bộ nhớ phiên bị chặn
    }
    // chỉ đọc một lần khi mở đầu
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    try {
      window.sessionStorage.setItem('clb_minimap_open', open ? '1' : '0');
    } catch {
      // bỏ qua
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const update = () => {
      const next: Dot[] = [];
      for (const id of agentIds) {
        const agent = agentsById[id];
        if (!agent) continue;
        const pos = transientPositionStore.getCurrentOrFallback(id, agent.position);
        const p = project(pos.x, pos.z);
        next.push({
          id,
          px: p.px,
          py: p.py,
          color: ROLE_VISUAL_STYLES[agent.role]?.accentHex || '#57BFC0',
          label: AGENT_ROLE_BY_KEY[agent.role]?.displayName || agent.role,
          isMine: id === myAgentId,
          offline: agent.status === 'OFFLINE',
        });
      }
      setDots(next);
    };
    update();
    timerRef.current = window.setInterval(update, 100);
    return () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
    };
  }, [open, agentIds, agentsById, myAgentId]);

  const zoneRects = useMemo(
    () =>
      ZONES_UI.map((zone) => {
        const a = project(zone.rect.minX, zone.rect.minZ);
        const b = project(zone.rect.maxX, zone.rect.maxZ);
        return { ...zone, x: a.px, y: a.py, w: Math.max(6, b.px - a.px), h: Math.max(6, b.py - a.py) };
      }),
    [],
  );

  if (!open) {
    return (
      <button
        type="button"
        data-testid="minimap-open"
        onClick={() => setOpen(true)}
        className="pointer-events-auto absolute bottom-3 left-3 z-[41] rounded-xl border border-[#2E4257] bg-[#101B28]/92 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 shadow-lg md:left-[336px] max-md:bottom-64"
      >
        🗺️ Bản đồ
      </button>
    );
  }

  return (
    <div
      data-testid="minimap"
      className="pointer-events-auto absolute bottom-3 left-3 z-[41] w-[248px] rounded-2xl border border-[#2E4257] bg-[#101B28]/95 p-2 shadow-2xl md:left-[336px] max-md:bottom-64 max-md:left-2 max-md:w-[210px]"
    >
      <div className="mb-1.5 flex items-center justify-between px-0.5">
        <span className="text-[11px] font-bold text-slate-200">🗺️ Bản đồ văn phòng</span>
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Thu gọn bản đồ"
          className="rounded-md px-1.5 py-0.5 text-[11px] text-slate-400 hover:text-slate-100"
        >
          ✕
        </button>
      </div>

      <div className="relative overflow-hidden rounded-xl border border-[#2E4257] bg-[#17263A]" style={{ width: W, height: H }}>
        {zoneRects.map((zone) => (
          <button
            key={zone.key}
            type="button"
            data-zone={zone.key}
            onClick={() => setCameraPreset(zone.preset)}
            title={`Bay camera tới ${zone.label}`}
            className="absolute border border-[#57BFC0]/35 bg-[#57BFC0]/10 text-left"
            style={{ left: zone.x, top: zone.y, width: zone.w, height: zone.h }}
          >
            <span className="block truncate px-1 pt-0.5 text-[9px] font-bold text-[#A8DCDD]">{zone.label}</span>
          </button>
        ))}

        {/* Cửa nối cafe tại x=20.5, z=-2.5..3.5 */}
        {(() => {
          const a = project(20.5, -2.5);
          const b = project(20.5, 3.5);
          return (
            <div
              className="absolute bg-[#E5B95F]/80"
              style={{ left: a.px, top: a.py, width: 2, height: Math.max(3, b.py - a.py) }}
              title="Cửa nối cafe"
            />
          );
        })()}

        {dots.map((dot) => (
          <button
            key={dot.id}
            type="button"
            data-minimap-agent={dot.id}
            onClick={() => selectAgent(dot.id, true)}
            title={dot.label}
            aria-label={`Bay camera tới ${dot.label}`}
            className={`absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 ${dot.isMine ? 'border-white shadow-[0_0_0_2px_#101B28,0_0_8px_#fff]' : 'border-[#101B28]'} ${dot.offline ? 'opacity-40' : 'opacity-100'}`}
            style={{ left: dot.px, top: dot.py, backgroundColor: dot.color }}
          />
        ))}
      </div>

      <div className="mt-1.5 flex flex-wrap gap-1 px-0.5">
        {ZONES_UI.map((zone) => (
          <button
            key={zone.key}
            type="button"
            onClick={() => setCameraPreset(zone.preset)}
            className="rounded-md border border-[#2E4257] bg-[#1C2E44] px-1.5 py-0.5 text-[10px] font-semibold text-slate-200 hover:border-[#57BFC0]"
          >
            {zone.label}
          </button>
        ))}
      </div>
    </div>
  );
}
