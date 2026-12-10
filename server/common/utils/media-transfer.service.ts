import { Injectable, Logger } from '@nestjs/common';
import { FileService } from '@server/selfhosted/platform.module';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';

/**
 * 外链媒体转存服务：将第三方服务商返回的 http(s) 临时 URL / data URL
 * 下载后上传到平台永久存储，返回平台内部路径。
 *
 * 转存失败时降级返回 null，不阻断主业务流程。
 */
@Injectable()
export class MediaTransferService {
  private readonly logger = new Logger(MediaTransferService.name);

  constructor(
    private readonly fileService: FileService,
    private readonly httpService: HttpService,
  ) {}

  /**
   * 已知临时域名/服务商域名，用于日志分类与排查辅助（不影响判定逻辑）
   */
  private readonly TEMP_DOMAIN_PATTERNS: Array<{ pattern: RegExp; label: string }> = [
    { pattern: /zhiyingai\.xyz/i, label: '智颖' },
    { pattern: /zhiying/i, label: '智颖' },
    { pattern: /lingjing/i, label: '灵境' },
    { pattern: /ljvideo/i, label: '灵境' },
    { pattern: /zhizengzeng|zengzenzen|zzz-ai/i, label: '智增增' },
    { pattern: /wuyeai\.cn|wuyeai/i, label: 'WuyeAI' },
    { pattern: /cloudflarestorage\.com/i, label: 'Cloudflare R2' },
    { pattern: /X-Amz-Expires/i, label: 'S3预签名' },
  ];

