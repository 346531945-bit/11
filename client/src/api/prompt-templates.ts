import { axiosForBackend } from '@lark-apaas/client-toolkit/utils/getAxiosForBackend';

export interface PromptTemplate {
  id: string;
  code: string;
  scene: string;
  templateKey: string;
  name: string;
  promptTemplate: string;
  negativePrompt?: string;
  extraNegative?: string;
  category?: string | null;
  productCode?: string | null;
  market?: string | null;
  isEnabled: boolean;
  isBuiltin: boolean;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface PromptTemplateListQuery {
  scene?: string;
  market?: string;
  category?: string;
  productCode?: string;
  isEnabled?: boolean;
}

export interface PromptTemplateCreateDto {
  code: string;
  scene: string;
  templateKey: string;
  name: string;
  promptTemplate: string;
  negativePrompt?: string;
  extraNegative?: string;
  category?: string;
  productCode?: string;
  market?: string;
  isEnabled?: boolean;
}

export interface PromptTemplateUpdateDto {
  name?: string;
  promptTemplate?: string;
  negativePrompt?: string;
  extraNegative?: string;
  category?: string;
  productCode?: string;
  market?: string;
  isEnabled?: boolean;
}

export interface PromptTemplatePreviewRequest {
  promptTemplate: string;
  productName?: string;
  characterPrefix?: string;
  marketStyle?: string;
  description?: string;
  material?: string;
  keyStructure?: string;
  usageScenario?: string;
  beforeAfter?: string;
  uniqueSellingPoint?: string;
  colorVariants?: string;
}

const BASE = '/api/prompt-templates';

export async function listTemplates(
  params: PromptTemplateListQuery = {},
): Promise<PromptTemplate[]> {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') {
      qs.set(k, String(v));
    }
  });
  const res = await axiosForBackend.get(`${BASE}?${qs.toString()}`);
  return res.data;
}

export async function getTemplate(id: string): Promise<PromptTemplate> {
  const res = await axiosForBackend.get(`${BASE}/${id}`);
  return res.data;
}

export async function createTemplate(dto: PromptTemplateCreateDto): Promise<PromptTemplate> {
  const res = await axiosForBackend.post(BASE, dto);
  return res.data;
}

export async function updateTemplate(id: string, dto: PromptTemplateUpdateDto): Promise<PromptTemplate> {
  const res = await axiosForBackend.patch(`${BASE}/${id}`, dto);
  return res.data;
}

export async function deleteTemplate(id: string): Promise<void> {
  await axiosForBackend.delete(`${BASE}/${id}`);
}

export async function resetTemplate(id: string): Promise<PromptTemplate> {
  const res = await axiosForBackend.post(`${BASE}/${id}/reset`);
  return res.data;
}

export async function previewTemplate(dto: PromptTemplatePreviewRequest): Promise<{ preview: string }> {
  const res = await axiosForBackend.post(`${BASE}/preview`, dto);
  return res.data;
}
