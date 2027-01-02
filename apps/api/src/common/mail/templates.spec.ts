import { composeMail, MAIL_CATALOGUES, MAIL_LOCALES, recipientLocale, webLink } from './templates.js';

describe('webLink (story 12-02, R5)', () => {
  const env = { FRONTEND_URL: 'https://binah.cm, https://www.binah.cm' } as NodeJS.ProcessEnv;

  it('webLink always carries the locale prefix', () => {
    expect(webLink('/sell/onboarding', 'fr', { env })).toBe('https://binah.cm/fr/sell/onboarding');
    expect(webLink('/reset-password', 'en', { env, query: { token: 'a b&c' } })).toBe('https://binah.cm/en/reset-password?token=a+b%26c');
    expect(webLink('/', 'en', { env })).toBe('https://binah.cm/en');
    expect(webLink('/login', 'fr', { origin: 'http://localhost:3300' })).toBe('http://localhost:3300/fr/login');
    expect(webLink('/login', 'fr', { env: {} })).toBe('http://localhost:3000/fr/login');
  });

  it('no email link is unprefixed: every key in every language, with a link built by webLink', () => {
    for (const locale of MAIL_LOCALES)
      for (const key of Object.keys(MAIL_CATALOGUES.fr) as (keyof typeof MAIL_CATALOGUES.fr)[]) {
        const mail = composeMail('a@b.c', locale, { key, params: { provider: 'Google', shop: 'Le Baobab', note: 'n', hasNote: 'yes', number: '+237 6•• •• •• 21', date: '12 déc. 2026', count: '2', refs: 'BNH-1612-0042', amount: '2 000 F', solde: '13 690 F', cash: '15 690 F', gone: 'some', paid: '5 000 F', direction: 'less', way: 'out', underWay: '4 999 F', unbooked: 1, stray: 0, payouts: 2, failure: 'refused' }, link: webLink('/login', locale, { env }) });
        expect(mail.link.startsWith(`https://binah.cm/${locale}/`)).toBe(true);
        expect(mail.html).toContain(`<html lang="${locale}">`);
        expect(mail.text).toContain(mail.link);
      }
  });
});

describe('recipientLocale (story 12-02, R4)', () => {
  it('the account language first, then the request one, then French', () => {
    expect(recipientLocale('en', 'fr')).toBe('en');
    expect(recipientLocale(null, 'en')).toBe('en');
    expect(recipientLocale(undefined, undefined)).toBe('fr');
    expect(recipientLocale(null, null)).toBe('fr');
  });
});

describe('composeMail per locale', () => {
  it('English: subject, line, button and `<html lang="en">`; French: the French ones', () => {
    const en = composeMail('a@b.c', 'en', { key: 'socialLink', params: { provider: 'Facebook' }, link: 'https://binah.cm/en/complete-email?token=t' });
    expect(en.subject).toBe('Finish signing in with Facebook');
    expect(en.text).toContain('Confirm my address: https://binah.cm/en/complete-email?token=t');
    expect(en.html).toContain('<html lang="en">');
    expect(en.locale).toBe('en');
    const fr = composeMail('a@b.c', 'fr', { key: 'socialLink', params: { provider: 'Facebook' }, link: 'https://binah.cm/fr/complete-email?token=t' });
    expect(fr.subject).toBe('Terminer votre connexion avec Facebook');
    expect(fr.text).toContain('Confirmer mon adresse : https://binah.cm/fr/complete-email?token=t');
    expect(fr.html).toContain('<html lang="fr">');
  });

  it('a parameter holding ICU syntax or HTML stays plain text', () => {
    const mail = composeMail('a@b.c', 'en', { key: 'shopRefused', params: { shop: '{x} <i>', note: "it's {y}" }, link: 'https://binah.cm/en/sell/onboarding' });
    expect(mail.subject).toBe('Your request for {x} <i> is not accepted');
    expect(mail.text).toContain('“it\'s {y}”');
    expect(mail.html).toContain('{x} &lt;i&gt;');
  });
});
