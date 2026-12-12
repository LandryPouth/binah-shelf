import { MailSender, type MailMessage } from './mail-sender.js';

export type DevMailSink = (line: string) => void;

const toStdout: DevMailSink = (line) => {
  process.stdout.write(line);
};

/**
 * Development without `RESEND_API_KEY`: the email is not sent, its language, subject and link
 * are written to the terminal so the developer can follow it. It writes beside the logger,
 * not through it: the logger rightly scrubs `?token=` from every line, and its redaction
 * is not widened for this. Never the address. Refused in production (and with no
 * `NODE_ENV`, which counts as production).
 */
export class DevMailSender extends MailSender {
  constructor(
    env: NodeJS.ProcessEnv = process.env,
    private readonly sink: DevMailSink = toStdout,
  ) {
    super();
    if (!isDevelopmentLike(env))
      throw new Error(
        'DevMailSender is for development only: set RESEND_API_KEY in production',
      );
  }

  send({ subject, link, locale }: MailMessage): Promise<void> {
    this.sink(`[mail] (${locale}) ${subject} → ${link}\n`);
    return Promise.resolve();
  }
}

/** Development and tests: the modes where links may reach the terminal. */
export function isDevelopmentLike(env: NodeJS.ProcessEnv): boolean {
  return env.NODE_ENV === 'development' || env.NODE_ENV === 'test';
}
