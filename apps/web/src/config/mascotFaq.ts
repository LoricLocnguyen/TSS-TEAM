/**
 * FAQ sẵn của mascot Cáo TSS (Vòng 2).
 *
 * Tách dữ liệu riêng tại đây để sau này thay bằng AI chat thật mà không sửa UI.
 * Câu trả lời phân biệt khách tham quan (guest), thành viên thường và Giám đốc
 * khi nội dung liên quan tới quyền. Không bịa tính năng chưa có.
 */

export type MascotRole = 'guest' | 'member' | 'director';

export interface MascotFaq {
  id: string;
  question: string;
  answer: string;
}

const ANSWER_MOVE: Record<MascotRole, string> = {
  guest: 'Bạn đang xem ở chế độ khách nên chưa di chuyển được nhân vật. Muốn tự đi dạo, hãy đăng nhập bằng mã thành viên (nút Đăng nhập ở góc phải trên). Khi đã vào, dùng WASD để đi, Shift để chạy nhanh, E để tương tác và F để camera bám theo nhân vật.',
  member: 'Dùng WASD để di chuyển nhân vật của bạn, giữ Shift để chạy nhanh, bấm E để tương tác (ví dụ trò chuyện với mình ở sảnh, ngồi ghế ở Phòng Cafe), và F để bật/tắt camera bám theo nhân vật.',
  director: 'Dùng WASD để di chuyển nhân vật của bạn, giữ Shift để chạy nhanh, bấm E để tương tác, và F để bật/tắt camera bám theo nhân vật. Quyền Quản trị của Giám đốc nằm ở panel thành viên bên phải.',
};

const ANSWER_AGENTS: Record<MascotRole, string> = {
  guest: 'Văn phòng có 11 agent: Giám đốc, Marketing, Content, Video Auto, Editor, Designer, Posting, Sales, Support, Finance và Tech Lead. Bấm vào một nhân vật trong cảnh để xem vai trò và trạng thái của bạn đó.',
  member: 'Văn phòng có 11 agent: Giám đốc, Marketing, Content, Video Auto, Editor, Designer, Posting, Sales, Support, Finance và Tech Lead. Mỗi agent có bàn làm việc riêng; bạn chỉ điều khiển nhân vật của chính mình.',
  director: 'Văn phòng có 11 agent: Giám đốc, Marketing, Content, Video Auto, Editor, Designer, Posting, Sales, Support, Finance và Tech Lead. Là Giám đốc, bạn quản lý cả đội qua mục Quản trị ở panel bên phải.',
};

const ANSWER_PIPELINE: Record<MascotRole, string> = {
  guest: 'Pipeline là cách nhiệm vụ của CLB được chia bước và bàn giao qua các agent theo thứ tự. Ở chế độ khách bạn xem được tổng quan văn phòng; chi tiết nhiệm vụ chỉ dành cho thành viên đã đăng nhập.',
  member: 'Pipeline là quy trình nhiệm vụ: một nhiệm vụ được chia thành các bước, mỗi bước do một agent phụ trách rồi bàn giao cho agent tiếp theo. Bạn theo dõi bước của mình và toàn bộ tiến trình trong panel thành viên.',
  director: 'Pipeline là quy trình nhiệm vụ của CLB: nhiệm vụ được chia bước cho từng agent rồi bàn giao theo thứ tự tới khi hoàn thành. Bạn giám sát toàn bộ tiến trình và dùng mục Quản trị để điều phối khi cần.',
};

const ANSWER_CAFE: Record<MascotRole, string> = {
  guest: 'Phòng Cafe ở phía đông văn phòng là nơi thư giãn trong CLB: ngồi trò chuyện, nghe nhạc chung và chụp ảnh lưu niệm. Bạn xem được không gian này ngay cả ở chế độ khách.',
  member: 'Phòng Cafe ở phía đông văn phòng là nơi thư giãn: bạn tới quầy gọi món, ngồi vào ghế/sofa, chọn nhạc cafe và chụp ảnh lưu niệm. Dùng phím E khi đứng cạnh ghế để ngồi xuống.',
  director: 'Phòng Cafe ở phía đông văn phòng là nơi thư giãn của cả đội: gọi món ở quầy, ngồi ghế/sofa, chọn nhạc cafe và chụp ảnh lưu niệm. Đi tới ghế rồi bấm E để ngồi xuống.',
};

