import type { Logger } from '@nestjs/common';
import type { HttpService } from '@nestjs/axios';

/**
 * 视频服务商配置（适配器层只关心这些字段）
 */
export interface VideoProviderConfig {
  platform: string;
  baseUrl: string;
  authType: string;
  apiKey: string;
  authHeaderName?: string;
  videoEndpoint?: string;
}

/**
 * 视频生成提交参数
 */
export interface VideoGenParams {
  prompt: string;
  model: string;
  duration?: number;
  aspectRatio?: string;
  resolution?: string;
  referenceImages?: string[];
  referenceVideos?: string[];
  /** 是否跳过时长档位取整（指定具体 provider 时传入） */
  skipDurationRounding?: boolean;
}

/**
 * 提交任务返回
 */
export interface VideoSubmitResult {
  taskId: string;
  status: string;
}

/**
 * 状态查询返回（原始解析结果，尚未标准化）
 * rawData 为完整响应体，供服务层做费用解析等二次处理
 */
export interface VideoStatusResult {
  status: string;
  progress?: number;
  resultUrl?: string;
  thumbnailUrl?: string;
  errorMessage?: string;
  rawData: Record<string, unknown>;
}

/**
 * 视频服务商适配器接口
 *
 * 每家视频服务商实现此接口，封装各自的请求格式、响应解析、取消端点、费用解析等差异。
 * 主服务（AiVideoService）通过 findAdapter 匹配到对应适配器后调用其方法。
 *
 * 注意：适配器层不依赖 AiCacheService，URL 拼接与鉴权头构造由适配器自己根据 config 对象完成。
 *       AiCacheService 的缓存、DB 查询等能力继续保留在主服务层。
 */
export interface VideoProviderAdapter {
  /** 判断该配置是否匹配本适配器 */
  matches(config: { platform: string; baseUrl: string }): boolean;

  /** 提交视频生成任务 */
  submitVideo(
    params: VideoGenParams,
    config: VideoProviderConfig,
    httpService: HttpService,
    logger: Logger,
  ): Promise<VideoSubmitResult>;

  /** 查询任务状态 */
  getStatus(
    taskId: string,
    config: VideoProviderConfig,
    httpService: HttpService,
    logger: Logger,
  ): Promise<VideoStatusResult>;

  /** 取消任务，返回是否成功 */
  cancel(
    taskId: string,
    config: VideoProviderConfig,
    httpService: HttpService,
    logger: Logger,
  ): Promise<boolean>;

  /** 从状态响应中解析费用点数 */
  extractCost(data: Record<string, unknown>): number | string | null;

  /** 回执中 provider 字段取值 */
  getReceiptProviderKey(): string;
}
