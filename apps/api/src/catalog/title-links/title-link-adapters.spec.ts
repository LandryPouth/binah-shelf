import { OpenLibraryBudget } from '../../common/open-library/open-library-budget.js';
import { OpenLibraryTitleLinks } from './open-library-title-links.js';
import { titleLinksQuery, WikidataTitleLinks } from './wikidata-title-links.js';

const ID = { contact: 'contact@example.org', version: '1.2.3' };
const ISBN = '9782266261548';
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const redirect = (location: string) => new Response(null, { status: 302, headers: { location } });

/** A played `fetch`: answers by URL, records every request and its headers. */
function played(answers: Record<string, () => Response | Promise<Response>>) {
  const calls: Array<{ url: string; headers: Record<string, string> }> = [];
  const send = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : input.toString();
    calls.push({ url, headers: (init?.headers ?? {}) as Record<string, string> });
    const key = Object.keys(answers).find((prefix) => url.startsWith(prefix));
    return key ? answers[key]!() : new Response(null, { status: 404 });
  }) as typeof fetch;
  return { send, calls };
}

const BOY = { language: 'fr', title: 'Une vie de boy' };
const PRINCE = { language: 'fr', title: 'Le Petit Prince' };
const OWN = { key: '/books/OL1001M', title: 'Une vie de boy', languages: [{ key: '/languages/fre' }], isbn_13: [ISBN], works: [{ key: '/works/OL77W' }] };
const HOUSEBOY = { key: '/books/OL2002M', title: 'Houseboy', languages: [{ key: '/languages/eng' }], isbn_13: ['9780435907297'], works: [{ key: '/works/OL77W' }] };

