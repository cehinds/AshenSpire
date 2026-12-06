// A replay's baselines are installed before the fight is built, so a startup field such as
// `innate` shapes the opening hand. Cards here are picked from the content, never named.
import test from 'node:test';
import assert from 'node:assert/strict';
import protocol from '../src/dev/studioDebugProtocol.json' with { type: 'json' };
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import { createRunState } from '../src/model/state.js';
import { createRng } from '../src/engine/rng.js';
import { createRunCombat } from '../src/engine/runCombat.js';
import { InstallBaselines } from '../src/dev/studioDebugPatch.js';
import { TakeReplayBaselines } from '../src/dev/replayBaselines.js';
import { StoreReplayBaselines } from '../tools/score-studio/studio/playDebug/replayAddress.js';
import { StartPatches } from '../tools/score-studio/studio/playDebug/liveEditModel.js';

const CLASS_ID = 'reaver';
const EXPANSION_VERSION = 2;
const BASIC_COPIES = 9;
const FIRST = 0;
const INNATE_KEYWORD = 'innate';
const SEEDS = Array.from({ length: 60 }, (_, index) => index + 1);
const { kinds } = protocol.patch;

function newRun(registries, seed)
{
    return createRunState({
        registries,
        classId: CLASS_ID,
        seed,
        combatExpansionVersion: EXPANSION_VERSION,
    });
}

// Nine copies of one card and one other, as a deck.
function deckOf(registries, run)
{
    const [basic, other] = [...new Set(run.deck.map((card) => card.cardId))];
    assert.ok(other, 'the class starts with two different cards');
    const copies = (cardId, count) => Array.from({ length: count }, (_, index) => (
        {
            ...run.deck.find((card) => card.cardId === cardId),
            instanceId: `${cardId}-${index}`,
        }
    ));
    return {
        other,
        deck: [...copies(basic, BASIC_COPIES), ...copies(other, 1)],
    };
}

function openingHand({ seed, baselines, journalEdit })
{
    const registries = createRegistries(contentBundle);
    const run = newRun(registries, seed);
    const { deck, other } = deckOf(registries, run);
    run.deck = deck;
    if (baselines)
    {
        const innate = {
            ...registries.cards.get(other),
            keywords: [...(registries.cards.get(other).keywords ?? []), INNATE_KEYWORD],
        };
        const spec = protocol.patch.records.card;
        const builders = {
            [spec.builder]: (values) => ({ [spec.registry]: new Map([[other, values.at(-1)]]) }),
        };
        const installing = journalEdit
            ? StartPatches(
                [{
                    at: 0,
                    changes: [{ kind: kinds.record, record: 'card', id: other, value: innate }],
                }],
                [{ record: 'card', id: other, value: registries.cards.get(other) }],
                kinds,
            )
            : [{ kind: kinds.record, record: 'card', id: other, value: innate }];
        const failed = InstallBaselines(
            { registries, gameProfile: run.gameProfile },
            builders,
            installing,
        );
        assert.deepEqual(failed, []);
    }
    const combat = createRunCombat({
        registries,
        run,
        rng: createRng(seed),
        enemyIds: [contentBundle.enemies[FIRST].id],
    });
    return {
        other,
        hand: combat.piles.hand.map((card) => card.cardId),
    };
}

test('a baseline that makes a card innate puts it in the opening hand', () =>
{
    const seed = SEEDS.find((candidate) =>
    {
        const plain = openingHand({ seed: candidate });
        return !plain.hand.includes(plain.other);
    });
    assert.ok(seed, 'some seed leaves the card out of the plain opening hand');
    const installed = openingHand({
        seed,
        baselines: true,
    });
    assert.ok(installed.hand.includes(installed.other), 'the baseline was in before the draw');
});

test('the baselines go through session storage and the address names them', () =>
{
    const stored = new Map();
    const storage = {
        setItem: (key, value) => stored.set(key, value),
        getItem: (key) => stored.get(key) ?? null,
        removeItem: (key) => stored.delete(key),
    };
    const changes = [{ kind: kinds.def, id: 'x' }];
    const flag = StoreReplayBaselines(storage, changes);
    const params = new URLSearchParams({ [flag.name]: flag.value });
    assert.deepEqual(TakeReplayBaselines(storage, params), changes);
    assert.deepEqual(TakeReplayBaselines(storage, params), [], 'read once');
    assert.deepEqual(TakeReplayBaselines(storage, new URLSearchParams()), [], 'only when named');
    assert.equal(StoreReplayBaselines(storage, []), null, 'nothing to hand over, no flag');
});

test('an edit made at command 0 is not in the start patches, so the opening hand lacks it', () =>
{
    const seed = SEEDS.find((candidate) =>
    {
        const plain = openingHand({ seed: candidate });
        return !plain.hand.includes(plain.other);
    });
    assert.ok(seed, 'some seed leaves the card out of the plain opening hand');
    const hand = openingHand({
        seed,
        baselines: true,
        journalEdit: true,
    });
    assert.ok(!hand.hand.includes(hand.other), 'the command 0 edit waits for the fight');
});
