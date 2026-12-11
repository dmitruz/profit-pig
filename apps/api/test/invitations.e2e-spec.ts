import { InMemoryMailTransport, MailTransport } from '@nestjs/mail';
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

const tokenFrom = (text: string) => /#token=([A-Za-z0-9_-]{43})/.exec(text)![1];

describe('Farm invitations by email (e2e)', () => {
  let app: NestFastifyApplication;
  let http: ReturnType<typeof request>;
  let mail: InMemoryMailTransport;
  let owner: string;
  let farmId: string;

  beforeAll(async () => {
    // A delivering transport, swapped for an in-memory one.
    mail = new InMemoryMailTransport();
    app = await createTestApp((b) =>
      b.overrideProvider(MailTransport).useValue(mail),
    );
    http = request(app.getHttpServer());
  });

  beforeEach(async () => {
    await resetDb(app);
    mail.clear();
    owner = (await registerUser(app, 'owner@example.com')).token;
    farmId = await createFarm(app, owner, 'North farm');
  });

  afterAll(async () => {
    await app.close();
  });

  const invite = (email: string, role = 'manager', t = owner) =>
    http
      .post(`/api/v1/farms/${farmId}/invitations`)
      .set(auth(t))
      .send({ email, role });

  it('emails a link that a new user accepts after registering', async () => {
    const res = await invite('New.Person@Example.com').expect(201);
    expect(res.body).toMatchObject({
      email: 'new.person@example.com',
      role: 'manager',
      emailStatus: 'sent',
    });
    expect(res.body).not.toHaveProperty('acceptUrl'); // only the invitee gets the link

    const sent = mail.assertSent({ to: 'new.person@example.com' });
    expect(sent.subject).toBe(
      'Test User invited you to North farm on PROFIT Pig',
    );
    expect(sent.text).toContain(
      'http://localhost:3001/invitations/accept#token=',
    );
    const token = tokenFrom(sent.text ?? '');

    const preview = await http
      .post('/api/v1/invitations/preview')
      .send({ token })
      .expect(200);
    expect(preview.body).toMatchObject({
      farmName: 'North farm',
      role: 'manager',
      email: 'new.person@example.com',
      invitedBy: 'Test User',
    });

    const invitee = await registerUser(app, 'new.person@example.com');
    const accepted = await http
      .post('/api/v1/invitations/accept')
      .set(auth(invitee.token))
      .send({ token })
      .expect(200);
    expect(accepted.body).toEqual({
      farmId,
      farmName: 'North farm',
      role: 'manager',
    });

    const members = await http
      .get(`/api/v1/farms/${farmId}/members`)
      .set(auth(owner))
      .expect(200);
    expect(members.body.map((m: { email: string }) => m.email)).toContain(
      'new.person@example.com',
    );
    // single use
    await http
      .post('/api/v1/invitations/accept')
      .set(auth(invitee.token))
      .send({ token })
      .expect(410);
    await http
      .get(`/api/v1/farms/${farmId}/invitations`)
      .set(auth(owner))
      .expect(200, []);
  });

  it('only the invited email can accept; re-inviting and revoking invalidate old links', async () => {
    await invite('a@example.com').expect(201);
    const first = tokenFrom(
      mail.assertSent({ to: 'a@example.com' }).text ?? '',
    );
    mail.clear();
    const second = await invite('a@example.com', 'viewer').expect(201);
    const token = tokenFrom(
      mail.assertSent({ to: 'a@example.com' }).text ?? '',
    );

    await http
      .post('/api/v1/invitations/preview')
      .send({ token: first })
      .expect(410);
    const stranger = await registerUser(app, 'b@example.com');
    await http
      .post('/api/v1/invitations/accept')
      .set(auth(stranger.token))
      .send({ token })
      .expect(403);

    const pending = await http
      .get(`/api/v1/farms/${farmId}/invitations`)
      .set(auth(owner))
      .expect(200);
    expect(pending.body).toEqual([
      expect.objectContaining({ id: second.body.id, role: 'viewer' }),
    ]);
    await http
      .delete(`/api/v1/farms/${farmId}/invitations/${second.body.id}`)
      .set(auth(owner))
      .expect(204);
    await http.post('/api/v1/invitations/preview').send({ token }).expect(410);
    await http
      .delete(`/api/v1/farms/${farmId}/invitations/${second.body.id}`)
      .set(auth(owner))
      .expect(404);
  });

  it('refuses expired links, members, bad input and non-owners', async () => {
    await invite('late@example.com').expect(201);
    const token = tokenFrom(
      mail.assertSent({ to: 'late@example.com' }).text ?? '',
    );
    await app.get(PrismaService).farmInvitation.updateMany({
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await http.post('/api/v1/invitations/preview').send({ token }).expect(410);
    await http
      .post('/api/v1/invitations/preview')
      .send({ token: 'x'.repeat(43) })
      .expect(404);
    await http
      .post('/api/v1/invitations/preview')
      .send({ token: 'short' })
      .expect(400);
    await http.post('/api/v1/invitations/accept').send({ token }).expect(401);

    await invite('owner@example.com').expect(409); // already a member
    await invite('x@example.com', 'owner').expect(400); // owner is not assignable

    const manager = await registerUser(app, 'm@example.com');
    await app.get(PrismaService).userFarmAccess.create({
      data: {
        farmId: BigInt(farmId),
        userId: BigInt(manager.id),
        role: 'manager',
      },
    });
    await invite('y@example.com', 'viewer', manager.token).expect(403);
  });

  it('keeps the invitation and returns the link when the email fails', async () => {
    const send = vi
      .spyOn(mail, 'send')
      .mockRejectedValue(new Error('SMTP down'));
    const res = await invite('c@example.com').expect(201);
    expect(res.body.emailStatus).toBe('failed');
    expect(res.body.acceptUrl).toMatch(
      /^http:\/\/localhost:3001\/invitations\/accept#token=/,
    );
    send.mockRestore();
    const pending = await http
      .get(`/api/v1/farms/${farmId}/invitations`)
      .set(auth(owner))
      .expect(200);
    expect(pending.body).toHaveLength(1);
  });
});
