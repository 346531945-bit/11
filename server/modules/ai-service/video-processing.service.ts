import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import { FileService } from '@server/selfhosted/platform.module';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { mkdirSync, rmSync, existsSync, readFileSync } from 'fs';
import { readFile, copyFile, stat as statPromise } from 'fs/promises';
import { join } from 'path';
import { randomUUID } from 'crypto';

const execFileAsync = promisify(execFile);

@Injectable()
export class VideoProcessingService {
  private readonly logger = new Logger(VideoProcessingService.name);

  constructor(private readonly fileService: FileService) {}

  private async resolveVideoUrl(url: string): Promise<string> {
    if (!url) {
      throw new BadRequestException('视频地址不能为空');
    }

    if (url.startsWith('http://') || url.startsWith('https://')) {
      return url;
    }

    if (url.startsWith('data:')) {
      throw new BadRequestException('不支持 data URL 作为视频输入');
    }

    const isInternalStorage =
      (url.startsWith('/spark/') || url.startsWith('/app/')) &&
      url.includes('storage/object/');

    if (isInternalStorage) {
      const match = url.match(/storage\/object\/([^/]+)\/(.+)$/);
      if (!match) {
        throw new BadRequestException(
          `内部存储路径格式无效: ${url.slice(0, 80)}`,
        );
      }
      const bucketId: string = match[1];
      const filePath: string = match[2];
      if (!filePath) {
        throw new BadRequestException(
          `内部存储路径文件名为空: ${url.slice(0, 80)}`,
        );
      }
      try {
        const signedUrl: string = await this.fileService
          .from(bucketId)
          .createSignedUrl(filePath, 3600);
        if (
          !signedUrl ||
          (!signedUrl.startsWith('http://') && !signedUrl.startsWith('https://'))
        ) {
          this.logger.error(
            `内部存储签名URL格式异常: bucket=${bucketId}, path=${filePath.slice(0, 60)}, url=${String(signedUrl).slice(0, 120)}`,
          );
          throw new BadRequestException('内部存储签名URL格式异常');
        }
        this.logger.log(
          `内部存储路径已转签名URL: bucket=${bucketId}, path=${filePath.slice(0, 60)}`,
        );
        return signedUrl;
      } catch (signError) {
        if (signError instanceof BadRequestException) throw signError;
        const signErrMsg =
          signError instanceof Error ? signError.message : String(signError);
        this.logger.error(`生成内部存储签名URL失败: ${signErrMsg}`);
        throw new BadRequestException(
          `视频地址解析失败（内部存储签名失败）: ${signErrMsg}`,
        );
      }
    }

    if (url.startsWith('/') && existsSync(url)) {
      return url;
    }

    throw new BadRequestException(
      `视频地址格式无效，既不是 http(s) URL 也不是可识别的内部路径: ${url.slice(0, 80)}`,
    );
  }

  async extractFramesAsBase64(
    videoUrl: string,
    frameCount: number = 8,
    fallbackDuration = 0,
  ): Promise<{ frames: string[]; duration: number }> {
    const workDir = join('/tmp', `video-${randomUUID()}`);
    mkdirSync(workDir, { recursive: true });

    try {
      const videoPath = join(workDir, 'input.mp4');
      await this.downloadVideo(videoUrl, videoPath);

      const probeResult = await this.probeVideoDuration(videoPath);
      let duration = probeResult.duration;
      let probeError = probeResult.probeError;

      // 探测失败且有预填时长时兜底
      if (duration <= 0 && fallbackDuration > 0) {
        this.logger.warn(
          `视频时长探测失败，使用上传端预填时长 ${fallbackDuration}s 兜底: ${probeError}`,
        );
        duration = fallbackDuration;
        probeError = '';
      }

      const frames: string[] = [];

      if (duration <= 0) {
        const reason = probeError
          ? `视频时长探测失败：${probeError}`
          : '视频时长无效，无法分析';
        throw new BadRequestException(reason);
      }

      const actualFrameCount = Math.min(frameCount, Math.max(1, Math.floor(duration)));
      const interval = duration / (actualFrameCount + 1);

      for (let i = 1; i <= actualFrameCount; i++) {
        const timestamp = interval * i;
        const framePath = join(workDir, `frame-${i}.jpg`);
        await this.extractFrame(videoPath, framePath, timestamp);

        const base64 = this.fileToBase64(framePath);
        frames.push(base64);
      }

      return { frames, duration };
    } finally {
      if (existsSync(workDir)) {
        try {
          rmSync(workDir, { recursive: true, force: true });
        } catch (cleanupErr) {
          this.logger.warn(`清理临时目录失败: ${cleanupErr instanceof Error ? cleanupErr.message : String(cleanupErr)}`);
        }
      }
    }
  }

