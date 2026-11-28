// node docs/proposals/feature-engine/demo.mjs: Ward, Block and Poise from JSON, then switched off.
import { fileURLToPath } from 'node:url';
import { Entity } from './entity.js';
import { FeatureRegistry } from './featureRegistry.js';
import {
    FeatureForm,
    RemoveFeatureCheck,
} from './studioHooks.js';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const HIT = 18;
const TURN_END = 'turnEnd';
const SHOWN_FEATURE = 'ward';
const REMOVED_FEATURE = 'poise';
const JSON_INDENT = 2;
const START = {
    health: {
        current: 40,
        max: 40,
    },
    poise: {
        current: 5,
        max: 5,
    },
    block: {
        stacks: 3,
    },
    ward: {
        stacks: 2,
    },
};
const SCENARIOS = [
    {
        title: 'All features on',
        switches: {},
    },
    {
        title: 'Ward switched off in features.json',
        switches: {
            ward: false,
        },
    },
    {
        title: 'Poise switched off (Staggered requires it, so it is off too)',
        switches: {
            poise: false,
        },
    },
];

function snapshot(entity)
{
    return {
        health: entity.models.health.current,
        block: entity.models.block.stacks,
        ward: entity.models.ward.stacks,
        poise: entity.models.poise.current,
        staggered: entity.models.staggered.stacks,
    };
}

function runScenario(scenario)
{
    const registry = new FeatureRegistry(ROOT, scenario.switches);
    const fighter = new Entity(registry, structuredClone(START));
    fighter.TakeDamage(HIT);
    const afterHit = snapshot(fighter);
    fighter.Emit(TURN_END);
    console.log(`\n${scenario.title}`);
    console.log(`  after an ${HIT} damage hit:`, afterHit);
    console.log('  after turn end:        ', snapshot(fighter));
    return registry;
}

const registries = SCENARIOS.map(runScenario);
const registry = registries[0];
const problems = registry.problems.length
    ? registry.problems
    : 'none';
console.log('\nChecks:', problems);
console.log('Ward tooltip:', registry.features[SHOWN_FEATURE].Describe());
console.log(`\nRemove ${REMOVED_FEATURE}?`, RemoveFeatureCheck(registry, REMOVED_FEATURE));
console.log(`\nStudio form for ${SHOWN_FEATURE}:`);
console.log(JSON.stringify(FeatureForm(registry, SHOWN_FEATURE), null, JSON_INDENT));
