import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Copy, Download, Plus } from 'lucide-react';
import { Button } from '@client/src/components/ui/button';
import Tag from '@client/src/components/ui/Tag';
import {
  downloadScriptTemplateDocx,
  getScriptTemplateV2,
  type ScriptTemplate,
  type TemplateSection,
} from '@client/src/api/script-v2';
import { getApiErrorMessage } from '@client/src/lib/api-error';

interface TemplatePanelProps {
  /** 「用模板新建」：回调父级切回列表并预填 defaults */
  onUseTemplate: (defaults: Record<string, string | number>) => void;
}

const TemplatePanel: React.FC<TemplatePanelProps> = ({ onUseTemplate }) => {
  const [template, setTemplate] = useState<ScriptTemplate | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);

  // 仅在模板页签激活时挂载本组件，接口按需懒加载
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await getScriptTemplateV2();
        if (!cancelled) setTemplate(data);
      } catch (err) {
        if (!cancelled) setError(getApiErrorMessage(err, '加载脚本模板失败'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleCopy = async () => {
    if (!template) return;
    try {
      await navigator.clipboard.writeText(template.promptText);
      toast.success('提示词已复制，可直接粘进模型');
    } catch (err) {
      toast.error(getApiErrorMessage(err, '复制提示词失败，请手动选择复制'));
    }
  };

  const handleDownload = async () => {
    if (!template) return;
    setDownloading(true);
    try {
      const blob = await downloadScriptTemplateDocx();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = template.docxFileName || '脚本生成模板.docx';
      a.click();
      URL.revokeObjectURL(url);
      toast.success('模板已下载');
    } catch (err) {
      toast.error(getApiErrorMessage(err, '下载模板失败'));
    } finally {
      setDownloading(false);
    }
  };

  const renderTable = (section: TemplateSection) => {
    const wide = (section.columns ?? []).length >= 4;
    return (
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-border text-muted-foreground">
              {(section.columns ?? []).map((col, ci) => (
                <th key={ci} className="text-left py-2 pr-3 font-medium">
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {section.items.map((item, i) => (
              <tr key={i} className="border-b border-border/60 last:border-0">
                {wide ? (
                  <>
                    <td className="py-1.5 pr-3 font-medium">{item.label}</td>
                    <td className="py-1.5 pr-3">{item.rule}</td>
                    <td className="py-1.5 pr-3 text-green-700 dark:text-green-400">
                      {item.good || '--'}
                    </td>
                    <td className="py-1.5 pr-3 text-red-600 dark:text-red-400">
                      {item.bad || '--'}
                    </td>
                  </>
                ) : (
                  <>
                    <td className="py-1.5 pr-3 font-medium">{item.label}</td>
                    <td className="py-1.5 pr-3 font-mono text-muted-foreground">
                      {item.field || '--'}
                    </td>
                    <td className="py-1.5 pr-3">{item.rule}</td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  const renderBullets = (section: TemplateSection) => (
    <ul className="px-4 py-3 space-y-2">
      {(section.bullets ?? []).map((b, i) => (
        <li key={i} className="flex gap-2 text-xs">
          <span className="text-muted-foreground leading-5">·</span>
          <span>{b}</span>
        </li>
      ))}
    </ul>
  );

  const renderSection = (section: TemplateSection, idx: number) => {
    const isTable =
      Array.isArray(section.columns) &&
      section.columns.length > 0 &&
      section.items.length > 0;
    return (
      <div
        key={section.key || idx}
        className="border border-border rounded-md overflow-hidden"
      >
        <div className="bg-secondary/40 px-4 py-2.5 border-b border-border">
          <h3 className="text-sm font-medium">{section.title}</h3>
          {section.intro && (
            <p className="text-xs text-muted-foreground mt-1">{section.intro}</p>
          )}
        </div>
        {isTable ? renderTable(section) : renderBullets(section)}
      </div>
    );
  };

  if (loading) {
    return <p className="text-center text-xs text-muted-foreground py-10">模板加载中...</p>;
  }

  if (error || !template) {
    return (
      <div className="border border-dashed border-border rounded-md py-10 text-center text-xs text-muted-foreground">
        {error ?? '暂无脚本模板'}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Tag color="gray">{template.version}</Tag>
            <h2 className="text-base font-semibold">{template.title}</h2>
          </div>
          <p className="text-xs text-muted-foreground mt-1">{template.subtitle}</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Button variant="outline" size="sm" onClick={() => void handleCopy()}>
            <Copy className="h-3.5 w-3.5" />
            复制提示词
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={downloading}
            onClick={() => void handleDownload()}
          >
            <Download className="h-3.5 w-3.5" />
            {downloading ? '下载中...' : '下载模板'}
          </Button>
          <Button size="sm" onClick={() => onUseTemplate(template.defaults)}>
            <Plus className="h-3.5 w-3.5" />
            用模板新建
          </Button>
        </div>
      </div>

      {template.sections.map(renderSection)}
    </div>
  );
};

export default TemplatePanel;
