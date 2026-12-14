import { Body, Controller, Delete, Get, Param, Post, Put, Query } from '@nestjs/common';
import { NeedLogin } from '@server/selfhosted/platform.module';
import { ScriptV2Service } from './script-v2.service';

/**
 * V2 脚本域（schema app）接口。
 * 口径：一条脚本只服务一个国家，没有本地化预设表/译文表，场景并入分镜。
 */
@Controller('api/v2/scripts')
export class ScriptV2Controller {
  constructor(private readonly service: ScriptV2Service) {}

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
  @Get('meta')
  meta() {
    return this.service.meta();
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
  detail(@Param('id') id: string) {
    return this.service.detail(id);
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
