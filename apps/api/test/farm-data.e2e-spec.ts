import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import {
  auth,
  createFarm,
  createTestApp,
  registerUser,
  resetDb,
} from './helpers.js';

describe('farm data: production, expenses, sales (e2e)', () => {
  let app: NestFastifyApplication;
  let http: ReturnType<typeof request>;
  let token: string;
  let farmId: string;

  beforeAll(async () => {
    app = await createTestApp();
    http = request(app.getHttpServer());
  });

  beforeEach(async () => {
    await resetDb(app);
    token = (await registerUser(app, 'owner@example.com')).token;
    farmId = await createFarm(app, token);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('weekly production', () => {
    const week1 = {
      farrowings: 4,
      inseminations: 5,
      pregnantSows: 80,
      pigletsBorn: 48,
      deadPiglets0To8: 5,
      pigletsWeaned: 43,
      pigletsSold: 40,
    };

    it('upserts by ISO week and computes the week start', async () => {
      const res = await http
        .put(`/api/v1/farms/${farmId}/production/weekly/2025/1`)
        .set(auth(token))
        .send(week1)
        .expect(200);
      expect(res.body).toMatchObject({
        isoYear: 2025,
        isoWeek: 1,
        weekStart: '2024-12-30',
        pigletsBorn: 48,
        sowInventory: null,
        deadSows: 0,
      });

      // second PUT replaces the same row (idempotent)
      await http
        .put(`/api/v1/farms/${farmId}/production/weekly/2025/1`)
        .set(auth(token))
        .send({ ...week1, pigletsBorn: 50 })
        .expect(200);
      const list = await http
        .get(`/api/v1/farms/${farmId}/production/weekly?year=2025`)
        .set(auth(token))
        .expect(200);
      expect(list.body).toHaveLength(1);
      expect(list.body[0].pigletsBorn).toBe(50);
    });

    it('rejects week 53 in a 52-week year and negative counts', async () => {
      await http
        .put(`/api/v1/farms/${farmId}/production/weekly/2025/53`)
        .set(auth(token))
        .send(week1)
        .expect(400);
      await http
        .put(`/api/v1/farms/${farmId}/production/weekly/2026/53`)
        .set(auth(token))
        .send(week1)
        .expect(200);
      await http
        .put(`/api/v1/farms/${farmId}/production/weekly/2025/2`)
        .set(auth(token))
        .send({ pigletsBorn: -1 })
        .expect(400);
    });

    it('deletes a week', async () => {
      await http
        .put(`/api/v1/farms/${farmId}/production/weekly/2025/1`)
        .set(auth(token))
        .send(week1)
        .expect(200);
      await http
        .delete(`/api/v1/farms/${farmId}/production/weekly/2025/1`)
        .set(auth(token))
        .expect(204);
      await http
        .delete(`/api/v1/farms/${farmId}/production/weekly/2025/1`)
        .set(auth(token))
        .expect(404);
    });
  });

  describe('expenses', () => {
    it('lists categories and creates an expense in farm currency', async () => {
      const cats = await http
        .get('/api/v1/expense-categories')
        .set(auth(token))
        .expect(200);
      expect(cats.body.map((c: { code: string }) => c.code)).toContain('feed');

      const res = await http
        .post(`/api/v1/farms/${farmId}/expenses`)
        .set(auth(token))
        .send({
          categoryCode: 'feed',
          periodStart: '2025-01-01',
          periodEnd: '2025-01-31',
          amount: '5661.00',
        })
        .expect(201);
      expect(res.body).toMatchObject({
        categoryCode: 'feed',
        amount: '5661.00',
        currency: 'EUR',
        periodEnd: '2025-01-31',
      });
    });

    it('filters, updates and deletes', async () => {
      const mk = (categoryCode: string, periodStart: string, amount: number) =>
        http
          .post(`/api/v1/farms/${farmId}/expenses`)
          .set(auth(token))
          .send({ categoryCode, periodStart, amount })
          .expect(201);
      const jan = await mk('feed', '2025-01-01', 5661);
      await mk('labour', '2025-01-01', 1800);
      await mk('feed', '2025-02-01', 5549);

      const feed = await http
        .get(`/api/v1/farms/${farmId}/expenses?category=feed`)
        .set(auth(token))
        .expect(200);
      expect(feed.body).toHaveLength(2);
      const january = await http
        .get(`/api/v1/farms/${farmId}/expenses?from=2025-01-01&to=2025-01-31`)
        .set(auth(token))
        .expect(200);
      expect(january.body).toHaveLength(2);

      const upd = await http
        .patch(`/api/v1/farms/${farmId}/expenses/${jan.body.id}`)
        .set(auth(token))
        .send({ amount: '5660.50' })
        .expect(200);
      expect(upd.body.amount).toBe('5660.50');
      await http
        .delete(`/api/v1/farms/${farmId}/expenses/${jan.body.id}`)
        .set(auth(token))
        .expect(204);
      await http
        .delete(`/api/v1/farms/${farmId}/expenses/${jan.body.id}`)
        .set(auth(token))
        .expect(404);
    });

    it('rejects unknown category, bad money and reversed period', async () => {
      const post = (body: object) =>
        http
          .post(`/api/v1/farms/${farmId}/expenses`)
          .set(auth(token))
          .send(body);
      await post({
        categoryCode: 'unicorns',
        periodStart: '2025-01-01',
        amount: 1,
      }).expect(400);
      await post({
        categoryCode: 'feed',
        periodStart: '2025-01-01',
        amount: '12.345',
      }).expect(400);
      await post({
        categoryCode: 'feed',
        periodStart: '2025-02-01',
        periodEnd: '2025-01-01',
        amount: 1,
      }).expect(400);
    });
  });

  describe('sales', () => {
    it('creates a piglet sale and warns when quantity × price ≠ total', async () => {
      const ok = await http
        .post(`/api/v1/farms/${farmId}/sales`)
        .set(auth(token))
        .send({
          category: 'piglet',
          saleDate: '2025-01-03',
          quantity: 40,
          pricePerHead: '55.50',
          totalAmount: '2220.00',
        })
        .expect(201);
      expect(ok.body).toMatchObject({
        totalAmount: '2220.00',
        currency: 'EUR',
        warnings: [],
      });

      const off = await http
        .post(`/api/v1/farms/${farmId}/sales`)
        .set(auth(token))
        .send({
          category: 'piglet',
          saleDate: '2025-01-10',
          quantity: 40,
          pricePerHead: '55.50',
          totalAmount: '2200.00',
        })
        .expect(201);
      expect(off.body.totalAmount).toBe('2200.00'); // source value kept
      expect(off.body.warnings).toHaveLength(1);

      const list = await http
        .get(
          `/api/v1/farms/${farmId}/sales?category=piglet&from=2025-01-01&to=2025-01-05`,
        )
        .set(auth(token))
        .expect(200);
      expect(list.body).toHaveLength(1);
    });

    it('requires a date and non-negative amounts', async () => {
      const post = (body: object) =>
        http.post(`/api/v1/farms/${farmId}/sales`).set(auth(token)).send(body);
      await post({ category: 'sow', quantity: 1, totalAmount: 100 }).expect(
        400,
      );
      await post({
        category: 'sow',
        saleDate: '2025-01-01',
        quantity: 1,
        totalAmount: -5,
      }).expect(400);
    });
  });

  describe('access control', () => {
    it('hides another farm data and blocks writes by viewers', async () => {
      const other = await registerUser(app, 'other@example.com');
      await http
        .get(`/api/v1/farms/${farmId}/expenses`)
        .set(auth(other.token))
        .expect(404);
      await http
        .post(`/api/v1/farms/${farmId}/sales`)
        .set(auth(other.token))
        .send({
          category: 'sow',
          saleDate: '2025-01-01',
          quantity: 1,
          totalAmount: 1,
        })
        .expect(404);

      // grant viewer role directly (membership API comes later)
      await app
        .get(PrismaService)
        .userFarmAccess.create({
          data: {
            farmId: BigInt(farmId),
            userId: BigInt(other.id),
            role: 'viewer',
          },
        });
      await http
        .get(`/api/v1/farms/${farmId}/expenses`)
        .set(auth(other.token))
        .expect(200);
      await http
        .post(`/api/v1/farms/${farmId}/expenses`)
        .set(auth(other.token))
        .send({ categoryCode: 'feed', periodStart: '2025-01-01', amount: 1 })
        .expect(403);
      await http
        .put(`/api/v1/farms/${farmId}/production/weekly/2025/1`)
        .set(auth(other.token))
        .send({})
        .expect(403);
    });

    it('cannot touch a record of another farm through its own farm id', async () => {
      const exp = await http
        .post(`/api/v1/farms/${farmId}/expenses`)
        .set(auth(token))
        .send({ categoryCode: 'feed', periodStart: '2025-01-01', amount: 1 })
        .expect(201);
      const other = await registerUser(app, 'other@example.com');
      const otherFarm = await createFarm(app, other.token, 'Other farm');
      await http
        .delete(`/api/v1/farms/${otherFarm}/expenses/${exp.body.id}`)
        .set(auth(other.token))
        .expect(404);
      await http
        .patch(`/api/v1/farms/${otherFarm}/expenses/${exp.body.id}`)
        .set(auth(other.token))
        .send({ amount: 0 })
        .expect(404);
    });
  });
});
