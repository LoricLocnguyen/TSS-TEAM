import { create } from 'zustand';
import {
  CAFE_ITEM_HOLD_MS,
  CAFE_JUKEBOX,
  CAFE_JUKEBOX_RADIUS,
  CAFE_ORDER_POINT,
  CAFE_PHOTO_BOOTH,
  CAFE_SEATS,
  CafeItem,
  CafeItemType,
  CafePose,
  CafeSeat,
} from '@clb/shared';
import { emitAgentCommand, emitCafeItem, sendCafePose } from '../services/socketClient';
import { playerRuntime } from './localPlayerStore';
import { useOfficeStore } from './officeStore';
import { transientPositionStore } from './transientPositionStore';

/**
 * Tương tác giải trí trong phòng cafe (Phần 4).
 *
 * - Không có nhiệm vụ, không tiền tệ, không điểm số.
 * - Tư thế (ngồi ghế / ngồi sofa / cầm ly) đi qua đúng kênh `agent:command` MOVE của Phần 3,
 *   thêm hai trường `cafePose` + `cafeSeatId`; server phát lại trong `agent:update`.
 * - Trạng thái nhiệm vụ (status, currentAction) không bị ghi đè.
 */

/** Bán kính đứng gần để hiện gợi ý E (m). */
export const CAFE_INTERACT_RADIUS = 1.8;
/** Bán kính tìm ghế trống khác khi ghế gần nhất đã có người (m). */
export const CAFE_FREE_SEAT_RADIUS = 4;
/** Thời gian cầm ly cà phê sau khi gọi món (ms). */
export const CUP_HOLD_MS = 20000;
/**
 * Bán kính đứng trước quầy để gọi món (m).
 * Giữ ≤ 1,4 m để vị trí gửi lên luôn nằm trong sai số 1,5 m của điểm gọi món phía server.
 */
export const CAFE_ORDER_RADIUS = 1.4;

export interface CafePrompt {
  /** Khoá ngắn để React không re-render khi gợi ý không đổi. */
  key: string;
  text: string;
}

interface CafeState {
  /** Tư thế của nhân vật đang đăng nhập. null = đứng bình thường. Không còn 'cup': món cầm tay nằm ở item. */
  pose: CafePose | null;
  seatId: string | null;
  heldItem: CafeItem | null;
  itemUntil: number;
  /** Menu gọi món đang mở ở quầy (Phần 6.2). */
  menuOpen: boolean;
  /** Menu jukebox đang mở khi đứng gần máy (Phần 6.2). */
  jukeboxOpen: boolean;
  /** Góc chụp ảnh đang mở khi đứng trong vùng chụp (Phần 6.2). */
  photoOpen: boolean;
  prompt: CafePrompt | null;
  /** Thông báo ngắn dưới gợi ý (hết ghế, ghế có người...). */
  message: string | null;
  messageUntil: number;
  /** Toast "Phòng cafe" chỉ hiện một lần mỗi lần bước vào. */
  zoneToast: { text: string; until: number } | null;
  setProximity: (prompt: CafePrompt | null) => void;
  setMenuOpen: (open: boolean) => void;
  setJukeboxOpen: (open: boolean) => void;
  setPhotoOpen: (open: boolean) => void;
  closePopups: () => void;
  showMessage: (text: string) => void;
  showZoneToast: (text: string) => void;
  update: () => void;
  syncFromServer: () => void;
  interact: () => void;
  standUp: () => void;
  sitAt: (seat: CafeSeat) => void;
  chooseItem: (item: CafeItemType) => void;
  putDownItem: () => void;
  orderCoffee: () => void;
  reset: () => void;
}

function distance(a: { x: number; z: number }, b: { x: number; z: number }): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

function nearestSeat(pos: { x: number; z: number }, maxDist: number): CafeSeat | null {
  let best: CafeSeat | null = null;
  let bestDist = maxDist;
  for (const seat of CAFE_SEATS) {
    const d = distance(pos, seat);
    if (d <= bestDist) {
      best = seat;
      bestDist = d;
    }
  }
  return best;
}

