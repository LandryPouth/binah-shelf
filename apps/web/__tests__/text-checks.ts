/**
 * The checks behind the four CI tests of story 12-07: catalogue parity, ICU arguments, API codes
 * with their message, and French written in a component. Pure functions over text and trees, so
 * each test proves its red case on a fixture before it reads the real files.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { parse } from "@babel/parser";

export type MessageTree = { [key: string]: string | MessageTree };

/** Every leaf key of a message tree, as `group.part.key`. */
export function leafKeys(tree: MessageTree, prefix = ""): string[] {
  return Object.entries(tree).flatMap(([key, value]) =>
    typeof value === "object" && value !== null ? leafKeys(value, `${prefix}${key}.`) : [`${prefix}${key}`],
  );
}

/** The leaf message under `group.part.key`, or undefined. */
export function messageAt(tree: MessageTree, key: string): string | undefined {
  let node: string | MessageTree | undefined = tree;
  for (const part of key.split(".")) {
    if (typeof node !== "object" || node === null) return undefined;
    node = node[part];
  }
  return typeof node === "string" ? node : undefined;
}

/** Keys one catalogue has and the other lacks, each side named. */
export function parityGaps(fr: MessageTree, en: MessageTree): string[] {
  const french = new Set(leafKeys(fr));
  const english = new Set(leafKeys(en));
  return [
    ...[...french].filter((key) => !english.has(key)).map((key) => `${key} — in fr.json, missing from en.json`),
    ...[...english].filter((key) => !french.has(key)).map((key) => `${key} — in en.json, missing from fr.json`),
  ];
}

/**
 * The arguments of an ICU message: `name → type`, with `plural`, `select`, `selectordinal`,
 * `number`, `date`, `time` or `text` (a bare `{name}`), and `<tag>` for a rich-text tag. Nested
 * branches add theirs. ICU quoting is honoured: `''` is an apostrophe, and `'` before `{`, `}` or
 * `#` quotes up to the next lone `'`; a typographic ’ is plain text.
 */
export function icuArguments(message: string): Map<string, string> {
  return icuDetails(message).args;
}

/**
 * What an ICU message says, read once: its arguments (see `icuArguments`), the plurals and
 * selectordinals whose branches show their number with `#`, those whose `other` branch shows it
 * (`#`, or the argument itself: `other {{count} books}`), and the plural, select or selectordinal
 * arguments that have no `other` branch (formatjs throws on those at run time).
 */
