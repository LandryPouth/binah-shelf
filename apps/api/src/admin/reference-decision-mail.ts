import { type MailContent, webLink } from '../common/mail/templates.js';

/** Where a reference decision email leads: « Mes livres », where the seller finds their copies (04-06 shows the reason). */
export const SELLER_BOOKS_PATH = '/seller/books';

/**
 * What a shop's owner is told (story 04-05): the proposing shop, of a refusal with its reason or a
 * merge naming the catalogue's reference; another shop whose copy sat on that reference (« ISBN en
 * cours de vérification », 04-04), that its copy went back to draft or now sits on the catalogue's
 * reference (decided by the human, review round 1, P3-13).
 */
export type ReferenceMail =
  | { decision: 'REFUSED'; title: string; reason: string }
  | { decision: 'MERGED'; title: string; into: string }
  | { decision: 'COPY_DRAFTED'; title: string; reason: string }
  | { decision: 'COPY_MOVED'; title: string; into: string };

/**
 * One French template per decision, the title and reason quoted as plain text (`composeMail`
 * escapes them in the HTML version), one button to `/seller/books`.
 */
export function referenceDecisionMail(mail: ReferenceMail, env?: NodeJS.ProcessEnv): MailContent {
  const link = webLink(SELLER_BOOKS_PATH, env);
  if (mail.decision === 'REFUSED')
    return {
      subject: `Votre fiche « ${mail.title} » n’est pas retenue`,
      line: `L’équipe Binah Shelf n’a pas validé la fiche « ${mail.title} ». La raison : « ${mail.reason} » Vos exemplaires de ce livre sont repassés en brouillon.`,
      button: 'Voir mes livres',
      link,
    };
  if (mail.decision === 'COPY_DRAFTED')
    return {
      subject: `Votre exemplaire de « ${mail.title} » repasse en brouillon`,
      line: `L’équipe Binah Shelf n’a pas validé la fiche « ${mail.title} », sur laquelle vous aviez ajouté un exemplaire. La raison : « ${mail.reason} » Votre exemplaire est repassé en brouillon : rattachez-le au bon livre pour le remettre en vente.`,
      button: 'Voir mes livres',
      link,
    };
  if (mail.decision === 'COPY_MOVED')
    return {
      subject: `Votre exemplaire de « ${mail.title} » rejoint le catalogue`,
      line: `L’équipe Binah Shelf a rattaché la fiche « ${mail.title} », sur laquelle vous aviez ajouté un exemplaire, à « ${mail.into} », déjà au catalogue. Votre exemplaire y est maintenant, sans rien à refaire de votre côté.`,
      button: 'Voir mes livres',
      link,
    };
  return {
    subject: `Votre fiche « ${mail.title} » rejoint le catalogue`,
    line: `L’équipe Binah Shelf a rattaché votre fiche « ${mail.title} » à « ${mail.into} », déjà au catalogue. Vos exemplaires y sont maintenant, sans rien à refaire de votre côté.`,
    button: 'Voir mes livres',
    link,
  };
}
