import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import request from 'supertest';
import {
  auth,
  createFarm,
  createTestApp,
  registerUser,
  resetDb,
} from './helpers.js';

interface ForecastBody {
  status: string;
  model: string | null;
  weeks_of_history: number;
  weeks_needed: number;
  points: { week_start: string; p10: number; p50: number; p90: number }[];
  explanation: Record<string, unknown>;
  formulaVersion: string;
}

describe('Forecast via the intelligence worker (e2e)', () => {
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

  const putWeek = (week: number, born: number, weaned: number) =>
    http
      .put(`/api/v1/farms/${farmId}/production/weekly/2025/${week}`)
      .set(auth(token))
      .send({
        farrowings: 5,
        inseminations: 5,
        pigletsBorn: born,
        pigletsWeaned: weaned,
        pigletsSold: weaned,
      })
      .expect(200);

  it('says how many more weeks are needed when history is short', async () => {
    for (let w = 1; w <= 5; w++) await putWeek(w, 70, 56);
    const res = await http
      .get(`/api/v1/farms/${farmId}/forecast?target=piglets_weaned&horizon=8`)
      .set(auth(token))
      .expect(200);
    const body = res.body as ForecastBody;
    expect(body).toMatchObject({
      status: 'not_enough_data',
      weeks_of_history: 5,
      weeks_needed: 23,
    });
    expect(body.points).toEqual([]);
  });

  it('forecasts weaning from piglets born 3 weeks earlier', async () => {
    // weaned = 80% of born three weeks earlier
    const born = Array.from({ length: 40 }, (_, i) => 60 + ((i * 7) % 25));
    for (let w = 1; w <= 40; w++) {
      const weaned = w > 3 ? Math.round(born[w - 4]! * 0.8) : 50;
      await putWeek(w, born[w - 1]!, weaned);
    }
    const res = await http
      .get(`/api/v1/farms/${farmId}/forecast?target=piglets_weaned&horizon=4`)
      .set(auth(token))
      .expect(200);
    const body = res.body as ForecastBody;
    expect(body.status).toBe('ok');
    expect(body.model).toBe('biological');
    expect(body.explanation['lag_weeks']).toBe(3);
    expect(body.points).toHaveLength(4);
    expect(body.points[0]!.week_start).toBe('2025-10-06'); // week 41 of 2025
    expect(body.points[0]!.p50).toBeCloseTo(born[37]! * 0.8, 0);
    expect(body.formulaVersion).toBeTruthy();
  });

  it('rejects an unknown target', async () => {
    await http
      .get(`/api/v1/farms/${farmId}/forecast?target=revenue`)
      .set(auth(token))
      .expect(400);
  });
});
