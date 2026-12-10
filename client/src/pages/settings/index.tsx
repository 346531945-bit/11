import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@client/src/components/ui/card';
import { Input } from '@client/src/components/ui/input';
import { Button } from '@client/src/components/ui/button';
import { Skeleton } from '@client/src/components/ui/skeleton';
import PageHeader from '@client/src/components/ui/PageHeader';
import { toast } from 'sonner';
import { logger } from '@lark-apaas/client-toolkit/logger';
import { getApiErrorMessage } from '@client/src/lib/api-error';
import { getSettings, updateSetting } from '@client/src/api/system-settings';
import type { SystemSettingItem } from '@shared/api.interface';
import {
  Coins,
  DollarSign,
  Pencil,
  Check,
  X,
} from 'lucide-react';

interface SettingCardProps {
  setting: SystemSettingItem | undefined;
  title: string;
  description: string;
  icon: React.ReactNode;
  iconBg: string;
  iconColor: string;
  unit: string;
  defaultValue: number;
  onSave: (value: number) => Promise<void>;
}

const SettingCard: React.FC<SettingCardProps> = ({
  setting,
  title,
  description,
  icon,
  iconBg,
  iconColor,
  unit,
  defaultValue,
  onSave,
}) => {
  const [editing, setEditing] = useState(false);
  const [editValue, setEditValue] = useState<string>('');
  const [saving, setSaving] = useState(false);

  const currentValue: number = setting ? Number(setting.value) : defaultValue;

  const handleStartEdit = () => {
    setEditValue(String(currentValue));
    setEditing(true);
  };

  const handleCancel = () => {
    setEditing(false);
    setEditValue('');
  };

  const handleSave = async () => {
    const num = Number(editValue);
    if (Number.isNaN(num) || num <= 0) {
      toast.error('请输入有效的正数');
      return;
    }
    setSaving(true);
    try {
      await onSave(num);
      setEditing(false);
      setEditValue('');
      toast.success('配置已更新');
    } catch (err: unknown) {
      logger.error('更新配置失败', err);
      toast.error(getApiErrorMessage(err, '更新失败'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="rounded-2xl" data-ai-section-type="card-list">
      <CardHeader className="pb-3">
        <div className="flex items-start gap-3">
          <div
            className={`flex-shrink-0 w-10 h-10 rounded-xl ${iconBg} ${iconColor} flex items-center justify-center`}
          >
            {icon}
          </div>
          <div className="flex-1 min-w-0">
            <CardTitle className="text-base font-medium">{title}</CardTitle>
            <CardDescription className="text-xs mt-1">
              {description}
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <div className="flex items-end gap-3">
          <div className="flex-1">
            {editing ? (
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <Input
                    type="number"
                    value={editValue}
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                      setEditValue(e.target.value)
                    }
                    className="text-2xl font-semibold"
                    step="0.01"
                    min="0"
                  />
                  <span className="text-sm text-muted-foreground flex-shrink-0">
                    {unit}
                  </span>
                </div>
              </div>
            ) : (
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-semibold text-foreground">
                  {currentValue}
                </span>
                <span className="text-sm text-muted-foreground">
                  {unit}
                </span>
              </div>
            )}
          </div>
          {editing ? (
            <div className="flex items-center gap-1.5 pb-0.5">
              <Button
                size="sm"
                onClick={handleSave}
                disabled={saving}
                aria-label="保存"
              >
                <Check className="w-4 h-4 mr-1" />
                保存
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={handleCancel}
                disabled={saving}
                aria-label="取消"
              >
                <X className="w-4 h-4" />
              </Button>
            </div>
          ) : (
            <Button
              size="sm"
              variant="outline"
              onClick={handleStartEdit}
              className="flex-shrink-0"
              aria-label="编辑"
            >
              <Pencil className="w-4 h-4 mr-1" />
              编辑
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
};

const SettingsSkeleton: React.FC = () => (
  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
    {Array.from({ length: 2 }).map((_, i: number) => (
      <Card key={i} className="rounded-2xl">
        <CardHeader className="pb-3">
          <div className="flex items-start gap-3">
            <Skeleton className="w-10 h-10 rounded-xl flex-shrink-0" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-5 w-24" />
              <Skeleton className="h-3 w-40" />
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="flex items-end gap-3">
            <Skeleton className="h-9 w-32" />
            <Skeleton className="h-4 w-10" />
            <div className="flex-1" />
            <Skeleton className="h-9 w-20" />
          </div>
        </CardContent>
      </Card>
    ))}
  </div>
);

const SystemSettingsPage: React.FC = () => {
  const queryClient = useQueryClient();

  const { data, isLoading, error } = useQuery({
    queryKey: ['system-settings'],
    queryFn: getSettings,
  });

  const settings = data?.items ?? [];

  const findSetting = (key: string): SystemSettingItem | undefined =>
    settings.find((s: SystemSettingItem) => s.key === key);

  const updateMutation = useMutation({
    mutationFn: ({ key, value }: { key: string; value: number }) =>
      updateSetting(key, value),
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['system-settings'] });
    },
  });

  const handleSave = async (key: string, value: number) => {
    await updateMutation.mutateAsync({ key, value });
  };

  if (error) {
    return (
      <div className="p-6 md:p-8">
        <PageHeader title="系统设置" description="管理系统全局配置项" />
        <Card className="rounded-2xl">
          <CardContent className="py-10 text-center">
            <p className="text-sm text-destructive">
              加载失败：
              {(error as Error).message || '请稍后重试'}
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="p-6 md:p-8">
      <PageHeader
        title="系统设置"
        description="管理系统全局配置与换算规则"

      />

      {isLoading ? (
        <SettingsSkeleton />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-w-3xl">
          <SettingCard
            setting={findSetting('points_per_yuan')}
            title="积分换算"
            description="每元人民币对应多少积分，用于成本统计时的积分换算"
            icon={<Coins className="w-5 h-5" />}
            iconBg="bg-amber-50"
            iconColor="text-amber-600"
            unit="积分/元"
            defaultValue={100}
            onSave={(v: number) => handleSave('points_per_yuan', v)}
          />
          <SettingCard
            setting={findSetting('usd_to_cny_rate')}
            title="美元汇率"
            description="1 美元兑换多少人民币，用于美元计价模型的成本换算"
            icon={<DollarSign className="w-5 h-5" />}
            iconBg="bg-green-50"
            iconColor="text-green-600"
            unit="人民币/美元"
            defaultValue={7.2}
            onSave={(v: number) => handleSave('usd_to_cny_rate', v)}
          />
        </div>
      )}
    </div>
  );
};

export default SystemSettingsPage;
