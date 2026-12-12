// Use the same registry, reference checks and action queue as a normal fight.
import { contentBundle } from '../../engineAdapter.js';
import { SCHEMAS } from '../../../../src/model/schemas.js';
import { createCombat } from '../../../../src/engine/combat.js';
import { createRng } from '../../../../src/engine/rng.js';
import { createRegistries } from '../../../../src/model/registries.js';
import { idSetProblems } from '../../../../src/model/validate/idSets.js';
import { tagContextProblems } from '../../../../src/model/validate/tagContext.js';
import { validateTriggers } from '../../../../src/model/validate/effectGrammar.js';
import { emitEvent, triggerOwnerKey } from '../../../../src/engine/triggers.js';
import { CardTriggerSources } from '../../../../src/engine/cardTriggers.js';
import { SettleQueue, WaitingOnChoice } from '../../../../src/engine/combat/combatQueue.js';
import { foundationTransaction } from '../../../../src/engine/combatRules.js';
import config from './authoring.json' with { type: 'json' };

const { scenario, words } = config;

/** Validate against the live vocabulary, including the effect and predicate grammars. */
export function RuleProblems(rules)
{
    const issues = [];
    const report = (path, message) => issues.push(path + config.space + message);
    const context = {};
    idSetProblems(contentBundle, () => {}, context);
    tagContextProblems(contentBundle, () => {}, context);
    const { excludeEvents, refuseChoices } = SCHEMAS.card.fields.triggers;
    validateTriggers(rules, scenario.source, { ...context.vctx, err: report },
        excludeEvents, refuseChoices);
    if (Array.isArray(rules))
    {
        rules.forEach((rule, index) =>
        {
            if (!rule?.do?.length)
            {
                report(index + 1, words.noActions);
            }
        });
    }
    return issues;
}

function start(card, settings)
{
    const cards = contentBundle.cards.filter(entry => entry.id !== card.id);
    const registries = createRegistries({ ...contentBundle, cards: [...cards, card] });
    const deck = Array.from({ length: scenario.deckSize }, (_, index) => ({
        cardId: scenario.filler,
        instanceId: scenario.filler + index,
        upgraded: false,
    }));
    const combat = createCombat({
        registries,
        gameProfile: registries.gameProfile,
        rng: createRng(scenario.seed),
        enemyIds: [settings.enemy],
        player: { ...scenario.hero, deck },
    });
    combat.piles.hand = [{ cardId: card.id, instanceId: scenario.instance, upgraded: false }];
    combat.player.hp = settings.hp;
    return combat;
}

function snapshot(combat)
{
    return {
        hp: combat.player.hp,
        block: combat.player.block,
        target: combat.enemies[0]?.hp ?? 0,
        hand: combat.piles.hand.length,
    };
}

function sources(combat, event)
{
    const owner = entity => triggerOwnerKey(combat, entity);
    return CardTriggerSources(combat, event, owner)
        .filter(row => row.card === scenario.instance);
}

function send(combat, card, settings)
{
    foundationTransaction(combat, candidate =>
    {
        emitEvent(candidate, settings.event, {
            cardId: card.id,
            cardInstanceId: scenario.instance,
            cardType: card.type,
            cardTags: card.tags ?? [],
            sourceId: candidate.player.id,
            targetId: candidate.enemies[0]?.id,
            amount: settings.amount ?? scenario.eventAmount,
        });
        SettleQueue(candidate);
    });
}

/** Send a synthetic event to a real, isolated combat with a copy of the authored card. */
export function RunRules(card, settings)
{
    const issues = RuleProblems(card.triggers);
    if (issues.length)
    {
        throw new Error(issues.join(config.line));
    }
    const copy = structuredClone(card);
    const combat = start(copy, settings);
    const before = snapshot(combat);
    const active = sources(combat, settings.event);
    const first = combat.eventLog.length;
    const repeats = Math.min(settings.times, scenario.maxRepeats);
    for (let index = 0; index < repeats && !WaitingOnChoice(combat); index++)
    {
        send(combat, copy, settings);
    }
    const fires = active.map(row => combat.triggerState.get(row.key)?.fires ?? 0);
    return {
        before,
        after: snapshot(combat),
        fires,
        waiting: WaitingOnChoice(combat),
        events: combat.eventLog.slice(first).map(event => event.type).slice(-scenario.recent),
    };
}

export function Opponents()
{
    return contentBundle.enemies.map(enemy => ({ value: enemy.id, label: enemy.name ?? enemy.id }));
}
