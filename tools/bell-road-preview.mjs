// Share the offline build. Keep the old pilot link and its explicit query overrides.
import { existsSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { rogueTrail } from '../src/content/generated/rogueTrail.js';
import config from './bell-road-preview.json' with { type: 'json' };

if (!existsSync(resolve(config.buildDir, config.gamePath)))
{
    throw Error(config.missingBuildError);
}

const params = JSON.stringify(rogueTrail.rules.entry)
    .replaceAll(config.escapeTarget, config.escapeReplacement);
const launch = config.htmlPrefix
    + config.gamePath
    + config.htmlMiddle
    + params
    + config.htmlSuffix;
const output = resolve(config.buildDir, config.outputFile);

writeFileSync(output, launch);
console.log(output, Buffer.byteLength(launch), config.bytesLabel);
