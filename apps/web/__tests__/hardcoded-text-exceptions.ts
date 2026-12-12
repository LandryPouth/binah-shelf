/**
 * What the hard-coded text detector (`no-hardcoded-text.test.ts`) lets through, each line with its
 * reason. A line names the file (from the repository root) and the exact text the detector reports;
 * a line nothing matches any more fails the test, so the registry never outlives its reason.
 */
export type HardcodedTextException = { file: string; text: string; reason: string };

export const HARDCODED_TEXT_EXCEPTIONS: readonly HardcodedTextException[] = [];

/** Files allowed to call `Intl.*`: the format modules every screen formats through. */
export const INTL_MODULES: readonly { file: string; reason: string }[] = [];

/** Folders the detector does not read: pages no reader can reach. */
export const EXCLUDED_FOLDERS: readonly { folder: string; reason: string }[] = [
  {
    folder: "apps/web/app/[locale]/(dev)",
    reason: "Developer-only pages (design gallery, component states), absent in production (`dev-routes.test.ts`): their sample copy shows the mockup's French on purpose.",
  },
];