export function icuDetails(message: string): {
  args: Map<string, string>;
  hashed: Set<string>;
  shownInOther: Set<string>;
  withoutOther: string[];
  selectBranches: Map<string, Set<string>>;
} {
  const found = new Map<string, string>();
  const hashed = new Set<string>();
  const shownInOther = new Set<string>();
  const withoutOther: string[] = [];
  /** `name|selector` of each `select` branch → the arguments and tags it shows (nested ones included). */
  const selectBranches = new Map<string, Set<string>>();
  /** The `select` branches being read, innermost last: an argument read inside belongs to each. */
  const openBranches: Set<string>[] = [];
  /** The counted arguments whose branch is being read, innermost last, with whether it is `other`. */
  const plurals: { name: string; other: boolean }[] = [];
  let i = 0;

  const add = (name: string, type: string) => {
    for (const branch of openBranches) branch.add(name);
    const before = found.get(name);
    // A name used bare and formatted elsewhere keeps the stronger type.
    if (!before || before === "text") found.set(name, type);
  };

  /** Plain text up to a `{` or (inside a branch) its closing `}`; returns at `}` or the end. */
  const text = (inBranch: boolean): void => {
    /** Rich-text tags opened in this stretch of text: formatjs throws on one left open or closed out of order. */
    const tags: string[] = [];
    const closeAll = () => {
      if (tags.length > 0) throw new Error(`unclosed <${tags[tags.length - 1]}> in « ${message} »`);
    };
    while (i < message.length) {
      const c = message[i]!;
      if (c === "'") {
        const next = message[i + 1];
        if (next === "'") {
          i += 2;
          continue;
        }
        if (next === "{" || next === "}" || next === "#" || next === "<") {
          const end = message.indexOf("'", i + 1);
          i = end === -1 ? message.length : end + 1;
          continue;
        }
        i += 1;
        continue;
      }
      if (c === "{") {
        argument();
        continue;
      }
      if (c === "#" && plurals.length > 0) {
        const inner = plurals[plurals.length - 1]!;
        hashed.add(inner.name);
        if (inner.other) shownInOther.add(inner.name);
        i += 1;
        continue;
      }
      if (c === "}") {
        closeAll();
        if (inBranch) return;
        throw new Error(`unbalanced } at ${i} in « ${message} »`);
      }
      if (c === "<") {
        const tag = /^<(\/?)([A-Za-z][\w-]*)\s*(\/?)>/.exec(message.slice(i));
        if (tag) {
          const [, closing, name, selfClosing] = tag;
          if (closing) {
            if (tags.pop() !== name) throw new Error(`</${name}> closes no open <${name}> in « ${message} »`);
          } else if (!selfClosing) {
            tags.push(name!);
          }
          add(`<${name}>`, "tag");
          i += tag[0].length;
          continue;
        }
      }
      i += 1;
    }
    closeAll();
    if (inBranch) throw new Error(`unclosed { in « ${message} »`);
  };

  /** At a `{`: name, then `}` or `, type` with its style or branches. */
  const argument = (): void => {
    const head = /^\{\s*([\w.]+)\s*(?:,\s*(\w+)\s*)?/.exec(message.slice(i));
    if (!head) throw new Error(`unreadable argument at ${i} in « ${message} »`);
    const name = head[1]!;
    const type = head[2] ?? "text";
    i += head[0].length;
    add(name, type);
    if (plurals.some((counted) => counted.name === name && counted.other)) shownInOther.add(name);
    if (message[i] === "}") {
      i += 1;
      return;
    }
    if (message[i] !== ",") throw new Error(`unreadable argument ${name} in « ${message} »`);
    i += 1;
    if (type === "plural" || type === "select" || type === "selectordinal") {
      const counted = type !== "select";
      let other = false;
      // Selectors (`=0`, `one`, `offset:1`, `other`) each followed by a branch `{…}`.
      while (i < message.length) {
        while (/\s/.test(message[i] ?? "")) i += 1;
        if (message[i] === "}") {
          i += 1;
          if (!other) withoutOther.push(`{${name}, ${type}}`);
          return;
        }
        const selector = /^(offset:\s*\d+|=?[\w-]+)\s*/.exec(message.slice(i));
        if (!selector) throw new Error(`unreadable branch of ${name} in « ${message} »`);
        i += selector[0].length;
        if (selector[1]!.startsWith("offset")) continue;
        if (selector[1] === "other") other = true;
        if (message[i] !== "{") throw new Error(`branch of ${name} without {…} in « ${message} »`);
        i += 1;
        if (counted) plurals.push({ name, other: selector[1] === "other" });
        const branch = new Set<string>();
        if (!counted) {
          selectBranches.set(`${name}|${selector[1]}`, branch);
          openBranches.push(branch);
        }
        text(true);
        if (counted) plurals.pop();
        else openBranches.pop();
        i += 1; // the branch's closing }
      }
      throw new Error(`unclosed ${type} ${name} in « ${message} »`);
    }
    // A style (`number, ::currency/XAF`, `date, short`): skip to the closing }.
    const end = message.indexOf("}", i);
    if (end === -1) throw new Error(`unclosed argument ${name} in « ${message} »`);
    i = end + 1;
  };

  text(false);
  return { args: found, hashed, shownInOther, withoutOther, selectBranches };
}

/** An argument named like a count (`count`, `n`, `total`, `bookCount`…): a plain one may be pluralised. */
const COUNT_NAME = /^(n|count|total|quantity|amount|number|minutes|hours|days)$|(Count|Total|Quantity)$/;
const COUNTED = new Set(["plural", "selectordinal"]);

/**
 * Whether English may say a French argument this way. A `plural`, `select` or `selectordinal`
 * must stay one (turning it into text loses the grammar); a number, or a plain argument named
 * like a count, may become a `plural` in English, which pluralises where French writes
 * « {count} min ». A plain `{name}` never becomes a plural: formatjs would need a number.
 */
function compatible(name: string, frenchType: string, englishType: string): boolean {
  if (frenchType === englishType) return true;
  if (!COUNTED.has(englishType)) return false;
  return frenchType === "number" || (frenchType === "text" && COUNT_NAME.test(name));
}

/** Keys whose English message does not carry the French one's arguments, with the difference. */
export function icuGaps(fr: MessageTree, en: MessageTree): string[] {
  const gaps: string[] = [];
  for (const key of leafKeys(fr)) {
    const french = messageAt(fr, key)!;
    const english = messageAt(en, key);
    if (english === undefined) continue; // parity's job
    let frDetails: ReturnType<typeof icuDetails>;
    let enDetails: ReturnType<typeof icuDetails>;
    try {
      frDetails = icuDetails(french);
      enDetails = icuDetails(english);
    } catch (error) {
      gaps.push(`${key} — ${(error as Error).message}`);
      continue;
    }
    const frArgs = frDetails.args;
    const enArgs = enDetails.args;
    const describe = (args: Map<string, string>) =>
      [...args].map(([name, type]) => `${name}:${type}`).sort().join(", ");
    const same =
      frArgs.size === enArgs.size && [...frArgs].every(([name, type]) => enArgs.has(name) && compatible(name, type, enArgs.get(name)!));
    if (!same) {
      gaps.push(`${key} — fr {${describe(frArgs)}} ≠ en {${describe(enArgs)}}`);
    }
    for (const name of frDetails.hashed) {
      if (COUNTED.has(enArgs.get(name) ?? "") && !enDetails.hashed.has(name)) gaps.push(`${key} — fr shows the number of {${name}} (#), en never does`);
    }
    // French shows the number in its `other` branch (« # livres »): English's `other`, read for 0 and 2+, must too.
    for (const name of frDetails.shownInOther) {
      const alreadyNamed =
        (frDetails.hashed.has(name) && !enDetails.hashed.has(name)) || enDetails.withoutOther.some((argument) => argument.startsWith(`{${name},`));
      if (!alreadyNamed && COUNTED.has(enArgs.get(name) ?? "") && !enDetails.shownInOther.has(name)) {
        gaps.push(`${key} — fr shows {${name}} in its other branch, en's other branch never does`);
      }
    }
    // A `select` branch both languages have must show what the French one shows (« {name} est là » in each).
    for (const [branch, frShown] of frDetails.selectBranches) {
      const enShown = enDetails.selectBranches.get(branch);
      if (!enShown) continue;
      const lost = [...frShown].filter((name) => !enShown.has(name));
      if (lost.length > 0) gaps.push(`${key} — en branch ${branch.replace("|", " → ")} drops ${lost.map((name) => `{${name}}`).join(", ")}`);
    }
    // French « {count} livres » shows the number; an English plural must still show it where it is read most.
    for (const [name, type] of frArgs) {
      if ((type === "text" || type === "number") && COUNTED.has(enArgs.get(name) ?? "") && !enDetails.shownInOther.has(name)) {
        gaps.push(`${key} — fr shows {${name}}, en's other branch never does`);
      }
    }
    for (const argument of frDetails.withoutOther) gaps.push(`${key} — fr ${argument} has no other branch`);
    for (const argument of enDetails.withoutOther) gaps.push(`${key} — en ${argument} has no other branch`);
  }
  return gaps;
}

/** The codes of `API_ERROR_CODES = [ 'A', 'B', … ]` in `error-codes.ts`. */
export function listedCodes(source: string): string[] {
  const list = /API_ERROR_CODES\s*=\s*\[([\s\S]*?)\]/.exec(source);
  if (!list) throw new Error("API_ERROR_CODES not found");
  return [...list[1]!.matchAll(/['"]([A-Z][A-Z0-9_]*)['"]/g)].map((match) => match[1]!);
}

/** The literal codes of every `new ApiError(status, 'CODE', …)` in a source text, across lines. */
export function thrownCodes(source: string): string[] {
  return [...source.matchAll(/new ApiError\(\s*[^,]+,\s*['"]([A-Z][A-Z0-9_]*)['"]/g)].map((match) => match[1]!);
}

/** The literal `code: "CODE"` a web API route answers with. */
export function routeCodes(source: string): string[] {
  return [...source.matchAll(/\bcode:\s*['"]([A-Z][A-Z0-9_]*)['"]/g)].map((match) => match[1]!);
}

/** The `const NAME = 'CODE'` of a source text, by name (an audit code kept in a constant). */
export function codeConstants(source: string): Map<string, string> {
  return new Map([...source.matchAll(/\bconst\s+([A-Z][A-Z0-9_]*)\s*=\s*['"]([A-Z][A-Z0-9_]*)['"]/g)].map((match) => [match[1]!, match[2]!]));
}

/**
 * The audit codes a source text writes (story 10-02): in a file that calls `audit.record(`, each
 * `action: 'CODE'` and each upper-case constant an `action:` names (`action: seen ? SEEN : CLEARED`),
 * read through `constants` (every `const NAME = 'CODE'` of apps/api/src). A constant no file declares
 * stays as its name, so the check names it rather than miss it.
 */
export function writtenAuditCodes(source: string, constants: ReadonlyMap<string, string>): string[] {
  if (!/\baudit\.record\(/.test(source)) return [];
  const codes = [...source.matchAll(/\baction:\s*([^,\n}]+)/g)].flatMap((match) => {
    const expression = match[1]!;
    const literals = [...expression.matchAll(/['"]([A-Z][A-Z0-9_]*)['"]/g)].map((literal) => literal[1]!);
    const names = [...expression.replace(/['"][^'"]*['"]/g, "").matchAll(/\b([A-Z][A-Z0-9_]{2,})\b/g)].map((name) => constants.get(name[1]!) ?? name[1]!);
    return [...literals, ...names];
  });
  return [...new Set(codes)];
}

/**
 * The `action:` expressions of a file that calls `audit.record(` from which `writtenAuditCodes`
 * reads no code (no literal, no upper-case constant: `action: decision.action`). Review 1, P3: such
 * a code passes through a variable, so the scan cannot see it; the test lists each one it accepts,
 * with where its codes are written, and fails on any new one.
 */
export function unresolvedAuditActions(source: string): string[] {
  if (!/\baudit\.record\(/.test(source)) return [];
  return [...source.matchAll(/\baction:\s*([^,\n}]+)/g)]
    .map((match) => match[1]!.trim())
    // A type's member (`action: string;`) is no write.
    .filter((expression) => !/^(string|AuditAction)\b/.test(expression))
    .filter((expression) => !/['"][A-Z][A-Z0-9_]*['"]/.test(expression) && !/\b[A-Z][A-Z0-9_]{2,}\b/.test(expression.replace(/['"][^'"]*['"]/g, "")));
}

/** Codes listed without `errors.<CODE>` in a catalogue, the catalogue named. */
export function codesWithoutMessage(codes: readonly string[], catalogues: Record<string, MessageTree>): string[] {
  return Object.entries(catalogues).flatMap(([name, tree]) =>
    codes.filter((code) => messageAt(tree, `errors.${code}`) === undefined).map((code) => `${code} — no errors.${code} in ${name}`),
  );
}

// ---------------------------------------------------------------------------------------------
// French written in a component.

const ACCENTED = /[àâäçéèêëîïôöùûüÿœæÀÂÄÇÉÈÊËÎÏÔÖÙÛÜŸŒÆ«»]/;
const FRENCH_WORDS = /(^|[^\p{L}])(le|la|les|des|du|une|aux|vous|votre|vos|nos|notre|mes|mon|ma|avec|pour|dans|sur|est|sont|cette|ces)(?=[^\p{L}]|$)/iu;
/** A word: two letters in a row. JSX text and braced JSX children carry none (punctuation, « — », « ✓ » pass). */
const WORD = /\p{L}\p{L}/u;
/** Props whose literal value is never read by a reader (classes, routes, ids, variants…). Every other prop is read. */
const CODE_PROPS = new Set([
  "className", "href", "src", "srcSet", "sizes", "id", "key", "ref", "variant", "size", "type", "name", "htmlFor", "role", "as",
  "side", "align", "inputMode", "autoComplete", "rel", "target", "method", "action", "form", "lang", "dir", "mode", "orientation",
  "aria-controls", "aria-labelledby", "aria-describedby", "aria-haspopup", "aria-current", "aria-live", "fill", "stroke", "viewBox",
]);
const LOCALE_METHODS = new Set(["toLocaleString", "toLocaleDateString", "toLocaleTimeString"]);
const FUNCTIONS = new Set(["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression", "ObjectMethod", "ClassMethod"]);
const META = new Set(["loc", "start", "end", "extra", "leadingComments", "trailingComments", "innerComments", "comments", "tokens"]);

export function looksFrench(text: string): boolean {
  return ACCENTED.test(text) || FRENCH_WORDS.test(text);
}

export type Finding = { file: string; line: number; text: string; rule: "french" | "text" | "locale" };

type Node = { type: string; loc?: { start: { line: number } }; [key: string]: unknown };

function children(node: Node): Node[] {
  const out: Node[] = [];
  for (const key of Object.keys(node)) {
    if (META.has(key)) continue;
    const value = node[key];
    if (Array.isArray(value)) {
      for (const item of value) if (item && typeof (item as Node).type === "string") out.push(item as Node);
    } else if (value && typeof (value as Node).type === "string") out.push(value as Node);
  }
  return out;
}

/**
 * The literal strings of an expression a prop, a toast or a JSX child receives: strings,
 * templates, branches, and the values of an object (`toast(…, { description })`, `metadata`).
 */
function literals(node: Node | undefined | null): Node[] {
  if (!node) return [];
  switch (node.type) {
    case "StringLiteral":
    case "TemplateElement":
      return [node];
    case "TemplateLiteral":
      return (node.quasis as Node[]) ?? [];
    case "JSXExpressionContainer":
      return literals(node.expression as Node);
    case "ConditionalExpression":
      return [...literals(node.consequent as Node), ...literals(node.alternate as Node)];
    case "LogicalExpression":
      // `test && "text"` shows the right side only; `a || "text"` and `a ?? "text"` may show either.
      return node.operator === "&&" ? literals(node.right as Node) : [...literals(node.left as Node), ...literals(node.right as Node)];
    case "BinaryExpression":
      // Only a concatenation shows its strings; a comparison (`kind === "waves"`) shows none.
      return node.operator === "+" ? [...literals(node.left as Node), ...literals(node.right as Node)] : [];
    case "ObjectExpression":
      return ((node.properties as Node[]) ?? []).flatMap((property) => (property.type === "ObjectProperty" ? literals(property.value as Node) : []));
    case "TSAsExpression":
    case "TSSatisfiesExpression":
    case "ParenthesizedExpression":
      return literals(node.expression as Node);
    case "CallExpression": {
      // `String("…")`, and a string's own method (`"…".trim()`, `` `…`.toUpperCase() ``) still show it.
      const callee = node.callee as Node;
      if (callee.type === "Identifier" && callee.name === "String") return literals(((node.arguments as Node[]) ?? [])[0]);
      if (callee.type === "MemberExpression" && !callee.computed) return literals(callee.object as Node);
      return [];
    }
    default:
      return [];
  }
}

function literalText(node: Node): string {
  if (node.type === "TemplateElement") return ((node.value as { cooked?: string; raw: string }).cooked ?? (node.value as { raw: string }).raw);
  return typeof node.value === "string" ? node.value : "";
}

function propName(node: Node): string {
  const name = node.name as Node;
  if (name.type === "JSXNamespacedName") return `${String((name.namespace as Node).name)}:${String((name.name as Node).name)}`;
  return String(name.name);
}

/**
 * The local names `toast` goes by in a file: `toast`, any `import { toast as notify }`, and the
 * namespaces it is reached through (`import * as sonner from "sonner"` → `sonner.toast`).
 */
function toastNames(ast: Node): { names: Set<string>; namespaces: Set<string> } {
  const names = new Set(["toast"]);
  const namespaces = new Set<string>();
  const body = ((ast.program as Node | undefined)?.body as Node[]) ?? [];
  for (const statement of body) {
    if (statement.type !== "ImportDeclaration") continue;
    for (const specifier of (statement.specifiers as Node[]) ?? []) {
      if (specifier.type === "ImportSpecifier" && (specifier.imported as Node).name === "toast") names.add(String((specifier.local as Node).name));
      if (specifier.type === "ImportNamespaceSpecifier") namespaces.add(String((specifier.local as Node).name));
    }
  }
  return { names, namespaces };
}

const isMember = (node: Node) => node.type === "MemberExpression" || node.type === "OptionalMemberExpression";

/** Whether an expression is `toast` itself: a local name, or `<namespace>.toast`. */
function isToastName(node: Node, toasts: ReturnType<typeof toastNames>): boolean {
  if (node.type === "Identifier") return toasts.names.has(String(node.name));
  return (
    isMember(node) &&
    !node.computed &&
    (node.property as Node).name === "toast" &&
    (node.object as Node).type === "Identifier" &&
    toasts.namespaces.has(String((node.object as Node).name))
  );
}

/** `toast("…")`, `toast.error("…")`, `notify.success(…)`, `sonner.toast.error(…)`… */
function isToast(callee: Node, toasts: ReturnType<typeof toastNames>): boolean {
  return isToastName(callee, toasts) || (isMember(callee) && isToastName(callee.object as Node, toasts));
}

/** `globalThis`, `window` and `self`: `Intl` reached through them is still `Intl`. */
const GLOBALS = new Set(["globalThis", "window", "self"]);

const isJsxParent = (parent: Node | undefined) => parent?.type === "JSXElement" || parent?.type === "JSXFragment";

/**
 * Text and locale formatting a source file writes where a reader sees it. Any word written as JSX
 * text or as a braced string among JSX children (French or not: it must come from a catalogue);
 * French in any prop but code props (`className`, `href`, `variant`…), in `toast(…)` strings and
 * options, and in `export const metadata`; and `"fr-FR"`, a `toLocale*()` with no locale, `undefined`
 * or a French one, or any `Intl` (outside the format modules). Comments are never read: the parser
 * keeps them apart from the code; TypeScript types (`Intl.DateTimeFormatOptions`) are not code.
 */
export function scanSource(file: string, source: string, options: { intlAllowed?: boolean } = {}): Finding[] {
  const ast = parse(source, { sourceType: "module", plugins: ["typescript", "jsx"], errorRecovery: true }) as unknown as Node;
  const findings: Finding[] = [];
  const toasts = toastNames(ast);
  const at = (node: Node) => node.loc?.start.line ?? 0;
  const tidy = (text: string) => text.replace(/\s+/g, " ").trim();
  const french = (node: Node, text: string) => {
    const trimmed = tidy(text);
    if (trimmed && looksFrench(trimmed)) findings.push({ file, line: at(node), text: trimmed, rule: "french" });
  };
  const words = (node: Node, text: string) => {
    const trimmed = tidy(text);
    if (WORD.test(trimmed)) findings.push({ file, line: at(node), text: trimmed, rule: "text" });
  };
  const locale = (node: Node, text: string) => findings.push({ file, line: at(node), text, rule: "locale" });

  const call = (node: Node) => {
    const callee = node.callee as Node;
    const args = (node.arguments as Node[]) ?? [];
    if (isToast(callee, toasts)) for (const argument of args) for (const literal of literals(argument)) french(literal, literalText(literal));
    if ((callee.type === "MemberExpression" || callee.type === "OptionalMemberExpression") && !callee.computed) {
      const method = String((callee.property as Node).name);
      if (!LOCALE_METHODS.has(method)) return;
      const first = args[0];
      if (!first || (first.type === "Identifier" && first.name === "undefined")) locale(node, `${method}() without a locale`);
      // Any locale written by hand skips the app's (« "fr-FR" » is already named as a literal).
      else if (first.type === "StringLiteral" && first.value !== "fr-FR") locale(node, `${method}("${String(first.value)}")`);
      else if (first.type === "TemplateLiteral" && ((first.expressions as Node[]) ?? []).length === 0) {
        const written = ((first.quasis as Node[]) ?? []).map(literalText).join("");
        if (written !== "fr-FR") locale(node, `${method}("${written}")`);
      }
    }
  };

  /** What `generateMetadata` returns: its `return` statements, or an arrow's body, never a nested function's. */
  const metadataReturns = (fn: Node) => {
    const body = fn.body as Node;
    if (body.type !== "BlockStatement") {
      for (const literal of literals(body)) french(literal, literalText(literal));
      return;
    }
    const walk = (node: Node) => {
      if (node.type === "ReturnStatement") for (const literal of literals(node.argument as Node)) french(literal, literalText(literal));
      for (const child of children(node)) if (!FUNCTIONS.has(child.type)) walk(child);
    };
    walk(body);
  };

  const visit = (node: Node, parent?: Node) => {
    switch (node.type) {
      case "JSXText":
        words(node, String(node.value));
        break;
      case "JSXExpressionContainer":
        if (isJsxParent(parent)) for (const literal of literals(node.expression as Node)) words(literal, literalText(literal));
        break;
      case "JSXAttribute": {
        const name = propName(node);
        if (!CODE_PROPS.has(name) && !name.startsWith("data-")) for (const literal of literals(node.value as Node)) french(literal, literalText(literal));
        // The prop's literal value is read here (a braced one is not a JSX child, so `words` skips it);
        // what the prop holds is still visited: a toast in `onClick`, JSX in `fallback`, a locale.
        break;
      }
      case "FunctionDeclaration":
        if ((node.id as Node | null)?.name === "generateMetadata") metadataReturns(node);
        break;
      case "CallExpression":
      case "OptionalCallExpression":
        call(node);
        break;
      case "VariableDeclarator":
        if ((node.id as Node).type === "Identifier" && (node.id as Node).name === "metadata") {
          for (const literal of literals(node.init as Node)) french(literal, literalText(literal));
        }
        if ((node.id as Node).type === "Identifier" && (node.id as Node).name === "generateMetadata" && node.init) metadataReturns(node.init as Node);
        break;
      case "StringLiteral":
        if (node.value === "fr-FR") locale(node, '"fr-FR"');
        break;
      case "TemplateElement":
        if (literalText(node).includes("fr-FR")) locale(node, '"fr-FR"');
        break;
      case "MemberExpression":
      case "OptionalMemberExpression":
        if (!options.intlAllowed && (node.object as Node).type === "Identifier" && (node.object as Node).name === "Intl") {
          const property = node.property as Node;
          locale(node, `Intl.${String(node.computed && property.type === "StringLiteral" ? property.value : node.computed ? "[…]" : property.name)}`);
        }
        if (
          !options.intlAllowed &&
          !node.computed &&
          (node.property as Node).name === "Intl" &&
          (node.object as Node).type === "Identifier" &&
          GLOBALS.has(String((node.object as Node).name))
        ) {
          locale(node, `${String((node.object as Node).name)}.Intl`);
        }
        break;
      case "Identifier": {
        const member = (parent?.type === "MemberExpression" || parent?.type === "OptionalMemberExpression") && (parent.object === node || (parent.property === node && !parent.computed));
        const typeName = parent?.type === "TSQualifiedName";
        if (!options.intlAllowed && node.name === "Intl" && !member && !typeName) locale(node, "Intl");
        break;
      }
    }
    for (const child of children(node)) visit(child, node);
  };
  visit(ast);
  return findings;
}

/** Source files under the given folders: `.ts`/`.tsx`, never tests nor their folders. */
export function sourceFiles(root: string, folders: string[]): string[] {
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) return name === "__tests__" || name === "node_modules" || name === ".next" ? [] : walk(path);
      return /\.tsx?$/.test(name) && !/\.(test|spec)\.tsx?$/.test(name) && !name.endsWith(".d.ts") ? [relative(root, path)] : [];
    });
  return folders.flatMap((folder) => walk(join(root, folder))).sort();
}

export function readText(root: string, file: string): string {
  return readFileSync(join(root, file), "utf8");
}
