import { type MailLocale, type MailRequest, webLink } from '../common/mail/templates.js';

export type MailedDecision = 'APPROVED' | 'REFUSED' | 'CHANGES_REQUESTED';

/** Where every decision email leads: the owner's onboarding page, which shows where the shop stands. */
export const ONBOARDING_PATH = '/sell/onboarding';

const KEYS = { APPROVED: 'shopApproved', REFUSED: 'shopRefused', CHANGES_REQUESTED: 'shopChangesRequested' } as const;

/** The note as a sentence: one typed without its final punctuation gets a full stop, so the next sentence does not run on. */
const sentence = (note: string) => (/[.!?…]\s*$/u.test(note) ? note : `${note.trimEnd()}.`);

/**
 * The email that tells the owner of `shopName` the admin's decision (story 03-04), in the owner's
 * language (story 12-02): one catalogue key per decision, the reason or note quoted as plain text
 * (`composeMail` escapes it in the HTML version), one button to `/<locale>/sell/onboarding`.
 */
export function shopDecisionMail(decision: MailedDecision, shopName: string, note: string | null, locale: MailLocale, env?: NodeJS.ProcessEnv): MailRequest {
  return {
    key: KEYS[decision],
    params: { shop: shopName, note: note ? sentence(note) : '', hasNote: note ? 'yes' : 'no' },
    link: webLink(ONBOARDING_PATH, locale, { env }),
  };
}
