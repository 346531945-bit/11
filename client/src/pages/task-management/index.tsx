import React from 'react';
import VideoTaskList from '@client/src/components/video-task-list/VideoTaskList';
import PageHeader from '@client/src/components/ui/PageHeader';

const TaskManagementPage: React.FC = () => {
  // 任务管理中心：全局视图，面向管理员，展示统计+全量任务+删除操作
  // 与 /video-tasks 的区别：后者是用户视角，只看自己的任务，侧重创建与状态查看
  return (
    <div className="p-6 md:p-8 space-y-6">
      <PageHeader
        title="任务管理"
        description="全局视频任务统一管理与监控"
      />
      <VideoTaskList
        view="management"
        showStats
        showDelete
        pagination="loadMore"
      />
    </div>
  );
};

export default TaskManagementPage;
