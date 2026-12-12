import test from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../src/engine/rng.js';
import { dispatch } from '../src/engine/combat.js';
import { combatLogEntries } from '../src/model/combatLog.js';
import { recordKnowledgeEvent } from '../src/engine/enemyKnowledge.js';
import { restoreCombatSnapshot } from '../src/engine/combatSnapshot.js';
import {
    clearEnemyReactionRolls,
    decideEnemyReaction,
    enemyReactionsActive,
    incomingAgainst,
    openEnemyWindow,
    reactionMovesOf,
} from '../src/engine/enemyReactions.js';
import { CountOf, Persist, Select } from './helpers/combat-test-kit.mjs';
import { Snapshot } from './helpers/contact-sequence-fight.mjs';
import {
    Draws,
    Duelist,
    EndTurn,
    FIXTURE,
    OptionFor,
    Play,
    Reply,
    Solo,
    TypesOf,
    UnitFight,
    WindowArgs,
} from './helpers/enemy-reaction-fight.mjs';

const {
    counts,
    engineCases,
    events,
    ids,
    messages,
    unit,
    unitCases,
    windows,
} = FIXTURE;
const { duelist } = engineCases;

function memoKey(
    first,
    group,
    windowIndex,
    moveId,
)
{
    return [
        group,
        windowIndex,
        first.id,
        moveId,
    ].join(unit.keySeparator);
}

function decide(
    fight,
    windowName,
    overrides,
)
{
    return decideEnemyReaction(
        fight.combat,
        fight.first,
        windowName,
        WindowArgs(overrides),
    );
}

// ---- deciding a reaction ----

test(unitCases.flagGate.title, () =>
{
    const { flagGate } = unitCases;
    assert.equal(enemyReactionsActive(UnitFight().combat), true);
    assert.equal(enemyReactionsActive(UnitFight({ flag: false }).combat), false);
    assert.equal(enemyReactionsActive(UnitFight({ version: flagGate.oldVersion }).combat), false);
    assert.equal(enemyReactionsActive(structuredClone(flagGate.bare)), false);
});

test(unitCases.listed.title, () =>
{
    const { combat, first } = UnitFight();
    for (const list of unitCases.listed.lists)
    {
        const listed = reactionMovesOf(
            combat,
            first,
            list.window,
        ).map(([moveId]) => moveId);
        assert.deepEqual(listed, list.ids);
    }
});

test(unitCases.notIntents.title, () =>
{
    const { combat, first } = UnitFight();
    for (const enemy of combat.enemies)
    {
        assert.ok(enemy.movesHistory.length >= counts.one);
        const attacks = enemy.movesHistory.every(moveId => moveId === unit.firstMove);
        assert.ok(attacks, JSON.stringify(enemy.movesHistory));
    }
    assert.equal(first.intent.moveId, unit.firstMove);
});

test(unitCases.incoming.title, () =>
{
    const { incoming } = unitCases;
    const { first } = UnitFight();
    const group = { targets: structuredClone(incoming.targets) };
    group.targets.a.id = first.id;
    assert.equal(incomingAgainst(group, first.id), incoming.largest);
    assert.equal(incomingAgainst({ group }, first.id), incoming.largest);
    assert.equal(incomingAgainst(group, incoming.nobody), counts.none);
});

test(unitCases.qualifies.title, () =>
{
    const fight = UnitFight();
    const before = Draws(fight.combat);
    for (const call of unitCases.qualifies.calls)
    {
        const decided = decide(
            fight,
            windows.action,
            { incoming: call.incoming },
        );
        assert.equal(decided, call.expect);
    }
    assert.equal(Draws(fight.combat), before);
});

test(unitCases.chanceZero.title, () =>
{
    const { chanceZero } = unitCases;
    const fight = UnitFight({ moves: structuredClone(chanceZero.moves) });
    const before = Draws(fight.combat);
    const decided = decide(
        fight,
        windows.reaction,
        {
            windowIndex: chanceZero.windowIndex,
            incoming: chanceZero.incoming,
        },
    );
    assert.equal(decided, chanceZero.expect);
    assert.equal(Draws(fight.combat), before);
});

function minZeroFight(reaction)
{
    const { minZero } = unitCases;
    return UnitFight({
        moves: {
            [minZero.moveId]: {
                ...minZero.move,
                reaction: structuredClone(reaction),
            },
        },
    });
}

