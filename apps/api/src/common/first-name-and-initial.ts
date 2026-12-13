/**
 * « Aïcha N. »: the first name and the last word's initial; a single name stays as it is. How the
 * desk names an account (the ideas of story 10-01, the journal of story 10-02).
 */
export function firstNameAndInitial(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '';
  const first = words[0]!;
  if (words.length === 1) return first;
  const initial = [...words[words.length - 1]!][0]!.toLocaleUpperCase('fr');
  return `${first} ${initial}.`;
}
