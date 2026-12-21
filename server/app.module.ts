import { APP_FILTER, APP_GUARD, APP_PIPE } from '@nestjs/core';
import { AuthzGuard } from './selfhosted/authz.guard';
import {
  Module,
  ValidationPipe,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { PlatformModule } from '@server/selfhosted/platform.module';

import { GlobalExceptionFilter } from './common/filters/exception.filter';
import { ProductsModule } from './modules/products/products.module';
import { CharactersModule } from './modules/characters/characters.module';
import { ScriptsModule } from './modules/scripts/scripts.module';
import { ErrorsModule } from './modules/errors/errors.module';
import { SkillsModule } from './modules/skills/skills.module';
import { ApiConfigsModule } from './modules/api-configs/api-configs.module';
import { OverviewModule } from './modules/overview/overview.module';
import { CategoriesModule } from './modules/categories/categories.module';
import { ProductsV2Module } from './modules/products-v2/products-v2.module';
import { ScriptV2Module } from './modules/script-v2/script-v2.module';
import { CharactersV2Module } from './modules/characters-v2/characters-v2.module';
import { ModelConfigV2Module } from './modules/model-config-v2/model-config-v2.module';
import { OperationLogsModule } from './modules/operation-logs/operation-logs.module';
import { AiServiceModule } from './modules/ai-service/ai-service.module';
import { VideoTasksModule } from './modules/video-tasks/video-tasks.module';
import { TaskBindingsModule } from './modules/task-bindings/task-bindings.module';
import { ConsistencyCheckModule } from './modules/consistency-check/consistency-check.module';
import { FinalVideosModule } from './modules/final-videos/final-videos.module';
import { HookTestsModule } from './modules/hook-tests/hook-tests.module';
import { PermissionModule } from './modules/permission/permission.module';
import { RoleManagerModule } from './modules/role-manager/role-manager.module';
import { SystemSettingsModule } from './modules/system-settings/system-settings.module';
import { CostStatsModule } from './modules/cost-stats/cost-stats.module';
import { ViralRecreationModule } from './modules/viral-recreation/viral-recreation.module';
import { VideoAnalysisModule } from './modules/video-analysis/video-analysis.module';
import { CreativeTrackingModule } from './modules/creative-tracking/creative-tracking.module';
import { ProductImageSetsModule } from './modules/product-image-sets/product-image-sets.module';
import { PromptTemplatesModule } from './modules/prompt-templates/prompt-templates.module';
import { FlowRunsModule } from './modules/flow-runs/flow-runs.module';
import { HealthModule } from './modules/health/health.module';
import { ViewModule } from './modules/view/view.module';
import { TaskSchedulerModule } from './common/scheduler/task-scheduler.module';
import { DbPermissionResolver } from './modules/permission/db-permission-resolver';
import { CommonModule } from './common/common.module';
import { SelfHostedAuthModule } from './selfhosted/selfhosted.module';

@Module({
  imports: [
    // 平台 Module，提供平台能力
    PlatformModule.forRoot({
      authz: { permissionResolver: DbPermissionResolver },
    }),
    // 全局任务调度器（统一管理 setInterval 轮询任务）
    TaskSchedulerModule,
    // 共享工具模块（媒体转存等）
    CommonModule,
    // 自托管登录（自有服务器部署时使用）
    SelfHostedAuthModule,
    // ====== @route-section: business-modules START ======
    ProductsModule,
    CharactersModule,
    ScriptsModule,
    ErrorsModule,
    SkillsModule,
    ApiConfigsModule,
    OverviewModule,
    CategoriesModule,
    ProductsV2Module,
    ScriptV2Module,
    CharactersV2Module,
    ModelConfigV2Module,
    OperationLogsModule,
    AiServiceModule,
    VideoTasksModule,
    TaskBindingsModule,
    ConsistencyCheckModule,
    FinalVideosModule,
    HookTestsModule,
    PermissionModule,
    RoleManagerModule,
    SystemSettingsModule,
    CostStatsModule,
    VideoAnalysisModule,
    ViralRecreationModule,
    CreativeTrackingModule,
    ProductImageSetsModule,
    PromptTemplatesModule,
    FlowRunsModule,
    HealthModule,
    // ====== @route-section: business-modules END ======

    // ⚠️ @route-order: last
    // ViewModule is the fallback route module, must be registered last.
    ViewModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: AuthzGuard,
    },
    {
      provide: APP_FILTER,
      useClass: GlobalExceptionFilter,
    },
    {
      provide: APP_PIPE,
      useValue: new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        forbidUnknownValues: true,
      }),
    },
  ],
})
export class AppModule
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(AppModule.name);

  onApplicationBootstrap(): void {
    const logger = new Logger('ProcessGuard');

    process.on('uncaughtException', (err: Error) => {
      logger.error('Uncaught Exception', err.stack);
    });

    process.on('unhandledRejection', (reason: unknown) => {
      logger.error(
        'Unhandled Rejection',
        reason instanceof Error ? reason.stack : String(reason),
      );
    });

    const handleSignal = (signal: string): void => {
      logger.log(`收到 ${signal} 信号，将由 NestJS 执行优雅关闭`);
    };

    process.on('SIGTERM', () => handleSignal('SIGTERM'));
    process.on('SIGINT', () => handleSignal('SIGINT'));

    logger.log('进程级异常兜底与信号监听已注册');
  }

  onModuleDestroy(): void {
    this.logger.log('AppModule 销毁完成');
  }

  private async safeShutdown(
    reason: string,
    exitCode: number,
  ): Promise<void> {
    const logger = new Logger('Shutdown');
    try {
      logger.log(`因 [${reason}] 触发强制退出，exitCode=${exitCode}`);
    } catch (err) {
      logger.error(
        '退出处理时发生错误',
        err instanceof Error ? err.stack : String(err),
      );
    } finally {
      process.exit(exitCode);
    }
  }
}