test(unitCases.minZero.title, () =>
{
    const { minZero } = unitCases;
    for (const variant of minZero.variants)
    {
        const fight = minZeroFight(variant.reaction);
        const before = Draws(fight.combat);
        for (const check of variant.checks)
        {
            const decided = decide(
                fight,
                windows.reaction,
                {
                    windowIndex: minZero.windowIndex,
                    incoming: check.incoming,
                },
            );
            assert.equal(decided, check.expect);
        }
        assert.equal(
            Draws(fight.combat),
            before,
            messages.chanceOneNoDraw,
        );
    }
});

test(unitCases.locked.title, () =>
{
    const { locked } = unitCases;
    const fight = UnitFight({ moves: structuredClone(locked.moves) });
    assert.equal(
        decide(
            fight,
            windows.action,
            { incoming: locked.incoming },
        ),
        null,
    );
    fight.first.unlockedMoves = [...(fight.first.unlockedMoves || []), locked.moveId];
    assert.equal(
        decide(
            fight,
            windows.action,
            { incoming: locked.incoming },
        ),
        locked.moveId,
    );
});

test(unitCases.memo.title, () =>
{
    const { memo } = unitCases;
    const fight = UnitFight({
        moves: {
            riposteB: unit.moves.riposteB,
        },
    });
    const overrides = {
        windowIndex: memo.windowIndex,
        incoming: memo.incoming,
    };
    const before = Draws(fight.combat);
    const decided = decide(
        fight,
        windows.reaction,
        overrides,
    );
    const key = memoKey(
        fight.first,
        unit.window.groupKey,
        memo.windowIndex,
        memo.moveId,
    );
    assert.equal(Draws(fight.combat), before + counts.one);
    assert.equal(fight.combat.enemyReactionRolls[key], decided === memo.moveId);
    assert.equal(
        decide(
            fight,
            windows.reaction,
            overrides,
        ),
        decided,
    );
    assert.equal(Draws(fight.combat), before + counts.one);
});

test(unitCases.seeded.title, () =>
{
    const { seeded } = unitCases;
    const outcomes = new Set();
    for (let seed = seeded.firstSeed; seed <= seeded.lastSeed; seed++)
    {
        if (outcomes.size >= seeded.wanted)
        {
            break;
        }
        const fight = UnitFight({
            moves: {
                riposteB: unit.moves.riposteB,
            },
        });
        fight.combat.rng = createRng(seed);
        outcomes.add(decide(
            fight,
            windows.reaction,
            {
                windowIndex: seeded.windowIndex,
                incoming: seeded.incoming,
            },
        ));
    }
    assert.deepEqual([...outcomes].sort(), seeded.expected);
});

test(unitCases.candidate.title, () =>
{
    const { candidate } = unitCases;
    const fight = UnitFight({
        moves: {
            riposteB: unit.moves.riposteB,
        },
    });
    const decideCandidate = () =>
        decide(
            fight,
            windows.reaction,
            {
                windowIndex: candidate.windowIndex,
                incoming: candidate.incoming,
            },
        );
    const before = Draws(fight.combat);
    fight.combat[unit.playingFlag] = true;
    assert.equal(decideCandidate(), null);
    assert.equal(Draws(fight.combat), before);
    delete fight.combat[unit.playingFlag];
    const group = unit.window.groupKey;
    const key = memoKey(
        fight.first,
        group,
        candidate.windowIndex,
        candidate.moveId,
    );
    fight.combat.enemyReactionRolls = { [key]: true };
    fight.combat[unit.playingFlag] = true;
    assert.equal(decideCandidate(), candidate.moveId);
});

test(unitCases.oncePerTurn.title, () =>
{
    const { oncePerTurn } = unitCases;
    const fight = UnitFight();
    fight.first.combatReactionTurn = fight.combat.turn;
    assert.equal(
        decide(
            fight,
            windows.action,
            { incoming: oncePerTurn.incoming },
        ),
        null,
    );
    fight.first.combatReactionTurn = fight.combat.turn - counts.one;
    const decided = decide(
        fight,
        windows.action,
        { incoming: oncePerTurn.incoming },
    );
    assert.equal(decided, oncePerTurn.expect);
});