/** Ghế đang có người ngồi (bỏ qua chính mình và người đã ngoại tuyến). */
function occupiedSeats(): Map<string, string> {
  const { agentsById, auth } = useOfficeStore.getState();
  const taken = new Map<string, string>();
  for (const agent of Object.values(agentsById)) {
    if (agent.id === auth?.agentId) continue;
    if (agent.status === 'OFFLINE') continue;
    if (agent.cafePose === 'sit' && agent.cafeSeatId) {
      taken.set(agent.cafeSeatId, agent.id);
    }
  }
  return taken;
}

function freeSeatNear(
  pos: { x: number; z: number },
  maxDist: number,
  taken: Map<string, string>,
): CafeSeat | null {
  let best: CafeSeat | null = null;
  let bestDist = maxDist;
  for (const seat of CAFE_SEATS) {
    if (taken.has(seat.id)) continue;
    const d = distance(pos, seat);
    if (d <= bestDist) {
      best = seat;
      bestDist = d;
    }
  }
  return best;
}

/** Đặt nhân vật vào đúng chỗ ghế (không trượt qua sàn). */
function snapToSeat(agentId: string, seat: CafeSeat): void {
  const tr = transientPositionStore.get(agentId);
  if (!tr) return;
  tr.current.x = seat.x;
  tr.current.y = 0;
  tr.current.z = seat.z;
  tr.current.rotationY = seat.rotationY;
  tr.target.x = seat.x;
  tr.target.y = 0;
  tr.target.z = seat.z;
  tr.target.rotationY = seat.rotationY;
  transientPositionStore.markManual(agentId, 9000);
  playerRuntime.x = seat.x;
  playerRuntime.y = 0;
  playerRuntime.z = seat.z;
  playerRuntime.heading = seat.rotationY;
}

/** Bỏ qua đồng bộ server trong khoảng này sau một thay đổi local (chờ gói tin về). */
let suppressSyncUntil = 0;

function markLocalChange(): void {
  suppressSyncUntil = Date.now() + 900;
}

