import { useEffect, useRef, useCallback } from 'react';

export interface KeyedPollingOptions<T = unknown> {
  /** 轮询函数，接收 key 返回 Promise */
  fn: (key: string) => Promise<T>;
  /** 基础间隔（毫秒），默认 5000 */
  interval?: number;
  /** 最大连续失败次数，默认 20 */
  maxRetries?: number;
  /** 是否指数退避，默认 true（失败时 1.5x 递增，最大 30s） */
  backoff?: boolean;
  /** 成功回调 */
  onSuccess?: (key: string, data: T) => void;
  /** 失败回调 */
  onError?: (key: string, error: unknown) => void;
  /** 是否为终态，是则自动停止该 key 的轮询 */
  isTerminal?: (data: T) => boolean;
}

export interface UseKeyedPollingReturn {
  /** 启动某个 key 的轮询；已在运行则重置失败计数 */
  start: (key: string) => void;
  /** 停止某个 key 的轮询 */
  stop: (key: string) => void;
  /** 停止所有轮询 */
  stopAll: () => void;
  /** 某个 key 是否在轮询中 */
  isActive: (key: string) => boolean;
  /** 当前活跃 key 数量 */
  activeCount: () => number;
}

const DEFAULT_MAX_INTERVAL = 30_000;
const DEFAULT_BACKOFF_FACTOR = 1.5;

interface PollingEntry {
  timer: number | null;
  consecutiveFailures: number;
  currentInterval: number;
  stopped: boolean;
}

/**
 * 多 Key 轮询管理器 Hook
 *
 * 用于需要同时轮询多个独立任务（如多个视频任务状态）的场景，
 * 每个 key 独立维护定时器、失败计数、退避间隔。
 *
 * - 支持指数退避（失败 1.5x，最大 30s）
 * - 支持最大连续失败次数
 * - 支持终态自动停止
 * - 组件卸载时全部清理
 */
export function useKeyedPolling<T = unknown>(
  options: KeyedPollingOptions<T>,
): UseKeyedPollingReturn {
  const {
    fn,
    interval = 5000,
    maxRetries = 20,
    backoff = true,
    onSuccess,
    onError,
    isTerminal,
  } = options;

  const entriesRef = useRef<Map<string, PollingEntry>>(new Map());
  const fnRef = useRef<(key: string) => Promise<T>>(fn);
  const onSuccessRef = useRef<((key: string, data: T) => void) | undefined>(onSuccess);
  const onErrorRef = useRef<((key: string, error: unknown) => void) | undefined>(onError);
  const isTerminalRef = useRef<((data: T) => boolean) | undefined>(isTerminal);

  useEffect(() => {
    fnRef.current = fn;
  }, [fn]);
  useEffect(() => {
    onSuccessRef.current = onSuccess;
  }, [onSuccess]);
  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);
  useEffect(() => {
    isTerminalRef.current = isTerminal;
  }, [isTerminal]);

  const clearEntryTimer = useCallback((entry: PollingEntry) => {
    if (entry.timer !== null) {
      window.clearTimeout(entry.timer);
      entry.timer = null;
    }
  }, []);

  const executeOne = useCallback(
    async (key: string) => {
      const entry = entriesRef.current.get(key);
      if (!entry || entry.stopped) return;

      try {
        const data = await fnRef.current(key);
        entry.consecutiveFailures = 0;
        entry.currentInterval = interval;
        onSuccessRef.current?.(key, data);

        if (isTerminalRef.current?.(data)) {
          entry.stopped = true;
          clearEntryTimer(entry);
          entriesRef.current.delete(key);
          return;
        }

        entry.timer = window.setTimeout(() => {
          void executeOne(key);
        }, interval);
      } catch (err: unknown) {
        entry.consecutiveFailures += 1;
        const failures = entry.consecutiveFailures;
        onErrorRef.current?.(key, err);

        if (failures >= maxRetries) {
          entry.stopped = true;
          clearEntryTimer(entry);
          entriesRef.current.delete(key);
          return;
        }

        let nextInterval = interval;
        if (backoff) {
          nextInterval = Math.min(
            interval * Math.pow(DEFAULT_BACKOFF_FACTOR, failures),
            DEFAULT_MAX_INTERVAL,
          );
        }
        entry.currentInterval = nextInterval;
        entry.timer = window.setTimeout(() => {
          void executeOne(key);
        }, nextInterval);
      }
    },
    [interval, maxRetries, backoff, clearEntryTimer],
  );

  const start = useCallback(
    (key: string) => {
      let entry = entriesRef.current.get(key);
      if (entry) {
        // 已存在：重置失败计数并立即执行
        clearEntryTimer(entry);
        entry.consecutiveFailures = 0;
        entry.currentInterval = interval;
        entry.stopped = false;
      } else {
        entry = {
          timer: null,
          consecutiveFailures: 0,
          currentInterval: interval,
          stopped: false,
        };
        entriesRef.current.set(key, entry);
      }
      void executeOne(key);
    },
    [interval, executeOne, clearEntryTimer],
  );

  const stop = useCallback(
    (key: string) => {
      const entry = entriesRef.current.get(key);
      if (entry) {
        clearEntryTimer(entry);
        entry.stopped = true;
        entriesRef.current.delete(key);
      }
    },
    [clearEntryTimer],
  );

  const stopAll = useCallback(() => {
    for (const entry of entriesRef.current.values()) {
      clearEntryTimer(entry);
      entry.stopped = true;
    }
    entriesRef.current.clear();
  }, [clearEntryTimer]);

  const isActive = useCallback((key: string) => {
    return entriesRef.current.has(key);
  }, []);

  const activeCount = useCallback(() => {
    return entriesRef.current.size;
  }, []);

  // 组件卸载时全部清理
  useEffect(() => {
    return () => {
      stopAll();
    };
  }, [stopAll]);

  return { start, stop, stopAll, isActive, activeCount };
}

export default useKeyedPolling;
