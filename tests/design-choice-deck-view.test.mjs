// View Deck design choice: on, a deck view face shows its hand number; off, the plain face.
// Cards, settings and every check come from tests/fixtures/design-choices.json.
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

const FIXTURE_FILE = JSON.parse(readFileSync(
    new URL('./fixtures/design-choices.json', import.meta.url),
    'utf8',
));
const FIXTURE = FIXTURE_FILE.deckView;
const PROFILE = Profile.resolveGameProfile(FIXTURE.profile);
const REGISTRIES = Profile.bindGameProfileRegistries(
    createRegistries(Profile.applyGameProfileToContent(contentBundle, PROFILE)),
    PROFILE,
);
const PROFILE_META = {
    gameProfileUnlocks: {
        [PROFILE.id]: FIXTURE.profileMeta,
    },
};

function runFor(classId)
{
    const run = createRunState({
        registries: REGISTRIES,
        classId,
        seed: FIXTURE.seed,
        profileMeta: PROFILE_META,
    });
    run.relics = [];
    rederivePools(
        REGISTRIES,
        run,
        FIXTURE.poolReason,
    );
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
    dispatch(combat, {
        type: 'setReactions',
        enabled: false,
    });
    const enemy = combat.enemies[0];
    enemy.weaknesses = [];
    combat.piles.hand.push({
        ...handCard,
        instanceId: FIXTURE.handInstance,
    });
    return previewCard(
        combat,
        FIXTURE.handInstance,
        enemy.id,
    );
}

function handValue(classId, row)
{
    const preview = handPreview(runFor(classId), {
        cardId: row.cardId,
    });
    const effect = preview.values.find((value) => value.op === row.op);
    return effect.faceValue ?? effect.value;
}

function faceValue(rules, row)
{
    const definition = REGISTRIES.cards.get(row.cardId);
    return staticCardTokens(
        definition,
        REGISTRIES,
        rules,
    )[row.op];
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

// What a viewer face is compared with: the hand number, the plain face, or the plain rules.
const COMPARISONS = {
    hand: ({ row }) => ({
        actual: faceValue(DeckViewFaceRules(row.kind, row.run), row),
        expected: handValue(row.classId, row),
    }),
    plain: ({ row }) => ({
        actual: faceValue(DeckViewFaceRules(row.kind, row.run), row),
        expected: faceValue(row.run, row),
    }),
    rules: ({ row }) => ({
        actual: DeckViewFaceRules(row.kind, row.run),
        expected: row.run,
    }),
};

// One runner for every face test: each card case meets each check in the test's JSON.
function runFaceTest(faceTest)
{
    withSetting(faceTest.setting, () =>
    {
        for (const cardCase of FIXTURE.cases)
        {
            const row = {
                ...cardCase,
                kind: faceTest.kind,
                run: runFor(cardCase.classId),
            };
            for (const check of faceTest.checks)
            {
                const { actual, expected } = COMPARISONS[check.against]({ row });
                const message = `${row.cardId} ${check.message}`;
                const compare = check.equal
                    ? assert.equal
                    : assert.notEqual;
                compare(
                    actual,
                    expected,
                    message,
                );
            }
        }
    });
}

function packetRef(row)
{
    return {
        instanceId: FIXTURE.handInstance,
        cardId: row.cardId,
        upgraded: true,
        upgradeSteps: row.upgradeSteps,
    };
}

function runPacketTest(packetTest)
{
    withSetting(packetTest.setting, () =>
    {
        for (const row of FIXTURE.packetCases)
        {
            const rules = DeckViewFaceRules(packetTest.kind, runFor(row.classId));
            const definition = playingCardDefinition(
                REGISTRIES,
                packetRef(row),
                {
                    rules,
                },
            );
            const deckView = staticCardTokens(
                definition,
                REGISTRIES,
                rules,
            );
            const hand = handPreview(runFor(row.classId), packetRef(row)).tokens;
            for (const token of row.tokens)
            {
                const message = `${row.cardId} {${token}} ${packetTest.message}`;
                assert.equal(
                    deckView[token],
                    hand[token],
                    message,
                );
            }
        }
    });
}

for (const faceTest of FIXTURE.faceTests)
{
    test(faceTest.name, () => runFaceTest(faceTest));
}

test(FIXTURE.packetTest.name, () => runPacketTest(FIXTURE.packetTest));
