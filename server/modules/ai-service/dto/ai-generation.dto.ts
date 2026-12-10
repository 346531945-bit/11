export const AI_PROVIDERS = ['provider_a', 'provider_b'] as const;
export type AiProvider = (typeof AI_PROVIDERS)[number];

export const AI_TASK_TYPES = [
  'script_generation',
  'product_extract',
  'image_generation',
  'video_understanding',
  'video_generation',
  'video_editing',
] as const;
export type AiTaskType = (typeof AI_TASK_TYPES)[number];

export interface ChatMessage {
  role: string;
  content: string | ChatContentPart[];
}

export interface ChatContentPart {
  type: 'text' | 'image_url' | 'input_video';
  text?: string;
  image_url?: {
    url: string;
    detail?: string;
  };
  input_video?: {
    url: string;
  };
}

export interface ChatCompletionResponse {
  choices: {
    message: {
      content: string;
      role: string;
    };
    finish_reason: string;
    index: number;
  }[];
  model: string;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  };
}

export interface ImageGenerationResponse {
  data: {
    url?: string;
    b64_json?: string;
    revised_prompt?: string;
  }[];
}

export interface ModelListResponse {
  data: Array<{
    id: string;
    object: string;
    owned_by?: string;
    name?: string;
    display_name?: string;
    max_duration?: number;
    maxDuration?: number;
    supported_durations?: number[];
    supportedDurations?: number[];
    duration?: { max?: number; min?: number; tiers?: number[] };
    tiers?: number[];
    [key: string]: unknown;
  }>;
  object: string;
}

export interface VideoGenerationResult {
  id: string;
  status: string;
  result_url?: string;
  error_message?: string;
}

export interface UsageInfo {
  balance?: string;
  credits?: string;
  points?: string;
  total?: string;
}

export interface TaskRoute {
  provider: AiProvider;
  defaultModel: string;
  fallbackModels: string[];
  method: string;
}
