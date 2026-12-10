import { Injectable, Logger } from '@nestjs/common';
import {
  AI_TASK_CAPABILITY_MAP,
  type AiTaskType,
  type BillingUnit,
  type ModelCapability,
  type ModelRegistryItem,
} from '@shared/api.interface';

export function normalizeModelId(id: string): string {
  return id
    .toLowerCase()
    .replace(/[\s_\-\u3000]/g, '')
    .replace(/[^a-z0-9\u4e00-\u9fa5]/g, '');
}

interface RawModelDef {
  id: string;
  vendor: string;
  capability: ModelCapability;
  billing: BillingUnit;
  tasks: AiTaskType[];
  note?: string;
}

const B_TEXT: RawModelDef[] = [
  { id: 'gpt-6.1-terra', vendor: 'OpenAI', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'gpt-6.1-sol', vendor: 'OpenAI', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'gpt-6-luna', vendor: 'OpenAI', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'gpt-5.6-luna', vendor: 'OpenAI', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'gpt-5.6-terra', vendor: 'OpenAI', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'gpt-5.6-sol', vendor: 'OpenAI', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'gpt-5.5', vendor: 'OpenAI', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'gpt-5.5-pro', vendor: 'OpenAI', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'gpt-5.4', vendor: 'OpenAI', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'gpt-5.4-mini', vendor: 'OpenAI', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'gpt-5.4-nano', vendor: 'OpenAI', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'gpt-5.4-pro', vendor: 'OpenAI', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'gpt-5.2', vendor: 'OpenAI', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'gpt-5.2-pro', vendor: 'OpenAI', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'gpt-5.1', vendor: 'OpenAI', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'gpt-5', vendor: 'OpenAI', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'gpt-5-mini', vendor: 'OpenAI', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'gpt-5-nano', vendor: 'OpenAI', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'gpt-4.1', vendor: 'OpenAI', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'gpt-4.1-mini', vendor: 'OpenAI', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'gpt-4.1-nano', vendor: 'OpenAI', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'o3', vendor: 'OpenAI', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'o3-mini', vendor: 'OpenAI', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'o4-mini', vendor: 'OpenAI', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'claude-fable-5-1', vendor: 'Anthropic', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'claude-opus-5-5', vendor: 'Anthropic', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'claude-sonnet-5-5', vendor: 'Anthropic', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'claude-haiku-5-5', vendor: 'Anthropic', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'claude-sonnet-5', vendor: 'Anthropic', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'claude-opus-5', vendor: 'Anthropic', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'grok-4.7', vendor: 'xAI Grok', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'grok-4.6', vendor: 'xAI Grok', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'grok-4.5', vendor: 'xAI Grok', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'grok-4.3', vendor: 'xAI Grok', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'grok-4.20-reasoning', vendor: 'xAI Grok', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'grok-4.20-non-reasoning', vendor: 'xAI Grok', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'grok-4-fast', vendor: 'xAI Grok', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'grok-3', vendor: 'xAI Grok', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'grok-3-mini', vendor: 'xAI Grok', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'gemini-4-argon', vendor: 'Google Gemini', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'gemini-3.8-flash', vendor: 'Google Gemini', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'doubao-seed-evolving', vendor: '字节豆包', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'doubao-seed-2-1-pro-260915', vendor: '字节豆包', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'doubao-seed-2-1-pro-260628', vendor: '字节豆包', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'doubao-seed-2-1-turbo-260628', vendor: '字节豆包', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'doubao-seed-2-1-lite-260915', vendor: '字节豆包', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'doubao-seed-2-0-pro', vendor: '字节豆包', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'doubao-seed-2-0-lite', vendor: '字节豆包', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'doubao-seed-2-0-mini', vendor: '字节豆包', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'doubao-seed-1-6-flash', vendor: '字节豆包', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'doubao-seed-1-6-thinking', vendor: '字节豆包', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'doubao-1-5-thinking-pro', vendor: '字节豆包', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'doubao-1-5-pro', vendor: '字节豆包', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'deepseek-flash', vendor: 'DeepSeek', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'deepseek-v4-flash', vendor: 'DeepSeek', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'deepseek-v4-pro', vendor: 'DeepSeek', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'deepseek-chat', vendor: 'DeepSeek', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'deepseek-reasoner', vendor: 'DeepSeek', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'deepseek-v3.2', vendor: 'DeepSeek', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'deepseek-v3', vendor: 'DeepSeek', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'deepseek-v3.1', vendor: 'DeepSeek', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'deepseek-r1', vendor: 'DeepSeek', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'qwen3.8-max', vendor: '通义千问', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'qwen3.8-flash', vendor: '通义千问', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'qwen3.7-max', vendor: '通义千问', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'qwen3.6-plus', vendor: '通义千问', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'qwen3.5-plus', vendor: '通义千问', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'qwen3-max', vendor: '通义千问', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'qwen-plus', vendor: '通义千问', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'qwen-turbo', vendor: '通义千问', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'qwq-plus', vendor: '通义千问', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'qwen-max', vendor: '通义千问', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'qwen2.5-instruct', vendor: '通义千问', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'qwen2-instruct', vendor: '通义千问', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'qwen1.5-chat', vendor: '通义千问', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'ernie-5.1', vendor: '百度文心', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'ernie-5.0', vendor: '百度文心', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'ernie-5.0-thinking', vendor: '百度文心', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'ernie-4.5-turbo', vendor: '百度文心', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'ernie-4.0', vendor: '百度文心', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'ernie-3.5', vendor: '百度文心', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'ernie-speed-128k', vendor: '百度文心', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'ernie-speed-8k', vendor: '百度文心', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'ernie-lite-8k', vendor: '百度文心', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'ernie-tiny-8k', vendor: '百度文心', capability: 'text', billing: 'free', tasks: ['script_generation'], note: '免费' },
  { id: 'hy4-preview', vendor: '腾讯混元', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'hy3', vendor: '腾讯混元', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'hunyuan-2.0-thinking', vendor: '腾讯混元', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'hunyuan-2.0-instruct', vendor: '腾讯混元', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'hunyuan-t1-latest', vendor: '腾讯混元', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'hunyuan-a13b', vendor: '腾讯混元', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'hunyuan-turbos', vendor: '腾讯混元', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'hunyuan-large', vendor: '腾讯混元', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'hunyuan-turbo', vendor: '腾讯混元', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'hunyuan-standard', vendor: '腾讯混元', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'hunyuan-role', vendor: '腾讯混元', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'glm-5.3', vendor: '智谱GLM', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'glm-5.2', vendor: '智谱GLM', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'glm-5.1', vendor: '智谱GLM', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'glm-5', vendor: '智谱GLM', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'glm-4.7', vendor: '智谱GLM', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'glm-4.6', vendor: '智谱GLM', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'glm-4.5', vendor: '智谱GLM', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'glm-4.5-air', vendor: '智谱GLM', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'glm-4-air', vendor: '智谱GLM', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'glm-4-flash', vendor: '智谱GLM', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'glm-z1-air', vendor: '智谱GLM', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'glm-z1-flash', vendor: '智谱GLM', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'kimi-k3.1-pro', vendor: 'Kimi', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'kimi-k3.1-pro-highspeed', vendor: 'Kimi', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'kimi-k3', vendor: 'Kimi', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'MiniMax-M3', vendor: 'MiniMax', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'MiniMax-M2.7', vendor: 'MiniMax', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'MiniMax-M2.5', vendor: 'MiniMax', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'MiniMax-M2.1', vendor: 'MiniMax', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'MiniMax-M2', vendor: 'MiniMax', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'MiniMax-M1', vendor: 'MiniMax', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'MiniMax-Text-01', vendor: 'MiniMax', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'abab-7-chat', vendor: 'MiniMax', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'abab-6.5s-chat', vendor: 'MiniMax', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'abab-6-chat', vendor: 'MiniMax', capability: 'text', billing: 'token', tasks: ['script_generation'] },
  { id: 'gpt-6-astra', vendor: 'OpenAI', capability: 'text', billing: 'token', tasks: ['script_generation'], note: '智增增渠道' },
  { id: 'gpt-6-sol', vendor: 'OpenAI', capability: 'text', billing: 'token', tasks: ['script_generation'], note: '智增增渠道' },
  { id: 'claude-opus-4-5-20251101', vendor: 'Anthropic', capability: 'text', billing: 'token', tasks: ['script_generation'], note: '智增增渠道' },
  { id: 'claude-opus-4-8', vendor: 'Anthropic', capability: 'text', billing: 'token', tasks: ['script_generation'], note: '智增增渠道' },
  { id: 'claude-sonnet-4-6', vendor: 'Anthropic', capability: 'text', billing: 'token', tasks: ['script_generation'], note: '智增增渠道' },
  { id: 'gpt-6.1-sol', vendor: 'OpenAI', capability: 'text', billing: 'token', tasks: ['script_generation'], note: '智增增渠道' },
  { id: 'claude-opus-5-5', vendor: 'Anthropic', capability: 'text', billing: 'token', tasks: ['script_generation'], note: '智增增渠道' },
];

