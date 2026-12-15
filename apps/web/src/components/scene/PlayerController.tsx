import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import {
  ACCELERATION,
  DECELERATION,
  RUN_SPEED,
  TURN_RATE,
  WALK_SPEED,
  lerpAngle,
  resolveFloorMove,
} from '../../config/movement';
import { sendLocalPosition } from '../../services/socketClient';
import { useCafeStore } from '../../stores/cafeStore';
import { useOfficeStore } from '../../stores/officeStore';
import { transientPositionStore } from '../../stores/transientPositionStore';
import { moveInput, playerRuntime } from '../../stores/localPlayerStore';

const cameraForward = new THREE.Vector3();
const cameraRight = new THREE.Vector3();

/** Vào cafe (x > 21.3) thì báo một lần; ra khỏi (x < 20.4) mới báo lại lần sau. */
function updateCafeZoneToast(x: number, inCafeRef: { current: boolean }): void {
  if (!inCafeRef.current && x > 21.3) {
    inCafeRef.current = true;
    useCafeStore.getState().showZoneToast('☕ Phòng cafe');
  } else if (inCafeRef.current && x < 20.4) {
    inCafeRef.current = false;
  }
}

function approach(current: number, goal: number, maxDelta: number): number {
  const diff = goal - current;
  if (Math.abs(diff) <= maxDelta) return goal;
  return current + Math.sign(diff) * maxDelta;
}

/**
 * Di chuyển nhân vật của chính thành viên đang đăng nhập bằng WASD.
 *
 * - Hướng đi tính trên mặt phẳng sàn theo hướng camera hiện tại:
 *   W = về phía trước màn hình, D = sang phải màn hình.
 * - Ghi trực tiếp vào transientPositionStore để AgentCharacter vẽ ngay, không re-render React.
 * - Không đổi trạng thái BUSY/IDLE, không gửi lệnh lên server (Phần 2 chỉ chạy local).
 */
