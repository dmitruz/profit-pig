import { Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  LogMailTransport,
  MailModule,
  type MailTransport,
  ResendTransport,
  SesTransport,
  SmtpTransport,
} from '@nestjs/mail';
import type { Env } from '../config.js';

/** Picks the transport from MAIL_TRANSPORT. `log` delivers nothing and logs only to/subject. */
export function createTransport(
  config: ConfigService<Env, true>,
): MailTransport {
  switch (config.get('MAIL_TRANSPORT', { infer: true })) {
    case 'smtp':
      return new SmtpTransport({
        url: config.get('SMTP_URL', { infer: true }),
      });
    case 'resend':
      return new ResendTransport({
        apiKey: config.get('RESEND_API_KEY', { infer: true }) ?? '',
      });
    case 'ses':
      // Credentials passed explicitly (validated at startup), not picked up from process.env here.
      return new SesTransport({
        region: config.get('AWS_REGION', { infer: true }),
        credentials: {
          accessKeyId: config.get('AWS_ACCESS_KEY_ID', { infer: true }) ?? '',
          secretAccessKey:
            config.get('AWS_SECRET_ACCESS_KEY', { infer: true }) ?? '',
        },
      });
    default:
      return new LogMailTransport({ body: false, logger: new Logger('Mail') });
  }
}

@Module({
  imports: [
    MailModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        transport: createTransport(config),
        from: config.get('MAIL_FROM', { infer: true }),
        retry: 2,
      }),
    }),
  ],
})
export class AppMailModule {}
