import { isbn13Of } from './isbn.js';

describe('isbn13Of (story 04-04: ISBN-10 or ISBN-13, checksum checked, stored as 13 digits)', () => {
  it('keeps a valid ISBN-13 as its digits, separators dropped', () => {
    expect(isbn13Of('9782708701236')).toBe('9782708701236');
    expect(isbn13Of('978-2-7087-0123-6')).toBe('9782708701236');
    expect(isbn13Of(' 978 2 7087 0123 6 ')).toBe('9782708701236');
    expect(isbn13Of('9791032000014')).toBe('9791032000014');
  });

  it('turns a valid ISBN-10 into its ISBN-13 (978 prefix, new check digit)', () => {
    expect(isbn13Of('2708701231')).toBe('9782708701236');
    expect(isbn13Of('2-7087-0123-1')).toBe('9782708701236');
    expect(isbn13Of('0306406152')).toBe('9780306406157');
  });

  it('accepts an ISBN-10 ending in X (check value 10), upper or lower case', () => {
    expect(isbn13Of('080442957X')).toBe('9780804429573');
    expect(isbn13Of('0-8044-2957-x')).toBe('9780804429573');
  });

  it('refuses a wrong checksum', () => {
    expect(isbn13Of('9782708701231')).toBeNull();
    expect(isbn13Of('2708701230')).toBeNull();
    expect(isbn13Of('0804429578')).toBeNull();
  });

  it('refuses an ISBN-13 outside 978/979 and placeholders of zeros (review 04-04)', () => {
    // A valid EAN-13 check digit, but not a book's.
    expect(isbn13Of('4006381333931')).toBeNull();
    expect(isbn13Of('0000000000000')).toBeNull();
    expect(isbn13Of('9780000000002')).toBeNull();
    expect(isbn13Of('9790000000001')).toBeNull();
    // 0000000000 passes the ISBN-10 checksum (0 mod 11): refused as a placeholder.
    expect(isbn13Of('0000000000')).toBeNull();
    expect(isbn13Of('000-000-000-0')).toBeNull();
  });

  it('refuses anything else', () => {
    for (const bad of ['', '123', '97827087012366', 'X804429570', '978270870123X', '2708701231X', 'abcdefghij', '９７８２７０８７０１２３１', '978_2708701236'])
      expect(isbn13Of(bad), bad).toBeNull();
  });
});
