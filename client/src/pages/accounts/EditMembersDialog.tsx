import React, { useState, useEffect } from 'react';
import { toast } from 'sonner';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Building, Globe, Users } from 'lucide-react';

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@client/src/components/ui/dialog';
import { Button } from '@client/src/components/ui/button';
import { Switch } from '@client/src/components/ui/switch';
import { Label } from '@client/src/components/ui/label';
import { UserSelect } from '@client/src/components/business-ui/user-select';
import { DepartmentSelect } from '@client/src/components/business-ui/department-select';
import { ChatSelect } from '@client/src/components/business-ui/chat-select';
import type { Department } from '@client/src/components/business-ui/department-select/types';
import type { Chat } from '@client/src/components/business-ui/chat-select/types';
import {
  clearRoleMembers,
  addRoleMembers,
} from '@client/src/api/role-manager';
import { Badge } from '@client/src/components/ui/badge';
import type {
  ForceRoleDTO,
  RoleMemberSpecialScope,
} from '@shared/api.interface';
import { ROLE_MEMBER_SPECIAL_SCOPE_LABELS } from '@shared/api.interface';

interface EditMembersDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  role: ForceRoleDTO | null;
}

const EditMembersDialog: React.FC<EditMembersDialogProps> = ({
  open,
  onOpenChange,
  role,
}) => {
  const queryClient = useQueryClient();
  const [userIds, setUserIds] = useState<string[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [chats, setChats] = useState<Chat[]>([]);
  const [appDevelopers, setAppDevelopers] = useState(false);
  const [hasAllEmployees, setHasAllEmployees] = useState(false);
  const [hasInternetPublic, setHasInternetPublic] = useState(false);

  useEffect(() => {
    if (!open || !role) return;
    setUserIds(
      role.members.find((m) => m.type === 'user')?.ids ?? [],
    );
    const deptMember = role.members.find(
      (m) => m.type === 'department',
    );
    if (deptMember && deptMember.type === 'department') {
      setDepartments(
        deptMember.ids.map((id, i) => ({
          id,
          name: deptMember.names[i] || id,
          raw: {
            departmentID: id,
            larkDepartmentID: id,
            name: { zh_cn: deptMember.names[i] || id, en_us: '' },
          },
        })),
      );
    } else {
      setDepartments([]);
    }
    const chatMember = role.members.find((m) => m.type === 'chat');
    if (chatMember && chatMember.type === 'chat') {
      setChats(
        chatMember.ids.map((id, i) => ({
          id,
          name: chatMember.names[i] || id,
          avatar: chatMember.avatars[i] || '',
          raw: {
            chatID: id,
            name: { zh_cn: chatMember.names[i] || id, en_us: '' },
            avatar: chatMember.avatars[i] || '',
          },
        })),
      );
    } else {
      setChats([]);
    }
    setAppDevelopers(role.specialScopes.includes('app_developers'));
    setHasAllEmployees(role.specialScopes.includes('all_employees'));
    setHasInternetPublic(
      role.specialScopes.includes('internet_public'),
    );
  }, [open, role]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!role) return;
      await clearRoleMembers(role.bizID);

      const specialScopes: RoleMemberSpecialScope[] = [];
      if (appDevelopers) specialScopes.push('app_developers');
      if (hasAllEmployees) specialScopes.push('all_employees');
      if (hasInternetPublic) specialScopes.push('internet_public');

      await addRoleMembers(role.bizID, {
        userIds: userIds.length > 0 ? userIds : undefined,
        departmentIds:
          departments.length > 0
            ? departments.map((d) => d.id)
            : undefined,
        chatIds:
          chats.length > 0 ? chats.map((c) => c.id) : undefined,
        specialScopes:
          specialScopes.length > 0 ? specialScopes : undefined,
      });
    },
    retry: false,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['roles'] });
      toast.success('成员已更新');
      onOpenChange(false);
    },
    onError: (error) => {
      toast.error(
        (error as { response?: { data?: { error?: { message?: string } } } })
          .response?.data?.error?.message || '更新失败',
      );
    },
  });

  const handleSave = () => {
    saveMutation.mutate();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>
            编辑成员 — {role?.name || ''}
          </DialogTitle>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto space-y-5 pr-1">
          {/* 特殊成员范围 */}
          <div className="space-y-3">
            <Label className="text-sm font-medium">特殊成员范围</Label>
            <div className="space-y-2.5">
              {(hasAllEmployees || hasInternetPublic || appDevelopers) ? (
                <>
                  {hasAllEmployees && (
                    <div className="flex items-center justify-between px-4 py-3 rounded-xl bg-muted">
                      <div className="flex items-center gap-3">
                        <div className="flex items-center justify-center size-8 rounded-full bg-primary/10 text-primary">
                          <Building className="size-4" />
                        </div>
                        <div>
                          <div className="text-sm font-medium">
                            {ROLE_MEMBER_SPECIAL_SCOPE_LABELS.all_employees}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            企业内所有员工自动获得该角色
                          </div>
                        </div>
                      </div>
                      <Badge variant="secondary">已包含</Badge>
                    </div>
                  )}
                  {hasInternetPublic && (
                    <div className="flex items-center justify-between px-4 py-3 rounded-xl bg-muted">
                      <div className="flex items-center gap-3">
                        <div className="flex items-center justify-center size-8 rounded-full bg-primary/10 text-primary">
                          <Globe className="size-4" />
                        </div>
                        <div>
                          <div className="text-sm font-medium">
                            {ROLE_MEMBER_SPECIAL_SCOPE_LABELS.internet_public}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            匿名访客自动获得该角色
                          </div>
                        </div>
                      </div>
                      <Badge variant="secondary">已包含</Badge>
                    </div>
                  )}
                  <div className="flex items-center justify-between px-4 py-3 rounded-xl bg-muted">
                    <div className="flex items-center gap-3">
                      <div className="flex items-center justify-center size-8 rounded-full bg-primary/10 text-primary">
                        <Users className="size-4" />
                      </div>
                      <div>
                        <div className="text-sm font-medium">
                          {ROLE_MEMBER_SPECIAL_SCOPE_LABELS.app_developers}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          应用的协作者和开发者
                        </div>
                      </div>
                    </div>
                    <Switch
                      checked={appDevelopers}
                      onCheckedChange={setAppDevelopers}
                    />
                  </div>
                </>
              ) : (
                <div className="flex items-center justify-between px-4 py-3 rounded-xl bg-muted">
                  <div className="flex items-center gap-3">
                    <div className="flex items-center justify-center size-8 rounded-full bg-primary/10 text-primary">
                      <Users className="size-4" />
                    </div>
                    <div>
                      <div className="text-sm font-medium">
                        {ROLE_MEMBER_SPECIAL_SCOPE_LABELS.app_developers}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        应用的协作者和开发者
                      </div>
                    </div>
                  </div>
                  <Switch
                    checked={appDevelopers}
                    onCheckedChange={setAppDevelopers}
                  />
                </div>
              )}
            </div>
          </div>

          <div className="border-t border-border pt-5 space-y-4">
            <Label className="text-sm font-medium">指定成员</Label>

            <div className="space-y-2">
              <Label className="text-xs text-muted-foreground">
                用户
              </Label>
              <UserSelect
                multiple
                value={userIds}
                onChange={setUserIds}
                placeholder="搜索并添加用户"
                triggerType="search"
              />
            </div>

            <div className="space-y-2">
              <Label className="text-xs text-muted-foreground">
                部门
              </Label>
              <DepartmentSelect
                multiple
                value={departments}
                onChange={(value) =>
                  setDepartments(Array.isArray(value) ? value : [])
                }
                placeholder="搜索并添加部门"
                triggerType="search"
              />
            </div>

            <div className="space-y-2">
              <Label className="text-xs text-muted-foreground">
                群组
              </Label>
              <ChatSelect
                multiple
                valueType="object"
                value={chats}
                onChange={(value) =>
                  setChats(Array.isArray(value) ? value : [])
                }
                placeholder="搜索并添加群组"
                triggerType="search"
              />
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button
            variant="secondary"
            onClick={() => onOpenChange(false)}
          >
            取消
          </Button>
          <Button onClick={handleSave} disabled={saveMutation.isPending}>
            {saveMutation.isPending ? '保存中...' : '保存'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default EditMembersDialog;
