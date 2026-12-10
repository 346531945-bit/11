import React, { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@client/src/components/ui/dialog';
import {
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
} from '@client/src/components/ui/tabs';
import { Button } from '@client/src/components/ui/button';
import { Input } from '@client/src/components/ui/input';
import { Label } from '@client/src/components/ui/label';
import { Textarea } from '@client/src/components/ui/textarea';
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from '@client/src/components/ui/select';
import { AlertCircle, CheckCircle2, XCircle, Upload } from 'lucide-react';
import {
  CREATOR_PLATFORMS,
  CREATOR_PLATFORM_LABELS,
} from '@shared/api.interface';
import type {
  CreatorAccount,
  CreatorPlatform,
  ImportResult,
} from '@shared/api.interface';

interface ImportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  creators: CreatorAccount[];
  onImport: (params: {
    urls: string[];
    creatorId?: string;
    platform?: CreatorPlatform;
  }) => Promise<ImportResult>;
  isImporting: boolean;
  importResult: ImportResult | null;
}

const ImportDialog: React.FC<ImportDialogProps> = ({
  open,
  onOpenChange,
  creators,
  onImport,
  isImporting,
  importResult,
}) => {
  const [tab, setTab] = useState<'single' | 'batch'>('single');
  const [singleUrl, setSingleUrl] = useState('');
  const [batchUrls, setBatchUrls] = useState('');
  const [creatorId, setCreatorId] = useState('');
  const [platform, setPlatform] = useState<string>('');
  const [error, setError] = useState('');

  const handleImport = async () => {
    setError('');
    const urls =
      tab === 'single'
        ? [singleUrl.trim()].filter(Boolean)
        : batchUrls
            .split('\n')
            .map((line) => line.trim())
            .filter(Boolean);

    if (urls.length === 0) {
      setError('请输入至少一个视频链接');
      return;
    }

    try {
      await onImport({
        urls,
        creatorId: creatorId || undefined,
        platform: (platform as CreatorPlatform) || undefined,
      });
    } catch {
      // error handled by caller
    }
  };

  const handleClose = () => {
    if (isImporting) return;
    setSingleUrl('');
    setBatchUrls('');
    setCreatorId('');
    setPlatform('');
    setError('');
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-[640px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>导入视频</DialogTitle>
        </DialogHeader>

        <Tabs value={tab} onValueChange={(v) => setTab(v as 'single' | 'batch')}>
          <TabsList className="mb-4">
            <TabsTrigger value="single">单条链接</TabsTrigger>
            <TabsTrigger value="batch">批量链接</TabsTrigger>
          </TabsList>

          <TabsContent value="single" className="mt-0 space-y-4">
            <div className="space-y-2">
              <Label htmlFor="single-url">
                视频链接 <span className="text-destructive">*</span>
              </Label>
              <Input
                id="single-url"
                value={singleUrl}
                onChange={(e) => setSingleUrl(e.target.value)}
                placeholder="粘贴视频链接，如 https://www.douyin.com/video/xxx"
              />
            </div>
          </TabsContent>

          <TabsContent value="batch" className="mt-0 space-y-4">
            <div className="space-y-2">
              <Label htmlFor="batch-urls">
                批量链接 <span className="text-destructive">*</span>
              </Label>
              <Textarea
                id="batch-urls"
                value={batchUrls}
                onChange={(e) => setBatchUrls(e.target.value)}
                placeholder="每行一个视频链接&#10;https://www.douyin.com/video/xxx&#10;https://www.tiktok.com/@user/video/xxx"
                rows={8}
                className="font-mono text-xs"
              />
              <p className="text-xs text-muted-foreground">
                支持批量导入，每行一个链接。系统会自动跳过重复视频。
              </p>
            </div>
          </TabsContent>
        </Tabs>

        <div className="grid grid-cols-2 gap-4 pt-2">
          <div className="space-y-2">
            <Label htmlFor="import-creator">归属博主（可选）</Label>
            <Select value={creatorId} onValueChange={setCreatorId}>
              <SelectTrigger id="import-creator" className="w-full">
                <SelectValue placeholder="选择博主" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="">不指定</SelectItem>
                {creators.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}（{CREATOR_PLATFORM_LABELS[c.platform]}）
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="import-platform">平台（可选）</Label>
            <Select value={platform} onValueChange={setPlatform}>
              <SelectTrigger id="import-platform" className="w-full">
                <SelectValue placeholder="自动识别" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="">自动识别</SelectItem>
                {CREATOR_PLATFORMS.map((p) => (
                  <SelectItem key={p} value={p}>
                    {CREATOR_PLATFORM_LABELS[p]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {error && (
          <div className="text-sm text-destructive flex items-center gap-1.5">
            <AlertCircle className="w-4 h-4" />
            {error}
          </div>
        )}

        {importResult && !isImporting && (
          <div className="border border-border rounded-lg p-4 bg-muted/30 space-y-3">
            <div className="text-sm font-medium">导入结果</div>
            <div className="flex flex-wrap gap-4 text-sm">
              <div className="flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-success" />
                成功 <span className="font-medium">{importResult.imported}</span> 条
              </div>
              <div className="flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 text-warning" />
                跳过 <span className="font-medium">{importResult.skipped}</span> 条
              </div>
              <div className="flex items-center gap-1.5">
                <XCircle className="w-4 h-4 text-destructive" />
                失败 <span className="font-medium">{importResult.failed}</span> 条
              </div>
            </div>
            {importResult.errors && importResult.errors.length > 0 && (
              <div className="space-y-1 max-h-32 overflow-y-auto">
                <div className="text-xs text-muted-foreground">失败明细：</div>
                {importResult.errors.map((e, i) => (
                  <div
                    key={i}
                    className="text-xs text-destructive font-mono break-all"
                  >
                    • {e.url} — {e.message}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <DialogFooter className="pt-2">
          <Button variant="secondary" onClick={handleClose} disabled={isImporting}>
            {importResult ? '关闭' : '取消'}
          </Button>
          {!importResult && (
            <Button onClick={handleImport} disabled={isImporting}>
              {isImporting ? (
                <>
                  <Upload className="w-4 h-4 mr-2 animate-spin" />
                  导入中...
                </>
              ) : (
                <>
                  <Upload className="w-4 h-4 mr-2" />
                  开始导入
                </>
              )}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default ImportDialog;
