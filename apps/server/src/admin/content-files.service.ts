import {
  BadRequestException,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
  UnprocessableEntityException,
} from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';

export type ContentFileKey = 'knowledge' | 'content-log';

export interface ContentFilePayload {
  name: string;
  content: string;
  updatedAt: string;
  size: number;
}

export interface ContentFileWriteResult extends ContentFilePayload {
  backup: string | null;
}

/** Giới hạn nội dung khi ghi (200 KB, tính theo byte UTF-8). */
export const MAX_CONTENT_BYTES = 200 * 1024;

/** Tên hiển thị/tải về cố định, KHÔNG lấy từ client. */
const FILE_NAMES: Record<ContentFileKey, string> = {
  knowledge: 'knowledge.md',
  'content-log': 'content-log.md',
};

/**
 * Tìm thư mục gốc project (chứa apps/content-bot) bằng cách đi ngược lên từ
 * vị trí file build. Không hardcode đường dẫn tuyệt đối của máy nào.
 */
function resolveProjectRoot(): string {
  const isRoot = (dir: string) => fs.existsSync(path.join(dir, 'apps', 'content-bot'));
  const walk = (start: string): string | null => {
    let dir = path.resolve(start);
    for (let i = 0; i < 10; i += 1) {
      if (isRoot(dir)) return dir;
      const parent = path.dirname(dir);
      if (parent === dir) return null;
      dir = parent;
    }
    return null;
  };
  return walk(__dirname) ?? walk(process.cwd()) ?? process.cwd();
}

function backupTimestamp(): string {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

@Injectable()
export class ContentFilesService {
  private readonly projectRoot = resolveProjectRoot();
  private readonly contentDir = path.join(this.projectRoot, 'apps', 'content-bot');
  private readonly backupDir = path.join(this.contentDir, 'backups');

  /** Map cố định key -> đường dẫn. Key lạ bị chặn trước khi chạm filesystem. */
  private readonly filePaths: Record<ContentFileKey, string> = {
    knowledge: path.join(this.contentDir, FILE_NAMES.knowledge),
    'content-log': path.join(this.contentDir, FILE_NAMES['content-log']),
  };

  /** Chỉ chấp nhận đúng 2 key cố định, mọi giá trị khác -> 404 (chặn path traversal). */
  private resolveKey(rawKey: string): ContentFileKey {
    if (rawKey === 'knowledge' || rawKey === 'content-log') return rawKey;
    throw new NotFoundException('Không có tài liệu này');
  }

  private resolvePath(rawKey: string): string {
    return this.filePaths[this.resolveKey(rawKey)];
  }

  getFilePath(rawKey: string): string {
    return this.resolvePath(rawKey);
  }

  async read(rawKey: string): Promise<ContentFilePayload> {
    const filePath = this.resolvePath(rawKey);
    let stat: fs.Stats;
    try {
      stat = await fs.promises.stat(filePath);
    } catch {
      throw new NotFoundException(`Chưa có file ${path.basename(filePath)}`);
    }
    const content = await fs.promises.readFile(filePath, 'utf-8');
    return {
      name: path.basename(filePath),
      content,
      updatedAt: stat.mtime.toISOString(),
      size: stat.size,
    };
  }

  async readBuffer(rawKey: string): Promise<{ filename: string; buffer: Buffer }> {
    const filePath = this.resolvePath(rawKey);
    try {
      const buffer = await fs.promises.readFile(filePath);
      return { filename: path.basename(filePath), buffer };
    } catch {
      throw new NotFoundException(`Chưa có file ${path.basename(filePath)}`);
    }
  }

  /**
   * Ghi knowledge.md: validate -> sao lưu bản cũ -> ghi file tạm -> rename (atomic),
   * để bot không bao giờ đọc phải file đang ghi dở.
   */
  async writeKnowledge(rawContent: unknown): Promise<ContentFileWriteResult> {
    if (typeof rawContent !== 'string') {
      throw new BadRequestException('Trường "content" phải là chuỗi');
    }
    if (rawContent.trim().length === 0) {
      throw new BadRequestException('Nội dung không được rỗng');
    }

    const byteLength = Buffer.byteLength(rawContent, 'utf-8');
    if (byteLength > MAX_CONTENT_BYTES) {
      throw new PayloadTooLargeException(
        `Nội dung quá lớn (${byteLength} bytes, tối đa ${MAX_CONTENT_BYTES} bytes)`,
      );
    }
    if (rawContent.includes('\u0000')) {
      throw new UnprocessableEntityException('Nội dung chứa ký tự không hợp lệ');
    }

    const filePath = this.filePaths.knowledge;
    await fs.promises.mkdir(this.contentDir, { recursive: true });

    // Sao lưu bản cũ trước khi ghi đè
    let backupName: string | null = null;
    try {
      const previous = await fs.promises.readFile(filePath);
      await fs.promises.mkdir(this.backupDir, { recursive: true });
      backupName = `knowledge-${backupTimestamp()}.md`;
      await fs.promises.writeFile(path.join(this.backupDir, backupName), previous);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== 'ENOENT') {
        throw new Error(`Không sao lưu được bản cũ: ${(error as Error).message}`);
      }
    }

    // Ghi nguyên tử: file tạm cùng thư mục rồi rename
    const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
    try {
      await fs.promises.writeFile(tmpPath, rawContent, 'utf-8');
      await fs.promises.rename(tmpPath, filePath);
    } catch (error) {
      await fs.promises.rm(tmpPath, { force: true }).catch(() => undefined);
      throw new Error(`Không ghi được knowledge.md: ${(error as Error).message}`);
    }

    const stat = await fs.promises.stat(filePath);
    return {
      name: FILE_NAMES.knowledge,
      content: rawContent,
      updatedAt: stat.mtime.toISOString(),
      size: stat.size,
      backup: backupName,
    };
  }
}
