import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolveGameProfile } from '../src/model/gameProfile.js';
import { ProfileHandRules } from '../src/model/profileHandRules.js';

const FIXTURE_PATH = new URL('./fixtures/profile-hand-rules/rules.json', import.meta.url);
const fixture = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8'));

function subjectWithRows(rows)
{
    const gameProfile = resolveGameProfile({
        formatVersion: 1,
        core: fixture.core,
        modules: {
            cards: {
                handRules: { rows },
            },
        },
    });
    return { gameProfile };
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

test('a fight with no game profile has no profile hand rules', () =>
{
    assert.equal(ProfileHandRules({}), null);
});

test('a profile pinned before the list reads the stock rules', () =>
{
    const subject = subjectWithRows([]);
    const oldCards = { ...subject.gameProfile.modules.cards };
    delete oldCards.handRules;
    const oldSubject = {
        gameProfile: {
            ...subject.gameProfile,
            modules: {
                ...subject.gameProfile.modules,
                cards: oldCards,
            },
        },
    };
    assert.equal(ProfileHandRules(oldSubject).drawMode, 'fill');
    assert.equal(ProfileHandRules(oldSubject).roundShuffle, true);
});
