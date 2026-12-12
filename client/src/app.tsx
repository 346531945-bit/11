import React from 'react';
import { Route, Routes, Navigate } from 'react-router-dom';

import Layout from './components/Layout';
import ProtectedRoute from './components/ProtectedRoute';
import OverviewPage from './pages/overview';
import ProductsPage from './pages/products';
import ProductDetailPage from './pages/product-detail';
import ProductImportPage from './pages/product-import';
import CharactersPage from './pages/characters';
import ScriptsPage from './pages/scripts';
import ErrorsPage from './pages/errors';
import ConsistencyPage from './pages/consistency';
import FlowPage from './pages/flow';
import FinalVideosPage from './pages/final-videos';
import HookTestsPage from './pages/hook-tests';
import SkillsPage from './pages/skills';
import ApiPage from './pages/api';
import OperationLogsPage from './pages/operation-logs';
import AccountsPage from './pages/accounts';
import ViralRecreationPage from './pages/viral-recreation';
import CreativeTrackingPage from './pages/creative-tracking';
import RolesPage from './pages/roles';
import TaskManagementPage from './pages/task-management';
import ModelConfigPage from './pages/model-config';
import ModelBindingsPage from './pages/model-bindings';
import PromptTemplatesPage from './pages/prompt-templates';
import SettingsPage from './pages/settings';
import ProductImageSetsPage from './pages/product-image-sets';
import NotFound from './pages/NotFound/NotFound';

const pagePermissions: Record<string, { action: string; subject: string }> = {
  overview: { action: 'read', subject: 'Overview' },
  products: { action: 'read', subject: 'Product' },
  'product-detail': { action: 'read', subject: 'Product' },
  'product-import': { action: 'read', subject: 'Product' },
  characters: { action: 'read', subject: 'Character' },
  scripts: { action: 'read', subject: 'Script' },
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

const RoutesComponent = () => {
  return (
    <Routes>
      <Route element={<ProtectedRoute><Layout /></ProtectedRoute>}>
        <Route index element={<Navigate to="/overview" replace />} />
        <Route path="overview" element={<ProtectedPage page="overview" element={<OverviewPage />} />} />
        <Route path="products" element={<ProtectedPage page="products" element={<ProductsPage />} />} />

        <Route path="products/import" element={<ProtectedPage page="product-import" element={<ProductImportPage />} />} />
        <Route path="products/:sku" element={<ProtectedPage page="product-detail" element={<ProductDetailPage />} />} />
        <Route path="characters" element={<ProtectedPage page="characters" element={<CharactersPage />} />} />
        <Route path="scripts" element={<ProtectedPage page="scripts" element={<ScriptsPage />} />} />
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
  );
};

export default RoutesComponent;
