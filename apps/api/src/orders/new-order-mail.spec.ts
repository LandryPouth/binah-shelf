import { type NewOrderFacts, newOrderMail } from './new-order-mail.js';

const ENV = { FRONTEND_URL: 'https://binah.example' } as NodeJS.ProcessEnv;

/** Paid 15:00 in Douala (UTC+1), to accept before 17:00. */
function facts(over: Partial<NewOrderFacts> = {}): NewOrderFacts {
  return {
    ref: 'BNH-1212-0042',
    mode: 'CUSTOMER_PICKUP',
    district: null,
    payoutXaf: 123_500,
    paidAt: new Date('2026-12-12T14:00:00Z'),
    acceptBy: new Date('2026-12-12T16:00:00Z'),
    items: [{ title: 'Petit Pays', language: null, quantity: 1 }],
    ...over,
  };
}

describe('newOrderMail (story 14-05)', () => {
  it('one book: singular, totals grouped per language, the hour in Douala', () => {
    const fr = newOrderMail(facts(), 'fr', ENV);
    expect(fr.subject).toBe('Nouvelle commande BNH-1212-0042 · 1 livre · 123 500 F pour vous');
    expect(fr.line).toBe('Nouvelle commande payée BNH-1212-0042 : Petit Pays. Retrait à la boutique. Pour vous : 123 500 F, à accepter avant 17 h.');
    expect(fr.link).toBe('https://binah.example/fr/seller/orders/BNH-1212-0042');
    const en = newOrderMail(facts(), 'en', ENV);
    expect(en.subject).toBe('New order BNH-1212-0042 · 1 book · 123,500 F for you');
    expect(en.line).toBe('New paid order BNH-1212-0042: Petit Pays. Pickup at the shop. For you: 123,500 F, to accept by 17:00.');
    expect(en.link).toBe('https://binah.example/en/seller/orders/BNH-1212-0042');
  });

  it('up to three titles, then « et N autres »; quantities count in the subject', () => {
    const items = [
      { title: 'A', language: null, quantity: 2 },
      { title: 'B', language: null, quantity: 1 },
      { title: 'C', language: null, quantity: 1 },
      { title: 'D', language: null, quantity: 1 },
      { title: 'E', language: null, quantity: 1 },
    ];
    expect(newOrderMail(facts({ items }), 'fr', ENV).subject).toContain('· 6 livres ·');
    expect(newOrderMail(facts({ items }), 'fr', ENV).line).toContain(': A (×2), B, C et 2 autres.');
    expect(newOrderMail(facts({ items: items.slice(0, 4) }), 'fr', ENV).line).toContain(': A (×2), B, C et 1 autre.');
    expect(newOrderMail(facts({ items }), 'en', ENV).line).toContain(': A (×2), B, C and 2 more.');
  });

  it('a deadline on the next day says « demain », minutes when not on the hour', () => {
    const late = facts({ paidAt: new Date('2026-12-12T22:30:00Z'), acceptBy: new Date('2026-12-13T08:15:00Z') });
    expect(newOrderMail(late, 'fr', ENV).line).toContain('à accepter avant demain 9 h 15.');
    expect(newOrderMail(late, 'en', ENV).line).toContain('to accept by 9:15 tomorrow.');
  });

  it('names each copy’s language only when it is not the owner’s, with its quantity (story 15-15, criterion 9)', () => {
    const items = [
      { title: 'Deep Work', language: 'fr', quantity: 1 },
      { title: 'Deep Work', language: 'en', quantity: 1 },
    ];
    expect(newOrderMail(facts({ items }), 'fr', ENV).line).toContain(': Deep Work, Deep Work (anglais).');
    expect(newOrderMail(facts({ items }), 'en', ENV).line).toContain(': Deep Work (French), Deep Work.');
    const two = [{ title: 'Deep Work', language: 'en', quantity: 2 }];
    expect(newOrderMail(facts({ items: two }), 'fr', ENV).line).toContain(': Deep Work (anglais, ×2).');
    expect(newOrderMail(facts({ items: two }), 'en', ENV).line).toContain(': Deep Work (×2).');
  });

  it('delivery line says « Livraison », never a courier', () => {
    for (const locale of ['fr', 'en'] as const) {
      const mail = newOrderMail(facts({ mode: 'SELLER_DELIVERY', district: 'Bastos' }), locale, ENV);
      expect(mail.line).toContain(locale === 'fr' ? 'Livraison à Bastos.' : 'Delivery to Bastos.');
      expect(Object.values(mail).join('\n')).not.toMatch(/coursier|courier|partenaire|partner|livreur/i);
    }
  });

  it('a delivery names its district, nothing else of the buyer', () => {
    expect(newOrderMail(facts({ mode: 'SELLER_DELIVERY', district: 'Bastos' }), 'fr', ENV).line).toContain('Livraison à Bastos.');
    expect(newOrderMail(facts({ mode: 'SELLER_DELIVERY', district: 'Bastos' }), 'en', ENV).line).toContain('Delivery to Bastos.');
    expect(newOrderMail(facts({ mode: 'SELLER_DELIVERY', district: null }), 'fr', ENV).line).toContain('. Livraison. Pour vous');
  });
});
