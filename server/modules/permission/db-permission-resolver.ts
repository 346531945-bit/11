import { Injectable, Inject } from '@nestjs/common';
import type { IPermissionResolver, PermissionPoint } from '@server/selfhosted/platform.module';
import { DRIZZLE_DATABASE, type PostgresJsDatabase } from '@server/selfhosted/platform.module';
import { authzRolePermissions, authzPermissions } from '../../database/schema';
import { eq, inArray } from 'drizzle-orm';

@Injectable()
export class DbPermissionResolver implements IPermissionResolver {
  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
  ) {}

  async resolvePermissions(roleKeys: string[]): Promise<PermissionPoint[]> {
    if (roleKeys.length === 0) {
      return [];
    }

    const rows = await this.db
      .select({
        id: authzPermissions.id,
        action: authzPermissions.action,
        subject: authzPermissions.subject,
        description: authzPermissions.description,
      })
      .from(authzRolePermissions)
      .innerJoin(
        authzPermissions,
        eq(authzRolePermissions.permissionId, authzPermissions.id),
      )
      .where(inArray(authzRolePermissions.roleKey, roleKeys));

    // 去重（按 action:subject）
    const seen = new Set<string>();
    const result: PermissionPoint[] = [];
    for (const row of rows) {
      const key = `${row.action}:${row.subject}`;
      if (!seen.has(key)) {
        seen.add(key);
        result.push({
          id: row.id,
          action: row.action,
          subject: row.subject,
          description: row.description,
        });
      }
    }

    return result;
  }
}