export const useCafeStore = create<CafeState>((set, get) => ({
  pose: null,
  seatId: null,
  heldItem: null,
  itemUntil: 0,
  menuOpen: false,
  jukeboxOpen: false,
  photoOpen: false,
  prompt: null,
  message: null,
  messageUntil: 0,
  zoneToast: null,

  setProximity: (prompt) => {
    const current = get().prompt;
    if (current?.key === prompt?.key) return;
    if (!current && !prompt) return;
    set({ prompt });
  },

  setMenuOpen: (open) =>
    set(open ? { menuOpen: true, jukeboxOpen: false, photoOpen: false } : { menuOpen: false }),
  setJukeboxOpen: (open) =>
    set(open ? { jukeboxOpen: true, menuOpen: false, photoOpen: false } : { jukeboxOpen: false }),
  setPhotoOpen: (open) =>
    set(open ? { photoOpen: true, menuOpen: false, jukeboxOpen: false } : { photoOpen: false }),
  closePopups: () => set({ menuOpen: false, jukeboxOpen: false, photoOpen: false }),

  showMessage: (text) => set({ message: text, messageUntil: Date.now() + 2600 }),

  showZoneToast: (text) => set({ zoneToast: { text, until: Date.now() + 2600 } }),

  /**
   * Nhận lại tư thế từ server (F5 khi vẫn đang ngồi, hoặc người khác đổi trạng thái).
   * Không chạy ngay sau khi mình vừa bấm E để tránh giật ngược.
   */
  syncFromServer: () => {
    const auth = useOfficeStore.getState().auth;
    if (!auth || Date.now() < suppressSyncUntil) return;
    const mine = useOfficeStore.getState().agentsById[auth.agentId];

    const serverPoseRaw = mine?.cafePose ?? null;
    const serverPose: CafePose | null =
      serverPoseRaw === 'cup' ? null : serverPoseRaw;
    const serverItem = (mine?.cafeItem ?? null) as CafeItem | null;
    const state = get();
    const poseChanged = serverPose !== state.pose;
    const seatChanged = (mine?.cafeSeatId ?? null) !== state.seatId;
    const itemChanged = serverItem !== state.heldItem;
    if (!poseChanged && !seatChanged && !itemChanged) return;

    if (serverPose === 'sit' || serverPose === 'sofa') {
      const seat = mine?.cafeSeatId ? CAFE_SEATS.find((s) => s.id === mine.cafeSeatId) : null;
      if (seat) snapToSeat(auth.agentId, seat);
      set({
        pose: serverPose,
        seatId: mine?.cafeSeatId ?? null,
        heldItem: serverItem,
        itemUntil: serverItem ? state.itemUntil || Date.now() + CAFE_ITEM_HOLD_MS : 0,
      });
      return;
    }
    set({
      pose: serverPose,
      seatId: mine?.cafeSeatId ?? null,
      heldItem: serverItem,
      itemUntil: serverItem ? state.itemUntil || Date.now() + CAFE_ITEM_HOLD_MS : 0,
    });
  },

  /** Gọi mỗi frame: hết hạn món cầm tay + tính gợi ý E theo vị trí hiện tại. */
  update: () => {
    get().syncFromServer();

    const state = get();
    const now = Date.now();

    if (state.heldItem && state.itemUntil > 0 && now >= state.itemUntil) {
      get().putDownItem();
    }

    if (state.message && now >= state.messageUntil) set({ message: null });
    if (state.zoneToast && now >= state.zoneToast.until) set({ zoneToast: null });

    const auth = useOfficeStore.getState().auth;
    if (!auth) {
      if (get().prompt) set({ prompt: null });
      return;
    }

    const pos = { x: playerRuntime.x, z: playerRuntime.z };
    const nearCounter = distance(pos, CAFE_ORDER_POINT) <= CAFE_ORDER_RADIUS;
    const nearJukebox = distance(pos, CAFE_JUKEBOX) <= CAFE_JUKEBOX_RADIUS;
    const inPhoto =
      Math.abs(pos.x - CAFE_PHOTO_BOOTH.x) <= CAFE_PHOTO_BOOTH.width / 2 &&
      Math.abs(pos.z - CAFE_PHOTO_BOOTH.z) <= CAFE_PHOTO_BOOTH.depth / 2;

    // Đi xa khỏi quầy/máy/góc chụp thì đóng menu tương ứng.
    if (state.menuOpen && !nearCounter) set({ menuOpen: false });
    if (state.jukeboxOpen && !nearJukebox) set({ jukeboxOpen: false });
    if (state.photoOpen && !inPhoto) set({ photoOpen: false });

    if (state.pose === 'sit' || state.pose === 'sofa') {
      get().setProximity({ key: 'stand', text: 'E đứng dậy' });
      return;
    }

    if (nearCounter) {
      get().setProximity({
        key: state.menuOpen ? 'menu-close' : 'menu-open',
        text: state.menuOpen ? 'E đóng menu' : 'E gọi món',
      });
      return;
    }

    if (nearJukebox) {
      get().setProximity({
        key: state.jukeboxOpen ? 'jukebox-close' : 'jukebox-open',
        text: state.jukeboxOpen ? 'E đóng máy nhạc' : 'E chọn nhạc cafe',
      });
      return;
    }

    if (inPhoto) {
      get().setProximity({
        key: state.photoOpen ? 'photo-close' : 'photo-open',
        text: state.photoOpen ? 'E đóng góc chụp' : 'E vào góc chụp ảnh',
      });
      return;
    }

    const seat = nearestSeat(pos, CAFE_INTERACT_RADIUS);
    if (!seat) {
      get().setProximity(null);
      return;
    }

    const taken = occupiedSeats();
    if (taken.has(seat.id)) {
      const free = freeSeatNear(pos, CAFE_FREE_SEAT_RADIUS, taken);
      get().setProximity({
        key: free ? 'seat-taken-free' : 'seat-taken-full',
        text: free ? 'Ghế đã có người · E tìm ghế trống' : 'Ghế đã có người ngồi',
      });
      return;
    }

    get().setProximity({
      key: seat.kind === 'sofa' || seat.kind === 'armchair' ? 'sit-soft' : 'sit',
      text: 'E ngồi',
    });
  },

  interact: () => {
    const state = get();
    const auth = useOfficeStore.getState().auth;
    if (!auth) return;
    if (state.pose === 'sit' || state.pose === 'sofa') {
      state.standUp();
      return;
    }

    const pos = { x: playerRuntime.x, z: playerRuntime.z };

    if (distance(pos, CAFE_ORDER_POINT) <= CAFE_ORDER_RADIUS) {
      state.setMenuOpen(!state.menuOpen);
      return;
    }

    if (distance(pos, CAFE_JUKEBOX) <= CAFE_JUKEBOX_RADIUS) {
      state.setJukeboxOpen(!state.jukeboxOpen);
      return;
    }

    const inPhoto =
      Math.abs(pos.x - CAFE_PHOTO_BOOTH.x) <= CAFE_PHOTO_BOOTH.width / 2 &&
      Math.abs(pos.z - CAFE_PHOTO_BOOTH.z) <= CAFE_PHOTO_BOOTH.depth / 2;
    if (inPhoto) {
      state.setPhotoOpen(!state.photoOpen);
      return;
    }

    const seat = nearestSeat(pos, CAFE_INTERACT_RADIUS);
    if (!seat) {
      state.showMessage('Hãy đứng gần ghế, quầy, máy nhạc hoặc góc chụp rồi bấm E.');
      return;
    }

    const taken = occupiedSeats();
    if (!taken.has(seat.id)) {
      state.sitAt(seat);
      return;
    }

    const free = freeSeatNear(pos, CAFE_FREE_SEAT_RADIUS, taken);
    if (free) {
      state.sitAt(free);
      return;
    }
    state.showMessage('Ghế này đã có người ngồi và quanh đây không còn ghế trống.');
  },

  sitAt: (seat) => {
    const auth = useOfficeStore.getState().auth;
    if (!auth) return;
    snapToSeat(auth.agentId, seat);
    const pose: CafePose = seat.kind === 'sofa' || seat.kind === 'armchair' ? 'sofa' : 'sit';
    markLocalChange();
    set({ pose, seatId: seat.id });
    sendCafePose({ x: seat.x, y: 0, z: seat.z, rotationY: seat.rotationY }, pose, seat.id);
  },

  standUp: () => {
    const auth = useOfficeStore.getState().auth;
    if (!auth) return;
    const tr = transientPositionStore.get(auth.agentId);
    const position = tr
      ? { x: tr.current.x, y: 0, z: tr.current.z, rotationY: tr.current.rotationY }
      : { x: playerRuntime.x, y: 0, z: playerRuntime.z, rotationY: playerRuntime.heading };

    markLocalChange();
    set({ pose: null, seatId: null, prompt: null });
    sendCafePose(position, null, null);
  },

  chooseItem: (item) => {
    const auth = useOfficeStore.getState().auth;
    if (!auth) return;
    markLocalChange();
    set({ heldItem: item, itemUntil: Date.now() + CAFE_ITEM_HOLD_MS, menuOpen: false });
    void emitCafeItem(item);
    const labels: Record<CafeItemType, string> = {
      coffee: '☕ Cho mình một ly cà phê nhé!',
      milktea: '🧋 Cho mình một ly trà sữa nhé!',
      matcha: '🍵 Cho mình một ly matcha nhé!',
      orange: '🍊 Cho mình một ly nước cam nhé!',
      cake: '🍰 Cho mình một miếng bánh ngọt nhé!',
    };
    void emitAgentCommand({
      agentId: auth.agentId,
      type: 'ACTION',
      payload: { anim: 'Talking', text: labels[item] },
    });
  },

  putDownItem: () => {
    markLocalChange();
    set({ heldItem: null, itemUntil: 0 });
    void emitCafeItem(null);
  },

  orderCoffee: () => get().chooseItem('coffee'),

  reset: () =>
    set({
      pose: null,
      seatId: null,
      heldItem: null,
      itemUntil: 0,
      menuOpen: false,
      jukeboxOpen: false,
      photoOpen: false,
      prompt: null,
      message: null,
      zoneToast: null,
    }),
}));
