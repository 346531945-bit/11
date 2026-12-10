import React, { useState, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@client/src/components/ui/dialog';
import { Button } from '@client/src/components/ui/button';
import { Input } from '@client/src/components/ui/input';
import { Label } from '@client/src/components/ui/label';
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from '@client/src/components/ui/select';
import { Switch } from '@client/src/components/ui/switch';
import { Textarea } from '@client/src/components/ui/textarea';
import {
  CREATOR_PLATFORMS,
  CREATOR_PLATFORM_LABELS,
  CREATOR_ACCOUNT_TYPES,
  CREATOR_ACCOUNT_TYPE_LABELS,
} from '@shared/api.interface';
import type {
  CreatorAccount,
  CreatorPlatform,
  CreatorAccountType,
  CreateCreatorDto,
  UpdateCreatorDto,
} from '@shared/api.interface';

interface CreatorFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingCreator?: CreatorAccount | null;
  onSubmit: (
    data: CreateCreatorDto | UpdateCreatorDto,
    id?: string,
  ) => Promise<void>;
  isSubmitting: boolean;
}

const CreatorFormDialog: React.FC<CreatorFormDialogProps> = ({
  open,
  onOpenChange,
  editingCreator,
  onSubmit,
  isSubmitting,
}) => {
  const [name, setName] = useState('');
  const [platform, setPlatform] = useState<CreatorPlatform>('douyin');
  const [profileUrl, setProfileUrl] = useState('');
  const [accountType, setAccountType] = useState<CreatorAccountType>('other');
  const [contentFocus, setContentFocus] = useState('');
  const [priority, setPriority] = useState('0');
  const [remark, setRemark] = useState('');
  const [isEnabled, setIsEnabled] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      if (editingCreator) {
        setName(editingCreator.name);
        setPlatform(editingCreator.platform);
        setProfileUrl(editingCreator.profileUrl);
        setAccountType(editingCreator.accountType);
        setContentFocus(editingCreator.contentFocus);
        setPriority(String(editingCreator.priority));
        setRemark(editingCreator.remark);
        setIsEnabled(editingCreator.isEnabled);
      } else {
        setName('');
        setPlatform('douyin');
        setProfileUrl('');
        setAccountType('other');
        setContentFocus('');
        setPriority('0');
        setRemark('');
        setIsEnabled(true);
      }
      setError('');
    }
  }, [open, editingCreator]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!name.trim()) {
      setError('请输入博主名称');
      return;
    }
    if (!profileUrl.trim()) {
      setError('请输入主页链接');
      return;
    }

    const priorityNum = Number(priority);
    if (Number.isNaN(priorityNum)) {
      setError('优先级必须是数字');
      return;
    }

    const payload: CreateCreatorDto = {
      name: name.trim(),
      platform,
      profileUrl: profileUrl.trim(),
      accountType,
      contentFocus: contentFocus.trim() || undefined,
      priority: priorityNum,
      remark: remark.trim() || undefined,
      isEnabled,
    };

    try {
      await onSubmit(payload, editingCreator?.id);
    } catch {
      // error handled by caller
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[560px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {editingCreator ? '编辑博主' : '新增博主'}
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 mt-2">
          <div className="space-y-2">
            <Label htmlFor="creator-name">
              名称 <span className="text-destructive">*</span>
            </Label>
            <Input
              id="creator-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="输入博主账号名称"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="creator-platform">
                平台 <span className="text-destructive">*</span>
              </Label>
              <Select
                value={platform}
                onValueChange={(v) => setPlatform(v as CreatorPlatform)}
              >
                <SelectTrigger id="creator-platform" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CREATOR_PLATFORMS.map((p) => (
                    <SelectItem key={p} value={p}>
                      {CREATOR_PLATFORM_LABELS[p]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="creator-account-type">
                账号类型 <span className="text-destructive">*</span>
              </Label>
              <Select
                value={accountType}
                onValueChange={(v) =>
                  setAccountType(v as CreatorAccountType)
                }
              >
                <SelectTrigger
                  id="creator-account-type"
                  className="w-full"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CREATOR_ACCOUNT_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {CREATOR_ACCOUNT_TYPE_LABELS[t]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="creator-url">
              主页链接 <span className="text-destructive">*</span>
            </Label>
            <Input
              id="creator-url"
              value={profileUrl}
              onChange={(e) => setProfileUrl(e.target.value)}
              placeholder="https://..."
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="creator-focus">内容方向</Label>
              <Input
                id="creator-focus"
                value={contentFocus}
                onChange={(e) => setContentFocus(e.target.value)}
                placeholder="如：美妆、家居、穿搭"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="creator-priority">优先级</Label>
              <Input
                id="creator-priority"
                type="number"
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                placeholder="数字，默认 0"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="creator-remark">备注</Label>
            <Textarea
              id="creator-remark"
              value={remark}
              onChange={(e) => setRemark(e.target.value)}
              placeholder="选填"
              rows={3}
            />
          </div>

          <div className="flex items-center justify-between pt-2">
            <Label htmlFor="creator-enabled" className="cursor-pointer">
              启用账号
            </Label>
            <Switch
              id="creator-enabled"
              checked={isEnabled}
              onCheckedChange={setIsEnabled}
            />
          </div>

          {error && (
            <div className="text-sm text-destructive">{error}</div>
          )}

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => onOpenChange(false)}
              disabled={isSubmitting}
            >
              取消
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting
                ? '保存中...'
                : editingCreator
                  ? '保存修改'
                  : '创建博主'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default CreatorFormDialog;
