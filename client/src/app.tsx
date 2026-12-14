import React from 'react';
import { Route, Routes, Navigate } from 'react-router-dom';

import Layout from './components/Layout';
import ProtectedRoute from './components/ProtectedRoute';
const OverviewPage = React.lazy(() => import('./pages/overview'));
const ProductsPage = React.lazy(() => import('./pages/products'));
const ProductDetailPage = React.lazy(() => import('./pages/product-detail'));
const ProductImportPage = React.lazy(() => import('./pages/product-import'));
const CharactersPage = React.lazy(() => import('./pages/characters'));
const ScriptsPage = React.lazy(() => import('./pages/scripts'));
const ScriptV2ListPage = React.lazy(() => import('./pages/script-v2'));
const ScriptV2EditPage = React.lazy(() => import('./pages/script-v2/edit'));
const ErrorsPage = React.lazy(() => import('./pages/errors'));
const ConsistencyPage = React.lazy(() => import('./pages/consistency'));
const FlowPage = React.lazy(() => import('./pages/flow'));
const FinalVideosPage = React.lazy(() => import('./pages/final-videos'));
const HookTestsPage = React.lazy(() => import('./pages/hook-tests'));
const SkillsPage = React.lazy(() => import('./pages/skills'));
const ApiPage = React.lazy(() => import('./pages/api'));
const OperationLogsPage = React.lazy(() => import('./pages/operation-logs'));
const AccountsPage = React.lazy(() => import('./pages/accounts'));
const ViralRecreationPage = React.lazy(() => import('./pages/viral-recreation'));
const CreativeTrackingPage = React.lazy(() => import('./pages/creative-tracking'));
const RolesPage = React.lazy(() => import('./pages/roles'));
const TaskManagementPage = React.lazy(() => import('./pages/task-management'));
const ModelConfigPage = React.lazy(() => import('./pages/model-config'));
const ModelBindingsPage = React.lazy(() => import('./pages/model-bindings'));
const PromptTemplatesPage = React.lazy(() => import('./pages/prompt-templates'));
const SettingsPage = React.lazy(() => import('./pages/settings'));
const ProductImageSetsPage = React.lazy(() => import('./pages/product-image-sets'));
const NotFound = React.lazy(() => import('./pages/NotFound/NotFound'));

const pagePermissions: Record<string, { action: string; subject: string }> = {
  overview: { action: 'read', subject: 'Overview' },
  products: { action: 'read', subject: 'Product' },
  'product-detail': { action: 'read', subject: 'Product' },
  'product-import': { action: 'read', subject: 'Product' },
  characters: { action: 'read', subject: 'Character' },
  scripts: { action: 'read', subject: 'Script' },
  'scripts-v2': { action: 'read', subject: 'Script' },
  'scripts-v2-edit': { action: 'read', subject: 'Script' },
  errors: { action: 'read', subject: 'Error' },
  consistency: { action: 'read', subject: 'Consistency' },
  flow: { action: 'read', subject: 'VideoProduction' },
  'final-videos': { action: 'read', subject: 'FinalVideo' },
  'hook-tests': { action: 'read', subject: 'HookTest' },
  'task-management': { action: 'read', subject: 'VideoProduction' },
  'viral-recreation': { action: 'read', subject: 'VideoProduction' },
  'creative-tracking': { action: 'read', subject: 'VideoProduction' },
  skills: { action: 'read', subject: 'Skill' },
  api: { action: 'read', subject: 'ApiConfig' },
  'model-config': { action: 'read', subject: 'ApiConfig' },
  'model-bindings': { action: 'read', subject: 'ApiConfig' },
  'prompt-templates': { action: 'read', subject: 'ApiConfig' },
  settings: { action: 'read', subject: 'ApiConfig' },
  'product-image-sets': { action: 'read', subject: 'Product' },
  logs: { action: 'read', subject: 'OperationLog' },
  accounts: { action: 'manage', subject: 'Permission' },
  roles: { action: 'manage', subject: 'Permission' },
};

const ProtectedPage: React.FC<{ page: string; element: React.ReactNode }> = ({ page, element }) => {
  const perm = pagePermissions[page] ?? { action: 'read', subject: 'Overview' };
  return (
    <ProtectedRoute action={perm.action} subject={perm.subject}>
      {element}
    </ProtectedRoute>
  );
};

const RouteFallback = () => (
  <div className="flex min-h-[60vh] items-center justify-center text-sm text-muted-foreground">
    加载中...
  </div>
);

const RoutesComponent = () => {
  return (
    <React.Suspense fallback={<RouteFallback />}>
    <Routes>
      <Route element={<ProtectedRoute><Layout /></ProtectedRoute>}>
        <Route index element={<Navigate to="/overview" replace />} />
        <Route path="overview" element={<ProtectedPage page="overview" element={<OverviewPage />} />} />
        <Route path="products" element={<ProtectedPage page="products" element={<ProductsPage />} />} />

        <Route path="products/import" element={<ProtectedPage page="product-import" element={<ProductImportPage />} />} />
        <Route path="products/:sku" element={<ProtectedPage page="product-detail" element={<ProductDetailPage />} />} />
        <Route path="characters" element={<ProtectedPage page="characters" element={<CharactersPage />} />} />
        <Route path="scripts" element={<ProtectedPage page="scripts" element={<ScriptsPage />} />} />
        <Route path="scripts-v2" element={<ProtectedPage page="scripts-v2" element={<ScriptV2ListPage />} />} />
        <Route path="scripts-v2/:id" element={<ProtectedPage page="scripts-v2-edit" element={<ScriptV2EditPage />} />} />
        <Route path="errors" element={<ProtectedPage page="errors" element={<ErrorsPage />} />} />
        <Route path="consistency" element={<ProtectedPage page="consistency" element={<ConsistencyPage />} />} />
        <Route path="flow" element={<ProtectedPage page="flow" element={<FlowPage />} />} />
        <Route path="final-videos" element={<ProtectedPage page="final-videos" element={<FinalVideosPage />} />} />
        <Route path="hook-tests" element={<ProtectedPage page="hook-tests" element={<HookTestsPage />} />} />
        <Route path="task-management" element={<ProtectedPage page="task-management" element={<TaskManagementPage />} />} />
        <Route path="skills" element={<ProtectedPage page="skills" element={<SkillsPage />} />} />
        <Route path="api" element={<ProtectedPage page="api" element={<ApiPage />} />} />
        <Route path="logs" element={<ProtectedPage page="logs" element={<OperationLogsPage />} />} />
        <Route path="accounts" element={<ProtectedPage page="accounts" element={<AccountsPage />} />} />
        <Route path="viral-recreation" element={<ProtectedPage page="viral-recreation" element={<ViralRecreationPage />} />} />
        <Route path="creative-tracking" element={<ProtectedPage page="creative-tracking" element={<CreativeTrackingPage />} />} />
        <Route path="roles" element={<ProtectedPage page="roles" element={<RolesPage />} />} />
        <Route path="model-config" element={<ProtectedPage page="model-config" element={<ModelConfigPage />} />} />
        <Route path="model-bindings" element={<ProtectedPage page="model-bindings" element={<ModelBindingsPage />} />} />
        <Route path="prompt-templates" element={<ProtectedPage page="prompt-templates" element={<PromptTemplatesPage />} />} />
        <Route path="settings" element={<ProtectedPage page="settings" element={<SettingsPage />} />} />
        <Route path="product-image-sets" element={<ProtectedPage page="product-image-sets" element={<ProductImageSetsPage />} />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
    </React.Suspense>
  );
};

export default RoutesComponent;
