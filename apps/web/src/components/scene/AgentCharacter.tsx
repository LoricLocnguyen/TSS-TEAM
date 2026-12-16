import { Suspense, memo, useEffect, useMemo, useRef, useState } from 'react';
import { Billboard, Html } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { AGENT_ROLE_BY_KEY, CafeItem, CafePose, EmoteType, HarnessPublicState, cafeItemDef } from '@clb/shared';
import { PALETTE } from '../../config/officeTheme';
import { triggerGuestReaction } from '../../services/guestActions';
import { useOfficeStore } from '../../stores/officeStore';
import { transientPositionStore } from '../../stores/transientPositionStore';
import { AgentRecord } from '../../types/office';
import { AgentAvatar } from './AgentAvatar';

function lerpAngle(cur: number, goal: number, k: number): number {
  let d = (goal - cur) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return cur + d * k;
}

const EMOTE_ICON: Record<EmoteType, string> = {
  WAVE: '👋', CLAP: '👏', HEART: '❤️', LAUGH: '😂', HOP: '✨', NOD: '👍',
};

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

const nameLabelCache = new Map<string, THREE.CanvasTexture>();

function getNameLabelTexture(role: string, displayName: string, realUserName: string): THREE.CanvasTexture {
  const key = `${role}|${displayName}|${realUserName}`;
  const cached = nameLabelCache.get(key);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');

  ctx.fillStyle = 'rgba(8, 17, 42, 0.92)';
  ctx.beginPath();
  ctx.roundRect(4, 18, 504, 92, 28);
  ctx.fill();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = '#F8FAFC';
  ctx.font = '700 34px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(displayName, 256, 52);
  ctx.fillStyle = '#CBD5E1';
  ctx.font = '400 24px Arial, sans-serif';
  ctx.fillText(realUserName, 256, 86);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  nameLabelCache.set(key, texture);
  return texture;
}

const HARNESS_BADGE_COLOR: Record<HarnessPublicState, { bg: string; fg: string; dot: string }> = {
  IDLE: { bg: 'rgba(15, 23, 42, 0.82)', fg: '#CBD5E1', dot: '#94A3B8' },
  RUNNING: { bg: 'rgba(8, 47, 73, 0.92)', fg: '#E0F2FE', dot: '#38BDF8' },
  WAITING_APPROVAL: { bg: 'rgba(69, 26, 3, 0.92)', fg: '#FEF3C7', dot: '#F59E0B' },
  ERROR: { bg: 'rgba(76, 5, 25, 0.92)', fg: '#FFE4E6', dot: '#FB7185' },
  BLOCKED: { bg: 'rgba(59, 7, 100, 0.92)', fg: '#F3E8FF', dot: '#C084FC' },
  RECENTLY_DONE: { bg: 'rgba(5, 46, 22, 0.92)', fg: '#DCFCE7', dot: '#4ADE80' },
};

const harnessBadgeCache = new Map<string, THREE.CanvasTexture>();

