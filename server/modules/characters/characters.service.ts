import { Inject, Injectable, Logger, NotFoundException, BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import {
  DRIZZLE_DATABASE,
  type PostgresJsDatabase,
  FileService,
} from '@server/selfhosted/platform.module';
// eslint-disable-next-line import/no-extraneous-dependencies
import { PermissionService } from '@server/selfhosted/platform.module';
import { characters, products, scripts, videoTasks, finalVideos, consistencyChecks } from '@server/database/schema';
import { and, count, desc, eq, sql, type SQL } from 'drizzle-orm';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { mkdirSync, rmSync, readFileSync, existsSync, writeFileSync } from 'fs';
import { join } from 'path';
import { randomUUID } from 'crypto';
import { firstValueFrom } from 'rxjs';
import { HttpService } from '@nestjs/axios';
import { OperationLogService } from '../operation-logs/operation-log.service';
import { UnifiedAiService } from '../ai-service/unified-ai.service';
import { MediaTransferService } from '@server/common/utils/media-transfer.service';
import type { CreateCharacterDto } from './dto/create-character.dto';
import type { UpdateCharacterDto } from './dto/update-character.dto';
import type {
  Character,
  CharacterProfile,
  CharacterUploadedImages,
  ListResponse,
  GenerateCharacterResponse,
  GenerateThreeViewResponse,
} from '@shared/api.interface';
import { resolveMarket } from '@shared/api.interface';

const execFileAsync = promisify(execFile);

@Injectable()
export class CharactersService {
  private readonly logger = new Logger(CharactersService.name);

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly operationLogService: OperationLogService,
    private readonly unifiedAiService: UnifiedAiService,
    private readonly httpService: HttpService,
    private readonly fileService: FileService,
    private readonly permissionService: PermissionService,
    private readonly mediaTransferService: MediaTransferService,
  ) {}

  private async isAdmin(): Promise<boolean> {
    const permData = await this.permissionService.getUserPermissions({});
    if (!permData || !permData.roles || permData.roles.length === 0) return false;
    return permData.roles.includes('admin');
  }

  // ====== base64 data URL 上传 ======

  /**
   * 如果 URL 是 base64 data URL（data:image/...），上传到云存储并返回下载 URL；
   * 否则直接返回原 URL。上传失败时记日志并返回原 URL，不抛出异常。
   */
  private async uploadDataUrlIfNeeded(
    url: string,
    fileName: string,
  ): Promise<string> {
    if (!url || !url.startsWith('data:image/')) {
      return url;
    }

    try {
      const match = url.match(/^data:(image\/[a-z0-9.+*-]+);base64,(.*)$/i);
      if (!match) {
        this.logger.warn(`无法解析 data URL，跳过上传: ${fileName}`);
        return url;
      }

      const mimeType: string = match[1];
      const base64Data: string = match[2];
      const buffer: Buffer = Buffer.from(base64Data, 'base64');

      const fileMeta = await this.fileService.upload(buffer, {
        fileName,
        contentType: mimeType,
        upsert: false,
      });

      return fileMeta.downloadURL || url;
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      this.logger.error(
        `上传 base64 图片失败 (${fileName})，降级保留原始 data URL: ${errorMsg}`,
      );
      return url;
    }
  }

  /**
   * 批量上传人物图片字段中的 base64 data URL 和外部 http(s) 临时 URL。
   * - data URL：解析后上传
   * - 外部 http(s) URL：下载后转存到平台存储
   * - 平台内部路径（/app/.../storage/object/）：原样保留
   * 返回转换后的字段对象，可直接用于 insert/update。
   * 转存失败时保留原 URL，不抛出异常。
   */
  private async uploadCharacterImages(
    images: {
      avatar?: string;
      frontImageUrl?: string;
      sideImageUrl?: string;
      backImageUrl?: string;
      threeViewImageUrl?: string;
    },
    namePrefix: string,
  ): Promise<typeof images> {
    const timestamp = Date.now();
    const tasks: Array<Promise<[string, string]>> = [];
    const fieldMap: Record<string, string> = {
      avatar: 'avatar',
      frontImageUrl: 'front',
      sideImageUrl: 'side',
      backImageUrl: 'back',
      threeViewImageUrl: 'threeview',
    };

    for (const [field, label] of Object.entries(fieldMap)) {
      const value = images[field as keyof typeof images];
      if (!value) continue;

      // data URL：走原有的 base64 上传逻辑（uploadDataUrlIfNeeded）
      if (value.startsWith('data:image/')) {
        const ext = value.includes('image/png') ? 'png' : 'jpg';
        const fileName = `${namePrefix}_${label}_${timestamp}.${ext}`;
        tasks.push(
          this.uploadDataUrlIfNeeded(value, fileName).then(
            (uploaded: string): [string, string] => [field, uploaded],
          ),
        );
        continue;
      }

      // 外部 http(s) URL：用 MediaTransferService 转存
      if (this.mediaTransferService.isExternalUrl(value)) {
        const fileName = `${namePrefix}_${label}_${timestamp}`;
        tasks.push(
          this.mediaTransferService
            .transferExternalImage(value, fileName)
            .then((result): [string, string] => {
              if (result?.downloadUrl) {
                return [field, result.downloadUrl];
              }
              this.logger.warn(
                `[人物图外链转存失败，保留原URL] field=${field} url=${value.slice(0, 80)}`,
              );
              return [field, value];
            }),
        );
      }
      // 平台内部路径或其他：不处理，保持原值
    }

    const results = await Promise.all(tasks);
    const output: Record<string, string> = { ...images };
    for (const [field, uploaded] of results) {
      output[field] = uploaded;
    }
    return output as typeof images;
  }

  /**
   * 从结构化 characterProfile 拼出自然语言人物形象描述。
   * 若结构化字段为空，返回空字符串，调用方用 description 兜底。
   */
  buildCharacterProfileDescription(profile: CharacterProfile | undefined): string {
    if (!profile || Object.keys(profile).length === 0) return '';
    const parts: string[] = [];
    if (profile.age) parts.push(`年龄：${profile.age}`);
    if (profile.gender) parts.push(`性别：${profile.gender}`);
    if (profile.ethnicity) parts.push(`种族/肤色：${profile.ethnicity}`);
    if (profile.height) parts.push(`身高：${profile.height}`);
    if (profile.bodyType) parts.push(`体型：${profile.bodyType}`);
    if (profile.hairStyle) parts.push(`发型：${profile.hairStyle}`);
    if (profile.hairColor) parts.push(`发色：${profile.hairColor}`);
    if (profile.occupation) parts.push(`职业：${profile.occupation}`);
    if (profile.outfit) parts.push(`穿着风格：${profile.outfit}`);
    if (profile.vibe) parts.push(`气质风格：${profile.vibe}`);
    if (profile.features && profile.features.length > 0) {
      parts.push(`面部特征：${profile.features.join('、')}`);
    }
    return parts.join('；');
  }

  private toResponse(
    item: typeof characters.$inferSelect,
    extra?: {
      uploadSource: string;
      uploadedImages: CharacterUploadedImages;
    },
  ): Character {
    const profile = (item.characterProfile as CharacterProfile | undefined) ?? {};

    // 派生字段：AI 生成状态
    // - source 为 ai_generated 且无任何图片（avatar/frontImageUrl/threeViewImageUrl 全空）→ 'failed'
    // - ai_generated 且有图 → 'succeeded'
    // - manual → 'manual'（或不传）
    let generationStatus: Character['generationStatus'];
    if (item.source === 'ai_generated') {
      const hasAnyImage = !!(item.avatar?.trim() || item.frontImageUrl?.trim() || item.threeViewImageUrl?.trim());
      generationStatus = hasAnyImage ? 'succeeded' : 'failed';
    } else {
      generationStatus = 'manual';
    }

    return {
      id: item.id,
      code: item.code ?? '',
      name: item.name,
      description: item.description,
      modelInfo: item.modelInfo ?? '',
      country: item.country ?? 'vn',
      featureDescription: item.featureDescription,
      avatar: item.avatar,
      source: item.source,
      uploadSource: (extra?.uploadSource ?? 'ai_generated') as Character['uploadSource'],
      uploadedImages: extra?.uploadedImages ?? {},
      relatedProductCode: item.relatedProductCode,
      relatedScriptCode: item.relatedScriptCode,
      frontImageUrl: item.frontImageUrl,
      sideImageUrl: item.sideImageUrl,
      backImageUrl: item.backImageUrl,
      threeViewImageUrl: item.threeViewImageUrl,
      generationModel: item.generationModel,
      generationPrompt: item.generationPrompt,
      generationError: item.generationError,
      generationStatus,
      isRecommended: item.isRecommended,
      market: item.market,
      styleTags: (item.styleTags as string[] | null) ?? [],
      vibe: item.vibe ?? '',
      characterProfile: profile,
      createdAt: item.createdAt.toISOString(),
      updatedAt: item.updatedAt.toISOString(),
    };
  }

  /**
   * 批量用 raw SQL 补查 upload_source / uploaded_images 字段，
   * 并合并到 Character 返回对象中。
   */
  private async enrichCharactersWithNewFields(
    items: Character[],
  ): Promise<Character[]> {
    if (items.length === 0) return items;
    const ids = items.map((c: Character) => c.id);
    try {
      const idListSql = sql.join(
        ids.map((id: string) => sql`${id}::uuid`),
        sql`, `,
      );
      const rawResult = await this.db.execute(sql`
        SELECT id::text AS id, upload_source, uploaded_images
        FROM characters
        WHERE id = ANY(ARRAY[${idListSql}]::uuid[])
      `);
      const rows = rawResult as unknown as {
        id: string;
        upload_source: string;
        uploaded_images: CharacterUploadedImages | null;
      }[];
      const map = new Map<string, {
        uploadSource: string;
        uploadedImages: CharacterUploadedImages;
      }>();
      for (const row of rows) {
        map.set(row.id, {
          uploadSource: row.upload_source ?? 'ai_generated',
          uploadedImages: row.uploaded_images ?? {},
        });
      }
      return items.map((item: Character) => {
        const info = map.get(item.id);
        if (!info) return item;
        return {
          ...item,
          uploadSource: info.uploadSource as Character['uploadSource'],
          uploadedImages: info.uploadedImages,
        };
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.warn(`补查人物新字段失败，跳过: ${msg}`);
      return items;
    }
  }

  /**
   * 生成下一个人物编号 CHR-xxx（3 位序号，左补零）。
   * 查当前最大 code，序号 +1；表为空返回 CHR-001。
   */
  private async generateNextCode(): Promise<string> {
    const result = await this.db
      .select({ code: characters.code })
      .from(characters)
      .where(sql`code ~ '^CHR-[0-9]+$'`)
      .orderBy(desc(characters.code))
      .limit(1);

    if (result.length === 0 || !result[0].code) {
      return 'CHR-001';
    }
    const match = result[0].code.match(/CHR-(\d+)/);
    const nextNum = match ? parseInt(match[1], 10) + 1 : 1;
    return `CHR-${String(nextNum).padStart(3, '0')}`;
  }

  // ====== 三视图生成 ======

  private buildViewPrompt(
    baseDescription: string,
    viewType: 'front' | 'side' | 'back',
  ): string {
    const viewKeywords: Record<typeof viewType, string> = {
      front:
        'full body front view, facing camera, standing straight, neutral expression',
      side:
        'full body side view, profile view, standing straight, facing left',
      back:
        'full body back view, from behind, standing straight',
    };
    const clothingKeywords =
      'wearing natural everyday clothing, neutral standing pose, '
      + 'full body visible, complete full-body outfit display, '
      + 'no revealing clothing, safe for work';

    return [
      baseDescription,
      viewKeywords[viewType],
      clothingKeywords,
      'studio background, studio lighting, plain white background, '
        + 'photorealistic, high detail',
      'no text, no letters, no symbols, no watermark, no multiple people',
      'Negative constraints: deformed body, extra limbs, distorted proportions, '
        + 'cartoon style, blurry face, multiple people, revealing clothes, nsfw',
    ].filter(Boolean).join(', ');
  }

  private async downloadImage(url: string, destPath: string): Promise<void> {
    const response = await firstValueFrom(
      this.httpService.get(url, { responseType: 'arraybuffer', timeout: 60000 }),
    );
    const buffer = Buffer.from(response.data as ArrayBuffer);
    writeFileSync(destPath, buffer);
  }

  private async composeThreeViewImage(
    frontUrl: string,
    sideUrl: string,
    backUrl: string,
  ): Promise<string> {
    const workDir = join('/tmp', `threeview-${randomUUID()}`);
    mkdirSync(workDir, { recursive: true });

    try {
      const frontPath = join(workDir, 'front.png');
      const sidePath = join(workDir, 'side.png');
      const backPath = join(workDir, 'back.png');
      const labeledFront = join(workDir, 'front_labeled.png');
      const labeledSide = join(workDir, 'side_labeled.png');
      const labeledBack = join(workDir, 'back_labeled.png');
      const outputPath = join(workDir, 'threeview.jpg');

      await Promise.all([
        frontUrl ? this.downloadImage(frontUrl, frontPath) : Promise.resolve(),
        sideUrl ? this.downloadImage(sideUrl, sidePath) : Promise.resolve(),
        backUrl ? this.downloadImage(backUrl, backPath) : Promise.resolve(),
      ]);

      const addLabel = async (
        input: string,
        output: string,
        labelCn: string,
        labelEn: string,
      ): Promise<void> => {
        if (!existsSync(input)) return;
        await execFileAsync('ffmpeg', [
          '-i', input,
          '-vf',
          `drawtext=text='${labelCn}\\n${labelEn}':fontcolor=white:fontsize=28:`
            + `x=(w-text_w)/2:y=h-text_h-20:box=1:boxcolor=black@0.6:boxborderw=10`,
          '-y',
          output,
        ], { timeout: 30000 });
      };

      await Promise.all([
        frontUrl && existsSync(frontPath)
          ? addLabel(frontPath, labeledFront, '正面/正视图', 'Front')
          : Promise.resolve(),
        sideUrl && existsSync(sidePath)
          ? addLabel(sidePath, labeledSide, '侧面/侧视图', 'Side')
          : Promise.resolve(),
        backUrl && existsSync(backPath)
          ? addLabel(backPath, labeledBack, '背面/后视图', 'Back')
          : Promise.resolve(),
      ]);

      const inputs: string[] = [];
      if (frontUrl && existsSync(labeledFront)) inputs.push(labeledFront);
      if (sideUrl && existsSync(labeledSide)) inputs.push(labeledSide);
      if (backUrl && existsSync(labeledBack)) inputs.push(labeledBack);

      if (inputs.length === 0) {
        throw new BadRequestException('没有可拼接的图片');
      }

      const hstackArgs: string[] = [];
      for (const input of inputs) {
        hstackArgs.push('-i', input);
      }
      hstackArgs.push(
        '-filter_complex',
        `hstack=inputs=${inputs.length}`,
        '-q:v', '4',
        '-y',
        outputPath,
      );

      await execFileAsync('ffmpeg', hstackArgs, { timeout: 60000 });

      const buffer = readFileSync(outputPath);
      const base64 = `data:image/jpeg;base64,${buffer.toString('base64')}`;

      // 上传到云存储，返回下载 URL；失败则降级返回 base64
      return this.uploadDataUrlIfNeeded(
        base64,
        `threeview_${randomUUID()}.jpg`,
      );
    } finally {
      rmSync(workDir, { recursive: true, force: true });
    }
  }

  async generateThreeViewImages(
    description: string,
    productCode: string,
    preferredModel?: string,
  ): Promise<GenerateThreeViewResponse> {
    const views: Array<{ key: 'front' | 'side' | 'back'; label: string }> = [
      { key: 'front', label: '正面' },
      { key: 'side', label: '侧面' },
      { key: 'back', label: '背面' },
    ];

    const results: Record<string, string> = {};
    const errors: string[] = [];
    let usedModel = '';

    for (const view of views) {
      const prompt = this.buildViewPrompt(description, view.key);
      try {
        const result = await this.unifiedAiService.callImageGeneration(
          'image_character_three_view',
          prompt,
          { size: '1024x1792', model: preferredModel, productCode },
        );

        if (result.success && result.result) {
          results[view.key] = result.result.url;
          usedModel = result.model ?? preferredModel ?? '';
        }
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        errors.push(`${view.label}: ${errorMsg}`);
      }
    }

    const frontUrl = results.front || '';
    const sideUrl = results.side || '';
    const backUrl = results.back || '';

    let threeViewUrl = '';
    if (frontUrl || sideUrl || backUrl) {
      try {
        threeViewUrl = await this.composeThreeViewImage(
          frontUrl,
          sideUrl,
          backUrl,
        );
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        errors.push(`拼接失败: ${errorMsg}`);
      }
    }

    const hasAnySuccess = Boolean(frontUrl || sideUrl || backUrl);

    return {
      success: hasAnySuccess,
      frontImageUrl: frontUrl || undefined,
      sideImageUrl: sideUrl || undefined,
      backImageUrl: backUrl || undefined,
      threeViewImageUrl: threeViewUrl || undefined,
      model: usedModel || undefined,
      error: errors.length > 0 ? errors.join('；') : undefined,
    };
  }

  async findAll(params?: { market?: string; userId?: string }): Promise<ListResponse<Character>> {
    const { market, userId } = params ?? {};
    const conditions = [];
    if (userId) {
      const isAdmin = await this.isAdmin();
      if (!isAdmin) {
        conditions.push(sql`(${characters.createdBy}).user_id = ${userId}`);
      }
    }
    if (market) conditions.push(eq(characters.market, market));
    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const [itemsResult, totalResult] = await Promise.all([
      this.db
        .select()
        .from(characters)
        .where(whereClause)
        .orderBy(
          desc(characters.isRecommended),
          desc(characters.createdAt),
        ),
      whereClause
        ? this.db.select({ count: count() }).from(characters).where(whereClause)
        : this.db.select({ count: count() }).from(characters),
    ]);

    const baseItems = itemsResult.map((item) => this.toResponse(item));
    const items = await this.enrichCharactersWithNewFields(baseItems);
    return {
      items,
      total: totalResult[0]?.count ?? 0,
    };
  }

  async findOne(id: string, userId?: string): Promise<Character> {
    const conditions = [eq(characters.id, id)];
    if (userId) {
      const isAdmin = await this.isAdmin();
      if (!isAdmin) {
        conditions.push(sql`(${characters.createdBy}).user_id = ${userId}`);
      }
    }
    const result = await this.db.select().from(characters).where(and(...conditions));

    if (result.length === 0) {
      const exists = await this.db.select({ id: characters.id }).from(characters).where(eq(characters.id, id)).limit(1);
      if (exists.length === 0) throw new NotFoundException('人物不存在');
      throw new ForbiddenException('无权查看该人物');
    }

    const baseChar = this.toResponse(result[0]);
    const [enriched] = await this.enrichCharactersWithNewFields([baseChar]);
    return enriched;
  }

  async create(dto: CreateCharacterDto, userId: string): Promise<Character> {
    const uploaded = await this.uploadCharacterImages(
      { avatar: dto.avatar ?? '' },
      dto.name || 'character',
    );

    const nextCode = dto.code && dto.code.trim() !== ''
      ? dto.code.trim()
      : await this.generateNextCode();

    const insertValues: typeof characters.$inferInsert = {
      name: dto.name,
      code: nextCode,
      description: dto.description ?? '',
      modelInfo: dto.modelInfo ?? '',
      country: dto.country ?? 'vn',
      avatar: uploaded.avatar ?? '',
      source: dto.source ?? 'manual',
      relatedProductCode: dto.relatedProductCode && dto.relatedProductCode.trim() !== '' ? dto.relatedProductCode : null,
      relatedScriptCode: dto.relatedScriptCode && dto.relatedScriptCode.trim() !== '' ? dto.relatedScriptCode : null,
      frontImageUrl: '',
      sideImageUrl: '',
      backImageUrl: '',
      threeViewImageUrl: '',
      generationModel: '',
      generationPrompt: '',
      generationError: '',
      featureDescription: dto.featureDescription ?? '',
      isRecommended: dto.isRecommended ?? false,
      market: resolveMarket(dto.market),
      styleTags: Array.isArray(dto.styleTags)
        ? dto.styleTags.filter((t: unknown): t is string => typeof t === 'string')
        : [],
      vibe: dto.vibe ?? '',
      characterProfile: dto.characterProfile ?? {},
      createdBy: userId,
      updatedBy: userId,
    };

    const result = await this.db
      .insert(characters)
      .values(insertValues)
      .returning();

    const createdId = result[0].id;

    // 若为手动上传或混合模式，同步 uploadedImages 中各视角 URL 到对应字段
    // 并用 raw SQL 写入 upload_source / uploaded_images 新列
    if (dto.uploadSource === 'user_upload' || dto.uploadSource === 'mixed' || dto.uploadedImages) {
      const uploaded = (dto.uploadedImages ?? {}) as CharacterUploadedImages;
      const extraSets: SQL[] = [];

      extraSets.push(sql`upload_source = ${dto.uploadSource ?? 'mixed'}::varchar`);
      extraSets.push(
        sql`uploaded_images = ${JSON.stringify(uploaded)}::jsonb`,
      );

      // 同步各视角 URL 到 drizzle 已有列（avatar/front/side/back/three_view）
      const syncSets: Partial<typeof characters.$inferInsert> = {};
      const avatarUrl = uploaded.avatar?.url ?? '';
      if (avatarUrl) syncSets.avatar = avatarUrl;
      if (dto.frontImageUrl !== undefined) syncSets.frontImageUrl = dto.frontImageUrl;
      else if (uploaded.front?.url !== undefined) syncSets.frontImageUrl = uploaded.front.url;
      if (dto.sideImageUrl !== undefined) syncSets.sideImageUrl = dto.sideImageUrl;
      else if (uploaded.side?.url !== undefined) syncSets.sideImageUrl = uploaded.side.url;
      if (dto.backImageUrl !== undefined) syncSets.backImageUrl = dto.backImageUrl;
      else if (uploaded.back?.url !== undefined) syncSets.backImageUrl = uploaded.back.url;
      if (dto.threeViewImageUrl !== undefined) syncSets.threeViewImageUrl = dto.threeViewImageUrl;
      else if (uploaded.three_view?.url !== undefined) syncSets.threeViewImageUrl = uploaded.three_view.url;

      if (Object.keys(syncSets).length > 0) {
        await this.db
          .update(characters)
          .set(syncSets as Partial<typeof characters.$inferInsert>)
          .where(eq(characters.id, createdId));
      }

      const setSql = sql.join(extraSets, sql`, `);
      await this.db.execute(sql`
        UPDATE characters SET ${setSql}
        WHERE id = ${createdId}::uuid
      `);
    }

    // 重新读回确保数据完整
    const afterInsert = await this.db
      .select()
      .from(characters)
      .where(eq(characters.id, createdId));
    const created = this.toResponse(afterInsert[0]);
    const [enrichedCreated] = await this.enrichCharactersWithNewFields([created]);
    void this.operationLogService.create({
      module: '人物形象库',
      action: '新增',
      targetType: '人物',
      targetCode: enrichedCreated.name,
      targetName: created.name,
      detail: `新增人物「${enrichedCreated.name}」`,
      status: 'success',
      operatorId: userId,
    });

    return enrichedCreated;
  }

  async update(id: string, dto: UpdateCharacterDto, userId: string): Promise<Character> {
    const isAdmin = await this.isAdmin();
    if (!isAdmin) {
      const existing = await this.db
        .select({ id: characters.id })
        .from(characters)
        .where(and(
          eq(characters.id, id),
          sql`(${characters.createdBy}).user_id = ${userId}`,
        ))
        .limit(1);
      if (existing.length === 0) {
        const exists = await this.db.select({ id: characters.id }).from(characters).where(eq(characters.id, id)).limit(1);
        if (exists.length === 0) throw new NotFoundException('人物不存在');
        throw new ForbiddenException('无权修改该人物');
      }
    }

    const patch: Partial<typeof characters.$inferInsert> = {};

    if (dto.name !== undefined) patch.name = dto.name;
    if (dto.description !== undefined) patch.description = dto.description;
    if (dto.avatar !== undefined) {
      const uploaded = await this.uploadCharacterImages(
        { avatar: dto.avatar },
        id.slice(0, 8),
      );
      patch.avatar = uploaded.avatar;
    }
    if (dto.source !== undefined) patch.source = dto.source;
    if (dto.relatedProductCode !== undefined) {
      patch.relatedProductCode = dto.relatedProductCode && dto.relatedProductCode.trim() !== ''
        ? dto.relatedProductCode : null;
    }
    if (dto.relatedScriptCode !== undefined) {
      patch.relatedScriptCode = dto.relatedScriptCode && dto.relatedScriptCode.trim() !== ''
        ? dto.relatedScriptCode : null;
    }
    if (dto.isRecommended !== undefined) patch.isRecommended = dto.isRecommended;
    if (dto.market !== undefined) patch.market = dto.market;
    if (dto.styleTags !== undefined) {
      patch.styleTags = Array.isArray(dto.styleTags)
        ? dto.styleTags.filter((t: unknown): t is string => typeof t === 'string')
        : [];
    }
    if (dto.code !== undefined) {
      const trimmed = dto.code.trim();
      if (trimmed !== '') patch.code = trimmed;
    }
    if (dto.modelInfo !== undefined) patch.modelInfo = dto.modelInfo;
    if (dto.country !== undefined) patch.country = dto.country;
    if (dto.vibe !== undefined) patch.vibe = dto.vibe;
    if (dto.characterProfile !== undefined) {
      patch.characterProfile = dto.characterProfile;
    }

    // 各视角 URL 字段（drizzle schema 已有列）
    if (dto.frontImageUrl !== undefined) patch.frontImageUrl = dto.frontImageUrl;
    if (dto.sideImageUrl !== undefined) patch.sideImageUrl = dto.sideImageUrl;
    if (dto.backImageUrl !== undefined) patch.backImageUrl = dto.backImageUrl;
    if (dto.threeViewImageUrl !== undefined) patch.threeViewImageUrl = dto.threeViewImageUrl;

    // raw SQL 新字段：upload_source / uploaded_images
    const needsRawUpdate = dto.uploadSource !== undefined || dto.uploadedImages !== undefined;
    const hasDrizzlePatch = Object.keys(patch).length > 0;

    if (!hasDrizzlePatch && !needsRawUpdate) {
      return this.findOne(id, userId);
    }

    if (hasDrizzlePatch) {
      patch.updatedAt = new Date();
      patch.updatedBy = userId;

      const result = await this.db
        .update(characters)
        .set(patch)
        .where(eq(characters.id, id))
        .returning();

      if (result.length === 0) {
        throw new NotFoundException('人物不存在');
      }
    }

    if (needsRawUpdate) {
      const rawSets: SQL[] = [];
      if (dto.uploadSource !== undefined) {
        rawSets.push(sql`upload_source = ${dto.uploadSource}::varchar`);
      }
      if (dto.uploadedImages !== undefined) {
        rawSets.push(
          sql`uploaded_images = ${JSON.stringify(dto.uploadedImages)}::jsonb`,
        );
        // 若 uploadedImages 中有值且未显式指定各视角 URL，同步一下
        const uploaded = dto.uploadedImages as CharacterUploadedImages;
        const syncSets: Partial<typeof characters.$inferInsert> = {};
        if (uploaded.avatar?.url && dto.avatar === undefined) {
          syncSets.avatar = uploaded.avatar.url;
        }
        if (uploaded.front?.url && dto.frontImageUrl === undefined) {
          syncSets.frontImageUrl = uploaded.front.url;
        }
        if (uploaded.side?.url && dto.sideImageUrl === undefined) {
          syncSets.sideImageUrl = uploaded.side.url;
        }
        if (uploaded.back?.url && dto.backImageUrl === undefined) {
          syncSets.backImageUrl = uploaded.back.url;
        }
        if (uploaded.three_view?.url && dto.threeViewImageUrl === undefined) {
          syncSets.threeViewImageUrl = uploaded.three_view.url;
        }
        if (Object.keys(syncSets).length > 0) {
          await this.db
            .update(characters)
            .set(syncSets as Partial<typeof characters.$inferInsert>)
            .where(eq(characters.id, id));
        }
      }
      rawSets.push(sql`updated_at = CURRENT_TIMESTAMP`);
      rawSets.push(sql`updated_by = ROW(${userId})::user_profile`);
      const setSql = sql.join(rawSets, sql`, `);
      await this.db.execute(sql`
        UPDATE characters SET ${setSql}
        WHERE id = ${id}::uuid
      `);
    }

    const updated = await this.findOne(id, userId);
    void this.operationLogService.create({
      module: '人物形象库',
      action: '编辑',
      targetType: '人物',
      targetCode: updated.name,
      targetName: updated.name,
      detail: `编辑人物「${updated.name}」信息`,
      status: 'success',
      operatorId: userId,
    });

    return updated;
  }

  async remove(id: string, operatorId: string): Promise<{ success: true }> {
    const isAdmin = await this.isAdmin();
    const whereConditions = [eq(characters.id, id)];
    if (!isAdmin) {
      whereConditions.push(sql`(${characters.createdBy}).user_id = ${operatorId}`);
    }
    const existing = await this.db
      .select({ id: characters.id, name: characters.name })
      .from(characters)
      .where(and(...whereConditions))
      .limit(1);
    if (existing.length === 0) {
      const exists = await this.db.select({ id: characters.id }).from(characters).where(eq(characters.id, id)).limit(1);
      if (exists.length === 0) throw new NotFoundException('人物不存在');
      throw new ForbiddenException('无权删除该人物');
    }
    const character = existing[0];

    const result = await this.db
      .delete(characters)
      .where(eq(characters.id, id))
      .returning({ id: characters.id, name: characters.name });

    if (result.length === 0) {
      throw new NotFoundException('人物不存在');
    }

    const deletedName = result[0].name;
    void this.operationLogService.create({
      module: '人物形象库',
      action: '删除',
      targetType: '人物',
      targetCode: deletedName,
      targetName: deletedName,
      detail: `删除人物「${deletedName}」`,
      status: 'success',
      operatorId,
    });

    return { success: true };
  }

  private async checkCharacterReferences(id: string): Promise<{
    videoTasks: number;
    finalVideos: number;
    scripts: number;
    consistencyChecks: number;
    total: number;
  }> {
    const [
      videoTasksCount,
      finalVideosCount,
      scriptsCount,
      consistencyChecksCount,
    ] = await Promise.all([
      this.db
        .select({ count: count() })
        .from(videoTasks)
        .where(eq(videoTasks.characterId, id))
        .then((r) => r[0]?.count ?? 0),
      this.db
        .select({ count: count() })
        .from(finalVideos)
        .where(eq(finalVideos.characterId, id))
        .then((r) => r[0]?.count ?? 0),
      this.db
        .select({ count: count() })
        .from(scripts)
        .where(eq(scripts.characterId, id))
        .then((r) => r[0]?.count ?? 0),
      this.db
        .select({ count: count() })
        .from(consistencyChecks)
        .where(eq(consistencyChecks.characterId, id))
        .then((r) => r[0]?.count ?? 0),
    ]);

    const total = videoTasksCount + finalVideosCount
      + scriptsCount + consistencyChecksCount;

    return {
      videoTasks: videoTasksCount,
      finalVideos: finalVideosCount,
      scripts: scriptsCount,
      consistencyChecks: consistencyChecksCount,
      total,
    };
  }

  async toggleRecommended(
    id: string,
    isRecommended: boolean,
    operatorId: string,
  ): Promise<Character> {
    const isAdmin = await this.isAdmin();
    if (!isAdmin) {
      const existing = await this.db
        .select({ id: characters.id })
        .from(characters)
        .where(and(
          eq(characters.id, id),
          sql`(${characters.createdBy}).user_id = ${operatorId}`,
        ))
        .limit(1);
      if (existing.length === 0) {
        const exists = await this.db.select({ id: characters.id }).from(characters).where(eq(characters.id, id)).limit(1);
        if (exists.length === 0) throw new NotFoundException('人物不存在');
        throw new ForbiddenException('无权修改该人物');
      }
    }

    const result = await this.db
      .update(characters)
      .set({
        isRecommended,
        updatedAt: new Date(),
        updatedBy: operatorId,
      })
      .where(eq(characters.id, id))
      .returning();

    if (result.length === 0) {
      throw new NotFoundException('人物不存在');
    }

    const updated = this.toResponse(result[0]);
    void this.operationLogService.create({
      module: '人物形象库',
      action: '编辑',
      targetType: '人物',
      targetCode: updated.name,
      targetName: updated.name,
      detail: isRecommended
        ? `将人物「${updated.name}」设为推荐`
        : `取消人物「${updated.name}」的推荐标记`,
      status: 'success',
      operatorId,
    });

    return updated;
  }

  async getRecommendedCharacter(
    productCode: string,
    userId?: string,
  ): Promise<Character | null> {
    const isAdmin = userId ? await this.isAdmin() : true;
    const ownerFilter = userId && !isAdmin
      ? sql`(${characters.createdBy}).user_id = ${userId}`
      : sql`1=1`;

    // 1. 优先：同产品线 + 推荐标记
    const recommended = await this.db
      .select()
      .from(characters)
      .where(
        and(
          eq(characters.relatedProductCode, productCode),
          eq(characters.isRecommended, true),
          ownerFilter,
        ),
      )
      .orderBy(desc(characters.createdAt))
      .limit(1);

    if (recommended.length > 0) {
      return this.toResponse(recommended[0]);
    }

    // 2. 其次：同产品线任意一个
    const sameProduct = await this.db
      .select()
      .from(characters)
      .where(and(eq(characters.relatedProductCode, productCode), ownerFilter))
      .orderBy(desc(characters.createdAt))
      .limit(1);

    if (sameProduct.length > 0) {
      return this.toResponse(sameProduct[0]);
    }

    // 3. 兜底：推荐标记人物（产品不绑定市场，不做市场过滤）
    const fallbackRec = await this.db
      .select()
      .from(characters)
      .where(
        and(
          eq(characters.isRecommended, true),
          ownerFilter,
        ),
      )
      .orderBy(desc(characters.createdAt))
      .limit(1);

    if (fallbackRec.length > 0) {
      return this.toResponse(fallbackRec[0]);
    }

    return null;
  }

  async regenerateSingleView(
    id: string,
    view: 'front' | 'side' | 'back',
    operatorId: string,
    preferredModel?: string,
  ): Promise<Character> {
    const isAdmin = await this.isAdmin();
    const whereConditions = [eq(characters.id, id)];
    if (!isAdmin) {
      whereConditions.push(sql`(${characters.createdBy}).user_id = ${operatorId}`);
    }
    const charRows = await this.db
      .select()
      .from(characters)
      .where(and(...whereConditions))
      .limit(1);

    if (charRows.length === 0) {
      const exists = await this.db.select({ id: characters.id }).from(characters).where(eq(characters.id, id)).limit(1);
      if (exists.length === 0) throw new NotFoundException('人物不存在');
      throw new ForbiddenException('无权修改该人物');
    }

    const character = charRows[0];
    const rawDescription = character.description || character.generationPrompt || '';
    const profileDesc = this.buildCharacterProfileDescription(character.characterProfile as CharacterProfile | undefined);
    const description = profileDesc
      ? `${profileDesc}${rawDescription ? `；${rawDescription}` : ''}`
      : rawDescription;
    const viewLabelMap: Record<typeof view, string> = {
      front: '正面',
      side: '侧面',
      back: '背面',
    };
    const viewLabel = viewLabelMap[view];

    const prompt = this.buildViewPrompt(description, view);
    let newImageUrl = '';
    let usedModel = '';
    let errorMsg = '';

    try {
      const result = await this.unifiedAiService.callImageGeneration(
        'image_character_three_view',
        prompt,
        { size: '1024x1792', model: preferredModel, productCode: character.relatedProductCode, refType: 'character', refId: character.id },
      );

      if (result.success && result.result) {
        newImageUrl = result.result.url;
        usedModel = result.model ?? preferredModel ?? '';
      }
    } catch (err) {
      errorMsg = err instanceof Error ? err.message : String(err);
    }

    if (!newImageUrl) {
      void this.operationLogService.create({
        module: '人物形象库',
        action: '单视角重生成',
        targetType: '人物',
        targetCode: id.slice(0, 8),
        targetName: character.name,
        detail: `${viewLabel}视角重新生成失败：${errorMsg}`,
        status: 'failed',
        errorMessage: errorMsg,
        operatorId,
      });

      throw new BadRequestException(
        `${viewLabel}视角重新生成失败：${errorMsg}`,
      );
    }

    const frontUrl = view === 'front' ? newImageUrl : character.frontImageUrl;
    const sideUrl = view === 'side' ? newImageUrl : character.sideImageUrl;
    const backUrl = view === 'back' ? newImageUrl : character.backImageUrl;

    let threeViewUrl = character.threeViewImageUrl;
    try {
      threeViewUrl = await this.composeThreeViewImage(
        frontUrl,
        sideUrl,
        backUrl,
      );
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      this.logger.warn(`三视图拼接失败: ${errorMsg}`);
    }

    const now = new Date();
    const timeStr = now.toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' });
    const viewFieldMap: Record<typeof view, keyof typeof characters.$inferInsert> = {
      front: 'frontImageUrl',
      side: 'sideImageUrl',
      back: 'backImageUrl',
    };

    const fieldKey = viewFieldMap[view];
    const uploadedImages = await this.uploadCharacterImages(
      {
        [fieldKey]: newImageUrl,
        threeViewImageUrl: threeViewUrl,
      } as {
        frontImageUrl?: string;
        sideImageUrl?: string;
        backImageUrl?: string;
        threeViewImageUrl?: string;
      },
      id.slice(0, 8),
    );

    const patch: Partial<typeof characters.$inferInsert> = {
      [fieldKey]: uploadedImages[fieldKey as 'frontImageUrl' | 'sideImageUrl' | 'backImageUrl'] ?? newImageUrl,
      threeViewImageUrl: uploadedImages.threeViewImageUrl ?? threeViewUrl,
      generationModel: usedModel,
      updatedAt: now,
      updatedBy: operatorId,
    };

    // 更新 description 记录操作
    const note = `${viewLabel}视角重生成：模型 ${usedModel}，时间 ${timeStr}`;
    const originalDesc = character.description || '';
    patch.description = originalDesc
      ? `${originalDesc}；${note}`
      : note;

    const updatedRows = await this.db
      .update(characters)
      .set(patch)
      .where(eq(characters.id, id))
      .returning();

    const updated = this.toResponse(updatedRows[0]);

    void this.operationLogService.create({
      module: '人物形象库',
      action: '单视角重生成',
      targetType: '人物',
      targetCode: id.slice(0, 8),
      targetName: character.name,
      detail: `${viewLabel}视角重新生成，所用模型：${usedModel}`,
      status: 'success',
      operatorId,
    });

    return updated;
  }

  async regenerateCharacter(
    id: string,
    operatorId: string,
    preferredModel?: string,
  ): Promise<GenerateCharacterResponse> {
    const isAdmin = await this.isAdmin();
    const whereConditions = [eq(characters.id, id)];
    if (!isAdmin) {
      whereConditions.push(sql`(${characters.createdBy}).user_id = ${operatorId}`);
    }
    const charRows = await this.db
      .select()
      .from(characters)
      .where(and(...whereConditions))
      .limit(1);

    if (charRows.length === 0) {
      const exists = await this.db.select({ id: characters.id }).from(characters).where(eq(characters.id, id)).limit(1);
      if (exists.length === 0) throw new NotFoundException('人物不存在');
      throw new ForbiddenException('无权修改该人物');
    }

    const character = charRows[0];
    const originalName = character.name;
    const originalDescription = character.description;
    const profileDesc = this.buildCharacterProfileDescription(character.characterProfile as CharacterProfile | undefined);
    const viewBaseDescription = profileDesc
      ? `${profileDesc}${originalDescription ? `；${originalDescription}` : ''}`
      : originalDescription;

    const productRows = await this.db
      .select()
      .from(products)
      .where(eq(products.code, character.relatedProductCode))
      .limit(1);

    if (productRows.length === 0) {
      throw new NotFoundException('关联产品不存在');
    }

    const threeViewResult = await this.generateThreeViewImages(
      viewBaseDescription,
      character.relatedProductCode,
      preferredModel,
    );

    const targetCode = id.slice(0, 8);
    const now = new Date();
    const timeStr = now.toLocaleString('zh-CN', {
      timeZone: 'Asia/Shanghai',
    });

    if (!threeViewResult.success) {
      const errorDescription = `三视图重新生成失败：${threeViewResult.error || '未知错误'}`;
      const newDescription = originalDescription
        ? `${originalDescription}；${errorDescription}`
        : errorDescription;

      await this.db
        .update(characters)
        .set({
          description: newDescription,
          generationError: threeViewResult.error || '',
          updatedAt: now,
          updatedBy: operatorId,
        })
        .where(eq(characters.id, id));

      void this.operationLogService.create({
        module: '人物形象库',
        action: '重新生成人物',
        targetType: '人物',
        targetCode,
        targetName: originalName,
        detail: `三视图重新生成失败`,
        status: 'failed',
        errorMessage: threeViewResult.error || '',
        operatorId,
      });

      throw new BadRequestException(
        `三视图重新生成失败：${threeViewResult.error || '未知错误'}`,
      );
    }

    const regenerateNote = `三视图重新生成：模型 ${threeViewResult.model}，时间 ${timeStr}`;
    const newDescription = originalDescription
      ? `${originalDescription}；${regenerateNote}`
      : regenerateNote;

    const rawImages = {
      avatar: threeViewResult.frontImageUrl || character.avatar,
      frontImageUrl: threeViewResult.frontImageUrl || '',
      sideImageUrl: threeViewResult.sideImageUrl || '',
      backImageUrl: threeViewResult.backImageUrl || '',
      threeViewImageUrl: threeViewResult.threeViewImageUrl || '',
    };
    const uploaded = await this.uploadCharacterImages(rawImages, id.slice(0, 8));

    const updatedRows = await this.db
      .update(characters)
      .set({
        avatar: uploaded.avatar || character.avatar,
        frontImageUrl: uploaded.frontImageUrl || '',
        sideImageUrl: uploaded.sideImageUrl || '',
        backImageUrl: uploaded.backImageUrl || '',
        threeViewImageUrl: uploaded.threeViewImageUrl || '',
        generationModel: threeViewResult.model || '',
        generationPrompt: character.description,
        generationError: threeViewResult.error || '',
        description: newDescription,
        updatedAt: now,
        updatedBy: operatorId,
      })
      .where(eq(characters.id, id))
      .returning();

    const updated = this.toResponse(updatedRows[0]);

    void this.operationLogService.create({
      module: '人物形象库',
      action: '重新生成人物',
      targetType: '人物',
      targetCode,
      targetName: originalName,
      detail: `三视图重新生成，所用模型：${threeViewResult.model || ''}`,
      status: 'success',
      operatorId,
    });

    return {
      success: true,
      characterId: updated.id,
      characterName: updated.name,
      avatar: updated.avatar,
      frontImageUrl: updated.frontImageUrl,
      sideImageUrl: updated.sideImageUrl,
      backImageUrl: updated.backImageUrl,
      threeViewImageUrl: updated.threeViewImageUrl,
      model: threeViewResult.model,
    };
  }

  async generateCharacter(
    productCode: string,
    operatorId: string,
    market: string = 'vn',
    scriptId?: string,
    model?: string,
  ): Promise<GenerateCharacterResponse> {
    if (!productCode) {
      throw new BadRequestException('productCode 不能为空');
    }

    const productRows = await this.db
      .select()
      .from(products)
      .where(eq(products.code, productCode))
      .limit(1);

    if (productRows.length === 0) {
      throw new NotFoundException('产品不存在');
    }

    const product = productRows[0];
    const category = product.category || '';
    const targetAudience = product.targetAudience || '';
    const productName = product.name || '';
    const material = product.material || '';

    let scriptCode = '';
    if (scriptId) {
      const scriptRows = await this.db
        .select({ code: scripts.code })
        .from(scripts)
        .where(eq(scripts.id, scriptId))
        .limit(1);
      if (scriptRows.length > 0) {
        scriptCode = scriptRows[0].code;
      }
    }

    const baseDescription = [
      'A full body character portrait for product endorsement,',
      `product category: ${category}, target audience: ${targetAudience},`,
      material ? `product material: ${material},` : '',
      'same person, consistent appearance, photorealistic, high detail,',
      'neutral standing pose, studio lighting, plain white background,',
    ].filter(Boolean).join(' ');

    try {
      const threeViewResult = await this.generateThreeViewImages(
        baseDescription,
        product.code,
        model,
      );

      if (!threeViewResult.success) {
        throw new BadRequestException(threeViewResult.error || '三视图生成失败');
      }

      const timestamp = Date.now();
      const characterName = `AI人物-${product.code || productName}-${timestamp}`;
      const descriptionText = [
        `模型：${threeViewResult.model || ''}`,
        `产品：${productName}（${product.code || ''}）`,
        `类目：${category}`,
        `目标人群：${targetAudience}`,
        '来源：AI自动生成定妆照',
        '三视图：正面/侧面/背面',
      ].join('；');

      const featureDesc = `AI自动生成人物形象，用于${productName}产品代言。包含正面、侧面、背面三视图。${material ? `产品材质：${material}。` : ''}目标人群：${targetAudience}。`;

      const rawImages = {
        avatar: threeViewResult.frontImageUrl || '',
        frontImageUrl: threeViewResult.frontImageUrl || '',
        sideImageUrl: threeViewResult.sideImageUrl || '',
        backImageUrl: threeViewResult.backImageUrl || '',
        threeViewImageUrl: threeViewResult.threeViewImageUrl || '',
      };
      const uploaded = await this.uploadCharacterImages(
        rawImages,
        product.code || 'ai-character',
      );

      const aiGeneratedCode = await this.generateNextCode();

      const insertValues: typeof characters.$inferInsert = {
        name: characterName,
        code: aiGeneratedCode,
        description: descriptionText,
        modelInfo: descriptionText,
        country: resolveMarket(market),
        avatar: uploaded.avatar || '',
        source: 'ai_generated',
        relatedProductCode: product.code,
        relatedScriptCode: scriptCode || null,
        frontImageUrl: uploaded.frontImageUrl || '',
        sideImageUrl: uploaded.sideImageUrl || '',
        backImageUrl: uploaded.backImageUrl || '',
        threeViewImageUrl: uploaded.threeViewImageUrl || '',
        generationModel: threeViewResult.model || '',
        generationPrompt: baseDescription,
        generationError: threeViewResult.error || '',
        featureDescription: featureDesc,
        market: resolveMarket(market),
        styleTags: [],
        vibe: '',
        createdBy: operatorId,
        updatedBy: operatorId,
      };

      const result = await this.db
        .insert(characters)
        .values(insertValues)
        .returning();

      const created = this.toResponse(result[0]);

      void this.operationLogService.create({
        module: '人物形象库',
        action: 'AI生成人物',
        targetType: '人物',
        targetCode: created.id.slice(0, 8),
        targetName: created.name,
        detail: `产品：${productName}；模型：${threeViewResult.model || ''}；三视图生成`,
        status: 'success',
        operatorId,
      });

      return {
        success: true,
        characterId: created.id,
        characterName: created.name,
        avatar: created.avatar,
        frontImageUrl: created.frontImageUrl,
        sideImageUrl: created.sideImageUrl,
        backImageUrl: created.backImageUrl,
        threeViewImageUrl: created.threeViewImageUrl,
        model: threeViewResult.model || '',
      };
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : String(err);

      void this.operationLogService.create({
        module: '人物形象库',
        action: 'AI生成人物',
        targetType: '人物',
        targetCode: '',
        targetName: `AI人物-${product.code || productName}`,
        detail: `产品：${productName}；三视图生成失败`,
        status: 'failed',
        errorMessage: errorMsg,
        operatorId,
      });

      return {
        success: false,
        error: errorMsg,
      };
    }
  }
}
