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
  // Review round 1: a number written in pieces joined by « , » is still a phone…
  ['Appelez-moi : 699, 12, 34, 56 !', 'phone'],
  ['699, 123, 456', 'phone'],
  ['6 99, 12 34 56', 'phone'],
  // … but not a list of round amounts, nor tomes counted one by one.
  ['Entre 150 000, 200 000 et 250 000 FCFA', 'ok'],
  ['Tomes 1, 2, 3, 4, 5, 6, 7, 8 et 9', 'ok'],
  ['Harry Potter 1.2.3.4.5.6.7.8', 'ok'],
  // Dates are not phones, alone or in a range.
  ['Parution 10/12/2024', 'ok'],
  ['édité le 24-12-2024', 'ok'],
  ['fermé du 24.12.2024', 'ok'],
  ['Fermé du 24/12/2024 au 02/01/2025', 'ok'],
  ['Fermé 24.12.2024 - 02.01.2025', 'ok'],
  ['achevé d’imprimer le 12/04/2018, 352 pages', 'ok'],
  ['Parution 2024-12-24', 'ok'],
  // Other separators between digits: dashes a phone or a word processor types, dots, colons…
  ['699–12–34–56', 'phone'],
  ['699—12—34—56', 'phone'],
  ['699‐12‐34‐56', 'phone'],
  ['699−12−34−56', 'phone'],
  ['699·12·34·56', 'phone'],
  ['699:12:34:56', 'phone'],
  ['699|12|34|56', 'phone'],
  ['699*12*34*56', 'phone'],
  ['699 12 34 + 56', 'phone'],
  // … and accents set on digits.
  ['6́9́9́ 1́2́ 3́4́ 5́6́', 'phone'],
  // More link domains, and full stops that are not ASCII.
  ['linktr.ee/page237', 'link'],
  ['monsite.store', 'link'],
  ['monblog.blog', 'link'],
  ['page237.dev', 'link'],
  ['libraire.ng', 'link'],
  ['monsite。cm', 'link'],
  ['monsite｡cm', 'link'],
  // An ISBN-10 written with spaces is not a phone.
  ['ISBN 2 07 036822 X', 'ok'],
  // Review round 2: a 10-digit number is an ISBN only after « ISBN » or in its four hyphenated groups.
  ['237 699 12 34 56', 'phone'],
  ['6991234567', 'phone'],
  ['WhatsApp 6 99 12 34 56 7 (sans le 7)', 'phone'],
  ['ISBN 699123456-7', 'phone'],
  // … a year or a date first does not clear the pieces after it…
  ['2024, 699, 12, 34, 56', 'phone'],
  ['2024, 6, 9, 9, 1, 2, 3, 4, 5, 6', 'phone'],
  ['24/12/2024, 699, 12, 34, 56', 'phone'],
  // … any short punctuation joins digits…
  ['appelez 699 ; 12 ; 34 ; 56', 'phone'],
  ['699;12;34;56', 'phone'],
  ['699 , 12 , 34 , 56', 'phone'],
  ["699'12'34'56", 'phone'],
  ['699~12~34~56', 'phone'],
  ['699#12#34#56', 'phone'],
  ['699 = 12 = 34 = 56', 'phone'],
  ['699&12&34&56', 'phone'],
  ['699%12%34%56', 'phone'],
  ['699^12^34^56', 'phone'],
  ['699\\12\\34\\56', 'phone'],
  ['699⁄12⁄34⁄56', 'phone'],
  ['699∕12∕34∕56', 'phone'],
  // … blank fillers and digits of other scripts are read too…
  ['6⠀9⠀9⠀1⠀2⠀3⠀4⠀5⠀6', 'phone'],
  ['699ㅤ123ㅤ456', 'phone'],
  ['699ﾠ123ﾠ456', 'phone'],
  ['❻❾❾❶❷❸❹❺❻', 'phone'],
  ['➅➈➈➀➁➂➃➄➅', 'phone'],
  ['٦٩٩١٢٣٤٥٦', 'phone'],
  ['६९९१२३४५६', 'phone'],
  // … opening hours are one or two ranges in the order of the day…
  ['Ouvert 6.55-12.34-5.56', 'phone'],
  ['Ouvert 08.00-12.00 / 14.00-18.00', 'ok'],
  // … emails written with spaces or without their domain, links with a path, social handles…
  ['page237 @ gmail . com', 'email'],
  ['écrivez page237@gmail', 'email'],
  ['goo.gl/abc', 'link'],
  ['bit.do/abc', 'link'],
  ['monsite.ci', 'link'],
  ['monsite.sn', 'link'],
  ['monsite⸳cm', 'link'],
  ['instagram : @page237', 'link'],
  ['tiktok @page237_cm', 'link'],
  ['facebook/page237', 'link'],
  ['Suivez-nous sur Instagram pour nos nouveautés', 'ok'],
  // … and a list of prices passes when its currency follows, a number cut in two does not.
  ['3 500, 4 500 F', 'ok'],
  ['69 912, 3 456 F', 'phone'],
  ['Collection Folio n° 1234, 1992', 'ok'],
  // Owner, 12/12/2026: book title, author and publisher, and the shop address, get the full guard;
  // the numbers they are written with stay accepted.
  ['Harry Potter à l’école des sorciers, tome 1', 'ok'],
  ['1984', 'ok'],
  ['Les 1001 nuits', 'ok'],
  ['Victor Hugo (1802-1885)', 'ok'],
  ['Éditions CLÉ, Yaoundé, 1975', 'ok'],
  ['Ville cruelle, WhatsApp 699 12 34 56', 'phone'],
  ['Mongo Beti, voir editions-beti.cm', 'link'],
  ['BP 1234 Yaoundé', 'ok'],
  ['B.P. 12345 Douala', 'ok'],
  ['Rue 1.839, en face de la pharmacie, à l’étage', 'ok'],
  ['Lot 245, Cité SIC, Bonamoussadi', 'ok'],
  ['Immeuble Kassap, 2e étage, porte 12, Akwa', 'ok'],
  ['Carrefour Warda, face Total, 3e rue à gauche', 'ok'],
  ['Rue 3.071, maison n° 45, Bastos', 'ok'],
  ['Lot 12, bloc 3, appartement 21, Mendong', 'ok'],
  ['BP 8023 Douala, rue Joffre n° 1245', 'ok'],
  ['Akwa, appelez 677 12 34 56 au portail', 'phone'],
  ['Bastos, écrivez à page237@gmail.com', 'email'],
];

/**
 * The shop name (owner, 12/12/2026): phones and emails are refused, a domain-like name stays
 * (« Librairie.cm »). Both copies of the rule run these with `kinds: ['phone', 'email']`.
 */
export const SHOP_NAME_GUARD_CASES: ReadonlyArray<readonly [string, 'phone' | 'email' | 'ok']> = [
  ['Librairie.cm', 'ok'],
  ['www.librairie.cm', 'ok'],
  ['Page 237', 'ok'],
  ['Les 3 Mousquetaires', 'ok'],
  ['Page 237 · 699 12 34 56', 'phone'],
  ['Librairie 6 77 12 34 56', 'phone'],
  ['Librairie contact@page237.cm', 'email'],
];