export function PlayerController() {
  const camera = useThree((s) => s.camera);
  const agentId = useOfficeStore((s) => s.auth?.agentId ?? null);
  const velocityRef = useRef({ x: 0, z: 0 });
  const lastPosRef = useRef({ x: Number.NaN, z: Number.NaN });
  const wasSyncingRef = useRef(false);
  const inCafeRef = useRef(false);
  const lastCafeTickRef = useRef(0);

  // Công cụ debug khi chạy dev (không có trong bản build production).
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const w = window as unknown as Record<string, unknown>;
    w.__clbPlayer = playerRuntime;
    w.__clbMoveInput = moveInput;
    w.__clbTransient = transientPositionStore;
    w.__clbCamera = camera;
    w.__clbStore = useOfficeStore;
    w.__clbCafe = useCafeStore;
  }, [camera]);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const velocity = velocityRef.current;

    if (!agentId) {
      playerRuntime.agentId = null;
      playerRuntime.moving = false;
      velocity.x = 0;
      velocity.z = 0;
      return;
    }

    const tr = transientPositionStore.get(agentId);
    if (!tr) {
      playerRuntime.agentId = agentId;
      playerRuntime.moving = false;
      return;
    }

    let inputX = 0;
    let inputZ = 0;
    if (moveInput.keys.has('forward')) inputZ += 1;
    if (moveInput.keys.has('backward')) inputZ -= 1;
    if (moveInput.keys.has('right')) inputX += 1;
    if (moveInput.keys.has('left')) inputX -= 1;

    const hasInput = inputX !== 0 || inputZ !== 0;

    // --- Phần 4: gợi ý phím E + toast khu cafe (khoảng 8 lần/giây là đủ) ---
    const cafeNow = performance.now();
    if (cafeNow - lastCafeTickRef.current > 120) {
      lastCafeTickRef.current = cafeNow;
      useCafeStore.getState().update();
    }
    updateCafeZoneToast(tr.current.x, inCafeRef);

    // Đang ngồi ghế / sofa: WASD phải đứng dậy trước, frame này chưa di chuyển.
    const cafePose = useCafeStore.getState().pose;
    const seated = cafePose === 'sit' || cafePose === 'sofa';
    if (seated) {
      if (hasInput) useCafeStore.getState().standUp();
      velocity.x = 0;
      velocity.z = 0;
      tr.target.x = tr.current.x;
      tr.target.y = tr.current.y;
      tr.target.z = tr.current.z;
      tr.target.rotationY = tr.current.rotationY;
      playerRuntime.agentId = agentId;
      playerRuntime.x = tr.current.x;
      playerRuntime.y = tr.current.y;
      playerRuntime.z = tr.current.z;
      playerRuntime.heading = tr.current.rotationY;
      playerRuntime.moving = false;
      return;
    }

    // Đang ở chế độ điều khiển tay? (có phím, hoặc vừa đi trong 9 giây trước)
    const manualMode = hasInput || transientPositionStore.isManual(agentId);

    const last = lastPosRef.current;
    const walkedSinceLast = Number.isFinite(last.x)
      ? Math.hypot(tr.current.x - last.x, tr.current.z - last.z)
      : 0;
    lastPosRef.current = { x: tr.current.x, z: tr.current.z };

    if (!manualMode) {
      // Nhường quyền cho server/routine: không ghi current hay target.
      velocity.x = 0;
      velocity.z = 0;
      playerRuntime.agentId = agentId;
      playerRuntime.x = tr.current.x;
      playerRuntime.y = tr.current.y;
      playerRuntime.z = tr.current.z;
      playerRuntime.heading = tr.current.rotationY;
      playerRuntime.moving = walkedSinceLast > 0.002;
      return;
    }

    // Hướng camera chiếu xuống mặt phẳng sàn.
    camera.getWorldDirection(cameraForward);
    cameraForward.y = 0;
    if (cameraForward.lengthSq() < 1e-6) cameraForward.set(0, 0, -1);
    cameraForward.normalize();
    cameraRight.set(-cameraForward.z, 0, cameraForward.x);

    let dirX = 0;
    let dirZ = 0;
    if (hasInput) {
      dirX = cameraForward.x * inputZ + cameraRight.x * inputX;
      dirZ = cameraForward.z * inputZ + cameraRight.z * inputX;
      // Chuẩn hóa để đi chéo không nhanh hơn đi thẳng.
      const len = Math.hypot(dirX, dirZ);
      dirX /= len;
      dirZ /= len;
    }

    if (hasInput) {
      // Ghi đè chuyển động tự động trong lúc người dùng tự đi.
      transientPositionStore.markManual(agentId, 9000);
    }

    const speed = moveInput.run ? RUN_SPEED : WALK_SPEED;
    const goalX = dirX * (hasInput ? speed : 0);
    const goalZ = dirZ * (hasInput ? speed : 0);
    const rate = hasInput ? ACCELERATION : DECELERATION;
    const maxDelta = rate * dt;

    velocity.x = approach(velocity.x, goalX, maxDelta);
    velocity.z = approach(velocity.z, goalZ, maxDelta);

    const currentSpeed = Math.hypot(velocity.x, velocity.z);
    const startX = tr.current.x;
    const startZ = tr.current.z;

    if (currentSpeed > 0.02) {
      const result = resolveFloorMove(startX, startZ, velocity.x * dt, velocity.z * dt);
      tr.current.x = result.x;
      tr.current.z = result.z;

      const wanted = currentSpeed * dt;
      const moved = Math.hypot(result.x - startX, result.z - startZ);
      if (result.blocked && moved < wanted * 0.98) {
        // Bị chặn: cắt vận tốc theo phần thực sự đi được -> trượt dọc vật cản.
        velocity.x = dt > 1e-4 ? (result.x - startX) / dt : 0;
        velocity.z = dt > 1e-4 ? (result.z - startZ) / dt : 0;
      }
    } else {
      velocity.x = 0;
      velocity.z = 0;
    }

    const stillSpeed = Math.hypot(velocity.x, velocity.z);
    const walkingNow = stillSpeed > 0.05;

    if (walkingNow) {
      const heading = Math.atan2(velocity.x, velocity.z);
      tr.current.rotationY = lerpAngle(
        tr.current.rotationY,
        heading,
        1 - Math.exp(-TURN_RATE * dt),
      );
    }

    // Giữ target trùng current để AgentCharacter không kéo nhân vật về chỗ cũ.
    tr.target.x = tr.current.x;
    tr.target.y = tr.current.y;
    tr.target.z = tr.current.z;
    tr.target.rotationY = tr.current.rotationY;

    if (walkingNow) {
      transientPositionStore.markWalkingHint(agentId, 180);
    }

    // Đồng bộ realtime: gửi ~12 gói/giây khi đang đi, thêm 1 gói chốt khi vừa dừng.
    const livePosition = {
      x: tr.current.x,
      y: tr.current.y,
      z: tr.current.z,
      rotationY: tr.current.rotationY,
    };
    if (walkingNow) {
      sendLocalPosition(livePosition);
      wasSyncingRef.current = true;
    } else if (wasSyncingRef.current) {
      sendLocalPosition(livePosition, true);
      wasSyncingRef.current = false;
    }

    playerRuntime.agentId = agentId;
    playerRuntime.x = tr.current.x;
    playerRuntime.y = tr.current.y;
    playerRuntime.z = tr.current.z;
    playerRuntime.heading = tr.current.rotationY;
    playerRuntime.moving = walkingNow || walkedSinceLast > 0.002;
  });

  return null;
}
