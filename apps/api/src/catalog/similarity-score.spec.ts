import { SIMILAR_MIN_SCORE, similarityScore } from './similar-references.js';

/*
 * The trigram similarities below were measured with pg_trgm on the normalised texts
 * (`similarity(binah_normalise(a), binah_normalise(b))`, 04/12/2026). The seller's similar-references
 * check went with story 04-07; the guichet (04-05) still scores duplicates with it until 04-08.
 */
const similar = (title: number, author: number) => similarityScore(title, author) >= SIMILAR_MIN_SCORE;

describe('similarityScore (story 04-04: similar references first)', () => {
  it('is 0–100, the title counting twice the author', () => {
    expect(similarityScore(1, 1)).toBe(100);
    expect(similarityScore(0, 0)).toBe(0);
    expect(similarityScore(1, 0)).toBe(67);
    expect(similarityScore(0, 1)).toBe(33);
  });

  it('finds a typo in the title, the same book written otherwise, a known title with its author written short', () => {
    // « Ville cruele », Eza Boto ↔ « Ville cruelle », Eza Boto
    expect(similarityScore(0.84615386, 1)).toBe(90);
    // « Une vie de boy » ↔ « Vie de boy », same author
    expect(similar(0.73333335, 1)).toBe(true);
    // « Le vieux nègre et la médaille », « F. Oyono » ↔ « Ferdinand Oyono »
    expect(similar(1, 0.4117647)).toBe(true);
  });

  it('leaves out books that only share a word, or only an author', () => {
    // « L'enfant noir », Camara Laye ↔ « L'enfant de sable », Tahar Ben Jelloun
    expect(similar(0.39130434, 0)).toBe(false);
    // « Sous l'orage », Seydou Badian ↔ « Ville cruelle », Eza Boto
    expect(similar(0, 0.045454547)).toBe(false);
    // Another book of the same author
    expect(similar(0, 1)).toBe(false);
    // « Le Petit Prince » ↔ « Le Prince », by someone else
    expect(similar(0.6666667, 0)).toBe(false);
  });
});
