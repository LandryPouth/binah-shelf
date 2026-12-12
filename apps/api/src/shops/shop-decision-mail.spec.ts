import { describe, expect, it } from 'vitest';
import { composeMail, mailContent } from '../common/mail/templates.js';
import { shopDecisionMail } from './shop-decision-mail.js';

const env = { FRONTEND_URL: 'https://binah.example,https://www.binah.example' } as NodeJS.ProcessEnv;
const say = (...args: Parameters<typeof shopDecisionMail>) => mailContent(args[3], shopDecisionMail(...args));

describe('the decision emails (story 03-04)', () => {
  it('approval: the shop is online, the note quoted when there is one, a link to the seller space', () => {
    expect(say('APPROVED', 'Le Baobab', null, 'fr', env)).toEqual({
      subject: 'Votre boutique Le Baobab est validée',
      line: 'Bonne nouvelle : l’équipe Binah Shelf a validé Le Baobab. Votre boutique est en ligne, vous pouvez ajouter vos livres.',
      button: 'Ouvrir mon espace libraire',
      link: 'https://binah.example/fr/sell/onboarding',
    });
    expect(say('APPROVED', 'Le Baobab', 'Vue sur place.', 'fr', env).line).toBe(
      'Bonne nouvelle : l’équipe Binah Shelf a validé Le Baobab. Votre boutique est en ligne, vous pouvez ajouter vos livres. Note de l’équipe : « Vue sur place. »',
    );
  });

  it('change request: the note, and what to do next', () => {
    expect(say('CHANGES_REQUESTED', 'Mama Rose', 'Précisez le repère.', 'fr', env)).toEqual({
      subject: 'Un complément pour Mama Rose',
      line: 'L’équipe Binah Shelf a besoin d’un complément pour valider Mama Rose : « Précisez le repère. » Modifiez votre demande, puis envoyez-la à nouveau.',
      button: 'Modifier ma demande',
      link: 'https://binah.example/fr/sell/onboarding',
    });
  });

  it('refusal: the reason, and that the owner may send again', () => {
    expect(say('REFUSED', 'Mama Rose', 'Le RCCM est illisible.', 'fr', env)).toMatchObject({
      subject: 'Votre demande pour Mama Rose n’est pas retenue',
      line: 'L’équipe Binah Shelf ne peut pas valider Mama Rose pour l’instant. La raison : « Le RCCM est illisible. » Vous pouvez modifier votre demande et l’envoyer à nouveau.',
      button: 'Voir ma demande',
    });
  });
  it('a note typed without a full stop gets one, so the next sentence does not run on (review 12-02 round 1, P3)', () => {
    expect(say('REFUSED', 'Mama Rose', 'Le RCCM est illisible', 'fr', env).line).toBe(
      'L’équipe Binah Shelf ne peut pas valider Mama Rose pour l’instant. La raison : « Le RCCM est illisible. » Vous pouvez modifier votre demande et l’envoyer à nouveau.',
    );
    expect(say('CHANGES_REQUESTED', 'Mama Rose', 'Ajoutez une photo !', 'en', env).line).toContain('“Ajoutez une photo !” Edit');
    expect(say('REFUSED', 'Mama Rose', 'Illisible…', 'en', env).line).toContain('“Illisible…” You');
  });
});

describe('the decision emails in the owner’s language (story 12-02)', () => {
  it('en owner gets English mail: subject, line, button, `<html lang="en">`, a link under /en/', () => {
    const mail = composeMail('owner@example.com', 'en', shopDecisionMail('APPROVED', 'Le Baobab', 'Seen on site.', 'en', env));
    expect(mail.subject).toBe('Your shop Le Baobab is approved');
    expect(mail.text).toContain('Good news: the Binah Shelf team approved Le Baobab. Your shop is online, you can add your books. Note from the team: “Seen on site.”');
    expect(mail.text).toContain('Open my bookseller space: https://binah.example/en/sell/onboarding');
    expect(mail.html).toContain('<html lang="en">');
    expect(mail.link).toBe('https://binah.example/en/sell/onboarding');
  });
});
