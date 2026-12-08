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

describe('saved scenarios (e2e)', () => {
  let app: NestFastifyApplication;
  let http: ReturnType<typeof request>;
  let owner: { token: string; id: string };
  let farmId: string;
  const feedUp10 = {
    name: 'Feed +10%',
    from: '2025-01-01',
    to: '2025-12-31',
    scenario: { type: 'feed_price_change', changePct: '10' },
  };

  beforeAll(async () => {
    app = await createTestApp();
    http = request(app.getHttpServer());
  });

  beforeEach(async () => {
    await resetDb(app);
    owner = await registerUser(app, 'owner@example.com');
    farmId = await createFarm(app, owner.token);
    await http
      .post(`/api/v1/farms/${farmId}/expenses`)
      .set(auth(owner.token))
      .send({
        categoryCode: 'feed',
        periodStart: '2025-01-01',
        amount: '75616',
      })
      .expect(201);
    await http
      .post(`/api/v1/farms/${farmId}/expenses`)
      .set(auth(owner.token))
      .send({
        categoryCode: 'labour',
        periodStart: '2025-01-01',
        amount: '22350',
      })
      .expect(201);
    await http
      .post(`/api/v1/farms/${farmId}/sales`)
      .set(auth(owner.token))
      .send({
        category: 'piglet',
        saleDate: '2025-06-01',
        quantity: 2678,
        totalAmount: '150000',
      })
      .expect(201);
  });

  afterAll(async () => {
    await app.close();
  });

  const join = async (
    email: string,
    role: 'manager' | 'analyst' | 'viewer',
  ) => {
    const u = await registerUser(app, email);
    await app
      .get(PrismaService)
      .userFarmAccess.create({
        data: { farmId: BigInt(farmId), userId: BigInt(u.id), role },
      });
    return u;
  };

  it('saves a scenario with its baseline and keeps the result when data changes later', async () => {
    const created = await http
      .post(`/api/v1/farms/${farmId}/scenarios`)
      .set(auth(owner.token))
      .send(feedUp10)
      .expect(201);
    expect(created.body).toMatchObject({
      name: 'Feed +10%',
      period: { from: '2025-01-01', to: '2025-12-31' },
      scenario: { type: 'feed_price_change', changePct: '10' },
      result: {
        baseline_operating_surplus: '52034.00',
        scenario_operating_surplus: '44472.40',
        delta: '-7561.60',
      },
      baselineInputs: {
        feed_cost: '75616.00',
        piglet_sales_revenue: '150000.00',
      },
    });
    expect(created.body.formulaVersion).toBeTruthy();

    // later data change does not alter the saved snapshot
    await http
      .post(`/api/v1/farms/${farmId}/expenses`)
      .set(auth(owner.token))
      .send({ categoryCode: 'feed', periodStart: '2025-02-01', amount: '1000' })
      .expect(201);
    const again = await http
      .get(`/api/v1/farms/${farmId}/scenarios/${created.body.id}`)
      .set(auth(owner.token))
      .expect(200);
    expect(again.body.result.delta).toBe('-7561.60');

    const list = await http
      .get(`/api/v1/farms/${farmId}/scenarios`)
      .set(auth(owner.token))
      .expect(200);
    expect(list.body).toHaveLength(1);
    expect(list.body[0]).not.toHaveProperty('baselineInputs');
  });

  it('lets analysts save, blocks viewers, and limits deletion', async () => {
    const analyst = await join('analyst@example.com', 'analyst');
    const viewer = await join('viewer@example.com', 'viewer');
    const manager = await join('manager@example.com', 'manager');

    const mine = await http
      .post(`/api/v1/farms/${farmId}/scenarios`)
      .set(auth(analyst.token))
      .send(feedUp10)
      .expect(201);
    await http
      .post(`/api/v1/farms/${farmId}/scenarios`)
      .set(auth(viewer.token))
      .send(feedUp10)
      .expect(403);
    await http
      .get(`/api/v1/farms/${farmId}/scenarios`)
      .set(auth(viewer.token))
      .expect(200);

    const ownerScenario = await http
      .post(`/api/v1/farms/${farmId}/scenarios`)
      .set(auth(owner.token))
      .send({ ...feedUp10, name: 'Owner' })
      .expect(201);
    await http
      .delete(`/api/v1/farms/${farmId}/scenarios/${ownerScenario.body.id}`)
      .set(auth(analyst.token))
      .expect(403);
    await http
      .delete(`/api/v1/farms/${farmId}/scenarios/${mine.body.id}`)
      .set(auth(analyst.token))
      .expect(204);
    await http
      .delete(`/api/v1/farms/${farmId}/scenarios/${ownerScenario.body.id}`)
      .set(auth(manager.token))
      .expect(204);
    await http
      .get(`/api/v1/farms/${farmId}/scenarios/${mine.body.id}`)
      .set(auth(owner.token))
      .expect(404);
  });

  it('validates input and does not save when the calculation is impossible', async () => {
    await http
      .post(`/api/v1/farms/${farmId}/scenarios`)
      .set(auth(owner.token))
      .send({ ...feedUp10, name: '' })
      .expect(400);
    await http
      .post(`/api/v1/farms/${farmId}/scenarios`)
      .set(auth(owner.token))
      .send({ ...feedUp10, from: '2030-01-01', to: '2030-12-31' }) // no data → no baseline
      .expect(422);
    expect(
      (
        await http
          .get(`/api/v1/farms/${farmId}/scenarios`)
          .set(auth(owner.token))
          .expect(200)
      ).body,
    ).toEqual([]);
  });
});
