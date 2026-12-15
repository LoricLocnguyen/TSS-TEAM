/**
 * Cấu hình duy nhất cho mascot hướng dẫn viên "Cáo TSS" (NPC riêng, không phải một agent).
 * Đổi tên/vị trí/màu tại đây, các phần còn lại tự theo.
 *
 * Vị trí sảnh: ô đất trống phía đông nam văn phòng (x=18, z=11.2), cạnh khu thư giãn,
 * cách cửa cafe khoảng 10 m về phía bắc (đi thẳng lên hành lang x=16,4..20,4).
 * Không nằm trong collider nào, không chắn hành lang cafe (z=0,4..3,2), không che bàn agent.
 * Camera Toàn cảnh (phía +X/+Z) và preset Khu thư giãn đều nhìn thấy mascot.
 * Mặt hướng ra phía camera Toàn cảnh: hướng (sin 0,65; cos 0,65) ≈ đông nam.
 */
export const MASCOT_DISPLAY_NAME = 'Cáo TSS';
export const MASCOT_SUBTITLE = 'Hướng dẫn viên';

/** Điểm đứng của mascot trong sảnh (m). Gốc tọa độ tại chân mascot. */
export const MASCOT_POSITION: [number, number, number] = [18, 0, 11.2];

/** Hướng mặt mặc định (radian quanh trục Y). Mặt mô hình nhìn về +Z cục bộ. */
export const MASCOT_ROTATION_Y = 0.65;

/** Bán kính lại gần để hiện gợi ý trò chuyện (m). */
export const MASCOT_INTERACT_RADIUS = 2.8;

/** Màu theo palette chuẩn vòng 3. */
export const MASCOT_COLORS = {
  furLight: '#C9A7F5',
  furMuzzle: '#EBDFFB',
  furMid: '#8B7CF0',
  indigo: '#3527A8',
  indigoDark: '#2B1F8A',
  indigoDeep: '#241A73',
  cyan: '#55D7F2',
  pinkNeon: '#F06FC2',
  pinkSoft: '#FF9BD5',
  poloBlack: '#202027',
  poloTrim: '#F06FC2',
  skirt: '#202027',
  skirtLight: '#34313E',
  sockWhite: '#F5F2EA',
  shoeBlack: '#1B1922',
  eyeDark: '#2A1F4D',
} as const;

// ---------------------------------------------------------------------------
// Vòng 1 (model GLB thật): các hằng số dưới đây là nguồn duy nhất cho vị trí,
// hướng, scale và độ cao nhãn. Chưa có rig/animation/hội thoại/tour.
// ---------------------------------------------------------------------------

/** URL file GLB thật trong public. */
export const MASCOT_GLB_URL = '/mascot/mascot-tss-guide.glb';

/** URL avatar hộp thoại (Vòng 2 sẽ dùng). */
export const MASCOT_AVATAR_URL = '/mascot/mascot-tss-trang-2-phai-nen-trong-suot.png';

/**
 * Scale ngang AI agent mẫu (vòng nâng cấp sau Vòng 2 đóng sổ).
 * Đo hồi quy trong cảnh thật (color-verify/mascot-run-measure.json): agent mẫu
 * (Video Auto / Sales, model voxel scale 1,35) có đáy giày chạm sàn và đỉnh tóc
 * cao 3,689 m; mascot cũ ở scale 1,6 cao 1,601 m (thấp hơn agent ~57%).
 * Scale đều 3 trục để mascot cao 3,50 m: sai lệch dưới 0,1% so với agent mẫu,
 * không kéo giãn riêng trục Y nên đầu/thân không méo.
 * Model gốc cao 1,0004 đơn vị (y -0,0155..0,9896 theo bounds đo), 1,0004 * 3,50 = 3,5014 m.
 */
export const MASCOT_SCALE = 3.5;

/** Chiều cao thực tế toàn thân tới đỉnh tai dựng (m): 1,0004 * scale = ~3,50 m. */
export const MASCOT_HEIGHT = 1.0004 * MASCOT_SCALE;

/** Chiều cao agent mẫu đo trong cảnh: đỉnh tóc 3,689 m, đáy giày -0,21 m (ngưỡng sàn của model). */
export const MASCOT_AGENT_SAMPLE_HEIGHT = 3.689;

/** Độ cao tâm nhãn (m). */
export const MASCOT_LABEL_HEIGHT = MASCOT_HEIGHT + 0.72;

/** Hằng số Vòng 2. Chỉ thêm, không đổi thông số Vòng 1. */
export const MASCOT_BUBBLE_HEIGHT = MASCOT_HEIGHT + 1.55;
/** Vòng cuối: bong bóng nhỏ gọn (mặt phẳng 1,6 x 0,4 m, tỉ lệ 4:1 khớp canvas 1200x300). */
export const MASCOT_BUBBLE_PLANE_WIDTH = 3.0;
export const MASCOT_BUBBLE_PLANE_HEIGHT = 0.75;
/** Xa dần trong khoảng này và ẩn hẳn khi camera cách mascot >= 24 m (không hiện chữ bị cắt). */
export const MASCOT_BUBBLE_FADE_START = 16;
export const MASCOT_BUBBLE_HIDE_DISTANCE = 24;
export const MASCOT_TOUR_SEEN_KEY = 'clb_mascot_tour_seen';
export const MASCOT_CAMERA_MIN_DISTANCE = 7;
export const MASCOT_CAMERA_MAX_DISTANCE = 120;
export const MASCOT_FACE_PLAYER_SPEED = 3.2;
export const MASCOT_FACE_DEFAULT_SPEED = 1.6;
export const MASCOT_IDLE_BOB_AMPLITUDE = 0.015;
export const MASCOT_IDLE_BOB_SPEED = 1.4;
export const MASCOT_REDUCED_FACE_SPEED = 0.9;
export const MASCOT_REDUCED_IDLE_BOB_AMPLITUDE = 0;
export const MASCOT_WALK_SUBSCRIBE_INTERVAL_MS = 120;
export const MASCOT_DEFAULT_FACING = MASCOT_ROTATION_Y;

