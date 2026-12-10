import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getTaskBinding } from '@client/src/api/task-bindings';
import { getModelCatalog } from '@client/src/api/skills';
import type { TaskBinding, ModelGroupInfo } from '@shared/api.interface';

export interface ModelOption {
  value: string; // providerId:model
  label: string; // providerName - displayName
  modelId: string;
  providerId: string;
  providerName: string;
  model: string;
  isPrimary: boolean;
  displayName?: string;
}

interface UseTaskModelSelectorResult {
  options: ModelOption[];
  primaryModel: string;
  primaryLabel: string;
  isLoading: boolean;
  taskBinding: TaskBinding | undefined;
}

/**
 * 复用的模型选择器 hook：按 taskType 获取绑定信息 + 模型目录，
 * 返回可直接喂给 Select 的 options 列表和主模型信息。
 *
 * 用法：
 *   const { options, primaryModel, isLoading } = useTaskModelSelector('video_understanding');
 */
export function useTaskModelSelector(taskType: string): UseTaskModelSelectorResult {
  const { data: taskBinding, isLoading: bindingLoading } = useQuery<
    TaskBinding | undefined
  >({
    queryKey: ['task-binding', taskType],
    queryFn: () =>
      getTaskBinding(taskType).catch((error: unknown) => {
        const status = (error as { response?: { status?: number } })?.response
          ?.status;
        if (status === 404) return undefined;
        throw error;
      }),
    staleTime: 300_000,
  });

  const { data: modelCatalog } = useQuery<ModelGroupInfo[]>({
    queryKey: ['model-catalog'],
    queryFn: () => getModelCatalog(),
    staleTime: 300_000,
  });

  // displayName 映射：providerId|modelId(lower) -> displayName
  const displayNameMap = useMemo(() => {
    const map = new Map<string, string>();
    if (!modelCatalog) return map;
    for (const group of modelCatalog) {
      for (const m of group.models) {
        if (m.providerId && m.displayName) {
          const key = `${m.providerId}|${m.modelId.toLowerCase()}`;
          map.set(key, m.displayName);
        }
      }
    }
    return map;
  }, [modelCatalog]);

  const options: ModelOption[] = useMemo(() => {
    if (!taskBinding) return [];
    const opts: ModelOption[] = [];
    if (taskBinding.primaryModel) {
      const providerId = taskBinding.primaryProviderId || 'unconfigured';
      const dnKey = `${providerId}|${taskBinding.primaryModel.toLowerCase()}`;
      const displayName = displayNameMap.get(dnKey);
      opts.push({
        value: `${providerId}:${taskBinding.primaryModel}`,
        label: `${taskBinding.primaryProviderName || taskBinding.primaryProviderId || '未配置服务商'} - ${displayName || taskBinding.primaryModel}`,
        modelId: taskBinding.primaryModel,
        providerId,
        providerName:
          taskBinding.primaryProviderName ?? taskBinding.primaryProviderId ?? '',
        model: taskBinding.primaryModel,
        isPrimary: true,
        displayName,
      });
    }
    (taskBinding.fallbackProviders ?? []).forEach((fb) => {
      if (!fb.model) return;
      const providerId = fb.providerId || 'unconfigured';
      const dnKey = `${providerId}|${fb.model.toLowerCase()}`;
      const displayName = displayNameMap.get(dnKey);
      opts.push({
        value: `${providerId}:${fb.model}`,
        label: `${fb.providerName || fb.providerId || '未配置服务商'} - ${displayName || fb.model}`,
        modelId: fb.model,
        providerId,
        providerName: fb.providerName || fb.providerId || '',
        model: fb.model,
        isPrimary: false,
        displayName,
      });
    });
    return opts;
  }, [taskBinding, displayNameMap]);

  const primaryModel = taskBinding?.primaryModel ?? '';
  const primaryLabel = useMemo(() => {
    const primary = options.find((o) => o.isPrimary);
    return primary?.label ?? primaryModel;
  }, [options, primaryModel]);

  return {
    options,
    primaryModel,
    primaryLabel,
    isLoading: bindingLoading,
    taskBinding,
  };
}