const B_VISION: RawModelDef[] = [
  { id: 'gpt-4o', vendor: 'OpenAI', capability: 'vision', billing: 'token', tasks: ['product_extract'] },
  { id: 'gpt-4o-mini', vendor: 'OpenAI', capability: 'vision', billing: 'token', tasks: ['product_extract'] },
  { id: 'gpt-4-vision-preview', vendor: 'OpenAI', capability: 'vision', billing: 'token', tasks: ['product_extract'] },
  { id: 'grok-2-vision', vendor: 'xAI Grok', capability: 'vision', billing: 'token', tasks: ['product_extract'] },
  { id: 'grok-2-vision-1212', vendor: 'xAI Grok', capability: 'vision', billing: 'token', tasks: ['product_extract'] },
  { id: 'hunyuan-t1-vision', vendor: '腾讯混元', capability: 'vision', billing: 'token', tasks: ['product_extract'] },
  { id: 'hunyuan-turbos-vision', vendor: '腾讯混元', capability: 'vision', billing: 'token', tasks: ['product_extract'] },
  { id: 'hunyuan-vision', vendor: '腾讯混元', capability: 'vision', billing: 'token', tasks: ['product_extract'] },
  { id: 'ernie-4.5-turbo-vl-32k', vendor: '百度文心', capability: 'vision', billing: 'token', tasks: ['product_extract'] },
  { id: 'ernie-4.5-turbo-vl-32k-preview', vendor: '百度文心', capability: 'vision', billing: 'token', tasks: ['product_extract'] },
  { id: 'qwen-vl-v1', vendor: '通义千问', capability: 'vision', billing: 'token', tasks: ['product_extract'] },
  { id: 'qwen-vl-chat-v1', vendor: '通义千问', capability: 'vision', billing: 'token', tasks: ['product_extract'] },
  { id: 'qwen3-vl-30b-a3b-thinking', vendor: '通义千问', capability: 'vision', billing: 'token', tasks: ['product_extract'] },
  { id: 'qwen3-vl-30b-a3b-instruct', vendor: '通义千问', capability: 'vision', billing: 'token', tasks: ['product_extract'] },
  { id: 'qwen3-vl-235b-a22b-thinking', vendor: '通义千问', capability: 'vision', billing: 'token', tasks: ['product_extract'] },
  { id: 'qwen3-vl-235b-a22b-instruct', vendor: '通义千问', capability: 'vision', billing: 'token', tasks: ['product_extract'] },
  { id: 'qwen3-vl-plus', vendor: '通义千问', capability: 'vision', billing: 'token', tasks: ['product_extract'] },
  { id: 'qwen3-vl-flash', vendor: '通义千问', capability: 'vision', billing: 'token', tasks: ['product_extract'] },
  { id: 'qwen2.5-vl', vendor: '通义千问', capability: 'vision', billing: 'token', tasks: ['product_extract'] },
  { id: 'qwen2.5-vl-72b', vendor: '通义千问', capability: 'vision', billing: 'token', tasks: ['product_extract'] },
  { id: 'qwen2.5-vl-32b', vendor: '通义千问', capability: 'vision', billing: 'token', tasks: ['product_extract'] },
  { id: 'qwen2.5-vl-7b', vendor: '通义千问', capability: 'vision', billing: 'token', tasks: ['product_extract'] },
  { id: 'qwen2.5-vl-3b', vendor: '通义千问', capability: 'vision', billing: 'token', tasks: ['product_extract'] },
  { id: 'yi-vision', vendor: '零一万物', capability: 'vision', billing: 'token', tasks: ['product_extract'] },
  { id: 'glm-5v-turbo', vendor: '智谱GLM', capability: 'vision', billing: 'token', tasks: ['product_extract'] },
  { id: 'glm-4.5v', vendor: '智谱GLM', capability: 'vision', billing: 'token', tasks: ['product_extract'] },
  { id: 'glm-4v-plus', vendor: '智谱GLM', capability: 'vision', billing: 'token', tasks: ['product_extract'] },
  { id: 'glm-4v-flash', vendor: '智谱GLM', capability: 'vision', billing: 'token', tasks: ['product_extract'] },
  { id: 'glm-4v', vendor: '智谱GLM', capability: 'vision', billing: 'token', tasks: ['product_extract'] },
  { id: 'step-1o-turbo-vision', vendor: '阶跃星辰', capability: 'vision', billing: 'token', tasks: ['product_extract'] },
  { id: 'llama-3.2-11b-vision-instruct', vendor: 'Meta', capability: 'vision', billing: 'token', tasks: ['product_extract'] },
  { id: 'llama-3.2-90b-vision-instruct', vendor: 'Meta', capability: 'vision', billing: 'token', tasks: ['product_extract'] },
  { id: 'doubao-seed-1-6-vision-250815', vendor: '字节豆包', capability: 'vision', billing: 'token', tasks: ['product_extract'] },
  { id: 'doubao-1-5-thinking-vision-pro', vendor: '字节豆包', capability: 'vision', billing: 'token', tasks: ['product_extract'] },
  { id: 'doubao-1-5-vision-pro', vendor: '字节豆包', capability: 'vision', billing: 'token', tasks: ['product_extract'] },
  { id: 'doubao-1-5-vision-lite', vendor: '字节豆包', capability: 'vision', billing: 'token', tasks: ['product_extract'] },
  { id: 'deepseek-v4-flash-vision-exp', vendor: 'DeepSeek', capability: 'vision', billing: 'token', tasks: ['product_extract'] },
  { id: 'gemini-3.8-flash', vendor: 'Google Gemini', capability: 'vision', billing: 'token', tasks: ['product_extract'] },
  { id: 'gemini-2.5-pro', vendor: 'Google Gemini', capability: 'vision', billing: 'token', tasks: ['product_extract'] },
  { id: 'gemini-2.5-flash', vendor: 'Google Gemini', capability: 'vision', billing: 'token', tasks: ['product_extract'] },
  { id: 'gemini-3-pro-flash', vendor: 'Google Gemini', capability: 'vision', billing: 'token', tasks: ['product_extract'] },
  { id: 'glm-5.3-flash', vendor: '智谱GLM', capability: 'vision', billing: 'token', tasks: ['product_extract'], note: '原生多模态' },
  { id: 'mimo-v2-omni', vendor: 'Mimo', capability: 'vision', billing: 'token', tasks: ['product_extract'], note: '多模态' },
  { id: 'kimi-k3.1-pro', vendor: 'Kimi', capability: 'vision', billing: 'token', tasks: ['product_extract'] },
  { id: 'claude-opus-5-5', vendor: 'Anthropic', capability: 'vision', billing: 'token', tasks: ['product_extract'] },
  { id: 'claude-opus-5-5', vendor: 'Anthropic', capability: 'vision', billing: 'token', tasks: ['product_extract'], note: '智增增渠道，原生多模态' },
  { id: 'gpt-6.1-sol', vendor: 'OpenAI', capability: 'vision', billing: 'token', tasks: ['product_extract'], note: '智增增渠道，原生多模态' },
];

