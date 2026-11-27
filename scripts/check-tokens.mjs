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
 * 4. Every `--animate-bs-*` motion token of `tokens.css` is switched off in its
 *    `prefers-reduced-motion: reduce` block (`.animate-bs-<name>`, or
 *    `[class*="animate-bs-"]` for all of them, with `animation: none`).
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const TOKENS_CSS = 'packages/ui/src/styles/tokens.css';
const TOKENS_MD = 'docs/design/tokens.md';
const SCOPES = ['apps/web/', 'packages/ui/src/components/'];
const EXTENSIONS = /\.(tsx?|jsx?|mjs|css)$/;
const AA = 4.5;

// CSS named colours (CSS Color 4). `transparent`, `currentColor`, `inherit`… are not colours.
const NAMED_COLOURS = new Set(
  (
    'aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown ' +
    'burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan ' +
    'darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred ' +
    'darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink ' +
    'deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold ' +
    'goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush ' +
    'lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey ' +
    'lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime ' +
    'limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen ' +
    'mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin ' +
    'navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise ' +
    'palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue ' +
    'saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow ' +
    'springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen'
  ).split(' '),
);

// A colour property (CSS or a React style key) followed by a word, and a Tailwind arbitrary value `[red]`, `[color:red]`.
const COLOUR_PROPERTY =
  /\b(?:color|background|background-color|backgroundColor|fill|stroke|border(?:-[a-z]+)?-color|border[A-Z]\w*Color|borderColor|outline-color|outlineColor)\s*:\s*['"\x60]?([A-Za-z]+)\b/g;
const ARBITRARY_WORD = /\[(?:color:)?([A-Za-z]+)\]/g;

const namesAColour = (line, pattern) => [...line.matchAll(pattern)].some((m) => NAMED_COLOURS.has(m[1].toLowerCase()));

// In-page links and ids look like short hex colours (`href="#add"`, `#cafe`): drop them before the hex test.
const withoutAnchors = (line) => line.replace(/\b(?:href|to|id|htmlFor|aria-[\w-]+)\s*=\s*\{?\s*["'\x60]#[\w-]*/g, '');

const HEX = /(?:^|[\s"'\x60(\[:,=])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])/;
const COLOUR_FUNCTION = /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(/i;
// color-mix() of tokens (`var(--secondary)`) is fine; a named or hex colour inside it is not.
const mixesARawColour = (line) =>
  [...line.matchAll(/color-mix\((.*?)(?:\]|;|$)/gi)].some((m) =>
    m[1].split(/[\s,_()]+/).some((word) => NAMED_COLOURS.has(word.toLowerCase()) || /^#[0-9a-f]{3,8}$/i.test(word)),
  );

// Utilities that carry a design value (colour, shadow, radius, font), with an optional `!` (important)
// and after a variant (`hover:`) or at a class boundary.
const DESIGN_UTILITY =
  '(?:^|[\\s"\'\\x60:!])(?:bg|text|text-shadow|border(?:-[a-z]{1,2})?|divide|fill|stroke|ring|ring-offset|inset-ring|outline|decoration|shadow|inset-shadow|drop-shadow|font|rounded(?:-[a-z]{1,2})?|from|via|to|accent|caret|placeholder)';

const TOKEN_HINT = `use a token from ${TOKENS_CSS}`;
const RULES = [
  {
    rule: 'colour',
    hint: TOKEN_HINT,
    test: (line) =>
      HEX.test(withoutAnchors(line)) ||
      COLOUR_FUNCTION.test(line) ||
      mixesARawColour(line) ||
      namesAColour(line, COLOUR_PROPERTY) ||
      namesAColour(line, ARBITRARY_WORD),
  },
  { rule: 'font', hint: TOKEN_HINT, test: (line) => /font-family\s*:|fontFamily\s*:|\bfont-\[|\bfont\s*:/.test(line) },
  {
    rule: 'shadow',
    hint: TOKEN_HINT,
    test: (line) =>
      /box-shadow\s*:|boxShadow\s*[:,}]|\bshadow-\[|text-shadow\s*:|textShadow\s*[:,}]|drop-shadow\(/.test(line),
  },
  {
    // A raw length in a radius (`rounded-[18px]`, `rounded-l-[2px]`, `border-radius: 4px`): radii are tokens too.
    // `rounded-[inherit]` and shadcn's `rounded-[min(var(--radius-md),10px)]` derive from a token and pass.
    rule: 'radius',
    hint: TOKEN_HINT,
    test: (line) =>
      /\brounded(?:-[a-z]{1,2})?-\[[\d.]/.test(line) ||
      /border(?:-[a-z]+)*-radius\s*:\s*[\d.]/.test(line) ||
      /\bborderRadius\s*:\s*['"\x60]?[\d.]/.test(line),
  },
  {
    // Tailwind 4's `utility-(--var)` form reaches any CSS variable and skips the token utilities:
    // `bg-(--x)`, `shadow-(--x)`, `font-(family-name:--x)`, `rounded-(--x)`. Radix's own
    // `origin-(--radix-…)` / `max-h-(--radix-…)` sizing variables are not design values.
    rule: 'css-variable',
    hint: TOKEN_HINT,
    test: (line) => new RegExp(`${DESIGN_UTILITY}-\\((?!--radix-)`).test(line),
  },
  {
    // The arbitrary-value spelling of the same escape: `bg-[var(--x)]`, `rounded-[var(--r)]`,
    // `shadow-[color:var(--x)]`. Token-derived expressions (`rounded-[min(var(--radius-md),10px)]`,
    // `bg-[color-mix(…var(--secondary)…)]`) start with a function and pass, and so does a token
    // variable itself (`bg-[var(--color-accent)]`).
    rule: 'css-variable',
    hint: TOKEN_HINT,
    test: (line) => new RegExp(`${DESIGN_UTILITY}-\\[(?:[a-z-]+:)?var\\(--(?!radix-|color-|shadow-|radius-|font-)`).test(line),
  },
  {
    // `muted` (secondary text grey) and `accent` (the one action colour) are Binah tokens, not shadcn's
    // neutral hover surfaces: a component pasted by `shadcn add` must use bg-mist / bg-accent-soft.
    rule: 'shadcn-rename',
    scope: 'packages/ui/src/components/',
    hint: 'shadcn hover surfaces become bg-mist (was bg-muted) and bg-accent-soft / text-accent-strong (was bg-accent / text-accent-foreground)',
    test: (line) =>
      /(?:^|[\s"'\x60:])bg-muted(?![\w-])/.test(line) ||
      /(?:hover|focus|focus-visible|focus-within|active|group-hover|peer-hover|data-\[[^\]]*\]|data-[\w-]+|aria-[\w-]+):bg-accent(?![\w-])/.test(line) ||
      /\btext-accent-foreground\b/.test(line),
  },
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
      for (const { rule, scope, hint, test } of RULES) {
        if (scope && !file.startsWith(scope)) continue;
        if (test(content)) drift.push({ file, line: index + 1, rule, hint, text: content.trim() });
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
    const translucent = [text, background].filter((name) => [5, 9].includes(tokens[name].length));
    if (translucent.length > 0) {
      failures.push({ pair, reason: `${translucent.join(', ')} has an alpha channel: contrast needs opaque colours` });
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

/** `--animate-bs-*` tokens that the `prefers-reduced-motion: reduce` blocks of `css` do not switch off. */
export function findMotionGaps(css) {
  const declared = [...css.matchAll(/--animate-(bs-[\w-]+)\s*:/g)].map((m) => m[1]);
  const reduced = new Set();
  for (const block of css.matchAll(/@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)\s*\{([\s\S]*?)\}\s*\}/g)) {
    for (const m of block[1].matchAll(/\.animate-(bs-[\w-]+)/g)) reduced.add(m[1]);
    // `[class*="animate-bs-"]` switches every Binah animation off, variants included.
    if (/\[class\*=["']animate-bs-["']\][^{]*\{[^}]*animation\s*:\s*none/.test(block[1])) return [];
  }
  return [...new Set(declared)].filter((name) => !reduced.has(name));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z', ...SCOPES], { encoding: 'utf8' })
    .split('\0')
    .filter(Boolean);
  const problems = findDrift(files, (f) => readFileSync(f, 'utf8')).map(
    (d) => `${d.file}:${d.line} ${d.rule} — ${d.hint}: ${d.text}`,
  );
  const css = readFileSync(TOKENS_CSS, 'utf8');
  const tokens = parseTokens(css);
  for (const name of findMotionGaps(css)) {
    problems.push(`motion animate-${name} — add .animate-${name} to the prefers-reduced-motion block of ${TOKENS_CSS}`);
  }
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
