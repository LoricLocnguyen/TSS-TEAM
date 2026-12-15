import { useEffect, useMemo } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { CAMERA_PRESETS, PALETTE } from '../../config/officeTheme';
import { useCafeStore } from '../../stores/cafeStore';
import { useOfficeStore } from '../../stores/officeStore';
import { AgentCharacter } from './AgentCharacter';
import { CameraRig } from './CameraRig';
import { ConnectionLines } from './ConnectionLines';
import { DesksLayer } from './DeskStation';
import { OfficeEnvironment } from './OfficeEnvironment';
import { PlayerController } from './PlayerController';
import { ReactionEffects } from './ReactionEffects';
import { MascotCharacter } from './MascotCharacter';
import { SpatialAudioManager } from './SpatialAudioManager';

/**
 * Tone mapping/exposure dùng chung cho ngày & đêm.
 * ACES giữ vùng sáng kem–gỗ không bị cháy, exposure chỉ nhích nhẹ theo chế độ.
 */
function SceneTone({ dayMode }: { dayMode: boolean }) {
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);
  const camera = useThree((state) => state.camera);

  useEffect(() => {
    gl.toneMapping = THREE.ACESFilmicToneMapping;
    gl.toneMappingExposure = dayMode ? 1.14 : 1.2;
    gl.outputColorSpace = THREE.SRGBColorSpace;
  }, [gl, dayMode]);

  // Photo booth (Phần 6.2): render lại 1 frame trước khi chụp để buffer WebGL không bị trống.
  useEffect(() => {
    const w = window as unknown as { __clbRenderOnce?: () => void; __clbScene?: THREE.Scene };
    w.__clbRenderOnce = () => gl.render(scene, camera);
    if (import.meta.env.DEV) {
      w.__clbScene = scene;
      (window as unknown as Record<string, unknown>).__clbBox3 = THREE.Box3;
      (window as unknown as Record<string, unknown>).__clbVector3 = THREE.Vector3;
    }
    return () => { delete w.__clbRenderOnce; if (import.meta.env.DEV) delete w.__clbScene; };
  }, [gl, scene, camera]);

  return null;
}

function JukeboxAudioSync() {
  const jukebox = useOfficeStore((s) => s.jukebox);
  const auth = useOfficeStore((s) => s.auth);
  useEffect(() => {
    void import('../../services/cafeJukeboxAudio').then((m) => {
      const onMute = (e: Event) => {
        const muted = Boolean((e as CustomEvent<boolean>).detail);
        if (muted || !jukebox.playing || !jukebox.trackId) m.stopJukeboxAudio();
      };
      window.addEventListener('clb-jukebox-mute', onMute);
      const apply = () => {
        if (!jukebox.playing || !jukebox.trackId) { m.stopJukeboxAudio(); return; }
        if (m.isJukeboxMuted()) { m.stopJukeboxAudio(); return; }
        m.playJukeboxTrack(jukebox.trackId, jukebox.startedAt, 0.16);
      };
      apply();
      const timer = window.setInterval(() => {
        if (!jukebox.playing || !jukebox.trackId) return;
        if (m.isJukeboxMuted()) { m.stopJukeboxAudio(); return; }
        const pos = auth ? (window as unknown as { __clbPlayer?: { x: number; z: number } }).__clbPlayer : undefined;
        const dx = pos && Number.isFinite(pos.x) ? pos.x - 33.6 : 99;
        const dz = pos && Number.isFinite(pos.z) ? pos.z - 11.4 : 99;
        const dist = Math.hypot(dx, dz);
        const volume = Math.max(0, Math.min(0.22, 0.22 * (1 - dist / 26)));
        m.setJukeboxVolume(volume);
        if (!m.isJukeboxPlayingAudio(jukebox.trackId)) {
          m.playJukeboxTrack(jukebox.trackId, jukebox.startedAt, volume);
        }
      }, 500);
      return () => { window.clearInterval(timer); window.removeEventListener('clb-jukebox-mute', onMute); m.stopJukeboxAudio(); };
    }).catch(() => undefined);
  }, [jukebox.trackId, jukebox.playing, jukebox.startedAt, auth?.agentId]);
  return null;
}

export function OfficeSceneCanvas() {
  const agentIds = useOfficeStore((s) => s.agentIds);
  const agentsById = useOfficeStore((s) => s.agentsById);
  const dayMode = useOfficeStore((s) => s.dayMode);
  const myAgentId = useOfficeStore((s) => s.auth?.agentId ?? null);
  const myCafePose = useCafeStore((s) => s.pose);
  const myCafeItem = useCafeStore((s) => s.heldItem);

  const agents = useMemo(
    () => agentIds.map((id) => agentsById[id]).filter(Boolean),
    [agentIds, agentsById],
  );

  const bgColor = dayMode ? PALETTE.skyDay : PALETTE.skyNight;

  return (
    <Canvas
      shadows={false}
      // Tối ưu Phần 5 vòng 2: DPR trần 1.5 thay vì 1.75. Đây là đánh đổi rõ ràng:
      // hình nét hơn ở màn hình Retina bị giảm nhẹ, bù lại FPS tăng rõ trong cafe.
      dpr={[1, 1.5]}
      camera={{
        fov: 46,
        near: 0.1,
        far: 300,
        position: CAMERA_PRESETS.overview.position,
      }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
      className="h-full w-full"
    >
      <color attach="background" args={[bgColor]} />
      <fog attach="fog" args={[bgColor, 85, 165]} />
      <SceneTone dayMode={dayMode} />

      {/* Ánh sáng tĩnh: ambient kem + hemisphere + 1 nắng chính + 2 điểm nhấn.
          Tổng 5 đèn (≤ 5), 0 đèn động, giữ nguyên FPS. */}
      <ambientLight color={PALETTE.ambientWarm} intensity={dayMode ? 0.7 : 0.44} />
      <hemisphereLight
        color={PALETTE.wallCream}
        groundColor={PALETTE.floorWood}
        intensity={dayMode ? 0.95 : 0.64}
      />
      <directionalLight
        position={[14, 22, 12]}
        color={PALETTE.sunWarm}
        intensity={dayMode ? 0.9 : 0.5}
      />
      <pointLight position={[-15, 4, -4]} color={PALETTE.aqua} intensity={dayMode ? 0.18 : 0.3} distance={24} />
      <pointLight position={[6, 5, 6]} color={PALETTE.warmYellow} intensity={dayMode ? 0.2 : 0.3} distance={20} />

      <OfficeEnvironment dayMode={dayMode} />
      <DesksLayer />
      <ConnectionLines />

      {agents.map((agent) => (
        <AgentCharacter
          key={agent.id}
          agent={agent}
          cafePose={agent.id === myAgentId ? myCafePose : (agent.cafePose ?? null)}
          cafeItem={agent.id === myAgentId ? myCafeItem : (agent.cafeItem ?? null)}
        />
      ))}

      <SpatialAudioManager agents={agents} />
      {/* Mascot hướng dẫn viên ở sảnh (NPC riêng, không phải agent). */}
      <MascotCharacter />
      <JukeboxAudioSync />

      <ReactionEffects />
      <PlayerController />
      <CameraRig />
    </Canvas>
  );
}
