// Share the offline build. Keep the old pilot link and its explicit query overrides.
import { existsSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { rogueTrail } from '../src/content/generated/rogueTrail.js';

const game = 'download/AshenSpire.html';
if (!existsSync(resolve('build', game))) throw Error('Build the standalone game first.');
const params = JSON.stringify(rogueTrail.rules.entry).replaceAll('<', '\\u003c');
const launch = '<!doctype html><meta charset="utf-8"><title>Bell Road</title>' +
    '<script>location.replace("' + game + '" + (location.search || ' + params + ') + location.hash)</script>';
const output = resolve('build', 'BellRoad.html');
writeFileSync(output, launch);
console.log(output, Buffer.byteLength(launch), 'bytes');