  /**
   * 分类识别 URL 来源服务商，用于日志辅助。
   * 返回 null 表示无法识别或非外链。
   */
  classifyUrlSource(url: string): string | null {
    if (!url) return null;
    if (this.isPlatformUrl(url)) return '平台存储';
    if (url.startsWith('data:')) return 'data URL';
    for (const { pattern, label } of this.TEMP_DOMAIN_PATTERNS) {
      if (pattern.test(url)) return label;
    }
    if (/^https?:\/\//i.test(url)) return '外部HTTP';
    return null;
  }

  /**
   * 判断是否是需要转存的外部 http/https URL
   * - 已在平台存储（/app/.../storage/object/、/spark/.../storage/object/）→ false
   * - data: 开头 → false（data URL 由 transfer 方法单独处理，不算外链）
   * - http:// 或 https:// 开头 → true
   * - 其他 → false（保守）
   */
  isExternalUrl(url: string): boolean {
    if (!url) return false;
    if (url.startsWith('data:')) return false;
    if (this.isPlatformUrl(url)) return false;
    return /^https?:\/\//i.test(url);
  }

  /**
   * 判断是否已是平台存储的内部相对路径
   */
  isPlatformUrl(url: string): boolean {
    if (!url) return false;
    // 平台内部路径格式：/app/<appId>/storage/object/... 或 /spark/.../storage/object/...
    return (
      (url.startsWith('/app/') || url.startsWith('/spark/'))
      && url.includes('/storage/object/')
    );
  }

  /**
   * 【推荐使用】统一转存入口：将外部媒体转存到平台永久存储。
   * - data URL：解析 base64 后上传（仅图片）
   * - 平台内部路径：直接返回 null（无需转存）
   * - http/https URL：下载 buffer 后上传
   *
   * @param url 原始 URL
   * @param fileName 目标文件名（不带后缀或带后缀均可，会自动补全）
   * @param kind 媒体类型，用于推断默认 content-type 和后缀
   *
   * 转存失败返回 null，调用方应保留原 URL。
   */
  async transferExternalMedia(
    url: string,
    fileName: string,
    kind: 'image' | 'video' | 'audio' = 'image',
  ): Promise<{ downloadUrl: string; filePath: string } | null> {
    if (!url) return null;

    try {
      if (this.isPlatformUrl(url)) return null;

      if (url.startsWith('data:')) {
        if (kind !== 'image') {
          this.logger.warn(`data URL 仅支持图片转存, kind=${kind}, fileName=${fileName}`);
          return null;
        }
        return this.transferDataUrl(url, fileName);
      }

      if (/^https?:\/\//i.test(url)) {
        return this.transferHttpUrl(url, fileName, kind);
      }

      return null;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const source = this.classifyUrlSource(url);
      this.logger.error(
        `[外链转存异常] source=${source} kind=${kind} url=${url.slice(0, 120)}, fileName=${fileName}, error=${msg}`,
        err instanceof Error ? err.stack : undefined,
      );
      return null;
    }
  }

  /**
   * 将外链图片转存到平台存储（兼容旧调用，内部走 transferExternalMedia）。
   * - data URL：解析 base64 后上传
   * - 平台内部路径：直接返回 null（无需转存）
   * - http/https URL：下载 buffer 后上传
   *
   * 转存失败返回 null，调用方应保留原 URL。
   * @deprecated 请使用 transferExternalMedia(url, fileName, 'image')
   */
  async transferExternalImage(
    url: string,
    fileName: string,
  ): Promise<{ downloadUrl: string; filePath: string } | null> {
    return this.transferExternalMedia(url, fileName, 'image');
  }

  private async transferDataUrl(
    dataUrl: string,
    fileName: string,
  ): Promise<{ downloadUrl: string; filePath: string } | null> {
    const match = dataUrl.match(/^data:([a-zA-Z0-9.+*/-]+);base64,(.*)$/i);
    if (!match) {
      this.logger.warn(`无法解析 data URL: ${fileName}`);
      return null;
    }

    const contentType: string = match[1] || 'image/png';
    const base64Data: string = match[2];
    const buffer: Buffer = Buffer.from(base64Data, 'base64');

    const finalFileName = this.ensureExtension(fileName, contentType);
    const uploadResult = await this.fileService.upload(buffer, {
      fileName: finalFileName,
      contentType,
      upsert: false,
    });

    const meta = uploadResult as {
      downloadURL?: string;
      file_path?: string;
      filePath?: string;
    };
    const downloadUrl = meta.downloadURL;
    const filePath = meta.file_path ?? meta.filePath ?? '';

    if (!downloadUrl) {
      this.logger.warn(`data URL 上传未返回 downloadURL, fileName=${finalFileName}`);
      return null;
    }

    return { downloadUrl, filePath };
  }

  private async transferHttpUrl(
    url: string,
    fileName: string,
    kind: 'image' | 'video' | 'audio' = 'image',
  ): Promise<{ downloadUrl: string; filePath: string } | null> {
    try {
      const timeout = kind === 'video' ? 120000 : 30000;
      const response = await firstValueFrom(
        this.httpService.get<ArrayBuffer>(url, {
          responseType: 'arraybuffer',
          timeout,
          maxRedirects: 5,
          validateStatus: (status: number) => status >= 200 && status < 300,
        }),
      );

      const buffer = Buffer.from(response.data);
      const contentType
        = (response.headers['content-type'] as string | undefined)
        || (kind === 'video' ? 'video/mp4' : kind === 'audio' ? 'audio/mpeg' : 'image/png');

      const finalFileName = this.ensureExtension(fileName, contentType);
      const uploadResult = await this.fileService.upload(buffer, {
        fileName: finalFileName,
        contentType,
        upsert: false,
      });

      const meta = uploadResult as {
        downloadURL?: string;
        file_path?: string;
        filePath?: string;
      };
      const downloadUrl = meta.downloadURL;
      const filePath = meta.file_path ?? meta.filePath ?? '';

      if (!downloadUrl) {
        this.logger.warn(`外链上传未返回 downloadURL, fileName=${finalFileName}, kind=${kind}`);
        return null;
      }

      return { downloadUrl, filePath };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const source = this.classifyUrlSource(url);
      this.logger.warn(
        `[外链下载失败] source=${source} kind=${kind} url=${url.slice(0, 120)}, error=${msg}`,
      );
      return null;
    }
  }

  /**
   * 确保文件名带正确后缀。
   * 已有 .png/.jpg/.jpeg/.webp 后缀时原样返回；
   * 否则根据 contentType 推断后缀。
   */
  private ensureExtension(fileName: string, contentType: string): string {
    const lowerName = fileName.toLowerCase();
    if (
      lowerName.endsWith('.png')
      || lowerName.endsWith('.jpg')
      || lowerName.endsWith('.jpeg')
      || lowerName.endsWith('.webp')
      || lowerName.endsWith('.mp4')
      || lowerName.endsWith('.mov')
      || lowerName.endsWith('.webm')
    ) {
      return fileName;
    }

    const ct = contentType.toLowerCase();
    if (ct.includes('jpeg') || ct.includes('jpg')) {
      return `${fileName}.jpg`;
    }
    if (ct.includes('webp')) {
      return `${fileName}.webp`;
    }
    if (ct.includes('png')) {
      return `${fileName}.png`;
    }
    if (ct.includes('mp4')) {
      return `${fileName}.mp4`;
    }
    if (ct.includes('webm')) {
      return `${fileName}.webm`;
    }
    if (ct.includes('quicktime') || ct.includes('mov')) {
      return `${fileName}.mov`;
    }
    // 默认按 png 处理
    return `${fileName}.png`;
  }
}
