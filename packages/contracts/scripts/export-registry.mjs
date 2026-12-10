#!/usr/bin/env node
/**
 * Writes the engine registry to JSON so the Python kernel can serve exactly the
 * same declarations the frontend renders. The TypeScript module is the source
 * of truth; `apps/api/tests/test_registry_parity.py` fails when this file drifts.
 *
 * Usage:
 *   node packages/contracts/scripts/export-registry.mjs --write <path>
 *   node packages/contracts/scripts/export-registry.mjs           # stdout
 */
import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const { ENGINES } = await import(pathToFileURL(resolve(here, '../src/index.ts')).href);
const json = `${JSON.stringify(ENGINES, null, 2)}\n`;

const writeIndex = process.argv.indexOf('--write');
if (writeIndex !== -1) {
  const target = process.argv[writeIndex + 1];
  if (!target) {
    console.error('export-registry: --write needs a path');
    process.exit(2);
  }
  writeFileSync(resolve(process.cwd(), target), json, 'utf8');
  console.error(`export-registry: wrote ${ENGINES.length} engines to ${target}`);
} else {
  process.stdout.write(json);
}
