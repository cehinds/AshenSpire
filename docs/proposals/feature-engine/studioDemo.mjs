// node docs/proposals/feature-engine/studioDemo.mjs: the four Studio panels, then a broken edit.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FeatureRegistry } from './featureRegistry.js';
import { FieldProblems } from './fieldProblems.js';
import { DescribeRules } from './ruleText.js';
import { TryIt } from './tryIt.js';
import { WhereUsed } from './whereUsed.js';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const TEXT_ENCODING = 'utf8';
const SCENARIOS_FILE = 'tryItScenarios.json';
const FEATURE = 'ward';
const SCENARIO = 'wardedHit';
const REQUIRED_FEATURE = 'poise';
const TYPO_TOKEN = '{values.perStak}';
const INDENT = '  ';
const STRING_TYPE = 'string';

function readJson(name)
{
    return JSON.parse(readFileSync(join(ROOT, name), TEXT_ENCODING));
}

function lineText(line)
{
    return typeof line === STRING_TYPE
        ? line
        : JSON.stringify(line);
}

function show(title, lines)
{
    console.log(`\n${title}`);
    lines.forEach((line) =>
    {
        console.log(`${INDENT}${lineText(line)}`);
    });
}

function brokenWard(registry)
{
    const broken = structuredClone(registry.definitions[FEATURE]);
    broken.requires = [REQUIRED_FEATURE];
    broken.rules[0].do[0].perUnit = TYPO_TOKEN;
    delete broken.rules[1].do[0].amount;
    return broken;
}

const scenario = readJson(SCENARIOS_FILE)[SCENARIO];
const registry = new FeatureRegistry(ROOT);
const used = WhereUsed(
    registry,
    FEATURE,
    ROOT,
);
show(`1. Try it: ${scenario.label}`, TryIt(registry, scenario));
show('2. Rules in plain words', DescribeRules(registry, FEATURE));
show('3. Mistakes on the field', FieldProblems(registry, FEATURE));
show('4. Where used', [
    ...used.content,
    ...used.features,
]);

const offRegistry = new FeatureRegistry(ROOT, {
    [REQUIRED_FEATURE]: false,
});
offRegistry.definitions[FEATURE] = brokenWard(offRegistry);
show(
    '3b. After a typo, a deleted value, and requiring Poise while it is off',
    FieldProblems(offRegistry, FEATURE),
);