  async downloadVideo(url: string, outputPath: string): Promise<void> {
    try {
      const resolvedUrl: string = await this.resolveVideoUrl(url);

      if (
        !resolvedUrl.startsWith('/') &&
        !resolvedUrl.startsWith('http://') &&
        !resolvedUrl.startsWith('https://')
      ) {
        throw new BadRequestException(
          `视频地址解析失败，无法识别的URL格式: ${resolvedUrl.slice(0, 120)}`,
        );
      }
      if (/[\s\r\n]/.test(resolvedUrl)) {
        throw new BadRequestException(
          `视频地址包含非法字符（空格或换行）: ${resolvedUrl.slice(0, 120)}`,
        );
      }

      if (resolvedUrl.startsWith('/')) {
        await copyFile(resolvedUrl, outputPath);
        const { size } = await this.getFileSize(outputPath);
        if (size < 1024) {
          throw new BadRequestException('视频文件过小或为空');
        }
        this.logger.log(
          `视频本地拷贝完成: size=${size}, src=${resolvedUrl.slice(0, 80)}`,
        );
        return;
      }

      const { stdout, stderr } = await execFileAsync('curl', [
        '-sSL',
        '--fail',
        '-A',
        'Mozilla/5.0 (compatible; VideoProcessing/1.0)',
        '-o',
        outputPath,
        '-w',
        '%{http_code}',
        resolvedUrl,
      ], { timeout: 120000 });

      const httpCode = stdout.trim();
      const { size } = await this.getFileSize(outputPath);

      if (httpCode && !httpCode.startsWith('2')) {
        this.logger.warn(
          `视频下载 HTTP 状态异常: code=${httpCode}, url=${url.slice(0, 100)}, stderr=${stderr}`,
        );
        throw new BadRequestException(
          `视频下载失败，HTTP ${httpCode}`,
        );
      }
      if (size < 1024) {
        this.logger.warn(
          `视频文件过小: ${size} bytes, url=${url.slice(0, 100)}, stderr=${stderr}`,
        );
        throw new BadRequestException('视频文件下载失败或文件过小');
      }
      this.logger.log(
        `视频下载完成: size=${size}, url=${url.slice(0, 80)}`,
      );
    } catch (error) {
      if (error instanceof BadRequestException) throw error;
      const msg = error instanceof Error ? error.message : String(error);
      this.logger.error(`下载视频失败: ${msg}, url=${url.slice(0, 100)}`);
      if (msg.includes('curl: (3)')) {
        throw new BadRequestException(
          '视频下载失败：URL 格式无效，请检查视频地址是否正确',
        );
      }
      throw new BadRequestException(
        `视频下载失败: ${msg}`,
      );
    }
  }

  private async getFileSize(filePath: string): Promise<{ size: number }> {
    const { stat } = await import('fs/promises');
    const stats = await stat(filePath);
    return { size: stats.size };
  }

  /**
   * 视频时长探测结果
   */
  private async getVideoDuration(videoPath: string): Promise<number> {
    const result = await this.probeVideoDuration(videoPath);
    return result.duration;
  }

