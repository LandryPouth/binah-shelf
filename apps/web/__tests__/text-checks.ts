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
  const found = new Map<string, string>();
  let i = 0;

  const add = (name: string, type: string) => {
    const before = found.get(name);
    // A name used bare and formatted elsewhere keeps the stronger type.
    if (!before || before === "text") found.set(name, type);
  };

  /** Plain text up to a `{` or (inside a branch) its closing `}`; returns at `}` or the end. */
  const text = (inBranch: boolean): void => {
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
      if (c === "}") {
        if (inBranch) return;
        throw new Error(`unbalanced } at ${i} in « ${message} »`);
      }
      if (c === "<") {
        const tag = /^<\/?([A-Za-z][\w-]*)\s*\/?>/.exec(message.slice(i));
        if (tag) {
          add(`<${tag[1]}>`, "tag");
          i += tag[0].length;
          continue;
        }
      }
      i += 1;
    }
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
    if (message[i] === "}") {
      i += 1;
      return;
    }
    if (message[i] !== ",") throw new Error(`unreadable argument ${name} in « ${message} »`);
    i += 1;
    if (type === "plural" || type === "select" || type === "selectordinal") {
      // Selectors (`=0`, `one`, `offset:1`, `other`) each followed by a branch `{…}`.
      while (i < message.length) {
        while (/\s/.test(message[i] ?? "")) i += 1;
        if (message[i] === "}") {
          i += 1;
          return;
        }
        const selector = /^(offset:\s*\d+|=?[\w-]+)\s*/.exec(message.slice(i));
        if (!selector) throw new Error(`unreadable branch of ${name} in « ${message} »`);
        i += selector[0].length;
        if (selector[1]!.startsWith("offset")) continue;
        if (message[i] !== "{") throw new Error(`branch of ${name} without {…} in « ${message} »`);
        i += 1;
        text(true);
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
  return found;
}

/**
 * Whether English may say a French argument this way. A `plural`, `select` or `selectordinal`
 * must stay one (turning it into text loses the grammar); a plain or numeric argument may
 * become a `plural` in English, which pluralises where French writes « {count} min ».
 */
function compatible(frenchType: string, englishType: string): boolean {
  if (frenchType === englishType) return true;
  return (frenchType === "text" || frenchType === "number") && (englishType === "plural" || englishType === "selectordinal");
}

/** Keys whose English message does not carry the French one's arguments, with the difference. */
export function icuGaps(fr: MessageTree, en: MessageTree): string[] {
  const gaps: string[] = [];
  for (const key of leafKeys(fr)) {
    const french = messageAt(fr, key)!;
    const english = messageAt(en, key);
    if (english === undefined) continue; // parity's job
    let frArgs: Map<string, string>;
    let enArgs: Map<string, string>;
    try {
      frArgs = icuArguments(french);
      enArgs = icuArguments(english);
    } catch (error) {
      gaps.push(`${key} — ${(error as Error).message}`);
      continue;
    }
    const describe = (args: Map<string, string>) =>
      [...args].map(([name, type]) => `${name}:${type}`).sort().join(", ");
    const same =
      frArgs.size === enArgs.size && [...frArgs].every(([name, type]) => enArgs.has(name) && compatible(type, enArgs.get(name)!));
    if (!same) {
      gaps.push(`${key} — fr {${describe(frArgs)}} ≠ en {${describe(enArgs)}}`);
    }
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

/** Codes listed without `errors.<CODE>` in a catalogue, the catalogue named. */
export function codesWithoutMessage(codes: readonly string[], catalogues: Record<string, MessageTree>): string[] {
  return Object.entries(catalogues).flatMap(([name, tree]) =>
    codes.filter((code) => messageAt(tree, `errors.${code}`) === undefined).map((code) => `${code} — no errors.${code} in ${name}`),
  );
}

// ---------------------------------------------------------------------------------------------
// French written in a component.

const ACCENTED = /[àâäçéèêëîïôöùûüÿœæÀÂÄÇÉÈÊËÎÏÔÖÙÛÜŸŒÆ«»]/;
const FRENCH_WORDS = /(^|[^\p{L}])(le|la|les|des|du|vous|votre)(?=[^\p{L}]|$)/iu;
const TEXT_PROPS = new Set(["placeholder", "aria-label", "title", "alt", "label"]);
const LOCALE_METHODS = new Set(["toLocaleString", "toLocaleDateString", "toLocaleTimeString"]);
const META = new Set(["loc", "start", "end", "extra", "leadingComments", "trailingComments", "innerComments", "comments", "tokens"]);

export function looksFrench(text: string): boolean {
  return ACCENTED.test(text) || FRENCH_WORDS.test(text);
}

export type Finding = { file: string; line: number; text: string; rule: "french" | "locale" };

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

/** The literal strings of an expression a prop or a toast receives (strings, templates, branches). */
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
    case "BinaryExpression":
      return [...literals(node.left as Node), ...literals(node.right as Node)];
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

/** `toast("…")`, `toast.error("…")`, `toast.success(…)`… */
function isToast(callee: Node): boolean {
  if (callee.type === "Identifier") return callee.name === "toast";
  return callee.type === "MemberExpression" && (callee.object as Node).type === "Identifier" && (callee.object as Node).name === "toast";
}

/**
 * French text and locale formatting a source file writes where a reader sees it: JSX text,
 * the text props (`placeholder`, `aria-label`, `title`, `alt`, `label`), `toast(…)` strings; and
 * `"fr-FR"`, a bare `toLocale*()` or any `Intl.*` (outside the format modules). Comments are never
 * read: the parser keeps them apart from the code.
 */
export function scanSource(file: string, source: string, options: { intlAllowed?: boolean } = {}): Finding[] {
  const ast = parse(source, { sourceType: "module", plugins: ["typescript", "jsx"], errorRecovery: true }) as unknown as Node;
  const findings: Finding[] = [];
  const at = (node: Node) => node.loc?.start.line ?? 0;
  const french = (node: Node, text: string) => {
    const trimmed = text.replace(/\s+/g, " ").trim();
    if (trimmed && looksFrench(trimmed)) findings.push({ file, line: at(node), text: trimmed, rule: "french" });
  };
  const locale = (node: Node, text: string) => findings.push({ file, line: at(node), text, rule: "locale" });

  const visit = (node: Node) => {
    switch (node.type) {
      case "JSXText":
        french(node, String(node.value));
        break;
      case "JSXAttribute": {
        if (TEXT_PROPS.has(propName(node))) for (const literal of literals(node.value as Node)) french(literal, literalText(literal));
        break;
      }
      case "CallExpression": {
        const callee = node.callee as Node;
        if (isToast(callee)) {
          for (const argument of (node.arguments as Node[]) ?? []) for (const literal of literals(argument)) french(literal, literalText(literal));
        }
        if (callee.type === "MemberExpression" && !callee.computed) {
          const method = String((callee.property as Node).name);
          if (LOCALE_METHODS.has(method) && ((node.arguments as Node[]) ?? []).length === 0) locale(node, `${method}() without a locale`);
        }
        break;
      }
      case "StringLiteral":
        if (node.value === "fr-FR") locale(node, '"fr-FR"');
        break;
      case "TemplateElement":
        if (literalText(node).includes("fr-FR")) locale(node, '"fr-FR"');
        break;
      case "MemberExpression":
        if (!options.intlAllowed && (node.object as Node).type === "Identifier" && (node.object as Node).name === "Intl") {
          locale(node, `Intl.${String((node.property as Node).name)}`);
        }
        break;
    }
    for (const child of children(node)) visit(child);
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