const B_VIDEO_UNDERSTANDING: RawModelDef[] = [
  { id: 'hunyuan-turbos-vision-video-20250728', vendor: '腾讯混元', capability: 'video_understanding', billing: 'minute', tasks: ['video_understanding'] },
  { id: 'kimi-k2.6', vendor: 'Kimi', capability: 'video_understanding', billing: 'token', tasks: ['video_understanding'], note: '支持文本/图片/视频输入' },
  { id: 'kimi-k2.7-code', vendor: 'Kimi', capability: 'video_understanding', billing: 'token', tasks: ['video_understanding'], note: '支持文本/图片/视频输入' },
];

const B_IMAGE_GEN: RawModelDef[] = [
  { id: 'gpt-image-2.5-sunburst', vendor: 'OpenAI', capability: 'image_generation', billing: 'image', tasks: ['image_generation'] },
  { id: 'gpt-image-2.5-flare', vendor: 'OpenAI', capability: 'image_generation', billing: 'image', tasks: ['image_generation'] },
  { id: 'gpt-image-2', vendor: 'OpenAI', capability: 'image_generation', billing: 'image', tasks: ['image_generation'] },
  { id: 'gpt-image-1.5', vendor: 'OpenAI', capability: 'image_generation', billing: 'image', tasks: ['image_generation'] },
  { id: 'gpt-image-1', vendor: 'OpenAI', capability: 'image_generation', billing: 'image', tasks: ['image_generation'] },
  { id: 'gpt-image-1-mini', vendor: 'OpenAI', capability: 'image_generation', billing: 'image', tasks: ['image_generation'] },
  { id: 'chatgpt-image-latest', vendor: 'OpenAI', capability: 'image_generation', billing: 'image', tasks: ['image_generation'] },
  { id: 'dall-e-2', vendor: 'OpenAI', capability: 'image_generation', billing: 'image', tasks: ['image_generation'] },
  { id: 'dall-e-3', vendor: 'OpenAI', capability: 'image_generation', billing: 'image', tasks: ['image_generation'] },
  { id: 'doubao-seedream-5-0-pro-260628', vendor: '字节豆包', capability: 'image_generation', billing: 'image', tasks: ['image_generation'] },
  { id: 'doubao-seedream-5-0', vendor: '字节豆包', capability: 'image_generation', billing: 'image', tasks: ['image_generation'] },
  { id: 'doubao-seedream-5-0-lite', vendor: '字节豆包', capability: 'image_generation', billing: 'image', tasks: ['image_generation'] },
  { id: 'doubao-seedream-4-5', vendor: '字节豆包', capability: 'image_generation', billing: 'image', tasks: ['image_generation'] },
  { id: 'doubao-seedream-4-0', vendor: '字节豆包', capability: 'image_generation', billing: 'image', tasks: ['image_generation'] },
  { id: 'doubao-seedream-3-0-t2i', vendor: '字节豆包', capability: 'image_generation', billing: 'image', tasks: ['image_generation'] },
  { id: 'doubao-seededit-3-0-i2i', vendor: '字节豆包', capability: 'image_generation', billing: 'image', tasks: ['image_generation'] },
  { id: 'qwen-image-3.0-pro', vendor: '通义千问', capability: 'image_generation', billing: 'image', tasks: ['image_generation'] },
  { id: 'qwen-image-3.0', vendor: '通义千问', capability: 'image_generation', billing: 'image', tasks: ['image_generation'] },
  { id: 'qwen-image-2.1-pro', vendor: '通义千问', capability: 'image_generation', billing: 'image', tasks: ['image_generation'] },
  { id: 'qwen-image-2.1-turbo', vendor: '通义千问', capability: 'image_generation', billing: 'image', tasks: ['image_generation'] },
  { id: 'qwen-image-2.0-pro', vendor: '通义千问', capability: 'image_generation', billing: 'image', tasks: ['image_generation'] },
  { id: 'qwen-image-2.0', vendor: '通义千问', capability: 'image_generation', billing: 'image', tasks: ['image_generation'] },
  { id: 'qwen-image-max', vendor: '通义千问', capability: 'image_generation', billing: 'image', tasks: ['image_generation'] },
  { id: 'qwen-image-plus', vendor: '通义千问', capability: 'image_generation', billing: 'image', tasks: ['image_generation'] },
  { id: 'grok-imagine-image-pro', vendor: 'xAI Grok', capability: 'image_generation', billing: 'image', tasks: ['image_generation'] },
  { id: 'grok-imagine-image-quality', vendor: 'xAI Grok', capability: 'image_generation', billing: 'image', tasks: ['image_generation'] },
  { id: 'grok-imagine-image', vendor: 'xAI Grok', capability: 'image_generation', billing: 'image', tasks: ['image_generation'] },
  { id: 'grok-2-image', vendor: 'xAI Grok', capability: 'image_generation', billing: 'image', tasks: ['image_generation'] },
  { id: 'gemini-nano-banana-2.1', vendor: 'Google Gemini', capability: 'image_generation', billing: 'image', tasks: ['image_generation'] },
  { id: 'gemini-3.1-flash-image', vendor: 'Google Gemini', capability: 'image_generation', billing: 'image', tasks: ['image_generation'] },
  { id: 'gemini-3.1-flash-lite-image', vendor: 'Google Gemini', capability: 'image_generation', billing: 'image', tasks: ['image_generation'] },
  { id: 'gemini-3-pro-image', vendor: 'Google Gemini', capability: 'image_generation', billing: 'image', tasks: ['image_generation'] },
  { id: 'gemini-2.5-flash-image', vendor: 'Google Gemini', capability: 'image_generation', billing: 'image', tasks: ['image_generation'] },
  { id: 'imagen-4.0', vendor: 'Google Gemini', capability: 'image_generation', billing: 'image', tasks: ['image_generation'] },
  { id: 'wan2.6-t2i', vendor: '通义万相', capability: 'image_generation', billing: 'image', tasks: ['image_generation'] },
  { id: 'wan2.5-t2i-preview', vendor: '通义万相', capability: 'image_generation', billing: 'image', tasks: ['image_generation'] },
  { id: 'wan2.2-t2i-plus', vendor: '通义万相', capability: 'image_generation', billing: 'image', tasks: ['image_generation'] },
  { id: 'wan2.2-t2i-flash', vendor: '通义万相', capability: 'image_generation', billing: 'image', tasks: ['image_generation'] },
  { id: 'wanx2.1-t2i-plus', vendor: '通义万相', capability: 'image_generation', billing: 'image', tasks: ['image_generation'] },
  { id: 'wanx2.1-t2i-turbo', vendor: '通义万相', capability: 'image_generation', billing: 'image', tasks: ['image_generation'] },
  { id: 'wan2.6-image', vendor: '通义万相', capability: 'image_generation', billing: 'image', tasks: ['image_generation'] },
  { id: 'wan2.5-i2i-preview', vendor: '通义万相', capability: 'image_generation', billing: 'image', tasks: ['image_generation'] },
  { id: 'wanx2.1-imageedit', vendor: '通义万相', capability: 'image_generation', billing: 'image', tasks: ['image_generation'] },
  { id: 'wanx-sketch-to-image-lite', vendor: '通义万相', capability: 'image_generation', billing: 'image', tasks: ['image_generation'] },
  { id: 'z-image-turbo', vendor: 'Z Image', capability: 'image_generation', billing: 'image', tasks: ['image_generation'] },
  { id: 'gpt-image-2.5-flare', vendor: 'OpenAI', capability: 'image_generation', billing: 'image', tasks: ['image_generation'], note: '智增增渠道' },
  { id: 'gpt-image-2.5-sunburst', vendor: 'OpenAI', capability: 'image_generation', billing: 'image', tasks: ['image_generation'], note: '智增增渠道' },
  { id: 'gpt-image-2.6-flare', vendor: 'OpenAI', capability: 'image_generation', billing: 'image', tasks: ['image_generation'], note: '智增增渠道' },
  { id: 'gpt-image-2.6-sunburst', vendor: 'OpenAI', capability: 'image_generation', billing: 'image', tasks: ['image_generation'], note: '智增增渠道' },
];

