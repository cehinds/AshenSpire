// node docs/proposals/feature-engine/demo.mjs: Ward, Block and Poise from JSON, then switched off.
import { fileURLToPath } from 'node:url';
import { Entity } from './entity.js';
import { FeatureRegistry } from './featureRegistry.js';
import { FeatureForm, RemoveFeatureCheck } from './studioHooks.js';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const HIT = 18;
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

function scenario(title, switches)
{
    const registry = new FeatureRegistry(ROOT, switches);
    const fighter = new Entity(registry, structuredClone(START));
    fighter.TakeDamage(HIT);
    const afterHit = snapshot(fighter);
    fighter.Emit('turnEnd');
    console.log(`\n${title}`);
    console.log('  after an 18 damage hit:', afterHit);
    console.log('  after turn end:        ', snapshot(fighter));
    return registry;
}

const registry = scenario('All features on', {});
console.log('\nChecks:', registry.problems.length ? registry.problems : 'none');
console.log('Ward tooltip:', registry.features.ward.Describe());
scenario('Ward switched off in features.json', { ward: false });
scenario('Poise switched off (Staggered requires it, so it is off too)', { poise: false });
console.log('\nRemove poise?', RemoveFeatureCheck(registry, 'poise'));
console.log('\nStudio form for Ward:');
console.log(JSON.stringify(FeatureForm(registry, 'ward'), null, 2));
