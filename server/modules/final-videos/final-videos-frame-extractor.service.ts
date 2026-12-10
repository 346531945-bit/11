import {
  BadGatewayException,
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@server/selfhosted/platform.module';
import { FileService } from '@server/selfhosted/platform.module';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { eq, sql } from 'drizzle-orm';
import { execFile } from 'child_process';
import { promisify } from 'util';
import {
  createWriteStream,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
} from 'fs';
import { join } from 'path';
import { finalVideos, finalVideoCoverFrames } from '@server/database/schema';
import { FINAL_VIDEO } from '@server/common/constants';
import type {
  CoverFrameCandidate,
  CoverFrameExtractResponse,
  CoverFrameListResponse,
} from '@shared/api.interface';

const execFileAsync = promisify(execFile);

interface FrameQualityMetrics {
  avgLuma: number;        // 平均亮度 0-255
  lumaStdDev: number;     // 亮度标准差（对比度）
  centerContrast: number; // 中心区域对比度
  edgeContrast: number;   // 边缘区域对比度
  bottomVariance: number; // 底部 20% 区域像素方差
  middleVariance: number; // 中间区域像素方差
  sharpness: number;      // 清晰度估算值
  isBlackFrame: boolean;
  isBlurred: boolean;
  isOverexposed: boolean;
  isUnderexposed: boolean;
  hasSubtitleBlock: boolean;
  clarityScore: number;   // 0-100
  compositionScore: number; // 0-100
  exposureScore: number;  // 0-100
  qualityScore: number;   // 综合分 0-100
}

interface ExtractedFrame {
  index: number;
  filePath: string;
  timestampMs: number;
  metrics: FrameQualityMetrics | null;
  qualityFailed: boolean;
}

@Injectable()
export class FinalVideosFrameExtractorService {
  private readonly logger = new Logger(FinalVideosFrameExtractorService.name);

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly httpService: HttpService,
    private readonly fileService: FileService,
  ) {}

  // ============================================================
  // 公共方法：抽取封面帧
  // ============================================================

  async extractCoverFrames(
    finalVideoId: string,
    userId: string,
  ): Promise<CoverFrameExtractResponse> {
    // a. 读取并校验成片记录
    const rows = await this.db
      .select()
      .from(finalVideos)
      .where(eq(finalVideos.id, finalVideoId))
      .limit(1);

    if (rows.length === 0) {
      throw new NotFoundException('成片记录不存在');
    }
    const video = rows[0];
    if (video.status !== 'succeeded') {
      throw new BadRequestException(
        `成片状态为 ${video.status}，仅 succeeded 状态可抽取封面帧`,
      );
    }
    if (!video.resultUrl) {
      throw new BadRequestException('成片视频 URL 为空，无法抽取封面帧');
    }

    const taskNo = video.taskNo ?? finalVideoId;
    const workDir = join('/tmp', `fv-cover-${finalVideoId}`);
    const videoPath = join(workDir, 'video.mp4');
    const framesDir = join(workDir, 'frames');

    try {
      if (!existsSync(workDir)) {
        mkdirSync(workDir, { recursive: true });
      }
      if (!existsSync(framesDir)) {
        mkdirSync(framesDir, { recursive: true });
      }

      // b. 下载视频到临时目录
      this.logger.log(`[${finalVideoId}] 下载成片视频用于抽帧`);
      await this.downloadVideo(video.resultUrl, videoPath);

      // c. 均匀抽取候选帧
      this.logger.log(`[${finalVideoId}] ffmpeg 均匀抽取候选帧`);
      const frameCount = FINAL_VIDEO.COVER_FRAME_DEFAULT_COUNT;
      const frameFiles = await this.extractUniformFrames(
        videoPath,
        framesDir,
        frameCount,
      );

      if (frameFiles.length === 0) {
        throw new BadRequestException('抽帧失败：未生成任何帧文件');
      }

      // 获取视频时长以计算 timestamp
      const durationSec = await this.probeDuration(videoPath);

      const extractedFrames: ExtractedFrame[] = frameFiles.map((f, i) => ({
        index: i,
        filePath: f,
        timestampMs: frameFiles.length > 1
          ? Math.round((i * durationSec * 1000) / (frameFiles.length - 1))
          : 0,
        metrics: null,
        qualityFailed: false,
      }));

      // d. + e. 逐帧做质量评估与构图评分
      this.logger.log(
        `[${finalVideoId}] 评估 ${extractedFrames.length} 帧画面质量`,
      );
      for (const frame of extractedFrames) {
        try {
          frame.metrics = await this.assessFrameQuality(frame.filePath);
        } catch (err) {
          this.logger.warn(
            `[${finalVideoId}] 第 ${frame.index} 帧质量评估失败，跳过: ${
              err instanceof Error ? err.message : String(err)
            }`,
          );
          frame.qualityFailed = true;
        }
      }

      // f. 计算综合质量分（已在 assessFrameQuality 内完成）
      // g. 过滤低质量帧，取 top N
      const validFrames = extractedFrames.filter(
        (f) => f.metrics && !f.qualityFailed && !this.isLowQuality(f.metrics),
      );
      validFrames.sort((a, b) => (b.metrics!.qualityScore - a.metrics!.qualityScore));

      const topCount = Math.min(
        FINAL_VIDEO.COVER_FRAME_CANDIDATE_COUNT,
        validFrames.length,
      );
      const candidates = validFrames.slice(0, topCount);

      // 若过滤后不足候选数，从模糊/曝光有瑕疵但非黑帧的帧里补齐
      if (candidates.length < topCount) {
        const backupFrames = extractedFrames
          .filter(
            (f) =>
              f.metrics &&
              !f.qualityFailed &&
              !f.metrics.isBlackFrame &&
              !candidates.includes(f),
          )
          .sort(
            (a, b) => b.metrics!.qualityScore - a.metrics!.qualityScore,
          );
        for (const bf of backupFrames) {
          if (candidates.length >= topCount) break;
          candidates.push(bf);
        }
      }

      if (candidates.length === 0) {
        throw new BadRequestException('所有候选帧均为低质量，无法选出封面');
      }

      // h. 上传候选帧到云存储
      this.logger.log(`[${finalVideoId}] 上传 ${candidates.length} 张候选封面帧`);
      const candidateRecords: Array<{
        frame: ExtractedFrame;
        imageUrl: string;
        filePath: string;
      }> = [];

      for (let i = 0; i < candidates.length; i++) {
        const frame = candidates[i]!;
        const buffer = readFileSync(frame.filePath);
        const fileName = `${taskNo}_cover_${String(i).padStart(3, '0')}.jpg`;
        const uploadMeta = await this.fileService.upload(buffer, {
          fileName,
          contentType: 'image/jpeg',
          upsert: false,
        });
        if (!uploadMeta.downloadURL) {
          throw new BadGatewayException(`第 ${i} 张候选帧上传失败：无 downloadURL`);
        }
        candidateRecords.push({
          frame,
          imageUrl: uploadMeta.downloadURL,
          filePath: fileName,
        });
      }

      // i. + j. 清空旧候选帧 + 批量插入新候选帧
      await this.db.delete(finalVideoCoverFrames).where(
        eq(finalVideoCoverFrames.finalVideoId, finalVideoId),
      );

      const insertValues = candidateRecords.map((c, idx) => {
        const m = c.frame.metrics!;
        return {
          finalVideoId,
          frameIndex: c.frame.index,
          timestampMs: c.frame.timestampMs,
          imageUrl: c.imageUrl,
          filePath: c.filePath,
          qualityScore: String(m.qualityScore),
          clarityScore: String(m.clarityScore),
          compositionScore: String(m.compositionScore),
          isBlackFrame: m.isBlackFrame,
          isBlurred: m.isBlurred,
          isOverexposed: m.isOverexposed,
          isUnderexposed: m.isUnderexposed,
          hasSubtitleBlock: m.hasSubtitleBlock,
          isSelected: idx === 0,
          rankNo: idx + 1,
        };
      });

      await this.db.insert(finalVideoCoverFrames).values(insertValues);

      // k. 更新 final_videos 选中最优帧
      const best = candidateRecords[0]!;
      await this.db
        .update(finalVideos)
        .set({
          coverType: 'auto',
          coverCustomUrl: best.imageUrl,
          updatedAt: new Date(),
          updatedBy: sql`ROW(${userId})::user_profile`,
        })
        .where(eq(finalVideos.id, finalVideoId));

      // l. 返回结果
      const resultCandidates: CoverFrameCandidate[] = candidateRecords.map((c, idx) => {
        const m = c.frame.metrics!;
        return {
          id: '', // 由 DB 生成，下面回查填充
          frameIndex: c.frame.index,
          timestampMs: c.frame.timestampMs,
          imageUrl: c.imageUrl,
          qualityScore: m.qualityScore,
          clarityScore: m.clarityScore,
          compositionScore: m.compositionScore,
          isBlackFrame: m.isBlackFrame,
          isBlurred: m.isBlurred,
          isOverexposed: m.isOverexposed,
          isUnderexposed: m.isUnderexposed,
          hasSubtitleBlock: m.hasSubtitleBlock,
          isSelected: idx === 0,
          rankNo: idx + 1,
        };
      });

      // 回查获取 id
      const savedRows = await this.db
        .select()
        .from(finalVideoCoverFrames)
        .where(eq(finalVideoCoverFrames.finalVideoId, finalVideoId))
        .orderBy(finalVideoCoverFrames.rankNo);

      const idMap = new Map<number, string>();
      for (const r of savedRows) {
        idMap.set(r.rankNo, r.id);
      }
      resultCandidates.forEach((c) => {
        c.id = idMap.get(c.rankNo) ?? '';
      });

      const selectedId = resultCandidates.find((c) => c.isSelected)?.id;

      this.logger.log(
        `[${finalVideoId}] 封面帧抽取完成，共 ${resultCandidates.length} 个候选，selectedId=${selectedId}`,
      );

      return {
        finalVideoId,
        status: 'success',
        candidates: resultCandidates,
        selectedId,
      };
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      this.logger.error(
        `[${finalVideoId}] 封面帧抽取失败: ${errorMessage}`,
        err instanceof Error ? err.stack : undefined,
      );
      throw err;
    } finally {
      // 清理临时文件
      try {
        if (existsSync(workDir)) {
          rmSync(workDir, { recursive: true, force: true });
          this.logger.log(`[${finalVideoId}] 封面帧临时文件已清理`);
        }
      } catch (cleanupErr) {
        this.logger.warn(
          `清理封面帧临时文件失败: ${
            cleanupErr instanceof Error ? cleanupErr.message : String(cleanupErr)
          }`,
        );
      }
    }
  }

  // ============================================================
  // 公共方法：获取封面候选帧列表
  // ============================================================

  async listCoverFrames(
    finalVideoId: string,
  ): Promise<CoverFrameListResponse> {
    // 校验成片存在
    const videoRows = await this.db
      .select({ id: finalVideos.id })
      .from(finalVideos)
      .where(eq(finalVideos.id, finalVideoId))
      .limit(1);
    if (videoRows.length === 0) {
      throw new NotFoundException('成片记录不存在');
    }

    const rows = await this.db
      .select()
      .from(finalVideoCoverFrames)
      .where(eq(finalVideoCoverFrames.finalVideoId, finalVideoId))
      .orderBy(finalVideoCoverFrames.rankNo);

    const candidates: CoverFrameCandidate[] = rows.map((r) => ({
      id: r.id,
      frameIndex: r.frameIndex,
      timestampMs: r.timestampMs,
      imageUrl: r.imageUrl,
      qualityScore: Number(r.qualityScore),
      clarityScore: Number(r.clarityScore),
      compositionScore: Number(r.compositionScore),
      isBlackFrame: r.isBlackFrame,
      isBlurred: r.isBlurred,
      isOverexposed: r.isOverexposed,
      isUnderexposed: r.isUnderexposed,
      hasSubtitleBlock: r.hasSubtitleBlock,
      isSelected: r.isSelected,
      rankNo: r.rankNo,
    }));

    const selectedId = candidates.find((c) => c.isSelected)?.id;

    return { candidates, selectedId };
  }

  // ============================================================
  // 公共方法：切换选中的封面帧
  // ============================================================

  async selectCoverFrame(
    finalVideoId: string,
    frameId: string,
    userId: string,
  ): Promise<{ selectedId: string }> {
    // 校验成片存在
    const videoRows = await this.db
      .select()
      .from(finalVideos)
      .where(eq(finalVideos.id, finalVideoId))
      .limit(1);
    if (videoRows.length === 0) {
      throw new NotFoundException('成片记录不存在');
    }

    // 校验 frame 属于该 final_video
    const frameRows = await this.db
      .select()
      .from(finalVideoCoverFrames)
      .where(
        sql`${finalVideoCoverFrames.id} = ${frameId}::uuid
             AND ${finalVideoCoverFrames.finalVideoId} = ${finalVideoId}::uuid`,
      )
      .limit(1);
    if (frameRows.length === 0) {
      throw new NotFoundException('候选帧不存在或不属于该成片');
    }
    const frame = frameRows[0]!;

    // 事务：先全部取消选中，再置当前为选中，再更新主表
    await this.db.transaction(async (tx) => {
      await tx
        .update(finalVideoCoverFrames)
        .set({ isSelected: false })
        .where(eq(finalVideoCoverFrames.finalVideoId, finalVideoId));

      const updated = await tx
        .update(finalVideoCoverFrames)
        .set({ isSelected: true })
        .where(eq(finalVideoCoverFrames.id, frameId))
        .returning({ id: finalVideoCoverFrames.id });

      if (updated.length === 0) {
        throw new NotFoundException('候选帧不存在');
      }

      await tx
        .update(finalVideos)
        .set({
          // 保持 coverType 不变（仍是 auto）
          coverCustomUrl: frame.imageUrl,
          updatedAt: new Date(),
          updatedBy: sql`ROW(${userId})::user_profile`,
        })
        .where(eq(finalVideos.id, finalVideoId));
    });

    return { selectedId: frameId };
  }

  // ============================================================
  // 私有：视频下载（stream 方式，支持大文件）
  // ============================================================

  private async downloadVideo(url: string, destPath: string): Promise<void> {
    if (!url) throw new BadRequestException('视频 URL 为空');

    // 本地路径或非 http 直接返回
    if (!url.startsWith('http://') && !url.startsWith('https://')) {
      throw new BadRequestException('视频 URL 协议不支持');
    }

    const response = await firstValueFrom(
      this.httpService.get(url, {
        responseType: 'stream',
        timeout: FINAL_VIDEO.COVER_FRAME_DOWNLOAD_TIMEOUT_MS,
      }),
    );

    return new Promise<void>((resolve, reject) => {
      const writer = createWriteStream(destPath);
      response.data.pipe(writer);
      writer.on('finish', () => resolve());
      writer.on('error', (err) => reject(err));
    });
  }

  // ============================================================
  // 私有：ffprobe 获取视频时长
  // ============================================================

  private async probeDuration(videoPath: string): Promise<number> {
    const { stdout } = await execFileAsync(
      'ffprobe',
      [
        '-v', 'error',
        '-show_entries', 'format=duration',
        '-of', 'default=noprint_wrappers=1:nokey=1',
        videoPath,
      ],
      { timeout: FINAL_VIDEO.FFPROBE_VIDEO_TIMEOUT_MS },
    );
    const dur = parseFloat(stdout.trim());
    return isNaN(dur) || dur <= 0 ? 1 : dur;
  }

  // ============================================================
  // 私有：均匀抽取帧
  // ============================================================

  private async extractUniformFrames(
    videoPath: string,
    outputDir: string,
    count: number,
  ): Promise<string[]> {
    // 先用 ffprobe 拿时长，再按 fps=count/duration 均匀抽帧
    const duration = await this.probeDuration(videoPath);
    const fpsValue = count / Math.max(duration, 0.1);
    const outputPattern = join(outputDir, 'frame_%03d.jpg');

    const fpsArgs = [
      '-i', videoPath,
      '-vf', `fps=${fpsValue.toFixed(6)},scale=720:-2`,
      '-q:v', '5',
      '-y',
      outputPattern,
    ];

    try {
      await execFileAsync('ffmpeg', fpsArgs, {
        timeout: FINAL_VIDEO.FFMPEG_EXTRACT_FRAMES_TIMEOUT_MS,
      });
    } catch (err) {
      this.logger.warn(
        `fps 模式抽帧失败，回退到 thumbnail 模式: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
      // fallback：thumbnail 滤镜取前 N 个代表性帧
      const fallbackArgs = [
        '-i', videoPath,
        '-vf', `thumbnail=100,scale=720:-2`,
        '-frames:v', String(count),
        '-q:v', '5',
        '-y',
        outputPattern,
      ];
      await execFileAsync('ffmpeg', fallbackArgs, {
        timeout: FINAL_VIDEO.FFMPEG_EXTRACT_FRAMES_TIMEOUT_MS,
      });
    }

    // 读取输出文件列表
    const files = readdirSync(outputDir)
      .filter((f) => f.startsWith('frame_') && f.endsWith('.jpg'))
      .sort()
      .map((f) => join(outputDir, f));

    return files;
  }

  // ============================================================
  // 私有：单帧质量评估
  // 通过 ffmpeg signalstats + histogram / 分区对比实现
  // ============================================================

  private async assessFrameQuality(framePath: string): Promise<FrameQualityMetrics> {
    // 用三次独立 ffmpeg 调用分别获取：整体统计、中间区域、底部区域
    // 比起复杂的 split+crop 滤镜链，三次简单调用更稳定易维护
    const overall = await this.runSignalstats(framePath, 'full');
    const midStats = await this.runSignalstats(
      framePath,
      'crop=iw:ih*0.6:0:ih*0.2', // 中间 60% 区域
    );
    const bottomStats = await this.runSignalstats(
      framePath,
      'crop=iw:ih*0.2:0:ih*0.8', // 底部 20% 区域
    );

    const yAvg = overall.avg;
    const yLow = overall.low;
    const yHigh = overall.high;
    const vrep = overall.vrep; // 垂直重复度，越低越清晰（0-1）
    const midVrep = midStats.vrep;
    const bottomVrep = bottomStats.vrep;

    // 简化实现：用亮度平均值做黑帧/过曝/欠曝判断
    const avgLuma = yAvg;
    // 用亮度范围（max-min）估算对比度
    const lumaRange = Math.max(0, yHigh - yLow);
    const lumaStdDev = lumaRange / 4; // 粗略估算标准差

    // 黑帧检测：平均亮度 < 15
    const isBlackFrame = avgLuma < 15;

    // 过曝检测：平均亮度 > 220 或 高亮度占比过大
    const isOverexposed = avgLuma > 220;

    // 欠曝检测：平均亮度 < 35
    const isUnderexposed = avgLuma < 35;

    // 模糊检测：VREP（垂直相邻像素重复率）> 0.85 表示画面较模糊
    // 同时结合亮度范围：低对比度也视为模糊
    const isBlurred = vrep > 0.85 || lumaRange < 20;

    // 字幕遮挡检测：底部 20% 区域 VREP 明显低于中间区域
    // （底部有文字时像素变化更细碎，VREP 更低，但文字是高对比的
    // 简化思路：底部区域 VREP 与中间区域 VREP 比值 < 0.7 标记为有字幕块）
    const subtitleRatio = bottomVrep / Math.max(midVrep, 0.01);
    const hasSubtitleBlock = subtitleRatio < 0.7 && midVrep > 0.3;

    // ===== 评分计算（0-100）=====

    // 清晰度分：基于 VREP（越低越清晰）+ 亮度范围
    // VREP 0.5 以下 = 高分，0.9 以上 = 低分
    const clarityFromVrep = Math.max(0, Math.min(100, (1 - vrep) * 180));
    const clarityFromContrast = Math.min(100, (lumaRange / 120) * 100);
    const clarityScore = Math.round(
      clarityFromVrep * 0.6 + clarityFromContrast * 0.4,
    );

    // 曝光适宜度分：平均亮度离 128 越近越高分
    const distanceFromMid = Math.abs(avgLuma - 128);
    const exposureScore = Math.max(
      0,
      Math.round(100 - (distanceFromMid / 128) * 120),
    );

    // 构图分：中心区域对比度 vs 边缘区域对比度的比值
    // 简化：用中间 60% 的 VREP 反比 vs 整体 VREP 反比
    // 中心对比比整体高 = 主体居中好构图
    const centerContrastRatio = (1 - midVrep) / Math.max(1 - vrep, 0.01);
    let compositionScore = Math.round(
      Math.max(0, Math.min(100, centerContrastRatio * 60 + 30)),
    );
    // 有字幕遮挡时扣分
    if (hasSubtitleBlock) {
      compositionScore = Math.max(0, compositionScore - 20);
    }

    // 综合质量分
    let qualityScore = Math.round(
      clarityScore * 0.4 + compositionScore * 0.3 + exposureScore * 0.3,
    );

    // 黑帧/模糊帧直接 qualityScore=0
    if (isBlackFrame || isBlurred) {
      qualityScore = 0;
    }

    return {
      avgLuma,
      lumaStdDev,
      centerContrast: 1 - midVrep,
      edgeContrast: 1 - vrep,
      bottomVariance: 1 - bottomVrep,
      middleVariance: 1 - midVrep,
      sharpness: 1 - vrep,
      isBlackFrame,
      isBlurred,
      isOverexposed,
      isUnderexposed,
      hasSubtitleBlock,
      clarityScore,
      compositionScore,
      exposureScore,
      qualityScore,
    };
  }

  // ============================================================
  // 私有：对单帧/裁剪区域运行 signalstats
  // 返回 Y 分量的 avg/low/high 及 VREP（垂直重复度，0-1，越小越清晰）
  // ============================================================

  private async runSignalstats(
    framePath: string,
    mode: 'full' | string, // 'full' 或 crop 滤镜表达式，如 'crop=iw:ih*0.2:0:ih*0.8'
  ): Promise<{ avg: number; low: number; high: number; vrep: number }> {
    const vf = mode === 'full'
      ? 'signalstats=stat=tout+vrep+brng:c=full'
      : `${mode},signalstats=stat=tout+vrep+brng:c=full`;

    const args = [
      '-i', framePath,
      '-vf', vf,
      '-frames:v', '1',
      '-f', 'null',
      '-',
    ];

    let stderr = '';
    try {
      const result = await execFileAsync('ffmpeg', args, {
        timeout: FINAL_VIDEO.FFMPEG_FRAME_QUALITY_TIMEOUT_MS,
      });
      stderr = result.stderr;
    } catch (err: unknown) {
      // ffmpeg -f null 输出到 stderr，非零退出码也可能有有效输出
      const e = err as { stderr?: string; message?: string };
      stderr = e.stderr ?? '';
      if (!stderr) {
        throw err;
      }
    }

    const avg = this.parseSignalstat(stderr, 'YAVG', 128);
    const low = this.parseSignalstat(stderr, 'YLOW', 0);
    const high = this.parseSignalstat(stderr, 'YHIGH', 255);
    const vrep = this.parseSignalstat(stderr, 'VREP', 0.5);

    return { avg, low, high, vrep };
  }

  // ============================================================
  // 私有：从 signalstats 输出文本中提取单个数值
  // ============================================================

  private parseSignalstat(
    output: string,
    statName: string,
    defaultValue: number,
  ): number {
    const regex = new RegExp(`${statName}:\\s*(-?[\\d.]+)`, 'i');
    const match = output.match(regex);
    if (!match) return defaultValue;
    const val = parseFloat(match[1]!);
    return isNaN(val) ? defaultValue : val;
  }

  // ============================================================
  // 私有：判定是否低质量帧（过滤用）
  // ============================================================

  private isLowQuality(m: FrameQualityMetrics): boolean {
    if (m.isBlackFrame) return true;
    if (m.isBlurred) return true;
    if (m.isOverexposed) return true;
    // 严重欠曝才过滤，轻微欠曝保留
    if (m.avgLuma < 20) return true;
    return false;
  }
}
