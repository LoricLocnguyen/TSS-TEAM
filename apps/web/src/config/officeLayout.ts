import {
  AGENT_ROLE_BY_KEY,
  AgentRole,
  CAFE_ARMCHAIR,
  CAFE_BOOKSHELF,
  CAFE_COFFEE_TABLE,
  CAFE_COUNTER,
  CAFE_JUKEBOX,
  CAFE_PHOTO_BOOTH,
  CAFE_SEATS,
  CAFE_SOFA,
  CAFE_TABLES,
  FLOOR_BOUNDS,
} from '@clb/shared';

/**
 * Mặt bằng văn phòng 3D (đơn vị: mét trong Three.js).
 *
 * Trục: +X là phía PHẢI của góc Toàn cảnh (camera isometric đặt ở +X/+Z nhìn về gốc).
 * Phòng Cafe được mở rộng về phía +X, giữ nguyên toàn bộ khu cũ.
 *
 * File này là nguồn dữ liệu duy nhất cho:
 *  - kích thước sàn / đế diorama
 *  - vùng phòng Cafe + điểm tương tác dự kiến
 *  - danh sách collider (AABB trên mặt phẳng XZ) để Phần 2 dùng cho di chuyển
 */

export interface RectBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface BoxBounds {
  min: [number, number, number];
  max: [number, number, number];
}

/** Sàn văn phòng cũ (giữ nguyên, không xê dịch khu cũ). */
export const OFFICE_FLOOR: RectBounds = { minX: -19, maxX: 19, minZ: -13.5, maxZ: 13.5 };

/** Sàn mới: mở rộng sang +X để chứa phòng Cafe. 53.5 x 27 (cũ: 38 x 27).
 *  Lấy từ FLOOR_BOUNDS của @clb/shared để web và server dùng chung một nguồn số. */
export const FLOOR: RectBounds = FLOOR_BOUNDS;

/** Đế diorama mới: 62 x 36 (cũ: 47 x 36), cùng độ dày 2.2. */
export const BASE: RectBounds = { minX: -23.5, maxX: 38.5, minZ: -18, maxZ: 18 };

export const BASE_Y = -1.42;
export const BASE_HEIGHT = 2.2;

/** Phòng Cafe: toàn bộ phần mở rộng phía +X, nối văn phòng qua ô cửa rộng 6m. */
export const CAFE: RectBounds = { minX: 20.6, maxX: 34.5, minZ: -13.4, maxZ: 13.4 };

/** Vách ngăn văn phòng / cafe tại x = 20.5, chừa cửa mở z = -2.5 .. 3.5. */
export const CAFE_DIVIDER_X = 20.5;
export const CAFE_DOOR: RectBounds = { minX: 20.4, maxX: 20.9, minZ: -2.5, maxZ: 3.5 };

/** Hành lang chính: từ khu bàn việc sang cửa cafe (dùng cho phần di chuyển sau này). */
export const CAFE_WALKWAY: RectBounds = { minX: 12.5, maxX: 22.5, minZ: 0.4, maxZ: 3.2 };

/** Vùng bao dùng để canh camera Toàn cảnh (gồm cả tường cao 5.2). */
export const OVERVIEW_BOUNDS: BoxBounds = {
  min: [FLOOR.minX - 0.4, -0.4, FLOOR.minZ - 0.3],
  max: [FLOOR.maxX + 0.4, 5.2, FLOOR.maxZ + 0.3],
};

export const CAFE_BOUNDS: BoxBounds = {
  min: [CAFE.minX - 0.4, -0.2, CAFE.minZ - 0.2],
  max: [CAFE.maxX + 0.4, 3.6, CAFE.maxZ + 0.2],
};

// ---------------------------------------------------------------------------
// Nội thất phòng Cafe: lấy từ @clb/shared để web và server dùng chung một nguồn số
// (dựng hình + collider + điểm tương tác + kiểm tra ghế phía server).
// ---------------------------------------------------------------------------

