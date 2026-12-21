import React, { useState, useEffect } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { ChevronDown } from 'lucide-react';
import { Can, useAuth } from '@lark-apaas/client-toolkit/auth';
import { Skeleton } from '@client/src/components/ui/skeleton';
import GlobalUnhandledRejectionGuard from './GlobalUnhandledRejectionGuard';


interface NavLeaf {
  path: string;
  label: string;
  subject: string;
  action?: string;
  icon?: React.ReactNode;
}

interface NavGroup {
  id: string;
  label: string;
  subject?: string;
  /** 子项允许再嵌套一层分组（例：系统设置 → 更多） */
  children: NavEntry[];
}

type NavEntry = NavLeaf | NavGroup;

function isGroup(entry: NavEntry): entry is NavGroup {
  return 'children' in entry;
}

const navItems: NavEntry[] = [
  { path: 'overview', label: '总览', subject: 'Overview' },
  { path: 'products', label: '产品库', subject: 'Product' },
  { path: 'scripts-v2', label: '脚本库', subject: 'Script' },
  { path: 'characters', label: '人物形象库', subject: 'Character' },
  {
    id: 'videoProduction',
    label: 'AI视频剪辑',
    children: [
      { path: 'flow', label: '制作视频', subject: 'VideoProduction' },
      { path: 'final-videos', label: '成片管理', subject: 'FinalVideo' },
      { path: 'consistency', label: '一致性检查', subject: 'VideoProduction' },
    ],
  },
  {
    id: 'aiTools',
    label: 'AI工具箱',
    children: [
      { path: 'hook-tests', label: '脚本测试', subject: 'HookTest' },
      { path: 'task-management', label: '任务管理', subject: 'VideoProduction' },
      { path: 'viral-recreation', label: '爆款复刻视频', subject: 'VideoProduction' },
      { path: 'creative-tracking', label: '创意采集', subject: 'VideoProduction' },
      { path: 'product-image-sets', label: '产品主图套图生成', subject: 'Product' },
      { path: 'prompt-templates', label: 'Prompt模板', subject: 'ApiConfig' },
    ],
  },
  {
    label: '系统设置',
    id: 'systemSettings',
    children: [
      { path: 'accounts', label: '账号与权限', subject: 'Permission', action: 'manage' },
      { path: 'roles', label: '角色管理', subject: 'Permission', action: 'manage' },
      { path: 'api', label: 'API授权', subject: 'ApiConfig' },
      { path: 'model-bindings', label: '调用点绑定', subject: 'ApiConfig' },
      { path: 'settings', label: '计费设置', subject: 'ApiConfig' },
      {
        id: 'systemMore',
        label: '更多',
        children: [
          { path: 'skills', label: '技能库', subject: 'Skill' },
          { path: 'errors', label: '错误记忆库', subject: 'Error' },
          { path: 'logs', label: '操作日志', subject: 'OperationLog' },
        ],
      },
    ],
  },
];

