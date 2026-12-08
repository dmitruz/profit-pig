import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import request from 'supertest';
import {
  auth,
  createFarm,
  createTestApp,
  registerUser,
  resetDb,
} from './helpers.js';

type Kpi = { code: string; value: string | null; data_quality_status: string };
const byCode = (kpis: Kpi[]) =>
  Object.fromEntries(kpis.map((k) => [k.code, k]));

describe('feed and semen usage (e2e)', () => {
  let app: NestFastifyApplication;
  let http: ReturnType<typeof request>;
  let token: string;
  let farmId: string;
  const YEAR = 'from=2024-12-30&to=2025-12-31';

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

  const feed = (body: object) =>
    http.post(`/api/v1/farms/${farmId}/feed-usage`).set(auth(token)).send(body);
  const semen = (body: object) =>
    http
      .post(`/api/v1/farms/${farmId}/semen-usage`)
      .set(auth(token))
      .send(body);

  it('feed CRUD with precision and validation', async () => {
    const created = await feed({
      periodStart: '2025-01-01',
      periodEnd: '2025-01-31',
      animalGroup: 'sows',
      feedType: 'Lactation feed',
      quantityKg: '12500.250',
      totalCost: '3125.06',
    }).expect(201);
    expect(created.body).toMatchObject({
      quantityKg: '12500.250',
      totalCost: '3125.06',
      currency: 'EUR',
      animalGroup: 'sows',
    });

    await feed({
      periodStart: '2025-02-01',
      periodEnd: '2025-01-01',
      feedType: 'x',
      quantityKg: 1,
    }).expect(400);
    await feed({
      periodStart: '2025-01-01',
      periodEnd: '2025-01-31',
      feedType: 'x',
      quantityKg: '-5',
    }).expect(400);
    await feed({
      periodStart: '2025-01-01',
      periodEnd: '2025-01-31',
      feedType: 'x',
      quantityKg: '1.2345',
    }).expect(400);

    const upd = await http
      .patch(`/api/v1/farms/${farmId}/feed-usage/${created.body.id}`)
      .set(auth(token))
      .send({ quantityKg: 12000 })
      .expect(200);
    expect(upd.body.quantityKg).toBe('12000.000');
    const list = await http
      .get(`/api/v1/farms/${farmId}/feed-usage?feedType=Lactation%20feed`)
      .set(auth(token))
      .expect(200);
    expect(list.body).toHaveLength(1);
    await http
      .delete(`/api/v1/farms/${farmId}/feed-usage/${created.body.id}`)
      .set(auth(token))
      .expect(204);
    await http
      .delete(`/api/v1/farms/${farmId}/feed-usage/${created.body.id}`)
      .set(auth(token))
      .expect(404);
  });

  it('semen CRUD: Monday week start, wasted doses and price warnings', async () => {
    await semen({
      weekStart: '2025-01-01',
      dosesOrdered: 10,
      dosesUsed: 8,
    }).expect(400); // Wednesday
    const s = await semen({
      weekStart: '2024-12-30',
      supplier: 'Danbred',
      dosesOrdered: 10,
      dosesUsed: 8,
      pricePerDose: '14.00',
      totalAmount: '150.00',
    }).expect(201);
    expect(s.body).toMatchObject({ dosesWasted: 2, currency: 'EUR' });
    expect(s.body.warnings).toHaveLength(1); // 10 × 14 = 140 ≠ 150
    const list = await http
      .get(`/api/v1/farms/${farmId}/semen-usage?from=2024-12-01`)
      .set(auth(token))
      .expect(200);
    expect(list.body).toHaveLength(1);
  });

  it('feeds the KPIs: allocated feed per piglet, feed cost per kg, semen KPIs', async () => {
    await http
      .put(`/api/v1/farms/${farmId}/production/weekly/2025/1`)
      .set(auth(token))
      .send({ farrowings: 238, pigletsBorn: 3635, pigletsSold: 2678 })
      .expect(200);
    await feed({
      periodStart: '2025-01-01',
      periodEnd: '2025-06-30',
      feedType: 'Mixed',
      quantityKg: '150000',
      totalCost: '37500',
    }).expect(201);
    await feed({
      periodStart: '2025-07-01',
      periodEnd: '2025-12-31',
      feedType: 'Mixed',
      quantityKg: '143094',
    }).expect(201); // no cost
    await semen({
      weekStart: '2024-12-30',
      dosesOrdered: 300,
      dosesUsed: 270,
      totalAmount: '4250.00',
    }).expect(201);

    const kpis = await http
      .get(`/api/v1/farms/${farmId}/kpis?${YEAR}`)
      .set(auth(token))
      .expect(200);
    const k = byCode(kpis.body.kpis);
    expect(kpis.body.inputs.total_feed_kg).toBe('293094.000');
    expect(k['feed_kg_per_piglet_sold'].value).toBe('109.45');
    expect(k['semen_wastage_pct'].value).toBe('10.00');
    expect(k['semen_cost_per_farrowing'].value).toBe('17.86');

    await http
      .post(`/api/v1/farms/${farmId}/expenses`)
      .set(auth(token))
      .send({
        categoryCode: 'feed',
        periodStart: '2025-01-01',
        amount: '75616',
      })
      .expect(201);
    const eco = await http
      .get(`/api/v1/farms/${farmId}/economics?${YEAR}`)
      .set(auth(token))
      .expect(200);
    // only the costed feed row: 37 500 / 150 000 kg
    expect(eco.body.inputs).toMatchObject({
      feed_kg: '150000.000',
      feed_usage_cost: '37500.00',
      feed_cost: '75616.00',
    });
    expect(byCode(eco.body.kpis)['feed_cost_per_kg'].value).toBe('0.2500');
  });

  it('without feed or semen records the related KPIs stay missing', async () => {
    await http
      .put(`/api/v1/farms/${farmId}/production/weekly/2025/1`)
      .set(auth(token))
      .send({ pigletsSold: 10 })
      .expect(200);
    const kpis = await http
      .get(`/api/v1/farms/${farmId}/kpis?${YEAR}`)
      .set(auth(token))
      .expect(200);
    expect(kpis.body.inputs).toMatchObject({
      total_feed_kg: null,
      semen: null,
    });
    expect(
      byCode(kpis.body.kpis)['feed_kg_per_piglet_sold'].data_quality_status,
    ).toBe('missing_input');
    expect(byCode(kpis.body.kpis)['semen_wastage_pct']).toBeUndefined();
  });
});
