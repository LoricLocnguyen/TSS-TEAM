import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { AgentRole } from '@clb/shared';
import { AuthService } from './auth.service';

export interface AuthenticatedMember {
  agentId: string;
  role: AgentRole;
}

@Injectable()
export class MemberAuthGuard implements CanActivate {
  constructor(private readonly authService: AuthService) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest();
    const authHeader = req.headers?.authorization as string | undefined;
    const decoded = this.authService.verifyToken(authHeader);
    if (!decoded) {
      throw new UnauthorizedException('Thiếu hoặc sai token thành viên (Authorization: Bearer <token>)');
    }
    req.member = {
      agentId: decoded.sub,
      role: decoded.role,
    } satisfies AuthenticatedMember;
    return true;
  }
}
