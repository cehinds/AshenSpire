// Both values of each prevention setting, live and in previews: Evade first or prevention first,
// and Invulnerability spending a stack per hit or per action (combatExpansionMatchups.json).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { beginTacticalAction } from '../src/engine/combatMatchups.js';
import { damagePreviewState, previewDamageHits } from '../src/engine/combatDamagePreview.js';
import { combatExpansionMatchups } from '../src/content/combatMatchups.js';
import { expansionStatuses } from '../src/content/combatStatusRules.js';
import { preventionTooltips } from '../src/content/generated/preventionTooltips.js';
import { previewIntent } from '../src/engine/combat.js';
import { CounterPreviewAgainst } from '../src/engine/combatCounterPreview.js';
import { counterReturnForReceipt } from '../src/engine/counterRule.js';
import { projectEnemyIntentDamage } from '../src/engine/enemyIntentProjection.js';
import { CounterAnswersEvadedHits } from '../src/model/preventionRules.js';
import { CoreRegistries, OpenCoreFight, Planted } from './helpers/corePreventionFight.mjs';

const PLANT = JSON.parse(
    readFileSync(new URL('./fixtures/core-prevention-rules-cases.json', import.meta.url), 'utf8'),
);
const CARRIER = Object.freeze({ combatProfile: PLANT.profileOfHit });
const REGISTRIES = CoreRegistries(PLANT.profile);

// A case that names answerEvadedHits plants it; otherwise the shipped Counter rules apply.
function counterSetting(plantCase)
{
    return plantCase.answerEvadedHits === undefined
        ? undefined
        : { answerEvadedHits: plantCase.answerEvadedHits };
}

function openCase(plantCase)
{
    return OpenCoreFight(
        REGISTRIES,
        PLANT,
        {
            enemyId: PLANT.enemyId,
            enemyStatuses: [
                ...Planted(PLANT.status, plantCase.stacks),
                ...Planted(PLANT.evadeStatus, plantCase.evade),
            ],
            prevention: PLANT.rules[plantCase.rules],
            counter: counterSetting(plantCase),
        },
    );
}

function stacksOf(entity, status)
{
    return entity.statuses?.[status]?.stacks ?? 0;
}

function assertSpent(
    plantCase,
    holder,
    label,
)
{
    const spent = plantCase.stacks - stacksOf(holder, PLANT.status);
    const evadeSpent = plantCase.evade - stacksOf(holder, PLANT.evadeStatus);
    assert.equal(
        spent,
        plantCase.stacksSpent,
        `${label}: Invulnerability stacks spent`,
    );
    assert.equal(
        evadeSpent,
        plantCase.evadeSpent,
        `${label}: Evade stacks spent`,
    );
}

function liveLanded(receipt, hits)
{
    return Array.from({ length: hits }, (_, index) =>
        !receipt.avoided
        && receipt.contactHits?.[index] !== false);
}

function previewLanded(damages)
{
    return damages.map(damage => damage > 0);
}

function wholeActionPreview(
    combat,
    enemy,
    plantCase,
)
{
    const state = damagePreviewState(combat, enemy);
    const preview = previewDamageHits(
        combat,
        combat.player,
        enemy,
        PLANT.amount,
        [],
        CARRIER,
        plantCase.hits,
        state,
    );
    return {
        state,
        damages: preview.hitDamages,
    };
}

// The Counter forecast prices each hit in its own call on one shared state.
function hitByHitPreview(
    combat,
    enemy,
    plantCase,
)
{
    const state = damagePreviewState(combat, enemy);
    const damages = Array.from({ length: plantCase.hits }, () =>
        previewDamageHits(
            combat,
            combat.player,
            enemy,
            PLANT.amount,
            [],
            CARRIER,
            1,
            state,
        ).hpLoss);
    return {
        state,
        damages,
    };
}

// A player's start Evade wears off before the enemy acts, so the forecast's Evade is set held now.
function openPlayerHolder(forecast)
{
    const combat = OpenCoreFight(
        REGISTRIES,
        PLANT,
        {
            enemyId: PLANT.enemyId,
            playerStatuses: Planted(PLANT.status, forecast.stacks),
            prevention: PLANT.rules[forecast.rules],
        },
    );
    if (forecast.evade > 0)
    {
        combat.player.statuses = {
            ...combat.player.statuses,
            [PLANT.evadeStatus]: {
                stacks: forecast.evade,
            },
        };
    }
    return combat;
}

for (const forecast of PLANT.forecasts.cases)
{
    test(`Core prevention intent forecast: ${forecast.id}`, () =>
    {
        const combat = openPlayerHolder(forecast);
        const enemy = combat.enemies[0];
        const projected = projectEnemyIntentDamage(
            combat,
            enemy,
            enemy.intent,
            {
                hits: forecast.hits,
            },
        ).projectedDamage;
        assert.equal(
            projected.max > 0,
            forecast.intentLoses,
            'forecast HP lost',
        );
        assert.equal(
            stacksOf(combat.player, PLANT.status),
            forecast.stacks,
            'forecast spent a stack',
        );
    });

    test(`Core prevention Counter forecast: ${forecast.id}`, () =>
    {
        const combat = openPlayerHolder(forecast);
        const enemy = combat.enemies[0];
        const read = CounterPreviewAgainst(
            combat,
            enemy,
            previewIntent(combat, enemy.id),
        );
        assert.equal(
            read.uncovered,
            true,
            'a missed hit priced a Counter return',
        );
        assert.equal(
            read.prevented ?? null,
            forecast.counterPrevented,
            'status that took the hit',
        );
    });
}

