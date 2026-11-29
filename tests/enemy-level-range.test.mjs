// SPEC §17, Enemy levels and stat budget: characters.enemyLevelScaling.levelRange combines the act
// table with each enemy's levelProfile. Cases live in fixtures/enemy-level-range-cases.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { characterSettings, enemyFightLevel } from '../engine/kernel/gameConfig.js';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import {
    applyGameProfileToContent,
    bindGameProfileRegistries,
    resolveGameProfile,
} from '../src/model/gameProfile.js';
import { createRunState } from '../src/model/state.js';
import { createRunCombat } from '../src/engine/runCombat.js';
import { createRng } from '../src/engine/rng.js';

const CASES_URL = new URL('./fixtures/enemy-level-range-cases.json', import.meta.url);
const CASES_PATH = fileURLToPath(CASES_URL);
const CASES = JSON.parse(readFileSync(CASES_PATH));
const PROBE_ID_PREFIX = 'probe.';
const ENEMY_TAG = 'character.enemy';
const TIER_TAG_PREFIX = 'tier.';

function probeSettings(levelRange)
{
    const scaling = { ...CASES.probe.scaling };
    if (levelRange !== null)
    {
        scaling.levelRange = levelRange;
    }
    return { enemyLevelScaling: scaling };
}

function probeRow(entry)
{
    return {
        id: `${PROBE_ID_PREFIX}${entry.tier}`,
        tags: [
            ENEMY_TAG,
            `${TIER_TAG_PREFIX}${entry.tier}`,
        ],
        levelProfile: entry.levelProfile,
    };
}

// The Core profile with only levelRange set, through the profile's own module settings.
function profileWith(levelRange)
{
    const source = structuredClone(CASES.profile);
    source.modules.characters = {
        enemyLevelScaling: {
            levelRange,
        },
    };
    return resolveGameProfile(source);
}

function registriesFor(profile)
{
    const content = applyGameProfileToContent(contentBundle, profile);
    return bindGameProfileRegistries(createRegistries(content), profile);
}

function foughtLevel(registries, fight)
{
    const run = createRunState({
        registries,
        classId: CASES.fight.classId,
        seed: CASES.fight.seed,
    });
    run.actNumber = fight.act;
    run.floor = fight.floor;
    const combat = createRunCombat({
        registries,
        run,
        rng: createRng(CASES.fight.seed),
        enemyIds: [fight.enemyId],
    });
    return combat.enemies[0].level;
}

test('Core ships levelRange at its JSON default', () =>
{
    const settings = characterSettings(resolveGameProfile(CASES.profile).modules);
    assert.equal(settings.enemyLevelScaling.levelRange, CASES.coreLevelRange);
});

for (const entry of CASES.probe.cases)
{
    const range = `${entry.levelProfile.min}-${entry.levelProfile.max}`;
    const name = `${entry.levelRange} ${entry.tier} ${range}`;
    test(`levelRange ${name} at act ${entry.act} floor ${entry.floor}`, () =>
    {
        const point = {
            act: entry.act,
            floor: entry.floor,
        };
        const result = enemyFightLevel(
            probeRow(entry),
            probeSettings(entry.levelRange),
            point,
        );
        assert.deepEqual(result, {
            level: entry.level,
            step: entry.step,
        });
    });
}

const levelRanges = Object.keys(CASES.fights[0].levels);
for (const levelRange of levelRanges)
{
    const registries = registriesFor(profileWith(levelRange));
    for (const fight of CASES.fights)
    {
        const where = `act ${fight.act} floor ${fight.floor}`;
        test(`${fight.enemyId} ${where} fights at its ${levelRange} level`, () =>
        {
            assert.equal(foughtLevel(registries, fight), fight.levels[levelRange]);
        });
    }
}
