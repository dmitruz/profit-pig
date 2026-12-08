import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import request from 'supertest';
import {
  auth,
  createFarm,
  createTestApp,
  registerUser,
  resetDb,
} from './helpers.js';

describe('farm members and roles (e2e)', () => {
  let app: NestFastifyApplication;
  let http: ReturnType<typeof request>;
  let owner: { token: string; id: string };
  let bob: { token: string; id: string };
  let farmId: string;

  beforeAll(async () => {
    app = await createTestApp();
    http = request(app.getHttpServer());
  });

  beforeEach(async () => {
    await resetDb(app);
    owner = await registerUser(app, 'owner@example.com');
    bob = await registerUser(app, 'bob@example.com');
    farmId = await createFarm(app, owner.token);
  });

  afterAll(async () => {
    await app.close();
  });

  const members = (t: string) =>
    http.get(`/api/v1/farms/${farmId}/members`).set(auth(t));
  const add = (t: string, email: string, role: string) =>
    http
      .post(`/api/v1/farms/${farmId}/members`)
      .set(auth(t))
      .send({ email, role });

  it('owner adds a member who then sees the farm with that role', async () => {
    const res = await add(owner.token, 'Bob@Example.com', 'manager').expect(
      201,
    );
    expect(res.body).toMatchObject({
      userId: bob.id,
      email: 'bob@example.com',
      role: 'manager',
    });

    const farms = await http
      .get('/api/v1/farms')
      .set(auth(bob.token))
      .expect(200);
    expect(farms.body).toEqual([
      expect.objectContaining({ id: farmId, role: 'manager' }),
    ]);
    const list = await members(bob.token).expect(200);
    expect(list.body.map((m: { role: string }) => m.role).sort()).toEqual([
      'manager',
      'owner',
    ]);

    // managers can write farm data
    await http
      .put(`/api/v1/farms/${farmId}/production/weekly/2025/1`)
      .set(auth(bob.token))
      .send({ farrowings: 4 })
      .expect(200);
  });

  it('rejects unknown users, duplicates, owner role and non-owners', async () => {
    await add(owner.token, 'nobody@example.com', 'viewer').expect(404);
    await add(owner.token, 'bob@example.com', 'owner').expect(400);
    await add(owner.token, 'bob@example.com', 'analyst').expect(201);
    await add(owner.token, 'bob@example.com', 'viewer').expect(409);
    await registerUser(app, 'carol@example.com');
    await add(bob.token, 'carol@example.com', 'viewer').expect(403); // analyst cannot add
  });

  it('owner changes roles; owner role is protected', async () => {
    await add(owner.token, 'bob@example.com', 'viewer').expect(201);
    await http
      .post(`/api/v1/farms/${farmId}/expenses`)
      .set(auth(bob.token))
      .send({ categoryCode: 'feed', periodStart: '2025-01-01', amount: 1 })
      .expect(403);

    const upd = await http
      .patch(`/api/v1/farms/${farmId}/members/${bob.id}`)
      .set(auth(owner.token))
      .send({ role: 'manager' })
      .expect(200);
    expect(upd.body.role).toBe('manager');
    await http
      .post(`/api/v1/farms/${farmId}/expenses`)
      .set(auth(bob.token))
      .send({ categoryCode: 'feed', periodStart: '2025-01-01', amount: 1 })
      .expect(201);

    await http
      .patch(`/api/v1/farms/${farmId}/members/${owner.id}`)
      .set(auth(owner.token))
      .send({ role: 'viewer' })
      .expect(403);
    await http
      .patch(`/api/v1/farms/${farmId}/members/${bob.id}`)
      .set(auth(bob.token))
      .send({ role: 'viewer' })
      .expect(403);
    await http
      .patch(`/api/v1/farms/${farmId}/members/999`)
      .set(auth(owner.token))
      .send({ role: 'viewer' })
      .expect(404);
  });

  it('owner removes members; members may leave; owner cannot be removed', async () => {
    await add(owner.token, 'bob@example.com', 'viewer').expect(201);
    const carol = await registerUser(app, 'carol@example.com');
    await add(owner.token, 'carol@example.com', 'viewer').expect(201);

    await http
      .delete(`/api/v1/farms/${farmId}/members/${carol.id}`)
      .set(auth(bob.token))
      .expect(403); // not owner
    await http
      .delete(`/api/v1/farms/${farmId}/members/${bob.id}`)
      .set(auth(bob.token))
      .expect(204); // leave
    await http.get(`/api/v1/farms/${farmId}`).set(auth(bob.token)).expect(404);

    await http
      .delete(`/api/v1/farms/${farmId}/members/${carol.id}`)
      .set(auth(owner.token))
      .expect(204);
    await http
      .delete(`/api/v1/farms/${farmId}/members/${owner.id}`)
      .set(auth(owner.token))
      .expect(403);
    expect((await members(owner.token).expect(200)).body).toHaveLength(1);
  });

  it('outsiders cannot list members', async () => {
    await members(bob.token).expect(404);
  });
});