test(unitCases.blocked.title, () =>
{
    const { blocked } = unitCases;
    const fight = UnitFight();
    for (const state of blocked.states)
    {
        const actor = {
            ...fight.first,
            ...state,
        };
        const decided = decideEnemyReaction(
            fight.combat,
            actor,
            windows.action,
            WindowArgs({ incoming: blocked.incoming }),
        );
        assert.equal(decided, null);
    }
});

test(unitCases.clear.title, () =>
{
    const { clear } = unitCases;
    const fight = UnitFight({
        moves: {
            riposteB: unit.moves.riposteB,
        },
    });
    decide(
        fight,
        windows.reaction,
        {
            windowIndex: clear.windowIndex,
            incoming: clear.incoming,
        },
    );
    assert.ok(fight.combat.enemyReactionRolls);
    clearEnemyReactionRolls(fight.combat);
    assert.equal(fight.combat.enemyReactionRolls, undefined);
});

test(unitCases.flagAbsent.title, () =>
{
    const fight = UnitFight({ flag: false });
    const before = Draws(fight.combat);
    assert.equal(
        decide(
            fight,
            windows.action,
            { incoming: unitCases.flagAbsent.incoming },
        ),
        null,
    );
    assert.equal(fight.combat.enemyReactionRolls, undefined);
    assert.equal(Draws(fight.combat), before);
});

// ---- the engine: windows, the stack and resolution ----

function indexOfEvent(outcome, predicate)
{
    return outcome.events.findIndex(predicate);
}

function assertGuardStacked(
    combat,
    knight,
    opened,
)
{
    const { guard } = engineCases;
    assert.ok(TypesOf(opened).includes(events.stacked));
    const [entry] = combat.reactionStack.entries;
    assert.equal(entry.side, ids.enemySide);
    assert.equal(entry.moveId, guard.knightMove);
    assert.equal(knight.combatReactionTurn, combat.turn);
    assert.equal(
        TypesOf(opened).includes(events.resolved),
        false,
        messages.waitsForRoot,
    );
    assert.equal(combat.piles.discard.length, counts.none);
}

function assertGuardFirst(outcome, knight)
{
    const { guard } = engineCases;
    const started = indexOfEvent(
        outcome,
        event =>
            event.type === events.moveStarted && event.reaction === true
            && event.moveId === guard.knightMove,
    );
    const block = indexOfEvent(
        outcome,
        event => event.type === events.blockGained && event.targetId === knight.id,
    );
    const hit = indexOfEvent(
        outcome,
        event => event.type === events.damage && event.targetId === knight.id,
    );
    assert.ok(started >= counts.none && started < block && block < hit, messages.guardFirst);
    assert.ok(TypesOf(outcome).includes(events.resolved));
}

test(engineCases.guard.title, () =>
{
    const { guard } = engineCases;
    const { combat, registries } = Solo();
    const knight = combat.enemies[0];
    assertGuardStacked(
        combat,
        knight,
        Play(combat, guard.heavyCard),
    );
    const outcome = Reply(combat);
    assertGuardFirst(outcome, knight);
    assert.deepEqual(combat.piles.discard.map(card => card.instanceId), [guard.heavyCard]);
    assert.equal(combat.reactionStack, undefined);
    assert.ok(knight.performedMoves.includes(guard.knightMove), messages.joinsHistory);
    const rows = combatLogEntries(outcome.events, { registries, enemies: combat.enemies });
    const log = rows.map(row => row.text);
    assert.ok(log.includes(guard.reactsText), log.join(guard.joiner));
    const light = Solo();
    assert.equal(TypesOf(Play(light.combat, guard.lightCard)).includes(events.stacked), false);
    assert.equal(light.combat.reactionStack, undefined);
});

