import { createHash } from "node:crypto";

/**
 * The text as it is keyed and sent: Unicode NFC, line breaks as `\n`, spaces at the end of each
 * line and around the whole removed. Two texts that read the same share one memory entry.
 */
export function normalise(text: string): string {
  return text
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t ]+$/u, ""))
    .join("\n")
    .trim();
}

/** What a memory key is made of: any change of one of them is another translation. */
export type MemoryKeyParts = {
  text: string;
  /** null: the provider detects it (`auto`). */
  sourceLang: string | null;
  targetLang: string;
  provider: string;
  optionsFingerprint: string;
  schemaVersion: number;
};

/** The memory key of a translation: sha256 (hex) of its normalised text and of everything that shapes it. */
export function memoryKey(parts: MemoryKeyParts): string {
  const payload = JSON.stringify([
    parts.schemaVersion,
    parts.provider,
    parts.optionsFingerprint,
    parts.sourceLang ?? "auto",
    parts.targetLang,
    normalise(parts.text),
  ]);
  return createHash("sha256").update(payload, "utf8").digest("hex");
}

/** A language tag's base subtag, lower case: `en-GB` → `en`. */
export function baseLanguage(tag: string): string {
  return tag.trim().toLowerCase().split(/[-_]/)[0] ?? "";
}

/** Whether `text` has nothing a translator could change: empty, or no letter at all (digits, emoji, punctuation). */
export function nothingToTranslate(text: string): boolean {
  return !/\p{L}/u.test(text);
}
