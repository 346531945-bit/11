import { Inject, Logger, Module, OnModuleInit } from '@nestjs/common';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@server/selfhosted/platform.module';
import { HttpModule } from '@nestjs/axios';
import { eq } from 'drizzle-orm';
import { apiConfigs } from '@server/database/schema';
import { ApiConfigsController } from './api-configs.controller';
import { ApiConfigsService } from './api-configs.service';
import { AiServiceModule } from '../ai-service/ai-service.module';

@Module({
  imports: [AiServiceModule, HttpModule.register({ timeout: 120000, maxRedirects: 3 })],
  controllers: [ApiConfigsController],
  providers: [ApiConfigsService],
})
export class ApiConfigsModule implements OnModuleInit {
  private readonly logger = new Logger(ApiConfigsModule.name);

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly apiConfigsService: ApiConfigsService,
  ) {}

  onModuleInit(): void {
    setTimeout(() => {
      void this.syncAllEnabledConfigs();
    }, 10000);
  }

  private async syncAllEnabledConfigs(): Promise<void> {
    try {
      const allConfigs = await this.db
        .select({
          id: apiConfigs.id,
          platform: apiConfigs.platform,
          status: apiConfigs.status,
          isEnabled: apiConfigs.isEnabled,
        })
        .from(apiConfigs);

      // 停用（disabled）或未启用的服务商：跳过且只打一行 info，不再刷 warn 报错
      const enabledConfigs: Array<{ id: string; platform: string }> = [];
      for (const config of allConfigs) {
        if (config.status === 'disabled' || config.isEnabled === false) {
          this.logger.log(`[模型同步] ${config.platform}: 已停用，跳过同步`);
          continue;
        }
        enabledConfigs.push({ id: config.id, platform: config.platform });
      }

      if (enabledConfigs.length === 0) {
        return;
      }

      this.logger.log(
        `启动时开始同步 ${enabledConfigs.length} 个启用配置的模型列表`,
      );

      for (const config of enabledConfigs) {
        try {
          const result = await this.apiConfigsService.refreshModels(
            config.id,
            'system',
          );
          this.logger.log(
            `[模型同步] ${config.platform}: 共${result.total}个，新增${result.added}个，下线${result.removed}个`,
          );
        } catch (err: unknown) {
          this.logger.warn(
            `[模型同步] ${config.platform} 失败: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }

      this.logger.log('启动时模型列表同步完成');
    } catch (err: unknown) {
      this.logger.error(
        `启动时模型同步异常: ${err instanceof Error ? err.stack : String(err)}`,
      );
    }
  }
}
