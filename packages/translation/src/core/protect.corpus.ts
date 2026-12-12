/**
 * What `protect` must keep from the provider (story 12-05, R1): each case's `text`, and the
 * pieces (`kept`) that must reach the provider as tags and come back unchanged. Written before
 * `protect`; a case `protect` cannot handle stays here, red, until it does.
 */
export type ProtectCase = { name: string; text: string; kept: string[] };

export const PROTECT_CORPUS: readonly ProtectCase[] = [
  {
    name: "the story's sentence: a phone, an email and an amount",
    text: "Appelez le 6 99 12 34 56 ou écrivez à page237@mail.cm, 7 500 F",
    kept: ["6 99 12 34 56", "page237@mail.cm", "7 500 F"],
  },
  { name: "a Cameroon number with its country code", text: "WhatsApp : +237 699 12 34 56, merci.", kept: ["+237 699 12 34 56"] },
  { name: "a 9-digit mobile written in one piece", text: "Mon numéro 699123456 le soir", kept: ["699123456"] },
  { name: "a mobile with dots", text: "Joignable au 6.99.12.34.56.", kept: ["6.99.12.34.56"] },
  { name: "a Camtel landline", text: "Librairie : 222 23 45 67", kept: ["222 23 45 67"] },
  { name: "an international number (E.164)", text: "Depuis Paris : +33 6 12 34 56 78", kept: ["+33 6 12 34 56 78"] },
  { name: "a 00 international prefix", text: "Appeler le 00237 699123456", kept: ["00237 699123456"] },
  { name: "an email in capitals", text: "Écrire à Contact.Page237@Gmail.COM pour réserver", kept: ["Contact.Page237@Gmail.COM"] },
  { name: "a link with https", text: "Voir https://exemple.cm/livres?id=3&x=1 pour plus", kept: ["https://exemple.cm/livres?id=3&x=1"] },
  { name: "a link with www", text: "Catalogue sur www.page237.cm, à bientôt", kept: ["www.page237.cm"] },
  { name: "a bare domain", text: "Commandez sur monsite.cm directement", kept: ["monsite.cm"] },
  { name: "a short WhatsApp link", text: "Écrivez-moi sur wa.me/237699123456 maintenant", kept: ["wa.me/237699123456"] },
  { name: "an amount in FCFA with dots", text: "Prix ferme : 150.000 FCFA le lot", kept: ["150.000 FCFA"] },
  { name: "an amount glued to FCFA", text: "Seulement 2500FCFA", kept: ["2500FCFA"] },
  { name: "an amount in XAF", text: "Valeur 12 000 XAF", kept: ["12 000 XAF"] },
  { name: "an amount with a no-break space", text: "Payé 7 500 F hier", kept: ["7 500 F"] },
  { name: "markup-like text stays text", text: "Édition <b>rare</b> & annotée, 3 500 F", kept: ["3 500 F"] },
  { name: "nothing to protect", text: "Très bon état, couverture souple, annoté au crayon.", kept: [] },
  { name: "a mobile with dashes", text: "Appelez le 699-12-34-56 après 18 h", kept: ["699-12-34-56"] },
  { name: "a country code and dashes", text: "WhatsApp +237-699-12-34-56 seulement", kept: ["+237-699-12-34-56"] },
  { name: "a country code without a plus", text: "Tél 237699123456 le matin", kept: ["237699123456"] },
  { name: "a country code without a plus, spaced", text: "Tél 237 699 12 34 56 le matin", kept: ["237 699 12 34 56"] },
  { name: "a mobile with non-breaking hyphens", text: "Numéro 6\u201199\u201112\u201134\u201156 svp", kept: ["6\u201199\u201112\u201134\u201156"] },
  { name: "a mobile with no-break spaces", text: "Numéro 6\u00a099\u00a012\u00a034\u00a056 svp", kept: ["6\u00a099\u00a012\u00a034\u00a056"] },
  { name: "a mobile with narrow no-break spaces", text: "Numéro 699\u202f12\u202f34\u202f56 svp", kept: ["699\u202f12\u202f34\u202f56"] },
  { name: "an amount in francs", text: "Prix 7 500 francs le tome", kept: ["7 500 francs"] },
  { name: "an amount in frs", text: "Seulement 7500 frs", kept: ["7500 frs"] },
  { name: "a year and a tome number are not phones", text: "Édition de 1998, tome 2, 320 pages", kept: [] },
  { name: "an ISBN is not a phone", text: "ISBN 978-2-07-036822-8", kept: [] },
  { name: "a 10-digit ISBN starting with 2 is not a phone", text: "ISBN 2-07-036822-8", kept: [] },
];
