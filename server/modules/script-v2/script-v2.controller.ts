import { Body, Controller, Delete, Get, Param, Post, Put, Query, Req } from '@nestjs/common';
import { NeedLogin } from '@server/selfhosted/platform.module';
import type { Request } from 'express';
import { ScriptV2Service } from './script-v2.service';

/**
 * V1.1 脚本域（schema app）接口。
 * 与老接口 /api/scripts 并存，用于逐域切换验证。
 */
@Controller('api/v2/scripts')
export class ScriptV2Controller {
  constructor(private readonly service: ScriptV2Service) {}

  /** 1. 脚本列表 */
  @NeedLogin()
  @Get()
  list(
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('keyword') keyword?: string,
    @Query('status') status?: string,
    @Query('categoryCode') categoryCode?: string,
    @Query('sku') sku?: string,
  ) {
    return this.service.list({
      page: page ? Number(page) : undefined,
      pageSize: pageSize ? Number(pageSize) : undefined,
      keyword,
      status,
      categoryCode,
      sku,
    });
  }

  /** 2. 新建脚本 */
  @NeedLogin()
  @Post()
  create(@Body() body: Record<string, unknown>) {
    return this.service.create(body ?? {});
  }

  /** 3. 脚本详情 */
  @NeedLogin()
  @Get(':id')
  detail(@Param('id') id: string) {
    return this.service.detail(id);
  }

  /** 4. 更新脚本基础信息（白名单字段） */
  @NeedLogin()
  @Put(':id')
  update(@Param('id') id: string, @Body() body: Record<string, unknown>) {
    return this.service.update(id, body ?? {});
  }

  /** 5. 打分 */
  @NeedLogin()
  @Put(':id/score')
  score(@Param('id') id: string, @Body() body: { qualityScore?: unknown }) {
    return this.service.updateScore(id, body?.qualityScore);
  }

  /** 6. 状态流转 */
  @NeedLogin()
  @Put(':id/status')
  status(@Param('id') id: string, @Body() body: { status?: unknown }) {
    return this.service.updateStatus(id, body?.status);
  }

  /** 7. 升版 */
  @NeedLogin()
  @Post(':id/upgrade')
  upgrade(@Param('id') id: string, @Body() body: Record<string, unknown>) {
    return this.service.upgrade(id, body ?? {});
  }

  /** 8. 裂变 */
  @NeedLogin()
  @Post(':id/fork')
  fork(@Param('id') id: string, @Body() body: Record<string, unknown>) {
    return this.service.fork(id, body ?? {});
  }

  /** 9. 分镜列表 */
  @NeedLogin()
  @Get(':id/shots')
  shots(@Param('id') id: string) {
    return this.service.listShots(id);
  }

  /** 10. 分镜整表保存 */
  @NeedLogin()
  @Put(':id/shots')
  replaceShots(@Param('id') id: string, @Body() body: { shots?: unknown }) {
    return this.service.replaceShots(id, body?.shots);
  }

  /** 11. 预设列表 */
  @NeedLogin()
  @Get(':id/presets')
  presets(@Param('id') id: string) {
    return this.service.listPresets(id);
  }

  /** 12. 预设整表保存 */
  @NeedLogin()
  @Put(':id/presets')
  replacePresets(@Param('id') id: string, @Body() body: { presets?: unknown }) {
    return this.service.replacePresets(id, body?.presets);
  }

  /** 13. 译文列表 */
  @NeedLogin()
  @Get(':id/translations')
  translations(@Param('id') id: string) {
    return this.service.listTranslations(id);
  }

  /** 14. 译文整表保存 */
  @NeedLogin()
  @Put(':id/translations')
  replaceTranslations(@Param('id') id: string, @Body() body: { translations?: unknown }) {
    return this.service.replaceTranslations(id, body?.translations);
  }

  /** 15. 译文确认 */
  @NeedLogin()
  @Post(':id/translations/confirm')
  confirm(@Param('id') id: string, @Req() req: Request, @Body() body: Record<string, unknown>) {
    const userId = req.userContext?.userId ?? 'system';
    return this.service.confirmTranslations(id, body ?? {}, userId);
  }

  /** 16. 导出完整 JSON */
  @NeedLogin()
  @Get(':id/export')
  exportScript(@Param('id') id: string) {
    return this.service.exportScript(id);
  }

  /** 17. 软删除（连带分镜/预设/译文） */
  @NeedLogin()
  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.service.softDelete(id);
  }
}
