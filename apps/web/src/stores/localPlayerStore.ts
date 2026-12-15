import { create } from 'zustand';

/**
 * Trạng thái điều khiển nhân vật cục bộ (Phần 2).
 *
 * - `moveInput` giữ phím đang giữ ở biến thường (ngoài React) để useFrame đọc mỗi frame
 *   mà không re-render cây React.
 * - `playerRuntime` là vị trí/hướng hiện tại của nhân vật local, CameraRig đọc để bám.
 * - Zustand chỉ giữ phần cần đổi giao diện (bật/tắt theo nhân vật, ẩn gợi ý).
 */

export type MoveKey = 'forward' | 'backward' | 'left' | 'right';

export const KEY_TO_DIRECTION: Record<string, MoveKey> = {
  KeyW: 'forward',
  KeyS: 'backward',
  KeyA: 'left',
  KeyD: 'right',
};

export const moveInput = {
  keys: new Set<MoveKey>(),
  run: false,
};

export function clearMoveInput(): void {
  moveInput.keys.clear();
  moveInput.run = false;
}

export interface PlayerRuntime {
  agentId: string | null;
  x: number;
  y: number;
  z: number;
  heading: number;
  moving: boolean;
}

export const playerRuntime: PlayerRuntime = {
  agentId: null,
  x: 0,
  y: 0,
  z: 0,
  heading: Math.PI,
  moving: false,
};

interface LocalPlayerState {
  /** Camera bám theo nhân vật (phím F hoặc nút trên gợi ý). */
  followMode: boolean;
  /** Thành viên đã bấm ẩn gợi ý phím tắt. */
  hintDismissed: boolean;
  setFollowMode: (on: boolean) => void;
  toggleFollow: () => void;
  dismissHint: () => void;
  showHint: () => void;
}

export const useLocalPlayerStore = create<LocalPlayerState>((set) => ({
  followMode: false,
  hintDismissed: false,
  setFollowMode: (followMode) => set({ followMode }),
  toggleFollow: () => set((s) => ({ followMode: !s.followMode })),
  dismissHint: () => set({ hintDismissed: true }),
  showHint: () => set({ hintDismissed: false }),
}));
