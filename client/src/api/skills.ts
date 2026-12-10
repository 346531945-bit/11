import { axiosForBackend } from '@lark-apaas/client-toolkit/utils/getAxiosForBackend';
import type { AiTaskType, Skill, SkillListResponse, ModelRegistryItem, ModelGroupInfo, TaskBinding } from '@shared/api.interface';

export async function getSkills(params: { page: number; pageSize: number }): Promise<SkillListResponse> {
  const response = await axiosForBackend.get('/api/skills', {
    params: { page: params.page, pageSize: params.pageSize },
  });
  return response.data;
}

export async function getSkill(id: string): Promise<Skill> {
  const response = await axiosForBackend.get(`/api/skills/${id}`);
  return response.data;
}

export async function createSkill(data: {
  seqNo: number;
  name: string;
  stage: string;
  description: string;
  selectedModel: string;
  modelOptions: string[];
  status: string;
}): Promise<Skill> {
  const response = await axiosForBackend.post('/api/skills', data);
  return response.data;
}

export async function updateSkill(
  id: string,
  data: Partial<{
    seqNo: number;
    name: string;
    stage: string;
    description: string;
    selectedModel: string;
    modelOptions: string[];
    status: string;
  }>,
): Promise<Skill> {
  const response = await axiosForBackend.patch(`/api/skills/${id}`, data);
  return response.data;
}

export async function deleteSkill(id: string): Promise<{ success: true }> {
  const response = await axiosForBackend.delete(`/api/skills/${id}`);
  return response.data;
}

export async function fetchModels(taskType: AiTaskType): Promise<ModelRegistryItem[]> {
  const response = await axiosForBackend.get('/api/skills/models', {
    params: { taskType },
  });
  return response.data;
}

export async function getModelCatalog(): Promise<ModelGroupInfo[]> {
  const response = await axiosForBackend.get('/api/skills/model-catalog');
  return response.data;
}

export async function getSkillTaskBindings(): Promise<TaskBinding[]> {
  const response = await axiosForBackend.get('/api/skills/task-bindings');
  return response.data;
}
