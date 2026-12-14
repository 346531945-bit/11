/** 自托管 logger：替代 @lark-apaas/client-toolkit/logger，不再上报 observable/slardar */
type Level = 'debug' | 'info' | 'warn' | 'error';

const emit = (level: Level, prefix: string) =>
  (...args: unknown[]) => {
    const fn = level === 'error' ? console.error : level === 'warn' ? console.warn : console.log;
    fn(prefix, ...args);
  };

export const logger = {
  debug: emit('debug', '[debug]'),
  info: emit('info', '[info]'),
  warn: emit('warn', '[warn]'),
  error: emit('error', '[error]'),
  configureLogger: () => undefined,
};

export default logger;
