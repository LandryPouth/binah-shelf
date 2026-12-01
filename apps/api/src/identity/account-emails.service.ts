import {
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { PasswordHasher } from '@nestjs/authentication';
import { ThrottlerException } from '@nestjs/throttler';
import { ApiError } from '../common/errors/api-error.js';
import { MailDeliveryError, MailSender } from '../common/mail/mail-sender.js';
import { composeMail, type MailContent } from '../common/mail/templates.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { IdentityConfig } from './identity.config.js';
import { IDENTITY_CONFIG } from './identity.tokens.js';
import { MailRequestLimits } from './mail-request-limits.js';
import { OneTimeTokens } from './one-time-tokens.js';

/**
 * The `credentialsChangedAt` of a change made at `now`, rounded UP to the next whole
 * second: an access token's `iat` is in seconds, and one signed earlier in this same
 * second (a refresh racing the change) must be refused too (see AccessTokenCookieProvider).
 * A sign-in made after the change waits for that second to pass (AuthService).
 */
export const credentialsChangeTime = (now: Date) => new Date(Math.ceil(now.getTime() / 1000) * 1000);

const invalid = (code: 'RESET_TOKEN_INVALID' | 'CONFIRM_TOKEN_INVALID') =>
  new ApiError(HttpStatus.BAD_REQUEST, code, 'Ce lien n’est plus valable. Demandez-en un nouveau.');

/**
 * The links sent by email: « mot de passe oublié » and the address confirmation (story
 * 02-04). Asking for a link answers at once, the same way for any address: the lookup,
 * the token and the send run after the answer (`later`), so neither the body, the
 * status nor the time tells whether an account exists. A send that fails is logged
 * with its code and dropped: the reader can ask again.
 */
@Injectable()
export class AccountEmails implements OnApplicationShutdown {
  private readonly logger = new Logger(AccountEmails.name);
  private readonly pending = new Set<Promise<void>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordHasher,
    private readonly tokens: OneTimeTokens,
    private readonly mail: MailSender,
    private readonly limits: MailRequestLimits,
    @Inject(IDENTITY_CONFIG) private readonly config: IdentityConfig,
  ) {}

  /** Counts the request (429 past the limit), then sends the link in the background. */
  requestPasswordReset(email: string, clientIp: string): void {
    if (!this.limits.allow(email, clientIp)) throw new ThrottlerException();
    this.later(async () => {
      const user = await this.prisma.user.findFirst({
        where: { email, deletedAt: null },
        select: { id: true, email: true, passwordHash: true },
      });
      if (!user) return;
      if (!user.passwordHash) {
        // Signed up with Google or Facebook (02-05): there is no password to reset.
        await this.send(user.email, {
          subject: 'Votre compte Binah Shelf',
          line: 'Votre compte n’a pas de mot de passe : il s’ouvre avec Google ou Facebook. Connectez-vous avec le même service.',
          button: 'Se connecter',
          link: this.webLink('/login'),
        });
        return;
      }
      const token = await this.tokens.issue(user.id, 'PASSWORD_RESET');
      await this.send(user.email, {
        subject: 'Choisir un nouveau mot de passe',
        line: 'Vous avez demandé à changer votre mot de passe Binah Shelf. Ce lien est valable 30 minutes. Si ce n’est pas vous, ignorez cet email.',
        button: 'Choisir un mot de passe',
        link: this.webLink('/reset-password', token),
      });
    });
  }

  /**
   * Sets the new password of the token's owner, revokes every one of their sessions and
   * makes earlier access tokens fail (`credentialsChangedAt`). Following the link also
   * proves the inbox. 400 `RESET_TOKEN_INVALID` for an unknown, used or expired token.
   */
  async resetPassword(token: string, password: string): Promise<void> {
    // A random token costs a lookup, not a password hash: the hash runs for a live link only.
    if (!(await this.tokens.isLive(token, 'PASSWORD_RESET'))) throw invalid('RESET_TOKEN_INVALID');
    const passwordHash = await this.passwords.hash(password);
    const done = await this.prisma.$transaction(async (tx) => {
      const userId = await this.tokens.consume(token, 'PASSWORD_RESET', tx);
      if (!userId) return false;
      const now = new Date();
      const changedAt = credentialsChangeTime(now);
      const { count } = await tx.user.updateMany({
        where: { id: userId, deletedAt: null },
        data: { passwordHash, credentialsChangedAt: changedAt },
      });
      if (count !== 1) return false;
      await tx.user.updateMany({
        where: { id: userId, emailVerifiedAt: null },
        data: { emailVerifiedAt: now },
      });
      await tx.session.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: now },
      });
      await tx.oneTimeToken.deleteMany({ where: { userId, purpose: 'PASSWORD_RESET' } });
      return true;
    });
    if (!done) throw invalid('RESET_TOKEN_INVALID');
  }

  /** At sign-up: the confirmation link, in the background. */
  sendConfirmation(user: { id: string; email: string }): void {
    this.later(() => this.sendConfirmationNow(user.id));
  }

  /** « Renvoyer le lien »: counted like a reset request; nothing once the address is confirmed. */
  resendConfirmation(user: { id: string; email: string }, clientIp: string): void {
    if (!this.limits.allow(user.email, clientIp)) throw new ThrottlerException();
    this.later(() => this.sendConfirmationNow(user.id));
  }

  /**
   * A Google or Facebook sign-in that brought no address Binah can trust (story 02-05):
   * the link proving the address the reader typed, in the background. It works only in
   * the browser that asked (the token's hash sits in its sealed cookie), so a stranger
   * typing someone's address gets nothing from the owner's click.
   */
  sendSocialLink(email: string, token: string, providerLabel: string): void {
    this.later(() =>
      this.send(email, {
        subject: `Terminer votre connexion avec ${providerLabel}`,
        line: `Pour terminer votre connexion à Binah Shelf avec ${providerLabel}, confirmez cette adresse. Ce lien est valable 30 minutes, dans le navigateur où vous avez commencé. Si ce n’est pas vous, ignorez cet email.`,
        button: 'Confirmer mon adresse',
        link: this.webLink('/complete-email', token),
      }),
    );
  }

  /**
   * After a Google or Facebook sign-in linked an account that had a password (02-05): the
   * password was removed, the owner hears it at once (a stranger with their provider
   * account would otherwise lock them out unseen).
   */
  sendPasswordRemoved(email: string, providerLabel: string): void {
    this.later(() =>
      this.send(email, {
        subject: `Votre compte s’ouvre désormais avec ${providerLabel}`,
        line: `Votre compte Binah Shelf vient d’être relié à ${providerLabel} : il s’ouvre désormais avec ${providerLabel}, votre ancien mot de passe a été retiré et vos autres appareils déconnectés. Si ce n’est pas vous, répondez à cet email.`,
        button: 'Se connecter',
        link: this.webLink('/login'),
      }),
    );
  }

  /**
   * After a password was set or changed from « Mon compte » (story 02-06): the owner hears
   * it at once, so a password someone else set (a stolen session) does not go unseen.
   */
  sendPasswordChanged(email: string): void {
    this.later(() =>
      this.send(email, {
        subject: 'Votre mot de passe a été modifié',
        line: 'Le mot de passe de votre compte Binah Shelf vient d’être modifié, et vos autres appareils déconnectés. Si ce n’est pas vous, choisissez-en un nouveau avec « Mot de passe oublié » : il remplacera celui-ci.',
        button: 'Mot de passe oublié',
        link: this.webLink('/forgot-password'),
      }),
    );
  }

  /** After the account was deleted (story 02-06), to the address it had: nothing more can be done from it. */
  sendAccountDeleted(email: string): void {
    this.later(() =>
      this.send(email, {
        subject: 'Votre compte Binah Shelf est supprimé',
        line: 'Votre compte Binah Shelf vient d’être supprimé : votre nom et votre email sont effacés, tous vos appareils déconnectés. Ni le compte ni ses données ne peuvent être restaurés. Si ce n’est pas vous, changez le mot de passe de votre boîte mail, puis créez un nouveau compte si vous le souhaitez.',
        button: 'Retour à Binah Shelf',
        link: this.webLink('/'),
      }),
    );
  }

  /** 400 `CONFIRM_TOKEN_INVALID` for an unknown, used or expired token. */
  async confirmEmail(token: string): Promise<void> {
    const done = await this.prisma.$transaction(async (tx) => {
      const userId = await this.tokens.consume(token, 'EMAIL_CONFIRMATION', tx);
      if (!userId) return false;
      const user = await tx.user.findFirst({
        where: { id: userId, deletedAt: null },
        select: { emailVerifiedAt: true },
      });
      if (!user) return false;
      if (!user.emailVerifiedAt)
        await tx.user.update({ where: { id: userId }, data: { emailVerifiedAt: new Date() } });
      return true;
    });
    if (!done) throw invalid('CONFIRM_TOKEN_INVALID');
  }

  /** Resolves once every background send started so far has finished (tests, shutdown). */
  async idle(): Promise<void> {
    while (this.pending.size) await Promise.allSettled([...this.pending]);
  }

  async onApplicationShutdown(): Promise<void> {
    await this.idle();
  }

  private async sendConfirmationNow(userId: string): Promise<void> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null, emailVerifiedAt: null },
      select: { id: true, email: true },
    });
    if (!user) return;
    const token = await this.tokens.issue(user.id, 'EMAIL_CONFIRMATION');
    await this.send(user.email, {
      subject: 'Confirmez votre adresse email',
      line: 'Bienvenue sur Binah Shelf. Confirmez votre adresse : elle sera demandée avant votre première commande. Ce lien est valable 48 heures. Si vous n’avez pas créé ce compte, ignorez cet email.',
      button: 'Confirmer mon adresse',
      link: this.webLink('/confirm-email', token),
    });
  }

  private async send(to: string, content: MailContent): Promise<void> {
    try {
      await this.mail.send(composeMail(to, content));
    } catch (error) {
      if (error instanceof MailDeliveryError)
        this.logger.error('Account email not delivered', {
          errorCode: error.code,
          ...(error.status !== undefined && { status: error.status }),
        });
      else throw error;
    }
  }

  private webLink(path: string, token?: string): string {
    const url = new URL(path, this.config.webOrigin);
    if (token) url.searchParams.set('token', token);
    return url.toString();
  }

  /** Runs `task` after the answer; an unexpected failure is logged (type and frames only). */
  private later(task: () => Promise<void>): void {
    const run = Promise.resolve()
      .then(task)
      .catch((error: unknown) => this.logger.error(error));
    const tracked = run.finally(() => this.pending.delete(tracked));
    this.pending.add(tracked);
  }
}
