import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
} from '@nestjs/common';
import { AuthorizationSDK, Can, NeedLogin } from '@server/selfhosted/platform.module';
import type { MemberMutationData } from '@server/selfhosted/platform.module';
import type {
  CreateRoleRequest,
  UpdateRoleRequest,
  AddMembersRequest,
  RemoveMembersRequest,
  SearchMembersRequest,
} from '@shared/api.interface';

@Controller('api/role_manager')
export class RoleManagerController {
  constructor(private readonly authzSDK: AuthorizationSDK) {}

  @NeedLogin()
  @Can('manage', 'Permission')
  @Get('roles')
  async listRoles() {
    return this.authzSDK.roles.list();
  }

  @NeedLogin()
  @Can('manage', 'Permission')
  @Get('roles/:bizID')
  async getRole(@Param('bizID') bizID: string) {
    return this.authzSDK.roles.get(bizID);
  }

  @NeedLogin()
  @Can('manage', 'Permission')
  @Post('roles')
  async createRole(@Body() dto: CreateRoleRequest) {
    return this.authzSDK.roles.create({
      role: { name: dto.name, description: dto.description, bizID: dto.bizID },
    });
  }

  @NeedLogin()
  @Can('manage', 'Permission')
  @Put('roles/:bizID')
  async updateRole(
    @Param('bizID') bizID: string,
    @Body() dto: UpdateRoleRequest,
  ) {
    return this.authzSDK.roles.update(bizID, {
      role: { name: dto.name, description: dto.description },
    });
  }

  @NeedLogin()
  @Can('manage', 'Permission')
  @Delete('roles/:bizID')
  async deleteRole(@Param('bizID') bizID: string) {
    return this.authzSDK.roles.delete(bizID);
  }

  @NeedLogin()
  @Can('manage', 'Permission')
  @Get('roles/:bizID/members')
  async listMembers(
    @Param('bizID') bizID: string,
    @Query('type') type?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.authzSDK.members.list(bizID, {
      type: type as import('@server/selfhosted/platform.module').MemberType | undefined,
      page: page ? Number(page) : undefined,
      pageSize: pageSize ? Number(pageSize) : undefined,
    });
  }

  @NeedLogin()
  @Can('manage', 'Permission')
  @Post('roles/:bizID/members')
  async addMembers(
    @Param('bizID') bizID: string,
    @Body() dto: AddMembersRequest,
  ) {
    const members = this.buildMemberMutationData(dto);
    return this.authzSDK.members.add(bizID, { members });
  }

  @NeedLogin()
  @Can('manage', 'Permission')
  @Post('roles/:bizID/members/batch_remove')
  async removeMembers(
    @Param('bizID') bizID: string,
    @Body() dto: RemoveMembersRequest,
  ) {
    const members = this.buildMemberMutationData(dto);
    return this.authzSDK.members.remove(bizID, { members });
  }

  @NeedLogin()
  @Can('manage', 'Permission')
  @Delete('roles/:bizID/members')
  async clearMembers(@Param('bizID') bizID: string) {
    return this.authzSDK.members.clear(bizID);
  }

  @NeedLogin()
  @Can('manage', 'Permission')
  @Post('search')
  async search(@Body() dto: SearchMembersRequest) {
    const { keyword, type, page, pageSize } = dto;
    return this.authzSDK.search.search({
      query: keyword,
      page,
      pageSize,
    });
  }

  private buildMemberMutationData(
    dto: AddMembersRequest | RemoveMembersRequest,
  ): MemberMutationData {
    const members: MemberMutationData = {};
    if (dto.userIds?.length) {
      members.userList = dto.userIds.map((uid) => ({ userID: uid }));
    }
    if (dto.departmentIds?.length) {
      members.departmentList = dto.departmentIds.map((id) => ({ id }));
    }
    if (dto.chatIds?.length) {
      members.groupChatList = dto.chatIds.map((chatID) => ({ chatID }));
    }
    if (dto.specialScopes?.includes('app_developers')) {
      members.isContainsAdmin = true;
    }
    return members;
  }
}
