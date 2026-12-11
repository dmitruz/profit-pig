import { ServiceUnavailableException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { IntelligenceClient } from '../analytics/intelligence.client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { HealthController } from './health.controller.js';

function make(dbOk: boolean, ping: () => Promise<{ formulaVersion?: string }>) {
  const prisma = {
    $queryRaw: vi.fn(() =>
      dbOk ? Promise.resolve(1) : Promise.reject(new Error('down')),
    ),
  } as unknown as PrismaService;
  const worker = { ping: vi.fn(ping) };
  const config = { getOrThrow: () => 60 } as unknown as ConfigService;
  return {
    ctrl: new HealthController(
      prisma,
      worker as unknown as IntelligenceClient,
      config,
    ),
    worker,
  };
}

describe('HealthController.ready', () => {
  it('is ready and caches a successful worker check', async () => {
    const { ctrl, worker } = make(true, () =>
      Promise.resolve({ formulaVersion: '1' }),
    );
    await expect(ctrl.ready()).resolves.toMatchObject({
      status: 'ok',
      formulaVersion: '1',
    });
    await ctrl.ready();
    expect(worker.ping).toHaveBeenCalledTimes(1);
  });

  it('is not ready when the worker or the database fails', async () => {
    const failing = make(true, () => Promise.reject(new Error('no python')));
    await expect(failing.ctrl.ready()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    await expect(failing.ctrl.ready()).rejects.toThrow(); // failures are not cached
    expect(failing.worker.ping).toHaveBeenCalledTimes(2);

    const noDb = make(false, () => Promise.resolve({}));
    const err = await noDb.ctrl
      .ready()
      .catch((e: ServiceUnavailableException) => e);
    expect((err as ServiceUnavailableException).getResponse()).toMatchObject({
      database: 'unreachable',
      worker: 'ok',
    });
  });
});
