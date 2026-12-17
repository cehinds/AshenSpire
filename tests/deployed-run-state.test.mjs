// createRunState honours a deployed starting deck in legacy and Core mode.
// Cases are data in tests/fixtures/deploy-overlay-cases.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import {
    applyGameProfileToContent,
    bindGameProfileRegistries,
    resolveGameProfile,
} from '../src/model/gameProfile.js';
import { createRunState } from '../src/model/state.js';
import { stampDeck } from '../src/model/loadout.js';
import { studioDeploy } from '../src/content/generated/studioDeploy.js';

const cases = JSON.parse(
    readFileSync(new URL('./fixtures/deploy-overlay-cases.json', import.meta.url), 'utf8'),
);
const runCases = cases.runState;
const core = resolveGameProfile('core');
const coreRegistries = bindGameProfileRegistries(
    createRegistries(applyGameProfileToContent(contentBundle, core)),
    core,
);
const legacyRegistries = createRegistries(contentBundle);
const meta = { gameProfileUnlocks: { core: { completedRunIds: ['a', 'b', 'c'] } } };
const CORE_PREFIX = studioDeploy.coreCardPrefix;
const legacyIds = new Set(legacyRegistries.cards.all().map((card) => card.id));
// Cards both games hold: the legacy id, and the Core id that is the same card with the prefix.
const sharedIds = coreRegistries.cards.all()
    .map((card) => card.id)
    .filter((id) => id.startsWith(CORE_PREFIX))
    .map((id) => id.slice(CORE_PREFIX.length))
    .filter((id) => legacyIds.has(id));
const picks = runCases.sharedPicks.map((index) => sharedIds[index]);
const modes = {
    legacy: {
        registries: legacyRegistries,
        classId: runCases.legacy.classId,
        profileMeta: {},
    },
    core: {
        registries: coreRegistries,
        classId: runCases.core.classId,
        profileMeta: meta,
    },
};

function samplesFor(mode)
{
    const prefixed = (id) => CORE_PREFIX + id;
    const gameIds = mode === 'core'
        ? picks.map(prefixed)
        : picks;
    const studioIds = [
        ...picks.map(prefixed),
        ...runCases[mode].extraStudioIds,
    ];
    return { studioIds, gameIds };
}

function deploymentFor(mode, entries)
{
    const classId = modes[mode].classId;
    const key = [
        studioDeploy.startingTarget.kind,
        classId,
        studioDeploy.startingTarget.deployMode,
    ].join(studioDeploy.targetKey.separator);
    return {
        ...studioDeploy,
        byTarget: { [key]: { ids: ['deployed'], entries } },
    };
}

function runWith(mode, studioDeployment)
{
    const { registries, classId, profileMeta } = modes[mode];
    return createRunState({
        seed: 7,
        classId,
        registries,
        profileMeta,
        studioDeployment,
    });
}

const cardIdsOf = (run) => run.deck.map((card) => card.cardId).sort();

for (const mode of Object.keys(modes))
{
    const sample = samplesFor(mode);
    test(`${mode}: valid Studio ids make exactly that deck`, () =>
    {
        const run = runWith(mode, deploymentFor(mode, sample.studioIds));
        assert.deepEqual(cardIdsOf(run), [...sample.gameIds].sort());
        assert.equal(run.equipmentAttackSlotCount, 0);
        assert.deepEqual(run.sideboard, []);
        assert.equal(run.startingDeckDeployed, true);
    });

    test(`${mode}: a restamp lends the deployed deck no gear cards`, () =>
    {
        const run = runWith(mode, deploymentFor(mode, sample.studioIds));
        stampDeck(modes[mode].registries, run);
        assert.deepEqual(cardIdsOf(run), [...sample.gameIds].sort());
    });

    test(`${mode}: deployed cards get the opening rank and the same stamps`, () =>
    {
        const { registries } = modes[mode];
        const gradedId = registries.cards.all().find((card) => card.gradeProfiles).id;
        const stampedId = registries.cards.all()
            .find((card) => !card.gradeProfiles && card.damageSchool).id;
        const run = runWith(mode, deploymentFor(mode, [gradedId, stampedId]));
        const graded = run.deck.find((card) => card.cardId === gradedId);
        const stamped = run.deck.find((card) => card.cardId === stampedId);
        assert.equal(graded.abilityRank, 0);
        for (const field of runCases[mode].stampedFields)
        {
            assert.ok(field in stamped, `${field} is stamped on a deployed card`);
        }
    });

    test(`${mode}: unknown ids are dropped, not thrown`, () =>
    {
        const entries = [...sample.studioIds, ...runCases.unknownIds];
        const run = runWith(mode, deploymentFor(mode, entries));
        assert.deepEqual(cardIdsOf(run), [...sample.gameIds].sort());
    });

    test(`${mode}: an all-invalid list falls back to the stock deck`, () =>
    {
        const stock = runWith(mode, studioDeploy);
        const run = runWith(mode, deploymentFor(mode, runCases.unknownIds));
        assert.deepEqual(cardIdsOf(run), cardIdsOf(stock));
    });

    test(`${mode}: an empty stock deployment leaves the deck unchanged`, () =>
    {
        const stock = runWith(mode, studioDeploy);
        const emptied = runWith(mode, { ...studioDeploy, byTarget: {} });
        const bare = runWith(mode, undefined);
        assert.deepEqual(cardIdsOf(emptied), cardIdsOf(stock));
        assert.deepEqual(cardIdsOf(bare), cardIdsOf(stock));
        assert.ok(stock.deck.length > sample.studioIds.length);
    });
}