describe('OpenLibraryTitleLinks (story 15-05)', () => {
  const openLibrary = () =>
    played({
      [`https://openlibrary.org/isbn/${ISBN}.json`]: () => redirect('/books/OL1001M.json'),
      'https://openlibrary.org/books/OL1001M.json': () => json(OWN),
      'https://openlibrary.org/works/OL77W/editions.json?limit=50': () => json({ entries: [OWN, HOUSEBOY] }),
    });

  it('reads the edition, then its work\'s editions, identified, one budget lookup per request', async () => {
    const { send, calls } = openLibrary();
    const budget = new OpenLibraryBudget(10);
    const links = await new OpenLibraryTitleLinks(ID, budget, send).linksFor(ISBN, BOY);
    expect(links).toEqual([{ title: 'Houseboy', language: 'en', source: 'OPEN_LIBRARY', sourceRef: 'OL2002M' }]);
    expect(calls.map((c) => c.url)).toEqual([
      `https://openlibrary.org/isbn/${ISBN}.json`,
      'https://openlibrary.org/books/OL1001M.json',
      'https://openlibrary.org/works/OL77W/editions.json?limit=50',
    ]);
    expect(calls.every((c) => c.headers['user-agent'] === 'BinahShelf/1.2.3 (+contact@example.org)')).toBe(true);
    // Three requests taken from the process's budget of 10.
    for (let i = 0; i < 7; i++) expect(budget.take()).toBe(true);
    expect(budget.take()).toBe(false);
  });

  it('4. the budget spent: UNKNOWN, and no request leaves', async () => {
    const { send, calls } = openLibrary();
    expect(await new OpenLibraryTitleLinks(ID, { take: () => false }, send).linksFor(ISBN, BOY)).toBe('UNKNOWN');
    expect(calls).toEqual([]);
  });

  it('4. no contact: not configured, no request leaves', async () => {
    const { send, calls } = openLibrary();
    const source = new OpenLibraryTitleLinks({ contact: null, version: '1' }, { take: () => true }, send);
    expect(source.configured).toBe(false);
    expect(await source.linksFor(ISBN, BOY)).toEqual([]);
    expect(calls).toEqual([]);
  });

  it('no such ISBN: no link; a server error, a 403, a 429 or a network error: UNKNOWN', async () => {
    expect(await new OpenLibraryTitleLinks(ID, { take: () => true }, played({}).send).linksFor(ISBN, BOY)).toEqual([]);
    for (const status of [403, 429, 500, 503]) {
      const { send } = played({ 'https://openlibrary.org/': () => new Response('x', { status }) });
      expect(await new OpenLibraryTitleLinks(ID, { take: () => true }, send).linksFor(ISBN, BOY)).toBe('UNKNOWN');
    }
    const down = (() => Promise.reject(new Error('ECONNRESET'))) as typeof fetch;
    expect(await new OpenLibraryTitleLinks(ID, { take: () => true }, down).linksFor(ISBN, BOY)).toBe('UNKNOWN');
  });

  it('a redirect to another host or another path is not followed: UNKNOWN, asked again later (15-07 review P2: never « none »)', async () => {
    for (const location of ['https://evil.example/books/OL1M.json', 'http://openlibrary.org/books/OL1M.json', '/works/OL77W.json']) {
      const { send, calls } = played({ 'https://openlibrary.org/isbn/': () => redirect(location) });
      expect(await new OpenLibraryTitleLinks(ID, { take: () => true }, send).linksFor(ISBN, BOY)).toBe('UNKNOWN');
      expect(calls).toHaveLength(1);
    }
  });

  it('P2-1: the title links never take the covers\' half of the budget, however many editions they look up', async () => {
    const { send } = openLibrary();
    const budget = new OpenLibraryBudget();
    const source = new OpenLibraryTitleLinks(ID, budget, send);
    for (let i = 0; i < 6; i++) await source.linksFor(ISBN, BOY);
    // The sellers' cover lookups still find 8 of the process's 15.
    for (let i = 0; i < 8; i++) expect(budget.take()).toBe(true);
  });

  it('P3-10: a redirect without `.json`, and one merged record (`/type/redirect`), are followed', async () => {
    const bare = played({
      [`https://openlibrary.org/isbn/${ISBN}.json`]: () => redirect('/books/OL1001M'),
      'https://openlibrary.org/books/OL1001M.json': () => json(OWN),
      'https://openlibrary.org/works/OL77W/editions.json?limit=50': () => json({ entries: [OWN, HOUSEBOY] }),
    });
    expect(await new OpenLibraryTitleLinks(ID, { take: () => true }, bare.send).linksFor(ISBN, BOY)).toHaveLength(1);
    const merged = played({
      [`https://openlibrary.org/isbn/${ISBN}.json`]: () => redirect('/books/OL9M.json'),
      'https://openlibrary.org/books/OL9M.json': () => json({ key: '/books/OL9M', type: { key: '/type/redirect' }, location: '/books/OL1001M' }),
      'https://openlibrary.org/books/OL1001M.json': () => json(OWN),
      'https://openlibrary.org/works/OL77W/editions.json?limit=50': () => json({ entries: [OWN, HOUSEBOY] }),
    });
    expect(await new OpenLibraryTitleLinks(ID, { take: () => true }, merged.send).linksFor(ISBN, BOY)).toHaveLength(1);
    const twice = played({
      [`https://openlibrary.org/isbn/${ISBN}.json`]: () => redirect('/books/OL9M.json'),
      'https://openlibrary.org/books/OL9M.json': () => json({ type: { key: '/type/redirect' }, location: '/books/OL8M' }),
      'https://openlibrary.org/books/OL8M.json': () => json({ type: { key: '/type/redirect' }, location: '/books/OL1001M' }),
    });
    expect(await new OpenLibraryTitleLinks(ID, { take: () => true }, twice.send).linksFor(ISBN, BOY)).toEqual([]);
  });

  it('P3-6: an edition of several works (an omnibus) is not read further', async () => {
    const { send, calls } = played({
      [`https://openlibrary.org/isbn/${ISBN}.json`]: () => redirect('/books/OL1001M.json'),
      'https://openlibrary.org/books/OL1001M.json': () => json({ ...OWN, works: [{ key: '/works/OL77W' }, { key: '/works/OL78W' }] }),
    });
    expect(await new OpenLibraryTitleLinks(ID, { take: () => true }, send).linksFor(ISBN, BOY)).toEqual([]);
    expect(calls).toHaveLength(2);
  });

  it('P3-8: a 200 that is not JSON, or an answer past the size limit, is UNKNOWN, never « no link »', async () => {
    const html = played({ 'https://openlibrary.org/': () => new Response('<html>busy</html>', { status: 200 }) });
    expect(await new OpenLibraryTitleLinks(ID, { take: () => true }, html.send).linksFor(ISBN, BOY)).toBe('UNKNOWN');
    const huge = played({ 'https://openlibrary.org/': () => new Response('{}', { status: 200, headers: { 'content-length': String(3 * 1024 * 1024) } }) });
    expect(await new OpenLibraryTitleLinks(ID, { take: () => true }, huge.send).linksFor(ISBN, BOY)).toBe('UNKNOWN');
    const streamed = played({ 'https://openlibrary.org/': () => new Response(`"${'x'.repeat(2 * 1024 * 1024 + 10)}"`, { status: 200 }) });
    expect(await new OpenLibraryTitleLinks(ID, { take: () => true }, streamed.send).linksFor(ISBN, BOY)).toBe('UNKNOWN');
  });

  it('only a valid ISBN-13 is ever sent', async () => {
    const { send, calls } = openLibrary();
    await expect(new OpenLibraryTitleLinks(ID, { take: () => true }, send).linksFor('9782266261549', BOY)).rejects.toThrow('never sent');
    expect(calls).toEqual([]);
  });
});

