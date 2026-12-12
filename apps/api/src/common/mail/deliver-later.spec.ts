import { Logger } from '@nestjs/common';
import { deliverLater, mailRetry } from './deliver-later.js';
import { MailDeliveryError, type MailMessage, MailSender } from './mail-sender.js';

const message: MailMessage = { to: 'vendeur@example.com', subject: 'Sujet', text: 'Texte', html: '<p>Texte</p>', link: 'https://example.com', locale: 'fr' };

class Flaky extends MailSender {
  calls = 0;
  constructor(private readonly failures: number) {
    super();
  }
  async send(): Promise<void> {
    this.calls++;
    if (this.calls <= this.failures) throw new MailDeliveryError('RESEND_INTERNAL_SERVER_ERROR', 500);
  }
}

describe('deliverLater (story 04-05, review round 1)', () => {
  const logger = new Logger('test');
  let errors: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.useFakeTimers();
    errors = vi.spyOn(logger, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('waits before the second try, then sends', async () => {
    expect(mailRetry.delayMs).toBe(30_000);
    const mail = new Flaky(1);
    deliverLater(mail, logger, () => message, 'Mail not delivered', { id: 'x' });
    await vi.advanceTimersByTimeAsync(0);
    expect(mail.calls).toBe(1);
    await vi.advanceTimersByTimeAsync(29_999);
    expect(mail.calls).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(mail.calls).toBe(2);
    expect(errors).not.toHaveBeenCalled();
  });

  it('logs once after the second failure, with the code and never the address', async () => {
    const mail = new Flaky(2);
    deliverLater(mail, logger, () => message, 'Mail not delivered', { id: 'x' });
    await vi.advanceTimersByTimeAsync(30_000);
    expect(mail.calls).toBe(2);
    expect(errors).toHaveBeenCalledTimes(1);
    expect(errors.mock.calls[0]).toEqual(['Mail not delivered', { id: 'x', errorCode: 'RESEND_INTERNAL_SERVER_ERROR', status: 500 }]);
    expect(JSON.stringify(errors.mock.calls)).not.toContain(message.to);
  });

  it('a template that throws is logged, never thrown at the caller', async () => {
    const mail = new Flaky(0);
    expect(() =>
      deliverLater(mail, logger, () => {
        throw new Error('template');
      }, 'Mail not delivered', { id: 'x' }),
    ).not.toThrow();
    await vi.advanceTimersByTimeAsync(0);
    expect(mail.calls).toBe(0);
    expect(errors.mock.calls[0]).toEqual(['Mail not delivered', { id: 'x', errorCode: 'MAIL_UNEXPECTED' }]);
  });
});
