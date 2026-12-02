import type { MailContent } from '../common/mail/templates.js';
import { webLink } from '../common/mail/templates.js';

export type MailedDecision = 'APPROVED' | 'REFUSED' | 'CHANGES_REQUESTED';

/** Where every decision email leads: the owner's onboarding page, which shows where the shop stands. */
export const ONBOARDING_PATH = '/sell/onboarding';

/**
 * The email that tells the owner of `shopName` the admin's decision (story 03-04): one French
 * template per decision, the reason or note quoted as plain text (`composeMail` escapes it in
 * the HTML version), one button to `/sell/onboarding`.
 */
export function shopDecisionMail(decision: MailedDecision, shopName: string, note: string | null, env?: NodeJS.ProcessEnv): MailContent {
  const link = webLink(ONBOARDING_PATH, env);
  switch (decision) {
    case 'APPROVED':
      return {
        subject: `Votre boutique ${shopName} est validée`,
        line: `Bonne nouvelle : l’équipe Binah Shelf a validé ${shopName}. Votre boutique est en ligne, vous pouvez ajouter vos livres.${note ? ` Note de l’équipe : « ${note} »` : ''}`,
        button: 'Ouvrir mon espace libraire',
        link,
      };
    case 'REFUSED':
      return {
        subject: `Votre demande pour ${shopName} n’est pas retenue`,
        line: `L’équipe Binah Shelf ne peut pas valider ${shopName} pour l’instant. La raison : « ${note ?? ''} » Vous pouvez modifier votre demande et l’envoyer à nouveau.`,
        button: 'Voir ma demande',
        link,
      };
    case 'CHANGES_REQUESTED':
      return {
        subject: `Un complément pour ${shopName}`,
        line: `L’équipe Binah Shelf a besoin d’un complément pour valider ${shopName} : « ${note ?? ''} » Modifiez votre demande, puis envoyez-la à nouveau.`,
        button: 'Modifier ma demande',
        link,
      };
  }
}
