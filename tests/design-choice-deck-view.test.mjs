// View Deck design choice: on, a deck view face shows its hand number; off, the plain face.
// Cards and the setting come from tests/fixtures/design-choices.json.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { contentBundle } from '../src/content/index.js';
import { balance } from '../src/content/balance.js';
import { createRegistries } from '../src/model/registries.js';
import * as Profile from '../src/model/gameProfile.js';
import { createRunState } from '../src/model/state.js';
import { rederivePools } from '../src/model/levelup.js';
import { playingCardDefinition, staticCardTokens } from '../src/model/playingCard.js';
import { createRng } from '../src/engine/rng.js';
import { createRunCombat } from '../src/engine/runCombat.js';
import { dispatch, previewCard } from '../src/engine/combat.js';
import { DeckViewFaceRules } from '../src/ui/components/piles.js';

const FIXTURE = JSON.parse(readFileSync(
    new URL('./fixtures/design-choices.json', import.meta.url),
    'utf8',
)).deckView;
const PROFILE = Profile.resolveGameProfile(FIXTURE.profile);
const REGISTRIES = Profile.bindGameProfileRegistries(
    createRegistries(Profile.applyGameProfileToContent(contentBundle, PROFILE)),
    PROFILE,
);
const META = {
    gameProfileUnlocks: {
        [PROFILE.id]: {
            completedRunIds: [
                'a',
                'b',
                'c',
            ],
        },
    },
};
const HAND_INSTANCE = 'design-choice-hand';

function runFor(classId)
{
    const run = createRunState({
        registries: REGISTRIES,
        classId,
        seed: FIXTURE.seed,
        profileMeta: META,
    });
    run.relics = [];
    rederivePools(REGISTRIES, run, 'design choice fixture');
    return run;
}

// The hand preview with only the card's own stance in play: the target has no weaknesses.
function handPreview(run, handCard)
{
    const combat = createRunCombat({
        registries: REGISTRIES,
        run,
        rng: createRng(FIXTURE.seed),
        enemyIds: [FIXTURE.enemyId],
    });
    dispatch(combat, { type: 'setReactions', enabled: false });
    const enemy = combat.enemies[0];
    enemy.weaknesses = [];
    combat.piles.hand.push({
        ...handCard,
        instanceId: HAND_INSTANCE,
    });
    return previewCard(combat, HAND_INSTANCE, enemy.id);
}

function handValue(run, row)
{
    const preview = handPreview(run, { cardId: row.cardId });
    const effect = preview.values.find((value) => value.op === row.op);
    return effect.faceValue ?? effect.value;
}

function packetRef(row)
{
    return {
        instanceId: HAND_INSTANCE,
        cardId: row.cardId,
        upgraded: true,
        upgradeSteps: row.upgradeSteps,
    };
}

function deckViewValue(run, row, kind)
{
    const definition = REGISTRIES.cards.get(row.cardId);
    return staticCardTokens(definition, REGISTRIES, DeckViewFaceRules(kind, run))[row.op];
}

function withSetting(value, body)
{
    const before = balance.designChoices[FIXTURE.setting];
    balance.designChoices[FIXTURE.setting] = value;
    try
    {
        body();
    }
    finally
    {
        balance.designChoices[FIXTURE.setting] = before;
    }
}

test('on, each View Deck face equals its hand number and differs from the plain face', () =>
{
    withSetting(true, () =>
    {
        for (const row of FIXTURE.cases)
        {
            const run = runFor(row.classId);
            const plain = deckViewValue(run, row, FIXTURE.otherKind);
            const deckView = deckViewValue(run, row, FIXTURE.deckKind);
            const hand = handValue(runFor(row.classId), row);
            assert.equal(deckView, hand, `${row.cardId} matches the hand`);
            assert.notEqual(deckView, plain, `${row.cardId} adds its own stance bonus`);
        }
    });
});

test('on, a split physical and magic packet face equals its hand face', () =>
{
    withSetting(true, () =>
    {
        for (const row of FIXTURE.packetCases)
        {
            const run = runFor(row.classId);
            const rules = DeckViewFaceRules(FIXTURE.deckKind, run);
            const definition = playingCardDefinition(REGISTRIES, packetRef(row), { rules });
            const deckView = staticCardTokens(definition, REGISTRIES, rules);
            const hand = handPreview(runFor(row.classId), packetRef(row)).tokens;
            for (const token of row.tokens)
            {
                const message = `${row.cardId} {${token}} matches the hand`;
                assert.equal(deckView[token], hand[token], message);
            }
        }
    });
});

test('off, View Deck keeps the plain face and the same rules', () =>
{
    withSetting(false, () =>
    {
        for (const row of FIXTURE.cases)
        {
            const run = runFor(row.classId);
            assert.equal(DeckViewFaceRules(FIXTURE.deckKind, run), run);
            const definition = REGISTRIES.cards.get(row.cardId);
            const plain = staticCardTokens(definition, REGISTRIES, run)[row.op];
            assert.equal(deckViewValue(run, row, FIXTURE.deckKind), plain, row.cardId);
        }
    });
});

test('on, other pile viewers keep the plain face', () =>
{
    withSetting(true, () =>
    {
        const run = runFor(FIXTURE.cases[0].classId);
        assert.equal(DeckViewFaceRules(FIXTURE.otherKind, run), run);
    });
});