const B_VIDEO_GEN_B: RawModelDef[] = [
  { id: 'sora-2-pro', vendor: 'OpenAI', capability: 'video_generation', billing: 'second', tasks: [], note: '本系统不调用，仅备案' },
  { id: 'sora-2', vendor: 'OpenAI', capability: 'video_generation', billing: 'second', tasks: [], note: '本系统不调用，仅备案' },
  { id: 'veo-3', vendor: 'Google', capability: 'video_generation', billing: 'second', tasks: [], note: '本系统不调用，仅备案' },
  { id: 'veo-2', vendor: 'Google', capability: 'video_generation', billing: 'second', tasks: [], note: '本系统不调用，仅备案' },
  { id: 'doubao-seedance-5-0-pro', vendor: '字节豆包', capability: 'video_generation', billing: 'second', tasks: [], note: '本系统不调用，仅备案' },
  { id: 'doubao-seedance-5-0', vendor: '字节豆包', capability: 'video_generation', billing: 'second', tasks: [], note: '本系统不调用，仅备案' },
  { id: 'doubao-seedance-4-0', vendor: '字节豆包', capability: 'video_generation', billing: 'second', tasks: [], note: '本系统不调用，仅备案' },
  { id: 'happyhorse-1.0-t2v', vendor: '智象未来', capability: 'video_generation', billing: 'second', tasks: [], note: '本系统不调用，仅备案' },
  { id: 'happyhorse-1.0-i2v', vendor: '智象未来', capability: 'video_generation', billing: 'second', tasks: [], note: '本系统不调用，仅备案' },
  { id: 'happyhorse-1.0-r2v', vendor: '智象未来', capability: 'video_generation', billing: 'second', tasks: [], note: '本系统不调用，仅备案' },
  { id: 'happyhorse-1.0-video-edit', vendor: '智象未来', capability: 'video_editing', billing: 'second', tasks: [], note: '本系统不调用，仅备案' },
  { id: 'kling-v3', vendor: '可灵', capability: 'video_generation', billing: 'second', tasks: [], note: '本系统不调用，仅备案' },
  { id: 'kling-v2.1', vendor: '可灵', capability: 'video_generation', billing: 'second', tasks: [], note: '本系统不调用，仅备案' },
  { id: 'kling-v2-new', vendor: '可灵', capability: 'video_generation', billing: 'second', tasks: [], note: '本系统不调用，仅备案' },
  { id: 'grok-imagine-video', vendor: 'xAI Grok', capability: 'video_generation', billing: 'second', tasks: [], note: '本系统不调用，仅备案' },
  { id: 'MiniMax-Hailuo', vendor: 'MiniMax', capability: 'video_generation', billing: 'second', tasks: [], note: '本系统不调用，仅备案' },
  { id: 'SkyReels-V4', vendor: '稀宇', capability: 'video_generation', billing: 'second', tasks: [], note: '本系统不调用，仅备案' },
  { id: 'Minimax-H3-720p', vendor: 'MiniMax', capability: 'video_generation', billing: 'second', tasks: ['video_generation'], note: '通用模型目录（NewAPI 兼容平台可用）' },
  { id: 'Minimax-H3-720p-10秒', vendor: 'MiniMax', capability: 'video_generation', billing: 'second', tasks: ['video_generation'], note: '通用模型目录（NewAPI 兼容平台可用）' },
  { id: 'Minimax-H3-768p-803', vendor: 'MiniMax', capability: 'video_generation', billing: 'second', tasks: ['video_generation'], note: '通用模型目录（NewAPI 兼容平台可用）' },
  { id: 'Minimax-H3-768p-913', vendor: 'MiniMax', capability: 'video_generation', billing: 'second', tasks: ['video_generation'], note: '通用模型目录（NewAPI 兼容平台可用）' },
  { id: 'Seedance 2.0-720p-933满血', vendor: '字节豆包', capability: 'video_generation', billing: 'second', tasks: ['video_generation'], note: '通用模型目录（NewAPI 兼容平台可用）' },
  { id: 'Seedance 2.0fast-720p', vendor: '字节豆包', capability: 'video_generation', billing: 'second', tasks: ['video_generation'], note: '通用模型目录（NewAPI 兼容平台可用）' },
  { id: 'Seedance 2.5-1080p', vendor: '字节豆包', capability: 'video_generation', billing: 'second', tasks: ['video_generation'], note: '通用模型目录（NewAPI 兼容平台可用）' },
  { id: 'V1-Seedance 2.5-720p-15秒', vendor: '字节豆包', capability: 'video_generation', billing: 'second', tasks: ['video_generation'], note: '通用模型目录（NewAPI 兼容平台可用）' },
  { id: 'Wan3.0-720p-20s', vendor: '阿里万相', capability: 'video_generation', billing: 'second', tasks: ['video_generation'], note: '通用模型目录（NewAPI 兼容平台可用）' },
  { id: 'seedance-2.0-Dola', vendor: '字节豆包', capability: 'video_generation', billing: 'second', tasks: ['video_generation'], note: '通用模型目录（NewAPI 兼容平台可用）' },
  { id: 'ss-2.0-720p-v1', vendor: '字节豆包', capability: 'video_generation', billing: 'second', tasks: ['video_generation'], note: '通用模型目录（NewAPI 兼容平台可用）' },
  { id: 'kling-v3', vendor: '可灵', capability: 'video_generation', billing: 'second', tasks: ['video_generation'] },
  { id: 'kling-v2', vendor: '可灵', capability: 'video_generation', billing: 'second', tasks: ['video_generation'] },
  { id: 'kling-v1-5', vendor: '可灵', capability: 'video_generation', billing: 'second', tasks: ['video_generation'] },
  { id: 'kling-v1', vendor: '可灵', capability: 'video_generation', billing: 'second', tasks: ['video_generation'] },
  { id: 'doubao-seedance-2-5-260628', vendor: '字节豆包', capability: 'video_generation', billing: 'second', tasks: ['video_generation'] },
  { id: 'doubao-seedance-2-0-260128', vendor: '字节豆包', capability: 'video_generation', billing: 'second', tasks: ['video_generation'] },
  { id: 'happyhorse-1.0-t2v', vendor: '智象未来', capability: 'video_generation', billing: 'second', tasks: ['video_generation'] },
  { id: 'happyhorse-1.0-i2v', vendor: '智象未来', capability: 'video_generation', billing: 'second', tasks: ['video_generation'] },
  { id: 'grok-imagine-video-1.5', vendor: 'xAI Grok', capability: 'video_generation', billing: 'second', tasks: ['video_generation'] },
  { id: 'grok-imagine-video', vendor: 'xAI Grok', capability: 'video_generation', billing: 'second', tasks: ['video_generation'] },
];

