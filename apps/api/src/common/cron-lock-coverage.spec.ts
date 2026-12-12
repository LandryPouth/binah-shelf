import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

/*
 * Story 14-04: every scheduled job runs once across the API's instances, so every `@Cron` method in
 * `src/` goes through `withCronLock` (common/cron-lock.ts). A job added later without it fails here,
 * naming its file. Read from the source, as inventory-writes.spec.ts reads the writes of `Listing`.
 */
const SRC = join(dirname(fileURLToPath(import.meta.url)), '..');

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'generated' ? [] : sources(path);
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts') ? [path] : [];
  });
}

/** The text from `open` (a `{` or `(`) to its matching closer. */
function balanced(text: string, open: number): string {
  const [opener, closer] = text[open] === '(' ? ['(', ')'] : ['{', '}'];
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === opener) depth++;
    else if (text[i] === closer && --depth === 0) return text.slice(open, i + 1);
  }
  return text.slice(open);
}

/**
 * Where the method's body opens, after its parameters: the first `{` outside the return type's
 * `<…>` (a type like `Promise<A | { status: 'failed' }>` has braces of its own).
 */
function bodyStart(text: string, from: number): number {
  let angles = 0;
  for (let i = from; i < text.length; i++) {
    if (text[i] === '<') angles++;
    else if (text[i] === '>' && text[i - 1] !== '=') angles--;
    else if (text[i] === '{' && angles === 0) return i;
  }
  return -1;
}

/**
 * The name of each `@Cron(…)` method of `text` whose body never calls `withCronLock(`: the method
 * the decorator sits on, from its signature's parameters to the end of its body.
 */
export function cronMethodsWithoutLock(text: string): string[] {
  const missing: string[] = [];
  for (const match of text.matchAll(/@Cron\s*\(/g)) {
    const decoratorEnd = match.index + match[0].length - 1 + balanced(text, match.index + match[0].length - 1).length;
    const signature = /\s*(?:public\s+|private\s+|protected\s+)?(?:async\s+)?([A-Za-z_$][\w$]*)\s*\(/.exec(text.slice(decoratorEnd));
    if (!signature) {
      missing.push('(unreadable method)');
      continue;
    }
    const paramsOpen = decoratorEnd + signature.index + signature[0].length - 1;
    const bodyOpen = bodyStart(text, paramsOpen + balanced(text, paramsOpen).length);
    const body = bodyOpen < 0 ? '' : balanced(text, bodyOpen);
    if (!/\bwithCronLock\s*\(/.test(body)) missing.push(signature[1]!);
  }
  return missing;
}

describe('every @Cron job runs under withCronLock (story 14-04)', () => {
  it('flags a @Cron method that does not go through withCronLock, and only that one', () => {
    const text = `
      class Jobs {
        @Cron(CronExpression.EVERY_MINUTE, { name: 'a' })
        async locked(): Promise<CronRun<void> | { status: 'failed' }> {
          await withCronLock(this.prisma, CRON_LOCK.STOCK_HOLD_SWEEP, () => this.work());
        }

        @Cron('0 3 * * *')
        async bare(now = new Date()): Promise<{ status: 'ran' } | void> {
          await this.work({ at: now });
        }

        async work(): Promise<void> {
          await withCronLock(this.prisma, 1, async () => undefined);
        }
      }`;
    expect(cronMethodsWithoutLock(text)).toEqual(['bare']);
  });

  it('src: every @Cron method goes through withCronLock', () => {
    const files = sources(SRC);
    const crons = files.filter((path) => /@Cron\s*\(/.test(readFileSync(path, 'utf8')));
    // The four jobs of epics 03 to 05 are seen, so the scan reads what it should.
    expect(crons.length).toBeGreaterThanOrEqual(4);
    const offenders = crons.flatMap((path) =>
      cronMethodsWithoutLock(readFileSync(path, 'utf8')).map((method) => `${relative(SRC, path)}: ${method}`),
    );
    expect(offenders, 'these @Cron methods must run their job through withCronLock (common/cron-lock.ts)').toEqual([]);
  });
});
