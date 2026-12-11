import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import {
  auth,
  createFarm,
  createTestApp,
  registerUser,
  resetDb,
} from './helpers.js';

const FIXTURES = path.resolve(
  import.meta.dirname,
  '../../../workers/intelligence/tests/fixtures',
);
const PRODUCTION_XLSX = path.join(FIXTURES, '2025_sow_piglet_production.xlsx');
const EXPENSES_XLSX = path.join(FIXTURES, '2025_expenditures.xlsx');
const DEAD_PIGLETS_CSV = path.join(FIXTURES, '2025_dead_piglets_0_8.csv');

describe('Excel import: upload → preview → commit (e2e)', () => {
  let app: NestFastifyApplication;
  let http: ReturnType<typeof request>;
  let token: string;
  let farmId: string;

  beforeAll(async () => {
    process.env['UPLOAD_DIR'] = mkdtempSync(
      path.join(tmpdir(), 'profit-pig-uploads-'),
    );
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

  const upload = (query: string, file: string, t = token) =>
    http
      .post(`/api/v1/farms/${farmId}/imports?${query}`)
      .set(auth(t))
      .attach('file', file);

  it('imports the 2025 weekly production file and the KPIs follow', async () => {
    const up = await upload('kind=weekly_production', PRODUCTION_XLSX).expect(
      201,
    );
    expect(up.body).toMatchObject({
      status: 'validated',
      kind: 'weekly_production',
      fileName: '2025_sow_piglet_production.xlsx',
    });
    expect(up.body.summary).toMatchObject({ records: 52, errors: 0 });
    expect(up.body.summary.warnings).toBeGreaterThan(0); // known total mismatches in the source file
    expect(up.body.preview).toHaveLength(20);
    expect(up.body.preview[0]).toMatchObject({
      iso_year: 2025,
      iso_week: 1,
      week_start: '2024-12-30',
      piglets_born: 48,
    });

    // nothing is written before commit
    const before = await http
      .get(`/api/v1/farms/${farmId}/production/weekly`)
      .set(auth(token))
      .expect(200);
    expect(before.body).toEqual([]);

    const committed = await http
      .post(`/api/v1/farms/${farmId}/imports/${up.body.id}/commit`)
      .set(auth(token))
      .expect(200);
    expect(committed.body.status).toBe('committed');
    expect(committed.body.committedAt).toBeTruthy();

    const weeks = await http
      .get(`/api/v1/farms/${farmId}/production/weekly?year=2025`)
      .set(auth(token))
      .expect(200);
    expect(weeks.body).toHaveLength(52);
    expect(weeks.body[0]).toMatchObject({
      sourceImportId: up.body.id,
      closingWeanerInventory: 357,
    });

    const kpis = await http
      .get(`/api/v1/farms/${farmId}/kpis?from=2024-12-30&to=2025-12-28`)
      .set(auth(token))
      .expect(200);
    const born = kpis.body.kpis.find(
      (k: { code: string }) => k.code === 'born_per_farrowing',
    );
    expect(born.value).toBe('15.27'); // 3635 / 238
  });

  it('imports monthly expenses and refuses the same file twice', async () => {
    const up = await upload('kind=expenses&year=2025', EXPENSES_XLSX).expect(
      201,
    );
    expect(up.body).toMatchObject({
      status: 'validated',
      summary: { records: 130, errors: 0 },
    });
    const codes = up.body.issues.map((i: { code: string }) => i.code);
    expect(codes).toEqual(
      expect.arrayContaining([
        'expense_month_total',
        'unclassified_expense',
        'missing_category',
      ]),
    );

    await http
      .post(`/api/v1/farms/${farmId}/imports/${up.body.id}/commit`)
      .set(auth(token))
      .expect(200);
    await http
      .post(`/api/v1/farms/${farmId}/imports/${up.body.id}/commit`)
      .set(auth(token))
      .expect(409);
    await upload('kind=expenses&year=2025', EXPENSES_XLSX).expect(409);

    const eco = await http
      .get(`/api/v1/farms/${farmId}/economics?from=2025-01-01&to=2025-12-31`)
      .set(auth(token))
      .expect(200);
    const total = eco.body.kpis.find(
      (k: { code: string }) => k.code === 'total_expenses',
    );
    expect(total.value).toBe('128071.00');
    const jan = await http
      .get(
        `/api/v1/farms/${farmId}/expenses?from=2025-01-01&to=2025-01-31&category=feed`,
      )
      .set(auth(token))
      .expect(200);
    expect(jan.body).toEqual([
      expect.objectContaining({
        amount: '5661.00',
        periodEnd: '2025-01-31',
        sourceImportId: up.body.id,
      }),
    ]);
  });

  it('adds dead piglets from a CSV on top of the workbook data', async () => {
    const xlsx = await upload('kind=weekly_production', PRODUCTION_XLSX);
    await http
      .post(`/api/v1/farms/${farmId}/imports/${xlsx.body.id}/commit`)
      .set(auth(token))
      .expect(200);

    // The fixture has iso_week only: without a year the file cannot be committed.
    const noYear = await upload('kind=weekly_production', DEAD_PIGLETS_CSV);
    expect(noYear.status).toBe(201);
    expect(noYear.body).toMatchObject({ status: 'failed', fileType: 'csv' });
    expect(noYear.body.issues[0].code).toBe('missing_year');

    const up = await upload(
      'kind=weekly_production&year=2025',
      DEAD_PIGLETS_CSV,
    ).expect(201);
    expect(up.body).toMatchObject({
      status: 'validated',
      fileType: 'csv',
      columns: ['dead_piglets_0_8'],
      summary: { records: 52, errors: 0 },
    });
    await http
      .post(`/api/v1/farms/${farmId}/imports/${up.body.id}/commit`)
      .set(auth(token))
      .expect(200);

    const weeks = await http
      .get(`/api/v1/farms/${farmId}/production/weekly?year=2025`)
      .set(auth(token))
      .expect(200);
    expect(weeks.body[0]).toMatchObject({
      deadPiglets0To8: 5,
      pigletsBorn: 48, // kept from the workbook: absent CSV columns do not overwrite
      sourceImportId: up.body.id,
    });

    const kpis = await http
      .get(`/api/v1/farms/${farmId}/kpis?from=2024-12-30&to=2025-12-28`)
      .set(auth(token))
      .expect(200);
    const mortality = kpis.body.kpis.find(
      (k: { code: string }) => k.code === 'pre_weaning_mortality_pct',
    );
    expect(mortality.value).toBe('18.95'); // 689 / 3635
  });

  it('imports expenses from a semicolon CSV', async () => {
    const csv = Buffer.from(
      'month;category;amount;description\n' +
        'January;Food;1.234,50;feed delivery\n' +
        '1;labour;800;\n',
    );
    const up = await http
      .post(`/api/v1/farms/${farmId}/imports?kind=expenses&year=2025`)
      .set(auth(token))
      .attach('file', csv, 'expenses.csv')
      .expect(201);
    expect(up.body).toMatchObject({
      status: 'validated',
      summary: { records: 2, errors: 0 },
    });
    await http
      .post(`/api/v1/farms/${farmId}/imports/${up.body.id}/commit`)
      .set(auth(token))
      .expect(200);
    const jan = await http
      .get(`/api/v1/farms/${farmId}/expenses?from=2025-01-01&to=2025-01-31`)
      .set(auth(token))
      .expect(200);
    expect(
      jan.body.map((e: { amount: string; description: string }) => [
        e.amount,
        e.description,
      ]),
    ).toEqual(
      expect.arrayContaining([
        ['1234.50', 'feed delivery'],
        ['800.00', 'labour'],
      ]),
    );
  });

  it('lists imports and returns the report', async () => {
    const up = await upload('kind=weekly_production', PRODUCTION_XLSX).expect(
      201,
    );
    const list = await http
      .get(`/api/v1/farms/${farmId}/imports`)
      .set(auth(token))
      .expect(200);
    expect(list.body).toHaveLength(1);
    expect(list.body[0]).not.toHaveProperty('preview');
    const one = await http
      .get(`/api/v1/farms/${farmId}/imports/${up.body.id}`)
      .set(auth(token))
      .expect(200);
    expect(one.body.issues.length).toBeGreaterThan(0);
  });

  it('rejects unsupported files, missing parameters and wrong roles', async () => {
    const attach = (buf: Buffer, name: string) =>
      http
        .post(`/api/v1/farms/${farmId}/imports?kind=weekly_production`)
        .set(auth(token))
        .attach('file', buf, name);
    await attach(Buffer.from('a,b\n1,2\n'), 'data.txt').expect(400);
    await attach(Buffer.from([0x50, 0x4b, 0x03, 0x04, 1]), 'zip.csv').expect(
      400,
    );
    await attach(Buffer.from([0x61, 0x00, 0x62]), 'binary.csv').expect(400);
    await upload('kind=expenses', EXPENSES_XLSX).expect(400); // year required
    await upload('kind=unknown', EXPENSES_XLSX).expect(400);
    await http
      .post(`/api/v1/farms/${farmId}/imports?kind=weekly_production`)
      .set(auth(token))
      .send({})
      .expect(400);

    const other = await registerUser(app, 'other@example.com');
    await upload('kind=weekly_production', PRODUCTION_XLSX, other.token).expect(
      404,
    );
    await app.get(PrismaService).userFarmAccess.create({
      data: {
        farmId: BigInt(farmId),
        userId: BigInt(other.id),
        role: 'analyst',
      },
    });
    await upload('kind=weekly_production', PRODUCTION_XLSX, other.token).expect(
      403,
    );
  });

  it('marks a workbook with the wrong layout as failed and blocks commit', async () => {
    const up = await upload('kind=weekly_production', EXPENSES_XLSX).expect(
      201,
    );
    expect(up.body.status).toBe('failed');
    expect(
      up.body.issues.some((i: { severity: string }) => i.severity === 'error'),
    ).toBe(true);
    await http
      .post(`/api/v1/farms/${farmId}/imports/${up.body.id}/commit`)
      .set(auth(token))
      .expect(409);
  });
});