const B_OTHER: RawModelDef[] = [
  { id: 'gpt-codex', vendor: 'OpenAI', capability: 'code', billing: 'token', tasks: [] },
  { id: 'grok-code-fast-1', vendor: 'xAI Grok', capability: 'code', billing: 'token', tasks: [] },
  { id: 'qwen3-coder-plus', vendor: '通义千问', capability: 'code', billing: 'token', tasks: [] },
  { id: 'hunyuan-code', vendor: '腾讯混元', capability: 'code', billing: 'token', tasks: [] },
  { id: 'deepseek-coder', vendor: 'DeepSeek', capability: 'code', billing: 'token', tasks: [] },
  { id: 'kimi-k2.7-code', vendor: 'Kimi', capability: 'code', billing: 'token', tasks: [] },
  { id: 'glm-5-code', vendor: '智谱GLM', capability: 'code', billing: 'token', tasks: [] },
  { id: 'doubao-seed-code-preview', vendor: '字节豆包', capability: 'code', billing: 'token', tasks: [] },
  { id: 'qwen-mt-plus', vendor: '通义千问', capability: 'translation', billing: 'char', tasks: [] },
  { id: 'qwen-mt-flash', vendor: '通义千问', capability: 'translation', billing: 'char', tasks: [] },
  { id: 'qwen-mt-turbo', vendor: '通义千问', capability: 'translation', billing: 'char', tasks: [] },
  { id: 'hunyuan-translation', vendor: '腾讯混元', capability: 'translation', billing: 'char', tasks: [] },
  { id: 'hunyuan-translation-lite', vendor: '腾讯混元', capability: 'translation', billing: 'char', tasks: [] },
  { id: 'text-embedding-ada-002', vendor: 'OpenAI', capability: 'embedding', billing: 'token', tasks: [] },
  { id: 'text-embedding-3-large', vendor: 'OpenAI', capability: 'embedding', billing: 'token', tasks: [] },
  { id: 'text-embedding-3-small', vendor: 'OpenAI', capability: 'embedding', billing: 'token', tasks: [] },
  { id: 'qwen3-embedding', vendor: '通义千问', capability: 'embedding', billing: 'token', tasks: [] },
  { id: 'doubao-embedding', vendor: '字节豆包', capability: 'embedding', billing: 'token', tasks: [] },
  { id: 'hunyuan-embedding', vendor: '腾讯混元', capability: 'embedding', billing: 'token', tasks: [] },
  { id: 'gemini-embedding-001', vendor: 'Google', capability: 'embedding', billing: 'token', tasks: [] },
  { id: 'qwen3-reranker', vendor: '通义千问', capability: 'reranker', billing: 'token', tasks: [] },
  { id: 'bce-reranker-base', vendor: '百度', capability: 'reranker', billing: 'token', tasks: [] },
  { id: 'tts-1', vendor: 'OpenAI', capability: 'tts', billing: 'char', tasks: ['speech_synthesis'] },
  { id: 'tts-1-hd', vendor: 'OpenAI', capability: 'tts', billing: 'char', tasks: ['speech_synthesis'] },
  { id: 'gpt-audio', vendor: 'OpenAI', capability: 'tts', billing: 'char', tasks: [] },
  { id: 'gpt-4o-mini-tts', vendor: 'OpenAI', capability: 'tts', billing: 'char', tasks: ['speech_synthesis'] },
  { id: 'gemini-2.5-flash-preview-tts', vendor: 'Google Gemini', capability: 'tts', billing: 'char', tasks: ['speech_synthesis'] },
  { id: 'gemini-2.5-pro-preview-tts', vendor: 'Google Gemini', capability: 'tts', billing: 'char', tasks: ['speech_synthesis'] },
  { id: 'whisper-1', vendor: 'OpenAI', capability: 'asr', billing: 'minute', tasks: ['audio_transcription'] },
  { id: 'gpt-4o-transcribe', vendor: 'OpenAI', capability: 'asr', billing: 'minute', tasks: ['audio_transcription'] },
  { id: 'gpt-4o-mini-transcribe', vendor: 'OpenAI', capability: 'asr', billing: 'minute', tasks: ['audio_transcription'] },
  { id: 'gpt-realtime', vendor: 'OpenAI', capability: 'realtime_voice', billing: 'minute', tasks: [] },
  { id: 'gpt-4o-realtime', vendor: 'OpenAI', capability: 'realtime_voice', billing: 'minute', tasks: [] },
  { id: 'o3-deep-research', vendor: 'OpenAI', capability: 'deep_research', billing: 'token', tasks: [] },
  { id: 'o4-mini-deep-research', vendor: 'OpenAI', capability: 'deep_research', billing: 'token', tasks: [] },
  { id: 'qwen-deep-research', vendor: '通义千问', capability: 'deep_research', billing: 'token', tasks: [] },
  { id: 'hy4-preview', vendor: '腾讯混元', capability: 'agent', billing: 'token', tasks: [] },
  { id: 'hunyuan-functioncall', vendor: '腾讯混元', capability: 'agent', billing: 'token', tasks: [] },
];

