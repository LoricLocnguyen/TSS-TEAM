import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { MemoryStatus, MemoryType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AuthenticatedMember } from '../auth/member-auth.guard';

function resolveKnowledgePath(): string | null {
  let dir = path.resolve(process.cwd());
  for (let i = 0; i < 6; i += 1) {
    const candidate = path.join(dir, 'apps', 'content-bot', 'knowledge.md');
    if (fs.existsSync(candidate)) return candidate;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

@Injectable()
export class MemoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list() {
    return this.prisma.projectMemory.findMany({ orderBy: { createdAt: 'desc' } });
  }

  /** Chỉ mục đã duyệt, còn hiệu lực và KHÔNG phải dữ liệu mẫu mới được dùng cho verification/prompt. */
  async getApprovedForVerification() {
    return this.prisma.projectMemory.findMany({
      where: { status: MemoryStatus.APPROVED, isActive: true, isDemo: false },
      orderBy: { createdAt: 'asc' },
    });
  }

  async create(
    actor: AuthenticatedMember,
    dto: { type?: string; title?: string; content?: string; source?: string; isDemo?: boolean; scope?: string },
  ) {
    const title = (dto.title || '').trim();
    const content = (dto.content || '').trim();
    if (!title || !content) throw new BadRequestException('title và content là bắt buộc');
    const typeValues = Object.values(MemoryType) as string[];
    const type = (dto.type || 'DECISION').toUpperCase();
    if (!typeValues.includes(type)) throw new BadRequestException('type không hợp lệ');
    const created = await this.prisma.projectMemory.create({
      data: {
        type: type as MemoryType,
        title,
        content,
        source: (dto.source || 'manual').trim(),
        createdBy: actor.agentId,
        scope: dto.scope || 'INTERNAL',
        status: MemoryStatus.PENDING_REVIEW,
        isDemo: Boolean(dto.isDemo),
        isActive: true,
      },
    });
    await this.audit.log({
      actorId: actor.agentId,
      actorRole: String(actor.role),
      action: 'memory.created',
      targetType: 'project_memory',
      targetId: created.id,
      metadata: { type, isDemo: created.isDemo },
    });
    return created;
  }

  /**
   * Nhập knowledge.md hiện có dưới dạng dữ liệu MẪU, chờ duyệt, KHÔNG dùng cho verification
   * cho tới khi Giám đốc thay bằng nội dung CLB thật và duyệt.
   */
  async importKnowledgeSample(actor: AuthenticatedMember) {
    const filePath = resolveKnowledgePath();
    if (!filePath) throw new NotFoundException('Không tìm thấy knowledge.md');
    const content = fs.readFileSync(filePath, 'utf-8').slice(0, 20_000);
    const existing = await this.prisma.projectMemory.findFirst({
      where: { source: 'apps/content-bot/knowledge.md', isDemo: true },
    });
    if (existing) {
      await this.audit.log({
        actorId: actor.agentId,
        actorRole: String(actor.role),
        action: 'memory.import_knowledge',
        targetType: 'project_memory',
        targetId: existing.id,
        metadata: { skipped: true, reason: 'already_imported' },
      });
      return existing;
    }
    const created = await this.prisma.projectMemory.create({
      data: {
        type: MemoryType.CLUB_INFO,
        title: 'knowledge.md (bản mẫu - chưa phải nguồn sự thật CLB)',
        content,
        source: 'apps/content-bot/knowledge.md',
        createdBy: actor.agentId,
        scope: 'INTERNAL',
        status: MemoryStatus.PENDING_REVIEW,
        isDemo: true,
        isActive: true,
      },
    });
    await this.audit.log({
      actorId: actor.agentId,
      actorRole: String(actor.role),
      action: 'memory.import_knowledge',
      targetType: 'project_memory',
      targetId: created.id,
      metadata: { isDemo: true, status: created.status, size: content.length },
    });
    return created;
  }

  async update(
    actor: AuthenticatedMember,
    id: string,
    dto: { title?: string; content?: string; type?: string; isDemo?: boolean },
  ) {
    const current = await this.prisma.projectMemory.findUnique({ where: { id } });
    if (!current) throw new NotFoundException('Không tìm thấy mục bộ nhớ');
    const typeValues = Object.values(MemoryType) as string[];
    const nextType = dto.type ? dto.type.toUpperCase() : undefined;
    if (nextType && !typeValues.includes(nextType)) throw new BadRequestException('type không hợp lệ');
    const updated = await this.prisma.projectMemory.update({
      where: { id },
      data: {
        ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
        ...(dto.content !== undefined ? { content: dto.content } : {}),
        ...(nextType ? { type: nextType as MemoryType } : {}),
        ...(dto.isDemo !== undefined ? { isDemo: dto.isDemo } : {}),
        // Sửa nội dung quan trọng phải duyệt lại.
        status: MemoryStatus.PENDING_REVIEW,
        approvedBy: null,
        approvedAt: null,
      },
    });
    await this.audit.log({
      actorId: actor.agentId,
      actorRole: String(actor.role),
      action: 'memory.updated',
      targetType: 'project_memory',
      targetId: id,
      metadata: { isDemo: updated.isDemo, status: updated.status },
    });
    return updated;
  }

  async approve(actor: AuthenticatedMember, id: string) {
    const current = await this.prisma.projectMemory.findUnique({ where: { id } });
    if (!current) throw new NotFoundException('Không tìm thấy mục bộ nhớ');
    const updated = await this.prisma.projectMemory.update({
      where: { id },
      data: { status: MemoryStatus.APPROVED, approvedBy: actor.agentId, approvedAt: new Date() },
    });
    await this.audit.log({
      actorId: actor.agentId,
      actorRole: String(actor.role),
      action: 'memory.approved',
      targetType: 'project_memory',
      targetId: id,
      metadata: { isDemo: updated.isDemo },
    });
    return updated;
  }

  async archive(actor: AuthenticatedMember, id: string) {
    const current = await this.prisma.projectMemory.findUnique({ where: { id } });
    if (!current) throw new NotFoundException('Không tìm thấy mục bộ nhớ');
    const updated = await this.prisma.projectMemory.update({
      where: { id },
      data: { status: MemoryStatus.ARCHIVED, isActive: false },
    });
    await this.audit.log({
      actorId: actor.agentId,
      actorRole: String(actor.role),
      action: 'memory.archived',
      targetType: 'project_memory',
      targetId: id,
    });
    return updated;
  }
}
