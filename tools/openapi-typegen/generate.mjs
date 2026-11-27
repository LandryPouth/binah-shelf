#!/usr/bin/env node
// Usage: binah-openapi-typegen <openapi.json> <output.ts>
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import openapiTS, { astToString } from 'openapi-typescript';

const [input, output] = process.argv.slice(2);
if (!input || !output) {
  console.error('usage: binah-openapi-typegen <openapi.json> <output.ts>');
  process.exit(2);
}
const ast = await openapiTS(pathToFileURL(resolve(input)));
const banner = '// Generated from apps/api/openapi.json by `pnpm generate:api`. Do not edit.\n';
writeFileSync(resolve(output), banner + astToString(ast));
console.log(`openapi-typegen: wrote ${output}`);
