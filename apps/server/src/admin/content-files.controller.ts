import {
  Body,
  Controller,
  Get,
  Param,
  Put,
  Res,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { MemberAuthGuard } from '../auth/member-auth.guard';
import { ContentKnowledgeWriteGuard } from './content-files.guard';
import {
  ContentFilePayload,
  ContentFileWriteResult,
  ContentFilesService,
} from './content-files.service';

interface UpdateContentFileDto {
  content?: unknown;
}

/**
 * Tài liệu Content của bot: chỉ 2 file cố định (knowledge.md, content-log.md).
 * Client không truyền đường dẫn — param chỉ là key, key lạ trả 404.
 */
@Controller('admin/content-files')
@UseGuards(MemberAuthGuard)
export class ContentFilesController {
  constructor(private readonly contentFilesService: ContentFilesService) {}

  @Get(':key/download')
  async download(
    @Param('key') key: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    // resolve trước để key lạ trả 404 thay vì tải nhầm file
    this.contentFilesService.getFilePath(key);
    const { filename, buffer } = await this.contentFilesService.readBuffer(key);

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
  async read(@Param('key') key: string): Promise<ContentFilePayload> {
    return this.contentFilesService.read(key);
  }

  @Put('knowledge')
  @UseGuards(ContentKnowledgeWriteGuard)
  async updateKnowledge(
    @Body() body: UpdateContentFileDto,
  ): Promise<ContentFileWriteResult> {
    return this.contentFilesService.writeKnowledge(body?.content);
  }
}
