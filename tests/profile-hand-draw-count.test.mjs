import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/profile-hand-rules/drawCount.json' with { type: 'json' };
import rulesFixture from './fixtures/profile-hand-rules/rules.json' with { type: 'json' };
import { resolveGameProfile } from '../src/model/gameProfile.js';
import { ProfileHandRules, ProfileDrawCount } from '../src/model/profileHandRules.js';

function rulesFor(rows)
{
    const gameProfile = resolveGameProfile({
        formatVersion: rulesFixture.formatVersion,
        core: rulesFixture.core,
        modules: {
            [rulesFixture.moduleId]: {
                [rulesFixture.listKey]: rows,
            },
        },
    });
    return ProfileHandRules({ gameProfile });
}

for (const { name, rows, deal, expected } of fixture.cases)
{
    test(name, () =>
    {
        assert.equal(ProfileDrawCount(rulesFor(rows), deal), expected);
    });
}