  /**
   * 视频时长探测（三级兜底）：ffprobe → ffmpeg -i 解析 → 失败返回 0
   * 返回详细原因，便于上层区分命令缺失与文件损坏
   */
  async probeVideoDuration(
    videoPath: string,
  ): Promise<{ duration: number; probeError: string; isEnoent: boolean }> {
    const isEnoent = (err: unknown): boolean => {
      if (err && typeof err === 'object' && 'code' in err) {
        return (err as { code: string }).code === 'ENOENT';
      }
      const msg = err instanceof Error ? err.message : String(err);
      return msg.includes('ENOENT') || msg.includes('not found');
    };

    // 一级：ffprobe
    try {
      const { stdout } = await execFileAsync('ffprobe', [
        '-v', 'error',
        '-show_entries', 'format=duration',
        '-of', 'default=noprint_wrappers=1:nokey=1',
        videoPath,
      ], { timeout: 10000 });

      const duration = parseFloat(stdout.trim());
      if (!isNaN(duration) && duration > 0) {
        return { duration, probeError: '', isEnoent: false };
      }
      this.logger.warn(
        `ffprobe 返回时长无效: stdout="${stdout.trim()}", path=${videoPath.slice(0, 80)}`,
      );
    } catch (ffprobeErr) {
      const enoent = isEnoent(ffprobeErr);
      const msg = ffprobeErr instanceof Error ? ffprobeErr.message : String(ffprobeErr);
      this.logger.warn(
        `ffprobe 探测时长失败${enoent ? '（命令不存在）' : ''}: ${msg}`,
      );
      if (enoent) {
        // ffprobe 不存在，立即降级到 ffmpeg
      } else {
        // ffprobe 存在但文件有问题，也尝试 ffmpeg 兜底
      }
    }

    // 二级：ffmpeg -i 解析 Duration 字段
    try {
      const { stderr } = await execFileAsync('ffmpeg', [
        '-i', videoPath,
        '-f', 'null',
        '-',
      ], { timeout: 15000 });

      const match = stderr.match(/Duration:\s+(\d+):(\d+):(\d+\.\d+)/);
      if (match) {
        const hours = Number(match[1]);
        const minutes = Number(match[2]);
        const seconds = Number(match[3]);
        const duration = hours * 3600 + minutes * 60 + seconds;
        if (duration > 0) {
          this.logger.log(`ffmpeg 兜底探测时长成功: ${duration.toFixed(2)}s`);
          return { duration, probeError: '', isEnoent: false };
        }
      }
      this.logger.warn(
        `ffmpeg 兜底解析 Duration 失败: 未匹配到时长字段, path=${videoPath.slice(0, 80)}`,
      );
    } catch (ffmpegErr) {
      const enoent = isEnoent(ffmpegErr);
      const msg = ffmpegErr instanceof Error ? ffmpegErr.message : String(ffmpegErr);
      this.logger.warn(
        `ffmpeg 兜底探测时长失败${enoent ? '（命令不存在）' : ''}: ${msg}`,
      );
      return { duration: 0, probeError: `ffmpeg ${enoent ? '命令不存在' : '探测失败'}: ${msg}`, isEnoent: enoent };
    }

    return { duration: 0, probeError: 'ffprobe 和 ffmpeg 均无法解析视频时长', isEnoent: false };
  }

  async extractFrame(
    videoPath: string,
    outputPath: string,
    timestamp: number,
  ): Promise<void> {
    await execFileAsync('ffmpeg', [
      '-ss', String(timestamp),
      '-i', videoPath,
      '-frames:v', '1',
      '-q:v', '4',
      '-vf', 'scale=480:-1',
      '-y',
      outputPath,
    ], { timeout: 30000 });
  }

  private fileToBase64(filePath: string): string {
    const buffer = readFileSync(filePath);
    return `data:image/jpeg;base64,${buffer.toString('base64')}`;
  }

  // ====== 音频提取 ======

