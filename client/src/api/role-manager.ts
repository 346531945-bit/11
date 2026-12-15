import { axiosForBackend } from '@lark-apaas/client-toolkit/utils/getAxiosForBackend';
import type {
  ForceRoleDTO,
  ForceRoleMember,
  RoleMemberSpecialScope,
  CreateRoleRequest,
  UpdateRoleRequest,
  AddMembersRequest,
  RemoveMembersRequest,
  SearchMembersRequest,
  SearchResponse,
} from '@shared/api.interface';

interface SDKRoleMember {
  userList: Array<{ userID: string; name?: string; avatar?: string }>;
  departmentList: Array<{ id: string; name?: { zh_cn: string; en_us: string } }>;
  groupChatList: Array<{ chatID: string; name?: { zh_cn: string; en_us: string }; avatar?: string }>;
  allEmployees: boolean;
  public: boolean;
  presetGroup: { isContainsAdmin: boolean };
}

interface SDKForceRoleDTO {
  bizID: string;
  name: string;
  description: string;
  roleMembers: SDKRoleMember;
  createdAt: number;
  updatedAt: number;
  memberCount?: number;
}

function adaptRole(raw: SDKForceRoleDTO): ForceRoleDTO {
  const { roleMembers } = raw;
  const specialScopes: RoleMemberSpecialScope[] = [];
  if (roleMembers.allEmployees) specialScopes.push('all_employees');
  if (roleMembers.public) specialScopes.push('internet_public');
  if (roleMembers.presetGroup?.isContainsAdmin) specialScopes.push('app_developers');

  const members: ForceRoleMember[] = [];

  if (roleMembers.userList?.length > 0) {
    members.push({
      type: 'user',
      ids: roleMembers.userList.map((u) => u.userID),
    });
  }

  if (roleMembers.departmentList?.length > 0) {
    members.push({
      type: 'department',
      ids: roleMembers.departmentList.map((d) => d.id),
      names: roleMembers.departmentList.map(
        (d) => d.name?.zh_cn || d.name?.en_us || d.id,
      ),
    });
  }

  if (roleMembers.groupChatList?.length > 0) {
    members.push({
      type: 'chat',
      ids: roleMembers.groupChatList.map((c) => c.chatID),
      names: roleMembers.groupChatList.map(
        (c) => c.name?.zh_cn || c.name?.en_us || c.chatID,
      ),
      avatars: roleMembers.groupChatList.map((c) => c.avatar || ''),
    });
  }

  const memberCount =
    raw.memberCount ??
    (roleMembers.userList?.length ?? 0) +
      (roleMembers.departmentList?.length ?? 0) +
      (roleMembers.groupChatList?.length ?? 0);

  return {
    bizID: raw.bizID,
    name: raw.name,
    description: raw.description,
    specialScopes,
    members,
    memberCount,
    createdAt: new Date(raw.createdAt * 1000).toISOString(),
    updatedAt: new Date(raw.updatedAt * 1000).toISOString(),
  };
}

export async function getRoles(): Promise<ForceRoleDTO[]> {
  const res = await axiosForBackend.get('/api/role_manager/roles');
  // 后端可能返回数组，也可能返回 { roles: [...] }，两种都兼容
  const raw = res.data as SDKForceRoleDTO[] | { roles?: SDKForceRoleDTO[] } | null;
  const list: SDKForceRoleDTO[] = Array.isArray(raw) ? raw : (raw?.roles ?? []);
  return list.map(adaptRole);
}

export async function createRole(data: CreateRoleRequest): Promise<ForceRoleDTO> {
  const res = await axiosForBackend.post('/api/role_manager/roles', data);
  return adaptRole(res.data);
}

export async function updateRole(
  bizID: string,
  data: UpdateRoleRequest,
): Promise<void> {
  await axiosForBackend.put(`/api/role_manager/roles/${bizID}`, data);
}

export async function deleteRole(bizID: string): Promise<void> {
  await axiosForBackend.delete(`/api/role_manager/roles/${bizID}`);
}

export async function addRoleMembers(
  bizID: string,
  data: AddMembersRequest,
): Promise<void> {
  await axiosForBackend.post(
    `/api/role_manager/roles/${bizID}/members`,
    data,
  );
}

export async function removeRoleMembers(
  bizID: string,
  data: RemoveMembersRequest,
): Promise<void> {
  await axiosForBackend.post(
    `/api/role_manager/roles/${bizID}/members/batch_remove`,
    data,
  );
}

export async function clearRoleMembers(bizID: string): Promise<void> {
  await axiosForBackend.delete(
    `/api/role_manager/roles/${bizID}/members`,
  );
}

export async function searchMembers(
  data: SearchMembersRequest,
): Promise<SearchResponse> {
  const res = await axiosForBackend.post('/api/role_manager/search', data);
  return res.data;
}