export {
  CAFE_ARMCHAIR,
  CAFE_CHAIR_RADIUS,
  CAFE_COFFEE_TABLE,
  CAFE_COUNTER,
  CAFE_JUKEBOX,
  CAFE_JUKEBOX_RADIUS,
  CAFE_PHOTO_BOOTH,
  CAFE_BOOKSHELF,
  CAFE_ORDER_POINT,
  CAFE_RUG,
  CAFE_SEATS,
  CAFE_SOFA,
  CAFE_TABLES,
} from '@clb/shared';
export type { CafeSeat, CafeSeatKind } from '@clb/shared';

/** Danh sách điểm tương tác dự kiến trong cafe (Phần 2 mới gắn phím E). */
export const CAFE_INTERACTION_POINTS = {
  orderCounter: {
    id: 'cafe-order-counter',
    label: 'Quầy gọi món',
    x: CAFE_COUNTER.x,
    z: CAFE_COUNTER.z + 1.5,
    rotationY: Math.PI,
  },
  sofa: {
    id: 'cafe-sofa',
    label: 'Sofa cafe',
    x: CAFE_SOFA.x,
    z: CAFE_SOFA.z - 0.55,
    rotationY: Math.PI,
  },
  armchair: {
    id: 'cafe-armchair',
    label: 'Ghế bành',
    x: CAFE_ARMCHAIR.x,
    z: CAFE_ARMCHAIR.z,
    rotationY: Math.PI,
  },
  seats: CAFE_SEATS,
} as const;

// ---------------------------------------------------------------------------
// Collider (AABB trên mặt phẳng XZ)
// ---------------------------------------------------------------------------

export type ColliderGroup =
  | 'boundary'
  | 'wall'
  | 'desk'
  | 'meeting'
  | 'lounge'
  | 'server'
  | 'shelf'
  | 'plant'
  | 'cafe-counter'
  | 'cafe-table'
  | 'cafe-chair'
  | 'cafe-sofa'
  | 'cafe-shelf'
  | 'cafe-jukebox'
  | 'cafe-photo'
  | 'mascot';

