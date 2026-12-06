// Seeded fights across every class play to the same event log before and after the trigger
// vocabularies moved into registries; the pinned digests change only when the rules change.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import { resolveGameProfile, applyGameProfileToContent, bindGameProfileRegistries } from '../src/model/gameProfile.js';
import { createRunState } from '../src/model/state.js';
import { createRunCombat } from '../src/engine/runCombat.js';
import { createRng } from '../src/engine/rng.js';
import { dispatch, previewCard } from '../src/engine/combat.js';

const PINS = JSON.parse(readFileSync(new URL('./fixtures/rule-vocab-behaviour.json', import.meta.url), 'utf8'));
const CLASS_ID = 'reaver';
const SCENARIOS = {
    startingKit: { seed: 'RULEVOCAB1', enemyIds: ['wanderingSoldier'], allRelics: false },
    startingKitHound: { seed: 'RULEVOCAB2', enemyIds: ['blightHound'], allRelics: false },
    everyRelic: { seed: 'RULEVOCAB3', enemyIds: ['wanderingSoldier'], allRelics: true },
    everyRelicBoss: { seed: 'RULEVOCAB4', enemyIds: ['fellWarden'], allRelics: true },
};
const ENEMY_HP = 5000;
const TURNS = 5;
const REACTION_GUARD = 20;
const DIGEST_LENGTH = 16;

function fightFor(scenario)
{
    const { seed, enemyIds, allRelics } = scenario;
    const profile = resolveGameProfile('default');
    const content = applyGameProfileToContent(contentBundle, profile);
    const registries = bindGameProfileRegistries(createRegistries(content), profile);
    const run = createRunState({ registries, classId: CLASS_ID, seed });
    if (allRelics)
    {
        run.relics = registries.relics.ids();
    }
    const combat = createRunCombat({ registries, run, rng: createRng(seed), enemyIds });
    combat.enemies.forEach((enemy) =>
    {
        enemy.hp = ENEMY_HP;
        enemy.maxHp = ENEMY_HP;
    });
    return combat;
}

function answerReactions(combat)
{
    for (let guard = 0; combat.pendingReaction && guard < REACTION_GUARD; guard += 1)
    {
        dispatch(combat, { type: 'chooseReaction', offerId: combat.pendingReaction.id, optionId: null });
    }
}

function playCards(combat)
{
    for (const card of [...combat.piles.hand])
    {
        previewCard(combat, card.instanceId);
        try
        {
            dispatch(combat, { type: 'playCard', cardInstanceId: card.instanceId, targetId: combat.enemies[0].id });
        }
        catch
        {
            // An unaffordable card is refused, as in play.
        }
        if (combat.result)
        {
            return;
        }
    }
}

function play(combat)
{
    for (let turn = 0; turn < TURNS && !combat.result; turn += 1)
    {
        answerReactions(combat);
        playCards(combat);
        if (!combat.result)
        {
            dispatch(combat, { type: 'endTurn' });
        }
        answerReactions(combat);
    }
    return combat;
}

const HEX_RADIX = 16;
const HEX_WIDTH = 2;

function hexOf(bytes)
{
    return [...bytes].map((byte) => byte.toString(HEX_RADIX).padStart(HEX_WIDTH, '0')).join('');
}

function digest(combat)
{
    const log = JSON.stringify(combat.eventLog, (key, value) => (value instanceof Map ? { map: [...value] } : value));
    return {
        log: hexOf(createHash('sha256').update(log).digest()).slice(0, DIGEST_LENGTH),
        events: combat.eventLog.length,
    };
}

for (const [name, scenario] of Object.entries(SCENARIOS))
{
    test(`the seeded ${name} fight reproduces its pinned event log`, () =>
    {
        assert.deepEqual(digest(play(fightFor(scenario))), PINS[name]);
    });
}
