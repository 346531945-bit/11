import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  Plus,
  MoreHorizontal,
  Trash2,
  Edit,
  Users,
  Shield,
  Loader2,
} from 'lucide-react';

import { Button } from '@client/src/components/ui/button';
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@client/src/components/ui/tabs';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@client/src/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@client/src/components/ui/dropdown-menu';
import { Input } from '@client/src/components/ui/input';
import { Textarea } from '@client/src/components/ui/textarea';
import { Label } from '@client/src/components/ui/label';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@client/src/components/ui/alert-dialog';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@client/src/components/ui/card';
import { Badge } from '@client/src/components/ui/badge';
import Table from '@lark-apaas/client-toolkit/antd-table';
import type { TableColumnsType } from '@lark-apaas/client-toolkit/antd-table';
import { getRoles, createRole, updateRole, deleteRole } from '@client/src/api/role-manager';
import { listPermissions, listRoleMappings } from '@client/src/api/permissions';
import type { ForceRoleDTO, AuthzPermission, AuthzRolePermission } from '@shared/api.interface';

import MemberSummary from './MemberSummary';
import EditMembersDialog from './EditMembersDialog';
import ConfigPermissionsDialog from './ConfigPermissionsDialog';

const AccountsPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<'roles' | 'permissions'>('roles');
  const [createOpen, setCreateOpen] = useState(false);
  const [editInfoOpen, setEditInfoOpen] = useState(false);
  const [editMembersOpen, setEditMembersOpen] = useState(false);
  const [configPermOpen, setConfigPermOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ForceRoleDTO | null>(null);
  const [currentRole, setCurrentRole] = useState<ForceRoleDTO | null>(null);

  // Form state
  const [formName, setFormName] = useState('');
  const [formBizID, setFormBizID] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formMode, setFormMode] = useState<'create' | 'edit'>('create');

  const {
    data: roles,
    isLoading: rolesLoading,
  } = useQuery<ForceRoleDTO[]>({
    queryKey: ['roles'],
    queryFn: getRoles,
  });

  const {
    data: permissions,
    isLoading: permissionsLoading,
  } = useQuery<AuthzPermission[]>({
    queryKey: ['permissions'],
    queryFn: listPermissions,
  });

  const {
    data: mappings,
    isLoading: mappingsLoading,
  } = useQuery<AuthzRolePermission[]>({
    queryKey: ['role-mappings'],
    queryFn: listRoleMappings,
  });

  const createMutation = useMutation({
    mutationFn: (data: { bizID: string; name: string; description?: string }) =>
      createRole(data),
    retry: false,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['roles'] });
      toast.success('角色创建成功');
      setCreateOpen(false);
      resetForm();
    },
    onError: (error) => {
      toast.error(
        (error as { response?: { data?: { error?: { message?: string } } } })
          .response?.data?.error?.message || '创建失败',
      );
    },
  });

  const updateMutation = useMutation({
    mutationFn: (data: { bizID: string; name?: string; description?: string }) =>
      updateRole(data.bizID, { name: data.name, description: data.description }),
    retry: false,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['roles'] });
      toast.success('角色信息已更新');
      setEditInfoOpen(false);
      resetForm();
    },
    onError: (error) => {
      toast.error(
        (error as { response?: { data?: { error?: { message?: string } } } })
          .response?.data?.error?.message || '更新失败',
      );
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (bizID: string) => deleteRole(bizID),
    retry: false,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['roles'] });
      queryClient.invalidateQueries({ queryKey: ['role-mappings'] });
      toast.success('角色已删除');
      setDeleteTarget(null);
    },
    onError: (error) => {
      toast.error(
        (error as { response?: { data?: { error?: { message?: string } } } })
          .response?.data?.error?.message || '删除失败',
      );
    },
  });

  const resetForm = () => {
    setFormName('');
    setFormBizID('');
    setFormDescription('');
  };

  const openCreate = () => {
    setFormMode('create');
    resetForm();
    setCreateOpen(true);
  };

  const openEditInfo = (role: ForceRoleDTO) => {
    setFormMode('edit');
    setCurrentRole(role);
    setFormName(role.name);
    setFormBizID(role.bizID);
    setFormDescription(role.description);
    setEditInfoOpen(true);
  };

  const openEditMembers = (role: ForceRoleDTO) => {
    setCurrentRole(role);
    setEditMembersOpen(true);
  };

  const openConfigPerm = (role: ForceRoleDTO) => {
    setCurrentRole(role);
    setConfigPermOpen(true);
  };

  const handleSubmitCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim() || !formBizID.trim()) return;
    createMutation.mutate({
      bizID: formBizID.trim(),
      name: formName.trim(),
      description: formDescription.trim() || undefined,
    });
  };

  const handleSubmitEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentRole) return;
    updateMutation.mutate({
      bizID: currentRole.bizID,
      name: formName.trim(),
      description: formDescription,
    });
  };

  const columns: TableColumnsType<ForceRoleDTO> = [
    {
      title: '角色名称',
      dataIndex: 'name',
      key: 'name',
      width: 180,
      render: (_: unknown, record: ForceRoleDTO) => (
        <span className="font-medium text-foreground">{record.name}</span>
      ),
    },
    {
      title: '角色描述',
      dataIndex: 'description',
      key: 'description',
      width: 220,
      ellipsis: true,
      render: (text: string) => (
        <span className="text-muted-foreground">{text || '-'}</span>
      ),
    },
    {
      title: '角色标识',
      dataIndex: 'bizID',
      key: 'bizID',
      width: 180,
      render: (text: string) => (
        <code className="text-xs font-mono bg-muted px-1.5 py-0.5 rounded">
          {text}
        </code>
      ),
    },
    {
      title: '角色成员',
      dataIndex: 'memberCount',
      key: 'members',
      width: 320,
      render: (_: unknown, record: ForceRoleDTO) => (
        <MemberSummary role={record} maxVisible={3} />
      ),
    },
    {
      title: '操作',
      key: 'action',
      width: 140,
      fixed: 'right',
      render: (_: unknown, record: ForceRoleDTO) => (
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            className="text-xs h-7 px-2"
            onClick={() => openEditMembers(record)}
          >
            <Users className="size-3.5 mr-1" />
            编辑成员
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                aria-label="更多操作"
              >
                <MoreHorizontal className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => openEditInfo(record)}>
                <Edit className="size-4 mr-2" />
                编辑角色信息
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="text-destructive"
                onClick={() => setDeleteTarget(record)}
              >
                <Trash2 className="size-4 mr-2" />
                删除角色
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      ),
    },
  ];

  const isLoading = rolesLoading || permissionsLoading || mappingsLoading;

  return (
    <div className="p-6 md:p-8">
      <div className="mb-6">
        <h1 className="text-3xl md:text-4xl font-semibold tracking-tight leading-tight text-foreground">
          账号与权限
        </h1>
        <p className="text-sm text-muted-foreground mt-2">
          管理系统角色、成员和功能权限
        </p>
      </div>

      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as 'roles' | 'permissions')}
        className="w-full"
      >
        <TabsList className="mb-6">
          <TabsTrigger value="roles">角色与成员</TabsTrigger>
          <TabsTrigger value="permissions">权限配置</TabsTrigger>
        </TabsList>

        {/* Tab 1: 角色与成员 */}
        <TabsContent value="roles">
          <div className="flex justify-between items-center mb-4">
            <div className="text-sm text-muted-foreground">
              共 {roles?.length || 0} 个角色
            </div>
            <Button onClick={openCreate}>
              <Plus className="size-4 mr-1.5" />
              添加角色
            </Button>
          </div>

          <Card className="rounded-2xl shadow-sm">
            <CardContent className="p-0">
              {isLoading ? (
                <div className="flex items-center justify-center py-20">
                  <Loader2 className="size-6 animate-spin text-muted-foreground" />
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <Table<ForceRoleDTO>
                    rowKey="bizID"
                    columns={columns}
                    dataSource={roles || []}
                    pagination={false}
                    scroll={{ x: 900 }}
                  />
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 2: 权限配置 */}
        <TabsContent value="permissions">
          <div className="text-sm text-muted-foreground mb-4">
            为每个角色配置功能权限，共 {permissions?.length || 0} 个权限点位
          </div>

          {isLoading ? (
            <div className="flex items-center justify-center py-20">
              <Loader2 className="size-6 animate-spin text-muted-foreground" />
            </div>
          ) : (
            <div className="space-y-3">
              {(roles || []).map((role) => {
                const rolePermCount = (mappings || []).filter(
                  (m) => m.roleKey === role.bizID,
                ).length;
                return (
                  <Card
                    key={role.bizID}
                    className="rounded-2xl shadow-sm hover:shadow-md transition-shadow"
                  >
                    <CardHeader className="flex flex-row items-center justify-between p-6">
                      <div className="flex-1">
                        <CardTitle className="text-lg flex items-center gap-2">
                          <Shield className="size-5 text-primary" />
                          {role.name}
                          <Badge variant="outline" className="ml-2 font-mono text-xs">
                            {role.bizID}
                          </Badge>
                        </CardTitle>
                        <CardDescription className="mt-1.5">
                          {role.description || '暂无描述'}
                        </CardDescription>
                      </div>
                      <div className="flex items-center gap-4">
                        <Badge variant="secondary">
                          已配置 {rolePermCount} 项权限
                        </Badge>
                        <Button
                          variant="secondary"
                          onClick={() => openConfigPerm(role)}
                        >
                          <Shield className="size-4 mr-1.5" />
                          配置权限
                        </Button>
                      </div>
                    </CardHeader>
                  </Card>
                );
              })}
              {(roles || []).length === 0 && (
                <div className="text-center py-12 text-muted-foreground">
                  暂无角色
                </div>
              )}
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* 添加角色 Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>添加角色</DialogTitle>
            <DialogDescription>
              创建新的系统角色，之后可配置成员和权限
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmitCreate} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="role-name">
                角色名称 <span className="text-destructive">*</span>
              </Label>
              <Input
                id="role-name"
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="例如：内容运营"
                autoFocus
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="role-bizid">
                角色标识 <span className="text-destructive">*</span>
              </Label>
              <Input
                id="role-bizid"
                value={formBizID}
                onChange={(e) => setFormBizID(e.target.value)}
                placeholder="snake_case，例如 content_editor"
              />
              <p className="text-xs text-muted-foreground">
                使用下划线命名法（snake_case），创建后不可修改
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="role-desc">角色描述</Label>
              <Textarea
                id="role-desc"
                value={formDescription}
                onChange={(e) => setFormDescription(e.target.value)}
                placeholder="描述该角色的职责和用途"
                rows={3}
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="secondary"
                onClick={() => setCreateOpen(false)}
              >
                取消
              </Button>
              <Button
                type="submit"
                disabled={
                  !formName.trim() ||
                  !formBizID.trim() ||
                  createMutation.isPending
                }
              >
                {createMutation.isPending ? '创建中...' : '创建'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* 编辑角色信息 Dialog */}
      <Dialog open={editInfoOpen} onOpenChange={setEditInfoOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>编辑角色信息</DialogTitle>
            <DialogDescription>
              修改角色名称和描述
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmitEdit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="edit-role-name">角色名称</Label>
              <Input
                id="edit-role-name"
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                autoFocus
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-role-desc">角色描述</Label>
              <Textarea
                id="edit-role-desc"
                value={formDescription}
                onChange={(e) => setFormDescription(e.target.value)}
                rows={3}
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="secondary"
                onClick={() => setEditInfoOpen(false)}
              >
                取消
              </Button>
              <Button type="submit" disabled={updateMutation.isPending}>
                {updateMutation.isPending ? '保存中...' : '保存'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* 编辑成员 Dialog */}
      <EditMembersDialog
        open={editMembersOpen}
        onOpenChange={setEditMembersOpen}
        role={currentRole}
      />

      {/* 配置权限 Dialog */}
      <ConfigPermissionsDialog
        open={configPermOpen}
        onOpenChange={setConfigPermOpen}
        role={currentRole}
        permissions={permissions || []}
        mappings={mappings || []}
      />

      {/* 删除确认 */}
      <AlertDialog
        open={!!deleteTarget}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>确认删除角色？</AlertDialogTitle>
            <AlertDialogDescription>
              角色「{deleteTarget?.name}」将被永久删除，关联的成员和权限配置也会一并移除。此操作不可撤销。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget.bizID)}
              disabled={deleteMutation.isPending}
            >
              {deleteMutation.isPending ? '删除中...' : '删除'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default AccountsPage;
