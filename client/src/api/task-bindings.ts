import { axiosForBackend } from '@lark-apaas/client-toolkit/utils/getAxiosForBackend';
import type {
  TaskBinding,
  UpdateTaskBindingRequest,
  AiTaskType,
} from '@shared/api.interface';

export async function getTaskBindings(): Promise<TaskBinding[]> {
  const response = await axiosForBackend.get('/api/task-bindings');
  return response.data;
}

export async function getTaskBinding(taskType: string): Promise<TaskBinding> {
  const response = await axiosForBackend.get(`/api/task-bindings/${taskType}`);
  return response.data;
}

export async function updateTaskBinding(
  taskType: AiTaskType,
  data: UpdateTaskBindingRequest,
): Promise<TaskBinding> {
  const response = await axiosForBackend.patch(
    `/api/task-bindings/${taskType}`,
    data,
  );
  return response.data;
}
