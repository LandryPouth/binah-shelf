#!/usr/bin/env node
/**
 * Design-token drift check (`pnpm run lint:tokens`).
 *
 * 1. App code (`apps/web`) and shared components (`packages/ui/src/components`) may
 *    not write a raw colour, font family or shadow: they use the token utilities
 *    from `packages/ui/src/styles/tokens.css` (`bg-paper`, `text-ink`, `font-serif`…).
 * 2. Every text/background pair listed in `docs/design/tokens.md` reaches WCAG AA
 *    (4.5:1) with the values of `tokens.css`.
 * 3. `tokens.css` carries the values written in `tokens.md`.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const TOKENS_CSS = 'packages/ui/src/styles/tokens.css';
const TOKENS_MD = 'docs/design/tokens.md';
const SCOPES = ['apps/web/', 'packages/ui/src/components/'];
const EXTENSIONS = /\.(tsx?|jsx?|mjs|css)$/;
const AA = 4.5;

const RULES = [
  {
    rule: 'colour',
    pattern: new RegExp(
      [
        // #rgb, #rgba, #rrggbb, #rrggbbaa after a quote, bracket, colon, space…
        String.raw`(?:^|[\s"'\x60(\[:,=])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])`,
        String.raw`\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(`,
      ].join('|'),
    ),
  },
  { rule: 'font', pattern: /font-family\s*:|fontFamily\s*:|\bfont-\[/ },
  { rule: 'shadow', pattern: /box-shadow\s*:|boxShadow\s*:|\bshadow-\[/ },
];

export function inScope(file) {
  if (!SCOPES.some((scope) => file.startsWith(scope))) return false;
  if (!EXTENSIONS.test(file)) return false;
  return !/(^|\/)(__tests__|node_modules)\/|\.test\.|\.spec\./.test(file);
}

/** Raw colour, font or shadow literals in the given files: `{ file, line, rule, text }`. */
export function findDrift(files, read) {
  const drift = [];
  for (const file of files.filter(inScope)) {
    let text;
    try {
      text = read(file);
    } catch {
      continue; // tracked but deleted in the working tree
    }
    text.split('\n').forEach((content, index) => {
      for (const { rule, pattern } of RULES) {
        if (pattern.test(content)) drift.push({ file, line: index + 1, rule, text: content.trim() });
      }
    });
  }
  return drift;
}

/** `--color-<name>: #hex` declarations of tokens.css, as `{ name: '#HEX' }`. */
export function parseTokens(css) {
  const tokens = {};
  for (const match of css.matchAll(/--color-([a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{3,8})\b/g)) {
    tokens[match[1]] = match[2].toUpperCase();
  }
  return tokens;
}

/** Rows of the « Paires de contraste » table of tokens.md, as `[text, background]`. */
export function parsePairs(markdown) {
  const section = markdown.split(/^## /m).find((part) => part.startsWith('Paires de contraste'));
  if (!section) return [];
  return [...section.matchAll(/^\|\s*`([a-z0-9-]+)`\s*\|\s*`([a-z0-9-]+)`\s*\|/gm)].map((m) => [m[1], m[2]]);
}

function luminance(hex) {
  const value = hex.replace('#', '');
  const full = value.length <= 4 ? [...value.slice(0, 3)].map((c) => c + c).join('') : value.slice(0, 6);
  const [r, g, b] = [0, 2, 4].map((i) => {
    const channel = parseInt(full.slice(i, i + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a, b) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

/** Pairs under AA, or naming a token tokens.css does not define. */
export function findContrastFailures(pairs, tokens) {
  const failures = [];
  for (const [text, background] of pairs) {
    const pair = `${text}/${background}`;
    if (!tokens[text] || !tokens[background]) {
      failures.push({ pair, reason: 'unknown token' });
      continue;
    }
    const ratio = contrastRatio(tokens[text], tokens[background]);
    if (ratio < AA) failures.push({ pair, reason: `${ratio.toFixed(2)}:1 < ${AA}:1` });
  }
  return failures;
}

/** Tokens whose hex value in a tokens.md table differs from tokens.css. */
export function findDocMismatches(markdown, tokens) {
  const mismatches = [];
  const row = /^\|\s*((?:`[a-z0-9-]+`\s*\/?\s*)+)\|\s*((?:`#[0-9a-fA-F]{3,8}`\s*\/?\s*)+)\|/gm;
  for (const match of markdown.matchAll(row)) {
    const names = [...match[1].matchAll(/`([a-z0-9-]+)`/g)].map((m) => m[1]);
    const values = [...match[2].matchAll(/`(#[0-9a-fA-F]{3,8})`/g)].map((m) => m[1].toUpperCase());
    names.forEach((name, i) => {
      if (tokens[name] !== values[i]) mismatches.push(`${name}: tokens.md ${values[i]}, tokens.css ${tokens[name] ?? 'missing'}`);
    });
  }
  return mismatches;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z', ...SCOPES], { encoding: 'utf8' })
    .split('\0')
    .filter(Boolean);
  const problems = findDrift(files, (f) => readFileSync(f, 'utf8')).map(
    (d) => `${d.file}:${d.line} raw ${d.rule} — use a token from ${TOKENS_CSS}: ${d.text}`,
  );
  const tokens = parseTokens(readFileSync(TOKENS_CSS, 'utf8'));
  const markdown = readFileSync(TOKENS_MD, 'utf8');
  for (const failure of findContrastFailures(parsePairs(markdown), tokens)) {
    problems.push(`contrast ${failure.pair}: ${failure.reason}`);
  }
  for (const mismatch of findDocMismatches(markdown, tokens)) problems.push(`token ${mismatch}`);
  if (problems.length > 0) {
    console.error(`lint:tokens: ${problems.length} problem(s)\n  ${problems.join('\n  ')}`);
    process.exit(1);
  }
}