test(engineCases.seatAnswers.title, () =>
{
    const { seatAnswers } = engineCases;
    const { combat } = Solo();
    Play(combat, seatAnswers.heavyCard);
    const [enemy] = combat.enemies;
    assert.equal(combat.pendingReaction.ownerId, ids.player);
    assert.equal(combat.pendingReaction.sourceId, enemy.id);
    const optionId = OptionFor(combat, seatAnswers.answerCard);
    assert.ok(optionId.endsWith(seatAnswers.suffix + enemy.id), messages.aimedAtEnemy);
    const outcome = Reply(combat, optionId);
    const reaction = indexOfEvent(
        outcome,
        event =>
            event.type === events.cardPlayed
            && event.cardInstanceId === seatAnswers.answerCard,
    );
    const guard = indexOfEvent(
        outcome,
        event => event.type === events.moveStarted && event.reaction,
    );
    assert.ok(reaction >= counts.none && reaction < guard);
    const discarded = combat.piles.discard.map(card => card.instanceId).sort();
    assert.deepEqual(discarded, [seatAnswers.heavyCard, seatAnswers.answerCard]);
});

test(engineCases.oncePerTurn.title, () =>
{
    const { oncePerTurn } = engineCases;
    const { combat } = Solo({ cards: oncePerTurn.cards });
    Play(combat, oncePerTurn.firstCard);
    if (combat.pendingReaction)
    {
        Reply(combat);
    }
    assert.equal(TypesOf(Play(combat, oncePerTurn.secondCard)).includes(events.stacked), false);
    assert.equal(combat.reactionStack, undefined);
});

test(engineCases.disabled.title, () =>
{
    const { disabled } = engineCases;
    for (const options of disabled.options)
    {
        const { combat } = Solo(options);
        const before = Draws(combat);
        const outcome = Play(combat, disabled.card);
        assert.equal(TypesOf(outcome).includes(events.stacked), false);
        assert.equal(combat.reactionStack, undefined);
        assert.equal(combat.pendingReaction, undefined);
        assert.ok(TypesOf(outcome).includes(events.resolved));
        assert.equal(Draws(combat), before);
    }
});

function recordFight(flag)
{
    const { identical } = engineCases;
    const { combat } = Solo({
        enemyIds: identical.enemyIds,
        flag,
        cards: identical.cards,
    });
    const outcomes = [Play(combat, identical.firstCard)];
    if (combat.pendingReaction)
    {
        outcomes.push(Reply(combat));
    }
    outcomes.push(EndTurn(combat));
    while (combat.pendingReaction)
    {
        outcomes.push(Reply(combat, combat.pendingReaction.options[counts.none].id));
    }
    const saved = Snapshot(combat);
    delete saved.reactionRules.enemyReactions;
    return {
        events: Persist(outcomes.map(outcome => outcome.events)),
        saved,
        counters: combat.rng.getCounters(),
        intents: combat.enemies.map(enemy => enemy.movesHistory),
    };
}

test(engineCases.identical.title, () =>
{
    assert.deepEqual(recordFight(true), recordFight(false));
});

// ---- the Court Duelist's Binding Riposte ----

function checkRiposteSeed(seed)
{
    const { combat } = Duelist(seed);
    if (!combat.pendingReaction)
    {
        return undefined;
    }
    const root = combat.pendingReaction.groupKey;
    const before = Draws(combat);
    const outcome = Reply(combat, OptionFor(combat, duelist.pushCard));
    const key = memoKey(
        combat.enemies[0],
        root,
        engineCases.bindingRiposte.windowIndex,
        duelist.riposteId,
    );
    assert.ok([true, false].includes(combat.enemyReactionRolls?.[key]));
    assert.equal(Draws(combat), before + counts.one);
    const reacted = TypesOf(outcome).includes(events.stacked);
    assert.equal(reacted, combat.enemyReactionRolls[key]);
    if (reacted)
    {
        const entry = combat.reactionStack.entries.at(-counts.one);
        const summary = [
            entry.side,
            entry.moveId,
            entry.targetPlayerId,
        ];
        assert.deepEqual(summary, engineCases.bindingRiposte.stackedSides);
        assert.equal(entry.plan.group.carrier.combatReaction, true);
    }
    return reacted;
}

test(engineCases.bindingRiposte.title, () =>
{
    const seen = new Map();
    for (let seed = duelist.firstSeed; seed <= duelist.lastSeed; seed++)
    {
        if (seen.size >= engineCases.bindingRiposte.wanted)
        {
            break;
        }
        const reacted = checkRiposteSeed(seed);
        if (reacted !== undefined)
        {
            seen.set(reacted, seed);
        }
    }
    assert.deepEqual([...seen.keys()].sort(), [false, true]);
});

