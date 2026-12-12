import { parse, TYPE, type MessageFormatElement } from '@formatjs/icu-messageformat-parser';
import en from './messages/en.json' with { type: 'json' };
import fr from './messages/fr.json' with { type: 'json' };

type Catalogue = Record<string, Record<string, string>>;

/** The ICU arguments of a message, nested ones included (`{hasNote, select, yes {… {note}}}`), with their kind. */
function argumentsOf(elements: MessageFormatElement[], found = new Set<string>()): Set<string> {
  for (const element of elements) {
    if (element.type === TYPE.argument) found.add(`${element.value}:argument`);
    if (element.type === TYPE.select || element.type === TYPE.plural) {
      found.add(`${element.value}:${element.type === TYPE.select ? 'select' : 'plural'}`);
      for (const option of Object.values(element.options)) argumentsOf(option.value, found);
    }
  }
  return found;
}

const shape = (catalogue: Catalogue) =>
  Object.fromEntries(
    Object.entries(catalogue).flatMap(([key, parts]) => Object.entries(parts).map(([part, message]) => [`${key}.${part}`, [...argumentsOf(parse(message))].sort()])),
  );

describe('the mail catalogue (story 12-02, R4)', () => {
  it('fr and en have the same keys and arguments', () => {
    expect(shape(en as Catalogue)).toEqual(shape(fr as Catalogue));
  });

  it('every email has a subject, a line and a button, and nothing else', () => {
    for (const catalogue of [fr, en] as Catalogue[])
      for (const parts of Object.values(catalogue)) expect(Object.keys(parts).sort()).toEqual(['button', 'line', 'subject']);
  });

  it('no straight apostrophe: ICU would read it as a quote and drop text', () => {
    expect(JSON.stringify(fr).includes("'")).toBe(false);
    expect(JSON.stringify(en).includes("'")).toBe(false);
  });
});
