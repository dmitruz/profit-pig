import {
  Controller,
  Get,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IntelligenceClient } from '../analytics/intelligence.client.js';
import { Public } from '../auth/auth.decorators.js';
import { PrismaService } from '../prisma/prisma.service.js';

type Check = 'ok' | 'unreachable';

/**
 * - `/health/live`: the process is up (no dependencies); for restarts.
 * - `/health/ready`: the database and the intelligence worker answer; for routing traffic and deploys.
 * - `/health`: database only, kept for existing probes.
 */
@Controller('health')
export class HealthController {
  private readonly logger = new Logger(HealthController.name);
  private readonly workerCacheMs: number;
  private workerOkUntil = 0;
  private formulaVersion: string | undefined;

  constructor(
    private readonly prisma: PrismaService,
    private readonly intelligence: IntelligenceClient,
    config: ConfigService,
  ) {
    this.workerCacheMs =
      config.getOrThrow<number>('HEALTH_WORKER_CACHE_SECONDS') * 1000;
  }

  @Public()
  @Get()
  async check() {
    if ((await this.database()) !== 'ok') {
      throw new ServiceUnavailableException({
        status: 'error',
        database: 'unreachable',
      });
    }
    return { status: 'ok', database: 'ok' };
  }

  @Public()
  @Get('live')
  live() {
    return { status: 'ok', uptimeSeconds: Math.round(process.uptime()) };
  }

  @Public()
  @Get('ready')
  async ready() {
    const [database, worker] = await Promise.all([
      this.database(),
      this.worker(),
    ]);
    const body = {
      status: database === 'ok' && worker === 'ok' ? 'ok' : 'error',
      database,
      worker,
      formulaVersion: this.formulaVersion ?? null,
    };
    if (body.status !== 'ok') {
      this.logger.warn('not ready', body);
      throw new ServiceUnavailableException(body);
    }
    return body;
  }

  private async database(): Promise<Check> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return 'ok';
    } catch {
      return 'unreachable';
    }
  }

  /** Starting Python costs ~100 ms, so a success is reused for a short while; failures are not. */
  private async worker(): Promise<Check> {
    if (Date.now() < this.workerOkUntil) return 'ok';
    try {
      this.formulaVersion = (await this.intelligence.ping()).formulaVersion;
      this.workerOkUntil = Date.now() + this.workerCacheMs;
      return 'ok';
    } catch {
      return 'unreachable';
    }
  }
}
