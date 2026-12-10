import { Module } from '@nestjs/common';
import { CostStatsController } from './cost-stats.controller';
import { CostStatsService } from './cost-stats.service';
import { CostLogsService } from './cost-logs.service';
import { SystemSettingsModule } from '../system-settings/system-settings.module';

@Module({
  imports: [SystemSettingsModule],
  controllers: [CostStatsController],
  providers: [CostStatsService, CostLogsService],
  exports: [CostLogsService],
})
export class CostStatsModule {}
