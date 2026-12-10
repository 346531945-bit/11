import React, { useState, useEffect, useMemo } from 'react';
import { toast } from 'sonner';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Shield, Check } from 'lucide-react';

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@client/src/components/ui/dialog';
import { Button } from '@client/src/components/ui/button';
import {
  Accordion,
  AccordionItem,
  AccordionTrigger,
  AccordionContent,
} from '@client/src/components/ui/accordion';
import { Checkbox } from '@client/src/components/ui/checkbox';
import { Badge } from '@client/src/components/ui/badge';
import { batchUpdateRoleMappings } from '@client/src/api/permissions';
import type {
  ForceRoleDTO,
  AuthzPermission,
  AuthzRolePermission,
} from '@shared/api.interface';

const SUBJECT_LABELS: Record<string, string> = {
  Overview: '总览',
  Product: '产品库',
  Character: '人物形象库',
  Script: '脚本库',
  Error: '错误记忆库',
  Consistency: '一致性保障',
  VideoProduction: 'AI视频剪辑',
  FinalVideo: '成片管理',
  HookTest: '开头脚本测试',
  Skill: '技能库',
  ApiConfig: 'API授权',
  OperationLog: '操作日志',
  Account: '账号管理',
  Permission: '权限管理',
};

interface ConfigPermissionsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  role: ForceRoleDTO | null;
  permissions: AuthzPermission[];
  mappings: AuthzRolePermission[];
}

const ConfigPermissionsDialog: React.FC<ConfigPermissionsDialogProps> = ({
  open,
  onOpenChange,
  role,
  permissions,
  mappings,
}) => {
  const queryClient = useQueryClient();
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Group permissions by subject
  const grouped = useMemo(() => {
    const result: Record<string, AuthzPermission[]> = {};
    for (const p of permissions) {
      if (!result[p.subject]) result[p.subject] = [];
      result[p.subject].push(p);
    }
    return result;
  }, [permissions]);

  // Initialize selected IDs from mappings
  useEffect(() => {
    if (!open || !role) return;
    const roleMappings = mappings.filter(
      (m) => m.roleKey === role.bizID,
    );
    setSelectedIds(new Set(roleMappings.map((m) => m.permissionId)));
  }, [open, role, mappings]);

  const allPermissionIds = useMemo(
    () => new Set(permissions.map((p) => p.id)),
    [permissions],
  );

  const handleToggle = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleToggleSubject = (subject: string) => {
    const subjectPerms = grouped[subject] || [];
    const allChecked = subjectPerms.every((p) => selectedIds.has(p.id));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allChecked) {
        for (const p of subjectPerms) next.delete(p.id);
      } else {
        for (const p of subjectPerms) next.add(p.id);
      }
      return next;
    });
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!role) return;

      const currentMappingIds = new Set(
        mappings
          .filter((m) => m.roleKey === role.bizID)
          .map((m) => m.permissionId),
      );

      const addPermissionIds: string[] = [];
      const removePermissionIds: string[] = [];

      for (const id of allPermissionIds) {
        const wasSelected = currentMappingIds.has(id);
        const isSelected = selectedIds.has(id);
        if (isSelected && !wasSelected) addPermissionIds.push(id);
        if (!isSelected && wasSelected) removePermissionIds.push(id);
      }

      if (addPermissionIds.length === 0 && removePermissionIds.length === 0)
        return;

      await batchUpdateRoleMappings({
        roleKey: role.bizID,
        addPermissionIds,
        removePermissionIds,
      });
    },
    retry: false,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['role-mappings'] });
      toast.success('权限配置已保存');
      onOpenChange(false);
    },
    onError: (error) => {
      toast.error(
        (error as { response?: { data?: { error?: { message?: string } } } })
          .response?.data?.error?.message || '保存失败',
      );
    },
  });

  const subjects = Object.keys(grouped).sort((a, b) => {
    const labelA = SUBJECT_LABELS[a] || a;
    const labelB = SUBJECT_LABELS[b] || b;
    return labelA.localeCompare(labelB, 'zh-CN');
  });

  // Default value for accordion - expand first subject
  const defaultValue = subjects[0] ? [subjects[0]] : [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Shield className="size-5" />
            配置权限 — {role?.name || ''}
          </DialogTitle>
          <DialogDescription>
            勾选该角色拥有的功能权限，按模块分组管理
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto -mx-6 px-6">
          {subjects.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              暂无权限点位
            </div>
          ) : (
            <Accordion type="multiple" defaultValue={defaultValue}>
              {subjects.map((subject) => {
                const perms = grouped[subject] || [];
                const checkedCount = perms.filter((p) =>
                  selectedIds.has(p.id),
                ).length;
                const allChecked =
                  perms.length > 0 && checkedCount === perms.length;
                const someChecked = checkedCount > 0 && !allChecked;

                return (
                  <AccordionItem key={subject} value={subject}>
                    <AccordionTrigger className="hover:no-underline py-3">
                      <div className="flex items-center justify-between flex-1 pr-2">
                        <div className="flex items-center gap-3">
                          <Checkbox
                            checked={
                              allChecked
                                ? true
                                : someChecked
                                  ? 'indeterminate'
                                  : false
                            }
                            onCheckedChange={(checked) => {
                              if (checked === 'indeterminate') return;
                              handleToggleSubject(subject);
                            }}
                            onClick={(e) => e.stopPropagation()}
                            aria-label={`全选${SUBJECT_LABELS[subject] || subject}`}
                          />
                          <span className="font-medium">
                            {SUBJECT_LABELS[subject] || subject}
                          </span>
                        </div>
                        <Badge
                          variant={checkedCount > 0 ? 'default' : 'secondary'}
                          className="ml-auto"
                        >
                          {checkedCount}/{perms.length}
                        </Badge>
                      </div>
                    </AccordionTrigger>
                    <AccordionContent>
                      <div className="space-y-2 pl-7">
                        {perms.map((perm) => (
                          <div
                            key={perm.id}
                            className="flex items-start gap-3 py-2 px-2 rounded-md hover:bg-muted transition-colors"
                          >
                            <Checkbox
                              id={`perm-${perm.id}`}
                              checked={selectedIds.has(perm.id)}
                              onCheckedChange={() => handleToggle(perm.id)}
                              className="mt-0.5"
                            />
                            <label
                              htmlFor={`perm-${perm.id}`}
                              className="flex-1 cursor-pointer select-none"
                            >
                              <div className="text-sm font-medium">
                                {perm.description}
                              </div>
                              <div className="text-xs text-muted-foreground mt-0.5 font-mono">
                                {perm.action}:{perm.subject}
                              </div>
                            </label>
                          </div>
                        ))}
                      </div>
                    </AccordionContent>
                  </AccordionItem>
                );
              })}
            </Accordion>
          )}
        </div>

        <DialogFooter>
          <Button
            variant="secondary"
            onClick={() => onOpenChange(false)}
          >
            取消
          </Button>
          <Button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending}>
            {saveMutation.isPending ? '保存中...' : '保存'}
            <Check className="size-4 ml-1.5" />
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default ConfigPermissionsDialog;
