// Runs one rule through the attribute trigger evaluator, one event per step, with a fixed
// owner, fixed cards and a scripted random stream (scenarios in attribute-trigger-rules.json).
import { ScanAttributeTriggers } from '../../src/engine/attributeTriggers.js';

const DEFAULT_TURN = 1;

function buildOwner(fixture, step)
{
    const owner = structuredClone(fixture.owner);
    Object.assign(owner.attributes, step.attributes);
    Object.assign(owner, step.ownerFields);
    if (step.hp !== undefined)
    {
        owner.hp = step.hp;
    }
    if (step.stanceId)
    {
        owner.stanceId = step.stanceId;
    }
    if (step.statuses)
    {
        owner.statuses = step.statuses;
    }
    return owner;
}

/** For each step, the ops the rule enqueued and how many rolls it drew. */
export function RunTriggerScenario(fixture, scenario, ruleOverride = null)
{
    const triggerState = new Map();
    const rule = {
        do: fixture.defaultDo,
        ...structuredClone(ruleOverride ?? scenario.rule),
    };
    const registries = {
        attributes: [
            {
                id: fixture.attributeId,
                order: 1,
                triggeredRules: [rule],
            },
        ],
    };
    return scenario.steps.map(step =>
    {
        const queued = [];
        const rolls = [...(step.rolls ?? [])];
        const owner = buildOwner(fixture, step);
        const ctx = {
            player: owner,
            registries,
            triggerState,
            turn: step.turn ?? DEFAULT_TURN,
            characterLevel: step.characterLevel,
            enemies: [],
            enqueue: entry => queued.push(entry),
            rng: {
                float: () => rolls.shift(),
            },
        };
        const card = step.card
            ? fixture.cards[step.card]
            : null;
        ScanAttributeTriggers(ctx, step.event, [owner], card);
        return {
            effects: queued.map(entry => entry.effect.op),
            queued: queued.map(entry => entry.effect),
            rollsUsed: (step.rolls ?? []).length - rolls.length,
        };
    });
}
