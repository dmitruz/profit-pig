import { Logger } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  REQUEST_ID_HEADER,
  requestContext,
  resolveRequestId,
} from './request-context.js';

const logger = new Logger('HTTP');
const startTimes = new WeakMap<object, bigint>();

/**
 * Request id + access log on the Fastify instance:
 * - every request runs inside a request context (id from `x-request-id` or a new UUID),
 * - the id is echoed in the `x-request-id` response header,
 * - one structured line per request: method, route, status, duration, user id when signed in.
 * Health probes are logged at debug level so they do not drown the access log.
 */
export function registerHttpLogging(app: NestFastifyApplication): void {
  const fastify = app.getHttpAdapter().getInstance();

  fastify.addHook('onRequest', (req, reply, done) => {
    const requestId = resolveRequestId(req.headers[REQUEST_ID_HEADER]);
    startTimes.set(req, process.hrtime.bigint());
    void reply.header(REQUEST_ID_HEADER, requestId);
    requestContext.run({ requestId }, done);
  });

  fastify.addHook('onResponse', (req, reply, done) => {
    const started = startTimes.get(req);
    const durationMs =
      started === undefined
        ? undefined
        : Math.round(Number(process.hrtime.bigint() - started) / 1e5) / 10;
    const user = (req as { user?: { id?: bigint } }).user;
    const fields = {
      method: req.method,
      route: req.routeOptions.url ?? 'unmatched',
      url: req.url.split('?')[0],
      statusCode: reply.statusCode,
      durationMs,
      ...(user?.id !== undefined ? { userId: user.id.toString() } : {}),
    };
    if (req.url.includes('/health')) logger.debug('request completed', fields);
    else if (reply.statusCode >= 500) logger.error('request failed', fields);
    else logger.log('request completed', fields);
    done();
  });
}