describe('WikidataTitleLinks (story 15-05)', () => {
  const entity = (qid: string) => `http://www.wikidata.org/entity/${qid}`;
  const answer = {
    results: {
      bindings: [{ ed: { value: entity('Q100') }, edLang: { value: 'fr' }, edTitle: { value: 'Le Petit Prince' }, other: { value: entity('Q200') }, lang: { value: 'en' }, title: { value: 'The Little Prince', 'xml:lang': 'en' } }],
    },
  };

  it('2. one query by ISBN, identified; the edition item\'s sure link with its QID', async () => {
    const { send, calls } = played({ 'https://query.wikidata.org/sparql?': () => json(answer) });
    expect(await new WikidataTitleLinks(ID, send, 0).linksFor(ISBN, PRINCE)).toEqual([
      { title: 'The Little Prince', language: 'en', source: 'WIKIDATA', sourceRef: 'Q200' },
    ]);
    expect(calls).toHaveLength(1);
    expect(new URL(calls[0]!.url).searchParams.get('query')).toBe(titleLinksQuery(ISBN));
    expect(calls[0]!.headers['user-agent']).toBe('BinahShelf/1.2.3 (+contact@example.org)');
  });

  it('at most one request a second', async () => {
    const { send, calls } = played({ 'https://query.wikidata.org/sparql?': () => json(answer) });
    const source = new WikidataTitleLinks(ID, send, 300);
    const t0 = Date.now();
    await source.linksFor(ISBN, PRINCE);
    await source.linksFor(ISBN, PRINCE);
    expect(calls).toHaveLength(2);
    expect(Date.now() - t0).toBeGreaterThanOrEqual(290);
  });

  it('429, a server error, a network error or a body that is not the answer: UNKNOWN; no contact: nothing sent', async () => {
    for (const status of [429, 500, 503]) {
      const { send } = played({ 'https://query.wikidata.org/': () => new Response('x', { status }) });
      expect(await new WikidataTitleLinks(ID, send, 0).linksFor(ISBN, PRINCE)).toBe('UNKNOWN');
    }
    expect(await new WikidataTitleLinks(ID, played({ 'https://query.wikidata.org/': () => new Response('<html>') }).send, 0).linksFor(ISBN, PRINCE)).toBe('UNKNOWN');
    const down = (() => Promise.reject(new Error('timeout'))) as typeof fetch;
    expect(await new WikidataTitleLinks(ID, down, 0).linksFor(ISBN, PRINCE)).toBe('UNKNOWN');
    const { send, calls } = played({});
    expect(await new WikidataTitleLinks({ contact: null, version: '1' }, send, 0).linksFor(ISBN, PRINCE)).toEqual([]);
    expect(calls).toEqual([]);
  });

  it('the query holds only the ISBN\'s hyphenated forms', () => {
    const query = titleLinksQuery(ISBN);
    expect(query).toContain('"978-2-266-26154-8"');
    expect(query.match(/"[^"]*"/g)!.every((literal) => /^"97[89](-\d+){3}-\d"$/.test(literal))).toBe(true);
  });
});
