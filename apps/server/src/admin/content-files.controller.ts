import {
  Body,
  Controller,
  Get,
  Param,
  Put,
  Req,
  Res,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import type { Response, Request } from 'express';
import * as crypto from 'crypto';
import { MemberAuthGuard, AuthenticatedMember } from '../auth/member-auth.guard';
import { ContentKnowledgeWriteGuard } from './content-files.guard';
import {
  ContentFilePayload,
  ContentFileWriteResult,
  ContentFilesService,
} from './content-files.service';
import { AuditService } from '../audit/audit.service';

interface UpdateContentFileDto {
  content?: unknown;
}

type RequestWithMember = Request & { member?: AuthenticatedMember };

function sha256(text: string): string {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

/**
 * Tài liệu Content của bot: chỉ 2 file cố định (knowledge.md, content-log.md).
 * Client không truyền đường dẫn — param chỉ là key, key lạ trả 404.
 */
@Controller('admin/content-files')
@UseGuards(MemberAuthGuard)
export class ContentFilesController {
  constructor(
    private readonly contentFilesService: ContentFilesService,
    private readonly audit: AuditService,
  ) {}

  private actor(req: RequestWithMember) {
    return {
      actorId: req.member?.agentId ?? null,
      actorRole: req.member?.role ? String(req.member.role) : null,
    };
  }

  @Get(':key/download')
  async download(
    @Param('key') key: string,
    @Req() req: RequestWithMember,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    this.contentFilesService.getFilePath(key);
    const { filename, buffer } = await this.contentFilesService.readBuffer(key);

    await this.audit.log({
      ...this.actor(req),
      action: 'content_file.download',
      targetType: 'content_file',
      targetId: key,
      metadata: { filename, size: buffer.length, sha256: sha256(buffer.toString('utf8')) },
    });

    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${filename}"`,
    );
    res.setHeader('Content-Length', String(buffer.length));
    res.setHeader('Cache-Control', 'no-store');
    return new StreamableFile(buffer);
  }

  @Get(':key')
  async read(@Param('key') key: string, @Req() req: RequestWithMember): Promise<ContentFilePayload> {
    const payload = await this.contentFilesService.read(key);
    await this.audit.log({
      ...this.actor(req),
      action: 'content_file.read',
      targetType: 'content_file',
      targetId: key,
      metadata: { name: payload.name, size: payload.size, sha256: sha256(payload.content) },
    });
    return payload;
  }

  @Put('knowledge')
  @UseGuards(ContentKnowledgeWriteGuard)
  async updateKnowledge(
    @Body() body: UpdateContentFileDto,
    @Req() req: RequestWithMember,
  ): Promise<ContentFileWriteResult> {
    let beforeMeta: Record<string, unknown> = {};
    try {
      const previous = await this.contentFilesService.read('knowledge');
      beforeMeta = {
        sizeBefore: previous.size,
        sha256Before: sha256(previous.content),
      };
    } catch {
      beforeMeta = { sizeBefore: 0, sha256Before: null, previousMissing: true };
    }

    const result = await this.contentFilesService.writeKnowledge(body?.content);

    await this.audit.log({
      ...this.actor(req),
      action: 'content_file.write',
      targetType: 'content_file',
      targetId: 'knowledge',
      metadata: {
        ...beforeMeta,
        sizeAfter: result.size,
        sha256After: sha256(result.content),
        backup: result.backup,
      },
    });
    return result;
  }
}
