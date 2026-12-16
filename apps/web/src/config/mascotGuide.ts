/**
 * Kịch bản tour hướng dẫn của mascot Cáo TSS (Vòng 2).
 *
 * Dữ liệu thuần trong code/config: không gọi LLM ngoài, không gửi dữ liệu đi đâu.
 * Mỗi bước gắn một điểm camera: 'lobby' và 'pipeline' là góc riêng,
 * các điểm còn lại dùng preset camera có sẵn của văn phòng.
 */

export type MascotTourCamera = 'lobby' | 'desks' | 'pipeline' | 'meeting' | 'lounge' | 'cafe' | 'overview';

export interface MascotTourStep {
  id: string;
  title: string;
  text: string;
  bubble: string;
  camera: MascotTourCamera;
}

/** Góc riêng tại sảnh (tránh cột/panel, đã kiểm chứng ở Vòng 1). */
export const MASCOT_LOBBY_SHOT = {
  position: [19.8, 2.1, 14.6] as [number, number, number],
  target: [18, 0.9, 11.2] as [number, number, number],
};

/** Góc pipeline: cùng điểm bay với tour tự động cũ của văn phòng. */
export const MASCOT_PIPELINE_SHOT = {
  position: [12, 10, 12.5] as [number, number, number],
  target: [6, 2.4, 3.1] as [number, number, number],
};

/** Khóa localStorage: đã xem (hoặc bỏ qua) tour thì không tự mở lại. */
export const MASCOT_TOUR_SEEN_KEY = 'clb_mascot_tour_seen';

export function hasSeenMascotTour(): boolean {
  try {
    return window.localStorage.getItem(MASCOT_TOUR_SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

export function markMascotTourSeen(): void {
  try {
    window.localStorage.setItem(MASCOT_TOUR_SEEN_KEY, '1');
  } catch {
    // localStorage bị chặn: tour vẫn chạy, chỉ không nhớ được trạng thái.
  }
}

export const MASCOT_TOUR_STEPS: MascotTourStep[] = [
  {
    id: 'welcome',
    title: 'Chào mừng bạn!',
    text: 'Chào mừng bạn đến văn phòng CLB AI Agent. Mình là Cáo TSS, hướng dẫn viên của văn phòng. Mình đi cùng bạn một vòng ngắn nhé.',
    bubble: 'Chào bạn! Mình dẫn bạn dạo nhé.',
    camera: 'lobby',
  },
  {
    id: 'agents',
    title: '11 agent làm việc tại đây',
    text: 'Đây là khu bàn làm việc của 11 agent: Giám đốc, Marketing, Content, Video Auto, Editor, Designer, Posting, Sales, Support, Finance và Tech Lead. Mỗi agent có bàn và vai trò riêng.',
    bubble: 'Đây là khu 11 agent làm việc.',
    camera: 'desks',
  },
  {
    id: 'pipeline',
    title: 'Nhiệm vụ đi qua pipeline',
    text: 'Nhiệm vụ của CLB đi qua một pipeline: các agent bàn giao bước cho nhau theo thứ tự, từ lúc nhận nhiệm vụ tới khi hoàn thành. Bạn thấy các đường nối giữa các bàn khi bật hiển thị kết nối.',
    bubble: 'Nhiệm vụ bàn giao giữa các agent.',
    camera: 'pipeline',
  },
  {
    id: 'harness',
    title: 'Harness: AI đề xuất → kiểm chứng → người duyệt → áp dụng/hoàn tác',
    text: 'Mỗi việc agent làm đều đi qua Harness: AI đề xuất, hệ thống kiểm chứng, người có quyền duyệt, rồi mới áp dụng hoặc hoàn tác. Mọi lượt đều có nhật ký; trạng thái thật hiện trên đầu từng agent (rảnh, đang chạy, chờ duyệt, lỗi, bị chặn, hoàn thành gần đây).',
    bubble: 'Mọi việc đều có kiểm chứng, duyệt và nhật ký.',
    camera: 'desks',
  },
  {
    id: 'controls',
    title: 'Cách di chuyển trong văn phòng',
    text: 'Thành viên đăng nhập có nhân vật riêng: WASD để đi, Shift để chạy, E để tương tác, F để camera bám theo. Khách tham quan chỉ xem, không di chuyển được nhân vật.',
    bubble: 'WASD đi, Shift chạy, F bám theo.',
    camera: 'desks',
  },
  {
    id: 'meeting',
    title: 'Phòng họp',
    text: 'Đây là phòng họp ở giữa văn phòng, nơi cả đội họp và trao đổi. Bạn bấm vào nhân vật để xem chi tiết từng agent.',
    bubble: 'Đây là phòng họp của cả đội.',
    camera: 'meeting',
  },
  {
    id: 'lounge-cafe',
    title: 'Thư giãn và Phòng Cafe',
    text: 'Khu thư giãn có sofa để nghỉ. Cạnh đó là Phòng Cafe: nơi thư giãn, nghe nhạc và chụp ảnh lưu niệm với bạn bè trong văn phòng.',
    bubble: 'Nghỉ ngơi ở sofa hoặc Phòng Cafe nhé.',
    camera: 'cafe',
  },
  {
    id: 'roles',
    title: 'Khách và thành viên',
    text: 'Khách tham quan chỉ xem văn phòng và đọc hướng dẫn. Thành viên đăng nhập điều khiển nhân vật của chính mình. Giám đốc có thêm mục Quản trị.',
    bubble: 'Khách chỉ xem, thành viên mới tự đi.',
    camera: 'lounge',
  },
  {
    id: 'bye',
    title: 'Hết tour rồi!',
    text: 'Tour kết thúc tại đây. Khi cần, bạn bấm nút “Hướng dẫn” trên thanh đầu trang để mở lại tour, hoặc lại gần mình và bấm E để trò chuyện. Chúc bạn khám phá vui!',
    bubble: 'Hẹn gặp lại bạn ở sảnh nhé!',
    camera: 'overview',
  },
];