function mapDefs(defs: RawModelDef[], provider: 'a' | 'b'): ModelRegistryItem[] {
  return defs.map((d: RawModelDef) => ({
    modelId: d.id,
    provider,
    vendor: d.vendor,
    capability: d.capability,
    billingUnit: d.billing,
    eligibleTasks: d.tasks,
    note: d.note,
    systemDisabled: d.tasks.length === 0,
  }));
}

@Injectable()
export class ModelRegistryService {
  private readonly logger = new Logger(ModelRegistryService.name);
  private readonly registry: ModelRegistryItem[];

  constructor() {
    const aVideoModels: ModelRegistryItem[] = [
      { modelId: 'SD-特价', provider: 'a', vendor: '智颖AI', capability: 'video_generation', billingUnit: 'second', eligibleTasks: ['video_generation', 'video_editing'] },
      { modelId: 'sd-2.5-fullblood-line2', provider: 'a', vendor: '智颖AI', capability: 'video_generation', billingUnit: 'second', eligibleTasks: ['video_generation', 'video_editing'], note: '智颖AI 满血专线视频生成模型' },
      { modelId: 'wan3.0-video', provider: 'a', vendor: '智颖AI', capability: 'video_generation', billingUnit: 'second', eligibleTasks: ['video_generation', 'video_editing'] },
      { modelId: 'wan3.0-prime', provider: 'a', vendor: '智颖AI', capability: 'video_generation', billingUnit: 'second', eligibleTasks: ['video_generation', 'video_editing'] },
    ];
    this.registry = [
      ...aVideoModels,
      ...mapDefs(B_TEXT, 'b'),
      ...mapDefs(B_VISION, 'b'),
      ...mapDefs(B_VIDEO_UNDERSTANDING, 'b'),
      ...mapDefs(B_IMAGE_GEN, 'b'),
      ...mapDefs(B_VIDEO_GEN_B, 'b'),
      ...mapDefs(B_OTHER, 'b'),
    ];
  }