// ---------------------------------------------------------------------------
// Vòng nâng cấp sau Vòng 2: mascot chạy tuần tra giới thiệu thay vì đứng yên ở sảnh.
// Scale lớn hơn khiến thân mascot chiếm mặt bằng rộng hơn, nên collider theo thân
// mới nhưng vẫn gọn, không chắn cả hành lang sảnh/cafe.
// ---------------------------------------------------------------------------

/** Collider nửa bề ngang thân mascot ở scale mới 3,50 (m). Toàn bộ 1,24 x 1,24 m. */
export const MASCOT_COLLIDER_HALF = 0.62;

/** Tốc độ chạy tuần tra giữa các điểm (m/s). Nằm trong dải duyệt 1,6–2,2 m/s. */
export const MASCOT_PATROL_SPEED = 2.0;

/** Sau khi đóng thoại/tour, mascot chờ giây này rồi chạy tiếp từ vị trí hiện tại. */
export const MASCOT_RESUME_WAIT_SEC = 1.5;

/** Bong bóng giới thiệu ở điểm dừng mờ dần từ khoảng cách camera này (m). */
export const MASCOT_PATROL_BUBBLE_FADE_START = 26;

/** Ẩn hẳn bong bóng điểm dừng khi camera cách mascot >= giá trị này (m). */
export const MASCOT_PATROL_BUBBLE_HIDE_DISTANCE = 40;

/** Bù phần đáy model gốc nằm dưới tâm (local min -0,531) để chân chạm đúng mặt sàn. */
export const MASCOT_FLOOR_LIFT = 0.031 * MASCOT_SCALE;

export interface MascotWaypoint {
  id: string;
  x: number;
  z: number;
  /** Thời gian dừng giới thiệu (giây), phải ở dải 2–4 giây. */
  dwell: number;
  /** Bong bóng thoại ngắn 1 dòng tại điểm dừng. */
  bubble: string;
  /** Điểm khu vực đang giới thiệu (mascot quay mặt về đó khi dừng). */
  faceX: number;
  faceZ: number;
}

/**
 * Tuyến tuần tra khép kín, đi qua hành lang trống, tránh mọi collider tĩnh.
 * Chuỗi đi: sảnh → cửa cafe → thư giãn → phòng họp → 11 agent → pipeline → sảnh.
 *
 * Kiểm tra với movement.ts (bán kính mascot 0,62 m): mọi đoạn thẳng đều không cắt
 * collider nào của văn phòng; kiểm chứng cuối bằng đường đi trong cảnh 3D.
 */
export const MASCOT_WAYPOINTS: MascotWaypoint[] = [
  { id: 'lobby', x: 18, z: 11.2, dwell: 3, bubble: 'Chào mừng bạn đến văn phòng CLB!', faceX: 18, faceZ: 13 },
  { id: 'cafe-door', x: 20.4, z: 2.0, dwell: 3, bubble: 'Cafe giải trí ở phía này.', faceX: 26, faceZ: 2 },
  // Điểm chuyển hướng (dwell 0): đi vòng phía bắc sofa thư giãn để không cắt góc sofa.
  { id: 'lounge-approach', x: 15.5, z: 10.8, dwell: 0, bubble: '', faceX: 15.5, faceZ: 11 },
  { id: 'lounge', x: 12.6, z: 10.6, dwell: 3, bubble: 'Mệt thì ghé khu thư giãn nha.', faceX: 11.4, faceZ: 8.0 },
  // Hai điểm chuyển hướng qua hành lang z=10,6 phía trên bàn Giám đốc và ghế họp phía bắc.
  { id: 'west-hall', x: 6, z: 10.6, dwell: 0, bubble: '', faceX: 6, faceZ: 11 },
  { id: 'meeting-approach', x: -5.5, z: 10.6, dwell: 0, bubble: '', faceX: -5.5, faceZ: 11 },
  { id: 'meeting', x: -0.5, z: 6.8, dwell: 3, bubble: 'Phòng họp ở đây nè.', faceX: 0, faceZ: 10.4 },
  // Điểm chuyển hướng phía nam đội agent để không cắt góc bàn Content/Designer.
  { id: 'agents-approach', x: -4, z: 1.2, dwell: 0, bubble: '', faceX: -4, faceZ: 1 },
  { id: 'agents', x: -7.0, z: 0.5, dwell: 4, bubble: 'Đây là đội 11 AI agent của CLB.', faceX: -6.5, faceZ: 5.05 },
  { id: 'pipeline', x: 7.0, z: -3.0, dwell: 3, bubble: 'Nhiệm vụ được theo dõi ở pipeline này.', faceX: 6, faceZ: 3.1 },
  // Điểm chuyển hướng phía tây bàn Support để về sảnh không cắt góc bàn Support.
  { id: 'east-aisle', x: 12.2, z: 6.8, dwell: 0, bubble: '', faceX: 12, faceZ: 7 },
];
