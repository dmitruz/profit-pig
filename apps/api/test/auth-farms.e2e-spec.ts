import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { setupApp } from '../src/setup-app.js';

try {
  process.loadEnvFile();
} catch {
  // CI provides env vars
}

// Safety: these tests TRUNCATE tables, so they only run against a database whose name ends in _test.
const dbName = new URL(
  process.env['DATABASE_URL'] ?? 'postgresql://x/none',
).pathname.slice(1);
if (!dbName.endsWith('_test')) {
  throw new Error(
    `Refusing to run e2e tests against database "${dbName}" (name must end with _test)`,
  );
}

describe('auth + farms (e2e)', () => {
  let app: NestFastifyApplication;
  let http: ReturnType<typeof request>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = setupApp(
      moduleRef.createNestApplication<NestFastifyApplication>(
        new FastifyAdapter(),
      ),
    );
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
    http = request(app.getHttpServer());
  });

  beforeEach(async () => {
    await app
      .get(PrismaService)
      .$executeRawUnsafe(
        'TRUNCATE users, farms, user_farm_access, imports, weekly_production, expenses, sales RESTART IDENTITY CASCADE',
      );
  });

  afterAll(async () => {
    await app.close();
  });

  async function register(email: string) {
    const res = await http
      .post('/api/v1/auth/register')
      .send({ email, password: 'long-enough-password', name: 'Test User' })
      .expect(201);
    return res.body.accessToken as string;
  }

  it('health check reaches the database', async () => {
    await http
      .get('/api/v1/health')
      .expect(200, { status: 'ok', database: 'ok' });
  });

  it('registers, logs in and returns the current user', async () => {
    await register('Farmer@Example.com');
    const login = await http
      .post('/api/v1/auth/login')
      .send({ email: 'farmer@example.com', password: 'long-enough-password' })
      .expect(200);
    expect(login.body.user).toMatchObject({
      email: 'farmer@example.com',
      name: 'Test User',
    });
    expect(login.body.user).not.toHaveProperty('passwordHash');

    const me = await http
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${login.body.accessToken}`)
      .expect(200);
    expect(me.body.email).toBe('farmer@example.com');
  });

  it('rejects duplicate email, wrong password and invalid input', async () => {
    await register('a@example.com');
    await http
      .post('/api/v1/auth/register')
      .send({
        email: 'a@example.com',
        password: 'long-enough-password',
        name: 'X',
      })
      .expect(409);
    await http
      .post('/api/v1/auth/login')
      .send({ email: 'a@example.com', password: 'wrong-password' })
      .expect(401);
    await http
      .post('/api/v1/auth/login')
      .send({ email: 'nobody@example.com', password: 'whatever' })
      .expect(401);
    await http
      .post('/api/v1/auth/register')
      .send({ email: 'not-an-email', password: 'short', name: '' })
      .expect(400);
  });

  it('requires a token for protected routes', async () => {
    await http.get('/api/v1/farms').expect(401);
    await http
      .get('/api/v1/farms')
      .set('Authorization', 'Bearer not-a-jwt')
      .expect(401);
  });

  it('creates and lists farms with owner role', async () => {
    const token = await register('owner@example.com');
    const created = await http
      .post('/api/v1/farms')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Test Farm 100 sows',
        countryCode: 'DK',
        sowCapacity: 100,
        boarCount: 3,
      })
      .expect(201);
    expect(created.body).toMatchObject({
      name: 'Test Farm 100 sows',
      currency: 'EUR',
      role: 'owner',
      farmType: 'sow_to_weaner',
    });
    expect(typeof created.body.id).toBe('string');

    const list = await http
      .get('/api/v1/farms')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(list.body).toHaveLength(1);

    await http
      .get(`/api/v1/farms/${created.body.id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
  });

  it('isolates farms between users (tenant isolation)', async () => {
    const ownerToken = await register('owner@example.com');
    const otherToken = await register('other@example.com');
    const farm = await http
      .post('/api/v1/farms')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Private farm' })
      .expect(201);

    await http
      .get(`/api/v1/farms/${farm.body.id}`)
      .set('Authorization', `Bearer ${otherToken}`)
      .expect(404);
    const otherList = await http
      .get('/api/v1/farms')
      .set('Authorization', `Bearer ${otherToken}`)
      .expect(200);
    expect(otherList.body).toEqual([]);
    await http
      .get('/api/v1/farms/not-a-number')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(404);
  });

  it('validates farm input', async () => {
    const token = await register('owner@example.com');
    await http
      .post('/api/v1/farms')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Bad', currency: 'euro', countryCode: 'Denmark' })
      .expect(400);
  });
});
