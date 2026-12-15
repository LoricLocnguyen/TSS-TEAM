import * as THREE from 'three';
import { AGENT_ROLE_BY_KEY } from '@clb/shared';
import { CAMERA_PRESETS, CameraPresetKey } from './officeTheme';
import { CAFE_BOUNDS, OVERVIEW_BOUNDS, BoxBounds } from './officeLayout';

export interface CameraShot {
  position: [number, number, number];
  target: [number, number, number];
}

export interface FitContext {
  aspect: number;
  /** Tỉ lệ chiều rộng màn hình bị panel bên phải che (0 = không che). */
  rightReserved: number;
  selectedAgentRole?: string;
}

/** Giữ nguyên hướng isometric cũ của góc Toàn cảnh. */
const ISO_DIR = new THREE.Vector3(23.5, 27, 30.5).normalize();
const FOV = 46;
const probe = new THREE.PerspectiveCamera();

/**
 * Canh camera sao cho toàn bộ hộp bao nằm trong vùng nhìn thấy được
 * (trừ phần bị panel phải che), giữ nguyên hướng isometric.
 */
function fitToBounds(
  bounds: BoxBounds,
  ctx: FitContext,
  margin = 0.055,
  dir: THREE.Vector3 = ISO_DIR,
): CameraShot {
  const rightReserved = THREE.MathUtils.clamp(ctx.rightReserved, 0, 0.45);
  const aspect = Math.max(0.4, ctx.aspect);

  const cx = (bounds.min[0] + bounds.max[0]) / 2;
  const cz = (bounds.min[2] + bounds.max[2]) / 2;
  const cy = bounds.min[1] + (bounds.max[1] - bounds.min[1]) * 0.32;
  const target = new THREE.Vector3(cx, cy, cz);

  probe.fov = FOV;
  probe.aspect = aspect;
  probe.near = 0.1;
  probe.far = 500;
  probe.updateProjectionMatrix();

  // Vùng nhìn thấy = phần không bị panel che, canh đối xứng quanh tâm.
  const halfX = Math.max(0.25, 1 - rightReserved - margin);
  const ndcMinX = -halfX;
  const ndcMaxX = halfX;
  const ndcMaxY = 1 - margin;
  const ndcMinY = -1 + margin;

  const corners: THREE.Vector3[] = [];
  for (const x of [bounds.min[0], bounds.max[0]]) {
    for (const y of [bounds.min[1], bounds.max[1]]) {
      for (const z of [bounds.min[2], bounds.max[2]]) {
        corners.push(new THREE.Vector3(x, y, z));
      }
    }
  }

  const v = new THREE.Vector3();
  const fits = (distance: number) => {
    probe.position.copy(target).addScaledVector(dir, distance);
    probe.lookAt(target);
    probe.updateMatrixWorld(true);
    for (const corner of corners) {
      v.copy(corner).project(probe);
      if (v.z > 1) return false;
      if (v.x < ndcMinX || v.x > ndcMaxX) return false;
      if (v.y < ndcMinY || v.y > ndcMaxY) return false;
    }
    return true;
  };

  let lo = 4;
  let hi = 220;
  for (let i = 0; i < 34; i += 1) {
    const mid = (lo + hi) / 2;
    if (fits(mid)) hi = mid;
    else lo = mid;
  }

  const distance = Math.min(200, hi);

  // Dịch tâm nhìn sang phải (theo trục ngang màn hình) một nửa phần bị panel che,
  // để tâm mặt bằng rơi vào giữa vùng còn nhìn thấy thay vì giữa cả canvas.
  const rightAxis = new THREE.Vector3(0, 1, 0).cross(dir).normalize();
  const visibleHalfWidth = distance * Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * aspect;
  const shift = rightReserved * visibleHalfWidth;
  const shiftedTarget = target.clone().addScaledVector(rightAxis, shift);

  const position = shiftedTarget.clone().addScaledVector(dir, distance);
  return {
    position: [position.x, position.y, position.z],
    target: [shiftedTarget.x, shiftedTarget.y, shiftedTarget.z],
  };
}

function deskBounds(role: string): BoxBounds {
  const meta = AGENT_ROLE_BY_KEY[role as keyof typeof AGENT_ROLE_BY_KEY];
  const desk = meta ? meta.deskPosition : { x: 0, y: 0, z: 0 };
  const halfWidth = meta && role === 'DIRECTOR' ? 3.4 : 2.6;
  return {
    min: [desk.x - halfWidth, -0.2, desk.z - 2.6],
    max: [desk.x + halfWidth, 2.4, desk.z + 1.8],
  };
}

/** Góc nhìn riêng cho cafe: thấp hơn, nhìn sâu vào phòng. */
const CAFE_DIR = new THREE.Vector3(10, 20, 22).normalize();

interface PresetSpec {
  bounds: BoxBounds;
  dir?: THREE.Vector3;
}

const PRESET_BOUNDS: Record<'overview' | 'cafe', PresetSpec> = {
  overview: { bounds: OVERVIEW_BOUNDS },
  cafe: { bounds: CAFE_BOUNDS, dir: CAFE_DIR },
};

/**
 * Preset nội thất giữ nguyên góc nhìn cũ (đã bám đúng phòng), chỉ dịch ngang
 * để không bị panel phải che.
 */
function keepPresetWithPanelShift(preset: 'desks' | 'meeting' | 'lounge', ctx: FitContext): CameraShot {
  const base = CAMERA_PRESETS[preset];
  const offset = new THREE.Vector3(...base.position).sub(new THREE.Vector3(...base.target));
  const distance = offset.length();
  offset.normalize();
  const right = new THREE.Vector3(0, 1, 0).cross(offset).normalize();
  const halfWidth = distance * Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * Math.max(0.4, ctx.aspect);
  const shift = THREE.MathUtils.clamp(ctx.rightReserved, 0, 0.45) * halfWidth;
  const dx = right.x * shift;
  const dz = right.z * shift;
  return {
    position: [base.position[0] + dx, base.position[1], base.position[2] + dz],
    target: [base.target[0] + dx, base.target[1], base.target[2] + dz],
  };
}

/**
 * Trả về vị trí/tâm camera thật cho từng preset, đã tính cả phần bị panel che.
 * "Bàn của tôi" bám theo bàn làm việc của agent đang chọn.
 */
export function resolveCameraShot(preset: CameraPresetKey, ctx: FitContext): CameraShot {
  if (preset === 'myDesk') {
    const role = ctx.selectedAgentRole;
    if (!role) return keepPresetWithPanelShift('desks', ctx);
    return fitToBounds(deskBounds(role), ctx, 0.08);
  }

  if (preset === 'desks' || preset === 'meeting' || preset === 'lounge') {
    return keepPresetWithPanelShift(preset, ctx);
  }

  const spec = PRESET_BOUNDS[preset as 'overview' | 'cafe'];
  return fitToBounds(spec.bounds, ctx, 0.055, spec.dir);
}
