// Use the same registry, reference checks and action queue as a normal fight.
import {
    CardTriggerSources,
    contentBundle,
    createCombat,
    createRegistries,
    CreateRng,
    emitEvent,
    foundationTransaction,
    idSetProblems,
    SCHEMAS,
    RuleFormulaContext,
    SettleQueue,
    tagContextProblems,
    triggerOwnerKey,
    validateTriggers,
    WaitingOnChoice,
} from '../../engineAdapter.js';
import { DigestEvents } from '../playDebug/replayCollector.js';
import { StudioProviders, RegisterProviders } from './systems/registry.js';
import { ActiveProvider } from './systems/preferences.js';
import { NodeObserver } from './rules/nodeProfile.js';
import systems from './systems/systems.json' with { type: 'json' };
import config from './authoring.json' with { type: 'json' };
import debug from './rules/debug.json' with { type: 'json' };
import lab from './ruleLab.json' with { type: 'json' };

const { scenario, words } = config;
const labels = lab.words;
export const RuleProviders = StudioProviders;
RegisterProviders(RuleProviders, {
    combat: {
        cardEvents: simulate,
        firstFire,
    },
});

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
    // Keep other trigger sources out of the test when the project has a plain card.
    const filler = (cards.find(entry => !entry.triggers?.length) ?? cards[0] ?? card).id;
    const hero = contentBundle.classes.find(entry => entry.id === card.class)
        ?? contentBundle.classes[0];
    const deck = Array.from({ length: scenario.deckSize }, (_, index) => ({
        cardId: filler,
        instanceId: filler + index,
        upgraded: false,
    }));
    const combat = createCombat({
        registries,
        gameProfile: registries.gameProfile,
        rng: CreateRng(settings.seed),
        enemyIds: [settings.enemy],
        player: { ...scenario.hero, classId: hero?.id, deck },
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
    return CardTriggerSources(combat, null, owner)
        .filter(row => row.card === scenario.instance)
        .map((row, index) => ({ ...row, number: index + 1 }))
        .filter(row => !event || row.trigger.on === event);
}

function dispatch(candidate, card, settings)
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
}

function send(combat, card, settings, nodes)
{
    foundationTransaction(combat, candidate =>
    {
        if (!nodes)
        {
            return dispatch(candidate, card, settings);
        }
        candidate.observeRuleNode = NodeObserver({
            triggers: sources(candidate).map(row => row.trigger),
            snapshot: () => snapshot(candidate),
            nodes,
        });
        try
        {
            dispatch(candidate, card, settings);
        }
        finally
        {
            delete candidate.observeRuleNode;
        }
    });
}

function gateBefore(combat, row)
{
    const state = combat.triggerState.get(row.key);
    const fires = state?.fires ?? 0;
    const turnFires = state?.turn === combat.turn ? state.turnFires : 0;
    const perCombat = row.trigger.once ? 1 : row.trigger.limitPerCombat ?? null;
    const perTurn = row.trigger.limitPerTurn ?? null;
    if (perCombat !== null && fires >= perCombat)
    {
        return { fires, reason: labels.combatLimit };
    }
    if (perTurn !== null && turnFires >= perTurn)
    {
        return { fires, reason: labels.turnLimit };
    }
    return {
        fires,
        reason: row.trigger.if ? labels.miss : labels.inactive,
    };
}

// Compare real counters across a dispatch. Never re-evaluate a random predicate for diagnostics.
function step(combat, card, settings, nodes)
{
    const active = sources(combat, settings.event);
    const gates = active.map(row => gateBefore(combat, row));
    const first = combat.eventLog.length;
    const before = snapshot(combat);
    send(combat, card, settings, nodes);
    const decisions = active.map((row, index) =>
    {
        const total = combat.triggerState.get(row.key)?.fires ?? 0;
        const fired = total - gates[index].fires;
        return {
            key: row.key,
            number: row.number,
            fired,
            reason: fired > 0 ? labels.active : gates[index].reason,
            trigger: structuredClone(row.trigger),
        };
    });
    const events = combat.eventLog.slice(first);
    return {
        before,
        after: snapshot(combat),
        decisions,
        events: events.map(event => event.type),
        digest: DigestEvents(events),
    };
}

function scenarioFor(settings)
{
    const seed = settings.seed ?? scenario.seed;
    if (!Number.isInteger(seed) || seed < lab.seed.min || seed > lab.seed.max)
    {
        throw new Error(labels.invalidSeed);
    }
    return {
        provider: {
            id: settings.provider?.id ?? ActiveProvider(systems.slots.combat),
            version: settings.provider?.version ?? systems.providerVersion,
        },
        event: settings.event,
        enemy: settings.enemy,
        seed,
        hp: settings.hp ?? scenario.hero.hp,
        times: Math.min(settings.times ?? scenario.repeats, scenario.maxRepeats),
        amount: settings.amount ?? scenario.eventAmount,
    };
}

function fired(entry)
{
    return entry.decisions.some(decision => decision.fired > 0);
}