const ANSWER_GUEST: Record<MascotRole, string> = {
  guest: 'Ở chế độ khách, bạn xem được toàn bộ văn phòng 3D, mở hướng dẫn này, xem tour và FAQ, đồng thời bấm vào nhân vật để xem thông tin. Bạn không di chuyển được nhân vật nào; muốn tự đi lại hãy đăng nhập bằng mã thành viên.',
  member: 'Bạn đã đăng nhập nên điều khiển được nhân vật của chính mình bằng WASD, tương tác bằng phím E và nhận các bước nhiệm vụ trong panel thành viên. Bạn không điều khiển được nhân vật của agent khác.',
  director: 'Bạn đang đăng nhập với quyền Giám đốc: ngoài việc điều khiển nhân vật của mình, bạn có thêm mục Quản trị trong panel thành viên. Khách tham quan chỉ xem, không có quyền quản trị.',
};

const ANSWER_HARNESS: Record<MascotRole, string> = {
  guest: 'Mỗi việc của agent đi qua Harness: AI đề xuất → kiểm chứng → người duyệt → áp dụng hoặc hoàn tác, và mọi lượt đều có nhật ký. Khách chỉ thấy trạng thái ngắn trên đầu agent (đang chạy, chờ duyệt, lỗi, bị chặn, hoàn thành gần đây), không thấy nội dung công việc hay chi phí.',
  member: 'Harness là quy trình làm việc có kiểm soát: AI đề xuất → kiểm chứng → người duyệt → áp dụng hoặc hoàn tác, mọi lượt có nhật ký. Trong tab 🧠 Harness bạn xem run và đề xuất của chính mình; thành viên Content chỉ duyệt được nội dung rủi ro thấp/trung bình khi Giám đốc đã bật quyền duyệt nội dung.',
  director: 'Harness là quy trình có kiểm soát: AI đề xuất → kiểm chứng → người duyệt → áp dụng hoặc hoàn tác, mọi lượt có nhật ký. Trong Quản trị → Harness bạn xem tổng quan, hàng đợi duyệt, run/trace, registry, ngân sách, bộ nhớ dự án và audit log; mọi thao tác nguy hiểm đều có xác nhận.',
};

const ANSWER_LOGIN: Record<MascotRole, string> = {
  guest: 'Bấm nút “Đăng nhập” ở góc phải trên thanh đầu trang. Đăng nhập bằng Telegram, hoặc nhập mã thành viên do CLB cấp. Chưa có mã thì cứ xem ở chế độ khách nhé.',
  member: 'Bạn đã đăng nhập rồi. Nếu cần vào lại bằng thiết bị khác, dùng nút Đăng nhập ở góc phải trên với Telegram hoặc mã thành viên do CLB cấp.',
  director: 'Bạn đã đăng nhập với quyền Giám đốc. Khi cần vào lại, dùng nút Đăng nhập ở góc phải trên với Telegram hoặc mã Giám đốc do CLB cấp.',
};

export const MASCOT_FAQS: MascotFaq[] = [
  { id: 'move', question: 'Cách di chuyển', answer: ANSWER_MOVE.guest },
  { id: 'agents', question: '11 agent là ai', answer: ANSWER_AGENTS.guest },
  { id: 'pipeline', question: 'Pipeline là gì', answer: ANSWER_PIPELINE.guest },
  { id: 'cafe', question: 'Phòng Cafe để làm gì', answer: ANSWER_CAFE.guest },
  { id: 'guest', question: 'Guest làm được gì', answer: ANSWER_GUEST.guest },
  { id: 'login', question: 'Đăng nhập ở đâu', answer: ANSWER_LOGIN.guest },
  { id: 'harness', question: 'Harness làm việc thế nào', answer: ANSWER_HARNESS.guest },
];

/** Trả lời theo quyền hiện tại (guest / thành viên thường / Giám đốc). */
export function mascotFaqAnswer(id: string, role: MascotRole): string {
  switch (id) {
    case 'move':
      return ANSWER_MOVE[role];
    case 'agents':
      return ANSWER_AGENTS[role];
    case 'pipeline':
      return ANSWER_PIPELINE[role];
    case 'cafe':
      return ANSWER_CAFE[role];
    case 'guest':
      return ANSWER_GUEST[role];
    case 'login':
      return ANSWER_LOGIN[role];
    case 'harness':
      return ANSWER_HARNESS[role];
    default:
      return 'Mình chưa có câu trả lời cho câu hỏi này. Bạn thử hỏi một trong các nút bên dưới nhé.';
  }
}
