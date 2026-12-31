/** The words of a name: accents, case, punctuation and repetitions aside. */
const words = (name: string): Set<string> =>
  new Set(
    name
      .normalize('NFKD')
      .replace(/\p{Diacritic}/gu, '')
      .toUpperCase()
      .split(/[^\p{Letter}]+/u)
      // Titles the operator may write before a name.
      .filter((word) => word && !['M', 'MR', 'MME', 'MLLE', 'MRS', 'MS'].includes(word)),
  );

/**
 * Whether the operator's holder name is the shop owner's (story 08-05): every word of the
 * shorter name is in the longer, in any order, with at least two words; a name of one word must be
 * equal. « No » never pays anybody by itself: it sends the number to the admin.
 */
export function holderMatches(account: string, holder: string): boolean {
  const [shorter, longer] = [words(account), words(holder)].sort((a, b) => a.size - b.size) as [Set<string>, Set<string>];
  if (shorter.size === 0) return false;
  if (shorter.size === 1 && longer.size !== 1) return false;
  return [...shorter].every((word) => longer.has(word));
}

/** The same words, whatever their order, accents or case. */
export function sameName(one: string, other: string): boolean {
  const [a, b] = [words(one), words(other)];
  return a.size === b.size && [...a].every((word) => b.has(word));
}

/**
 * Why the shop's « Oui » is not enough, or null (review round 1): the holder is compared with the
 * owner's name recorded at the shop's approval (`approved`), never with the account's name, which a
 * stolen session can edit. A name changed since, or none recorded, goes to the admin.
 */
export function nameReview(account: string | null, approved: string | null, holder: string): 'NAME_CHANGED' | 'NAME_MISMATCH' | null {
  if (account === null || approved === null) return 'NAME_MISMATCH';
  if (!sameName(account, approved)) return 'NAME_CHANGED';
  return holderMatches(approved, holder) ? null : 'NAME_MISMATCH';
}
