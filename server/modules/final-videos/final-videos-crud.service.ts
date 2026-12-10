import {
  Injectable,
  Inject,
  Logger,
  NotFoundException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@server/selfhosted/platform.module';
// eslint-disable-next-line import/no-extraneous-dependencies
import { PermissionService } from '@server/selfhosted/platform.module';
import { eq, and, ilike, or, desc, like, sql, inArray, not } from 'drizzle-orm';
import { count } from 'drizzle-orm';
import { buildIlikePattern } from '@server/common/utils/escape-like';
import { finalVideos, scripts, products, characters, consistencyChecks } from '@server/database/schema';
import type {
  FinalVideo,
  FinalVideoStatus,
  FinalVideoListQuery,
  FinalVideoShotMaterial,
  FinalVideoPrecheckDetail,
  ListResponse,
  MasterStructure,
  ConsistencyCheckSummary,
} from '@shared/api.interface';
import {
  FINAL_VIDEO_STATUSES,
  isFinalVideoStatus,
  resolveMarket,
  DEFAULT_MARKET,
} from '@shared/api.interface';
import { CreateFinalVideoDto } from './dto/create-final-video.dto';
import { UpdateFinalVideoDraftConfigDto } from './dto/update-final-video-draft-config.dto';
import { safeDateIso } from '@server/common/utils/date';
import { OperationLogService } from '../operation-logs/operation-log.service';
import {
  normalizeLocalization,
  normalizeMasterStructure,
} from '@server/common/normalize/jsonb-normalize';

const PROCESSING_STATUSES: readonly FinalVideoStatus[] = [
  'queued',
  'prechecking',
  'processing',
];

const TERMINAL_STATUSES: readonly FinalVideoStatus[] = [
  'succeeded',
  'failed',
  'canceled',
];

@Injectable()
export class FinalVideosCrudService {
  private readonly logger = new Logger(FinalVideosCrudService.name);

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly operationLogService: OperationLogService,
    private readonly permissionService: PermissionService,
  ) {}

  private async isAdmin(): Promise<boolean> {
    const permData = await this.permissionService.getUserPermissions({});
    if (!permData || !permData.roles || permData.roles.length === 0) return false;
    return permData.roles.includes('admin');
  }

  /**
   * 批量回填最近一次一致性自查摘要（按 scriptCode 关联）
   * 查询失败时降级为不回填，不影响主列表/详情
   */
  private async fillLastConsistencyChecks(items: FinalVideo[]): Promise<FinalVideo[]> {
    if (items.length === 0) return items;

    const scriptCodes = [...new Set(items.map((v) => v.scriptCode).filter((c) => c))];
    if (scriptCodes.length === 0) return items;

    try {
      // 1. 通过 scripts.code → scripts.id 映射
      const scriptRows = await this.db
        .select({ id: scripts.id, code: scripts.code })
        .from(scripts)
        .where(inArray(scripts.code, scriptCodes));

      if (scriptRows.length === 0) return items;

      const scriptIdToCode = new Map<string, string>();
      const scriptIds: string[] = [];
      for (const r of scriptRows) {
        scriptIdToCode.set(r.id, r.code);
        scriptIds.push(r.id);
      }

      // 2. 用 ROW_NUMBER() 取每个 script_id 最新一条自查
      const scriptIdsSql = sql.join(
        scriptIds.map((id) => sql`${id}::uuid`),
        sql`, `,
      );
      type CheckRow = {
        id: string;
        script_id: string;
        overall_score: number;
        character_consistency_score: number;
        product_consistency_score: number;
        script_alignment_score: number;
        image_quality_score: number;
        status: string;
        detail: unknown;
        _created_at: Date;
      };
      const query = sql`
        SELECT id, script_id, overall_score, character_consistency_score,
               product_consistency_score, script_alignment_score,
               image_quality_score, status, detail, _created_at
        FROM (
          SELECT cc.id, cc.script_id, cc.overall_score, cc.character_consistency_score,
                 cc.product_consistency_score, cc.script_alignment_score,
                 cc.image_quality_score, cc.status, cc.detail, cc._created_at,
                 ROW_NUMBER() OVER (PARTITION BY cc.script_id ORDER BY cc._created_at DESC) AS rn
          FROM consistency_checks cc
          WHERE cc.script_id = ANY(ARRAY[${scriptIdsSql}])
        ) sub
        WHERE rn = 1
      `;
      const result = await this.db.execute(query);
      const checkRows = result as unknown as CheckRow[];

      const codeToSummary = new Map<string, ConsistencyCheckSummary>();
      for (const row of checkRows) {
        const code = scriptIdToCode.get(row.script_id);
        if (!code) continue;
        const detail = (row.detail && typeof row.detail === 'object')
          ? (row.detail as Record<string, unknown>)
          : {};
        const checkLevelRaw = detail.checkLevel;
        const checkLevel: 'image' | 'video' =
          checkLevelRaw === 'image' || checkLevelRaw === 'video' ? checkLevelRaw : 'image';
        const summary: ConsistencyCheckSummary = {
          id: row.id,
          overallScore: Number(row.overall_score),
          characterConsistencyScore: Number(row.character_consistency_score),
          productConsistencyScore: Number(row.product_consistency_score),
          scriptAlignmentScore: Number(row.script_alignment_score),
          imageQualityScore: Number(row.image_quality_score),
          status: row.status as ConsistencyCheckSummary['status'],
          checkLevel,
          canSubmit: Boolean(detail.canSubmit),
          createdAt: new Date(row._created_at).toISOString(),
        };
        if (typeof detail.videoConsistencyScore === 'number') {
          summary.videoConsistencyScore = detail.videoConsistencyScore;
        }
        codeToSummary.set(code, summary);
      }

      return items.map((v) => {
        const summary = v.scriptCode ? codeToSummary.get(v.scriptCode) : undefined;
        if (!summary) return v;
        return { ...v, lastConsistencyCheck: summary };
      });
    } catch (err) {
      this.logger.warn(
        `回填一致性自查摘要失败，跳过: ${err instanceof Error ? err.message : String(err)}`,
      );
      return items;
    }
  }

  // ====== 纯函数工具 ======

  private mapTransitionStyle(scriptValue: string): string | undefined {
    const validIds = [
      'none', 'fade', 'dissolve', 'zoom', 'push-left',
      'slide-up', 'slide-down', 'blur-fade', 'glitch',
    ] as const;
    if (validIds.includes(scriptValue as typeof validIds[number])) {
      return scriptValue;
    }
    const map: Record<string, string> = {
      '硬切': 'none',
      '淡入淡出': 'fade',
      '叠化': 'dissolve',
      '缩放': 'zoom',
      '左推': 'push-left',
      '上滑': 'slide-up',
      '下滑': 'slide-down',
      '模糊淡入': 'blur-fade',
      '故障风': 'glitch',
    };
    return map[scriptValue] ?? undefined;
  }

  private normalizeSubtitleStyle(scriptValue: string | null | undefined): 'simple' | 'darkbg' | undefined {
    if (!scriptValue) return undefined;
    const v = scriptValue.toLowerCase().trim();
    if (v === 'simple' || v === 'darkbg') return v;
    const map: Record<string, 'simple' | 'darkbg'> = {
      '默认': 'simple',
      '简洁': 'simple',
      '黑底': 'darkbg',
      '深色背景': 'darkbg',
    };
    return map[v] ?? undefined;
  }

  private parsePrecheckDetail(raw: unknown): FinalVideoPrecheckDetail {
    const defaultDetail: FinalVideoPrecheckDetail = {
      passed: false,
      totalShots: 0,
      readyShots: 0,
      missingVideoShots: [],
      missingAudioShots: [],
      missingSubtitleShots: [],
      resolutionMismatch: [],
      aspectRatioMismatch: [],
      warnings: [],
    };
    if (!raw || typeof raw !== 'object') return defaultDetail;
    const obj = raw as Record<string, unknown>;
    try {
      return {
        ...defaultDetail,
        passed: Boolean(obj.passed),
        totalShots: Number(obj.totalShots ?? 0),
        readyShots: Number(obj.readyShots ?? 0),
        missingVideoShots: Array.isArray(obj.missingVideoShots)
          ? obj.missingVideoShots.map((v: unknown) => String(v ?? ''))
          : [],
        missingAudioShots: Array.isArray(obj.missingAudioShots)
          ? obj.missingAudioShots.map((v: unknown) => String(v ?? ''))
          : [],
        missingSubtitleShots: Array.isArray(obj.missingSubtitleShots)
          ? obj.missingSubtitleShots.map((v: unknown) => String(v ?? ''))
          : [],
        resolutionMismatch: Array.isArray(obj.resolutionMismatch)
          ? obj.resolutionMismatch.map((v: unknown) => String(v ?? ''))
          : [],
        aspectRatioMismatch: Array.isArray(obj.aspectRatioMismatch)
          ? obj.aspectRatioMismatch.map((v: unknown) => String(v ?? ''))
          : [],
        warnings: Array.isArray(obj.warnings)
          ? obj.warnings.map((v: unknown) => String(v ?? ''))
          : [],
      };
    } catch (err) {
      this.logger.error('解析 precheckDetail 失败，使用默认值', err instanceof Error ? err.stack : String(err));
      return defaultDetail;
    }
  }

  private parseShotMaterials(raw: unknown): FinalVideoShotMaterial[] {
    if (!Array.isArray(raw)) return [];
    try {
      return raw.map((item: unknown) => {
        const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
        const statusVal = obj.status;
        const validStatuses: FinalVideoShotMaterial['status'][] = [
          'ready', 'missing_video', 'missing_audio', 'missing_subtitle',
        ];
        const status = validStatuses.includes(statusVal as FinalVideoShotMaterial['status'])
          ? (statusVal as FinalVideoShotMaterial['status'])
          : 'missing_video';
        return {
          shotNo: String(obj.shotNo ?? ''),
          videoTaskId: String(obj.videoTaskId ?? ''),
          videoUrl: String(obj.videoUrl ?? ''),
          audioUrl: String(obj.audioUrl ?? ''),
          subtitle: String(obj.subtitle ?? ''),
          subtitleChinese: String(obj.subtitleChinese ?? ''),
          duration: String(obj.duration ?? ''),
          audioDuration: Number(obj.audioDuration ?? 0),
          status,
          highlights: Array.isArray(obj.highlights) ? (obj.highlights as string[]) : undefined,
          stickers: Array.isArray(obj.stickers)
            ? (obj.stickers as Array<Record<string, unknown>>).map((s) => ({
                type: (s.type as 'price' | 'badge' | 'bubble') ?? 'badge',
                text: String(s.text ?? ''),
                position: (s.position as 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | 'center') ?? 'top-right',
                startFrame: typeof s.startFrame === 'number' ? s.startFrame : undefined,
                durationFrames: typeof s.durationFrames === 'number' ? s.durationFrames : undefined,
              }))
            : undefined,
        };
      });
    } catch (err) {
      this.logger.error('解析 shotMaterials 失败，返回空数组', err instanceof Error ? err.stack : String(err));
      return [];
    }
  }

  /**
   * 公共封装：供外部（如 renderer 转存外部素材时）解析 shot_materials 原始 jsonb
   * 内部复用私有 parseShotMaterials 逻辑，保持解析规则一致。
   */
  parseShotMaterialsForUpgrade(raw: unknown): FinalVideoShotMaterial[] {
    return this.parseShotMaterials(raw);
  }

  private async generateTaskNo(): Promise<string> {
    const now = new Date();
    const year = String(now.getFullYear()).slice(-2);
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    const datePart = `${year}${month}${day}`;
    const prefix = `FINAL-${datePart}-`;

    const result = await this.db
      .select({ taskNo: finalVideos.taskNo })
      .from(finalVideos)
      .where(like(finalVideos.taskNo, `${prefix}%`))
      .orderBy(desc(finalVideos.taskNo))
      .limit(1);

    let seq = 1;
    if (result.length > 0 && result[0].taskNo) {
      const parts = result[0].taskNo.split('-');
      const lastSeq = Number(parts[parts.length - 1]);
      if (!Number.isNaN(lastSeq)) {
        seq = lastSeq + 1;
      }
    }

    return `${prefix}${String(seq).padStart(3, '0')}`;
  }

  private rowToFinalVideo(row: typeof finalVideos.$inferSelect): FinalVideo {
    const status = isFinalVideoStatus(row.status) ? row.status : 'queued';

    const precheckDetail: FinalVideoPrecheckDetail = this.parsePrecheckDetail(row.precheckDetail);
    const shotMaterials: FinalVideoShotMaterial[] = this.parseShotMaterials(row.shotMaterials);

    return {
      id: row.id,
      taskNo: row.taskNo,
      productCode: row.productCode,
      productName: row.productName,
      scriptCode: row.scriptCode,
      scriptName: row.scriptName,
      characterId: row.characterId ?? undefined,
      characterName: row.characterName,
      status,
      progress: row.progress,
      totalShots: row.totalShots,
      resolution: row.resolution,
      aspectRatio: row.aspectRatio,
      duration: row.duration,
      fileSize: row.fileSize,
      resultUrl: row.resultUrl,
      thumbnailUrl: row.thumbnailUrl,
      showChineseSubtitle: row.showChineseSubtitle,
      bgmEnabled: row.bgmEnabled,
      bgmTrackId: row.bgmTrackId ?? undefined,
      bgmVolume: row.bgmVolume !== null && row.bgmVolume !== undefined ? Number(row.bgmVolume) : undefined,
      bgmDucking: row.bgmDucking ?? undefined,
      subtitleStyle: this.normalizeSubtitleStyle(row.subtitleStyle),
      shotOrder: row.shotOrder ?? undefined,
      transitionStyle: row.transitionStyle,
      subtitleAnimation: row.subtitleAnimation ?? undefined,
      enableKenBurns: row.enableKenBurns ?? undefined,
      colorPreset: row.colorPreset ?? undefined,
      showStickers: row.showStickers ?? undefined,
      showProgressBar: row.showProgressBar ?? undefined,
      showBrandWatermark: row.showBrandWatermark ?? undefined,
      crf: row.crf ?? undefined,
      ttsVoiceId: row.ttsVoiceId ?? undefined,
      subtitlePosition: row.subtitlePosition as 'top' | 'middle' | 'bottom',
      subtitleHighlightColor: row.subtitleHighlightColor as 'gold' | 'red' | 'white' | 'yellow',
      errorMessage: row.errorMessage,
      precheckDetail,
      shotMaterials,
      market: row.market,
      coverType: (row.coverType as 'auto' | 'custom' | 'ai') ?? 'auto',
      coverCustomUrl: row.coverCustomUrl ?? '',
      coverAiText: row.coverAiText ?? '',
      presetName: row.presetName ?? 'default',
      publishTitle: row.publishTitle ?? undefined,
      publishCaption: row.publishCaption ?? undefined,
      publishHashtags: (row.publishHashtags as unknown as string[]) ?? undefined,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      completedAt: safeDateIso(row.completedAt),
      resultUnavailable: this.isPresignedUrlExpired(row.resultUrl),
    };
  }

  /**
   * 判断预签名 URL 是否已过期（含 X-Amz-Expires 参数）
   * 非预签名 URL 返回 false
   */
  private isPresignedUrlExpired(url: string): boolean {
    if (!url) return false;
    if (!url.includes('X-Amz-Expires') && !url.includes('r2.cloudflarestorage.com')) {
      return false;
    }
    try {
      const urlObj = new URL(url);
      const amzDate = urlObj.searchParams.get('X-Amz-Date');
      const expiresStr = urlObj.searchParams.get('X-Amz-Expires');
      if (!amzDate || !expiresStr) {
        // 有预签名特征但无过期参数，保守认为可用
        return false;
      }
      const expires = Number(expiresStr);
      if (!Number.isFinite(expires) || expires <= 0) return false;
      // X-Amz-Date 格式: YYYYMMDDTHHMMSSZ
      const year = Number(amzDate.slice(0, 4));
      const month = Number(amzDate.slice(4, 6)) - 1;
      const day = Number(amzDate.slice(6, 8));
      const hour = Number(amzDate.slice(9, 11));
      const minute = Number(amzDate.slice(11, 13));
      const second = Number(amzDate.slice(13, 15));
      const startTime = Date.UTC(year, month, day, hour, minute, second);
      if (Number.isNaN(startTime)) return false;
      const expireTime = startTime + expires * 1000;
      return Date.now() > expireTime;
    } catch {
      return false;
    }
  }

  // ====== CRUD：查询 ======

  async list(
    query: FinalVideoListQuery,
    userId: string,
  ): Promise<ListResponse<FinalVideo>> {
    const page = query.page ?? 1;
    const pageSize = Math.min(query.pageSize ?? 20, 100);

    const whereConditions = [];
    const isAdmin = await this.isAdmin();
    if (!isAdmin) {
      whereConditions.push(sql`(${finalVideos.createdBy}).user_id = ${userId}`);
    }
    if (query.status && Array.isArray(query.status) && query.status.length > 0) {
      whereConditions.push(inArray(finalVideos.status, query.status));
    }
    if (query.productCode) {
      whereConditions.push(eq(finalVideos.productCode, query.productCode));
    }
    if (query.scriptCode) {
      whereConditions.push(eq(finalVideos.scriptCode, query.scriptCode));
    }
    if (query.keyword) {
      const kw = buildIlikePattern(query.keyword);
      whereConditions.push(
        or(
          ilike(finalVideos.taskNo, kw),
          ilike(finalVideos.scriptCode, kw),
          ilike(finalVideos.productName, kw),
        ),
      );
    }

    const where = whereConditions.length > 0 ? and(...whereConditions) : undefined;

    const [rows, totalResult] = await Promise.all([
      this.db
        .select()
        .from(finalVideos)
        .where(where)
        .orderBy(desc(finalVideos.createdAt))
        .limit(pageSize)
        .offset((page - 1) * pageSize),
      this.db
        .select({ count: count() })
        .from(finalVideos)
        .where(where),
    ]);

    const items: FinalVideo[] = rows.map((row) => this.rowToFinalVideo(row));

    const filledItems = await this.fillLastConsistencyChecks(items);

    return {
      items: filledItems,
      total: Number(totalResult[0]?.count ?? 0),
    };
  }

  async detail(
    id: string,
    userId?: string,
  ): Promise<FinalVideo> {
    const rows = await this.db
      .select()
      .from(finalVideos)
      .where(eq(finalVideos.id, id))
      .limit(1);
    if (rows.length === 0) {
      throw new NotFoundException('成片任务不存在');
    }
    const isAdmin = await this.isAdmin();
    if (userId && !isAdmin) {
      if (rows[0].createdBy !== userId) {
        throw new ForbiddenException('无权查看该成片任务');
      }
    }
    const video = this.rowToFinalVideo(rows[0]);
    const [filled] = await this.fillLastConsistencyChecks([video]);
    return filled;
  }

  async getByScriptCode(
    scriptCode: string,
    userId: string,
  ): Promise<FinalVideo | null> {
    const isAdmin = await this.isAdmin();
    const ownerFilter = isAdmin
      ? sql.raw('1=1')
      : sql`(${finalVideos.createdBy}).user_id = ${userId}`;
    const rows = await this.db
      .select()
      .from(finalVideos)
      .where(and(eq(finalVideos.scriptCode, scriptCode), ownerFilter))
      .orderBy(desc(finalVideos.createdAt))
      .limit(1);
    if (rows.length === 0) return null;
    return this.rowToFinalVideo(rows[0]);
  }

  /**
   * 内部用：获取原始行数据，供 renderer service 使用
   */
  async getCurrentRow(taskId: string): Promise<typeof finalVideos.$inferSelect | null> {
    const rows = await this.db
      .select()
      .from(finalVideos)
      .where(eq(finalVideos.id, taskId))
      .limit(1);
    return rows[0] ?? null;
  }

  // ====== CRUD：创建 ======

  async create(dto: CreateFinalVideoDto, userId: string): Promise<FinalVideo> {
    // 预设应用：tiktok-hd 自动套用一套 TikTok 高清优化配置
    // 用户显式传入的字段优先级高于预设
    if (dto.presetName === 'tiktok-hd') {
      const presetDefaults = {
        resolution: '1080p' as const,
        colorPreset: 'vivid' as const,
        bgmEnabled: true,
        bgmTrackId: 'upbeat-pop' as const,
        subtitleAnimation: 'pop' as const,
        crf: 20,
        enableKenBurns: true,
        bgmDucking: true,
      };
      const merged = { ...presetDefaults, ...dto };
      dto = merged as CreateFinalVideoDto;
    }

    // 查找脚本
    const scriptRows = await this.db
      .select()
      .from(scripts)
      .where(eq(scripts.code, dto.scriptCode))
      .limit(1);
    if (scriptRows.length === 0) {
      throw new BadRequestException('脚本不存在');
    }
    const script = scriptRows[0];

    // 查找产品
    const productRows = await this.db
      .select({ code: products.code, name: products.name })
      .from(products)
      .where(eq(products.code, script.relatedProductCode))
      .limit(1);

    const productCode = productRows[0]?.code ?? script.relatedProductCode;
    const productName = productRows[0]?.name ?? script.relatedProductCode;

    let finalCharacterId: string | undefined;
    let finalCharacterName: string | undefined;
    if (script.characterId) {
      const charRows = await this.db
        .select({ id: characters.id, name: characters.name })
        .from(characters)
        .where(eq(characters.id, script.characterId))
        .limit(1);
      if (charRows.length > 0) {
        finalCharacterId = charRows[0].id;
        finalCharacterName = script.characterName ?? charRows[0].name;
      }
    }

    const taskNo = await this.generateTaskNo();

    const insertRows = await this.db
      .insert(finalVideos)
      .values({
        taskNo,
        productCode,
        productName,
        scriptCode: script.code,
        scriptName: script.title,
        characterId: finalCharacterId,
        characterName: finalCharacterName ?? '',
        status: 'queued',
        progress: 0,
        totalShots: 0,
        resolution: dto.resolution ?? '1080p',
        aspectRatio: '9:16',
        duration: '',
        fileSize: 0,
        resultUrl: '',
        thumbnailUrl: '',
        showChineseSubtitle: dto.showChineseSubtitle ?? false,
        bgmEnabled: dto.bgmEnabled ?? true,
        bgmUrl: '', // deprecated: 废弃字段，保留空串兼容数据库 notNull 约束
        bgmTrackId: dto.bgmTrackId ?? 'upbeat-pop',
        bgmVolume: dto.bgmVolume !== undefined ? String(dto.bgmVolume / 100) : undefined,
        bgmDucking: dto.bgmDucking ?? true,
        subtitleStyle: dto.subtitleStyle ?? this.normalizeSubtitleStyle(
          normalizeLocalization(script.localization).subtitleStyle,
        ),
        shotOrder: dto.shotOrder,
        transitionStyle: dto.transitionStyle ?? this.mapTransitionStyle(
          normalizeMasterStructure(script.masterStructure).transitionStyle,
        ) ?? 'fade',
        subtitleAnimation: dto.subtitleAnimation
          // subtitleAnimation 是旧数据扩展字段，不在 Localization 主 interface 中，
          // normalize 后仍在 rest 里，强制读取并兜底为 'fade'
          ?? (String((normalizeLocalization(script.localization) as unknown as Record<string, unknown>).subtitleAnimation ?? '') || 'fade'),
        enableKenBurns: dto.enableKenBurns ?? (
          (normalizeMasterStructure(script.masterStructure) as MasterStructure & { kenBurns?: boolean }).kenBurns !== false
        ),
        colorPreset: dto.colorPreset ?? 'vivid',
        showStickers: dto.showStickers ?? true,
        showProgressBar: dto.showProgressBar ?? false,
        showBrandWatermark: dto.showBrandWatermark ?? false,
        crf: dto.crf ?? 20,
        errorMessage: '',
        // 空对象写入 jsonb 列：drizzle jsonb 接受 Record<string, unknown>，空对象是合法初值
        precheckDetail: {} as unknown as Record<string, unknown>,
        market: (() => {
          const m = resolveMarket(script.market);
          if (!script.market) {
            this.logger.warn(`[final-video] 脚本 scriptCode=${script.code} market 为空，兜底使用 ${DEFAULT_MARKET}`);
          }
          return m;
        })(),
        ttsVoiceId: dto.ttsVoiceId,
        subtitlePosition: dto.subtitlePosition ?? 'bottom',
        subtitleHighlightColor: dto.subtitleHighlightColor ?? 'gold',
        presetName: dto.presetName ?? 'default',
        coverType: 'auto',
        coverCustomUrl: '',
        coverAiText: '',
        publishTitle: script.publishTitle || '',
        publishCaption: script.publishCaption || '',
        publishHashtags: (script.publishHashtags as unknown as string[]) || [],
      })
      .returning();

    const record = this.rowToFinalVideo(insertRows[0]);

    void this.operationLogService.create({
      module: 'final_video',
      action: 'create',
      targetType: 'final_video',
      targetCode: taskNo,
      targetName: `${script.code}成片`,
      detail: `创建成片任务，脚本：${script.code}`,
      status: 'success',
      operatorId: userId,
    });

    return record;
  }

  // ====== CRUD：更新草稿剪辑配置 ======

  async updateDraftConfig(
    id: string,
    dto: UpdateFinalVideoDraftConfigDto,
    userId: string,
  ): Promise<FinalVideo> {
    const existing = await this.db
      .select()
      .from(finalVideos)
      .where(eq(finalVideos.id, id))
      .limit(1);
    if (existing.length === 0) {
      throw new NotFoundException('成片任务不存在');
    }

    const isAdmin = await this.isAdmin();
    if (!isAdmin && existing[0].createdBy !== userId) {
      throw new ForbiddenException('无权修改该成片任务');
    }

    const patch: Partial<typeof finalVideos.$inferInsert> = {};

    if (dto.showChineseSubtitle !== undefined) {
      patch.showChineseSubtitle = dto.showChineseSubtitle;
    }
    if (dto.bgmEnabled !== undefined) {
      patch.bgmEnabled = dto.bgmEnabled;
    }
    if (dto.transitionStyle !== undefined) {
      patch.transitionStyle = dto.transitionStyle;
    }
    if (dto.resolution !== undefined) {
      patch.resolution = dto.resolution;
    }
    if (dto.bgmTrackId !== undefined) {
      patch.bgmTrackId = dto.bgmTrackId;
    }
    if (dto.bgmVolume !== undefined) {
      patch.bgmVolume = String(dto.bgmVolume / 100);
    }
    if (dto.bgmDucking !== undefined) {
      patch.bgmDucking = dto.bgmDucking;
    }
    if (dto.subtitleStyle !== undefined) {
      patch.subtitleStyle = dto.subtitleStyle;
    }
    if (dto.subtitlePosition !== undefined) {
      patch.subtitlePosition = dto.subtitlePosition;
    }
    if (dto.subtitleAnimation !== undefined) {
      patch.subtitleAnimation = dto.subtitleAnimation;
    }
    if (dto.subtitleHighlightColor !== undefined) {
      patch.subtitleHighlightColor = dto.subtitleHighlightColor;
    }
    if (dto.enableKenBurns !== undefined) {
      patch.enableKenBurns = dto.enableKenBurns;
    }
    if (dto.colorPreset !== undefined) {
      patch.colorPreset = dto.colorPreset;
    }
    if (dto.showStickers !== undefined) {
      patch.showStickers = dto.showStickers;
    }
    if (dto.showProgressBar !== undefined) {
      patch.showProgressBar = dto.showProgressBar;
    }
    if (dto.showBrandWatermark !== undefined) {
      patch.showBrandWatermark = dto.showBrandWatermark;
    }
    if (dto.crf !== undefined) {
      patch.crf = dto.crf;
    }
    if (dto.shotOrder !== undefined) {
      patch.shotOrder = dto.shotOrder;
    }
    if (dto.ttsVoiceId !== undefined) {
      patch.ttsVoiceId = dto.ttsVoiceId;
    }
    if (dto.presetName !== undefined) {
      patch.presetName = dto.presetName;
    }

    if (Object.keys(patch).length === 0) {
      return this.rowToFinalVideo(existing[0]);
    }

    patch.updatedAt = new Date();
    patch.updatedBy = userId;

    const updated = await this.db
      .update(finalVideos)
      .set(patch)
      .where(eq(finalVideos.id, id))
      .returning();

    if (updated.length === 0) {
      throw new NotFoundException('成片任务不存在');
    }

    return this.rowToFinalVideo(updated[0]);
  }

  // ====== CRUD：状态管理 ======

  async retry(id: string, userId: string): Promise<FinalVideo> {
    const rows = await this.db
      .select()
      .from(finalVideos)
      .where(eq(finalVideos.id, id))
      .limit(1);
    if (rows.length === 0) {
      throw new NotFoundException('成片任务不存在');
    }
    const isAdmin = await this.isAdmin();
    if (!isAdmin) {
      if (rows[0].createdBy !== userId) {
        throw new ForbiddenException('无权重试该成片任务');
      }
    }
    const row = rows[0];

    if (!TERMINAL_STATUSES.includes(row.status as FinalVideoStatus) && row.status !== 'canceled') {
      throw new BadRequestException('只有终态任务才能重试');
    }

    const updatedRows = await this.db
      .update(finalVideos)
      .set({
        status: 'queued',
        progress: 0,
        errorMessage: '',
        completedAt: null,
      })
      .where(eq(finalVideos.id, id))
      .returning();

    const record = this.rowToFinalVideo(updatedRows[0]);

    void this.operationLogService.create({
      module: 'final_video',
      action: 'retry',
      targetType: 'final_video',
      targetCode: record.taskNo,
      targetName: `${record.scriptCode}成片`,
      detail: `重试成片任务`,
      status: 'success',
      operatorId: userId,
    });

    return record;
  }

  async cancel(id: string, userId: string): Promise<FinalVideo> {
    const rows = await this.db
      .select()
      .from(finalVideos)
      .where(eq(finalVideos.id, id))
      .limit(1);
    if (rows.length === 0) {
      throw new NotFoundException('成片任务不存在');
    }
    const isAdmin = await this.isAdmin();
    if (!isAdmin) {
      if (rows[0].createdBy !== userId) {
        throw new ForbiddenException('无权取消该成片任务');
      }
    }
    const row = rows[0];

    if (!PROCESSING_STATUSES.includes(row.status as FinalVideoStatus)) {
      throw new BadRequestException('只有排队中或处理中的任务才能取消');
    }

    const updatedRows = await this.db
      .update(finalVideos)
      .set({
        status: 'canceled',
        errorMessage: '用户取消',
        completedAt: new Date(),
      })
      .where(eq(finalVideos.id, id))
      .returning();

    const record = this.rowToFinalVideo(updatedRows[0]);

    void this.operationLogService.create({
      module: 'final_video',
      action: 'cancel',
      targetType: 'final_video',
      targetCode: record.taskNo,
      targetName: `${record.scriptCode}成片`,
      detail: `取消成片任务`,
      status: 'success',
      operatorId: userId,
    });

    return record;
  }

  async remove(id: string, userId: string): Promise<void> {
    const rows = await this.db
      .select()
      .from(finalVideos)
      .where(eq(finalVideos.id, id))
      .limit(1);
    if (rows.length === 0) {
      throw new NotFoundException('成片任务不存在');
    }
    const isAdmin = await this.isAdmin();
    if (!isAdmin) {
      if (rows[0].createdBy !== userId) {
        throw new ForbiddenException('无权删除该成片任务');
      }
    }
    const row = rows[0];

    if (PROCESSING_STATUSES.includes(row.status as FinalVideoStatus)) {
      throw new ConflictException('成片任务正在处理中，无法删除，请等待任务完成或先取消');
    }

    await this.db.delete(finalVideos).where(eq(finalVideos.id, id));

    void this.operationLogService.create({
      module: 'final_video',
      action: 'delete',
      targetType: 'final_video',
      targetCode: row.taskNo,
      targetName: `${row.scriptCode}成片`,
      detail: `删除成片任务`,
      status: 'success',
      operatorId: userId,
    });
  }

  // ====== 供 Renderer Service 调用的内部更新方法 ======

  /**
   * 检查任务是否已处于终态（succeeded/failed/canceled）
   * 终态任务禁止再次变更状态，防止 cancel 后被 processTask 改回 processing/succeeded
   */
  async isTerminalStatus(taskId: string): Promise<boolean> {
    const row = await this.getCurrentRow(taskId);
    if (!row) return true;
    return TERMINAL_STATUSES.includes(row.status as FinalVideoStatus);
  }

  /**
   * 原子抢占任务：status=queued 时更新为 prechecking，返回是否抢占成功
   * 防止并发重复触发 processTask 导致双跑
   */
  async tryAcquireTask(taskId: string): Promise<boolean> {
    const updated = await this.db
      .update(finalVideos)
      .set({ status: 'prechecking', progress: 0, updatedAt: new Date() })
      .where(and(eq(finalVideos.id, taskId), eq(finalVideos.status, 'queued')))
      .returning({ id: finalVideos.id });
    return updated.length > 0;
  }

  async updateStatus(taskId: string, status: FinalVideoStatus, progress: number): Promise<boolean> {
    const updated = await this.db
      .update(finalVideos)
      .set({ status, progress, updatedAt: new Date() })
      .where(and(
        eq(finalVideos.id, taskId),
        not(inArray(finalVideos.status, TERMINAL_STATUSES as string[])),
      ))
      .returning({ id: finalVideos.id });
    return updated.length > 0;
  }

  async updateProgress(taskId: string, progress: number): Promise<boolean> {
    const updated = await this.db
      .update(finalVideos)
      .set({ progress, updatedAt: new Date() })
      .where(and(
        eq(finalVideos.id, taskId),
        not(inArray(finalVideos.status, TERMINAL_STATUSES as string[])),
      ))
      .returning({ id: finalVideos.id });
    return updated.length > 0;
  }

  async failTask(taskId: string, errorMessage: string): Promise<boolean> {
    const updated = await this.db
      .update(finalVideos)
      .set({
        status: 'failed',
        errorMessage,
        progress: 0,
        completedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(and(
        eq(finalVideos.id, taskId),
        not(inArray(finalVideos.status, TERMINAL_STATUSES as string[])),
      ))
      .returning({ id: finalVideos.id });
    if (updated.length > 0) {
      this.logger.log(`[成片失败] ${taskId}: ${errorMessage}`);
      return true;
    }
    this.logger.warn(`[成片失败跳过-已终态] ${taskId}`);
    return false;
  }

  async succeedTask(
    taskId: string,
    data: {
      resultUrl: string;
      thumbnailUrl: string;
      duration: string;
      fileSize: number;
    },
  ): Promise<boolean> {
    const updated = await this.db
      .update(finalVideos)
      .set({
        status: 'succeeded',
        progress: 100,
        resultUrl: data.resultUrl,
        thumbnailUrl: data.thumbnailUrl,
        duration: data.duration,
        fileSize: data.fileSize,
        completedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(finalVideos.id, taskId))
      .returning({ id: finalVideos.id });
    if (updated.length > 0) {
      this.logger.log(`[成片成功] ${taskId}`);
      return true;
    }
    this.logger.warn(`[成片成功跳过-已终态] ${taskId}`);
    return false;
  }

  async updatePrecheckDetail(taskId: string, detail: FinalVideoPrecheckDetail, totalShots: number): Promise<void> {
    await this.db
      .update(finalVideos)
      .set({
        // FinalVideoPrecheckDetail → jsonb 列写入：结构兼容 TS 类型不互通
        precheckDetail: detail as unknown as Record<string, unknown>,
        totalShots,
        updatedAt: new Date(),
      })
      .where(eq(finalVideos.id, taskId));
  }

  async updateShotMaterials(taskId: string, materials: FinalVideoShotMaterial[]): Promise<void> {
    await this.db
      .update(finalVideos)
      .set({
        // FinalVideoShotMaterial[] → jsonb 列写入：结构兼容 TS 类型不互通
        shotMaterials: materials as unknown as Record<string, unknown>[],
        updatedAt: new Date(),
      })
      .where(eq(finalVideos.id, taskId));
  }

  toFinalVideo(row: typeof finalVideos.$inferSelect): FinalVideo {
    return this.rowToFinalVideo(row);
  }
}
