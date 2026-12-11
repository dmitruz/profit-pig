import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test, type TestingModuleBuilder } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { setupApp } from '../src/setup-app.js';

try {
  process.loadEnvFile();
} catch {
  // CI provides env vars
}

// Safety: e2e tests TRUNCATE tables, so they only run against a database whose name ends in _test.
const dbName = new URL(
  process.env['DATABASE_URL'] ?? 'postgresql://x/none',
).pathname.slice(1);
if (!dbName.endsWith('_test')) {
  throw new Error(
    `Refusing to run e2e tests against database "${dbName}" (name must end with _test)`,
  );
}

export async function createTestApp(
  customize: (builder: TestingModuleBuilder) => TestingModuleBuilder = (b) => b,
): Promise<NestFastifyApplication> {
  const moduleRef = await customize(
    Test.createTestingModule({ imports: [AppModule] }),
  ).compile();
  const app = await setupApp(
    moduleRef.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter(),
    ),
  );
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  return app;
}

export async function resetDb(app: NestFastifyApplication): Promise<void> {
  await app
    .get(PrismaService)
    .$executeRawUnsafe(
      'TRUNCATE users, farms, farm_invitations, user_farm_access, imports, weekly_production, expenses, sales RESTART IDENTITY CASCADE',
    );
}

export async function registerUser(
  app: NestFastifyApplication,
  email: string,
): Promise<{ token: string; id: string }> {
  const res = await request(app.getHttpServer())
    .post('/api/v1/auth/register')
    .send({ email, password: 'long-enough-password', name: 'Test User' })
    .expect(201);
  return { token: res.body.accessToken, id: res.body.user.id };
}

export async function createFarm(
  app: NestFastifyApplication,
  token: string,
  name = 'Test farm',
): Promise<string> {
  const res = await request(app.getHttpServer())
    .post('/api/v1/farms')
    .set('Authorization', `Bearer ${token}`)
    .send({ name, countryCode: 'DK', sowCapacity: 100 })
    .expect(201);
  return res.body.id;
}

export const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