const Layout = () => {
  const location = useLocation();
  const currentPath = location.pathname.split('/')[1] || 'flow';
  const { isLoading, ability } = useAuth();

  const leafCan = (leaf: NavLeaf) => ability.can(leaf.action ?? 'read', leaf.subject);
  const groupVisible = (group: NavGroup): boolean =>
    group.children.some((child) => (isGroup(child) ? groupVisible(child) : leafCan(child)));
  const [expanded, setExpanded] = useState<Record<string, boolean>>({
    videoProduction: true,
    aiTools: true,
    systemSettings: false,
  });

  useEffect(() => {
    navItems.forEach((entry: NavEntry) => {
      if (isGroup(entry) && isGroupActive(entry)) {
        setExpanded((prev) => (prev[entry.id] ? prev : { ...prev, [entry.id]: true }));
      }
    });
  }, [currentPath]);

  const toggleGroup = (id: string) => {
    setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const isLeafActive = (path: string) =>
    currentPath === path || (path === 'overview' && location.pathname === '/');

  const isGroupActive = (group: NavGroup): boolean =>
    group.children.some((child) => (isGroup(child) ? isGroupActive(child) : isLeafActive(child.path)));

  /** 叶子渲染（桌面一级 / 二级共用），depth 控制缩进 */
  const renderLeaf = (child: NavLeaf, depth: number) => (
    <Can key={`${child.path}-${depth}`} action={child.action ?? 'read'} subject={child.subject}>
      <NavLink
        to={`/${child.path}`}
        className={`rounded-md text-sm font-medium transition-all cursor-pointer text-left block
          ${depth >= 2 ? 'px-3 py-1.5' : 'px-3 py-1.5'}
          ${isLeafActive(child.path)
            ? 'text-foreground bg-secondary'
            : 'text-sidebar-foreground hover:text-foreground hover:bg-sidebar-accent'
          }`}
      >
        <span className="flex items-center gap-2">
          {child.icon}
          {child.label}
        </span>
      </NavLink>
    </Can>
  );

  /** 二级子分组（例：系统设置 → 更多） */
  const renderSubGroup = (sub: NavGroup) => {
    const visibleLeaves = sub.children.filter((c): c is NavLeaf => !isGroup(c) && leafCan(c));
    if (visibleLeaves.length === 0) return null;
    const subExpanded = expanded[sub.id] ?? false;
    const subActive = isGroupActive(sub);
    return (
      <div key={sub.id}>
        <button
          type="button"
          onClick={() => toggleGroup(sub.id)}
          className={`w-full flex items-center justify-between px-3 py-1.5 rounded-md text-sm transition-all text-left
            ${subActive
              ? 'text-foreground'
              : 'text-sidebar-foreground hover:text-foreground hover:bg-sidebar-accent'
            }`}
        >
          <span>{sub.label}</span>
          <ChevronDown
            className={`w-3.5 h-3.5 transition-transform ${subExpanded ? '' : '-rotate-90'}`}
          />
        </button>
        {subExpanded && (
          <div className="flex flex-col gap-0.5 mt-0.5 pl-3">
            {visibleLeaves.map((leaf) => renderLeaf(leaf, 2))}
          </div>
        )}
      </div>
    );
  };

  if (isLoading) {
    return (
      <div className="flex flex-col md:flex-row min-h-screen bg-background text-foreground">
        <nav className="hidden md:flex flex-col w-[210px] flex-shrink-0 bg-sidebar border-r border-sidebar-border sticky top-0 h-screen overflow-y-auto scrollbar-thin">
          <div className="px-5 pt-6 pb-5">
            <div className="flex items-center gap-3">
              <Skeleton className="w-10 h-10 rounded-2xl" />
              <Skeleton className="w-24 h-5 rounded" />
            </div>
          </div>
          <div className="px-3 pb-4">
            <Skeleton className="h-8 rounded-md w-full" />
          </div>
          <div className="flex flex-col gap-2 px-3 pb-6">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="h-9 rounded-md w-full" />
            ))}
          </div>
        </nav>

        <nav className="md:hidden w-full bg-sidebar border-b border-sidebar-border sticky top-0 z-50 flex-shrink-0">
          <div className="p-3">
            <div className="flex items-center gap-2 mb-3">
              <Skeleton className="w-8 h-8 rounded-xl" />
              <Skeleton className="w-20 h-4 rounded" />
            </div>
            <div className="mb-3">
              <Skeleton className="h-7 rounded-md w-full" />
            </div>
            <div className="flex flex-wrap gap-1">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-7 w-16 rounded-md" />
              ))}
            </div>
          </div>
        </nav>

        <main className="flex-1 min-w-0">
          <div className="p-6 md:p-8">
            <Skeleton className="w-48 h-10 rounded-md mb-4" />
            <Skeleton className="w-72 h-4 rounded-md" />
          </div>
          <Outlet />
        </main>
      </div>
    );
  }

  const renderDesktopNav = () => (
    <div className="flex flex-col gap-0.5 px-3 pb-6 pt-2 flex-1">
      {navItems.map((entry) => {
        if (isGroup(entry)) {
          if (!groupVisible(entry)) return null;
          const groupActive = isGroupActive(entry);
          const groupExpanded = expanded[entry.id] ?? false;
          const groupContent = (
            <div key={entry.id}>
              <button
                type="button"
                onClick={() => toggleGroup(entry.id)}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-md text-sm font-medium transition-all text-left
                  ${groupActive
                    ? 'text-foreground bg-secondary'
                    : 'text-sidebar-foreground hover:text-foreground hover:bg-sidebar-accent'
                  }`}
              >
                <span>{entry.label}</span>
                <ChevronDown
                  className={`w-4 h-4 transition-transform ${groupExpanded ? '' : '-rotate-90'}`}
                />
              </button>
              {groupExpanded && (
                <div className="flex flex-col gap-0.5 mt-0.5 pl-3">
                  {entry.children.map((child) =>
                    isGroup(child) ? renderSubGroup(child) : renderLeaf(child, 1),
                  )}
                </div>
              )}
            </div>
          );
          if (entry.subject) {
            return (
              <Can key={entry.label} action="read" subject={entry.subject}>
                {groupContent}
              </Can>
            );
          }
          return groupContent;
        }
        return (
          <Can key={entry.path} action="read" subject={entry.subject}>
            <NavLink
              to={`/${entry.path}`}
              className={`px-3 py-2 rounded-md text-sm font-medium transition-all cursor-pointer text-left block
                ${isLeafActive(entry.path)
                  ? 'text-foreground bg-secondary'
                  : 'text-sidebar-foreground hover:text-foreground hover:bg-sidebar-accent'
                }`}
            >
              {entry.label}
            </NavLink>
          </Can>
        );
      })}
    </div>
  );

  const renderLeafMobile = (child: NavLeaf) => (
    <Can key={`m-${child.path}`} action={child.action ?? 'read'} subject={child.subject}>
      <NavLink
        to={`/${child.path}`}
        className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-all
          ${isLeafActive(child.path)
            ? 'text-foreground bg-secondary'
            : 'text-sidebar-foreground hover:text-foreground hover:bg-sidebar-accent'
          }`}
      >
        <span className="flex items-center gap-1.5">
          {child.icon}
          {child.label}
        </span>
      </NavLink>
    </Can>
  );

  const renderMobileNav = () => (
    <div className="p-3">
      <div className="flex items-center gap-2 mb-3">
        <div className="w-8 h-8 rounded-xl flex items-center justify-center bg-primary text-primary-foreground font-semibold text-xs">
          AI
        </div>
        <div className="font-semibold text-sm tracking-tight text-foreground">
          视频生产线
        </div>
      </div>
      <div className="flex flex-wrap gap-1">
        {navItems.flatMap((entry) => {
          if (isGroup(entry)) {
            const childLinks = entry.children.flatMap((child) =>
              isGroup(child)
                ? child.children.filter((l): l is NavLeaf => !isGroup(l) && leafCan(l)).map((leaf) => renderLeafMobile(leaf))
                : leafCan(child)
                  ? [renderLeafMobile(child)]
                  : [],
            );
            if (childLinks.length === 0) return [];
            if (entry.subject) {
              return [
                <Can key={`m-${entry.id}`} action="read" subject={entry.subject}>
                  <>{childLinks}</>
                </Can>,
              ];
            }
            return childLinks;
          }
          return [renderLeafMobile(entry)];
        })}
      </div>
    </div>
  );

  return (
    <>
      <GlobalUnhandledRejectionGuard />
      <div className="flex flex-col md:flex-row min-h-screen bg-background text-foreground">
      <nav className="hidden md:flex flex-col w-[220px] flex-shrink-0 bg-sidebar border-r border-sidebar-border sticky top-0 h-screen overflow-y-auto scrollbar-thin">
        <div className="px-5 pt-6 pb-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl flex items-center justify-center bg-primary text-primary-foreground font-semibold text-sm shadow-sm">
              AI
            </div>
            <div className="flex items-baseline gap-1.5">
              <span className="font-semibold text-base tracking-tight text-foreground">
                视频生产线
              </span>
              <span
                className="text-xs text-muted-foreground font-mono"
                style={{ fontFamily: "'JetBrains Mono', monospace" }}
              >
                v3.0
              </span>
            </div>
          </div>
        </div>
        {renderDesktopNav()}
      </nav>

      <nav className="md:hidden w-full bg-sidebar border-b border-sidebar-border sticky top-0 z-50 flex-shrink-0">
        {renderMobileNav()}
      </nav>

      <main className="flex-1 min-w-0">
        <Outlet />
      </main>
      </div>
    </>
  );
};

export default Layout;
