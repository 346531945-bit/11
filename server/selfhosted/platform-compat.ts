/**
 * 平台兼容接口：前端 @lark-apaas/auth-sdk 依赖的权限接口。
 * 自托管模式下统一返回"全权限管理员"，避免页面被 ProtectedRoute 拦住。
 */
import { All, Controller, Get, Post } from '@nestjs/common';

const ROLE_RESPONSE = { code: 0, message: 'ok', data: { roleList: ['admin'] } };
const POINTS_RESPONSE = [
  { action: '*', subject: '*' },
  { action: 'read', subject: 'Overview' },
  { action: 'manage', subject: 'Permission' },
];

@Controller()
export class PlatformCompatController {
  @Post('app/:appId/__runtime__/api/v1/permissions/roles')
  rolesNew() {
    return ROLE_RESPONSE;
  }

  @All('app/:appId/__runtime__/api/v1/permissions/roles/*path')
  rolesNewSub() {
    return ROLE_RESPONSE;
  }

  @Post('spark/app/:appId/runtime/api/v1/permissions/roles')
  rolesOld() {
    return ROLE_RESPONSE;
  }

  @All('spark/app/:appId/runtime/api/v1/permissions/roles/*path')
  rolesOldSub() {
    return ROLE_RESPONSE;
  }

  @Get('app/:appId/api/sdk_innerapi/permission/user-points')
  pointsNew() {
    return POINTS_RESPONSE;
  }

  @Get('spark/app/:appId/runtime/api/sdk_innerapi/permission/user-points')
  pointsOld() {
    return POINTS_RESPONSE;
  }
}