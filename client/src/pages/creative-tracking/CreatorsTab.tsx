import React, { useState, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { toast } from 'sonner';
import { logger } from '@lark-apaas/client-toolkit/logger';
import { Plus, Search, Pencil, Trash2, Power, AlertCircle, RefreshCw } from 'lucide-react';
import { QueryErrorState } from '@client/src/components/QueryErrorState';
import {
  Alert,
  AlertDescription,
} from '@client/src/components/ui/alert';
import { getApiErrorMessage } from '@client/src/lib/api-error';
import { Button } from '@client/src/components/ui/button';
import { Input } from '@client/src/components/ui/input';
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from '@client/src/components/ui/select';
import { Badge } from '@client/src/components/ui/badge';
import { Skeleton } from '@client/src/components/ui/skeleton';
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
  EmptyContent,
  EmptyMedia,
} from '@client/src/components/ui/empty';
import {
  Card,
  CardContent,
} from '@client/src/components/ui/card';
import ConfirmDialog from '@client/src/components/ui/ConfirmDialog';
import {
  creativeTracking,
} from '@client/src/api';
import {
  CREATOR_PLATFORMS,
  CREATOR_PLATFORM_LABELS,
  CREATOR_ACCOUNT_TYPE_LABELS,
} from '@shared/api.interface';
import type {
  CreatorAccount,
  CreatorPlatform,
} from '@shared/api.interface';
import CreatorFormDialog from './CreatorFormDialog';

const PAGE_SIZE = 10;

const analysisStatusBadgeVariant = (
  isEnabled: boolean,
): 'success' | 'muted' => (isEnabled ? 'success' : 'muted');

