import {
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { NeedLogin } from '@server/selfhosted/platform.module';
import { CharactersV2Service } from './characters-v2.service';

/**
 * V2 人物库（schema app.char，7 列）。
 * 与旧 /api/characters（public.characters，字段 country / three_view_image_url 那套）彻底分开：
 * 前端人物形象库、脚本人物下拉全部走这里。
 */
@Controller('api/v2/characters')
export class CharactersV2Controller {
  constructor(private readonly service: CharactersV2Service) {}

  /** 1. 列表（国家筛选 + 关键词 + 分页） */
  @NeedLogin()
  @Get()
  list(
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('countryCode') countryCode?: string,
    @Query('keyword') keyword?: string,
  ) {
    return this.service.list({
      page: page ? Number(page) : undefined,
      pageSize: pageSize ? Number(pageSize) : undefined,
      countryCode,
      keyword,
    });
  }

  /** 2. 表单字典（国家下拉 + 音色候选） */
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
  @Get(':charId')
  async detail(@Param('charId') charId: string) {
    const d = await this.service.detail(charId);
    if (!d) throw new NotFoundException(`人物不存在或已删除：${charId}`);
    return d;
  }

  /** 5. 更新 */
  @NeedLogin()
  @Patch(':charId')
  update(@Param('charId') charId: string, @Body() body: Record<string, unknown>) {
    return this.service.update(charId, body ?? {});
  }

  /** 6. 软删（被脚本引用时拒绝） */
  @NeedLogin()
  @Delete(':charId')
  async remove(@Param('charId') charId: string) {
    const used = await this.service.refCount(charId);
    return this.service.softDelete(charId, used);
  }
}
