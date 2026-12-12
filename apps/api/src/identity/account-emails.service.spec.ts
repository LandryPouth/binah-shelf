import type { PasswordHasher } from '@nestjs/authentication';
import type { MailMessage, MailSender } from '../common/mail/mail-sender.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { AccountEmails } from './account-emails.service.js';
import type { IdentityConfig } from './identity.config.js';
import type { MailRequestLimits } from './mail-request-limits.js';
import type { OneTimeTokens } from './one-time-tokens.js';

type Row = { id: string; email: string; passwordHash: string | null; locale: 'fr' | 'en' | null; emailVerifiedAt: Date | null };

/** The service with an in-memory account table and mailbox: only the language choice is under test here. */
function setup(rows: Row[]) {
  const sent: MailMessage[] = [];
  const prisma = {
    user: {
      findFirst: ({ where }: { where: { email?: string; id?: string; emailVerifiedAt?: null } }) =>
        Promise.resolve(
          rows.find((row) => (where.email === undefined || row.email === where.email) && (where.id === undefined || row.id === where.id) && (where.emailVerifiedAt !== null || row.emailVerifiedAt === null)) ??
            null,
        ),
    },
  } as unknown as PrismaService;
  const tokens = { issue: () => Promise.resolve('tok123') } as unknown as OneTimeTokens;
  const mail = { send: (message: MailMessage) => (sent.push(message), Promise.resolve()) } as unknown as MailSender;
  const limits = { allow: () => true } as unknown as MailRequestLimits;
  const config = { webOrigin: 'https://binah.cm' } as IdentityConfig;
  const emails = new AccountEmails(prisma, {} as PasswordHasher, tokens, mail, limits, config);
  return { emails, sent };
}

const row = (email: string, locale: Row['locale'], passwordHash: string | null = 'hash'): Row => ({ id: email, email, passwordHash, locale, emailVerifiedAt: null });

describe('the account emails speak the recipient’s language (story 12-02, R4)', () => {
  it('no locale uses request language: a reset asked from /en for an account without one is in English', async () => {
    const { emails, sent } = setup([row('aicha@example.com', null)]);
    emails.requestPasswordReset('aicha@example.com', '1.2.3.4', 'en');
    await emails.idle();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ subject: 'Choose a new password', locale: 'en', link: 'https://binah.cm/en/reset-password?token=tok123' });
    expect(sent[0]!.html).toContain('<html lang="en">');
  });

  it('the account’s own language comes first, whatever the page asked in', async () => {
    const { emails, sent } = setup([row('fr@example.com', 'fr'), row('en@example.com', 'en')]);
    emails.requestPasswordReset('fr@example.com', '1.2.3.4', 'en');
    emails.requestPasswordReset('en@example.com', '1.2.3.4', 'fr');
    await emails.idle();
    expect(sent.map((m) => [m.to, m.locale, new URL(m.link).pathname])).toEqual([
      ['fr@example.com', 'fr', '/fr/reset-password'],
      ['en@example.com', 'en', '/en/reset-password'],
    ]);
  });

  it('neither an account language nor a page one: French, under /fr/', async () => {
    const { emails, sent } = setup([row('none@example.com', null, null)]);
    emails.requestPasswordReset('none@example.com', '1.2.3.4');
    await emails.idle();
    expect(sent[0]).toMatchObject({ subject: 'Votre compte Binah Shelf', locale: 'fr', link: 'https://binah.cm/fr/login' });
  });

  it('every account email, in each language, links under its language prefix', async () => {
    for (const locale of ['fr', 'en'] as const) {
      const address = `${locale}-all@example.com`;
      const { emails, sent } = setup([row(address, locale)]);
      emails.sendConfirmation({ id: address, email: address });
      emails.sendSocialLink(address, 'tok', 'Google');
      emails.sendPasswordRemoved(address, 'Google');
      emails.sendPasswordChanged(address);
      emails.sendAccountDeleted(address, locale);
      await emails.idle();
      expect(sent).toHaveLength(5);
      for (const message of sent) {
        expect([message.locale, new URL(message.link).pathname.split('/')[1]]).toEqual([locale, locale]);
        expect(message.html).toContain(`<html lang="${locale}">`);
      }
    }
  });

  it('a social link to an address without an account follows the page that asked', async () => {
    const { emails, sent } = setup([]);
    emails.sendSocialLink('new@example.com', 'tok', 'Facebook', 'en');
    await emails.idle();
    expect(sent[0]).toMatchObject({ subject: 'Finish signing in with Facebook', link: 'https://binah.cm/en/complete-email?token=tok' });
  });

  describe('an account with no language, acting from an English page, hears English (review round 2, P2-1)', () => {
    // A social sign-up or an account older than 12-01 has no locale: R4 says the request's decides.
    const english = (sent: MailMessage[]) => {
      expect(sent).toHaveLength(1);
      expect([sent[0]!.locale, new URL(sent[0]!.link).pathname.split('/')[1]]).toEqual(['en', 'en']);
      expect(sent[0]!.html).toContain('<html lang="en">');
    };

    it('a password change', async () => {
      const { emails, sent } = setup([row('none@example.com', null)]);
      emails.sendPasswordChanged('none@example.com', 'en');
      await emails.idle();
      english(sent);
    });

    it('a password removed by a Google or Facebook link', async () => {
      const { emails, sent } = setup([row('none@example.com', null)]);
      emails.sendPasswordRemoved('none@example.com', 'Google', 'en');
      await emails.idle();
      english(sent);
    });

    it('an account deleted', async () => {
      const { emails, sent } = setup([]);
      emails.sendAccountDeleted('gone@example.com', null, 'en');
      await emails.idle();
      english(sent);
    });

    it('a confirmation link sent again', async () => {
      const { emails, sent } = setup([row('none@example.com', null)]);
      emails.resendConfirmation({ id: 'none@example.com', email: 'none@example.com' }, '1.2.3.4', 'en');
      await emails.idle();
      english(sent);
    });

    it('the account’s own language still wins over the page’s', async () => {
      const { emails, sent } = setup([row('fr@example.com', 'fr')]);
      emails.sendPasswordChanged('fr@example.com', 'en');
      emails.sendAccountDeleted('fr@example.com', 'fr', 'en');
      await emails.idle();
      expect(sent.map((m) => m.locale)).toEqual(['fr', 'fr']);
    });
  });
});