const CreatorsTab: React.FC = () => {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [platform, setPlatform] = useState<string>('');
  const [isEnabled, setIsEnabled] = useState<string>('');
  const [keyword, setKeyword] = useState('');
  const [keywordInput, setKeywordInput] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editingCreator, setEditingCreator] =
    useState<CreatorAccount | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [toggleId, setToggleId] = useState<{
    id: string;
    isEnabled: boolean;
  } | null>(null);

  const queryParams = useMemo(() => {
    const params: Record<string, unknown> = {
      page,
      pageSize: PAGE_SIZE,
    };
    if (platform) params.platform = platform;
    if (isEnabled !== '') params.isEnabled = isEnabled === 'true';
    if (keyword) params.keyword = keyword;
    return params;
  }, [page, platform, isEnabled, keyword]);

  const { data, isLoading, isError, error, refetch, isPlaceholderData } = useQuery({
    queryKey: ['creativeTrackingCreators', queryParams],
    queryFn: () =>
      creativeTracking.getCreators({
        page,
        pageSize: PAGE_SIZE,
        platform: (platform || undefined) as CreatorPlatform | undefined,
        isEnabled: isEnabled ? isEnabled === 'true' : undefined,
        keyword: keyword || undefined,
      }),
    placeholderData: keepPreviousData,
  });

  const items: CreatorAccount[] = data?.items ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const hasStaleData = isError && items.length > 0;

  const invalidateList = () => {
    void queryClient.invalidateQueries({
      queryKey: ['creativeTrackingCreators'],
    });
    void queryClient.invalidateQueries({
      queryKey: ['creativeTrackingVideos'],
    });
    void queryClient.invalidateQueries({
      queryKey: ['creativeTrackingRuns'],
    });
  };

  const createMutation = useMutation({
    mutationFn: (body: Parameters<typeof creativeTracking.createCreator>[0]) =>
      creativeTracking.createCreator(body),
    onSuccess: () => {
      toast.success('博主创建成功');
      setFormOpen(false);
      invalidateList();
    },
    onError: (error: unknown) => {
      toast.error(getApiErrorMessage(error, '创建博主失败'));
      logger.error('创建博主失败', error);
    },
    retry: false,
  });

  const updateMutation = useMutation({
    mutationFn: ({
      id,
      body,
    }: {
      id: string;
      body: Parameters<typeof creativeTracking.updateCreator>[1];
    }) => creativeTracking.updateCreator(id, body),
    onSuccess: () => {
      toast.success('博主更新成功');
      setFormOpen(false);
      setEditingCreator(null);
      invalidateList();
    },
    onError: (error: unknown) => {
      toast.error(getApiErrorMessage(error, '更新博主失败'));
      logger.error('更新博主失败', error);
    },
    retry: false,
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => creativeTracking.deleteCreator(id),
    onSuccess: () => {
      toast.success('博主已删除');
      setDeleteId(null);
      invalidateList();
    },
    onError: (error: unknown) => {
      toast.error(getApiErrorMessage(error, '删除博主失败'));
      logger.error('删除博主失败', error);
    },
    retry: false,
  });

  const toggleMutation = useMutation({
    mutationFn: ({
      id,
      isEnabled: enabled,
    }: {
      id: string;
      isEnabled: boolean;
    }) => creativeTracking.toggleCreator(id, enabled),
    onSuccess: () => {
      toast.success('状态已更新');
      setToggleId(null);
      invalidateList();
    },
    onError: (error: unknown) => {
      toast.error(getApiErrorMessage(error, '更新状态失败'));
      logger.error('更新博主状态失败', error);
    },
    retry: false,
  });

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setKeyword(keywordInput.trim());
    setPage(1);
  };

  const handlePlatformChange = (v: string) => {
    setPlatform(v);
    setPage(1);
  };

  const handleStatusChange = (v: string) => {
    setIsEnabled(v);
    setPage(1);
  };

  const handleOpenCreate = () => {
    setEditingCreator(null);
    setFormOpen(true);
  };

  const handleOpenEdit = (creator: CreatorAccount) => {
    setEditingCreator(creator);
    setFormOpen(true);
  };

  const handleFormSubmit = async (
    body: Parameters<typeof creativeTracking.createCreator>[0],
    id?: string,
  ) => {
    if (id) {
      await updateMutation.mutateAsync({ id, body });
    } else {
      await createMutation.mutateAsync(body);
    }
  };

  const isSubmitting = createMutation.isPending || updateMutation.isPending;

  return (
    <div className="space-y-6">
      {/* 筛选栏 */}
      <Card className="shadow-sm">
        <CardContent className="p-4 flex flex-col md:flex-row items-start md:items-center gap-3">
          <div className="flex flex-wrap items-center gap-3 flex-1">
            <Select value={platform} onValueChange={handlePlatformChange}>
              <SelectTrigger className="w-[140px]">
                <SelectValue placeholder="全部平台" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="">全部平台</SelectItem>
                {CREATOR_PLATFORMS.map((p) => (
                  <SelectItem key={p} value={p}>
                    {CREATOR_PLATFORM_LABELS[p]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={isEnabled} onValueChange={handleStatusChange}>
              <SelectTrigger className="w-[140px]">
                <SelectValue placeholder="全部状态" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="">全部状态</SelectItem>
                <SelectItem value="true">启用</SelectItem>
                <SelectItem value="false">停用</SelectItem>
              </SelectContent>
            </Select>

            <form onSubmit={handleSearch} className="flex-1 max-w-xs">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input
                  value={keywordInput}
                  onChange={(e) => setKeywordInput(e.target.value)}
                  placeholder="搜索博主名称"
                  className="pl-9"
                />
              </div>
            </form>
          </div>

          <Button onClick={handleOpenCreate}>
            <Plus className="w-4 h-4 mr-2" />
            新增博主
          </Button>
        </CardContent>
      </Card>

      {/* 错误状态：有旧数据时顶部提示 + 保留列表展示 */}
      {hasStaleData && (
        <Alert variant="destructive" className="mb-4">
          <AlertCircle className="size-4" />
          <AlertDescription className="flex items-center justify-between gap-4">
            <span>数据加载失败，当前显示的可能是过期数据</span>
            <Button
              size="sm"
              variant="outline"
              onClick={() => refetch()}
              className="shrink-0 border-destructive text-destructive hover:bg-destructive/10"
            >
              <RefreshCw className="mr-1.5 size-3.5" />
              点击重试
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {/* 错误状态：无旧数据时展示完整错误态 */}
      {isError && items.length === 0 && (
        <QueryErrorState
          error={error}
          onRetry={() => refetch()}
          title="加载失败"
        />
      )}

      {/* 列表 */}
      {isLoading && items.length === 0 ? (
        <Card className="shadow-sm overflow-hidden">
          <div className="divide-y divide-border">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="p-4 flex items-center gap-4">
                <Skeleton className="h-5 w-32" />
                <Skeleton className="h-5 w-20" />
                <Skeleton className="h-5 w-24" />
                <Skeleton className="h-5 w-24" />
                <Skeleton className="h-5 w-16 ml-auto" />
                <Skeleton className="h-5 w-24" />
              </div>
            ))}
          </div>
        </Card>
      ) : items.length === 0 ? (
        <Card className="shadow-sm">
          <CardContent className="p-8">
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Plus />
                </EmptyMedia>
                <EmptyTitle>还没有博主</EmptyTitle>
              </EmptyHeader>
              <EmptyContent>
                <EmptyDescription>
                  点击右上角「新增博主」添加你的第一个博主账号
                </EmptyDescription>
                <Button onClick={handleOpenCreate} className="mt-2">
                  <Plus className="w-4 h-4 mr-2" />
                  新增博主
                </Button>
              </EmptyContent>
            </Empty>
          </CardContent>
        </Card>
      ) : (
        <>
          <Card className="shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[800px] text-sm">
                <thead className="bg-muted/50 text-muted-foreground">
                  <tr>
                    <th className="text-left font-medium px-4 py-3">
                      博主名称
                    </th>
                    <th className="text-left font-medium px-4 py-3">平台</th>
                    <th className="text-left font-medium px-4 py-3">类型</th>
                    <th className="text-left font-medium px-4 py-3">
                      内容方向
                    </th>
                    <th className="text-left font-medium px-4 py-3">
                      优先级
                    </th>
                    <th className="text-left font-medium px-4 py-3">状态</th>
                    <th className="text-left font-medium px-4 py-3">
                      最后采集
                    </th>
                    <th className="text-right font-medium px-4 py-3">
                      操作
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {items.map((creator) => (
                    <tr key={creator.id} className="hover:bg-muted/30">
                      <td className="px-4 py-3 font-medium">
                        {creator.name}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {CREATOR_PLATFORM_LABELS[creator.platform] ?? '—'}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {CREATOR_ACCOUNT_TYPE_LABELS[creator.accountType] ?? '—'}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {creator.contentFocus || '-'}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {creator.priority}
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={analysisStatusBadgeVariant(
                            creator.isEnabled,
                          )}
                        >
                          {creator.isEnabled ? '启用' : '停用'}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {creator.lastFetchedAt
                          ? new Date(
                              creator.lastFetchedAt,
                            ).toLocaleDateString('zh-CN')
                          : '-'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => handleOpenEdit(creator)}
                            aria-label={`编辑 ${creator.name}`}
                          >
                            <Pencil className="w-4 h-4" />
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              setToggleId({
                                id: creator.id,
                                isEnabled: !creator.isEnabled,
                              })
                            }
                            aria-label={
                              creator.isEnabled ? '停用博主' : '启用博主'
                            }
                          >
                            <Power className="w-4 h-4" />
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setDeleteId(creator.id)}
                            className="text-destructive hover:text-destructive"
                            aria-label={`删除 ${creator.name}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {/* 分页 */}
          {total > 0 && (
            <div className="flex flex-col md:flex-row items-center justify-between gap-3 pt-2">
              <div className="text-sm text-muted-foreground">
                共 {total} 条记录
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page === 1}
                  className="px-3 py-1.5 text-sm bg-secondary text-foreground rounded-md hover:bg-accent transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  上一页
                </button>
                <span className="px-3 py-1.5 text-sm text-foreground">
                  {page} / {totalPages}
                </span>
                <button
                  onClick={() => setPage((p) => p + 1)}
                  disabled={page >= totalPages}
                  className="px-3 py-1.5 text-sm bg-secondary text-foreground rounded-md hover:bg-accent transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  下一页
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* 表单弹窗 */}
      <CreatorFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        editingCreator={editingCreator}
        onSubmit={handleFormSubmit}
        isSubmitting={isSubmitting}
      />

      {/* 删除确认 */}
      <ConfirmDialog
        open={!!deleteId}
        title="删除博主"
        message="仅删除博主记录，已采集的视频保留，相关引用将置空，此操作不可撤销。"
        confirmText="确认删除"
        onConfirm={() => deleteId && deleteMutation.mutate(deleteId)}
        onCancel={() => setDeleteId(null)}
        loading={deleteMutation.isPending}
      />

      {/* 启停确认 */}
      <ConfirmDialog
        open={!!toggleId}
        title={toggleId?.isEnabled ? '启用博主' : '停用博主'}
        message={
          toggleId?.isEnabled
            ? '启用后，该博主将参与日常采集批次。'
            : '停用后，该博主将不再参与日常采集批次，已采集的视频保留。'
        }
        confirmText={toggleId?.isEnabled ? '确认启用' : '确认停用'}
        onConfirm={() => {
          if (toggleId) {
            toggleMutation.mutate(toggleId);
          }
        }}
        onCancel={() => setToggleId(null)}
        loading={toggleMutation.isPending}
      />
    </div>
  );
};

export default CreatorsTab;
