import { useEffect } from 'react';
import { useCafeStore } from '../stores/cafeStore';
import { useOfficeStore } from '../stores/officeStore';
import {
  KEY_TO_DIRECTION,
  clearMoveInput,
  moveInput,
  useLocalPlayerStore,
} from '../stores/localPlayerStore';
import { toggleMascotDialog, useMascotStore } from '../stores/mascotStore';


/** Ô nhập liệu / vùng soạn thảo: WASD chỉ gõ chữ, không di chuyển nhân vật. */
const TYPING_SELECTOR =
  'input, textarea, select, [contenteditable="true"], [contenteditable=""], [role="textbox"], form, [role="dialog"], [aria-modal="true"]';

function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || typeof el.closest !== 'function') return false;
  const tag = el.tagName ? el.tagName.toLowerCase() : '';
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
  if (el.isContentEditable) return true;
  return Boolean(el.closest(TYPING_SELECTOR));
}

/**
 * Lắng nghe WASD / Shift / F ở cấp window.
 * Guest mode (chưa đăng nhập) không gắn listener -> WASD không làm gì.
 */
export function useMovementInput(): void {
  const authed = useOfficeStore((s) => Boolean(s.auth));
  const connectionStatus = useOfficeStore((s) => s.connectionStatus);

  // Mất kết nối: nhả phím và bỏ tư thế cafe để nhân vật không tự chạy tiếp.
  useEffect(() => {
    if (connectionStatus === 'disconnected') {
      clearMoveInput();
      useCafeStore.getState().reset();
    }
  }, [connectionStatus]);

  useEffect(() => {
    if (!authed) {
      clearMoveInput();
      return;
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      if (isTypingTarget(e.target)) return;

      // Vòng 2 mascot: hộp thoại đang mở -> WASD không di chuyển nhân vật.
      // E đóng/mở thoại khi đứng gần, Esc đóng thoại (dialog tự xử lý qua listener riêng).
      const mascot = useMascotStore.getState();
      if (mascot.dialogOpen) {
        if (e.code === 'KeyE' && !e.repeat) {
          e.preventDefault();
          mascot.closeDialog();
        }
        if (['KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(e.code)) {
          e.preventDefault();
          clearMoveInput();
        }
        return;
      }

      // Phần 6.2: Esc đóng menu cafe đang mở.
      if (e.code === 'Escape') {
        useCafeStore.getState().closePopups();
        return;
      }

      // Phần 6.1: Q mở/đóng vòng emote. Bỏ qua khi đang gõ chữ (đã lọc ở trên).
      if (e.code === 'KeyQ') {
        if (!e.repeat) {
          e.preventDefault();
          const store = useOfficeStore.getState();
          store.setEmoteWheelOpen(!store.emoteWheelOpen);
        }
        return;
      }

      if (e.code === 'KeyF') {
        if (!e.repeat) useLocalPlayerStore.getState().toggleFollow();
        return;
      }

      // Phần 4: E ngồi / đứng dậy / gọi cà phê. Gần mascot thì E trò chuyện trước.
      if (e.code === 'KeyE') {
        if (!e.repeat) {
          e.preventDefault();
          const m = useMascotStore.getState();
          if (m.nearPlayer) toggleMascotDialog();
          else useCafeStore.getState().interact();
        }
        return;
      }

      const dir = KEY_TO_DIRECTION[e.code];
      if (dir) {
        e.preventDefault();
        moveInput.keys.add(dir);
        return;
      }

      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        moveInput.run = true;
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const dir = KEY_TO_DIRECTION[e.code];
      if (dir) {
        moveInput.keys.delete(dir);
        return;
      }
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        moveInput.run = false;
      }
    };

    // Mất focus / chuyển tab: xả toàn bộ phím để nhân vật không tự chạy tiếp.
    const handleBlur = () => clearMoveInput();
    const handleVisibility = () => {
      if (document.hidden) clearMoveInput();
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
      document.removeEventListener('visibilitychange', handleVisibility);
      clearMoveInput();
    };
  }, [authed]);
}
