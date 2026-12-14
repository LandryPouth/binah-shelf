/**
 * Builds `books.json`, the demo seed's business and entrepreneurship catalogue, from Open Library
 * (open data): each candidate work is looked up by its title and author, once per language, and
 * kept only when Open Library knows an edition in that language with an ISBN. The title is that
 * edition's own published title (never a translation), the publisher and year are its own.
 *
 * Dev tool, run by hand (never by the seed): `pnpm --filter @binah/api exec tsx prisma/seed-demo/fetch-books.ts`.
 * One request a second at most, every answer cached in `OL_CACHE_DIR` (default: the OS temp dir),
 * backing off on 429 and 5xx, so a second run sends nothing.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

type Lang = 'en' | 'fr';
/** [title of the work as Open Library names it, author's surname, languages wanted, its French edition's title (searched as words) and whether it is an essay]. */
type Candidate = [
  title: string,
  author: string,
  langs: Lang[],
  options?: { essay?: true; fr?: string },
];

const EN: Lang[] = ['en'];
const FR: Lang[] = ['fr'];
const BOTH: Lang[] = ['en', 'fr'];

const CANDIDATES: Candidate[] = [
  ['Zero to One', 'Thiel', BOTH, { fr: 'De zéro à un' }],
  ['The Lean Startup', 'Ries', BOTH, { fr: 'Lean startup' }],
  ['The Startup Way', 'Ries', EN],
  [
    'Good to Great',
    'Collins',
    BOTH,
    { fr: "De la performance à l'excellence" },
  ],
  ['Built to Last', 'Collins', BOTH, { fr: 'Bâties pour durer' }],
  ['Great by Choice', 'Collins', EN],
  ['The Hard Thing About Hard Things', 'Horowitz', BOTH],
  ['Rich Dad, Poor Dad', 'Kiyosaki', EN],
  [
    "Rich Dad's Cashflow Quadrant",
    'Kiyosaki',
    BOTH,
    { fr: 'Le quadrant du cashflow' },
  ],
  [
    'The E-Myth Revisited',
    'Gerber',
    BOTH,
    { fr: "Le mythe de l'entrepreneur" },
  ],
  ['Shoe Dog', 'Knight', BOTH, { fr: "L'art de la victoire" }],
  ['The $100 Startup', 'Guillebeau', BOTH],
  ['Rework', 'Fried', BOTH],
  ['The 4-Hour Workweek', 'Ferriss', BOTH, { fr: 'La semaine de 4 heures' }],
  ['Tools of Titans', 'Ferriss', EN],
  [
    'Think and Grow Rich',
    'Hill',
    BOTH,
    { fr: 'Réfléchissez et devenez riche' },
  ],
  [
    'How to Win Friends and Influence People',
    'Carnegie',
    BOTH,
    { fr: 'Comment se faire des amis' },
  ],
  [
    'The 7 Habits of Highly Effective People',
    'Covey',
    BOTH,
    { fr: 'Les 7 habitudes' },
  ],
  ['Blue Ocean Strategy', 'Kim', BOTH, { fr: 'Stratégie Océan Bleu' }],
  [
    "The Innovator's Dilemma",
    'Christensen',
    BOTH,
    { fr: "Le dilemme de l'innovateur" },
  ],
  ['The Prosperity Paradox', 'Christensen', EN],
  ['Crossing the Chasm', 'Moore', BOTH],
  [
    'Business Model Generation',
    'Osterwalder',
    BOTH,
    { fr: 'Business Model nouvelle génération' },
  ],
  ['Value Proposition Design', 'Osterwalder', BOTH],
  ["The Startup Owner's Manual", 'Blank', EN],
  ['The Four Steps to the Epiphany', 'Blank', EN],
  ['Start with Why', 'Sinek', BOTH, { fr: 'Commencer par pourquoi' }],
  ['Leaders Eat Last', 'Sinek', BOTH],
  ['The Infinite Game', 'Sinek', EN],
  ['The Art of the Start', 'Kawasaki', BOTH],
  ['Delivering Happiness', 'Hsieh', BOTH],
  ['Losing My Virginity', 'Branson', BOTH],
  ['Elon Musk', 'Vance', BOTH],
  ['Steve Jobs', 'Isaacson', BOTH],
  ['The Everything Store', 'Stone', BOTH],
  ['Made in America', 'Walton', EN],
  ['Grinding It Out', 'Kroc', EN],
  ['Principles', 'Dalio', BOTH, { fr: 'Principes' }],
  [
    'The Intelligent Investor',
    'Graham',
    BOTH,
    { fr: "L'investisseur intelligent" },
  ],
  [
    'The Psychology of Money',
    'Housel',
    BOTH,
    { fr: "La psychologie de l'argent" },
  ],
  ['The Millionaire Next Door', 'Stanley', BOTH],
  ['Atomic Habits', 'Clear', BOTH, { fr: 'Un rien peut tout changer' }],
  ['The Power of Habit', 'Duhigg', BOTH, { fr: 'Le pouvoir des habitudes' }],
  ['Deep Work', 'Newport', BOTH],
  ['Getting Things Done', 'Allen', BOTH, { fr: "S'organiser pour réussir" }],
  ['The Effective Executive', 'Drucker', BOTH],
  ['Innovation and Entrepreneurship', 'Drucker', BOTH],
  ['The Mom Test', 'Fitzpatrick', EN],
  ['Traction', 'Weinberg', EN],
  ['Hooked', 'Eyal', BOTH],
  ['Influence', 'Cialdini', BOTH, { fr: 'Influence et manipulation' }],
  [
    'Never Split the Difference',
    'Voss',
    BOTH,
    { fr: 'Ne coupez jamais la poire en deux' },
  ],
  ['Getting to Yes', 'Fisher', BOTH, { fr: 'Comment réussir une négociation' }],
  ['Thinking, Fast and Slow', 'Kahneman', BOTH, { fr: 'Système 1 système 2' }],
  ['Outliers', 'Gladwell', BOTH],
  ['The Tipping Point', 'Gladwell', BOTH, { fr: 'Le point de bascule' }],
  ['Purple Cow', 'Godin', BOTH, { fr: 'La vache pourpre' }],
  ['This Is Marketing', 'Godin', BOTH],
  ['Linchpin', 'Godin', EN],
  ['Tribes', 'Godin', BOTH],
  ['The Dip', 'Godin', EN],
  ['Contagious', 'Berger', BOTH],
  ['Made to Stick', 'Heath', BOTH],
  ['Switch', 'Heath', EN],
  ['Measure What Matters', 'Doerr', BOTH],
  ['High Output Management', 'Grove', BOTH],
  ['Only the Paranoid Survive', 'Grove', BOTH],
  ['The Five Dysfunctions of a Team', 'Lencioni', BOTH],
  ['Drive', 'Pink', BOTH, { fr: 'La vérité sur ce qui nous motive' }],
  ['To Sell Is Human', 'Pink', EN],
  ['Grit', 'Duckworth', BOTH, { fr: "L'art de la niaque" }],
  ['Mindset', 'Dweck', BOTH, { fr: 'Osez réussir' }],
  ['Originals', 'Grant', BOTH, { fr: 'Les originaux' }],
  ['Give and Take', 'Grant', BOTH, { fr: 'Donnant donnant' }],
  ['The Personal MBA', 'Kaufman', BOTH],
  ['Profit First', 'Michalowicz', EN],
  ['Sprint', 'Knapp', BOTH],
  ['Inspired', 'Cagan', EN],
  ['Venture Deals', 'Feld', EN],
  ['Blitzscaling', 'Hoffman', BOTH],
  ['The Startup of You', 'Hoffman', EN],
  [
    'The Richest Man in Babylon',
    'Clason',
    BOTH,
    { fr: "L'homme le plus riche de Babylone" },
  ],
  ['Who Moved My Cheese?', 'Johnson', BOTH, { fr: 'Qui a piqué mon fromage' }],
  ['The One Minute Manager', 'Blanchard', BOTH, { fr: 'Le manager minute' }],
  ['Good Strategy Bad Strategy', 'Rumelt', BOTH],
  [
    'Competitive Strategy',
    'Porter',
    BOTH,
    { fr: 'Choix stratégiques et concurrence' },
  ],
  ['Competitive Advantage', 'Porter', BOTH, { fr: "L'avantage concurrentiel" }],
  ['Positioning', 'Ries', BOTH],
  [
    'The 22 Immutable Laws of Marketing',
    'Ries',
    BOTH,
    { fr: 'Les 22 lois du marketing' },
  ],
  ['Scaling Up', 'Harnish', EN],
  ['Bold', 'Diamandis', EN],
  ['Abundance', 'Diamandis', BOTH],
  ['Poor Economics', 'Banerjee', BOTH, { essay: true }],
  ['The Fortune at the Bottom of the Pyramid', 'Prahalad', BOTH],
  ['Banker to the Poor', 'Yunus', BOTH, { fr: 'Vers un monde sans pauvreté' }],
  [
    'Creating a World Without Poverty',
    'Yunus',
    BOTH,
    { fr: 'Vers un nouveau capitalisme' },
  ],
  ['Dead Aid', 'Moyo', BOTH, { essay: true, fr: "L'aide fatale" }],
  ['Africa Rising', 'Mahajan', EN],
  ['Africa Unchained', 'Ayittey', EN, { essay: true }],
  ["Africa's Business Revolution", 'Leke', EN],
  ['Lean In', 'Sandberg', BOTH, { fr: 'En avant toutes' }],
  ['Freakonomics', 'Levitt', BOTH, { essay: true }],
  ['The Black Swan', 'Taleb', BOTH, { essay: true, fr: 'Le cygne noir' }],
  ['Antifragile', 'Taleb', BOTH, { essay: true }],
  ['Range', 'Epstein', EN],
  ['The Ride of a Lifetime', 'Iger', BOTH],
  ['No Rules Rules', 'Hastings', BOTH],
  ['That Will Never Work', 'Randolph', EN],
  ['Bad Blood', 'Carreyrou', BOTH],
  ['Thinking in Bets', 'Duke', EN],
  ['Founders at Work', 'Livingston', EN],
  ['Hatching Twitter', 'Bilton', EN],
  ['Creativity, Inc.', 'Catmull', BOTH],
  ['Disciplined Entrepreneurship', 'Aulet', EN],
  ['Running Lean', 'Maurya', BOTH],
  ['Small Giants', 'Burlingham', EN],
  ['Anything You Want', 'Sivers', EN],
  ['Company of One', 'Jarvis', EN],
  ['Built to Sell', 'Warrillow', EN],
  ['The Total Money Makeover', 'Ramsey', EN],
  ['I Will Teach You to Be Rich', 'Sethi', EN],
  ['Your Money or Your Life', 'Robin', EN],
  ['Nudge', 'Thaler', BOTH, { essay: true }],
  ['The Goal', 'Goldratt', BOTH, { fr: 'Le but' }],
  ['Lean Thinking', 'Womack', BOTH, { fr: 'Système Lean' }],
  ['The Toyota Way', 'Liker', BOTH, { fr: 'Le modèle Toyota' }],
  ['The Compound Effect', 'Hardy', BOTH, { fr: "L'effet cumulé" }],
  [
    'Secrets of the Millionaire Mind',
    'Eker',
    BOTH,
    { fr: "Les secrets d'un esprit millionnaire" },
  ],
  [
    'The Greatest Salesman in the World',
    'Mandino',
    BOTH,
    { fr: 'Le plus grand vendeur du monde' },
  ],
  [
    'The Wealth of Nations',
    'Smith',
    BOTH,
    { essay: true, fr: 'richesse des nations' },
  ],
  ['Capital in the Twenty-First Century', 'Piketty', EN, { essay: true }],
  ['Le capital au XXIe siècle', 'Piketty', FR, { essay: true }],
  ['Marketing Management', 'Kotler', BOTH],
  ['The Art of War', 'Sun Tzu', EN],
  ['Liberté & Cie', 'Getz', FR],
  ['Tout le monde n’a pas eu la chance de rater ses études', 'Roland', FR],
  ["L'entrepreneur africain face au défi d'exister", 'Fokam', FR],
  ["L'entreprise africaine et la mondialisation", 'Fokam', FR],
  ["Deux capitaines d'industrie se racontent", 'Fokam', FR],
  ['Misère galopante du Sud, complicité du Nord', 'Fokam', FR, { essay: true }],
  ['Et si l’Afrique refusait le développement', 'Kabou', FR, { essay: true }],
  ['Les décisions absurdes', 'Morel', FR],
  ['Petit traité de manipulation à l’usage des honnêtes gens', 'Joule', FR],
  ['La Stratégie du choc', 'Klein', FR, { essay: true }],
  ['Repenser la pauvreté', 'Banerjee', FR, { essay: true }],
  ['Gérer en Afrique', 'Henry', FR],
  ['Le management', 'Mintzberg', FR],
  ['Structure et dynamique des organisations', 'Mintzberg', FR],
  ['Capitalism, Socialism and Democracy', 'Schumpeter', EN, { essay: true }],
  [
    'Capitalism and Freedom',
    'Friedman',
    BOTH,
    { essay: true, fr: 'Capitalisme et liberté' },
  ],
  [
    'The Mystery of Capital',
    'Soto',
    BOTH,
    { essay: true, fr: 'Le mystère du capital' },
  ],
  [
    "23 Things They Don't Tell You About Capitalism",
    'Chang',
    EN,
    { essay: true },
  ],
  ['The Bottom Billion', 'Collier', EN, { essay: true }],
  [
    'The End of Poverty',
    'Sachs',
    BOTH,
    { essay: true, fr: 'La fin de la pauvreté' },
  ],
  ["The White Man's Burden", 'Easterly', EN, { essay: true }],
  [
    'Why Nations Fail',
    'Acemoglu',
    BOTH,
    { essay: true, fr: 'Prospérité, puissance et pauvreté' },
  ],
  ['The Entrepreneurial State', 'Mazzucato', EN, { essay: true }],
  ['How Google Works', 'Schmidt', EN],
  ['The Innovators', 'Isaacson', EN],
  ['What You Do Is Who You Are', 'Horowitz', EN],
  ['Radical Candor', 'Scott', EN],
  ['Powerful', 'McCord', EN],
  ['Traction: Get a Grip on Your Business', 'Wickman', EN],
  ['Building a StoryBrand', 'Miller', EN],
  ['DotCom Secrets', 'Brunson', EN],
  ['Crush It!', 'Vaynerchuk', EN],
  ['Dare to Lead', 'Brown', EN],
  [
    'The 21 Irrefutable Laws of Leadership',
    'Maxwell',
    BOTH,
    { fr: 'Les 21 lois irréfutables du leadership' },
  ],
  ['Eat That Frog!', 'Tracy', BOTH, { fr: 'Avalez le crapaud' }],
  [
    'The Monk Who Sold His Ferrari',
    'Sharma',
    BOTH,
    { fr: 'Le moine qui vendit sa Ferrari' },
  ],
  ['The 5AM Club', 'Sharma', EN],
  [
    'How to Stop Worrying and Start Living',
    'Carnegie',
    BOTH,
    { fr: 'Triomphez de vos soucis' },
  ],
  ['See You at the Top', 'Ziglar', EN],
  ['The Practice of Management', 'Drucker', EN],
  [
    'In Search of Excellence',
    'Peters',
    BOTH,
    { fr: "Le prix de l'excellence" },
  ],
  ['Principles of Marketing', 'Kotler', EN],
  ['Winning', 'Welch', EN],
  ['Iacocca', 'Iacocca', EN],
  ['Pour Your Heart Into It', 'Schultz', EN],
  ['The Essays of Warren Buffett', 'Buffett', EN],
  ['The Snowball', 'Schroeder', EN],
  ['Made in Japan', 'Morita', EN],
  ['The Art of War', 'Sun Tzu', FR, { fr: "L'art de la guerre" }],
  ['Administration industrielle et générale', 'Fayol', FR],
  ["L'acteur et le système", 'Crozier', FR, { essay: true }],
  ['Le phénomène bureaucratique', 'Crozier', FR, { essay: true }],
  ['Le défi américain', 'Servan-Schreiber', FR, { essay: true }],
  ["L'Afrique noire est mal partie", 'Dumont', FR, { essay: true }],
  [
    "L'éthique protestante et l'esprit du capitalisme",
    'Weber',
    FR,
    { essay: true },
  ],
  ['Une brève histoire de l’avenir', 'Attali', FR, { essay: true }],
  ['La passion créative', 'Arnault', FR],
  ['Steve Jobs', 'Isaacson', FR, { fr: 'Steve Jobs' }],
  ['Freakonomics', 'Levitt', FR, { essay: true, fr: 'Freakonomics' }],
  ['Antifragile', 'Taleb', FR, { essay: true, fr: 'Antifragile' }],
  ['Nudge', 'Thaler', FR, { essay: true, fr: 'Nudge' }],
  ['Marketing Management', 'Kotler', FR, { fr: 'Marketing management' }],
];

