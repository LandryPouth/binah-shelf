/**
 * The cases of the contact-details guard (story 14-02): the general ones, extended with the
 * numbers a book is described with. One list for both copies of the rule: the API's
 * (`apps/api/src/common/text-guard/text-guard.ts`, which decides) and the web's
 * (`apps/web/lib/plain-text-guard.ts`, which warns while typing). Both specs run every case.
 */
export type TextGuardReason = 'html' | 'email' | 'link' | 'phone' | 'tooLong';

export const TEXT_GUARD_CASES: ReadonlyArray<readonly [string, TextGuardReason | 'ok']> = [
  // General cases: phones, links, emails, HTML, amounts and years.
  ['appelez le 699 12 34 56', 'phone'],
  ['06.99.12.34.56', 'phone'],
  ['699-12-34-56', 'phone'],
  ['+237 699 12 34 56', 'phone'],
  ['00237699123456', 'phone'],
  ['contactez-moi au (237) 6 99 12 34 56', 'phone'],
  ['69912345678', 'phone'],
  ['www.monsite.cm', 'link'],
  ['https://wa.me/237699123456', 'link'],
  ['voir monsite.com pour mes livres', 'link'],
  ['écrivez à jean@exemple.cm', 'email'],
  ['<b>gras</b>', 'html'],
  ['<script>alert(1)</script>', 'html'],
  ['450 000 FCFA depuis 2019', 'ok'],
  ['Entre 150 000/200 000 FCFA', 'ok'],
  ['699 12 34 56 - 699 12 34 57 FCFA', 'phone'],
  ['300 000 - 699123456 FCFA', 'phone'],
  ['de 2019 à 2024, 120 ventes', 'ok'],
  ['Bonjour.Merci de votre visite', 'ok'],
  ['5 < 10 et 12 > 3', 'ok'],
  ['Spécialiste de Bonamoussadi et Akwa', 'ok'],
  ['699 12 34 56 FCFA', 'phone'],
  ['699123456 €', 'phone'],
  ['６９９１２３４５６', 'phone'],
  ['699​12​34​56', 'phone'],
  ['699,12,34,56', 'phone'],
  ['699_12_34_56', 'phone'],
  ['Années 2019-2024', 'ok'],
  ['1.200.000 FCFA', 'ok'],
  ['Appelez 699 123 456 F', 'phone'],
  ['699.123.456 F', 'phone'],
  ['69 912 - 3 456 F', 'phone'],
  ['Entre 37 500 et 45 000 FCFA', 'ok'],
  // binah: the spec's examples.
  ['Très bon état, appelez le 6 99 12 34 56', 'phone'],
  ['wa.me/237699123456', 'link'],
  ['www.page237.cm', 'link'],
  ['page237@gmail.com', 'email'],
  ['<b>promo</b>', 'html'],
  ['ISBN 978-2-07-036822-8, 2e édition 2019, 352 pages, 12 000 F', 'ok'],
  // binah: an ISBN is not a phone, with or without hyphens, with or without « ISBN ».
  ['ISBN 9782070368228', 'ok'],
  ['978-2-07-036822-8', 'ok'],
  ['Réédition 978 2 07 036822 8', 'ok'],
  ['ISBN 2-07-036822-X', 'ok'],
  ['ISBN-10 207036822X', 'ok'],
  ['ISBN 2-266-11156-6, poche', 'ok'],
  // … but a number that only looks like one, with a wrong check digit, still is a phone.
  ['978-2-07-036822-9', 'phone'],
  ['2-07-036822-5', 'phone'],
  ['0699123456', 'phone'],
  // binah: what a copy is described with.
  ['352 pages, 2e édition 2019', 'ok'],
  ['Édition de 1998, réimprimée en 2004 et 2019', 'ok'],
  ['Tome 3, 1re édition 1987, 12 000 F', 'ok'],
  ['Prix : 3 500 F', 'ok'],
  ['Collection Folio n° 1234, 1992', 'ok'],
  ['Tome 12, 2019, 352 pages', 'ok'],
  ['Lot de 3 tomes, 450 000 000 F', 'ok'],
  ['Lot de 3 tomes, 45 000 FCFA', 'ok'],
  // binah: shop hours are not phones.
  ['Lun – sam · 9 h – 19 h · dimanche fermé', 'ok'],
  ['Lun-Sam 08.00-19.00, dim 10.00-13.00', 'ok'],
  ['8h30 - 18h30 du lundi au samedi', 'ok'],
  ['Ouvert 08:00-19:00', 'ok'],
  // binah: the forms a seller would use to slip a number in.
  ['WhatsApp : 6 77 12 34 56', 'phone'],
  ['appelez +237699123456', 'phone'],
  ['joignable au 677-123-456 le soir', 'phone'],
  ['Écrivez-moi sur facebook.com/page237', 'link'],
  ['http://bit.ly/abc', 'link'],
];
