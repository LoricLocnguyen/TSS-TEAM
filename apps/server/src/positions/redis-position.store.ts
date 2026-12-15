import { Inject, Injectable } from '@nestjs/common';
import { AGENT_ROLE_BY_KEY, AgentRole, Vector3Position } from '@clb/shared';
import { IPositionStore, POSITION_STORE } from './position.store';
import { RedisClientType } from 'redis';
import { REDIS_CLIENT } from '../redis/redis.module';

const POSITION_PREFIX = 'clb:agent:position:';
const POSITION_TTL = 86400 * 7; // 7 days

@Injectable()
export class RedisPositionStore implements IPositionStore {
  constructor(
    @Inject(REDIS_CLIENT) private readonly redis: RedisClientType,
  ) {}

  async get(agentId: string): Promise<Vector3Position | undefined> {
    const data = await this.redis.get(`${POSITION_PREFIX}${agentId}`);
    if (!data) return undefined;
    try {
      return JSON.parse(data);
    } catch {
      return undefined;
    }
  }

  async set(agentId: string, pos: Vector3Position): Promise<Vector3Position> {
    const normalized: Vector3Position = {
      x: Number(pos.x) || 0,
      y: Number(pos.y) || 0,
      z: Number(pos.z) || 0,
      ...(pos.rotationY !== undefined ? { rotationY: Number(pos.rotationY) || 0 } : {}),
    };
    await this.redis.set(`${POSITION_PREFIX}${agentId}`, JSON.stringify(normalized), {
      EX: POSITION_TTL,
    });
    return { ...normalized };
  }

  async ensureDefault(agentId: string, role: AgentRole): Promise<Vector3Position> {
    const existing = await this.get(agentId);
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
    const keys = await this.redis.keys(`${POSITION_PREFIX}*`);
    const result: Record<string, Vector3Position> = {};

    if (keys.length === 0) return result;

    const values = await this.redis.mGet(keys);
    for (let i = 0; i < keys.length; i++) {
      const agentId = keys[i].replace(POSITION_PREFIX, '');
      const data = values[i];
      if (data) {
        try {
          result[agentId] = JSON.parse(data);
        } catch {
          // skip invalid
        }
      }
    }
    return result;
  }
}