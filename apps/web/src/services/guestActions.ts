import { ReactionType } from '@clb/shared';
import { useOfficeStore } from '../stores/officeStore';
import { transientPositionStore } from '../stores/transientPositionStore';
import { fetchGuestComments, fetchGuestReactionSummary } from './api';
import { emitGuestReaction } from './socketClient';

let noticeTimer: ReturnType<typeof setTimeout> | null = null;
let lastNoticeAt = 0;

export function showReactionNotice(message: string, durationMs = 2400): void {
  lastNoticeAt = Date.now();
  useOfficeStore.getState().setReactionNotice(message);
  if (noticeTimer) clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => {
    useOfficeStore.getState().setReactionNotice(null);
    noticeTimer = null;
  }, durationMs);
}

export async function triggerGuestReaction(
  reactionType: ReactionType,
  targetAgentId?: string | null,
): Promise<{ ok: boolean; error?: string }> {
  const state = useOfficeStore.getState();
  const resolvedTargetId = targetAgentId ?? state.selectedAgentId;
  const targetAgent = resolvedTargetId ? state.agentsById[resolvedTargetId] : undefined;
  const pos = targetAgent
    ? transientPositionStore.getCurrentOrFallback(targetAgent.id, targetAgent.position)
    : { x: 0, y: 0, z: 0 };

  const res = await emitGuestReaction(reactionType, resolvedTargetId, pos);
  if (!res.ok) {
    if (res.error === 'RATE_LIMITED') {
      showReactionNotice('⏳ Bạn thả icon quá nhanh (tối đa 2 lần/giây) — vui lòng đợi chút nhé!');
    } else {
      showReactionNotice(`⚠️ Không thể thả icon (${res.error || 'lỗi kết nối'})`);
    }
  } else if (Date.now() - lastNoticeAt > 1000) {
    state.setReactionNotice(null);
  }
  return res;
}

/**
 * Nạp tổng icon & bình luận khách gần nhất từ DB, tránh đếm trùng với sự kiện realtime đang tới.
 */
export async function syncGuestHistory(attempt = 0): Promise<void> {
  const store = useOfficeStore.getState();
  const seq = store.beginGuestHistorySync();
  try {
    const [summary, comments] = await Promise.all([
      fetchGuestReactionSummary(),
      fetchGuestComments(50),
    ]);
    const clean = useOfficeStore
      .getState()
      .applyGuestHistorySnapshot(seq, summary.byAgentId || {}, comments || []);
    if (!clean && attempt < 2) {
      setTimeout(() => {
        void syncGuestHistory(attempt + 1);
      }, 90);
    }
  } catch {
    if (useOfficeStore.getState().guestHistorySyncSeq === seq) {
      useOfficeStore.setState({ guestHistorySyncInFlight: false });
    }
  }
}