  async extractAudioFromUrl(
    videoUrl: string,
    outputFormat: 'mp3' | 'wav' | 'm4a' = 'mp3',
  ): Promise<{ audioBuffer: Buffer; duration: number; format: string; hasAudio: boolean }> {
    const workDir = join('/tmp', `audio-${randomUUID()}`);
    mkdirSync(workDir, { recursive: true });

    try {
      const videoPath = join(workDir, 'input.mp4');
      await this.downloadVideo(videoUrl, videoPath);
      return await this.extractAudioFromLocalFile(videoPath, workDir, outputFormat);
    } finally {
      if (existsSync(workDir)) {
        try {
          rmSync(workDir, { recursive: true, force: true });
        } catch (cleanupErr) {
          this.logger.warn(`清理临时目录失败: ${cleanupErr instanceof Error ? cleanupErr.message : String(cleanupErr)}`);
        }
      }
    }
  }

  async extractAudioFromFilePath(
    filePath: string,
    outputFormat: 'mp3' | 'wav' | 'm4a' = 'mp3',
  ): Promise<{ audioBuffer: Buffer; duration: number; format: string; hasAudio: boolean }> {
    const workDir = join('/tmp', `audio-${randomUUID()}`);
    mkdirSync(workDir, { recursive: true });

    try {
      return await this.extractAudioFromLocalFile(filePath, workDir, outputFormat);
    } finally {
      if (existsSync(workDir)) {
        try {
          rmSync(workDir, { recursive: true, force: true });
        } catch (cleanupErr) {
          this.logger.warn(`清理临时目录失败: ${cleanupErr instanceof Error ? cleanupErr.message : String(cleanupErr)}`);
        }
      }
    }
  }

  private async extractAudioFromLocalFile(
    inputPath: string,
    workDir: string,
    outputFormat: 'mp3' | 'wav' | 'm4a',
  ): Promise<{ audioBuffer: Buffer; duration: number; format: string; hasAudio: boolean }> {
    const hasAudio = await this.checkHasAudioStream(inputPath);
    const duration = await this.getVideoDuration(inputPath);

    if (!hasAudio) {
      return {
        audioBuffer: Buffer.alloc(0),
        duration,
        format: outputFormat,
        hasAudio: false,
      };
    }

    const outputPath = join(workDir, `audio.${outputFormat}`);
    await this.extractAudioTrack(inputPath, outputPath, outputFormat);

    const audioBuffer = await readFile(outputPath);
    return {
      audioBuffer,
      duration,
      format: outputFormat,
      hasAudio: true,
    };
  }

  private async checkHasAudioStream(filePath: string): Promise<boolean> {
    try {
      const { stdout } = await execFileAsync('ffprobe', [
        '-v', 'error',
        '-show_entries', 'stream=codec_type',
        '-of', 'default=noprint_wrappers=1:nokey=1',
        filePath,
      ], { timeout: 10000 });

      const codecTypes = stdout.trim().split('\n').filter(Boolean);
      return codecTypes.includes('audio');
    } catch (error) {
      this.logger.warn(`检查音轨失败: ${error instanceof Error ? error.message : String(error)}`);
      return false;
    }
  }

  // ====== 视频转存 + 缩略图上传（预签名 URL 永久化）======

  /**
   * 下载视频到临时目录 → 上传到平台对象存储 → 返回永久 downloadURL 等信息
   * 失败时抛异常，调用方决定降级策略
   */
  async fetchAndUploadVideo(
    videoUrl: string,
    fileName: string,
  ): Promise<{ downloadUrl: string; filePath: string; fileSize: number; duration: number }> {
    const workDir = join('/tmp', `video-upload-${randomUUID()}`);
    mkdirSync(workDir, { recursive: true });
    try {
      const videoPath = join(workDir, 'input.mp4');
      await this.downloadVideo(videoUrl, videoPath);

      const stats = await statPromise(videoPath);
      const fileSize = stats.size;

      const duration = await this.getVideoDuration(videoPath);

      const buffer = readFileSync(videoPath);
      const uploadResult = await this.fileService.upload(buffer, {
        fileName: fileName.endsWith('.mp4') ? fileName : `${fileName}.mp4`,
        contentType: 'video/mp4',
        upsert: false,
      });

      const meta = uploadResult as {
        downloadURL: string;
        file_path?: string;
        filePath?: string;
      };
      const downloadUrl = meta.downloadURL;
      const filePath = meta.file_path ?? meta.filePath ?? '';

      if (!downloadUrl) {
        throw new BadRequestException('视频上传失败，未返回 downloadURL');
      }

      this.logger.log(
        `视频转存完成: size=${fileSize}, duration=${duration.toFixed(1)}s, fileName=${fileName}`,
      );

      return { downloadUrl, filePath, fileSize, duration };
    } finally {
      if (existsSync(workDir)) {
        try {
          rmSync(workDir, { recursive: true, force: true });
        } catch (cleanupErr) {
          this.logger.warn(
            `清理临时目录失败: ${cleanupErr instanceof Error ? cleanupErr.message : String(cleanupErr)}`,
          );
        }
      }
    }
  }

