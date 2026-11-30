import { Global, Module } from '@nestjs/common';
import { DevMailSender, isDevelopmentLike } from './dev-mail-sender.js';
import { MailSender } from './mail-sender.js';
import { ResendMailSender } from './resend-mail-sender.js';

export const DEFAULT_EMAIL_FROM = 'Binah Shelf <onboarding@resend.dev>';

/**
 * Resend when `RESEND_API_KEY` is set; otherwise the dev sink in development and tests.
 * Production without a key, or without `EMAIL_FROM`, refuses to start: a reset email
 * that silently goes nowhere is worse than a deploy that fails. The sandbox sender is a
 * development fallback only.
 */
export function createMailSender(env: NodeJS.ProcessEnv = process.env): MailSender {
  const key = env.RESEND_API_KEY?.trim();
  const from = env.EMAIL_FROM?.trim();
  // Resend's sandbox sender only delivers to the account's own address: in production
  // every reader's email would silently go nowhere.
  if (key && !from && !isDevelopmentLike(env))
    throw new Error(
      'EMAIL_FROM is missing: set the sender (e.g. "Binah Shelf <bonjour@your-domain>") in the API environment',
    );
  if (key) return new ResendMailSender(key, from || DEFAULT_EMAIL_FROM);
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
