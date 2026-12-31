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
 * Whether the operator's holder name is the account owner's (story 08-05): every word of the
 * shorter name is in the longer, in any order, with at least two words; a name of one word must be
 * equal. « No » never pays anybody by itself: it sends the number to the admin.
 */
export function holderMatches(account: string, holder: string): boolean {
  const [shorter, longer] = [words(account), words(holder)].sort((a, b) => a.size - b.size) as [Set<string>, Set<string>];
  if (shorter.size === 0) return false;
  if (shorter.size === 1 && longer.size !== 1) return false;
  return [...shorter].every((word) => longer.has(word));
}