function eventSession(card, settings, stop)
{
    const combat = start(card, settings);
    const before = snapshot(combat);
    const active = sources(combat, settings.event);
    const steps = [];
    const summary = () => ({
        before,
        after: snapshot(combat),
        fires: active.map(row => combat.triggerState.get(row.key)?.fires ?? 0),
        waiting: WaitingOnChoice(combat),
        events: steps.flatMap(entry => entry.events).slice(-scenario.recent),
        steps,
    });
    const done = () => steps.length >= settings.times || WaitingOnChoice(combat)
        || (steps.length > 0 && stop(steps.at(-1)));
    return {
        done,
        summary,
        context: () => RuleFormulaContext(combat, {
            source: combat.player,
            owner: combat.player,
            card: { cardId: card.id, tags: card.tags },
        }, combat.enemies[0]),
        next(nodes)
        {
            if (done())
            {
                return null;
            }
            const entry = step(combat, card, settings, nodes);
            steps.push(entry);
            return entry;
        },
    };
}

function simulate(card, settings, stop = () => false)
{
    const session = eventSession(card, settings, stop);
    while (!session.done())
    {
        session.next();
    }
    return session.summary();
}

function firstFire(card, settings)
{
    return simulate(card, settings, fired);
}

/**
 * Report whether the selected provider exposes this engine's event loop.
 * @param {object} options Scenario inputs.
 * @returns {boolean} A profile is available without an additional simulation.
 */
export function CanStep(options)
{
    const { id, version } = scenarioFor(options).provider;
    const run = RuleProviders.resolve(systems.slots.combat, id, version);
    return run === simulate || run === firstFire;
}

function inputs(card, options)
{
    const issues = RuleProblems(card.triggers);
    if (issues.length)
    {
        throw new Error(issues.join(config.line));
    }
    const settings = scenarioFor(options);
    const { id, version } = settings.provider;
    const run = RuleProviders.resolve(systems.slots.combat, id, version);
    const runtime = {
        version: contentBundle.version,
        contentHash: DigestEvents([contentBundle, card]),
    };
    return { settings, runtime, run };
}

function capture(result, settings, runtime)
{
    return {
        ...result,
        settings,
        runtime,
        digest: DigestEvents([runtime, settings, result.steps]),
    };
}

/**
 * Opens a detached combat without dispatching an event. Each next call settles one transaction.
 * @param {object} source Original draft.
 * @param {object} options Scenario controls.
 * @returns {object} Stepping, live formula context and replayable checkpoint operations.
 */
export function StartRuleSession(source, options)
{
    const card = structuredClone(source);
    const { settings, runtime, run } = inputs(card, options);
    if (run !== simulate && run !== firstFire)
    {
        throw new Error(debug.words.unsupported);
    }
    const stop = run === firstFire ? fired : () => false;
    const session = eventSession(card, settings, stop);
    return {
        done: session.done,
        context: session.context,
        next: nodes => structuredClone(session.next(nodes)),
        record()
        {
            const result = session.summary();
            const partial = !session.done();
            const scoped = partial ? { ...settings, times: result.steps.length } : settings;
            return structuredClone({ card, result: capture(result, scoped, runtime) });
        },
    };
}

/**
 * Send synthetic events to the real action queue in a fresh isolated fight.
 * @param {object} card Card draft with its trigger list.
 * @param {object} options Event and scenario inputs.
 * @returns {object} Summary and per-event trace.
 */
export function RunRules(card, options)
{
    const { settings, runtime, run } = inputs(card, options);
    const result = run(structuredClone(card), structuredClone(settings));
    if (!Array.isArray(result?.steps) || !Array.isArray(result.fires)
        || !Array.isArray(result.events) || !result.before || !result.after)
    {
        throw new Error(systems.words.invalidCombat);
    }
    return capture(result, settings, runtime);
}

/**
 * Capture a detached card and its normalized inputs so later drafts cannot rewrite history.
 * @param {object} card Draft card.
 * @param {object} options Scenario inputs.
 * @returns {object} Independent record of the last test.
 */
export function RecordRules(card, options)
{
    return {
        card: structuredClone(card),
        result: RunRules(card, options),
    };
}

/**
 * Run the recorded inputs again against the currently loaded engine and content.
 * @param {object} recording Previous test.
 * @returns {object} New result and the first diverging step, if any.
 */
export function ReplayRules(recording)
{
    const { card, result: previous } = recording;
    const result = RunRules(card, previous.settings);
    const first = result.steps.findIndex((entry, index) =>
        JSON.stringify(entry) !== JSON.stringify(previous.steps[index]));
    const matches = JSON.stringify(previous) === JSON.stringify(result);
    const shorter = result.steps.length < previous.steps.length;
    return {
        result,
        matches,
        firstDifference: first >= 0 ? first : (shorter ? result.steps.length : null),
    };
}

/** Return live enemy choices for the scenario. */
export function Opponents()
{
    return contentBundle.enemies.map(enemy => ({ value: enemy.id, label: enemy.name ?? enemy.id }));
}
