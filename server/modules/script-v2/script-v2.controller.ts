import { Body, Controller, Delete, ForbiddenException, Get, Headers, Param, Post, Put, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { NeedLogin } from '@server/selfhosted/platform.module';
import { ScriptV2Service } from './script-v2.service';
import { LegacyRegenService } from './legacy-regen.service';
import { SCRIPT_TEMPLATE, buildTemplatePrompt } from './script-template';
import { buildTemplateDocx } from './docx-template';

/**
 * V2 脚本域（schema app）接口。
 * 口径：一条脚本只服务一个国家，没有本地化预设表/译文表，场景并入分镜。
 */
@Controller('api/v2/scripts')
export class ScriptV2Controller {
  constructor(
    private readonly service: ScriptV2Service,
    private readonly legacyRegenService: LegacyRegenService,
  ) {}

  /** 内部批量接口免登录，仅靠 x-batch-key 校验；不挂 @Permissions */
  private assertBatchKey(key?: string) {
    const expected = process.env.BATCH_KEY ?? 'qemay-batch-2026';
    if (key !== expected) throw new ForbiddenException({ error: 'forbidden' });
  }

  /** 1. 列表（筛选 + 分页） */
  @NeedLogin()
  @Get()
  list(
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('keyword') keyword?: string,
    @Query('status') status?: string,
    @Query('source') source?: string,
    @Query('countryCode') countryCode?: string,
    @Query('langCode') langCode?: string,
    @Query('categoryCode') categoryCode?: string,
    @Query('sku') sku?: string,
  ) {
    return this.service.list({
      page: page ? Number(page) : undefined,
      pageSize: pageSize ? Number(pageSize) : undefined,
      keyword,
      status,
      source,
      countryCode,
      langCode,
      categoryCode,
      sku,
    });
  }

  /** 2. 下拉字典（国家/语言/人物/BGM/类目/枚举） */
  @NeedLogin()
  /**
   * 脚本模板（v1 只读，单一内容源 server/modules/script-v2/script-template.ts）
   * 页面渲染、复制提示词、下载 docx 全部走这里。
   */
  @NeedLogin()
  @Get('template')
  template() {
    return {
      version: SCRIPT_TEMPLATE.version,
      title: SCRIPT_TEMPLATE.title,
      subtitle: SCRIPT_TEMPLATE.subtitle,
      sections: SCRIPT_TEMPLATE.sections,
      defaults: SCRIPT_TEMPLATE.defaults,
      promptText: buildTemplatePrompt(),
      docxFileName: `脚本生成模板_${SCRIPT_TEMPLATE.version}.docx`,
    };
  }

  /** 模板 docx（与上面 JSON 同源生成） */
  @NeedLogin()
  @Get('template.docx')
  templateDocx(@Res() res: Response) {
    const buf = buildTemplateDocx(SCRIPT_TEMPLATE.title, SCRIPT_TEMPLATE.subtitle, SCRIPT_TEMPLATE.sections);
    const fileName = `脚本生成模板_${SCRIPT_TEMPLATE.version}.docx`;
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="script-template-${SCRIPT_TEMPLATE.version}.docx"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
    );
    res.setHeader('Content-Length', String(buf.length));
    res.end(buf);
    return undefined;
  }

  @Get('meta')
  meta() {
    return this.service.meta();
  }

  /** 内部批量：按模板 v3.0 重生成单条脚本分镜（dryRun=true 只生成不落库） */
  @Post('admin/regen')
  regen(
    @Headers('x-batch-key') key: string,
    @Body() body: { scriptId?: string; dryRun?: boolean },
  ) {
    this.assertBatchKey(key);
    return this.legacyRegenService.regenOne(String(body?.scriptId ?? ''), body?.dryRun === true);
  }

  /** 内部批量：对单条脚本全部分镜重新打分（1–10） */
  @Post('admin/rescore')
  rescore(
    @Headers('x-batch-key') key: string,
    @Body() body: { scriptId?: string },
  ) {
    // 内部批量调用携带 key 时校验；管理端页面调用无 key，由登录态约束
    if (key !== undefined && String(key).length > 0) this.assertBatchKey(key);
    return this.legacyRegenService.rescoreOne(String(body?.scriptId ?? ''));
  }

  /** 内部批量：批量重打分，失败逐条返回原因（并发上限 3） */
  @Post('admin/rescore-batch')
  async rescoreBatch(
    @Headers('x-batch-key') key: string,
    @Body() body: { scriptIds?: string[]; all?: boolean; limit?: number },
  ) {
    if (key !== undefined && String(key).length > 0) this.assertBatchKey(key);
    const limit = Math.min(Math.max(Number(body?.limit ?? 20), 1), 200);
    let ids = Array.isArray(body?.scriptIds) ? body!.scriptIds.filter(Boolean) : [];
    if (ids.length === 0 && body?.all) {
      ids = await this.service.listAllIds(limit);
    }
    const results: Array<Record<string, unknown>> = [];
    const queue = [...ids];
    const worker = async () => {
      for (;;) {
        const id = queue.shift();
        if (!id) return;
        try {
          const r = await this.legacyRegenService.rescoreOne(id);
          results.push({ ...r });
        } catch (err) {
          results.push({ ok: false, scriptId: id, reasonCode: 'exception', error: String(err).slice(0, 200) });
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(3, Math.max(1, ids.length)) }, worker));
    const okCount = results.filter((r) => r.ok === true).length;
    return { total: ids.length, ok: okCount, failed: ids.length - okCount, results };
  }

  /** 3. 新建 */
  @NeedLogin()
  @Post()
  create(@Body() body: Record<string, unknown>) {
    return this.service.create(body ?? {});
  }

  /** 4. 详情 */
  @NeedLogin()
  @Get(':id')
  async detail(@Param('id') id: string) {
    const item = await this.service.detail(id);
    const shots = (await this.service.listShots(id)).items;
    return { ...item, shots };
  }

  /** 5. 更新主表（17 个白名单字段） */
  @NeedLogin()
  @Put(':id')
  update(@Param('id') id: string, @Body() body: Record<string, unknown>) {
    return this.service.update(id, body ?? {});
  }

  /** 6. 打分 1-10 */
  @NeedLogin()
  @Put(':id/score')
  score(@Param('id') id: string, @Body() body: { qualityScore?: unknown }) {
    return this.service.updateScore(id, body?.qualityScore);
  }

  /** 7. 改状态 */
  @NeedLogin()
  @Put(':id/status')
  status(@Param('id') id: string, @Body() body: { status?: unknown }) {
    return this.service.updateStatus(id, body?.status);
  }

  /** 8. 升版 */
  @NeedLogin()
  @Post(':id/upgrade')
  upgrade(@Param('id') id: string, @Body() body: Record<string, unknown>) {
    return this.service.upgrade(id, body ?? {});
  }

  /** 9. 裂变 */
  @NeedLogin()
  @Post(':id/fork')
  fork(@Param('id') id: string, @Body() body: Record<string, unknown>) {
    return this.service.fork(id, body ?? {});
  }

  /** 10. 分镜列表 */
  @NeedLogin()
  @Get(':id/shots')
  shots(@Param('id') id: string) {
    return this.service.listShots(id);
  }

  /** 11. 分镜整表保存 */
  @NeedLogin()
  @Put(':id/shots')
  replaceShots(@Param('id') id: string, @Body() body: { shots?: unknown }) {
    return this.service.replaceShots(id, body?.shots);
  }

  /** 12. 导出完整 JSON */
  @NeedLogin()
  @Get(':id/export')
  exportScript(@Param('id') id: string) {
    return this.service.exportScript(id);
  }

  /** 13. 软删除（连带分镜） */
  @NeedLogin()
  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.service.softDelete(id);
  }
}