  /**
   * 下载视频 → ffmpeg 提第 1 秒帧 → 上传 jpg → 返回缩略图 downloadURL
   * 失败返回 null（不影响主流程，降级为无缩略图）
   */
  async extractFirstFrameAndUpload(
    videoUrl: string,
    fileName: string,
  ): Promise<{ downloadUrl: string; filePath: string } | null> {
    const workDir = join('/tmp', `thumb-${randomUUID()}`);
    mkdirSync(workDir, { recursive: true });
    try {
      const videoPath = join(workDir, 'input.mp4');
      await this.downloadVideo(videoUrl, videoPath);

      const duration = await this.getVideoDuration(videoPath);
      // 取第 1 秒帧，视频不足 1 秒则取 0 秒
      const timestamp = Math.max(0, Math.min(1, duration * 0.1));

      const thumbPath = join(workDir, 'thumb.jpg');
      await this.extractFrame(videoPath, thumbPath, timestamp);

      const thumbStats = await statPromise(thumbPath);
      if (thumbStats.size < 1024) {
        this.logger.warn(`缩略图文件过小: ${thumbStats.size} bytes, fileName=${fileName}`);
        return null;
      }

      const buffer = readFileSync(thumbPath);
      const uploadResult = await this.fileService.upload(buffer, {
        fileName: fileName.endsWith('.jpg') ? fileName : `${fileName}.jpg`,
        contentType: 'image/jpeg',
        upsert: false,
      });

      const meta = uploadResult as {
        downloadURL: string;
        file_path?: string;
        filePath?: string;
      };
      const downloadUrl = meta.downloadURL;
      const filePath = meta.file_path ?? meta.filePath ?? '';

      if (!downloadUrl) {
        this.logger.warn(`缩略图上传未返回 downloadURL, fileName=${fileName}`);
        return null;
      }

      this.logger.log(`缩略图生成完成: size=${thumbStats.size}, fileName=${fileName}`);
      return { downloadUrl, filePath };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.warn(`提取缩略图失败: ${msg}, fileName=${fileName}`);
      return null;
    } finally {
      if (existsSync(workDir)) {
        try {
          rmSync(workDir, { recursive: true, force: true });
        } catch (cleanupErr) {
          this.logger.warn(
            `清理临时目录失败: ${cleanupErr instanceof Error ? cleanupErr.message : String(cleanupErr)}`,
          );
        }
      }
    }
  }

  private async extractAudioTrack(
    inputPath: string,
    outputPath: string,
    format: 'mp3' | 'wav' | 'm4a',
  ): Promise<void> {
    const args: string[] = [
      '-i', inputPath,
      '-vn',
      '-ac', '1',
      '-ar', '16000',
      '-y',
    ];

    if (format === 'mp3') {
      args.push('-f', 'mp3', '-acodec', 'libmp3lame', '-q:a', '4');
    } else if (format === 'wav') {
      args.push('-f', 'wav');
    } else if (format === 'm4a') {
      args.push('-f', 'ipod', '-acodec', 'aac', '-b:a', '64k');
    }

    args.push(outputPath);

    await execFileAsync('ffmpeg', args, { timeout: 60000 });
  }
}
