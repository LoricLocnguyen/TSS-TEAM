import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import * as crypto from 'crypto';
import * as jwt from 'jsonwebtoken';
import { AgentRole } from '@clb/shared';
import { PrismaService } from '../prisma/prisma.service';
import { resolveJwtSecret } from '../common/jwt-config';

export interface MemberTokenPayload {
  sub: string;
  role: AgentRole;
  kind: 'member';
}

export interface TelegramAuthData {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
  auth_date: number;
  hash: string;
}

@Injectable()
export class AuthService {
  private readonly jwtSecret: string;

  constructor(private readonly prisma: PrismaService) {
    // Fail-fast ở production nếu JWT_SECRET thiếu/yếu; dev chỉ cảnh báo.
    this.jwtSecret = resolveJwtSecret(process.env);
  }

  private getJwtSecret(): string {
    return this.jwtSecret;
  }

  private getTelegramBotToken(): string {
    return process.env.TELEGRAM_BOT_TOKEN || '';
  }

  async webLogin(memberCode: string) {
    const cleanCode = (memberCode || '').trim();
    if (!cleanCode) {
      throw new BadRequestException('memberCode là bắt buộc');
    }

    const record = await this.prisma.memberCode.findUnique({
      where: { code: cleanCode },
      include: { agent: true },
    });

    if (!record || !record.agent) {
      throw new UnauthorizedException('Mã thành viên không hợp lệ');
    }

    const payload: MemberTokenPayload = {
      sub: record.agent.id,
      role: record.agent.role as unknown as AgentRole,
      kind: 'member',
    };

    const token = jwt.sign(payload, this.getJwtSecret(), { expiresIn: '7d' });

    return {
      token,
      agentId: record.agent.id,
      agent: {
        id: record.agent.id,
        role: record.agent.role,
        realUserName: record.agent.realUserName,
        deskIndex: record.agent.deskIndex,
        avatarModel: record.agent.avatarModel,
        status: record.agent.status,
      },
    };
  }

  /**
   * Verify Telegram Login Widget auth data
   * See: https://core.telegram.org/widgets/login
   */
  verifyTelegramAuth(authData: TelegramAuthData): boolean {
    const botToken = this.getTelegramBotToken();
    if (!botToken) {
      console.warn('[Auth] TELEGRAM_BOT_TOKEN not configured, skipping Telegram auth verification');
      return false;
    }

    // Check auth_date is not too old (24 hours)
    const now = Math.floor(Date.now() / 1000);
    if (now - authData.auth_date > 86400) {
      return false;
    }

    // Prepare data-check-string
    const { hash, ...data } = authData;
    const dataCheckString = Object.keys(data)
      .sort()
      .map((key) => `${key}=${data[key as keyof typeof data]}`)
      .join('\n');

    // Calculate secret key = HMAC-SHA256(bot_token, "WebAppData")
    const secretKey = crypto
      .createHmac('sha256', 'WebAppData')
      .update(botToken)
      .digest();

    // Calculate hash = HMAC-SHA256(secret_key, data_check_string)
    const calculatedHash = crypto
      .createHmac('sha256', secretKey)
      .update(dataCheckString)
      .digest('hex');

    return calculatedHash === hash;
  }

  /**
   * Login via Telegram account - maps Telegram user to member via telegramUserId
   */
  async telegramLogin(authData: TelegramAuthData) {
    // Verify auth data
    if (!this.verifyTelegramAuth(authData)) {
      throw new UnauthorizedException('Dữ liệu Telegram không hợp lệ hoặc đã hết hạn');
    }

    const telegramUserId = String(authData.id);

    // Find agent with matching telegramUserId
    const agent = await this.prisma.agent.findUnique({
      where: { telegramUserId },
    });

    if (!agent) {
      throw new UnauthorizedException('Tài khoản Telegram chưa được liên kết với thành viên nào. Vui lòng liên hệ Giám đốc để thiết lập.');
    }

    const payload: MemberTokenPayload = {
      sub: agent.id,
      role: agent.role as unknown as AgentRole,
      kind: 'member',
    };

    const token = jwt.sign(payload, this.getJwtSecret(), { expiresIn: '7d' });

    return {
      token,
      agentId: agent.id,
      agent: {
        id: agent.id,
        role: agent.role,
        realUserName: agent.realUserName,
        deskIndex: agent.deskIndex,
        avatarModel: agent.avatarModel,
        status: agent.status,
      },
    };
  }

  verifyToken(token: string | undefined | null): MemberTokenPayload | null {
    if (!token) return null;
    const raw = token.startsWith('Bearer ') ? token.slice(7).trim() : token.trim();
    if (!raw) return null;
    try {
      const decoded = jwt.verify(raw, this.getJwtSecret()) as MemberTokenPayload;
      if (decoded && decoded.kind === 'member' && decoded.sub) {
        return decoded;
      }
      return null;
    } catch {
      return null;
    }
  }
}
