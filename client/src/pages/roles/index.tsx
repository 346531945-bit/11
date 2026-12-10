import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  Plus,
  Users,
  Shield,
  Loader2,
  Trash2,
  Edit,
} from 'lucide-react';

import { Button } from '@client/src/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@client/src/components/ui/dialog';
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
  AlertDialogTitle,
} from '@client/src/components/ui/alert-dialog';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@client/src/components/ui/card';
import { Badge } from '@client/src/components/ui/badge';
import PageHeader from '@client/src/components/ui/PageHeader';
import { getRoles, createRole, updateRole, deleteRole } from '@client/src/api/role-manager';
import type { ForceRoleDTO } from '@shared/api.interface';
import MemberSummary from '@client/src/pages/accounts/MemberSummary';
import EditMembersDialog from '@client/src/pages/accounts/EditMembersDialog';
import { logger } from '@lark-apaas/client-toolkit/logger';
import { getApiErrorMessage } from '@client/src/lib/api-error';

const RolesPage: React.FC = () => {
  const queryClient = useQueryClient();

  const [createOpen, setCreateOpen] = useState(false);
  const [editInfoOpen, setEditInfoOpen] = useState(false);
  const [editMembersOpen, setEditMembersOpen] = useState(false);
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

  const createMutation = useMutation({
    mutationFn: (data: { name: string; bizID: string; description: string }) =>
      createRole(data),
    retry: false,
    onSuccess: () => {
      toast.success('角色创建成功');
      setCreateOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['roles'] });
    },
    onError: (err: unknown) => {
      logger.error('创建角色失败', err);
      toast.error(getApiErrorMessage(err, '创建失败，请稍后重试'));
    },
  });

  const updateMutation = useMutation({
    mutationFn: (data: { bizID: string; name: string; description: string }) =>
      updateRole(data.bizID, { name: data.name, description: data.description }),
    retry: false,
    onSuccess: () => {
      toast.success('角色信息已更新');
      setEditInfoOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['roles'] });
    },
    onError: (err: unknown) => {
      logger.error('更新角色失败', err);
      toast.error(getApiErrorMessage(err, '更新失败，请稍后重试'));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (bizID: string) => deleteRole(bizID),
    retry: false,
    onSuccess: () => {
      toast.success('角色已删除');
      setDeleteTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['roles'] });
    },
    onError: (err: unknown) => {
      logger.error('删除角色失败', err);
      toast.error(getApiErrorMessage(err, '删除失败，请稍后重试'));
    },
  });

  const handleOpenCreate = () => {
    setFormMode('create');
    setFormName('');
    setFormBizID('');
    setFormDescription('');
    setCreateOpen(true);
  };

  const handleOpenEdit = (role: ForceRoleDTO) => {
    setCurrentRole(role);
    setFormMode('edit');
    setFormName(role.name);
    setFormBizID(role.bizID);
    setFormDescription(role.description || '');
    setEditInfoOpen(true);
  };

  const handleSubmitCreate = () => {
    if (!formName.trim()) {
      toast.error('请输入角色名称');
      return;
    }
    if (!formBizID.trim()) {
      toast.error('请输入角色标识');
      return;
    }
    createMutation.mutate({
      name: formName.trim(),
      bizID: formBizID.trim(),
      description: formDescription.trim(),
    });
  };

  const handleSubmitEdit = () => {
    if (!currentRole) return;
    if (!formName.trim()) {
      toast.error('请输入角色名称');
      return;
    }
    updateMutation.mutate({
      bizID: currentRole.bizID,
      name: formName.trim(),
      description: formDescription.trim(),
    });
  };

  const handleOpenMembers = (role: ForceRoleDTO) => {
    setCurrentRole(role);
    setEditMembersOpen(true);
  };

  return (
    <div className="min-h-screen">
      <PageHeader
        title="角色管理"
        description="管理应用中的角色与成员，配置不同角色的权限范围"
      />

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-lg">角色列表</CardTitle>
              <CardDescription className="mt-1">
                共 {roles?.length || 0} 个角色
              </CardDescription>
            </div>
            <Button onClick={handleOpenCreate} className="gap-2">
              <Plus className="w-4 h-4" />
              新建角色
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {rolesLoading ? (
            <div className="flex items-center justify-center py-12 text-muted-foreground">
              <Loader2 className="w-5 h-5 mr-3 animate-spin" />
              加载中...
            </div>
          ) : (roles || []).length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
              <Shield className="w-12 h-12 mb-3 opacity-30" />
              <p className="text-sm">暂无角色</p>
            </div>
          ) : (
            <div className="space-y-3">
              {(roles || []).map((role) => (
                <div
                  key={role.bizID}
                  className="flex items-start justify-between p-4 border border-border rounded-lg hover:bg-muted/30 transition-colors"
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <h3 className="text-sm font-semibold text-foreground">
                        {role.name}
                      </h3>
                      <Badge variant="secondary" className="font-mono text-[10px]">
                        {role.bizID}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground mb-2">
                      {role.description || '暂无描述'}
                    </p>
                    <div className="flex items-center gap-4">
                      <MemberSummary role={role} />
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0 ml-4">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleOpenMembers(role)}
                      className="gap-1.5"
                    >
                      <Users className="w-3.5 h-3.5" />
                      成员
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => handleOpenEdit(role)}
                      className="gap-1.5"
                    >
                      <Edit className="w-3.5 h-3.5" />
                      编辑
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setDeleteTarget(role)}
                      className="text-destructive hover:text-destructive gap-1.5"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* 新建角色弹窗 */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>新建角色</DialogTitle>
            <DialogDescription>
              创建新的应用角色，配置后可分配给团队成员
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label>角色名称</Label>
              <Input
                value={formName}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setFormName(e.target.value)
                }
                placeholder="如：内容运营、产品经理"
              />
            </div>
            <div className="space-y-1.5">
              <Label>角色标识</Label>
              <Input
                value={formBizID}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setFormBizID(e.target.value)
                }
                placeholder="英文标识，如 content_operator"
                className="font-mono"
              />
            </div>
            <div className="space-y-1.5">
              <Label>描述</Label>
              <Textarea
                value={formDescription}
                onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
                  setFormDescription(e.target.value)
                }
                placeholder="简要描述该角色的职责范围"
                rows={3}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              取消
            </Button>
            <Button onClick={handleSubmitCreate} disabled={createMutation.isPending}>
              {createMutation.isPending && (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              )}
              创建
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 编辑角色弹窗 */}
      <Dialog open={editInfoOpen} onOpenChange={setEditInfoOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>编辑角色</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label>角色名称</Label>
              <Input
                value={formName}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setFormName(e.target.value)
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label>描述</Label>
              <Textarea
                value={formDescription}
                onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
                  setFormDescription(e.target.value)
                }
                rows={3}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setEditInfoOpen(false)}>
              取消
            </Button>
            <Button onClick={handleSubmitEdit} disabled={updateMutation.isPending}>
              {updateMutation.isPending && (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              )}
              保存
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 成员管理弹窗 */}
      <EditMembersDialog
        open={editMembersOpen}
        onOpenChange={setEditMembersOpen}
        role={currentRole}
      />

      {/* 删除确认 */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(v) => !v && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogTitle>确认删除</AlertDialogTitle>
          <AlertDialogDescription>
            确定要删除角色「{deleteTarget?.name}」吗？删除后已分配该角色的成员将失去对应权限。
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget.bizID)}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleteMutation.isPending && (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              )}
              确认删除
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default RolesPage;
