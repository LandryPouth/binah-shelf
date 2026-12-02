import type { MailContent } from '../common/mail/templates.js';
import { webLink } from '../common/mail/templates.js';

/** Where both emails lead: « Ma vitrine », which shows the request's outcome. */
export const STOREFRONT_PATH = '/seller';

/**
 * The email that tells a seller the team's answer to their change request (story 03-07): the
 * refusal quotes the admin's reason as plain text (`composeMail` escapes it in the HTML version).
 * `shopName` is the name the shop has after the decision.
 */
export function storeChangeMail(decision: 'APPROVED' | 'REFUSED', shopName: string, reason: string | null, env?: NodeJS.ProcessEnv): MailContent {
  const link = webLink(STOREFRONT_PATH, env);
  if (decision === 'APPROVED')
    return {
      subject: `Vos changements pour ${shopName} sont en ligne`,
      line: `L’équipe Binah Shelf a validé les changements de votre vitrine. Vos clients voient désormais ${shopName} telle que vous l’avez décrite.`,
      button: 'Voir ma vitrine',
      link,
    };
  return {
    subject: `Vos changements pour ${shopName} ne sont pas retenus`,
    line: `L’équipe Binah Shelf n’a pas validé les changements de votre vitrine. La raison : « ${reason ?? ''} » Votre boutique reste en ligne telle qu’elle était ; vous pouvez envoyer une nouvelle demande.`,
    button: 'Voir ma vitrine',
    link,
  };
}
