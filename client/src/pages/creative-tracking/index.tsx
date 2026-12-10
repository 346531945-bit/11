import React, { useState } from 'react';
import {
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
} from '@client/src/components/ui/tabs';
import { Badge } from '@client/src/components/ui/badge';
import PageHeader from '@client/src/components/ui/PageHeader';
import CreatorsTab from './CreatorsTab';
import VideosTab from './VideosTab';
import RunsTab from './RunsTab';

type TabValue = 'creators' | 'videos' | 'runs';

const CreativeTrackingPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<TabValue>('creators');

  return (
    <div className="p-6 md:p-8">
      <PageHeader
        title={
          <div className="flex items-center gap-2">
            创意采集
            <Badge variant="secondary" className="font-mono text-[10px] px-1.5 py-0">
              手动版
            </Badge>
          </div>
        }
        description="管理博主账号、采集爆款视频、分析创意结构并生成脚本（手动录入+AI分析模式）"
      />

      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as TabValue)}
        className="mt-6"
      >
        <TabsList className="mb-6">
          <TabsTrigger value="creators">博主管理</TabsTrigger>
          <TabsTrigger value="videos">采集视频</TabsTrigger>
          <TabsTrigger value="runs">批次报告</TabsTrigger>
        </TabsList>

        <TabsContent value="creators" className="mt-0">
          <CreatorsTab />
        </TabsContent>

        <TabsContent value="videos" className="mt-0">
          <VideosTab />
        </TabsContent>

        <TabsContent value="runs" className="mt-0">
          <RunsTab />
        </TabsContent>
      </Tabs>
    </div>
  );
};

export default CreativeTrackingPage;
