#!/usr/bin/env node
/**
 * Fails when a tracked file outside the planning documents names the project this
 * one was modelled on: code, config and copy must be Binah Shelf's own.
 * Planning documents (`docs/`, `epics/`) may cite it as a reference source, and the
 * workflow tool's run records (`.coding-flow/runs/`) may quote paths that do.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const FORBIDDEN = new RegExp(['bet', 'hl'].join(''), 'i');
// `.coding-flow/runs/` holds the workflow tool's own run records (commands and paths it ran).
const ALLOWED_PREFIXES = ['docs/', 'epics/', '.coding-flow/runs/'];
const SELF = relative(process.cwd(), fileURLToPath(import.meta.url));

export function findOffenders(files, read) {
  const offenders = [];
  for (const file of files) {
    if (ALLOWED_PREFIXES.some((prefix) => file.startsWith(prefix))) continue;
    if (FORBIDDEN.test(file)) {
      offenders.push(`${file} (path)`);
      continue;
    }
    let text;
    try {
      text = read(file);
    } catch {
      continue; // deleted in the working tree but still tracked
    }
    const line = text.split('\n').findIndex((l) => FORBIDDEN.test(l));
    if (line !== -1) offenders.push(`${file}:${line + 1}`);
  }
  return offenders;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' })
    .split('\0')
    .filter((f) => f && f !== SELF);
  const offenders = findOffenders(files, (f) => readFileSync(f, 'utf8'));
  if (offenders.length > 0) {
    console.error(`check-project-name: the reference project's project name appears in:\n  ${offenders.join('\n  ')}`);
    process.exit(1);
  }
}
