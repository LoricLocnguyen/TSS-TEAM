import {
  CanActivate,
  ExecutionContext,
  Injectable,
  ForbiddenException,
} from '@nestjs/common';
import { AgentRole } from '@clb/shared';
import { MemberAuthGuard } from '../auth/member-auth.guard';

@Injectable()
export class DirectorOnlyGuard extends MemberAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const result = super.canActivate(context);
    const req = context.switchToHttp().getRequest();
    const member = req.member;
    if (!member || member.role !== AgentRole.DIRECTOR) {
      throw new ForbiddenException('Chỉ Giám đốc (DIRECTOR) mới được truy cập');
    }
    return result;
  }
}