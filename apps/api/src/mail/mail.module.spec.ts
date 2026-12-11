import type { ConfigService } from '@nestjs/config';
import {
  LogMailTransport,
  ResendTransport,
  SesTransport,
  SmtpTransport,
} from '@nestjs/mail';
import type { Env } from '../config.js';
import { validateEnv } from '../config.js';
import { createTransport } from './mail.module.js';

const base = {
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db_test',
  JWT_SECRET: 'x'.repeat(32),
};
const configFor = (raw: Record<string, string>) => {
  const env = validateEnv({ ...base, ...raw });
  return {
    get: (k: keyof Env) => env[k],
  } as unknown as ConfigService<Env, true>;
};

describe('createTransport', () => {
  it('maps MAIL_TRANSPORT to a transport', () => {
    expect(createTransport(configFor({}))).toBeInstanceOf(LogMailTransport);
    expect(
      createTransport(
        configFor({ MAIL_TRANSPORT: 'smtp', SMTP_URL: 'smtp://u:p@mail:587' }),
      ),
    ).toBeInstanceOf(SmtpTransport);
    expect(
      createTransport(
        configFor({ MAIL_TRANSPORT: 'resend', RESEND_API_KEY: 're_123' }),
      ),
    ).toBeInstanceOf(ResendTransport);
    expect(
      createTransport(
        configFor({
          MAIL_TRANSPORT: 'ses',
          AWS_REGION: 'eu-central-1',
          AWS_ACCESS_KEY_ID: 'AKIATEST',
          AWS_SECRET_ACCESS_KEY: 'secret',
        }),
      ),
    ).toBeInstanceOf(SesTransport);
  });

  it('requires the provider credentials at startup', () => {
    expect(() => validateEnv({ ...base, MAIL_TRANSPORT: 'smtp' })).toThrow(
      /SMTP_URL/,
    );
    expect(() => validateEnv({ ...base, MAIL_TRANSPORT: 'resend' })).toThrow(
      /RESEND_API_KEY/,
    );
    expect(() =>
      validateEnv({
        ...base,
        MAIL_TRANSPORT: 'ses',
        AWS_REGION: 'eu-central-1',
      }),
    ).toThrow(/AWS_ACCESS_KEY_ID/);
  });
});
