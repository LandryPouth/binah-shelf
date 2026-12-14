import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

const web = path.resolve(__dirname, "..");
const oxlint = path.join(web, "node_modules/.bin/oxlint");
const config = path.join(web, ".oxlintrc.json");

/** oxlint's exit code and output on `files`, with the app's own config. The format is pinned: on GitHub
 * Actions oxlint switches to its `github` format, which drops the rule's message. */
function lint(files: string[], cwd = web): { code: number; output: string } {
  try {
    return { code: 0, output: execFileSync(oxlint, ["-c", config, "--format", "default", ...files], { cwd, encoding: "utf8" }) };
  } catch (error) {
    const failed = error as { status: number; stdout: string };
    return { code: failed.status, output: failed.stdout };
  }
}

describe("the raw router is refused by lint (story 16-02)", () => {
  it("useRouter from next/navigation in a component is an error that names the app's router", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "raw-router-"));
    const file = path.join(dir, "raw.tsx");
    writeFileSync(file, 'import { useRouter } from "next/navigation";\nexport const go = () => useRouter().push("/cart");\n');
    const { code, output } = lint([file], dir);
    expect(code).not.toBe(0);
    expect(output).toContain("no-restricted-imports");
    expect(output).toContain("@/i18n/navigation");
  });

  it("the app itself has none left", () => {
    const { output } = lint(["app", "components", "lib", "i18n"]);
    expect(output).not.toContain("no-restricted-imports");
  });
}, 60_000);
