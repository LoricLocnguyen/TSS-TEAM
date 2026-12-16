import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { AgentRole } from '@clb/shared';
import { AuthService } from '../auth/auth.service';
import { AuthenticatedMember } from '../auth/member-auth.guard';

/** Guard Harness: guest/không có token bị 403 (không phải 401) theo yêu cầu bảo mật. */
@Injectable()
export class HarnessMemberGuard implements CanActivate {
  constructor(private readonly authService: AuthService) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest();
    const authHeader = req.headers?.authorization as string | undefined;
    const decoded = this.authService.verifyToken(authHeader);
    if (!decoded) {
      throw new ForbiddenException('GUEST_FORBIDDEN');
    }
    req.member = { agentId: decoded.sub, role: decoded.role } satisfies AuthenticatedMember;
    return true;
  }
}

@Injectable()
export class HarnessDirectorGuard implements CanActivate {
  constructor(private readonly authService: AuthService) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest();
    const authHeader = req.headers?.authorization as string | undefined;
    const decoded = this.authService.verifyToken(authHeader);
    if (!decoded) {
      throw new ForbiddenException('GUEST_FORBIDDEN');
    }
    if (decoded.role !== AgentRole.DIRECTOR) {
      throw new ForbiddenException('DIRECTOR_ONLY');
    }
    req.member = { agentId: decoded.sub, role: decoded.role } satisfies AuthenticatedMember;
    return true;
  }
}
