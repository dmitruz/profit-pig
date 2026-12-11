import { ConsoleLogger, type LogLevel } from '@nestjs/common';
import { currentRequestId } from './request-context.js';

const LEVELS: LogLevel[] = [
  'fatal',
  'error',
  'warn',
  'log',
  'debug',
  'verbose',
];

/** Keys masked at any depth in structured log params. */
const REDACT = ['password', 'authorization', 'accessToken', 'token', 'cookie'];

/** Levels from `level` up to the most severe, e.g. 'log' -> fatal, error, warn, log. */
export function levelsFrom(level: LogLevel): LogLevel[] {
  return LEVELS.slice(0, LEVELS.indexOf(level) + 1);
}

/**
 * Nest's ConsoleLogger with the current request id added to every JSON line, so all lines of one
 * request (access log, service logs, errors) can be found together. `json: false` keeps the
 * readable local format.
 */
export class AppLogger extends ConsoleLogger {
  constructor(opts: { json: boolean; level: LogLevel }) {
    super({
      json: opts.json,
      logLevels: levelsFrom(opts.level),
      flattenParams: true,
      redact: REDACT,
    });
  }

  protected override getJsonLogObject(
    message: unknown,
    options: Parameters<ConsoleLogger['getJsonLogObject']>[1],
  ) {
    const obj = super.getJsonLogObject(message, options);
    const requestId = currentRequestId();
    return requestId ? { ...obj, requestId } : obj;
  }

  protected override formatContext(context: string): string {
    const requestId = currentRequestId();
    return super.formatContext(context) + (requestId ? `(${requestId}) ` : '');
  }
}