/** Badge trạng thái Harness vẽ lên CanvasTexture, dùng trên Billboard (không thêm Html). */
function getHarnessBadgeTexture(state: HarnessPublicState, label: string): THREE.CanvasTexture {
  const key = `${state}|${label}`;
  const cached = harnessBadgeCache.get(key);
  if (cached) return cached;
  const palette = HARNESS_BADGE_COLOR[state] || HARNESS_BADGE_COLOR.IDLE;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');
  ctx.fillStyle = palette.bg;
  ctx.beginPath();
  ctx.roundRect(8, 14, 496, 68, 34);
  ctx.fill();
  ctx.strokeStyle = palette.dot;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = palette.dot;
  ctx.beginPath();
  ctx.arc(58, 48, 15, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = palette.fg;
  ctx.font = '700 34px Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const text = label.length > 22 ? `${label.slice(0, 21)}…` : label;
  ctx.fillText(text, 92, 50);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  harnessBadgeCache.set(key, texture);
  return texture;
}

const harnessBubbleCache = new Map<string, THREE.CanvasTexture>();

function getHarnessBubbleTexture(text: string): THREE.CanvasTexture {
  const cached = harnessBubbleCache.get(text);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');
  ctx.fillStyle = 'rgba(248, 250, 252, 0.96)';
  ctx.beginPath();
  ctx.roundRect(16, 12, 480, 110, 36);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(236, 120);
  ctx.lineTo(276, 120);
  ctx.lineTo(256, 148);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#0F172A';
  ctx.font = '700 40px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text.length > 20 ? `${text.slice(0, 19)}…` : text, 256, 68);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  harnessBubbleCache.set(text, texture);
  return texture;
}

interface AgentCharacterProps {
  agent: AgentRecord;
  cafePose?: CafePose | null;
  cafeItem?: CafeItem | null;
}

function HeldItem({ item }: { item: CafeItem }) {
  const def = cafeItemDef(item);
  if (!def) return null;
  const steamRef = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (!steamRef.current) return;
    if (prefersReducedMotion()) { steamRef.current.visible = false; return; }
    steamRef.current.visible = true;
    const t = (clock.getElapsedTime() * 0.5) % 1;
    steamRef.current.position.y = 0.2 + t * 0.3;
    steamRef.current.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        ((obj as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = 0.15 * (1 - t);
      }
    });
  });
  return (
    <group position={[0.42, 1.28, 0.16]}>
      {item === 'cake' ? (
        <>
          <mesh position={[0, 0.06, 0]}>
            <boxGeometry args={[0.26, 0.16, 0.22]} />
            <meshLambertMaterial color={def.colorHex} />
          </mesh>
          <mesh position={[0, 0.18, 0]}>
            <boxGeometry args={[0.28, 0.06, 0.24]} />
            <meshLambertMaterial color={PALETTE.ivoryText} />
          </mesh>
          <mesh position={[0, 0.01, 0]}>
            <cylinderGeometry args={[0.16, 0.17, 0.03, 12]} />
            <meshLambertMaterial color={PALETTE.ivoryShade} />
          </mesh>
        </>
      ) : (
        <>
          <mesh>
            <cylinderGeometry args={[0.11, 0.09, 0.24, 10]} />
            <meshLambertMaterial color={PALETTE.ivoryText} />
          </mesh>
          <mesh position={[0, 0.05, 0]}>
            <cylinderGeometry args={[0.115, 0.115, 0.14, 10]} />
            <meshLambertMaterial color={def.colorHex} />
          </mesh>
          <mesh position={[0, 0.13, 0]}>
            <cylinderGeometry args={[0.12, 0.12, 0.03, 10]} />
            <meshLambertMaterial color={PALETTE.deskWoodDark} />
          </mesh>
          {def.hot && (
            <group ref={steamRef}>
              <mesh position={[0, 0.2, 0]}>
                <sphereGeometry args={[0.06, 6, 6]} />
                <meshBasicMaterial color="#FFFFFF" transparent opacity={0.15} depthWrite={false} />
              </mesh>
            </group>
          )}
        </>
      )}
    </group>
  );
}


