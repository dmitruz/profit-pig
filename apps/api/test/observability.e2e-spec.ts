import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import request from 'supertest';
import { AppLogger } from '../src/observability/json-logger.js';
import {
  auth,
  createFarm,
  createTestApp,
  registerUser,
  resetDb,
} from './helpers.js';

type Line = Record<string, unknown>;

describe('Request ids, access log and health probes (e2e)', () => {
  let app: NestFastifyApplication;
  let http: ReturnType<typeof request>;
  let lines: Line[];
  let restore: () => void;

  beforeAll(async () => {
    app = await createTestApp();
    app.useLogger(new AppLogger({ json: true, level: 'debug' }));
    http = request(app.getHttpServer());
  });

  beforeEach(async () => {
    await resetDb(app);
    lines = [];
    const write = process.stdout.write.bind(process.stdout);
    const spy = vi
      .spyOn(process.stdout, 'write')
      .mockImplementation((chunk: string | Uint8Array) => {
        const text = chunk.toString();
        for (const l of text.split('\n').filter(Boolean)) {
          try {
            lines.push(JSON.parse(l) as Line);
          } catch {
            return write(chunk);
          }
        }
        return true;
      });
    restore = () => spy.mockRestore();
  });

  afterEach(() => restore());

  afterAll(async () => {
    await app.close();
  });

  it('generates a request id, echoes it and tags every log line of the request', async () => {
    const { token } = await registerUser(app, 'owner@example.com');
    const farmId = await createFarm(app, token);
    lines = [];

    const res = await http
      .get(`/api/v1/farms/${farmId}/kpis?from=2025-01-01&to=2025-12-31`)
      .set(auth(token))
      .expect(200);
    const id = res.headers['x-request-id'];
    expect(id).toMatch(/^[0-9a-f-]{36}$/);

    const mine = lines.filter((l) => l['requestId'] === id);
    const worker = mine.find((l) => l['message'] === 'worker call');
    expect(worker).toMatchObject({
      context: 'IntelligenceClient',
      command: 'kpis',
    });
    const access = mine.find((l) => l['message'] === 'request completed');
    expect(access).toMatchObject({
      context: 'HTTP',
      level: 'log',
      method: 'GET',
      route: '/api/v1/farms/:farmId/kpis',
      statusCode: 200,
      userId: expect.any(String),
    });
    expect(access?.['durationMs']).toEqual(expect.any(Number));
  });

  it('reuses a safe incoming x-request-id and replaces an unsafe one', async () => {
    const ok = await http
      .get('/api/v1/health/live')
      .set('x-request-id', 'edge-123.abc')
      .expect(200);
    expect(ok.headers['x-request-id']).toBe('edge-123.abc');

    const bad = await http
      .get('/api/v1/health/live')
      .set('x-request-id', 'a b"; drop table')
      .expect(200);
    expect(bad.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('redacts secrets and logs 4xx without a user', async () => {
    await http
      .post('/api/v1/auth/login')
      .send({ email: 'nobody@example.com', password: 'whatever-password' })
      .expect(401);
    const access = lines.find((l) => l['message'] === 'request completed');
    expect(access).toMatchObject({
      statusCode: 401,
      route: '/api/v1/auth/login',
    });
    expect(access).not.toHaveProperty('userId');
    expect(JSON.stringify(lines)).not.toContain('whatever-password');
  });

  it('reports liveness and readiness (database + worker)', async () => {
    const live = await http.get('/api/v1/health/live').expect(200);
    expect(live.body).toMatchObject({ status: 'ok' });

    const ready = await http.get('/api/v1/health/ready').expect(200);
    expect(ready.body).toEqual({
      status: 'ok',
      database: 'ok',
      worker: 'ok',
      formulaVersion: expect.any(String),
    });
    await http
      .get('/api/v1/health')
      .expect(200, { status: 'ok', database: 'ok' });
    // probes are logged at debug level only
    expect(
      lines
        .filter(
          (l) =>
            typeof l['route'] === 'string' && l['route'].includes('/health'),
        )
        .map((l) => l['level']),
    ).toEqual(['debug', 'debug', 'debug']);
  });
});