const FIELDS =
  'key,title,author_name,editions,editions.key,editions.title,editions.isbn,editions.language,editions.publisher,editions.publish_date';
const OL_LANG = { en: 'eng', fr: 'fre' } as const;
const NOT_THE_BOOK =
  /r[ée]sum[ée]|summary|workbook|study guide|analysis of|guide to|key takeaways|cahier|journal|coloring|summaries/i;

const here = dirname(fileURLToPath(import.meta.url));
const cacheDir = process.env.OL_CACHE_DIR ?? join(tmpdir(), 'binah-ol-cache');
mkdirSync(cacheDir, { recursive: true });

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
let lastCall = 0;

/** One search, cached; at most one request a second, backing off on 429 and 5xx. */
async function search(query: string, lang: Lang): Promise<SearchDoc[]> {
  const url = `https://openlibrary.org/search.json?q=${encodeURIComponent(query)}&lang=${lang}&limit=5&fields=${FIELDS}`;
  const file = join(
    cacheDir,
    `${createHash('sha256').update(url).digest('hex').slice(0, 24)}.json`,
  );
  if (existsSync(file))
    return (JSON.parse(readFileSync(file, 'utf8')) as { docs: SearchDoc[] })
      .docs;
  for (const wait of [0, 10_000, 30_000, 60_000]) {
    await sleep(Math.max(wait, lastCall + 1_100 - Date.now()));
    lastCall = Date.now();
    const res = await fetch(url, {
      headers: {
        'user-agent': 'BinahShelfDevSeed/1.0 (one-off demo catalogue)',
      },
    });
    if (res.status === 429 || res.status >= 500) continue;
    if (!res.ok) throw new Error(`Open Library answered ${res.status}`);
    const body = (await res.json()) as { docs: SearchDoc[] };
    writeFileSync(file, JSON.stringify(body));
    return body.docs;
  }
  throw new Error('Open Library kept refusing: try again later');
}