export interface Collider {
  id: string;
  group: ColliderGroup;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

function box(
  id: string,
  group: ColliderGroup,
  cx: number,
  cz: number,
  width: number,
  depth: number,
): Collider {
  return {
    id,
    group,
    minX: cx - width / 2,
    maxX: cx + width / 2,
    minZ: cz - depth / 2,
    maxZ: cz + depth / 2,
  };
}

const DESK_COLLIDERS: Collider[] = Object.values(AGENT_ROLE_BY_KEY).map((meta) => {
  const width = meta.role === AgentRole.DIRECTOR ? 5.4 : 3.6;
  const deskZ = meta.deskPosition.z - 1.55;
  // Chỉ chặn mặt bàn (sâu 1.9 + viền). Chừa chỗ đứng/ngồi của agent ở deskPosition z + 0.95.
  return box(`desk-${meta.role.toLowerCase()}`, 'desk', meta.deskPosition.x, deskZ, width + 0.2, 2.0);
});

const CAFE_COLLIDERS: Collider[] = [
  box('cafe-counter', 'cafe-counter', CAFE_COUNTER.x, CAFE_COUNTER.z, CAFE_COUNTER.width + 0.4, CAFE_COUNTER.depth + 0.4),
  box('cafe-bookshelf', 'cafe-shelf', CAFE_BOOKSHELF.x, CAFE_BOOKSHELF.z, CAFE_BOOKSHELF.width + 0.2, CAFE_BOOKSHELF.depth + 0.2),
  ...CAFE_TABLES.map((t) => box(t.id, 'cafe-table', t.x, t.z, 1.7, 1.7)),
  ...CAFE_SEATS.filter((s) => s.kind === 'chair').map((s) =>
    box(s.id, 'cafe-chair', s.x, s.z, 0.8, 0.8),
  ),
  box('cafe-sofa-main', 'cafe-sofa', CAFE_SOFA.x, CAFE_SOFA.z, 3.0, 1.2),
  box('cafe-armchair', 'cafe-sofa', CAFE_ARMCHAIR.x, CAFE_ARMCHAIR.z, 1.0, 1.0),
  box('cafe-coffee-table', 'cafe-sofa', CAFE_COFFEE_TABLE.x, CAFE_COFFEE_TABLE.z, 1.8, 0.95),
  box('cafe-jukebox', 'cafe-jukebox', CAFE_JUKEBOX.x, CAFE_JUKEBOX.z, 1.4, 1.2),
  box('cafe-photo-frame', 'cafe-photo', CAFE_PHOTO_BOOTH.x, CAFE_PHOTO_BOOTH.z, CAFE_PHOTO_BOOTH.width, 0.7),
];

export const COLLIDERS: Collider[] = [
  // Ranh giới sàn (nhân vật không đi ra ngoài).
  { id: 'floor-bounds', group: 'boundary', ...FLOOR },

  // Tường văn phòng cũ.
  box('wall-back', 'wall', 0, -13.4, FLOOR.maxX - FLOOR.minX, 0.4),
  box('wall-left', 'wall', -18.8, 0, 0.4, FLOOR.maxZ - FLOOR.minZ),

  // Tường / vách phòng cafe.
  box('wall-cafe-north', 'wall', 26.85, -13.4, 15.7, 0.4),
  box('wall-cafe-divider-north', 'wall', CAFE_DIVIDER_X, -7.95, 0.3, 10.9),
  box('wall-cafe-divider-south', 'wall', CAFE_DIVIDER_X, 8.45, 0.3, 9.9),
  box('railing-cafe-east', 'wall', 34.35, 0, 0.25, CAFE.maxZ - CAFE.minZ),
  box('railing-cafe-south', 'wall', 27.55, 13.35, CAFE.maxX - CAFE.minX, 0.25),

  // Vách ngăn thấp trong văn phòng cũ.
  box('partition-tech', 'wall', 12.3, -9.5, 0.18, 5.5),
  box('partition-mid', 'wall', 5.5, -5.9, 9, 0.18),
  box('partition-creative', 'wall', 0.9, 4.5, 0.18, 4.5),

  // 11 bàn làm việc.
  ...DESK_COLLIDERS,

  // Phòng họp: bàn + ghế hai bên.
  box('meeting-table', 'meeting', 0, 10.4, 5.0, 2.4),
  box('meeting-chairs-north', 'meeting', 0, 8.8, 5.4, 1.0),
  box('meeting-chairs-south', 'meeting', 0, 12.0, 5.4, 1.0),

  // Khu thư giãn.
  box('lounge-sofa', 'lounge', 11.4, 8.6, 4.6, 1.3),
  box('lounge-table', 'lounge', 11.4, 7.3, 1.7, 0.85),

  // Server rack + AI Lab.
  box('server-racks', 'server', -16.2, -4.5, 1.6, 8.2),

  // Mascot tuần tra (vòng nâng cấp sau Vòng 2): collider theo thân mới 1,24 x 1,24 m
  // đặt tại điểm sảnh gốc; khi mascot chạy, collider động xử lý trong MascotCharacter.
  box('mascot', 'mascot', 18, 11.2, 1.24, 1.24),

  // Kệ trong khu Giám đốc / Tài chính - Tech.
  box('shelf-director', 'shelf', 10.8, 3.6, 2.4, 1.2),
  box('shelf-finance', 'shelf', 7, -12.6, 3.4, 1.0),
  box('printer', 'shelf', 12.3, -12.5, 1.6, 0.9),

  // Khu cafe.
  ...CAFE_COLLIDERS,
];

/** Tra cứu collider theo nhóm (Phần 2 dùng để build lưới va chạm). */
export function getCollidersByGroup(group: ColliderGroup): Collider[] {
  return COLLIDERS.filter((c) => c.group === group);
}
