import { create } from 'zustand';
import {
  MASCOT_COLLIDER_HALF,
  MASCOT_INTERACT_RADIUS,
  MASCOT_POSITION,
} from '../config/mascot';
import { playerRuntime } from './localPlayerStore';
import { useOfficeStore } from './officeStore';

/**
 * Trạng thái hội thoại mascot (mặt tiền thuần túy, không đi qua server).
 *
 * - `nearPlayer`: nhân vật của người đang xem có đứng trong bán kính trò chuyện hay không.
 *   Guest không có nhân vật tự điều khiển nên luôn false; guest trò chuyện bằng cách
 *   bấm trực tiếp vào mascot trong cảnh 3D.
 * - `greeted`: đã vẫy chào trong lần lại gần này hay chưa (tránh spam chào).
 * - `dialogOpen`/`stepIndex`/`faqId`: hộp thoại hướng dẫn đang mở ở bước nào.
 * - `mode`: 'dialog' = chỉ nói chuyện đứng yên; 'tour' = đang bước qua các điểm dẫn đường.
 * - `bubble`: câu ngắn hiện trên đầu mascot (đồng bộ với bước đang nói) hoặc null.
 */

export type MascotMode = 'dialog' | 'tour';
export type MascotMood = 'wave' | 'talk' | 'happy';

interface MascotState {
  nearPlayer: boolean;
  greeted: boolean;
  dialogOpen: boolean;
  mode: MascotMode;
  stepIndex: number;
  faqId: string | null;
  tourIndex: number;
  bubble: string | null;
  mood: MascotMood | null;
  setNearPlayer: (near: boolean) => void;
  openDialog: () => void;
  closeDialog: () => void;
  setStepIndex: (index: number) => void;
  setFaqId: (id: string | null) => void;
  startTour: () => void;
  setTourIndex: (index: number) => void;
  setBubble: (text: string | null) => void;
  setMood: (mood: MascotMood | null) => void;
  /** Gọi mỗi ~120 ms từ cảnh 3D: tính khoảng cách người chơi tới mascot. */
  updateProximity: () => void;
  /** Mở thoại đứng yên (không tour): dùng khi bấm lại gần mở hộp thoại lần đầu. */
  openQuickDialog: () => void;
  /** Bắt đầu tour có camera: dùng bởi nút Hướng dẫn / nút Xem tour trong hộp thoại. */
  startGuidedTour: () => void;
  /** Đóng mọi thoại/tour và xóa bong bóng. */
  dismiss: () => void;
}

export const useMascotStore = create<MascotState>((set, get) => ({
  nearPlayer: false,
  greeted: false,
  dialogOpen: false,
  mode: 'dialog',
  stepIndex: 0,
  faqId: null,
  tourIndex: 0,
  bubble: null,
  mood: null,

  setNearPlayer: (near) => {
    const state = get();
    if (state.nearPlayer === near) return;
    if (near) {
      set({ nearPlayer: true });
    } else {
      // Rời xa: về idle và quên lần chào này.
      // Vòng cuối: không tự đóng thoại khi đi xa. Người chơi vẫn đóng bằng
      // Esc / nút Đóng / bấm ra ngoài. Bấm mascot không bị thoát ra xa chụp hụt.
      set({
        nearPlayer: false,
        greeted: false,
        ...(state.dialogOpen && state.mode === 'dialog'
          ? {}
          : state.dialogOpen
            ? { dialogOpen: false, bubble: null, mood: null, faqId: null, mode: 'dialog' as const, tourIndex: 0 }
            : {}),
      });
    }
  },

  openDialog: () =>
    set({
      dialogOpen: true,
      mode: 'dialog',
      stepIndex: 0,
      faqId: null,
      tourIndex: 0,
      mood: 'talk',
    }),

  openQuickDialog: () =>
    set({
      dialogOpen: true,
      mode: 'dialog',
      stepIndex: 0,
      faqId: null,
      tourIndex: 0,
      mood: 'talk',
    }),

  startGuidedTour: () =>
    set({
      dialogOpen: true,
      mode: 'tour',
      tourIndex: 0,
      faqId: null,
      mood: 'talk',
    }),

  dismiss: () =>
    set({ dialogOpen: false, bubble: null, mood: null, faqId: null, mode: 'dialog', tourIndex: 0 }),

  closeDialog: () =>
    set({ dialogOpen: false, bubble: null, mood: null, faqId: null, mode: 'dialog', tourIndex: 0 }),

  setStepIndex: (index) => set({ stepIndex: index, mode: 'dialog', faqId: null }),
  setFaqId: (id) => set({ faqId: id }),
  startTour: () => set({ mode: 'tour', dialogOpen: true, faqId: null }),
  setTourIndex: (index) => set({ tourIndex: index, mode: 'tour', dialogOpen: true }),
  setBubble: (text) => set({ bubble: text }),
  setMood: (mood) => set({ mood }),

  updateProximity: () => {
    const auth = useOfficeStore.getState().auth;
    if (!auth) {
      // Guest không có nhân vật tự lái: gần như không bao giờ tự hiện gợi ý E.
      if (get().nearPlayer) get().setNearPlayer(false);
      return;
    }
    // Mascot tuần tra: đo tới vị trí mascot hiện tại, không đo tới điểm sảnh gốc.
    const dx = playerRuntime.x - mascotRuntimePose.x;
    const dz = playerRuntime.z - mascotRuntimePose.z;
    get().setNearPlayer(Math.hypot(dx, dz) <= MASCOT_INTERACT_RADIUS);
  },
}));

/** Bấm E khi đứng gần mascot: mở thoại nếu đang đóng, đóng nếu đang mở. */
export function toggleMascotDialog(): boolean {
  const state = useMascotStore.getState();
  if (state.dialogOpen) {
    state.closeDialog();
  } else if (state.nearPlayer) {
    state.openDialog();
  } else {
    return false;
  }
  return true;
}

/**
 * Vị trí mascot hiện tại (m), ghi mỗi frame bởi MascotCharacter.
 * Dùng cho gợi ý E, collider WASD động và kiểm chứng. Không ghi database.
 */
export const mascotRuntimePose = {
  x: MASCOT_POSITION[0],
  z: MASCOT_POSITION[2],
  yaw: 0.65,
  moving: false,
  waypointIndex: 0,
  bubble: null as string | null,
  /** Đang dừng vì thoại/tour mở hoặc reduced-motion. */
  paused: false,
  half: MASCOT_COLLIDER_HALF,
};
