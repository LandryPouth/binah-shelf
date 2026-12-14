import { OpenLibraryBudget } from '../../common/open-library/open-library-budget.js';
import { AccountAllowances } from './account-allowance.js';
import { AccountShareSpent, BookFactsUnavailable } from './book-facts-source.js';
import { OpenLibraryFacts } from './open-library-facts.js';

const ID = { contact: 'contact@example.org', version: '1.2.3' };
const ISBN = '9781544512280';
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const redirect = (location: string) => new Response(null, { status: 302, headers: { location } });

/** A played `fetch`: answers by exact URL, records every request. */
function played(answers: Record<string, () => Response | Promise<Response>>) {
  const calls: string[] = [];
  const send = (async (input: RequestInfo | URL) => {
    const url = input instanceof Request ? input.url : input.toString();
    calls.push(url);
    const answer = answers[url];
    return answer ? answer() : new Response(null, { status: 404 });
  }) as typeof fetch;
  return { send, calls };
}

const EDITION = {
  key: '/books/OL26975437M',
  title: "Can't Hurt Me",
  publishers: ['Lioncrest Publishing', 'Other'],
  publish_date: 'Dec 04, 2018',
  number_of_pages: 366,
  languages: [{ key: '/languages/eng' }],
  authors: [{ key: '/authors/OL7442410A' }, { key: '/authors/OL9999999A' }],
};
const known = () =>
  played({
    [`https://openlibrary.org/isbn/${ISBN}.json`]: () => redirect('/books/OL26975437M.json'),
    'https://openlibrary.org/books/OL26975437M.json': () => json(EDITION),
    'https://openlibrary.org/authors/OL7442410A.json': () => json({ name: 'David Goggins' }),
    'https://openlibrary.org/authors/OL9999999A.json': () => json({ name: ' Adam Skolnick ' }),
  });
const facts = (budget = new OpenLibraryBudget(50), send = known().send) => new OpenLibraryFacts(ID, budget, send);

