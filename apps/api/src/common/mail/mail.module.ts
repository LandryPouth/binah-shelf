import { Global, Module } from '@nestjs/common';
import { DevMailSender, isDevelopmentLike } from './dev-mail-sender.js';
import { MailSender } from './mail-sender.js';
import { ResendMailSender } from './resend-mail-sender.js';

export const DEFAULT_EMAIL_FROM = 'Binah Shelf <onboarding@resend.dev>';

/**
 * Resend when `RESEND_API_KEY` is set; otherwise the dev sink in development and tests.
 * Production without a key refuses to start: a reset email that silently goes nowhere
 * is worse than a deploy that fails.
 */
export function createMailSender(env: NodeJS.ProcessEnv = process.env): MailSender {
  const key = env.RESEND_API_KEY?.trim();
  if (key) return new ResendMailSender(key, env.EMAIL_FROM?.trim() || DEFAULT_EMAIL_FROM);
  if (!isDevelopmentLike(env))
    throw new Error(
      'RESEND_API_KEY is missing: set it in the API environment (account emails need it outside development)',
    );
  return new DevMailSender(env);
}

@Global()
@Module({
  providers: [{ provide: MailSender, useFactory: () => createMailSender() }],
  exports: [MailSender],
})
export class MailModule {}