type SearchDoc = {
  key: string;
  title: string;
  author_name?: string[];
  editions?: {
    docs: {
      key: string;
      title: string;
      language?: string[];
      publisher?: string[];
      publish_date?: string[];
      isbn?: string[];
    }[];
  };
};

const isbn13Valid = (isbn: string) =>
  /^97[89]\d{10}$/.test(isbn) &&
  isbn.split('').reduce((sum, d, i) => sum + Number(d) * (i % 2 ? 3 : 1), 0) %
    10 ===
    0;
function isbn13Of(isbns: string[] = []): string | null {
  const thirteen = isbns.find(isbn13Valid);
  if (thirteen) return thirteen;
  const ten = isbns.find((i) => /^\d{9}[\dX]$/.test(i));
  if (!ten) return null;
  const body = `978${ten.slice(0, 9)}`;
  const check =
    (10 -
      (body
        .split('')
        .reduce((sum, d, i) => sum + Number(d) * (i % 2 ? 3 : 1), 0) %
        10)) %
    10;
  return `${body}${check}`;
}

/** The published main title, without its subtitle. */
const mainTitle = (title: string) =>
  title
    .split(/\s*[:;]\s+|\s+[—–-]\s+/)[0]!
    .replace(/^(L|D)' /, '$1’')
    .replace(/'/g, '’')
    .trim();
const slugOf = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' et ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
const fold = (text: string) =>
  text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export type DemoBook = {
  slug: string;
  title: string;
  author: string;
  language: Lang;
  rayon: 'BUSINESS' | 'ESSAIS';
  isbn: string;
  publisher: string | null;
  publishedYear: number | null;
  /** The Open Library records it was read from. */
  olWork: string;
  olEdition: string;
};

/**
 * Reviewed by hand after a run (14/12/2026): records Open Library matched to another book, an
 * audiobook, an ebook or another language's edition are left out (null); a few names and titles
 * Open Library writes oddly are given as the edition prints them. Keyed by ISBN-13.
 */
const REVIEWED: Record<
  string,
  null | Partial<
    Pick<DemoBook, 'title' | 'author' | 'publisher' | 'publishedYear'>
  >
> = {
  '9780241430903': null, // a graded reader, not Ashlee Vance's biography
  '9798443455860': null, // a self-published summary, not Business Model Generation
  '9781698661612': null, // a self-published summary of Principles
  '9781640952935': null, // an action guide, not Think and Grow Rich
  '9784576151878': null, // a Japanese ISBN on an English record
  '9781713554806': null, // audiobook
  '9781565114159': null, // audiobook
  '9781501258961': null, // audiobook
  '9781846329111': null, // audiobook
  '9782921997324': null, // audiobook
  '9780307742353': null, // the Spanish edition
  '9788415171614': null, // a Spanish ISBN on an 1811 record
  '9780903203210': null, // an ebook
  '9780593076118': { publishedYear: null },
  '9798395421142': { publishedYear: null },
  '9780066620992': { author: 'Jim Collins' },
  '9780712661546': { author: 'Jim Collins' },
  '9780984999309': { author: 'Steve Blank' },
  '9782717809312': { author: 'Michael E. Porter' },
  '9782842050757': { author: 'Sun Tzu' },
  '9782290344910': { title: 'Le moine qui vendit sa Ferrari' },
  '9781455582341': { title: 'How Google Works' },
  '9780882891262': { title: 'See You at the Top' },
  '9782020003063': { title: 'L’Afrique noire est mal partie' },
  '9781611637588': { publisher: null },
  '9780307463746': { publisher: 'Crown Business' },
};

const SMALL_WORDS = new Set([
  'a',
  'an',
  'the',
  'and',
  'or',
  'nor',
  'but',
  'of',
  'to',
  'in',
  'on',
  'for',
  'at',
  'by',
  'with',
  'from',
  'as',
]);
/** An English title in title case, as its cover prints it (Open Library often lowers it). */
const titleCase = (title: string) =>
  title.replace(/[A-Za-z][\w’'$-]*/g, (word, at: number) =>
    at > 0 && SMALL_WORDS.has(word.toLowerCase())
      ? word.toLowerCase()
      : word[0]!.toUpperCase() + word.slice(1),
  );

async function main(): Promise<void> {
  const books: DemoBook[] = [];
  const seen = new Set<string>();
  for (const [title, author, langs, { essay, fr } = {}] of CANDIDATES) {
    for (const lang of langs) {
      const what =
        lang === 'fr' && fr
          ? fr.replace(/["':!?,]/g, ' ')
          : `title:"${title.replace(/"/g, '')}"`;
      const docs = await search(
        `${what} author:"${author}" language:${OL_LANG[lang]} isbn:[* TO *]`,
        lang,
      );
      const doc = docs.find(
        (d) =>
          !NOT_THE_BOOK.test(d.title) &&
          (d.author_name ?? []).some((name) =>
            fold(name).includes(fold(author)),
          ),
      );
      const edition = doc?.editions?.docs.find(
        (e) =>
          e.language?.[0] === OL_LANG[lang] &&
          !NOT_THE_BOOK.test(e.title) &&
          isbn13Of(e.isbn),
      );
      if (!doc || !edition) {
        console.warn(`not found: ${title} (${lang})`);
        continue;
      }
      const isbn = isbn13Of(edition.isbn)!;
      const review = REVIEWED[isbn];
      if (review === null) continue;
      const year = edition.publish_date
        ?.map((d) => /\b(1[5-9]|20)\d{2}\b/.exec(d)?.[0])
        .find(Boolean);
      const published = mainTitle(edition.title).replace(/[.=\s]+$/, '');
      const book = {
        title: lang === 'en' ? titleCase(published) : published,
        author:
          doc.author_name!.find((name) => fold(name).includes(fold(author))) ??
          doc.author_name![0]!,
        publisher: edition.publisher?.[0]?.trim().slice(0, 120) ?? null,
        publishedYear: year ? Number(year) : null,
        ...review,
      };
      const slug = slugOf(
        `${book.title}-${book.author.split(' ').at(-1)}-${lang}`,
      );
      if (seen.has(isbn) || seen.has(slug)) continue;
      seen.add(isbn).add(slug);
      books.push({
        slug,
        ...book,
        language: lang,
        rayon: essay ? 'ESSAIS' : 'BUSINESS',
        isbn,
        olWork: doc.key,
        olEdition: edition.key,
      });
    }
  }
  writeFileSync(
    join(here, 'books.json'),
    `${JSON.stringify(books, null, 2)}\n`,
  );
  console.warn(`${books.length} books written to books.json`);
}

await main();