  findByModelId(modelId: string): ModelRegistryItem | undefined {
    return this.registry.find((m) => m.modelId === modelId);
  }

  findAllByModelId(modelId: string): ModelRegistryItem[] {
    return this.registry.filter((m) => m.modelId === modelId);
  }

  findAllByModelIdNormalized(modelId: string): ModelRegistryItem[] {
    const norm = normalizeModelId(modelId);
    return this.registry.filter((m) => normalizeModelId(m.modelId) === norm);
  }

  listByCapability(capability: ModelCapability, provider?: 'a' | 'b'): ModelRegistryItem[] {
    return this.registry.filter((m) => {
      if (m.capability !== capability) return false;
      if (provider && m.provider !== provider) return false;
      return true;
    });
  }

  listByTask(taskType: AiTaskType, provider?: 'a' | 'b'): ModelRegistryItem[] {
    return this.registry.filter((m) => {
      if (!m.eligibleTasks.includes(taskType)) return false;
      if (provider && m.provider !== provider) return false;
      if (m.systemDisabled) return false;
      return true;
    });
  }

  listByProvider(provider: 'a' | 'b'): ModelRegistryItem[] {
    return this.registry.filter((m) => m.provider === provider);
  }

  listAll(): ModelRegistryItem[] {
    return [...this.registry];
  }

  validateModelForTask(modelId: string, taskType: AiTaskType): { valid: boolean; reason?: string } {
    const matches = this.findAllByModelId(modelId);
    if (matches.length === 0) {
      return { valid: true };
    }
    const targetCapability = AI_TASK_CAPABILITY_MAP[taskType];
    const eligible = matches.find((m) => {
      if (m.eligibleTasks.includes(taskType)) return true;
      // 同能力的任务类型也支持（如 quick_video_generation 与 video_generation 都用 video_generation 能力）
      if (targetCapability && m.capability === targetCapability) return true;
      // video_editing 也兼容 video_generation 能力模型
      if (taskType === 'video_editing' && m.capability === 'video_generation') return true;
      // video_understanding 通过抽帧 + 多模态实现，所有 vision 能力模型都兼容
      if (
        (taskType === 'video_understanding' || taskType.startsWith('video_understanding_'))
        && m.capability === 'vision'
      ) return true;
      return false;
    });
    if (!eligible) {
      const caps = matches.map((m) => this.getCapabilityLabel(m.capability)).join('、');
      return { valid: false, reason: `模型「${modelId}」不支持任务类型「${taskType}」，该模型能力为${caps}` };
    }
    if (matches.every((m) => m.systemDisabled)) {
      return { valid: false, reason: `模型「${modelId}」在本系统中未启用` };
    }
    return { valid: true };
  }

  filterByLiveModels(registryItems: ModelRegistryItem[], liveModelIds: string[]): ModelRegistryItem[] {
    const liveSet = new Set(liveModelIds.map((id) => id.toLowerCase()));
    return registryItems.map((m) => ({
      ...m,
      systemDisabled: m.systemDisabled || !liveSet.has(m.modelId.toLowerCase()),
    }));
  }

  getCapabilityLabel(capability: ModelCapability): string {
    const labels: Record<ModelCapability, string> = {
      text: '文本生成',
      vision: '视觉理解',
      video_understanding: '视频理解',
      image_generation: '图片生成',
      video_generation: '视频生成',
      video_editing: '视频剪辑',
      code: '代码生成',
      translation: '翻译',
      embedding: '向量嵌入',
      reranker: '重排序',
      tts: '语音合成',
      asr: '语音转写',
      realtime_voice: '实时语音',
      deep_research: '深度研究',
      agent: 'Agent/函数调用',
    };
    return labels[capability] ?? capability;
  }

  getBillingLabel(unit: BillingUnit): string {
    const labels: Record<BillingUnit, string> = {
      token: '按 token',
      image: '按张',
      second: '按秒',
      minute: '按分钟',
      char: '按字符',
      free: '免费',
    };
    return labels[unit] ?? unit;
  }

  /**
   * 获取内置模型元信息（能力/厂商/计费单位等）
   * 仅用于前端展示和能力描述；运行时调用以数据库配置为准
   */
  getBuiltinModelInfo(modelId: string): ModelRegistryItem | undefined {
    return this.registry.find(
      (m: ModelRegistryItem) => m.modelId === modelId,
    );
  }

  /**
   * 批量获取内置模型元信息
   */
  getBuiltinModelInfos(modelIds: string[]): ModelRegistryItem[] {
    const idSet = new Set(modelIds.map((id: string) => id.toLowerCase()));
    return this.registry.filter((m: ModelRegistryItem) =>
      idSet.has(m.modelId.toLowerCase()),
    );
  }

  // ====== 视频模型时长档位 ======

