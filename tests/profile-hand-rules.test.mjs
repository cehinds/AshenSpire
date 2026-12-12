import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/profile-hand-rules/rules.json' with { type: 'json' };
import { resolveGameProfile, GameModuleDefaults } from '../src/model/gameProfile.js';
import { ProfileHandRules } from '../src/model/profileHandRules.js';

function subjectWithRows(rows)
{
    const gameProfile = resolveGameProfile({
        formatVersion: fixture.formatVersion,
        core: fixture.core,
        modules: {
            [fixture.moduleId]: {
                [fixture.listKey]: rows,
            },
        },
    });
    return { gameProfile };
}

function subjectWithoutList()
{
    const { gameProfile } = subjectWithRows({});
    const cards = { ...gameProfile.modules[fixture.moduleId] };
    delete cards[fixture.listKey];
    return {
        gameProfile: {
            ...gameProfile,
            modules: {
                ...gameProfile.modules,
                [fixture.moduleId]: cards,
            },
        },
    };
}

for (const { name, rows, expected } of fixture.cases)
{
    test(name, () =>
    {
        const rules = ProfileHandRules(subjectWithRows(rows));
        for (const [key, value] of Object.entries(expected))
        {
            assert.equal(rules[key], value, key);
        }
    });
}

test(fixture.names.noProfile, () =>
{
    assert.equal(ProfileHandRules(fixture.unprofiled), null);
});

test(fixture.names.pinned, () =>
{
    const rules = ProfileHandRules(subjectWithoutList());
    for (const [key, value] of Object.entries(fixture.pinnedExpected))
    {
        assert.equal(rules[key], value, key);
    }
});

test(fixture.names.packMatchesDefaults, () =>
{
    const stock = resolveGameProfile(fixture.stockProfile);
    const packRows = stock.content[fixture.listKey].rows;
    assert.deepEqual(packRows, GameModuleDefaults(fixture.moduleId)[fixture.listKey]);
});
