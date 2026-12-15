import { Component, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Billboard, useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js';
import {
  MASCOT_BUBBLE_FADE_START,
  MASCOT_BUBBLE_HEIGHT,
  MASCOT_BUBBLE_HIDE_DISTANCE,
  MASCOT_BUBBLE_PLANE_HEIGHT,
  MASCOT_BUBBLE_PLANE_WIDTH,
  MASCOT_DISPLAY_NAME,
  MASCOT_FLOOR_LIFT,
  MASCOT_GLB_URL,
  MASCOT_INTERACT_RADIUS,
  MASCOT_LABEL_HEIGHT,
  MASCOT_PATROL_BUBBLE_FADE_START,
  MASCOT_PATROL_BUBBLE_HIDE_DISTANCE,
  MASCOT_POSITION,
  MASCOT_RESUME_WAIT_SEC,
  MASCOT_ROTATION_Y,
  MASCOT_SCALE,
  MASCOT_SUBTITLE,
} from '../../config/mascot';
import { sampleMascotPatrol } from '../../config/mascotRoute';
import { MASCOT_TOUR_STEPS, hasSeenMascotTour } from '../../config/mascotGuide';
import { PALETTE } from '../../config/officeTheme';
import { playerRuntime } from '../../stores/localPlayerStore';
import { mascotRuntimePose, useMascotStore } from '../../stores/mascotStore';
import { prefersReducedMotion } from './CameraRig';

/**
 * Mascot GLB thật — NPC hướng dẫn viên Cáo TSS.
 *
 * - Load bằng useGLTF qua /mascot/mascot-tss-guide.glb, giữ nguyên texture gốc.
 * - Sửa material chỉ cho mascot: metalness=0, roughness=0,85, envMapIntensity=0,35
 *   (file GLB gốc không ghi metallicFactor nên three.js hiểu metalness=1 thành đen).
 * - Vòng nâng cấp sau Vòng 2:
 *   + Scale 3,69 để cao ngang AI agent mẫu (xem mascot.ts).
 *   + Chạy tuần tra vòng kín theo hàm xác định của thời gian tuyến (mascotRoute.ts):
 *     mọi client thấy vị trí gần giống nhau, không ghi database.
 *   + Model chưa rig nên "chạy" bằng transform toàn thân: nhún nhanh, nghiêng nhẹ
 *     về trước, lắc ngang rất nhẹ; dừng thì nhún về idle nhẹ.
 *   + Thoại/tour mở hoặc reduced-motion: mascot dừng tại chỗ; đóng thoại chờ
 *     MASCOT_RESUME_WAIT_SEC rồi chạy tiếp, không teleport.
 *   + Mascot quay mặt về hướng chạy khi đi, về khu giới thiệu khi dừng, về người
 *     chơi khi thoại mở; chồng quay mượt, không xoay 180 độ tức thì.
 *   + Người chơi chắn tuyến: mascot dừng chờ (không xuyên qua, không đẩy người chơi).
 */

const nameLabelCache = new Map<string, THREE.CanvasTexture>();

function drawBubbleTexture(text: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 300;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');
  const pad = 64;
  const maxTextWidth = canvas.width - pad * 2;
  ctx.fillStyle = 'rgba(248, 250, 252, 0.97)';
  ctx.beginPath();
  ctx.roundRect(18, 18, canvas.width - 36, canvas.height - 72, 48);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(565, canvas.height - 58);
  ctx.lineTo(600, canvas.height - 14);
  ctx.lineTo(635, canvas.height - 58);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#F06FC2';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.roundRect(18, 18, canvas.width - 36, canvas.height - 72, 48);
  ctx.stroke();
  ctx.fillStyle = '#101B28';
  let fontSize = 58;
  ctx.font = `600 ${fontSize}px Arial, sans-serif`;
  for (const w of text.split(' ')) {
    while (fontSize > 30 && ctx.measureText(w).width > maxTextWidth) {
      fontSize -= 4;
      ctx.font = `600 ${fontSize}px Arial, sans-serif`;
    }
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const words = text.split(' ');
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxTextWidth && line) { lines.push(line); line = w; }
    else line = test;
  }
  if (line) lines.push(line);
  const shown = lines.slice(0, 2);
  const lineHeight = fontSize + 14;
  const startY = 123 - ((shown.length - 1) * lineHeight) / 2;
  shown.forEach((l, i) => ctx.fillText(l, canvas.width / 2, startY + i * lineHeight));
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function getMascotLabelTexture(): THREE.CanvasTexture {
  const key = `${MASCOT_DISPLAY_NAME}|${MASCOT_SUBTITLE}`;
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
  ctx.strokeStyle = '#F06FC2';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.fillStyle = '#F8FAFC';
  ctx.font = '700 34px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(MASCOT_DISPLAY_NAME, 256, 52);
  ctx.fillStyle = '#F9A8D4';
  ctx.font = '400 24px Arial, sans-serif';
  ctx.fillText(MASCOT_SUBTITLE, 256, 86);
  const texture = new THREE.CanvasTexture(canvas);
  tex_colorfix(texture);
  return texture;
}

function tex_colorfix(tex: THREE.CanvasTexture) {
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  nameLabelCache.set(`${MASCOT_DISPLAY_NAME}|${MASCOT_SUBTITLE}`, tex);
}

function MaskBubbleDispose(prev: THREE.CanvasTexture | null) {
  if (prev) { try { prev.dispose(); } catch { /* noop */ } }
}

function MascotGltfInner({ hideLabel }: { hideLabel?: boolean }) {
  const gltf = useGLTF(MASCOT_GLB_URL);
  const groupRef = useRef<THREE.Group>(null);
  const bobRef = useRef<THREE.Group>(null);
  const lastProxRef = useRef(0);
  const greetedRef = useRef(false);
  const bubbleTextureRef = useRef<THREE.CanvasTexture | null>(null);
  const bubbleMaterialRef = useRef<THREE.MeshBasicMaterial>(null);
  const bubbleGroupRef = useRef<THREE.Group>(null);
  const bubbleTextRef = useRef<string | null>(null);
  const [bubbleNonce, setBubbleNonce] = useState(0);

  // Đồng hồ tuyến tuần tra: chạy theo thời gian thật khi không bị dừng.
  // Khi thoại/tour mở, đứng chắn đường hoặc reduced-motion thì đồng hồ dừng ngay tại chỗ.
  const routeTimeRef = useRef<number | null>(null);
  const prevDialogOpenRef = useRef(false);
  const resumeWaitUntilRef = useRef(0);
  const patrolBubbleRef = useRef<string | null>(null);

  const storeBubble = useMascotStore((s) => s.bubble);
  useEffect(() => {
    if (bubbleTextRef.current !== storeBubble) {
      bubbleTextRef.current = storeBubble;
      setBubbleNonce((n) => n + 1);
    }
  }, [storeBubble]);

  useEffect(() => {
    const unsub = useMascotStore.subscribe((state) => {
      if (state.dialogOpen && !state.bubble) {
        const idx = state.mode === 'tour' ? state.tourIndex : 0;
        const step = MASCOT_TOUR_STEPS[Math.min(idx, MASCOT_TOUR_STEPS.length - 1)];
        if (step) useMascotStore.getState().setBubble(step.bubble);
      }
    });
    return unsub;
  }, []);

  const materialInfo = useRef<{ before: string; after: string } | null>(null);
  const clonedScene = useMemo(() => {
    const cloned = cloneSkeleton(gltf.scene);
    const seen = new Set<THREE.Material>();
    const before: string[] = [];
    const after: string[] = [];
    cloned.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const mat of mats) {
          if (!mat || seen.has(mat)) continue;
          seen.add(mat);
          const std = mat as THREE.MeshStandardMaterial;
          if ('metalness' in std && 'roughness' in std) {
            before.push(`metalness=${std.metalness} roughness=${std.roughness} envMapIntensity=${std.envMapIntensity}`);
            std.metalness = 0;
            std.roughness = 0.85;
            std.envMapIntensity = 0.35;
            std.needsUpdate = true;
            after.push(`metalness=${std.metalness} roughness=${std.roughness} envMapIntensity=${std.envMapIntensity}`);
          }
        }
      }
    });
    materialInfo.current = { before: before.join(' | ') || 'none', after: after.join(' | ') || 'none' };
    if (import.meta.env.DEV) {
      (window as unknown as Record<string, unknown>).__clbMascotMaterial = materialInfo.current;
      (window as unknown as Record<string, unknown>).__clbMascotPose = mascotRuntimePose;
      (window as unknown as Record<string, unknown>).__clbMascotRouteNext = () => sampleMascotPatrol(Date.now() / 1000);
    }
    return cloned;
  }, [gltf.scene]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;
    const st2 = useMascotStore.getState();
    const reduced = prefersReducedMotion();

    // --- Đồng hồ tuyến: khởi tạo lần đầu theo thời gian tường để mọi máy khớp nhau ---
    if (routeTimeRef.current === null) {
      const nowSec = Date.now() / 1000;
      const sample = sampleMascotPatrol(nowSec);
      routeTimeRef.current = nowSec;
      patrolBubbleRef.current = sample.bubble;
      mascotRuntimePose.x = sample.x;
      mascotRuntimePose.z = sample.z;
    }

    const dialogOpenNow = st2.dialogOpen;
    if (!dialogOpenNow && prevDialogOpenRef.current) {
      resumeWaitUntilRef.current = performance.now() / 1000 + MASCOT_RESUME_WAIT_SEC;
    }
    prevDialogOpenRef.current = dialogOpenNow;

    const resumeWaiting = performance.now() / 1000 < resumeWaitUntilRef.current;
    const blockedByPlayer = (() => {
      if (!playerRuntime.agentId) return false;
      const dx = mascotRuntimePose.x - playerRuntime.x;
      const dz = mascotRuntimePose.z - playerRuntime.z;
      return Math.hypot(dx, dz) < 1.1;
    })();
    const paused = reduced || dialogOpenNow || resumeWaiting;
    // Đứng chắn đường: chỉ dừng khi đang chạy và người chơi thật sự chắn phía trước.
    const sampleNow = sampleMascotPatrol(routeTimeRef.current ?? 0);
    const willMove = !paused && sampleNow.moving;
    const blockedPause = willMove && blockedByPlayer;
    if (!paused && !blockedPause) {
      routeTimeRef.current = (routeTimeRef.current ?? 0) + dt;
    }
    const sample = sampleMascotPatrol(routeTimeRef.current ?? 0);
    const isMovingNow = sample.moving && !paused && !blockedPause;

    // Vị trí mascot: khi đứng chắn hoặc thoại mở, giữ nguyên vị trí vừa tính.
    mascotRuntimePose.x = sample.x;
    mascotRuntimePose.z = sample.z;
    mascotRuntimePose.moving = isMovingNow;
    mascotRuntimePose.waypointIndex = sample.waypointIndex;
    mascotRuntimePose.bubble = sample.bubble;
    mascotRuntimePose.paused = paused || blockedPause;
    patrolBubbleRef.current = sample.bubble;

    // Bong bóng tuần-tra chỉ hiện khi đang dừng giới thiệu và thoại đóng.
    if (!dialogOpenNow && !st2.bubble) {
      const want = reduced ? null : sample.bubble;
      if (want !== bubbleTextRef.current) {
        bubbleTextRef.current = want;
        setBubbleNonce((n) => n + 1);
      }
    }

    // --- Gần người chơi: gợi ý E, chào lần đầu, tự mở tour lần đầu ---
    const now = performance.now();
    if (now - lastProxRef.current > 120) {
      lastProxRef.current = now;
      useMascotStore.getState().updateProximity();
      const st = useMascotStore.getState();
      if (st.nearPlayer && !greetedRef.current) {
        greetedRef.current = true;
        if (!st.dialogOpen) st.setMood('wave');
      }
      if (!st.nearPlayer) greetedRef.current = false;
      if (
        st.nearPlayer &&
        !st.dialogOpen &&
        typeof window !== 'undefined' &&
        !hasSeenMascotTour()
      ) {
        st.startGuidedTour();
      }
    }

    const group = groupRef.current;
    if (!group) return;
    group.position.x = sample.x;
    group.position.z = sample.z;

    // --- Hướng mặt: chạy → hướng đi; dừng giới thiệu → mặt về khu/người chơi gần;
    //     thoại mở → mặt về người chơi (nếu có nhân vật) hoặc giữ nguyên. ---
    let targetYaw: number;
    if (dialogOpenNow) {
      if (playerRuntime.agentId && sample && Math.hypot(playerRuntime.x - sample.x, playerRuntime.z - sample.z) < 8) {
        targetYaw = Math.atan2(playerRuntime.x - sample.x, playerRuntime.z - sample.z);
      } else {
        targetYaw = sample.moving ? sample.moveYaw : sample.faceYaw;
      }
    } else if (isMovingNow) {
      targetYaw = sample.moveYaw;
    } else if (reduced) {
      targetYaw = MASCOT_ROTATION_Y;
    } else if (!sample.moving) {
      const distPlayer = playerRuntime.agentId
        ? Math.hypot(playerRuntime.x - sample.x, playerRuntime.z - sample.z)
        : 999;
      targetYaw = distPlayer <= MASCOT_INTERACT_RADIUS + 1.8 && playerRuntime.agentId
        ? Math.atan2(playerRuntime.x - sample.x, playerRuntime.z - sample.z)
        : sample.faceYaw;
    } else {
      targetYaw = sample.moveYaw;
    }
    if (paused && !dialogOpenNow && !reduced) {
      // Đang chờ chạy tiếp sau khi đóng thoại: giữ hướng vừa quay.
      targetYaw = group.rotation.y;
    }
    if (reduced && !dialogOpenNow) targetYaw = MASCOT_ROTATION_Y;

    const turnSpeed = reduced ? 0.9 : 3.2;
    let diff = targetYaw - group.rotation.y;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    group.rotation.y += diff * Math.min(1, dt * turnSpeed);
    mascotRuntimePose.yaw = group.rotation.y;

    // --- Transform toàn thân tạo cảm giác chạy (model chưa rig nên không giả animation chân tay) ---
    const bob = bobRef.current;
    if (bob) {
      if (reduced) {
        bob.position.y = 0;
        bob.rotation.set(0, 0, 0);
      } else if (isMovingNow) {
        const runPhase = t * (Math.PI * 2) * 2.1;
        bob.position.y = Math.max(0, Math.sin(runPhase)) * 0.055;
        bob.rotation.x = 0.07;
        bob.rotation.z = Math.sin(runPhase) * 0.045;
      } else {
        bob.position.y = Math.sin(t * 1.4) * 0.015;
        // Giảm dần nghiêng/lắc khi dừng.
        bob.rotation.x *= 0.8;
        bob.rotation.z *= 0.8;
      }
    }

    // --- Bong bóng: mờ dần khi xa, ẩn hẳn khi quá xa; bong bóng tour/thoại giữ ngưỡng cũ ---
    const bmat = bubbleMaterialRef.current;
    const bgroup = bubbleGroupRef.current;
    if (bmat && bgroup) {
      const camDist = state.camera.position.distanceTo(new THREE.Vector3(sample.x, 1, sample.z));
      const isTourOrDialogBubble = dialogOpenNow;
      const fadeStart = isTourOrDialogBubble ? MASCOT_BUBBLE_FADE_START : MASCOT_PATROL_BUBBLE_FADE_START;
      const hideDist = isTourOrDialogBubble ? MASCOT_BUBBLE_HIDE_DISTANCE : MASCOT_PATROL_BUBBLE_HIDE_DISTANCE;
      if (camDist >= hideDist) {
        bgroup.visible = false;
      } else {
        bgroup.visible = true;
        bmat.opacity = camDist <= fadeStart
          ? 1
          : 1 - (camDist - fadeStart) / Math.max(0.001, hideDist - fadeStart);
      }
    }
  });

  const [labelTexture] = useState(() => getMascotLabelTexture());
  useEffect(() => () => {
    labelTexture.dispose();
    nameLabelCache.delete(`${MASCOT_DISPLAY_NAME}|${MASCOT_SUBTITLE}`);
  }, [labelTexture]);

  const activeBubble = storeBubble ?? patrolBubbleRef.current;
  const bubbleToShow = storeBubble ?? activeBubble;

  return (
    <group
      ref={groupRef}
      position={MASCOT_POSITION}
      rotation={[0, MASCOT_ROTATION_Y, 0]}
      onClick={(e) => {
        e.stopPropagation();
        useMascotStore.getState().openQuickDialog();
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        document.body.style.cursor = 'auto';
      }}
    >
      <group ref={bobRef}>
      {/* Thảm sảnh + bóng giả dưới chân (chỉ trang trí tại điểm sảnh gốc) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <circleGeometry args={[0.9, 20]} />
        <meshBasicMaterial color={PALETTE.navyPanelDeep} transparent opacity={0.25} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 0]}>
        <circleGeometry args={[1.25, 26]} />
        <meshLambertMaterial color={PALETTE.rugF} />
      </mesh>

      {/*
        Model gốc: bounds y từ -0,0155 tới 0,9896 (cao 1,0051 thực đo trong cảnh).
        Inner group nâng lên nửa chiều cao đã scale để đáy chân chạm đúng mặt sàn y=0.
        Dùng MASCOT_HEIGHT/2 cho khớp mọi scale.
      */}
      <group position={[0, MASCOT_FLOOR_LIFT + MASCOT_SCALE * 0.5, 0]} scale={MASCOT_SCALE}>
        <primitive object={clonedScene} />
      </group>

      {!hideLabel && (
        <Billboard position={[0, MASCOT_LABEL_HEIGHT, 0]}>
          <mesh raycast={() => null}>
            <planeGeometry args={[2.35, 0.59]} />
            <meshBasicMaterial map={labelTexture} transparent depthWrite={false} toneMapped={false} />
          </mesh>
        </Billboard>
      )}

      {bubbleToShow ? (
        <group ref={bubbleGroupRef}>
        <Billboard position={[0, MASCOT_BUBBLE_HEIGHT, 0]}>
          <mesh raycast={() => null}>
            <planeGeometry args={[MASCOT_BUBBLE_PLANE_WIDTH, MASCOT_BUBBLE_PLANE_HEIGHT]} />
            <meshBasicMaterial
              ref={bubbleMaterialRef}
              key={bubbleNonce}
              map={makeBubbleTextureFor(bubbleToShow)}
              transparent
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>
        </Billboard>
        </group>
      ) : null}
      </group>
    </group>
  );

  function makeBubbleTextureFor(text: string): THREE.CanvasTexture {
    MaskBubbleDispose(bubbleTextureRef.current);
    const tex = drawBubbleTexture(text);
    bubbleTextureRef.current = tex;
    return tex;
  }
}

class MascotErrorBoundary extends Component<{ children: React.ReactNode }, { hasError: boolean }> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) {
      // eslint-disable-next-line no-console
      console.error('[Mascot] Không load được GLB tại', MASCOT_GLB_URL);
      return (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[MASCOT_POSITION[0], 0.06, MASCOT_POSITION[2]]}>
          <circleGeometry args={[0.5, 16]} />
          <meshBasicMaterial color="#FF3B30" />
        </mesh>
      );
    }
    return this.props.children;
  }
}

export function MascotCharacter({ hideLabel = false }: { hideLabel?: boolean }) {
  return (
    <MascotErrorBoundary>
      <Suspense fallback={null}>
        <MascotGltfInner hideLabel={hideLabel} />
      </Suspense>
    </MascotErrorBoundary>
  );
}

useGLTF.preload(MASCOT_GLB_URL);