function duelistReacting()
{
    for (let seed = duelist.firstSeed; seed <= duelist.lastSeed; seed++)
    {
        const built = Duelist(seed);
        if (!built.combat.pendingReaction)
        {
            continue;
        }
        Reply(built.combat, OptionFor(built.combat, duelist.pushCard));
        const entries = built.combat.reactionStack?.entries ?? [];
        if (entries.some(entry => entry.side === ids.enemySide))
        {
            return {
                ...built,
                seed,
            };
        }
    }
    throw new Error(messages.noSeed);
}

function pureBlock(reaction)
{
    return Duelist(
        duelist.pureBlockSeed,
        duelist.pureBlockCards,
        {
            [duelist.enemyId]: {
                [duelist.riposteId]: {
                    ...duelist.riposteIdMove,
                    reaction: structuredClone(reaction),
                },
            },
        },
    );
}

function drain(combat, outcome)
{
    const outcomes = [outcome];
    for (let reply = counts.none; reply < duelist.maxReplies && combat.pendingReaction; reply++)
    {
        outcomes.push(Reply(combat));
    }
    return outcomes.flatMap(row => row.events);
}

test(engineCases.pureBlock.title, () =>
{
    const { combat } = pureBlock(engineCases.pureBlock.reaction);
    assert.ok(combat.pendingReaction, messages.offersReaction);
    const drained = drain(combat, Reply(combat, OptionFor(combat, duelist.pushCard)));
    assert.ok(drained.some(event => event.type === events.stacked), messages.blockOpens);
    const riposteStarted = event =>
        event.type === events.moveStarted && event.reaction
        && event.moveId === duelist.riposteId;
    assert.ok(drained.some(riposteStarted));
    assert.equal(
        Draws(combat),
        counts.none,
        messages.noDraw,
    );
});

test(engineCases.defaultMin.title, () =>
{
    const { combat } = pureBlock(engineCases.defaultMin.reaction);
    assert.ok(combat.pendingReaction, messages.offersReaction);
    const drained = drain(combat, Reply(combat, OptionFor(combat, duelist.pushCard)));
    assert.equal(drained.some(event => event.type === events.stacked), false);
    assert.equal(drained.some(event => event.type === events.moveStarted && event.reaction), false);
    assert.equal(Draws(combat), counts.none);
});

test(engineCases.reload.title, () =>
{
    const { combat, registries } = duelistReacting();
    assert.ok(combat.pendingReaction, messages.reofferedSeat);
    const saved = Snapshot(combat);
    const hasPlan = entry => entry.side === ids.enemySide && entry.plan;
    assert.ok(saved.enemyReactionRolls && saved.reactionStack.entries.some(hasPlan));
    const restored = restoreCombatSnapshot({
        registries,
        rng: createRng(combat.rng.seed, combat.rng.getCounters()),
        snapshot: Persist(saved),
    });
    assert.deepEqual(Snapshot(restored), saved);
    const outcomes = [combat, restored].map(state => Reply(state));
    assert.deepEqual(Persist(outcomes[0].events), Persist(outcomes[1].events));
    const riposteStarted = event =>
        event.type === events.moveStarted && event.reaction
        && event.moveId === duelist.riposteId;
    assert.ok(outcomes[0].events.some(riposteStarted));
    assert.deepEqual(Snapshot(restored), Snapshot(combat));
    assert.deepEqual(restored.rng.getCounters(), combat.rng.getCounters());
});

test(engineCases.noDraws.title, () =>
{
    const { combat } = duelistReacting();
    const after = Draws(combat);
    const options = combat.pendingReaction.options;
    assert.ok(options.length > counts.none);
    Reply(combat, options[counts.none].id);
    assert.equal(Draws(combat), after);
});

test(engineCases.noFlagKey.title, () =>
{
    const { combat, registries } = Solo({ flag: false });
    const restored = restoreCombatSnapshot({
        registries,
        rng: createRng(FIXTURE.engine.defaults.seed, combat.rng.getCounters()),
        snapshot: Snapshot(combat),
    });
    const played = Play(restored, engineCases.noFlagKey.card);
    assert.equal(TypesOf(played).includes(events.stacked), false);
});

// ---- roots that open no window ----