for (const counterCase of PLANT.counterReturn.cases)
{
    test(`Core Counter answers landed contacts only: ${counterCase.id}`, () =>
    {
        const { counterReturn } = PLANT;
        const combat = openCase(counterCase);
        const enemy = combat.enemies[0];
        const contacts = Array.from({ length: counterReturn.hits }, () => ({
            amount: PLANT.amount,
        }));
        const receipt = beginTacticalAction(
            combat,
            combat.player,
            enemy,
            CARRIER,
            contacts,
        );
        receipt.covered = Array(counterReturn.hits).fill(true);
        const answer = counterReturnForReceipt(
            combat,
            receipt,
            {
                stacks: counterReturn.counterStacks,
                base: 0,
                owner: enemy,
            },
        );
        assert.equal(
            answer.incoming,
            counterCase.answered * PLANT.amount,
            'contacts answered',
        );
    });
}

// A held Evade, a multi-hit intent and a per-action reaction, so one hit misses and one lands.
function evadedForecast(forecastCase, evade)
{
    const plan = PLANT.counterEvadedForecast;
    const combat = OpenCoreFight(
        REGISTRIES,
        PLANT,
        {
            enemyId: PLANT.enemyId,
            counter: {
                answerEvadedHits: forecastCase.answerEvadedHits,
            },
        },
    );
    combat.player.statuses = {
        ...combat.player.statuses,
        [PLANT.evadeStatus]: {
            stacks: evade,
        },
    };
    combat.reactionRules = {
        ...combat.reactionRules,
        contactPolicy: plan.contactPolicy,
    };
    const enemy = combat.enemies[0];
    enemy.intent = {
        ...enemy.intent,
        hits: plan.hits,
    };
    return CounterPreviewAgainst(
        combat,
        enemy,
        previewIntent(combat, enemy.id),
    );
}

for (const forecastCase of PLANT.counterEvadedForecast.cases)
{
    test(`Core Counter forecast follows answerEvadedHits: ${forecastCase.id}`, () =>
    {
        const plan = PLANT.counterEvadedForecast;
        const everyHit = evadedForecast(forecastCase, 0).incoming;
        const read = evadedForecast(forecastCase, plan.evade);
        assert.equal(
            read.incoming,
            everyHit * forecastCase.pricedHits / plan.hits,
            'hits priced',
        );
    });
}

const PREVIEWS = Object.freeze({
    wholeAction: wholeActionPreview,
    hitByHit: hitByHitPreview,
});

for (const status of Object.keys(preventionTooltips))
{
    test(`${status} tooltip follows the shipped spend setting`, () =>
    {
        const { prevention } = combatExpansionMatchups;
        const tooltips = preventionTooltips[status];
        const shown = expansionStatuses.find(row => row.id === status).tooltip;
        assert.equal(shown, tooltips[prevention.spend[status]]);
        for (const spend of prevention.choices.spend)
        {
            assert.ok(tooltips[spend], `no ${status} tooltip for ${spend}`);
        }
    });
}

test('a new fight reads the shipped answerEvadedHits value', () =>
{
    const combat = OpenCoreFight(
        REGISTRIES,
        PLANT,
        { enemyId: PLANT.enemyId },
    );
    const shipped = combatExpansionMatchups.counter.answerEvadedHits;
    assert.equal(CounterAnswersEvadedHits(combat), shipped);
});

test('a fight saved before answerEvadedHits keeps answering evaded hits', () =>
{
    const combat = OpenCoreFight(
        REGISTRIES,
        PLANT,
        { enemyId: PLANT.enemyId },
    );
    const rules = combat.combatExpansionRules;
    const { answerEvadedHits, ...savedCounter } = rules.matchups.counter;
    assert.equal(
        typeof answerEvadedHits,
        'boolean',
        'the new fight carries the key',
    );
    combat.combatExpansionRules = {
        ...rules,
        matchups: {
            ...rules.matchups,
            counter: savedCounter,
        },
    };
    assert.equal(CounterAnswersEvadedHits(combat), true);
});

// Each hit deals the plant amount unless the case lists its own amounts.
function caseContacts(plantCase)
{
    const amounts = plantCase.amounts ?? Array(plantCase.hits).fill(PLANT.amount);
    return amounts.map(amount => ({ amount }));
}

for (const plantCase of PLANT.cases)
{
    test(`Core prevention live: ${plantCase.id}`, () =>
    {
        const combat = openCase(plantCase);
        const enemy = combat.enemies[0];
        const contacts = caseContacts(plantCase);
        const receipt = beginTacticalAction(
            combat,
            combat.player,
            enemy,
            CARRIER,
            contacts,
        );
        assert.deepEqual(
            liveLanded(receipt, plantCase.hits),
            plantCase.landed,
            'hits that land',
        );
        assertSpent(
            plantCase,
            enemy,
            'live',
        );
    });

    const previews = plantCase.liveOnly
        ? []
        : Object.entries(PREVIEWS);
    for (const [name, preview] of previews)
    {
        test(`Core prevention preview (${name}): ${plantCase.id}`, () =>
        {
            const combat = openCase(plantCase);
            const enemy = combat.enemies[0];
            const { state, damages } = preview(
                combat,
                enemy,
                plantCase,
            );
            assert.deepEqual(
                previewLanded(damages),
                plantCase.landed,
                'hits the preview lands',
            );
            assertSpent(
                plantCase,
                state.defender,
                'preview',
            );
            const liveStacks = stacksOf(enemy, PLANT.status);
            assert.equal(
                liveStacks,
                plantCase.stacks,
                'the preview spent a live stack',
            );
        });
    }
}
