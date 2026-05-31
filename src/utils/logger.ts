type LogData = string | Record<string, unknown>

function log(level: 'info' | 'warn' | 'error', data: LogData): void {
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    ...(typeof data === 'string' ? { message: data } : data),
  }
  console[level](JSON.stringify(entry))
}

export const logger = {
  info: (d: LogData) => log('info', d),
  warn: (d: LogData) => log('warn', d),
  error: (d: LogData) => log('error', d),
}
