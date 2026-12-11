import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { AppModule } from './app.module.js';
import { validateEnv } from './config.js';
import { AppLogger } from './observability/json-logger.js';
import { setupApp } from './setup-app.js';

try {
  process.loadEnvFile();
} catch {
  // no .env file; rely on the environment
}

async function bootstrap() {
  const env = validateEnv(process.env);
  const app = await setupApp(
    await NestFactory.create<NestFastifyApplication>(
      AppModule,
      new FastifyAdapter({ logger: false }),
      {
        logger: new AppLogger({
          json: env.LOG_FORMAT === 'json',
          level: env.LOG_LEVEL,
        }),
      },
    ),
  );
  const port = app.get(ConfigService).getOrThrow<number>('PORT');
  await app.listen(port, '0.0.0.0');
}
await bootstrap();
