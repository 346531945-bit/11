import { Module, OnModuleInit, Logger, Inject } from '@nestjs/common';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@server/selfhosted/platform.module';
import { PromptTemplatesController } from './prompt-templates.controller';
import { PromptTemplatesService } from './prompt-templates.service';

@Module({
  controllers: [PromptTemplatesController],
  providers: [PromptTemplatesService],
  exports: [PromptTemplatesService],
})
export class PromptTemplatesModule implements OnModuleInit {
  private readonly logger = new Logger(PromptTemplatesModule.name);

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly promptTemplatesService: PromptTemplatesService,
  ) {}

  onModuleInit(): void {
    setTimeout(() => {
      void this.seedBuiltinTemplates();
    }, 5000);
  }

  private async seedBuiltinTemplates(): Promise<void> {
    try {
      const seeded = await this.promptTemplatesService.seedBuiltinIfEmpty();
      if (seeded > 0) {
        this.logger.log(`已初始化 ${seeded} 个内置 Prompt 模板`);
      }
    } catch (err: unknown) {
      this.logger.warn(
        `初始化内置 Prompt 模板失败: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
}
