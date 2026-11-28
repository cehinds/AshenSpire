// node docs/proposals/feature-engine/studioDemo.mjs: the four Studio panels for Ward, then a broken edit.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FeatureRegistry } from './featureRegistry.js';
import { FieldProblems } from './fieldProblems.js';
import { DescribeRules } from './ruleText.js';
import { TryIt } from './tryIt.js';
import { WhereUsed } from './whereUsed.js';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const FEATURE = 'ward';
const SCENARIO = 'wardedHit';

function readJson(name)
{
    return JSON.parse(readFileSync(join(ROOT, name), 'utf8'));
}

function show(title, lines)
{
    console.log(`\n${title}`);
    lines.forEach((line) => console.log(`  ${typeof line === 'string' ? line : JSON.stringify(line)}`));
}

const text = readJson('studioText.json');
const scenario = readJson('tryItScenarios.json')[SCENARIO];
const registry = new FeatureRegistry(ROOT);

show('1. Try it: ' + scenario.label, TryIt(registry, scenario, text));
show('2. Rules in plain words', DescribeRules(registry, FEATURE, text));
show('3. Mistakes on the field', FieldProblems(registry, FEATURE, text));
const used = WhereUsed(registry, FEATURE, ROOT, text);
show('4. Where used', [
    ...used.content,
    ...used.features,
]);

const broken = structuredClone(registry.definitions[FEATURE]);
broken.requires = ['poise'];
broken.rules[0].do[0].perUnit = '{values.perStak}';
delete broken.rules[1].do[0].amount;
registry.definitions[FEATURE] = broken;
const offRegistry = new FeatureRegistry(ROOT, { poise: false });
offRegistry.definitions[FEATURE] = broken;
show('3b. Same panel after a typo, a deleted value, and requiring Poise while it is off',
    FieldProblems(offRegistry, FEATURE, text));
