import { describe, expect, it } from 'vitest';
import { shopDecisionMail } from './shop-decision-mail.js';

const env = { FRONTEND_URL: 'https://binah.example,https://www.binah.example' } as NodeJS.ProcessEnv;

describe('the decision emails (story 03-04)', () => {
  it('approval: the shop is online, the note quoted when there is one, a link to the seller space', () => {
    expect(shopDecisionMail('APPROVED', 'Le Baobab', null, env)).toEqual({
      subject: 'Votre boutique Le Baobab est validée',
      line: 'Bonne nouvelle : l’équipe Binah Shelf a validé Le Baobab. Votre boutique est en ligne, vous pouvez ajouter vos livres.',
      button: 'Ouvrir mon espace libraire',
      link: 'https://binah.example/sell/onboarding',
    });
    expect(shopDecisionMail('APPROVED', 'Le Baobab', 'Vue sur place.', env).line).toBe(
      'Bonne nouvelle : l’équipe Binah Shelf a validé Le Baobab. Votre boutique est en ligne, vous pouvez ajouter vos livres. Note de l’équipe : « Vue sur place. »',
    );
  });

  it('change request: the note, and what to do next', () => {
    expect(shopDecisionMail('CHANGES_REQUESTED', 'Mama Rose', 'Précisez le repère.', env)).toEqual({
      subject: 'Un complément pour Mama Rose',
      line: 'L’équipe Binah Shelf a besoin d’un complément pour valider Mama Rose : « Précisez le repère. » Modifiez votre demande, puis envoyez-la à nouveau.',
      button: 'Modifier ma demande',
      link: 'https://binah.example/sell/onboarding',
    });
  });

  it('refusal: the reason, and that the owner may send again', () => {
    expect(shopDecisionMail('REFUSED', 'Mama Rose', 'Le RCCM est illisible.', env)).toMatchObject({
      subject: 'Votre demande pour Mama Rose n’est pas retenue',
      line: 'L’équipe Binah Shelf ne peut pas valider Mama Rose pour l’instant. La raison : « Le RCCM est illisible. » Vous pouvez modifier votre demande et l’envoyer à nouveau.',
      button: 'Voir ma demande',
    });
  });
});
