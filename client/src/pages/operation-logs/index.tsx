import React, { useState } from 'react';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { QueryErrorState } from '@client/src/components/QueryErrorState';
import {
  Alert,
  AlertDescription,
} from '@client/src/components/ui/alert';
import PageHeader from '@client/src/components/ui/PageHeader';
import { Badge } from '@client/src/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@client/src/components/ui/select';
import { Input } from '@client/src/components/ui/input';
import { Button } from '@client/src/components/ui/button';
import {
  LOG_MODULES,
  LOG_ACTIONS,
  LOG_STATUSES,
  LOG_STATUS_LABELS,
} from '@shared/api.interface';
import type { OperationLog, LogStatus } from '@shared/api.interface';
import { operationLogs } from '@client/src/api';
import { getModuleDisplayLabel } from '@client/src/utils/module-labels';
import {
  Search,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  Filter,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';

const PAGE_SIZE = 20;

const OperationLogsPage: React.FC = () => {
  const [page, setPage] = useState(1);
  const [moduleFilter, setModuleFilter] = useState<string>('');
  const [actionFilter, setActionFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [keyword, setKeyword] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const { data, isLoading, isError, error, refetch, isPlaceholderData } = useQuery({
    queryKey: [
      'operation-logs',
      page,
      moduleFilter,
      actionFilter,
      statusFilter,
      keyword,
      startDate,
      endDate,
    ],
    queryFn: () =>
      operationLogs.getOperationLogs({
        page,
        pageSize: PAGE_SIZE,
        module: moduleFilter || undefined,
        action: actionFilter || undefined,
        status: statusFilter || undefined,
        keyword: keyword || undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
      }),
    placeholderData: keepPreviousData,
  });

  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;
  const items = data?.items ?? [];

  const hasStaleData = isError && items.length > 0;

  const handleSearch = () => {
    setPage(1);
  };

  const handleReset = () => {
    setModuleFilter('');
    setActionFilter('');
    setStatusFilter('');
    setKeyword('');
    setStartDate('');
    setEndDate('');
    setPage(1);
  };

  const formatTime = (iso: string): string => {
    const d = new Date(iso);
    const pad = (n: number): string => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  };

  const statusVariant = (status: LogStatus): 'default' | 'destructive' =>
    status === 'success' ? 'default' : 'destructive';

  return (
    <div className="min-h-screen pb-20">
      <PageHeader
        title="操作日志"
        description="记录系统所有模块的操作记录，支持按模块、操作类型、状态和时间筛选"
      />

      <div className="bg-card border border-border rounded-lg p-4 mb-4">
        <div className="flex items-center gap-2 mb-3">
          <Filter className="w-4 h-4 text-muted-foreground" />
          <span className="text-sm font-medium text-muted-foreground">筛选</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
          <div className="space-y-1">
            <label className="text-xs text-muted-foreground">模块</label>
            <Select value={moduleFilter} onValueChange={(v) => { setModuleFilter(v); setPage(1); }}>
              <SelectTrigger>
                <SelectValue placeholder="全部模块" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="">全部模块</SelectItem>
                {LOG_MODULES.map((m) => (
                  <SelectItem key={m} value={m}>{getModuleDisplayLabel(m)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <label className="text-xs text-muted-foreground">操作类型</label>
            <Select value={actionFilter} onValueChange={(v) => { setActionFilter(v); setPage(1); }}>
              <SelectTrigger>
                <SelectValue placeholder="全部类型" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="">全部类型</SelectItem>
                {LOG_ACTIONS.map((a) => (
                  <SelectItem key={a} value={a}>{a}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <label className="text-xs text-muted-foreground">结果状态</label>
            <Select value={statusFilter} onValueChange={(v) => { setStatusFilter(v); setPage(1); }}>
              <SelectTrigger>
                <SelectValue placeholder="全部状态" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="">全部状态</SelectItem>
                {LOG_STATUSES.map((s) => (
                  <SelectItem key={s} value={s}>{LOG_STATUS_LABELS[s]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <label className="text-xs text-muted-foreground">开始日期</label>
            <Input
              type="date"
              value={startDate}
              onChange={(e) => { setStartDate(e.target.value); setPage(1); }}
              className="h-9"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs text-muted-foreground">结束日期</label>
            <Input
              type="date"
              value={endDate}
              onChange={(e) => { setEndDate(e.target.value); setPage(1); }}
              className="h-9"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs text-muted-foreground">关键词</label>
            <div className="flex gap-2">
              <Input
                placeholder="编号/名称/详情"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                className="h-9"
              />
              <Button size="sm" onClick={handleSearch} className="h-9 px-3">
                <Search className="w-4 h-4" />
              </Button>
            </div>
          </div>
        </div>

        <div className="flex justify-end mt-3">
          <Button variant="outline" size="sm" onClick={handleReset}>
            重置
          </Button>
        </div>
      </div>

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

      {(!isError || items.length > 0) && (
      <div className="bg-card border border-border rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-border flex items-center justify-between">
          <span className="text-sm text-muted-foreground">
            共 {data?.total ?? 0} 条记录
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse min-w-[900px]">
            <thead>
              <tr className="bg-muted/50">
                <th className="text-left font-medium text-muted-foreground px-4 py-3 w-[170px]">操作时间</th>
                <th className="text-left font-medium text-muted-foreground px-4 py-3 w-[100px]">操作人</th>
                <th className="text-left font-medium text-muted-foreground px-4 py-3 w-[110px]">模块</th>
                <th className="text-left font-medium text-muted-foreground px-4 py-3 w-[130px]">操作类型</th>
                <th className="text-left font-medium text-muted-foreground px-4 py-3 min-w-[180px]">关联对象</th>
                <th className="text-left font-medium text-muted-foreground px-4 py-3 min-w-[200px]">操作摘要</th>
                <th className="text-left font-medium text-muted-foreground px-4 py-3 w-[100px]">结果</th>
              </tr>
            </thead>
            <tbody>
              {isLoading && items.length === 0 ? (
                <tr>
                  <td colSpan={7} className="text-center py-12 text-muted-foreground">
                    加载中...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={7} className="text-center py-12 text-muted-foreground">
                    暂无日志记录
                  </td>
                </tr>
              ) : (
                items.map((log: OperationLog) => (
                  <React.Fragment key={log.id}>
                    <tr className="border-t border-border hover:bg-muted/30 transition-colors">
                      <td className="px-4 py-3 text-foreground whitespace-nowrap">
                        {formatTime(log.createdAt)}
                      </td>
                      <td className="px-4 py-3 text-foreground">
                        {log.operatorName || '匿名用户'}
                      </td>
                      <td className="px-4 py-3 text-foreground">{getModuleDisplayLabel(log.module)}</td>
                      <td className="px-4 py-3 text-foreground">{log.action}</td>
                      <td className="px-4 py-3 text-foreground">
                        {log.targetCode || log.targetName ? (
                          <div className="space-y-0.5">
                            {log.targetCode && (
                              <div className="font-mono text-xs text-muted-foreground">
                                {log.targetCode}
                              </div>
                            )}
                            {log.targetName && (
                              <div className="truncate max-w-[200px]">
                                {log.targetName}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-foreground">
                        <div className="max-w-[300px] truncate" title={log.detail}>
                          {log.detail || '—'}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <Badge variant={statusVariant(log.status)}>
                            {LOG_STATUS_LABELS[log.status]}
                          </Badge>
                          {log.status === 'failed' && log.errorMessage && (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-6 w-6"
                              onClick={() =>
                                setExpandedId(expandedId === log.id ? null : log.id)
                              }
                              aria-label={expandedId === log.id ? '收起失败原因' : '展开失败原因'}
                            >
                              {expandedId === log.id ? (
                                <ChevronUp className="w-3 h-3" />
                              ) : (
                                <ChevronDown className="w-3 h-3" />
                              )}
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                    {log.status === 'failed' && log.errorMessage && expandedId === log.id && (
                      <tr className="border-t border-border bg-destructive/5">
                        <td colSpan={7} className="px-4 py-3">
                          <div className="text-xs text-destructive">
                            <span className="font-medium">失败原因：</span>
                            <span className="whitespace-pre-wrap break-words">
                              {log.errorMessage}
                            </span>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                ))
              )}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="px-4 py-3 border-t border-border flex items-center justify-between">
            <span className="text-xs text-muted-foreground">
              第 {page} / {totalPages} 页
            </span>
            <div className="flex items-center gap-1">
              <Button
                variant="outline"
                size="icon"
                className="h-8 w-8"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                aria-label="上一页"
              >
                <ChevronLeft className="w-4 h-4" />
              </Button>
              <Button
                variant="outline"
                size="icon"
                className="h-8 w-8"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                aria-label="下一页"
              >
                <ChevronRight className="w-4 h-4" />
              </Button>
            </div>
          </div>
        )}
      </div>
      )}
    </div>
  );
};

export default OperationLogsPage;
