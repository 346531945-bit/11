import { Body, Controller, Get, Param, Patch } from '@nestjs/common';
import { NeedLogin } from '@server/selfhosted/platform.module';
import { ModelConfigV2Service } from './model-config-v2.service';

/**
 * V1.1 规格库（schema app）模型配置接口。
 * 对应页面：P-45 绑定总览 / P-46 单调用点配置 / P-47 服务商列表 / P-48 服务商详情。
 * 原则：模型绑定按调用点独立配置，不做跨调用点合并。
 */
@Controller('api/v2/model-config')
export class ModelConfigV2Controller {
  constructor(private readonly service: ModelConfigV2Service) {}

  @NeedLogin()
  @Get('providers')
  providers() {
    return this.service.listProviders().then((items) => ({ items, total: items.length }));
  }

  @NeedLogin()
  @Get('providers/:code')
  provider(@Param('code') code: string) {
    return this.service.getProvider(code);
  }

  @NeedLogin()
  @Patch('providers/:code')
  updateProvider(@Param('code') code: string, @Body() body: Record<string, unknown>) {
    return this.service.updateProvider(code, body as never);
  }

  @NeedLogin()
  @Get('providers/:code/models')
  models(@Param('code') code: string) {
    return this.service.listModels(code).then((items) => ({ items, total: items.length }));
  }

  @NeedLogin()
  @Get('bindings')
  bindings() {
    return this.service.listBindings().then((items) => ({ items, total: items.length }));
  }

  @NeedLogin()
  @Get('bindings/:callPoint/options')
  options(@Param('callPoint') callPoint: string) {
    return this.service.optionsForCallPoint(callPoint);
  }

  @NeedLogin()
  @Get('bindings/:callPoint')
  binding(@Param('callPoint') callPoint: string) {
    return this.service
      .listBindings()
      .then((items) => items.find((b) => b.callPoint === callPoint) ?? null);
  }

  @NeedLogin()
  @Patch('bindings/:callPoint')
  updateBinding(@Param('callPoint') callPoint: string, @Body() body: Record<string, unknown>) {
    return this.service.updateBinding(callPoint, body as never);
  }
}