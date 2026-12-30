#!/usr/bin/env node
/**
 * Fails when a GitHub workflow uses an action by tag or branch (story 13-02): a tag can be moved
 * to other code at any time, a full commit SHA cannot. Local actions (`./…`) and docker images by
 * digest are fine. Dependabot keeps the SHAs current (`.github/dependabot.yml`).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const USES = /^\s*(?:-\s+)?uses:\s*(['"]?)([^'"\s#]+)\1/;
const FULL_SHA = /@[0-9a-f]{40}$/;
const DOCKER_DIGEST = /^docker:\/\/[^@\s]+@sha256:[0-9a-f]{64}$/;

/** Each `uses:` of `text` not pinned to a full SHA, as « file:line action — what to do ». */
export function unpinnedActions(file, text) {
  const offenders = [];
  text.split('\n').forEach((line, index) => {
    const match = USES.exec(line);
    if (!match) return;
    const action = match[2];
    if (action.startsWith('./') || FULL_SHA.test(action) || DOCKER_DIGEST.test(action)) return;
    const name = action.split('@')[0];
    const ref = action.includes('@') ? action.slice(action.indexOf('@') + 1) : 'latest';
    offenders.push(`${file}:${index + 1} ${action} — pin it to a full 40-character commit SHA (uses: ${name}@<sha> # ${ref})`);
  });
  return offenders;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = fileURLToPath(new URL('../.github/workflows/', import.meta.url));
  const offenders = readdirSync(dir)
    .filter((file) => /\.ya?ml$/.test(file))
    .flatMap((file) => unpinnedActions(`.github/workflows/${file}`, readFileSync(join(dir, file), 'utf8')));
  if (offenders.length) {
    console.error(`Actions used by tag or branch (story 13-02):\n${offenders.map((o) => `  ${o}`).join('\n')}`);
    process.exit(1);
  }
}
