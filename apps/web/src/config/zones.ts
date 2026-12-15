import { CafePose, cafeItemDef, CafeItem } from '@clb/shared';
import { FLOOR } from './officeLayout';

/**
 * Khu vực trong văn phòng, xác định từ tọa độ XZ của nhân vật.
 * Dùng chung cho thẻ agent và panel thành viên.
 */

export type ZoneKey = 'cafe' | 'meeting' | 'lounge' | 'desks';

export interface Zone {
  key: ZoneKey;
  label: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** Thứ tự ưu tiên: khu nhỏ trước, khu bàn việc là mặc định cuối cùng. */
export const ZONES: Zone[] = [
  {
    key: 'cafe',
    label: 'Phòng cafe',
    minX: 20.6,
    maxX: FLOOR.maxX,
    minZ: FLOOR.minZ,
    maxZ: FLOOR.maxZ,
  },
  {
    key: 'meeting',
    label: 'Phòng họp',
    minX: -3.6,
    maxX: 3.6,
    minZ: 7.4,
    maxZ: FLOOR.maxZ,
  },
  {
    key: 'lounge',
    label: 'Khu thư giãn',
    minX: 8.8,
    maxX: 14.2,
    minZ: 6.8,
    maxZ: 9.6,
  },
  {
    key: 'desks',
    label: 'Khu bàn việc',
    minX: FLOOR.minX,
    maxX: 20.6,
    minZ: FLOOR.minZ,
    maxZ: FLOOR.maxZ,
  },
];

const DEFAULT_ZONE = ZONES[3];

/** Nhãn trạng thái phụ cho ghế/sofa. Món cầm tay hiện riêng qua cafeItemLabel. */
export function cafePoseLabel(pose?: CafePose | null): string | null {
  switch (pose) {
    case 'sit':
      return 'Đang ngồi cafe';
    case 'sofa':
      return 'Đang ngồi sofa cafe';
    case 'cup':
      return 'Đang cầm cà phê';
    default:
      return null;
  }
}

/** Nhãn món đang cầm (Phần 6.2), ví dụ "Đang cầm matcha". */
export function cafeItemLabel(item?: CafeItem | null): string | null {
  return cafeItemDef(item)?.heldLabel ?? null;
}

export function zoneForPosition(position?: { x: number; z: number } | null): Zone {
  if (!position || !Number.isFinite(position.x) || !Number.isFinite(position.z)) {
    return DEFAULT_ZONE;
  }
  return (
    ZONES.find(
      (z) =>
        position.x >= z.minX &&
        position.x <= z.maxX &&
        position.z >= z.minZ &&
        position.z <= z.maxZ,
    ) ?? DEFAULT_ZONE
  );
}