describe('OpenLibraryFacts (story 15-07)', () => {
  it('3. reads the edition, then its authors: the facts, the title as given, the authors joined « A, B », its /books key', async () => {
    const { send, calls } = known();
    expect(await facts(undefined, send).find(ISBN)).toEqual({
      sourceId: '/books/OL26975437M',
      facts: { title: "Can't Hurt Me", author: 'David Goggins, Adam Skolnick', publisher: 'Lioncrest Publishing', publishedYear: 2018, pages: 366, language: 'en' },
    });
    expect(calls).toEqual([
      `https://openlibrary.org/isbn/${ISBN}.json`,
      'https://openlibrary.org/books/OL26975437M.json',
      'https://openlibrary.org/authors/OL7442410A.json',
      'https://openlibrary.org/authors/OL9999999A.json',
    ]);
  });

  it('the title is kept exactly as the source gives it (never translated nor re-cased)', async () => {
    const { send } = played({
      [`https://openlibrary.org/isbn/${ISBN}.json`]: () => json({ ...EDITION, title: 'une vie de BOY', authors: [{ key: '/authors/OL1A' }] }),
      'https://openlibrary.org/authors/OL1A.json': () => json({ name: 'Ferdinand Oyono' }),
    });
    expect((await facts(undefined, send).find(ISBN))?.facts.title).toBe('une vie de BOY');
  });

  it('at most 3 authors are asked', async () => {
    const authors = [1, 2, 3, 4].map((n) => ({ key: `/authors/OL${n}A` }));
    const answers: Record<string, () => Response> = { [`https://openlibrary.org/isbn/${ISBN}.json`]: () => json({ ...EDITION, authors }) };
    for (const n of [1, 2, 3, 4]) answers[`https://openlibrary.org/authors/OL${n}A.json`] = () => json({ name: `Author ${n}` });
    const { send, calls } = played(answers);
    expect((await facts(undefined, send).find(ISBN))?.facts.author).toBe('Author 1, Author 2, Author 3');
    expect(calls.filter((url) => url.includes('/authors/'))).toHaveLength(3);
  });

  it('4. a fact the source does not give, or out of its bounds, is null', async () => {
    const { send } = played({
      [`https://openlibrary.org/isbn/${ISBN}.json`]: () =>
        json({ key: '/books/OL1M', title: 'T', authors: [{ key: '/authors/OL1A' }], publish_date: 'circa 1300', number_of_pages: 0, languages: [{ key: '/languages/eng' }, { key: '/languages/fre' }] }),
      'https://openlibrary.org/authors/OL1A.json': () => json({ name: 'A' }),
    });
    expect((await facts(undefined, send).find(ISBN))?.facts).toEqual({ title: 'T', author: 'A', publisher: null, publishedYear: null, pages: null, language: null });
    const { send: big } = played({
      [`https://openlibrary.org/isbn/${ISBN}.json`]: () => json({ key: '/books/OL1M', title: 'T', authors: [{ key: '/authors/OL1A' }], publish_date: `${new Date().getFullYear() + 2}`, number_of_pages: 10_001 }),
      'https://openlibrary.org/authors/OL1A.json': () => json({ name: 'A' }),
    });
    expect((await facts(undefined, big).find(ISBN))?.facts).toMatchObject({ publishedYear: null, pages: null });
  });

  it('5. unknown (404), no title, or no author: null', async () => {
    expect(await facts(undefined, played({}).send).find(ISBN)).toBeNull();
    const noAuthor = played({ [`https://openlibrary.org/isbn/${ISBN}.json`]: () => json({ ...EDITION, authors: [] }) });
    expect(await facts(undefined, noAuthor.send).find(ISBN)).toBeNull();
    const nameless = played({
      [`https://openlibrary.org/isbn/${ISBN}.json`]: () => json({ ...EDITION, authors: [{ key: '/authors/OL1A' }] }),
      'https://openlibrary.org/authors/OL1A.json': () => json({}),
    });
    expect(await facts(undefined, nameless.send).find(ISBN)).toBeNull();
    const untitled = played({ [`https://openlibrary.org/isbn/${ISBN}.json`]: () => json({ ...EDITION, title: '  ' }) });
    expect(await facts(undefined, untitled.send).find(ISBN)).toBeNull();
  });

  it('6. budget spent, a server error, a network error or a deadline: unavailable, no request past the budget', async () => {
    const { send, calls } = known();
    await expect(facts({ take: () => false } as unknown as OpenLibraryBudget, send).find(ISBN)).rejects.toBeInstanceOf(BookFactsUnavailable);
    expect(calls).toEqual([]);
    for (const status of [403, 429, 500]) {
      const { send: failing } = played({ [`https://openlibrary.org/isbn/${ISBN}.json`]: () => new Response('x', { status }) });
      await expect(facts(undefined, failing).find(ISBN)).rejects.toBeInstanceOf(BookFactsUnavailable);
    }
    const down = (() => Promise.reject(new Error('ECONNRESET'))) as typeof fetch;
    await expect(facts(undefined, down).find(ISBN)).rejects.toBeInstanceOf(BookFactsUnavailable);
    const slow = ((_url: unknown, init?: RequestInit) =>
      new Promise((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('aborted'))))) as typeof fetch;
    await expect(facts(undefined, slow).find(ISBN, AbortSignal.timeout(20))).rejects.toBeInstanceOf(BookFactsUnavailable);
  });

  it('6. the budget counts each request: past it in the middle, unavailable', async () => {
    await expect(facts(new OpenLibraryBudget(2)).find(ISBN)).rejects.toBeInstanceOf(BookFactsUnavailable);
  });

  it('15. only a valid ISBN-13 is put in a URL; an ISBN-10 or a wrong check digit never leaves', async () => {
    const { send, calls } = known();
    for (const bad of ['1544512287', '9781544512281', '97815445122800', "978154451228'", '../books/OL1M'])
      await expect(facts(undefined, send).find(bad)).rejects.toThrow('ISBN-13');
    expect(calls).toEqual([]);
  });

  it('15. a redirect to another host, scheme or path is refused: unavailable (UNKNOWN, never stored as none), nothing else asked', async () => {
    for (const location of ['https://evil.example/books/OL1M.json', 'http://openlibrary.org/books/OL1M.json', '/works/OL77W.json', '//evil.example/books/OL1M.json']) {
      const { send, calls } = played({ [`https://openlibrary.org/isbn/${ISBN}.json`]: () => redirect(location) });
      await expect(facts(undefined, send).find(ISBN)).rejects.toBeInstanceOf(BookFactsUnavailable);
      expect(calls).toHaveLength(1);
    }
  });

  it('15. a merged record pointing elsewhere is refused too: unavailable', async () => {
    const { send, calls } = played({
      [`https://openlibrary.org/isbn/${ISBN}.json`]: () => json({ type: { key: '/type/redirect' }, location: 'https://evil.example/books/OL1M' }),
    });
    await expect(facts(undefined, send).find(ISBN)).rejects.toBeInstanceOf(BookFactsUnavailable);
    expect(calls).toHaveLength(1);
  });

  it('14-02. a source publisher holding contact details is dropped (null, so the seller types it); the rest is kept', async () => {
    for (const publisher of ['WhatsApp 6 99 99 99 99', 'Editions www.example.cm', 'contact@editions.cm']) {
      const { send } = played({
        [`https://openlibrary.org/isbn/${ISBN}.json`]: () => json({ ...EDITION, publishers: [publisher], authors: [{ key: '/authors/OL1A' }] }),
        'https://openlibrary.org/authors/OL1A.json': () => json({ name: 'David Goggins' }),
      });
      const found = await facts(undefined, send).find(ISBN);
      expect(found?.facts.publisher).toBeNull();
      expect(found?.facts.title).toBe("Can't Hurt Me");
    }
  });

  it('14-02. a source title or author holding contact details: nothing found (the seller types the sheet)', async () => {
    const withTitle = played({
      [`https://openlibrary.org/isbn/${ISBN}.json`]: () => json({ ...EDITION, title: 'Appelez le 6 99 99 99 99', authors: [{ key: '/authors/OL1A' }] }),
      'https://openlibrary.org/authors/OL1A.json': () => json({ name: 'David Goggins' }),
    });
    expect(await facts(undefined, withTitle.send).find(ISBN)).toBeNull();
    const withAuthor = played({
      [`https://openlibrary.org/isbn/${ISBN}.json`]: () => json({ ...EDITION, authors: [{ key: '/authors/OL1A' }, { key: '/authors/OL2A' }] }),
      'https://openlibrary.org/authors/OL1A.json': () => json({ name: 'David Goggins' }),
      'https://openlibrary.org/authors/OL2A.json': () => json({ name: 'see https://evil.example' }),
    });
    expect(await facts(undefined, withAuthor.send).find(ISBN)).toBeNull();
  });

  it('15. an author key not of the shape /authors/OL…A is never fetched', async () => {
    const { send, calls } = played({
      [`https://openlibrary.org/isbn/${ISBN}.json`]: () =>
        json({ ...EDITION, authors: [{ key: 'https://evil.example/authors/OL1A' }, { key: '/authors/../admin' }, { key: '/authors/OL5A' }] }),
      'https://openlibrary.org/authors/OL5A.json': () => json({ name: 'Real Author' }),
    });
    expect((await facts(undefined, send).find(ISBN))?.facts.author).toBe('Real Author');
    expect(calls.every((url) => url.startsWith('https://openlibrary.org/'))).toBe(true);
    expect(calls.filter((url) => url.includes('/authors/'))).toEqual(['https://openlibrary.org/authors/OL5A.json']);
  });

  it('review P1: each request takes from the asking account\'s share first; past it, unavailable, and the process\'s budget is left for others', async () => {
    const budget = new OpenLibraryBudget(50);
    const allowances = new AccountAllowances(5);
    const { send, calls } = known();
    // One lookup is 4 requests: the second one stops at the 5th, unavailable.
    expect(await facts(budget, send).find(ISBN, undefined, allowances.for('a'))).not.toBeNull();
    // Review round 2 (P2): the account's own share, told apart from the source being down.
    await expect(facts(budget, send).find(ISBN, undefined, allowances.for('a'))).rejects.toBeInstanceOf(AccountShareSpent);
    expect(calls).toHaveLength(5);
    // The process's budget spent is not the account's share.
    await expect(facts(new OpenLibraryBudget(0), send).find(ISBN, undefined, allowances.for('c'))).rejects.not.toBeInstanceOf(AccountShareSpent);
    // Another account still has its share.
    expect(await facts(budget, send).find(ISBN, undefined, allowances.for('b'))).not.toBeNull();
  });

  it('not configured (no contact): nothing is ever sent', async () => {
    const { send, calls } = known();
    const source = new OpenLibraryFacts({ contact: null, version: '1' }, new OpenLibraryBudget(50), send);
    expect(source.configured).toBe(false);
    await expect(source.find(ISBN)).rejects.toBeInstanceOf(BookFactsUnavailable);
    expect(calls).toEqual([]);
  });
});
