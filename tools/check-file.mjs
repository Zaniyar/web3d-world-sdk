// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zaniyar Jahany
// Checks a web3d.json without any network: node tools/check-file.mjs path/to/web3d.json
import fs from 'node:fs';
import { Problems, readManifest } from '../server/manifest.mjs';

const [file] = process.argv.slice(2);
if (!file) {
  console.error('usage: node tools/check-file.mjs path/to/web3d.json');
  process.exit(2);
}
try {
  const json = JSON.parse(fs.readFileSync(file, 'utf8'));
  const { world, hints } = readManifest(json, new URL(json.url));
  for (const h of hints) console.log(`hint     ${h.where} ${h.say} ${h.fix}`);
  console.log(`ok       ${world.name}, ${world.arrivals.length} arrival point(s)`);
} catch (e) {
  if (e instanceof Problems) for (const p of e.list) console.error(`problem  ${p.where} ${p.say}\n         ${p.fix}`);
  else console.error(`problem  ${file}: ${e.message}`);
  process.exit(1);
}
