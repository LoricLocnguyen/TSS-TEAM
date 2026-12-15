import { Vector3Position } from '@clb/shared';

export interface TransientTransform {
  current: { x: number; y: number; z: number; rotationY: number };
  target: { x: number; y: number; z: number; rotationY: number };
  walkingHintUntil: number;
  initialized: boolean;
}

/**
 * Layer 2 (Transient Store):
 * Lưu tọa độ nội suy & đích của 11 agent ngoài vòng đời render React.
 * useFrame đọc và ghi trực tiếp vào Map này để đạt ~60 FPS mà không re-render React tree.
 */
class TransientPositionStore {
  private readonly transforms = new Map<string, TransientTransform>();
  /** Thời điểm hết hạn điều khiển tay (WASD) của từng agent. */
  private readonly manualUntil = new Map<string, number>();

  /** Bật điều khiển tay: chặn mọi cập nhật vị trí từ server trong khoảng thời gian này. */
  markManual(agentId: string, durationMs = 9000): void {
    this.manualUntil.set(agentId, performance.now() + durationMs);
  }

  /** Trả quyền điều khiển cho server (dùng khi bấm nút di chuyển nhanh). */
  clearManual(agentId: string): void {
    this.manualUntil.delete(agentId);
  }

  isManual(agentId: string): boolean {
    const until = this.manualUntil.get(agentId);
    if (until === undefined) return false;
    if (performance.now() < until) return true;
    this.manualUntil.delete(agentId);
    return false;
  }

  seed(agentId: string, pos: Vector3Position): void {
    const existing = this.transforms.get(agentId);
    if (existing && this.isManual(agentId)) return;
    const normalized = {
      x: Number(pos.x) || 0,
      y: Number(pos.y) || 0,
      z: Number(pos.z) || 0,
      rotationY: pos.rotationY !== undefined ? Number(pos.rotationY) : Math.PI,
    };

    if (!existing || !existing.initialized) {
      this.transforms.set(agentId, {
        current: { ...normalized },
        target: { ...normalized },
        walkingHintUntil: 0,
        initialized: true,
      });
      return;
    }

    existing.target = { ...normalized };
  }

  setTarget(agentId: string, pos: Vector3Position): void {
    if (this.isManual(agentId)) return;

    const existing = this.transforms.get(agentId);
    const normalized = {
      x: Number(pos.x) || 0,
      y: Number(pos.y) || 0,
      z: Number(pos.z) || 0,
      rotationY: pos.rotationY !== undefined ? Number(pos.rotationY) : Math.PI,
    };

    if (!existing) {
      this.transforms.set(agentId, {
        current: { ...normalized },
        target: { ...normalized },
        walkingHintUntil: 0,
        initialized: true,
      });
      return;
    }

    existing.target = { ...normalized };
    existing.initialized = true;
  }

  markWalkingHint(agentId: string, durationMs = 2000): void {
    const existing = this.transforms.get(agentId);
    if (existing) {
      existing.walkingHintUntil = performance.now() + durationMs;
    }
  }

  get(agentId: string): TransientTransform | undefined {
    return this.transforms.get(agentId);
  }

  getCurrentOrFallback(agentId: string, fallback: Vector3Position): Vector3Position {
    const existing = this.transforms.get(agentId);
    if (!existing) return fallback;
    return { ...existing.current };
  }
}

export const transientPositionStore = new TransientPositionStore();
