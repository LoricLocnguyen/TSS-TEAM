/**
 * Giới hạn mặt bằng dùng chung cho web và server (mét, hệ tọa độ của Three.js).
 * Web dùng để giới hạn di chuyển và gắn collider; server dùng để chặn tọa độ giả.
 */
export const FLOOR_BOUNDS = {
  minX: -19,
  maxX: 34.5,
  minZ: -13.5,
  maxZ: 13.5,
} as const;

/** Tốc độ tối đa server chấp nhận cho gói tin vị trí liên tục (m/s). */
export const POSITION_MAX_SPEED = 8.5;

/** Sai số cho phép mỗi gói tin (m) để bù jitter mạng. */
export const POSITION_SPEED_TOLERANCE = 1.0;

/** Bán kính an toàn khi kiểm tra vị trí có nằm trong sàn. */
export const POSITION_BOUNDS_MARGIN = 0.6;

// ---------------------------------------------------------------------------
// Phòng cafe: đồ đạc + điểm tương tác (Phần 4)
// Web dùng để dựng hình, gắn collider, hiện gợi ý phím E.
// Server dùng để kiểm tra ghế có thật và chống hai người ngồi cùng một ghế.
// ---------------------------------------------------------------------------

export const CAFE_COUNTER = { x: 25.2, z: -11.2, width: 7.2, depth: 1.5 };
export const CAFE_BOOKSHELF = { x: 32.0, z: -12.9, width: 3.0, depth: 0.9 };
export const CAFE_SOFA = { x: 30.9, z: 9.3 };
export const CAFE_ARMCHAIR = { x: 28.4, z: 6.6 };
export const CAFE_COFFEE_TABLE = { x: 30.9, z: 7.2 };
export const CAFE_RUG = { x: 30.9, z: 8.0, width: 5.0, depth: 3.8 };

/** 4 bàn tròn nhỏ. Ghế xếp quanh bàn ở bán kính 1.35. */
export const CAFE_TABLES: Array<{ id: string; x: number; z: number }> = [
  { id: 'cafe-table-1', x: 24.5, z: -5.5 },
  { id: 'cafe-table-2', x: 30.5, z: -5.5 },
  { id: 'cafe-table-3', x: 24.5, z: 4.5 },
  { id: 'cafe-table-4', x: 30.5, z: 4.5 },
];

export const CAFE_CHAIR_RADIUS = 1.35;
const CHAIR_ANGLES = [0, (2 * Math.PI) / 3, (4 * Math.PI) / 3];

export type CafeSeatKind = 'chair' | 'sofa' | 'armchair';

export interface CafeSeat {
  id: string;
  kind: CafeSeatKind;
  tableId?: string;
  x: number;
  z: number;
  /** Hướng nhìn của nhân vật khi ngồi (radian, quay quanh trục Y). */
  rotationY: number;
}

/** Điểm đứng gọi món trước quầy cafe. */
export const CAFE_ORDER_POINT = { x: 25.2, y: 0, z: -9.7, rotationY: Math.PI };

/** Ghế tròn quanh bàn + 2 chỗ sofa + 1 ghế bành. */
export const CAFE_SEATS: CafeSeat[] = [
  ...CAFE_TABLES.flatMap((table) =>
    CHAIR_ANGLES.map((angle, i) => ({
      id: `${table.id}-seat-${i + 1}`,
      kind: 'chair' as const,
      tableId: table.id,
      x: table.x + Math.cos(angle) * CAFE_CHAIR_RADIUS,
      z: table.z + Math.sin(angle) * CAFE_CHAIR_RADIUS,
      rotationY: -angle - Math.PI / 2,
    })),
  ),
  { id: 'cafe-sofa-1', kind: 'sofa', x: CAFE_SOFA.x - 0.9, z: CAFE_SOFA.z - 0.15, rotationY: Math.PI },
  { id: 'cafe-sofa-2', kind: 'sofa', x: CAFE_SOFA.x + 0.9, z: CAFE_SOFA.z - 0.15, rotationY: Math.PI },
  {
    id: 'cafe-armchair-1',
    kind: 'armchair',
    x: CAFE_ARMCHAIR.x,
    z: CAFE_ARMCHAIR.z,
    rotationY: -Math.PI / 4,
  },
];

/** Tư thế giải trí trong cafe. Không gắn nhiệm vụ, không tiền tệ. */
export type CafePose = 'sit' | 'sofa' | 'cup';

export const CAFE_POSES: CafePose[] = ['sit', 'sofa', 'cup'];

/** Các điểm tới hợp lệ của nút di chuyển nhanh (teleport do thành viên bấm). */
export const QUICK_MOVE_POINTS = {
  meeting: { x: 0, y: 0, z: 8.2 },
  lounge: { x: 11.4, y: 0, z: 8.6 },
  cafe: { x: 27.0, y: 0, z: 1.6 },
  cafeCounter: { x: CAFE_ORDER_POINT.x, y: 0, z: CAFE_ORDER_POINT.z },
} as const;

/** Sai số cho phép khi so điểm tới nhanh với danh sách trên (m). */
export const QUICK_MOVE_TOLERANCE = 1.5;

// ---------------------------------------------------------------------------
// Phần 6.2: jukebox + photo booth (giải trí thuần túy, không tiền/nhiệm vụ)
// Web dùng để dựng hình và mở menu; server dùng để kiểm tra khoảng cách.
// ---------------------------------------------------------------------------

/** Máy jukebox đứng ở góc nam của cafe, cạnh cụm sofa. */
export const CAFE_JUKEBOX = { x: 33.6, z: 11.4 };

/** Vùng chụp ảnh: khung trang trí CLB đặt sát tường đông, nhân vật đứng trên thảm. */
export const CAFE_PHOTO_BOOTH = { x: 33.2, z: -11.2, width: 3.4, depth: 2.8 };

/** Bán kính đứng gần jukebox để bấm E chọn bài (m). */
export const CAFE_JUKEBOX_RADIUS = 2.2;
