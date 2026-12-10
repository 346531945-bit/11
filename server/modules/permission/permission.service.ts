import { Injectable, Inject, Logger, OnModuleInit } from '@nestjs/common';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@server/selfhosted/platform.module';
import { authzPermissions } from '../../database/schema';

type PermissionSeed = {
  action: string;
  subject: string;
  description: string;
};

const PERMISSION_SEEDS: PermissionSeed[] = [
  // Overview
  { action: 'read', subject: 'Overview', description: '查看总览' },
  // Product
  { action: 'read', subject: 'Product', description: '查看产品' },
  { action: 'create', subject: 'Product', description: '创建产品' },
  { action: 'update', subject: 'Product', description: '更新产品' },
  { action: 'delete', subject: 'Product', description: '删除产品' },
  // Script
  { action: 'read', subject: 'Script', description: '查看脚本' },
  { action: 'create', subject: 'Script', description: '创建脚本' },
  { action: 'update', subject: 'Script', description: '更新脚本' },
  { action: 'delete', subject: 'Script', description: '删除脚本' },
  // Character
  { action: 'read', subject: 'Character', description: '查看人物形象' },
  { action: 'create', subject: 'Character', description: '创建人物形象' },
  { action: 'update', subject: 'Character', description: '更新人物形象' },
  { action: 'delete', subject: 'Character', description: '删除人物形象' },
  // VideoProduction
  { action: 'read', subject: 'VideoProduction', description: '查看视频生产' },
  { action: 'create', subject: 'VideoProduction', description: '创建视频生产任务' },
  { action: 'update', subject: 'VideoProduction', description: '更新视频生产任务' },
  { action: 'delete', subject: 'VideoProduction', description: '删除视频生产任务' },
  // FinalVideo
  { action: 'read', subject: 'FinalVideo', description: '查看成片' },
  { action: 'create', subject: 'FinalVideo', description: '创建成片任务' },
  { action: 'update', subject: 'FinalVideo', description: '更新成片任务' },
  { action: 'delete', subject: 'FinalVideo', description: '删除成片任务' },
  // Consistency
  { action: 'read', subject: 'Consistency', description: '查看一致性校验' },
  { action: 'create', subject: 'Consistency', description: '创建一致性校验任务' },
  { action: 'update', subject: 'Consistency', description: '更新一致性校验任务' },
  { action: 'delete', subject: 'Consistency', description: '删除一致性校验任务' },
  // Error
  { action: 'read', subject: 'Error', description: '查看错误记忆' },
  { action: 'create', subject: 'Error', description: '创建错误记录' },
  { action: 'update', subject: 'Error', description: '更新错误记录' },
  { action: 'delete', subject: 'Error', description: '删除错误记录' },
  // HookTest
  { action: 'read', subject: 'HookTest', description: '查看开头脚本测试' },
  { action: 'create', subject: 'HookTest', description: '创建开头脚本测试' },
  { action: 'update', subject: 'HookTest', description: '更新开头脚本测试' },
  { action: 'delete', subject: 'HookTest', description: '删除开头脚本测试' },
  // ProductImageSet
  { action: 'read', subject: 'ProductImageSet', description: '查看套图' },
  { action: 'create', subject: 'ProductImageSet', description: '创建套图' },
  { action: 'update', subject: 'ProductImageSet', description: '更新套图' },
  { action: 'delete', subject: 'ProductImageSet', description: '删除套图' },
  // ViralRecreation
  { action: 'read', subject: 'ViralRecreation', description: '查看爆款复刻任务' },
  { action: 'create', subject: 'ViralRecreation', description: '创建爆款复刻任务' },
  { action: 'update', subject: 'ViralRecreation', description: '更新爆款复刻任务' },
  { action: 'delete', subject: 'ViralRecreation', description: '删除爆款复刻任务' },
  // CreativeTracking
  { action: 'read', subject: 'CreativeTracking', description: '查看创意采集' },
  { action: 'create', subject: 'CreativeTracking', description: '创建创意采集' },
  { action: 'update', subject: 'CreativeTracking', description: '更新创意采集' },
  { action: 'delete', subject: 'CreativeTracking', description: '删除创意采集' },
  // Skill
  { action: 'read', subject: 'Skill', description: '查看技能' },
  { action: 'create', subject: 'Skill', description: '创建技能' },
  { action: 'update', subject: 'Skill', description: '更新技能' },
  { action: 'delete', subject: 'Skill', description: '删除技能' },
  // ApiConfig
  { action: 'read', subject: 'ApiConfig', description: '查看API配置' },
  { action: 'create', subject: 'ApiConfig', description: '创建API配置' },
  { action: 'update', subject: 'ApiConfig', description: '更新API配置' },
  { action: 'delete', subject: 'ApiConfig', description: '删除API配置' },
  // OperationLog
  { action: 'read', subject: 'OperationLog', description: '查看操作日志' },
  // Permission
  { action: 'read', subject: 'Permission', description: '查看权限' },
  { action: 'manage', subject: 'Permission', description: '管理权限' },
];

@Injectable()
export class PermissionService implements OnModuleInit {
  private readonly logger = new Logger(PermissionService.name);

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
  ) {}

  onModuleInit(): void {
    setTimeout(() => {
      void this.seedPermissions().catch((err: unknown) => {
        this.logger.error('权限点种子数据同步失败', err instanceof Error ? err.stack : String(err));
      });
    }, 3000);
  }

  private async seedPermissions(): Promise<void> {
    const result = await this.db
      .insert(authzPermissions)
      .values(PERMISSION_SEEDS)
      .onConflictDoNothing({
        target: [authzPermissions.action, authzPermissions.subject],
      });

    const inserted = Array.isArray(result) ? result.length : 0;
    this.logger.log(
      `权限点种子数据同步完成：共 ${PERMISSION_SEEDS.length} 个权限点，新增 ${inserted} 个`,
    );
  }
}
