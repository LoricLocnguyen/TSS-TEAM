import { useEffect, useRef } from 'react';
import { OrbitControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { AgentStatus } from '@clb/shared';
import { CAMERA_PRESETS } from '../../config/officeTheme';
import { resolveCameraShot } from '../../config/cameraFit';
import { FLOOR } from '../../config/officeLayout';
import { EYE_HEIGHT, lerpAngle } from '../../config/movement';
import { useOfficeStore } from '../../stores/officeStore';
import { useMascotStore } from '../../stores/mascotStore';
import { MASCOT_LOBBY_SHOT, MASCOT_PIPELINE_SHOT, MASCOT_TOUR_STEPS } from '../../config/mascotGuide';
import { playerRuntime, useLocalPlayerStore } from '../../stores/localPlayerStore';
import { transientPositionStore } from '../../stores/transientPositionStore';

/** Tôn trọng `prefers-reduced-motion`: camera chuyển cảnh chậm hơn, không rung/xoay nhanh. */
export function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export function CameraRig() {
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const { camera, size } = useThree();

  const cameraPreset = useOfficeStore((s) => s.cameraPreset);
  const cameraRequestNonce = useOfficeStore((s) => s.cameraRequestNonce);
  const focusAgentNonce = useOfficeStore((s) => s.focusAgentNonce);
  const autoRotate = useOfficeStore((s) => s.autoRotate);
  const tourActive = useOfficeStore((s) => s.tourActive);
  const sidePanelOpen = useOfficeStore((s) => s.sidePanelOpen);
  const auth = useOfficeStore((s) => s.auth);
  const selectedAgentId = useOfficeStore((s) => s.selectedAgentId);
  const agentsById = useOfficeStore((s) => s.agentsById);
  const followMode = useLocalPlayerStore((s) => s.followMode);
  const mascotTourIndex = useMascotStore((s) => s.tourIndex);
  const mascotMode = useMascotStore((s) => s.mode);
  const mascotDialogOpen = useMascotStore((s) => s.dialogOpen);

  const desiredPosRef = useRef<THREE.Vector3 | null>(null);
  const desiredTargetRef = useRef<THREE.Vector3 | null>(null);
  const tourStepRef = useRef(0);
  const followOffsetRef = useRef(new THREE.Vector3());
  const followTargetRef = useRef(new THREE.Vector3());

  // Tỉ lệ màn hình bị panel phải che: preset phải canh vào phần còn nhìn thấy.
  const aspect = size.width / Math.max(1, size.height);
  const panelVisible = auth ? true : sidePanelOpen;
  const rightReserved =
    panelVisible && size.width >= 768 ? Math.min(0.42, 372 / Math.max(1, size.width)) : 0;
  const selectedRole = selectedAgentId ? agentsById[selectedAgentId]?.role : undefined;

  // Áp dụng góc nhìn đặt sẵn, canh theo mặt bằng mới + panel phải
  useEffect(() => {
    const shot = resolveCameraShot(cameraPreset, {
      aspect,
      rightReserved,
      selectedAgentRole: selectedRole,
    });
    desiredPosRef.current = new THREE.Vector3(...shot.position);
    desiredTargetRef.current = new THREE.Vector3(...shot.target);
  }, [cameraPreset, cameraRequestNonce, aspect, rightReserved, selectedRole]);

  // Tour mascot Vòng 2: bay camera theo bước, không di chuyển nhân vật.
  useEffect(() => {
    if (!mascotDialogOpen || mascotMode !== 'tour') return;
    const step = MASCOT_TOUR_STEPS[Math.min(mascotTourIndex, MASCOT_TOUR_STEPS.length - 1)];
    if (!step) return;
    let shot: { position: [number, number, number]; target: [number, number, number] };
    if (step.camera === 'lobby') shot = { position: MASCOT_LOBBY_SHOT.position, target: MASCOT_LOBBY_SHOT.target };
    else if (step.camera === 'pipeline') shot = { position: MASCOT_PIPELINE_SHOT.position, target: MASCOT_PIPELINE_SHOT.target };
    else {
      const base = resolveCameraShot(step.camera, { aspect, rightReserved, selectedAgentRole: undefined });
      shot = { position: base.position, target: base.target };
    }
    desiredPosRef.current = new THREE.Vector3(...shot.position);
    desiredTargetRef.current = new THREE.Vector3(...shot.target);
    useMascotStore.getState().setBubble(step.bubble);
    useOfficeStore.getState().setTourActive(false);
  }, [mascotMode, mascotTourIndex, mascotDialogOpen, aspect, rightReserved]);

  // Tour mascot đóng (Esc/nút Đóng/kết thúc): trả camera về Toàn cảnh hợp lý.
  const prevMascotTourRef = useRef(false);
  useEffect(() => {
    const inTour = mascotDialogOpen && mascotMode === 'tour';
    if (prevMascotTourRef.current && !inTour) {
      const shot = resolveCameraShot('overview', { aspect, rightReserved, selectedAgentRole: selectedRole });
      desiredPosRef.current = new THREE.Vector3(...shot.position);
      desiredTargetRef.current = new THREE.Vector3(...shot.target);
    }
    prevMascotTourRef.current = inTour;
  }, [mascotMode, mascotDialogOpen, aspect, rightReserved, selectedRole]);

  // Tour tự động: lướt qua bàn của agent đang BUSY, phòng họp, khu thư giãn, khu bàn dây chuyền và toàn cảnh
  useEffect(() => {
    if (!tourActive) return;

    const advanceTour = () => {
      const state = useOfficeStore.getState();
      const busyAgents = state.agentIds
        .map((id) => state.agentsById[id])
        .filter((ag) => ag && ag.status === AgentStatus.BUSY);

      const waypoints: Array<{ pos: [number, number, number]; target: [number, number, number] }> = [];
      for (const busyAg of busyAgents.slice(0, 2)) {
        const p = transientPositionStore.getCurrentOrFallback(busyAg.id, busyAg.position);
        waypoints.push({
          pos: [p.x + 9.5, 11.5, p.z + 13],
          target: [p.x * 0.8, 1.2, p.z * 0.8],
        });
      }
      waypoints.push({
        pos: CAMERA_PRESETS.meeting.position,
        target: CAMERA_PRESETS.meeting.target,
      });
      waypoints.push({
        pos: CAMERA_PRESETS.lounge.position,
        target: CAMERA_PRESETS.lounge.target,
      });
      waypoints.push({
        pos: [12, 10, 12.5],
        target: [6, 2.4, 3.1],
      });
      waypoints.push({
        pos: CAMERA_PRESETS.desks.position,
        target: CAMERA_PRESETS.desks.target,
      });
      waypoints.push({
        pos: CAMERA_PRESETS.overview.position,
        target: CAMERA_PRESETS.overview.target,
      });

      const wp = waypoints[tourStepRef.current % waypoints.length];
      tourStepRef.current += 1;
      desiredPosRef.current = new THREE.Vector3(...wp.pos);
      desiredTargetRef.current = new THREE.Vector3(...wp.target);
    };

    advanceTour();
    const timer = setInterval(advanceTour, 4200);
    return () => clearInterval(timer);
  }, [tourActive]);

  // Bật theo nhân vật: bỏ animation preset đang chạy để camera bám từ vị trí hiện tại.
  useEffect(() => {
    if (followMode) {
      desiredPosRef.current = null;
      desiredTargetRef.current = null;
    }
  }, [followMode]);

  // Focus nhẹ vào agent khi user click trực tiếp
  useEffect(() => {
    if (focusAgentNonce === 0) return;
    const state = useOfficeStore.getState();
    if (!state.selectedAgentId) return;
    const agent = state.agentsById[state.selectedAgentId];
    if (!agent) return;

    const pos = transientPositionStore.getCurrentOrFallback(agent.id, agent.position);
    desiredTargetRef.current = new THREE.Vector3(pos.x * 0.65, 1.2, pos.z * 0.65);
    desiredPosRef.current = new THREE.Vector3(pos.x + 11, 14, pos.z + 15);
  }, [focusAgentNonce]);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.1);
    const controls = controlsRef.current;
    if (!controls) return;
    // Dev-only: script kiểm chứng đặt camera chính xác để chụp từng góc.
    // __clbLockCam khóa camera ở đầu useFrame (trước followMode/preset) để ảnh chụp đúng góc.
    if (import.meta.env.DEV) {
      (window as unknown as Record<string, unknown>).__clbControls = controls;
      const lock = (window as unknown as { __clbLockCam?: { pos: number[]; tgt: number[] } | null }).__clbLockCam;
      if (lock) {
        camera.position.set(lock.pos[0], lock.pos[1], lock.pos[2]);
        controls.target.set(lock.tgt[0], lock.tgt[1], lock.tgt[2]);
        camera.lookAt(lock.tgt[0], lock.tgt[1], lock.tgt[2]);
        controls.enabled = false;
        return;
      }
    }

    // Camera bám nhân vật: giữ khoảng cách/hướng hiện tại nên vẫn zoom và xoay tay được,
    // chỉ kéo tâm nhìn về nhân vật và từ từ xoay ra sau lưng khi nhân vật đi.
    if (followMode && playerRuntime.agentId) {
      followTargetRef.current.set(
        playerRuntime.x,
        playerRuntime.y + EYE_HEIGHT,
        playerRuntime.z,
      );
      controls.target.lerp(followTargetRef.current, 1 - Math.exp(-7 * dt));

      followOffsetRef.current.copy(camera.position).sub(controls.target);
      const distance = THREE.MathUtils.clamp(followOffsetRef.current.length(), 7, 120);
      if (followOffsetRef.current.lengthSq() < 1e-6) {
        followOffsetRef.current.set(0.6, 0.7, 0.6);
      }
      followOffsetRef.current.normalize();

      if (playerRuntime.moving) {
        const behind = playerRuntime.heading + Math.PI;
        const current = Math.atan2(followOffsetRef.current.x, followOffsetRef.current.z);
        const nextAngle = lerpAngle(current, behind, 1 - Math.exp(-1.6 * dt));
        const horizontal = Math.hypot(followOffsetRef.current.x, followOffsetRef.current.z) || 1;
        followOffsetRef.current.set(
          Math.sin(nextAngle) * horizontal,
          followOffsetRef.current.y,
          Math.cos(nextAngle) * horizontal,
        );
      }

      camera.position.copy(controls.target).addScaledVector(followOffsetRef.current, distance);
      desiredPosRef.current = null;
      desiredTargetRef.current = null;
    } else if (desiredPosRef.current && desiredTargetRef.current) {
      const reduced = prefersReducedMotion();
      const rate = tourActive ? 2.4 : reduced ? 1.2 : 4.5;
      const alpha = Math.min(1, dt * rate);
      // Chuyển cảnh theo đường thẳng: người dùng giảm chuyển động không bị rung cam.
      camera.position.lerp(desiredPosRef.current, alpha);
      controls.target.lerp(desiredTargetRef.current, alpha);

      if (
        camera.position.distanceTo(desiredPosRef.current) < 0.15 &&
        controls.target.distanceTo(desiredTargetRef.current) < 0.1
      ) {
        desiredPosRef.current = null;
        desiredTargetRef.current = null;
      }
    }

    controls.target.x = THREE.MathUtils.clamp(controls.target.x, FLOOR.minX + 1, FLOOR.maxX - 1);
    controls.target.y = THREE.MathUtils.clamp(controls.target.y, 0.5, 6);
    controls.target.z = THREE.MathUtils.clamp(controls.target.z, FLOOR.minZ + 1, FLOOR.maxZ - 1);
    controls.update();
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      autoRotate={autoRotate && !tourActive && !followMode}
      autoRotateSpeed={0.85}
      minDistance={7}
      maxDistance={120}
      minPolarAngle={0.28}
      maxPolarAngle={Math.PI / 2 - 0.12}
      onStart={() => {
        // Người dùng kéo/zoom tay -> dừng animation chuyển preset và dừng tour tự động ngay
        desiredPosRef.current = null;
        desiredTargetRef.current = null;
        if (useOfficeStore.getState().tourActive) {
          useOfficeStore.getState().setTourActive(false);
        }
      }}
    />
  );
}
