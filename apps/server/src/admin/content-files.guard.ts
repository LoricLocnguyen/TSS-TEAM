import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { AgentRole } from '@clb/shared';
import { AuthenticatedMember, MemberAuthGuard } from '../auth/member-auth.guard';

/** Chỉ DIRECTOR hoặc CONTENT được ghi knowledge.md; các vai khác 403. */
@Injectable()
export class ContentKnowledgeWriteGuard
  extends MemberAuthGuard
  implements CanActivate
{
  canActivate(context: ExecutionContext): boolean {
    const result = super.canActivate(context);
    const req = context.switchToHttp().getRequest();
    const member = req.member as AuthenticatedMember | undefined;
    if (
      !member ||
      (member.role !== AgentRole.DIRECTOR && member.role !== AgentRole.CONTENT)
    ) {
      throw new ForbiddenException(
        'Chỉ Giám đốc (DIRECTOR) hoặc Content (CONTENT) mới được sửa hồ sơ CLB',
      );
    }
    return result;
  }
}
