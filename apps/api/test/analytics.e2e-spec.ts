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

describe('KPIs, economics and simulations via the intelligence worker (e2e)', () => {
  let app: NestFastifyApplication;
  let http: ReturnType<typeof request>;
  let token: string;
  let farmId: string;
  const YEAR = 'from=2024-12-30&to=2025-12-28';

  beforeAll(async () => {
    app = await createTestApp();
    http = request(app.getHttpServer());
  });

  beforeEach(async () => {
    await resetDb(app);
    token = (await registerUser(app, 'owner@example.com')).token;
    farmId = await createFarm(app, token); // sowCapacity 100
  });

  afterAll(async () => {
    await app.close();
  });

  it('returns missing (null) KPIs when nothing is recorded', async () => {
    const res = await http
      .get(`/api/v1/farms/${farmId}/kpis?${YEAR}`)
      .set(auth(token))
      .expect(200);
    expect(res.body.inputs.weeks_recorded).toBe(0);
    expect(byCode(res.body.kpis)['born_per_farrowing']).toMatchObject({
      value: null,
      data_quality_status: 'missing_input',
    });
  });

  it('reproduces the 2025 reference KPIs from stored production data', async () => {
    // 2025 annual totals (Kpi_definition.md §4) split over two weeks
    const put = (week: number, body: object) =>
      http
        .put(`/api/v1/farms/${farmId}/production/weekly/2025/${week}`)
        .set(auth(token))
        .send(body)
        .expect(200);
    await put(1, {
      farrowings: 200,
      inseminations: 200,
      pigletsBorn: 3000,
      deadPiglets0To8: 600,
      pigletsWeaned: 2500,
      deadWeaners9To35: 300,
      pigletsSold: 2000,
      deadSows: 5,
      culledSowsSold: 10,
    });
    await put(2, {
      farrowings: 38,
      inseminations: 60,
      pigletsBorn: 635,
      deadPiglets0To8: 89,
      pigletsWeaned: 477,
      deadWeaners9To35: 13,
      pigletsSold: 678,
      deadSows: 1,
      culledSowsSold: 3,
    });

    const res = await http
      .get(`/api/v1/farms/${farmId}/kpis?${YEAR}`)
      .set(auth(token))
      .expect(200);
    const k = byCode(res.body.kpis);
    expect(k['born_per_farrowing'].value).toBe('15.27');
    expect(k['weaned_per_farrowing'].value).toBe('12.51');
    expect(k['pre_weaning_mortality_pct'].value).toBe('18.95');
    expect(k['psy']).toMatchObject({
      value: '26.78',
      data_quality_status: 'provisional',
    }); // capacity used as estimate
    expect(k['farrowings_to_inseminations_pct'].value).toBe('91.54');
    expect(res.body.inputs).toMatchObject({
      average_sow_inventory: '100.00',
      sow_inventory_is_estimate: true,
      weeks_recorded: 2,
    });
    expect(res.body.issues.map((i: { code: string }) => i.code).sort()).toEqual(
      ['pre_weaning_balance', 'weaner_balance'],
    );
    expect(res.body.formulaVersion).toBeTruthy();
  });

  it('uses recorded sow inventory when available (not provisional)', async () => {
    await http
      .put(`/api/v1/farms/${farmId}/production/weekly/2025/1`)
      .set(auth(token))
      .send({ pigletsSold: 50, sowInventory: 98 })
      .expect(200);
    await http
      .put(`/api/v1/farms/${farmId}/production/weekly/2025/2`)
      .set(auth(token))
      .send({ pigletsSold: 50, sowInventory: 102 })
      .expect(200);
    const res = await http
      .get(`/api/v1/farms/${farmId}/kpis?${YEAR}`)
      .set(auth(token))
      .expect(200);
    expect(res.body.inputs).toMatchObject({
      average_sow_inventory: '100.00',
      sow_inventory_is_estimate: false,
    });
    expect(byCode(res.body.kpis)['psy']).toMatchObject({
      value: '1.00',
      data_quality_status: 'ok',
    });
  });

  it('calculates economics and a feed-price simulation', async () => {
    const exp = (categoryCode: string, amount: string) =>
      http
        .post(`/api/v1/farms/${farmId}/expenses`)
        .set(auth(token))
        .send({ categoryCode, periodStart: '2025-01-01', amount })
        .expect(201);
    await exp('feed', '75616.00');
    await exp('labour', '22350.00');
    const sale = (category: string, quantity: number, totalAmount: string) =>
      http
        .post(`/api/v1/farms/${farmId}/sales`)
        .set(auth(token))
        .send({ category, saleDate: '2025-06-01', quantity, totalAmount })
        .expect(201);
    await sale('piglet', 2678, '150000.00');
    await sale('sow', 13, '5000.00');

    const eco = await http
      .get(`/api/v1/farms/${farmId}/economics?${YEAR}`)
      .set(auth(token))
      .expect(200);
    const k = byCode(eco.body.kpis);
    expect(k['total_revenue'].value).toBe('155000.00');
    expect(k['total_expenses'].value).toBe('97966.00');
    expect(k['operating_surplus'].value).toBe('57034.00');
    expect(k['allocated_cost_per_piglet_sold'].value).toBe('36.58');
    expect(eco.body.inputs).toMatchObject({
      other_revenue: '0.00',
      piglets_sold: 2678,
      feed_cost: '75616.00',
    });

    const sim = await http
      .post(`/api/v1/farms/${farmId}/simulations`)
      .set(auth(token))
      .send({
        from: '2024-12-30',
        to: '2025-12-28',
        scenario: { type: 'feed_price_change', changePct: '10' },
      })
      .expect(200);
    expect(sim.body.scenario).toMatchObject({
      scenario_operating_surplus: '49472.40',
      delta: '-7561.60',
    });
  });

  it('reports unknown revenue as missing and rejects simulations without a baseline', async () => {
    await http
      .post(`/api/v1/farms/${farmId}/expenses`)
      .set(auth(token))
      .send({ categoryCode: 'feed', periodStart: '2025-01-01', amount: '100' })
      .expect(201);
    const eco = await http
      .get(`/api/v1/farms/${farmId}/economics?${YEAR}`)
      .set(auth(token))
      .expect(200);
    expect(byCode(eco.body.kpis)['total_revenue'].data_quality_status).toBe(
      'missing_input',
    );
    await http
      .post(`/api/v1/farms/${farmId}/simulations`)
      .set(auth(token))
      .send({
        from: '2025-01-01',
        to: '2025-12-31',
        scenario: { type: 'piglet_price_change', changePerPiglet: '2' },
      })
      .expect(422);
  });

  it('validates the period and enforces farm access', async () => {
    await http
      .get(`/api/v1/farms/${farmId}/kpis?from=2025-12-31&to=2025-01-01`)
      .set(auth(token))
      .expect(400);
    await http.get(`/api/v1/farms/${farmId}/kpis`).set(auth(token)).expect(400);
    const other = await registerUser(app, 'other@example.com');
    await http
      .get(`/api/v1/farms/${farmId}/economics?${YEAR}`)
      .set(auth(other.token))
      .expect(404);
  });
});
