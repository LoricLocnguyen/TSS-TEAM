import { MASCOT_PATROL_SPEED, MASCOT_WAYPOINTS } from './mascot';

/**
 * Tuyến tuần tra của mascot Cáo TSS (vòng nâng cấp sau Vòng 2).
 *
 * Vị trí là hàm xác định của thời gian tuyến (giây): mọi client mở trang đều tính
 * cùng một vị trí tại cùng một thời điểm tường (Date.now), nên guest/thành viên/
 * Giám đốc nhìn thấy mascot ở gần như cùng một điểm mà không cần đồng bộ server
 * hay ghi vào database. Khi thoại mở / người chơi chắn đường / vừa đóng thoại,
 * đồng hồ tuyến dừng lại tại chỗ (xem MascotCharacter) rồi chạy tiếp, không teleport.
 */

export interface MascotPatrolSample {
  x: number;
  z: number;
  /** Đang di chuyển giữa hai điểm (true) hay đang dừng giới thiệu (false). */
  moving: boolean;
  /** Chỉ số waypoint đang dừng (khi moving: waypoint đích). */
  waypointIndex: number;
  /** Bong bóng thoại ngắn tại điểm dừng, null khi đang chạy. */
  bubble: string | null;
  /** Hướng chạy (radian) khi moving. */
  moveYaw: number;
  /** Hướng mặt về khu đang giới thiệu khi dừng. */
  faceYaw: number;
}

interface Segment {
  start: number;
  duration: number;
  from: number;
  to: number;
  kind: 'dwell' | 'move';
}

const SEGMENTS: Segment[] = [];
let cursor = 0;
for (let i = 0; i < MASCOT_WAYPOINTS.length; i += 1) {
  const wp = MASCOT_WAYPOINTS[i];
  const next = MASCOT_WAYPOINTS[(i + 1) % MASCOT_WAYPOINTS.length];
  if (wp.dwell > 0) {
    SEGMENTS.push({ start: cursor, duration: wp.dwell, from: i, to: i, kind: 'dwell' });
    cursor += wp.dwell;
  }
  const dist = Math.hypot(next.x - wp.x, next.z - wp.z);
  const moveDur = Math.max(0.1, dist / MASCOT_PATROL_SPEED);
  SEGMENTS.push({ start: cursor, duration: moveDur, from: i, to: (i + 1) % MASCOT_WAYPOINTS.length, kind: 'move' });
  cursor += moveDur;
}

/** Chu kỳ toàn bộ tuyến tuần tra (giây). */
export const MASCOT_PATROL_CYCLE = cursor;

export function sampleMascotPatrol(timeSec: number): MascotPatrolSample {
  const t = ((timeSec % MASCOT_PATROL_CYCLE) + MASCOT_PATROL_CYCLE) % MASCOT_PATROL_CYCLE;
  let seg = SEGMENTS[SEGMENTS.length - 1];
  for (const s of SEGMENTS) {
    if (t >= s.start && t < s.start + s.duration) { seg = s; break; }
  }
  const from = MASCOT_WAYPOINTS[seg.from];
  const to = MASCOT_WAYPOINTS[seg.to];
  const k = seg.duration > 0 ? Math.min(1, Math.max(0, (t - seg.start) / seg.duration)) : 1;
  // Làm mượt đầu/cuối đoạn chạy để mascot không giật khi chuyển dừng/chạy.
  const smooth = seg.kind === 'move' ? k * k * (3 - 2 * k) : k;
  const x = from.x + (to.x - from.x) * smooth;
  const z = from.z + (to.z - from.z) * smooth;
  const dwellWp = seg.kind === 'dwell' ? from : to;
  return {
    x,
    z,
    moving: seg.kind === 'move',
    waypointIndex: seg.kind === 'dwell' ? seg.from : seg.to,
    bubble: seg.kind === 'dwell' ? dwellWp.bubble : null,
    moveYaw: Math.atan2(to.x - from.x, to.z - from.z),
    faceYaw: Math.atan2(dwellWp.faceX - dwellWp.x, dwellWp.faceZ - dwellWp.z),
  };
}
