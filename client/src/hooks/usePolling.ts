import { useEffect, useRef, useState, useCallback } from 'react';

export interface UsePollingOptions<T = unknown> {
  /** 轮询函数，返回 Promise */
  fn: () => Promise<T>;
  /** 基础间隔（毫秒），默认 5000 */
  interval?: number;
  /** 是否启用轮询，默认 false */
  enabled?: boolean;
  /** 最大连续失败次数，默认 20（约 100s 后停止，按默认退避计算） */
  maxRetries?: number;
  /** 是否指数退避，默认 true（失败时 1.5x 递增，最大 30s） */
  backoff?: boolean;
  /** 成功回调 */
  onSuccess?: (data: T) => void;
  /** 失败回调 */
  onError?: (error: unknown) => void;
  /** 达到终态（成功或达到最大失败次数）是否停止轮询，默认 false */
  stopOnTerminal?: boolean;
  /** 判断是否为终态的函数，返回 true 时停止轮询（仅 stopOnTerminal=true 时有效） */
  isTerminal?: (data: T) => boolean;
  /** 达到最大失败次数回调 */
  onMaxRetries?: () => void;
}

export interface UsePollingReturn {
  /** 是否正在轮询中 */
  isPolling: boolean;
  /** 当前连续失败次数 */
  retryCount: number;
  /** 手动重置失败计数并重新开始轮询 */
  reset: () => void;
  /** 手动触发一次立即执行 */
  trigger: () => void;
}

const DEFAULT_MAX_INTERVAL = 30_000;
const DEFAULT_BACKOFF_FACTOR = 1.5;

/**
 * 通用轮询 Hook
 * - 支持指数退避（失败时 1.5x 递增，最大 30s）
 * - 支持最大连续失败次数（达到后停止，避免无限请求）
 * - enabled 变化或组件卸载时立即清理
 * - 成功后失败计数归零
 */
export function usePolling<T = unknown>(
  options: UsePollingOptions<T>,
): UsePollingReturn {
  const {
    fn,
    interval = 5000,
    enabled = false,
    onMaxRetries,
    maxRetries = 20,
    backoff = true,
    onSuccess,
    onError,
    stopOnTerminal = false,
    isTerminal,
  } = options;

  const timerRef = useRef<number | null>(null);
  const fnRef = useRef<() => Promise<T>>(fn);
  const onSuccessRef = useRef<((data: T) => void) | undefined>(onSuccess);
  const onErrorRef = useRef<((error: unknown) => void) | undefined>(onError);
  const onMaxRetriesRef = useRef<(() => void) | undefined>(onMaxRetries);
  const isTerminalRef = useRef<((data: T) => boolean) | undefined>(isTerminal);
  const consecutiveFailuresRef = useRef<number>(0);
  const currentIntervalRef = useRef<number>(interval);
  const stoppedRef = useRef<boolean>(false);

  const [isPolling, setIsPolling] = useState<boolean>(false);
  const [retryCount, setRetryCount] = useState<number>(0);

  // 保持最新引用，避免闭包陈旧
  useEffect(() => {
    fnRef.current = fn;
  }, [fn]);
  useEffect(() => {
    onSuccessRef.current = onSuccess;
  }, [onSuccess]);
  useEffect(() => {
    onErrorRef.current = onError;
    onMaxRetriesRef.current = onMaxRetries;
  }, [onSuccess, onError, onMaxRetries]);
  useEffect(() => {
    isTerminalRef.current = isTerminal;
  }, [isTerminal]);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const scheduleNext = useCallback(
    (delay: number) => {
      clearTimer();
      timerRef.current = window.setTimeout(() => {
        void executeOnce();
      }, delay);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [clearTimer],
  );

  const executeOnce = useCallback(async () => {
    if (stoppedRef.current) return;
    try {
      const data = await fnRef.current();
      consecutiveFailuresRef.current = 0;
      setRetryCount(0);
      onSuccessRef.current?.(data);

      // 终态判定：命中则停止
      if (stopOnTerminal && isTerminalRef.current?.(data)) {
        stoppedRef.current = true;
        setIsPolling(false);
        clearTimer();
        return;
      }

      // 成功后恢复基础间隔
      currentIntervalRef.current = interval;
      scheduleNext(interval);
    } catch (err: unknown) {
      consecutiveFailuresRef.current += 1;
      const failures = consecutiveFailuresRef.current;
      setRetryCount(failures);
      onErrorRef.current?.(err);

      if (failures >= maxRetries) {
        // 达到最大失败次数，停止
        stoppedRef.current = true;
        setIsPolling(false);
        clearTimer();
        onMaxRetriesRef.current?.();
        return;
      }

      // 计算下一次间隔
      let nextInterval = interval;
      if (backoff) {
        nextInterval = Math.min(
          interval * Math.pow(DEFAULT_BACKOFF_FACTOR, failures),
          DEFAULT_MAX_INTERVAL,
        );
      }
      currentIntervalRef.current = nextInterval;
      scheduleNext(nextInterval);
    }
  }, [interval, maxRetries, backoff, stopOnTerminal, scheduleNext, clearTimer]);

  const reset = useCallback(() => {
    consecutiveFailuresRef.current = 0;
    currentIntervalRef.current = interval;
    stoppedRef.current = false;
    setRetryCount(0);
    if (enabled) {
      setIsPolling(true);
      scheduleNext(interval);
    }
  }, [enabled, interval, scheduleNext]);

  const trigger = useCallback(() => {
    if (stoppedRef.current) return;
    clearTimer();
    void executeOnce();
  }, [clearTimer, executeOnce]);

  // enabled 变化时启停
  useEffect(() => {
    if (!enabled) {
      clearTimer();
      setIsPolling(false);
      return;
    }

    stoppedRef.current = false;
    setIsPolling(true);
    // 立即执行一次，然后按间隔轮询
    void executeOnce();

    return () => {
      clearTimer();
      setIsPolling(false);
    };
  }, [enabled, executeOnce, clearTimer]);

  // 组件卸载兜底清理
  useEffect(() => {
    return () => {
      clearTimer();
    };
  }, [clearTimer]);

  return { isPolling, retryCount, reset, trigger };
}

export default usePolling;