function assertReactionPlayOpensNoWindow()
{
    const { noWindow } = engineCases;
    const { combat } = Solo({
        cards: noWindow.cards,
        firstMoves: noWindow.firstMoves,
    });
    EndTurn(combat);
    assert.ok(combat.pendingReaction);
    const outcome = Reply(combat, OptionFor(combat, noWindow.answerCard));
    const played = {
        type: events.cardPlayed,
        cardInstanceId: noWindow.answerCard,
    };
    assert.ok(outcome.events.some(event => Select([event], played).length));
    assert.equal(TypesOf(outcome).includes(events.stacked), false);
}

function assertCounterRootsOpenNoWindow()
{
    const { noWindow } = engineCases;
    const duel = Duelist(noWindow.duelSeed).combat;
    const before = Draws(duel);
    const [enemy] = duel.enemies;
    const pushed = {
        side: ids.playerSide,
        ownerId: ids.player,
        incoming: {
            [enemy.id]: noWindow.incoming,
        },
    };
    for (const spec of noWindow.groups)
    {
        const group = {
            key: spec.key,
            sourceId: enemy.id,
            targets: {},
            carrier: spec.carrier,
            counterReturn: spec.counterReturn
                ? { sourceId: enemy.id }
                : undefined,
        };
        assert.deepEqual(
            openEnemyWindow(
                duel,
                group,
                windows.reaction,
                pushed,
                {},
            ),
            [],
        );
        assert.equal(group.enemyWindows, undefined);
    }
    assert.equal(Draws(duel), before);
}

test(engineCases.noWindow.title, () =>
{
    assertReactionPlayOpensNoWindow();
    assertCounterRootsOpenNoWindow();
});

function reactionHits(outcomeEvents, knightId)
{
    const start = outcomeEvents.findIndex(
        event => event.type === events.moveStarted && event.reaction,
    );
    assert.ok(start >= counts.none, messages.guardReacted);
    const end = outcomeEvents.findIndex(
        (event, index) =>
            index > start && event.type === events.damage
            && event.sourceId !== knightId,
    );
    const segment = end < counts.none
        ? outcomeEvents.slice(start)
        : outcomeEvents.slice(start, end);
    return CountOf(segment, {
        type: events.damage,
        sourceId: knightId,
    });
}

test(engineCases.counterPlan.title, () =>
{
    const { counterPlan } = engineCases;
    const { combat } = Solo({
        counterGuard: true,
        cards: counterPlan.cards,
    });
    const outcome = Play(combat, counterPlan.card);
    assert.equal(reactionHits(outcome.events, combat.enemies[0].id), counts.none);
});

test(engineCases.knowledge.title, () =>
{
    const enemy = structuredClone(engineCases.knowledge.enemy);
    const combat = {
        enemyKnowledge: {},
        enemies: [enemy],
    };
    const reactionStart = {
        type: events.moveStarted,
        sourceId: enemy.id,
        reaction: true,
    };
    recordKnowledgeEvent(combat, reactionStart);
    assert.equal(enemy.knowledgeAction.executed, false);
    recordKnowledgeEvent(combat, {
        type: events.moveStarted,
        sourceId: enemy.id,
    });
    assert.equal(enemy.knowledgeAction.executed, true);
});

test(engineCases.hitBack.title, () =>
{
    const { hitBack } = engineCases;
    const profileOf = extra => ({
        ...hitBack.base,
        ...extra,
    });
    const fight = UnitFight({ moves: structuredClone(hitBack.moves) });
    const decideProfile = (target, extra) =>
        decideEnemyReaction(
            target.combat,
            target.first,
            windows.action,
            WindowArgs({
                incoming: hitBack.incoming,
                incomingProfile: profileOf(extra),
            }),
        );
    for (const extra of hitBack.hits)
    {
        assert.equal(decideProfile(fight, extra), hitBack.hitMoveId);
    }
    for (const extra of hitBack.misses)
    {
        assert.equal(
            decideProfile(fight, extra),
            hitBack.guardMoveId,
            JSON.stringify(extra),
        );
    }
    const guard = UnitFight({
        moves: {
            [hitBack.guardMoveId]: hitBack.moves[hitBack.guardMoveId],
        },
    });
    assert.equal(decideProfile(guard, hitBack.damageFree), hitBack.guardMoveId);
});
