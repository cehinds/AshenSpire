// A stat switched off in the project's stat rules is neither computed nor shown by the game.
import test from 'node:test';
import assert from 'node:assert/strict';
import cases from './fixtures/inactive-stats/cases.json' with { type: 'json' };
import { contentBundle } from '../src/content/index.js';
import { derivedStatCatalog } from '../src/content/generated/derivedStatCatalog.js';
import { createRegistries } from '../src/model/registries.js';
import {
    applyGameProfileToContent,
    bindGameProfileRegistries,
    resolveGameProfile,
} from '../src/model/gameProfile.js';
import { createRunState } from '../src/model/state.js';
import { statProjection } from '../src/model/statProjection.js';
import { CORE_POISE_ON_AUTHOR } from './helpers/poise-on.mjs';

function worldWith(activeIds)
{
    const profile = resolveGameProfile(CORE_POISE_ON_AUTHOR);
    const content = applyGameProfileToContent(contentBundle, profile);
    const table = structuredClone(content.derivedStatRules);
    for (const [id, how] of Object.entries(derivedStatCatalog.wired))
    {
        if (how.disable === cases.switchable)
        {
            table.rules[id][cases.flag] = activeIds.includes(id);
        }
    }
    content.derivedStatRules = table;
    const registries = bindGameProfileRegistries(createRegistries(content), profile);
    const run = createRunState({
        registries,
        classId: cases.classId,
        seed: cases.seed,
    });

    return { registries, run, table };
}

function shownIds({ registries, run })
{
    return statProjection(registries, run).derived.map((row) => row.id);
}

test(cases.names.run, () =>
{
    const { run } = worldWith(cases.activeStats);
    assert.equal(run.energyMax, run.maxStamina);
    assert.ok(run.maxHp > 0);
    assert.ok(run.maxStamina > 0);
    assert.ok(run.drawPerTurn > 0);
});

function switchedOffIds(activeIds)
{
    return Object.entries(derivedStatCatalog.wired)
        .filter(([id, how]) => how.disable === cases.switchable && !activeIds.includes(id))
        .map(([id]) => id);
}

test(cases.names.shown, () =>
{
    const ids = shownIds(worldWith(cases.activeStats));
    cases.activeStats.forEach((id) => assert.ok(ids.includes(id), id));
    switchedOffIds(cases.activeStats).forEach((id) => assert.ok(!ids.includes(id), id));
});

test(cases.names.back, () =>
{
    const switched = worldWith([...cases.activeStats, cases.switchedBack]);
    assert.ok(shownIds(switched).includes(cases.switchedBack));
    assert.ok(switched.table.rules[cases.switchedBack].base !== undefined);
});
