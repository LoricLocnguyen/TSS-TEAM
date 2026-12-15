import { Injectable } from '@nestjs/common';
import { AGENT_ROLE_BY_KEY, AgentRole, Vector3Position } from '@clb/shared';

export const POSITION_STORE = Symbol('POSITION_STORE');

/**
 * Abstraction for agent coordinates so Pha 2 can replace the in-memory Map
 * with Redis without changing gateway or service callers.
 */
export interface IPositionStore {
  get(agentId: string): Promise<Vector3Position | undefined>;
  set(agentId: string, pos: Vector3Position): Promise<Vector3Position>;
  ensureDefault(agentId: string, role: AgentRole): Promise<Vector3Position>;
  resetToDesk(agentId: string, role: AgentRole): Promise<Vector3Position>;
  getAll(): Promise<Record<string, Vector3Position>>;
}

@Injectable()
export class InMemoryPositionStore implements IPositionStore {
  private readonly positions = new Map<string, Vector3Position>();

  async get(agentId: string): Promise<Vector3Position | undefined> {
    const pos = this.positions.get(agentId);
    return pos ? { ...pos } : undefined;
  }

  async set(agentId: string, pos: Vector3Position): Promise<Vector3Position> {
    const normalized: Vector3Position = {
      x: Number(pos.x) || 0,
      y: Number(pos.y) || 0,
      z: Number(pos.z) || 0,
      ...(pos.rotationY !== undefined ? { rotationY: Number(pos.rotationY) || 0 } : {}),
    };
    this.positions.set(agentId, normalized);
    return { ...normalized };
  }

  async ensureDefault(agentId: string, role: AgentRole): Promise<Vector3Position> {
    const existing = this.positions.get(agentId);
    if (existing) {
      return { ...existing };
    }
    return this.resetToDesk(agentId, role);
  }

  async resetToDesk(agentId: string, role: AgentRole): Promise<Vector3Position> {
    const meta = AGENT_ROLE_BY_KEY[role];
    const desk = meta ? meta.deskPosition : { x: 0, y: 0, z: 0, rotationY: Math.PI };
    return this.set(agentId, desk);
  }

  async getAll(): Promise<Record<string, Vector3Position>> {
    const result: Record<string, Vector3Position> = {};
    for (const [id, pos] of this.positions.entries()) {
      result[id] = { ...pos };
    }
    return result;
  }
}
