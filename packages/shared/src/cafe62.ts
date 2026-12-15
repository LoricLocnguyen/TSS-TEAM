/**
 * Phần 6.2 — Cafe có hồn: menu gọi món, jukebox, photo booth.
 * Cafe là khu giải trí thuần túy: không tiền tệ, không nhiệm vụ, không tồn kho.
 *
 * Chỉ định nghĩa dữ liệu dùng chung web/server. Vị trí vật thể được đặt ở
 * `layout.ts` để web dựng hình và server cùng kiểm tra.
 */

export type CafeItemType = 'coffee' | 'milktea' | 'matcha' | 'orange' | 'cake';

export interface CafeItemDef {
  type: CafeItemType;
  /** Tên hiển thị trong menu và thẻ agent, ví dụ "Đang cầm matcha". */
  label: string;
  /** Chữ ngắn trên thẻ agent. */
  heldLabel: string;
  icon: string;
  /** Ly/miếng cầm trên tay phải hiện màu này. */
  colorHex: string;
  /** Món nóng thì có hơi nước nhỏ trên tay. */
  hot: boolean;
}

export const CAFE_ITEMS: CafeItemDef[] = [
  { type: 'coffee', label: 'Cà phê', heldLabel: 'Đang cầm cà phê', icon: '☕', colorHex: '#6B4A2F', hot: true },
  { type: 'milktea', label: 'Trà sữa', heldLabel: 'Đang cầm trà sữa', icon: '🧋', colorHex: '#D9A679', hot: false },
  { type: 'matcha', label: 'Matcha', heldLabel: 'Đang cầm matcha', icon: '🍵', colorHex: '#7FA35C', hot: false },
  { type: 'orange', label: 'Nước cam', heldLabel: 'Đang cầm nước cam', icon: '🍊', colorHex: '#F2A93B', hot: false },
  { type: 'cake', label: 'Bánh ngọt', heldLabel: 'Đang cầm bánh ngọt', icon: '🍰', colorHex: '#F2B8C6', hot: false },
];

export const CAFE_ITEM_TYPES: CafeItemType[] = CAFE_ITEMS.map((item) => item.type);

export function cafeItemDef(type: CafeItemType | null | undefined): CafeItemDef | null {
  if (!type) return null;
  return CAFE_ITEMS.find((item) => item.type === type) ?? null;
}

/** Thời gian cầm món sau khi chọn (ms). Hết hạn thì tự đặt xuống, như ly của Phần 4. */
export const CAFE_ITEM_HOLD_MS = 120000;

export interface CafeJukeboxTrackDef {
  id: string;
  title: string;
  /** Chuỗi nốt tự sinh bằng WebAudio, ví dụ "C4 E4 G4". Không dùng file nhạc. */
  melody: string;
  bpm: number;
  /** Chỉ số vòng lặp để WebAudio có độ dài phát ổn định. */
  loops: number;
}

/**
 * Nhạc tự sinh bằng WebAudio (oscillator + gain tĩnh), không có file âm thanh,
 * không mượn bản ghi của người khác. Quyền sử dụng thuộc về dự án này.
 */
export const CAFE_JUKEBOX_TRACKS: CafeJukeboxTrackDef[] = [
  {
    id: 'cafe-morning',
    title: 'Cafe Morning (WebAudio tự sinh)',
    melody: 'C4 E4 G4 E4 A4 G4 E4 D4 C4 E4 G4 A4 G4 E4 D4',
    bpm: 96,
    loops: 2,
  },
  {
    id: 'cafe-evening',
    title: 'Cafe Evening (WebAudio tự sinh)',
    melody: 'A3 C4 E4 C4 F4 E4 D4 E4 A3 C4 E4 A4 G4 E4 D4',
    bpm: 84,
    loops: 2,
  },
  {
    id: 'cafe-rain',
    title: 'Cafe Rain (WebAudio tự sinh)',
    melody: 'G4 E4 C4 E4 D4 F4 A4 F4 G4 E4 C4 D4 E4 C4',
    bpm: 90,
    loops: 2,
  },
];

export const CAFE_JUKEBOX_TRACK_IDS: string[] = CAFE_JUKEBOX_TRACKS.map((track) => track.id);

export function cafeJukeboxTrack(id: string | null | undefined): CafeJukeboxTrackDef | null {
  if (!id) return null;
  return CAFE_JUKEBOX_TRACKS.find((track) => track.id === id) ?? null;
}

/** Trạng thái jukebox đồng bộ cho mọi người, phát bằng `cafe:jukebox`. */
export interface CafeJukeboxPayload {
  trackId: string | null;
  playing: boolean;
  startedAt: number;
  changedByAgentId: string | null;
}

export const CAFE_PHOTO_COUNTDOWN_MS = 3000;
