import multipart from '@fastify/multipart';
import { StandardSchemaValidationPipe } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

/** Shared by main.ts and e2e tests so both run the same pipeline. */
export async function setupApp(
  app: NestFastifyApplication,
): Promise<NestFastifyApplication> {
  await app.register(multipart, {
    limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 5 },
  });
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(new StandardSchemaValidationPipe());
  app.enableShutdownHooks();
  return app;
}