function AgentCharacterInner({ agent, cafePose = null, cafeItem = null }: AgentCharacterProps) {
  const groupRef = useRef<THREE.Group>(null);
  const ringRef = useRef<THREE.Mesh>(null);

  const selectedAgentId = useOfficeStore((s) => s.selectedAgentId);
  const selectAgent = useOfficeStore((s) => s.selectAgent);
  const bubble = useOfficeStore((s) => s.activeBubbles[agent.id]);
  const harness = useOfficeStore((s) => s.harnessStatusByAgentId[agent.id]);
  const activeEmoteState = useOfficeStore((s) => s.activeEmotes[agent.id]);
  const handoffEffect = useOfficeStore((s) => s.handoffEffects[agent.id]);


  const [isMoving, setIsMoving] = useState(false);
  const [isAtDesk, setIsAtDesk] = useState(true);
  const [emoteFx, setEmoteFx] = useState<{ type: EmoteType; startedAt: number; expiresAt: number } | null>(null);
  const emoteFxRef = useRef<typeof emoteFx>(null);
  const isMovingRef = useRef(false);
  const isAtDeskRef = useRef(true);
  const emoteGroupRef = useRef<THREE.Group>(null);

  const deskMeta = AGENT_ROLE_BY_KEY[agent.role];
  const isSelected = selectedAgentId === agent.id;

  // Đồng bộ emote từ store; về null khi hết hạn. WASD hủy emote trong useFrame bên dưới.
  useEffect(() => {
    const next = activeEmoteState
      ? { type: activeEmoteState.emote, startedAt: activeEmoteState.startedAt, expiresAt: activeEmoteState.expiresAt }
      : null;
    emoteFxRef.current = next;
    setEmoteFx((prev) => {
      if (next && prev && next.type === prev.type && next.startedAt === prev.startedAt) return prev;
      return next;
    });
  }, [activeEmoteState]);

  const initialPos = useMemo<[number, number, number]>(() => {
    const t = transientPositionStore.get(agent.id);
    if (t) return [t.current.x, t.current.y, t.current.z];
    return [agent.position.x, agent.position.y, agent.position.z];
  }, [agent.id, agent.position.x, agent.position.y, agent.position.z]);

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.1);
    const group = groupRef.current;
    if (!group) return;

    const tr = transientPositionStore.get(agent.id);
    if (tr) {
      const dx = tr.target.x - tr.current.x;
      const dz = tr.target.z - tr.current.z;
      const dist = Math.hypot(dx, dz);

      const movingNow = dist > 0.06 || performance.now() < tr.walkingHintUntil;
      if (movingNow !== isMovingRef.current) {
        isMovingRef.current = movingNow;
        setIsMoving(movingNow);
      }
      // WASD hủy emote đang diễn: xóa ở store để icon biến mất ngay, nhân vật đi bộ tiếp.
      if (movingNow && emoteFxRef.current) {
        emoteFxRef.current = null;
        useOfficeStore.getState().clearAgentEmote(agent.id);
        if (emoteGroupRef.current) {
          emoteGroupRef.current.position.y = 0;
          emoteGroupRef.current.rotation.set(0, 0, 0);
        }
        setEmoteFx(null);
      }
      if (emoteGroupRef.current) {
        const fx = emoteFxRef.current;
        const now = Date.now();
        if (fx && now < fx.expiresAt && !movingNow) {
          const t = Math.min(1, (now - fx.startedAt) / Math.max(1, fx.expiresAt - fx.startedAt));
          const envelope = Math.sin(Math.min(1, t) * Math.PI);
          const reduced = prefersReducedMotion();
          const amp = reduced ? 0.35 : 1;
          let y = 0;
          let rotZ = 0;
          let rotX = 0;
          if (fx.type === 'HOP') y = Math.abs(Math.sin(now / 160)) * 0.22 * envelope * amp;
          else if (fx.type === 'WAVE') rotZ = Math.sin(now / 130) * 0.08 * envelope * amp;
          else if (fx.type === 'CLAP') rotX = Math.sin(now / 140) * 0.12 * envelope * amp;
          else if (fx.type === 'LAUGH') y = Math.sin(now / 110) * 0.04 * envelope * amp;
          else if (fx.type === 'NOD') rotX = Math.sin(now / 220) * 0.1 * envelope * amp;
          else y = Math.sin(now / 250) * 0.05 * envelope * amp;
          emoteGroupRef.current.position.y = y;
          emoteGroupRef.current.rotation.set(rotX, 0, rotZ);
        } else {
          emoteGroupRef.current.position.y = 0;
          emoteGroupRef.current.rotation.set(0, 0, 0);
        }
      }

      if (dist > 0.06) {
        // Vị trí người khác đến theo gói tin rời rạc: bám mượt, không nhảy từng bước.
        // Xa thì đi nhanh hơn (tối đa 11 m/s) để không bị trễ, gần thì về đúng tốc độ đi bộ.
        const speed = Math.min(11, Math.max(3.9, dist * 9));
        const step = Math.min(speed * dt, dist);
        tr.current.x += (dx / dist) * step;
        tr.current.z += (dz / dist) * step;
        tr.current.y = THREE.MathUtils.lerp(tr.current.y, tr.target.y, Math.min(1, dt * 8));

        const walkAngle = Math.atan2(dx, dz);
        tr.current.rotationY = lerpAngle(tr.current.rotationY, walkAngle, Math.min(1, dt * 10));
      } else {
        tr.current.x = tr.target.x;
        tr.current.z = tr.target.z;
        tr.current.y = tr.target.y;
        tr.current.rotationY = lerpAngle(
          tr.current.rotationY,
          tr.target.rotationY,
          Math.min(1, dt * 7),
        );
      }

      group.position.set(tr.current.x, tr.current.y, tr.current.z);
      group.rotation.y = tr.current.rotationY;

      const distDesk = Math.hypot(
        tr.current.x - deskMeta.deskPosition.x,
        tr.current.z - deskMeta.deskPosition.z,
      );
      const atDeskNow = distDesk < 1.15;
      if (atDeskNow !== isAtDeskRef.current) {
        isAtDeskRef.current = atDeskNow;
        setIsAtDesk(atDeskNow);
      }
    }

    if (ringRef.current) {
      const mat = ringRef.current.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.65 + Math.sin(clock.getElapsedTime() * 4.5) * 0.25;
    }
  });

  const isHandoffTarget = handoffEffect?.kind === 'target';

  const handleSelectOrReact = () => {
    selectAgent(agent.id, true);
    const armedTool = useOfficeStore.getState().selectedReactionTool;
    if (armedTool) {
      void triggerGuestReaction(armedTool, agent.id);
    }
  };

  const nameLabelTexture = useMemo(
    () => getNameLabelTexture(agent.role, deskMeta.displayName, agent.realUserName || ''),
    [agent.role, agent.realUserName, deskMeta.displayName],
  );

  const harnessState: HarnessPublicState = harness?.state || 'IDLE';
  const harnessLabel = harness?.label || 'Rảnh';
  const harnessBadgeTexture = useMemo(() => getHarnessBadgeTexture(harnessState, harnessLabel), [harnessState, harnessLabel]);
  const harnessBubbleText = harness?.bubbleText && harness.bubbleExpiresAt && harness.bubbleExpiresAt > Date.now()
    ? harness.bubbleText
    : null;
  const harnessBubbleTexture = useMemo(
    () => (harnessBubbleText ? getHarnessBubbleTexture(harnessBubbleText) : null),
    [harnessBubbleText],
  );

  return (
    <group
      ref={groupRef}
      position={initialPos}
      onClick={(e) => {
        e.stopPropagation();
        handleSelectOrReact();
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        document.body.style.cursor = 'auto';
      }}
    >
      {/* Đĩa bóng tiếp xúc giả (0 chi phí shadow map) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
        <circleGeometry args={[0.72, 18]} />
        <meshBasicMaterial color={PALETTE.navyPanelDeep} transparent opacity={0.28} />
      </mesh>

      {/* Vòng chọn / vòng sáng handoff dưới chân */}
      {(isSelected || isHandoffTarget) && (
        <mesh ref={ringRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.06, 0]}>
          <ringGeometry args={[1.05, 1.38, 32]} />
          <meshBasicMaterial
            color={isHandoffTarget ? PALETTE.seaBlue : PALETTE.warmYellow}
            transparent
            opacity={0.9}
            side={THREE.DoubleSide}
          />
        </mesh>
      )}

      {/* Model nhân vật GLB (MVP voxel, sẵn sàng đổi Mixamo) - dùng bản nén Draco+Meshopt.
          Emote bọc ngoài group riêng để rung nhẹ, WASD hủy ngay không kẹt animation. */}
      <group ref={emoteGroupRef}>
      <Suspense fallback={null}>
        <AgentAvatar
          modelUrl={agent.avatarModel || '/models/agent-voxel-draco-meshopt.glb'}
          role={agent.role}
          status={agent.status}
          anim={bubble?.anim || null}
          isMoving={isMoving}
          isAtDesk={isAtDesk}
          cafePose={cafePose}
        />
      </Suspense>
      </group>

      {/* Món cầm tay Phần 6.2 (đi riêng với pose để ngồi vẫn cầm được). */}
      {cafeItem && <HeldItem item={cafeItem} />}

      {/* Biểu tượng emote trên đầu: hiện trong lúc diễn, kể cả khi giảm chuyển động */}
      {emoteFx && !isMoving && (
        <Html position={[0, 3.85, 0]} center distanceFactor={18} zIndexRange={[22, 0]}>
          <div className="pointer-events-none flex h-10 w-10 items-center justify-center rounded-full bg-white/95 text-[22px] shadow-lg">
            {EMOTE_ICON[emoteFx.type]}
          </div>
        </Html>
      )}

      {/* Badge trạng thái Harness thật: CanvasTexture + Billboard, không dùng Html. */}
      <Billboard position={[0, 4.92, 0]}>
        <mesh>
          <planeGeometry args={[1.95, 0.37]} />
          <meshBasicMaterial map={harnessBadgeTexture} transparent depthWrite={false} toneMapped={false} />
        </mesh>
      </Billboard>

      {/* Bong bóng sự kiện ngắn (chờ duyệt/lỗi/bị chặn/hoàn tất): CanvasTexture + Billboard. */}
      {harnessBubbleTexture && (
        <Billboard position={[0, 6.12, 0]}>
          <mesh>
            <planeGeometry args={[2.05, 0.64]} />
            <meshBasicMaterial map={harnessBubbleTexture} transparent depthWrite={false} toneMapped={false} />
          </mesh>
        </Billboard>
      )}

      {/* Bảng tên 2 dòng dạng mesh 3D: nhẹ hơn Html của drei ở 11 agent. */}
      <Billboard position={[0, 4.45, 0]}>
        <mesh>
          <planeGeometry args={[2.35, 0.59]} />
          <meshBasicMaterial
            map={nameLabelTexture}
            transparent
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      </Billboard>

      {/* Bong bóng chat gần nằm cao hơn nhãn tên để không che tên (y 4.45) */}
      {bubble && (
        <Html position={[0, 5.55, 0]} center distanceFactor={22} zIndexRange={[20, 0]}>
          <div className="relative min-w-[96px] max-w-[230px] rounded-2xl bg-white px-3.5 py-1.5 text-center text-[12px] font-semibold leading-snug text-slate-900 shadow-xl">
            <span className="break-words">{bubble.text}</span>
            <div
              className="absolute left-1/2 -bottom-1.5 h-3 w-3 -translate-x-1/2 rotate-45 bg-white"
            />
          </div>
        </Html>
      )}

      {/* Icon bàn giao nhiệm vụ mới 📥 khi nhận pipeline:handoff */}
      {isHandoffTarget && (
        <Html position={[0, 6.65, 0]} center distanceFactor={22} zIndexRange={[25, 0]}>
          <div className="animate-bounce whitespace-nowrap rounded-full border border-sky-300 bg-sky-500/95 px-2.5 py-1 text-[11px] font-bold text-slate-950 shadow-lg">
            📥 Nhiệm vụ mới!
          </div>
        </Html>
      )}
    </group>
  );
}

/**
 * Vị trí đi qua transientPositionStore (cập nhật mỗi frame), nên không cần render lại
 * component khi server gửi gói tin vị trí 12 lần/giây.
 */
export const AgentCharacter = memo(
  AgentCharacterInner,
  (a, b) =>
    a.agent.id === b.agent.id &&
    a.agent.status === b.agent.status &&
    a.agent.currentAction === b.agent.currentAction &&
    (a.cafePose ?? null) === (b.cafePose ?? null) &&
    (a.cafeItem ?? null) === (b.cafeItem ?? null) &&
    a.agent.avatarModel === b.agent.avatarModel &&
    a.agent.role === b.agent.role &&
    a.agent.realUserName === b.agent.realUserName &&
    a.agent.deskIndex === b.agent.deskIndex,
);
