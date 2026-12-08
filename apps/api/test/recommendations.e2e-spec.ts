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

type Rec = {
  code: string;
  priority: string;
  potential: Record<string, unknown>;
  benchmark_range: string[] | null;
  benchmark_status: string | null;
};
type Kpi = { code: string; benchmark_range: string[] | null };

const E2E_SOURCE = 'e2e test source';

describe('Benchmarks and recommendations (e2e)', () => {
  let app: NestFastifyApplication;
  let http: ReturnType<typeof request>;
  let prisma: PrismaService;
  let token: string;
  let farmId: string;
  const YEAR = 'from=2024-12-30&to=2025-12-28';

  beforeAll(async () => {
    app = await createTestApp();
    http = request(app.getHttpServer());
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    await resetDb(app);
    await prisma.benchmark.deleteMany({ where: { sourceName: E2E_SOURCE } });
    token = (await registerUser(app, 'owner@example.com')).token;
    farmId = await createFarm(app, token); // DK, sowCapacity 100
  });

  afterAll(async () => {
    await prisma.benchmark.deleteMany({ where: { sourceName: E2E_SOURCE } });
    await app.close();
  });

  const put2025 = async () => {
    // 2025 annual totals (Kpi_definition.md §4) in one week
    await http
      .put(`/api/v1/farms/${farmId}/production/weekly/2025/1`)
      .set(auth(token))
      .send({
        farrowings: 238,
        inseminations: 260,
        pigletsBorn: 3635,
        deadPiglets0To8: 689,
        pigletsWeaned: 2977,
        deadWeaners9To35: 313,
        pigletsSold: 2678,
        deadSows: 6,
        culledSowsSold: 13,
      })
      .expect(200);
  };

  it('lists the seeded provisional ranges', async () => {
    const res = await http
      .get('/api/v1/benchmarks')
      .set(auth(token))
      .expect(200);
    const psy = res.body.find((b: { kpiCode: string }) => b.kpiCode === 'psy');
    expect(psy).toMatchObject({
      countryCode: null,
      lowerBound: '26',
      upperBound: '30',
      validationStatus: 'provisional',
    });
    expect(res.body).toHaveLength(8);
    await http.get('/api/v1/benchmarks').expect(401);
    await http
      .get('/api/v1/benchmarks?countryCode=dk')
      .set(auth(token))
      .expect(400);
  });

  it('recommends on the 2025 case: mortality above range, data quality items', async () => {
    await put2025();
    const res = await http
      .get(`/api/v1/farms/${farmId}/recommendations?${YEAR}`)
      .set(auth(token))
      .expect(200);
    const recs: Rec[] = res.body.recommendations;
    const codes = recs.map((r) => r.code);
    const pre = recs.find(
      (r) => r.code === 'pre_weaning_mortality_pct.above_range',
    );
    expect(pre).toMatchObject({
      priority: 'high',
      benchmark_range: ['10', '14'],
      benchmark_status: 'provisional',
      potential: { gap_pct: '35.36', additional_piglets_weaned: 180 },
    });
    expect(codes).toContain('weaner_mortality_pct.above_range');
    expect(codes).toContain('data_quality.pre_weaning_balance');
    expect(codes).toContain('data_quality.sow_inventory_estimate');
    expect(codes).not.toContain('psy.below_range');
    expect(recs[0]!.priority).toBe('high');
    expect(res.body.benchmarks).toHaveLength(8);
  });

  it('prefers a country-specific verified range over the generic provisional one', async () => {
    await put2025();
    await prisma.benchmark.create({
      data: {
        countryCode: 'DK',
        kpiCode: 'pre_weaning_mortality_pct',
        lowerBound: '12',
        upperBound: '20',
        unit: '%',
        sourceName: E2E_SOURCE,
        sourceUrl: 'https://example.org/dk-benchmarks',
        referenceYear: 2025,
        validationStatus: 'verified',
      },
    });
    const kpis = await http
      .get(`/api/v1/farms/${farmId}/kpis?${YEAR}`)
      .set(auth(token))
      .expect(200);
    const k = kpis.body.kpis.find(
      (x: Kpi) => x.code === 'pre_weaning_mortality_pct',
    );
    expect(k.benchmark_range).toEqual(['12', '20']);

    const res = await http
      .get(`/api/v1/farms/${farmId}/recommendations?${YEAR}`)
      .set(auth(token))
      .expect(200);
    const codes = res.body.recommendations.map((r: Rec) => r.code);
    expect(codes).not.toContain('pre_weaning_mortality_pct.above_range'); // 18.95 within 12-20

    // A farm in another country keeps the generic range.
    const seFarm = await http
      .post('/api/v1/farms')
      .set(auth(token))
      .send({ name: 'SE farm', countryCode: 'SE', sowCapacity: 100 })
      .expect(201);
    const se = await http
      .get(`/api/v1/farms/${seFarm.body.id}/kpis?${YEAR}`)
      .set(auth(token))
      .expect(200);
    expect(
      se.body.kpis.find((x: Kpi) => x.code === 'pre_weaning_mortality_pct')
        .benchmark_range,
    ).toEqual(['10', '14']);
  });

  it('flags a negative operating margin', async () => {
    await put2025();
    await http
      .post(`/api/v1/farms/${farmId}/expenses`)
      .set(auth(token))
      .send({
        categoryCode: 'feed',
        periodStart: '2025-01-01',
        amount: '150000.00',
      })
      .expect(201);
    await http
      .post(`/api/v1/farms/${farmId}/sales`)
      .set(auth(token))
      .send({
        category: 'piglet',
        periodStart: '2025-01-01',
        quantity: 2678,
        totalAmount: '133900.00',
      })
      .expect(201);
    const res = await http
      .get(`/api/v1/farms/${farmId}/recommendations?${YEAR}`)
      .set(auth(token))
      .expect(200);
    const neg = res.body.recommendations.find(
      (r: Rec) => r.code === 'operating_margin_pct.negative',
    );
    expect(neg).toMatchObject({
      priority: 'high',
      potential: { avg_piglet_price: '50.00', price_gap_per_piglet: '6.01' },
    });
  });

  it('hides other farms (404)', async () => {
    const other = (await registerUser(app, 'other@example.com')).token;
    await http
      .get(`/api/v1/farms/${farmId}/recommendations?${YEAR}`)
      .set(auth(other))
      .expect(404);
  });
});
