import React, { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { ArrowLeft, Download, Upload, FileText, CheckCircle2, AlertCircle } from 'lucide-react';
import PageHeader from '@client/src/components/ui/PageHeader';
import Tag from '@client/src/components/ui/Tag';
import { Card, CardContent, CardHeader, CardTitle } from '@client/src/components/ui/card';
import { Button } from '@client/src/components/ui/button';
import { importProductsV2, type ImportResult } from '@client/src/api/products-v2';

const TEMPLATE_HEADERS = [
  '货号',
  '品名',
  '类目',
  '产品描述',
  '目标人群',
  '人群痛点',
  'S1核心卖点',
  'S2功能卖点',
  'S3对比卖点',
  'S4细节卖点',
  'S5场景卖点',
  '材质',
  '尺寸规格',
  '功能',
  '推荐场景',
  '使用方法',
  '风格标签',
  '钩子类型',
  '短视频潜力评分',
  '成本',
  '禁忌事项',
  '图片',
];

const HEADER_MAP: Record<string, string> = {
  货号: 'sku',
  SKU: 'sku',
  产品名称: 'productName',
  品名: 'productName',
  名称: 'productName',
  类目: 'categoryCode',
  类目编码: 'categoryCode',
  产品描述: 'description',
  描述: 'description',
  人群: 'audience',
  目标人群: 'audience',
  痛点: 'painPoint',
  人群痛点: 'painPoint',
  S1核心卖点: 'sp1Core',
  核心卖点: 'sp1Core',
  S2功能卖点: 'sp2Function',
  功能卖点: 'sp2Function',
  S3对比卖点: 'sp3Compare',
  对比卖点: 'sp3Compare',
  S4细节卖点: 'sp4Detail',
  细节卖点: 'sp4Detail',
  S5场景卖点: 'sp5Scene',
  场景卖点: 'sp5Scene',
  禁用词: 'forbidden',
  禁忌事项: 'forbidden',
  材质: 'material',
  尺寸规格: 'specText',
  '尺寸/规格/重量': 'specText',
  尺寸: 'specText',
  功能: 'functionDesc',
  推荐场景: 'sceneText',
  使用方法: 'usageText',
  风格标签: 'styleTags',
  钩子类型: 'hookType',
  短视频潜力评分: 'videoScore',
  潜力评分: 'videoScore',
  成本: 'costPrice',
  成本价: 'costPrice',
  图片: 'images',
  产品图: 'images',
};

/** 极简 CSV 解析：支持双引号包裹、引号内逗号与换行 */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const src = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"') {
      quoted = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

const ImportPage: React.FC = () => {
  const navigate = useNavigate();
  const fileRef = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<Array<Record<string, string>>>([]);
  const [fileName, setFileName] = useState('');
  const [result, setResult] = useState<ImportResult | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const downloadTemplate = () => {
    const sample = [
      TEMPLATE_HEADERS.join(','),
      'A80-fu-M,示例产品名称,塑身裤,一段话说清这是什么,25-30岁微胖女性,坐下卷边勒肉,S1,S2,S3,S4,S5,弹力面料,S 105g/M 110g,收腹提臀,卧室,双腿穿入后上提,轻奢、日常,痛点开场,4,35.6,不得出现孕肚,/uploads/1.png;/uploads/2.png',
    ].join('\n');
    const blob = new Blob([`\uFEFF${sample}`], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = '产品导入模板.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const handleText = (text: string, name: string) => {
    const table = parseCsv(text);
    if (table.length < 2) {
      toast.error('文件里没有数据行');
      return;
    }
    const head = table[0].map((h) => HEADER_MAP[h.trim()] ?? h.trim());
    if (!head.includes('sku')) {
      toast.error('表头里找不到「货号」列');
      return;
    }
    const data = table.slice(1).map((r) => {
      const obj: Record<string, string> = {};
      head.forEach((key, idx) => {
        obj[key] = (r[idx] ?? '').trim();
      });
      return obj;
    });
    setRows(data);
    setFileName(name);
    setResult(null);
    toast.success(`已解析 ${data.length} 行`);
  };

  const onFile = async (file?: File | null) => {
    if (!file) return;
    const isCsv = /\.csv$/i.test(file.name);
    if (!isCsv) {
      toast.error('目前支持 CSV（Excel 里另存为「CSV UTF-8」）');
      return;
    }
    handleText(await file.text(), file.name);
  };

  const preview = useMemo(() => rows.slice(0, 5), [rows]);

  const submit = async () => {
    if (rows.length === 0) return;
    setSubmitting(true);
    try {
      const res = await importProductsV2(rows);
      setResult(res);
      toast.success(`导入完成：新增 ${res.created}，更新 ${res.updated}，失败 ${res.failed}`);
      if (res.failed === 0) {
        setRows([]);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '导入失败');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="p-6 space-y-5">
      <PageHeader
        title="产品批量导入"
        description="按货号新增或更新；图片列用分号或换行分隔多个地址"
        action={
          <Button variant="outline" onClick={() => navigate('/products')}>
            <ArrowLeft className="h-4 w-4" />
            返回产品库
          </Button>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">1. 准备文件</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={downloadTemplate}>
              <Download className="h-4 w-4" />
              下载模板
            </Button>
            <Button size="sm" onClick={() => fileRef.current?.click()}>
              <Upload className="h-4 w-4" />
              选择 CSV 文件
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => void onFile(e.target.files?.[0])}
            />
            {fileName && (
              <span className="text-xs text-muted-foreground flex items-center gap-1">
                <FileText className="h-3 w-3" />
                {fileName}
              </span>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            必填列只有「货号」，其余留空则保留原值；已存在的货号只覆盖填了值的字段。
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">2. 预览（{rows.length} 行）</CardTitle>
        </CardHeader>
        <CardContent>
          {rows.length === 0 ? (
            <p className="text-xs text-muted-foreground py-6 text-center">还没有载入数据</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-border text-muted-foreground">
                    <th className="text-left py-2 pr-3">货号</th>
                    <th className="text-left py-2 pr-3">产品名称</th>
                    <th className="text-left py-2 pr-3">类目</th>
                    <th className="text-left py-2 pr-3">图片数</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.map((r, i) => (
                    <tr key={i} className="border-b border-border/60">
                      <td className="py-1.5 pr-3 font-mono">{r.sku}</td>
                      <td className="py-1.5 pr-3">{r.productName || '—'}</td>
                      <td className="py-1.5 pr-3">{r.categoryCode || '—'}</td>
                      <td className="py-1.5 pr-3">
                        {r.images ? r.images.split(/[\n,;，；|]+/).filter(Boolean).length : 0}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {rows.length > preview.length && (
                <p className="text-[11px] text-muted-foreground mt-2">
                  仅预览前 {preview.length} 行，共 {rows.length} 行
                </p>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">3. 执行导入</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <Button onClick={() => void submit()} disabled={rows.length === 0 || submitting}>
            {submitting ? '导入中...' : `导入 ${rows.length} 行`}
          </Button>

          {result && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Tag color="green">新增 {result.created}</Tag>
                <Tag color="blue">更新 {result.updated}</Tag>
                <Tag color={result.failed > 0 ? 'red' : 'gray'}>失败 {result.failed}</Tag>
              </div>
              {result.failed > 0 ? (
                <div className="rounded-md border border-border overflow-hidden">
                  <table className="w-full text-xs">
                    <thead className="bg-muted/40">
                      <tr>
                        <th className="text-left px-3 py-1.5">行号</th>
                        <th className="text-left px-3 py-1.5">货号</th>
                        <th className="text-left px-3 py-1.5">原因</th>
                      </tr>
                    </thead>
                    <tbody>
                      {result.errors.map((e, i) => (
                        <tr key={i} className="border-t border-border/60">
                          <td className="px-3 py-1.5">{e.row}</td>
                          <td className="px-3 py-1.5 font-mono">{e.sku || '—'}</td>
                          <td className="px-3 py-1.5 text-red-500 flex items-center gap-1">
                            <AlertCircle className="h-3 w-3" />
                            {e.message}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground flex items-center gap-1">
                  <CheckCircle2 className="h-3 w-3 text-green-600" />
                  全部导入成功，可以到产品库查看
                </p>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default ImportPage;