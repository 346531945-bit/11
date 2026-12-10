import { Controller, Get, Post, Body, Inject, BadRequestException } from '@nestjs/common';
import { Can, NeedLogin } from '@server/selfhosted/platform.module';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@server/selfhosted/platform.module';
import { authzPermissions, authzRolePermissions } from '../../database/schema';
import { and, eq, inArray } from 'drizzle-orm';
import type {
  AuthzPermission,
  AuthzRolePermission,
  BatchUpdateRoleMappingsRequest,
} from '@shared/api.interface';

@Controller('api/permissions')
export class PermissionController {
  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
  ) {}

  @NeedLogin()
  @Can('manage', 'Permission')
  @Get()
  async list(): Promise<AuthzPermission[]> {
    const items: AuthzPermission[] = await this.db
      .select({
        id: authzPermissions.id,
        action: authzPermissions.action,
        subject: authzPermissions.subject,
        description: authzPermissions.description,
      })
      .from(authzPermissions)
      .orderBy(authzPermissions.subject, authzPermissions.action);
    return items;
  }

  @NeedLogin()
  @Can('manage', 'Permission')
  @Get('role-mappings')
  async listRoleMappings(): Promise<AuthzRolePermission[]> {
    const items: AuthzRolePermission[] = await this.db
      .select({
        id: authzRolePermissions.id,
        roleKey: authzRolePermissions.roleKey,
        permissionId: authzRolePermissions.permissionId,
        action: authzPermissions.action,
        subject: authzPermissions.subject,
      })
      .from(authzRolePermissions)
      .innerJoin(
        authzPermissions,
        eq(authzRolePermissions.permissionId, authzPermissions.id),
      )
      .orderBy(authzRolePermissions.roleKey);
    return items;
  }

  @NeedLogin()
  @Can('manage', 'Permission')
  @Post('role-mappings/batch')
  async batchUpdateRoleMappings(
    @Body() dto: BatchUpdateRoleMappingsRequest,
  ): Promise<{ success: true }> {
    const { roleKey, addPermissionIds, removePermissionIds } = dto;

    if (!roleKey) {
      throw new BadRequestException('roleKey 不能为空');
    }
    if (!Array.isArray(addPermissionIds) || !Array.isArray(removePermissionIds)) {
      throw new BadRequestException('addPermissionIds 和 removePermissionIds 必须是数组');
    }

    await this.db.transaction(async (tx) => {
      if (removePermissionIds.length > 0) {
        await tx
          .delete(authzRolePermissions)
          .where(
            and(
              eq(authzRolePermissions.roleKey, roleKey),
              inArray(authzRolePermissions.permissionId, removePermissionIds),
            ),
          );
      }

      if (addPermissionIds.length > 0) {
        const values = addPermissionIds.map((pid: string) => ({
          roleKey,
          permissionId: pid,
        }));
        await tx
          .insert(authzRolePermissions)
          .values(values)
          .onConflictDoNothing({
            target: [
              authzRolePermissions.roleKey,
              authzRolePermissions.permissionId,
            ],
          });
      }
    });

    return { success: true };
  }
}