  /**
   * 从模型名称中解析时长标注（30S/30秒/20S/20秒/15S/15秒/10S/10秒/5秒/5s 等）
   * 返回解析到的上限秒数，解析不到返回 null
   */
  private parseMaxDurationFromName(name: string): number | null {
    const lower = name.toLowerCase();
    const patterns: Array<[RegExp, number]> = [
      [/(?:^|[^0-9])60(?:秒|s|sec)?/, 60],
      [/(?:^|[^0-9])45(?:秒|s|sec)?/, 45],
      [/(?:^|[^0-9])30(?:秒|s|sec)?/, 30],
      [/(?:^|[^0-9])25(?:秒|s|sec)?/, 25],
      [/(?:^|[^0-9])20(?:秒|s|sec)?/, 20],
      [/(?:^|[^0-9])15(?:秒|s|sec)?/, 15],
      [/(?:^|[^0-9])10(?:秒|s|sec)?/, 10],
      [/(?:^|[^0-9])8(?:秒|s|sec)?/, 8],
      [/(?:^|[^0-9])6(?:秒|s|sec)?/, 6],
      [/(?:^|[^0-9])5(?:秒|s|sec)?/, 5],
      [/(?:^|[^0-9])4(?:秒|s|sec)?/, 4],
    ];
    for (const [re, val] of patterns) {
      if (re.test(lower)) return val;
    }
    return null;
  }

  /**
   * 根据上限秒数返回标准档位列表（升序）
   */
  private tiersFromMax(maxSec: number): number[] {
    const allTiers = [4, 5, 6, 8, 10, 15, 20, 25, 30, 45, 60];
    return allTiers.filter((t: number) => t <= maxSec);
  }

  /**
   * 判断模型是否属于某品牌/系列（modelId + displayName 双字段命中）
   */
  private isSeries(modelId: string, displayName: string | undefined, keywords: string[]): boolean {
    const hay = (modelId + ' ' + (displayName ?? '')).toLowerCase();
    return keywords.some((k: string) => hay.includes(k.toLowerCase()));
  }

  /**
   * 根据模型 ID + 显示名 返回支持的视频时长档位（秒），升序排列。
   * 优先级：名称时长标注 > 系列关键字推断 > 未知兜底
   * 用于前端时长选项收敛和后端调用前校验。
   */
  getVideoDurationTiers(modelId: string, displayName?: string): number[] {
    const nameMax = this.parseMaxDurationFromName(displayName ?? modelId);
    if (nameMax !== null) {
      return this.tiersFromMax(nameMax);
    }

    const lowerId = modelId.toLowerCase();
    const lowerName = (displayName ?? '').toLowerCase();
    const combined = lowerId + ' ' + lowerName;

    // 灵境（ljvideo）系列
    if (combined.includes('ljvideo') || combined.includes('灵境') || combined.includes('lijing')) {
      if (combined.includes('h3')) {
        return [4, 5, 6, 8, 10, 15];
      }
      return [4, 5, 6, 8, 10, 15];
    }

    // 智颖 / zhiying 系列
    if (combined.includes('zhiying') || combined.includes('智颖')) {
      if (combined.includes('wan3.0') || combined.includes('wan-3.0') || combined.includes('wan 3.0') || combined.includes('wan3')) {
        return [4, 5, 6, 8, 10, 15, 20];
      }
      return [4, 5, 6, 8, 10, 15, 20, 30];
    }

    // Minimax-H3 系列
    if (combined.includes('minimax') && combined.includes('h3')) {
      if (combined.includes('768p-803') || combined.includes('768p_803')) {
        return [4, 5, 6, 8];
      }
      return [4, 6, 8, 15, 20, 30];
    }

    // Seedance 系列
    if (combined.includes('seedance')) {
      return [4, 5, 6, 8, 10, 15];
    }

    // Wan 系列（含 Wan 3 / wan3.0 / wan video / wan prime）
    if (combined.includes('wan') && (combined.includes('video') || combined.includes('prime') || combined.includes('3.0') || /wan\s*3/i.test(combined))) {
      return [4, 5, 6, 8, 10, 15, 20];
    }

    // SD 系列（SD2.5 等，支持 30s）
    if (/sd\s*[\d.]+/i.test(combined)) {
      return [4, 5, 6, 8, 10, 15, 20, 30];
    }

    // H3 独立匹配（名称里只有 "H3"，没有 minimax/ljvideo 前缀）
    if (combined.includes('h3')) {
      return [4, 5, 6, 8, 10, 15];
    }

    // 默认未知模型：取保守通用范围
    return [4, 5, 6, 8, 10, 15];
  }

  /**
   * 获取指定视频模型支持的时长上下界（秒）
   * 返回 { minDuration, maxDuration }，用于区间校验而非档位白名单
   * 优先级：名称时长标注 > 系列关键字推断 > 未知兜底
   */
  getVideoDurationBounds(modelId: string, displayName?: string): { minDuration: number; maxDuration: number } {
    const nameMax = this.parseMaxDurationFromName(displayName ?? modelId);
    if (nameMax !== null) {
      return { minDuration: 1, maxDuration: nameMax };
    }

    const combined = (modelId + ' ' + (displayName ?? '')).toLowerCase();

    // 灵境 ljvideo 系列
    if (combined.includes('ljvideo') || combined.includes('灵境') || combined.includes('lijing')) {
      return { minDuration: 4, maxDuration: 15 };
    }

    // 智颖 / zhiying 系列
    if (combined.includes('zhiying') || combined.includes('智颖')) {
      if (combined.includes('wan3.0') || combined.includes('wan-3.0') || combined.includes('wan 3.0') || /wan\s*3/i.test(combined)) {
        return { minDuration: 4, maxDuration: 20 };
      }
      return { minDuration: 4, maxDuration: 30 };
    }

    // Minimax-H3 系列
    if (combined.includes('minimax') && combined.includes('h3')) {
      if (combined.includes('768p-803') || combined.includes('768p_803')) {
        return { minDuration: 4, maxDuration: 8 };
      }
      return { minDuration: 4, maxDuration: 30 };
    }

    // Seedance 系列
    if (combined.includes('seedance')) {
      return { minDuration: 4, maxDuration: 15 };
    }

    // Wan 系列（含 Wan 3）
    if (combined.includes('wan') && (combined.includes('video') || combined.includes('prime') || combined.includes('3.0') || /wan\s*3/i.test(combined))) {
      return { minDuration: 4, maxDuration: 20 };
    }

    // SD 系列（SD2.5 支持到 30s）
    if (/sd\s*[\d.]+/i.test(combined)) {
      return { minDuration: 1, maxDuration: 30 };
    }

    // H3 独立匹配
    if (combined.includes('h3')) {
      return { minDuration: 4, maxDuration: 15 };
    }

    // 未知模型兜底
    return { minDuration: 1, maxDuration: 15 };
  }
}
