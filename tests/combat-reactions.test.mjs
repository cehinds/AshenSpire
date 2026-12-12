import test from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../src/engine/rng.js';
import { createCombat, dispatch, previewIntent } from '../src/engine/combat.js';
import { restoreCombatSnapshot, serializeCombatSnapshot } from '../src/engine/combatSnapshot.js';
import { armCombatCounter, counterCoverageMatches } from '../src/engine/combatMatchups.js';
import { botControlAction } from '../tools/simbot.mjs';
import { chooseAshenBlightFeat, payAshenBlight } from '../src/engine/ashenBlight.js';
import { primeAccuracyRolls } from './accuracyFixture.mjs';
import { CountOf, Persist, Select } from './helpers/combat-test-kit.mjs';
import {
    Answer,
    FIXTURE,
    FixtureContent,
    LandedContacts,
    OptionOf,
    ReactionFight,
    Send,
    SoldierRegistries,
} from './helpers/combat-reactions-fight.mjs';

const {
    cases,
    commands,
    counts,
    events,
    fight,
    ids,
    phases,
} = FIXTURE;

function stateMark(combat)
{
    return {
        snapshot: serializeCombatSnapshot(combat),
        counters: combat.rng.getCounters(),
    };
}

function assertUnchanged(combat, mark)
{
    assert.deepEqual(serializeCombatSnapshot(combat), mark.snapshot);
    assert.deepEqual(combat.rng.getCounters(), mark.counters);
}

function endTurnOf(fightOptions)
{
    const built = ReactionFight(fightOptions);
    Send(built.combat, commands.endTurn);
    return built;
}

// ---- pausing and resuming ----

function assertPause(combat, pause)
{
    assert.equal(
        combat.pendingReaction.sourceId,
        pause.source,
        pause.message,
    );
}

test(cases.incomingPlans.title, () =>
{
    const { incomingPlans } = cases;
    const { combat } = ReactionFight();
    const outcome = Send(combat, commands.endTurn);
    assert.equal(combat.phase, phases.enemy);
    assert.ok(combat.pendingReaction?.options.length >= incomingPlans.minOptions);
    assert.equal(CountOf(outcome.events, { type: events.damage }), counts.none);
    assert.equal(CountOf(outcome.events, { type: events.moveStarted }), counts.none);
    assert.equal(previewIntent(combat, ids.firstEnemy).hidden, false);
    assert.equal(previewIntent(combat, ids.secondEnemy).hidden, true);
    const mark = stateMark(combat);
    assert.throws(() =>
        Send(
            combat,
            commands.chooseReaction,
            { offerId: incomingPlans.staleOffer },
        )
    );
    assertUnchanged(combat, mark);
    answerThroughPauses(combat);
    assert.equal(combat.turn, incomingPlans.finalTurn);
    assert.equal(combat.phase, phases.player);
    const slashes = Array(incomingPlans.slashes).fill(incomingPlans.moveId);
    assert.deepEqual(combat.enemies.map(enemy => enemy.performedMoves), [slashes, slashes]);
});

function answerThroughPauses(combat)
{
    const { incomingPlans } = cases;
    const started = Answer(combat).events
        .filter(event => event.type === events.moveStarted)
        .map(event => event.sourceId);
    assert.deepEqual(started, incomingPlans.startedFirst);
    assertPause(combat, incomingPlans.pauses[counts.none]);
    for (const pause of incomingPlans.pauses.slice(counts.one))
    {
        Answer(combat);
        assertPause(combat, pause);
    }
    for (let answered = counts.none; answered < incomingPlans.tailAnswers; answered++)
    {
        Answer(combat);
    }
}

test(cases.headlessBot.title, () =>
{
    const { headlessBot } = cases;
    const { combat } = endTurnOf();
    let choices = counts.none;
    while (combat.pendingReaction)
    {
        const action = botControlAction(combat);
        assert.equal(action.type, commands.chooseReaction.type);
        assert.equal(action.optionId, null);
        dispatch(combat, action);
        choices++;
    }
    assert.equal(
        choices,
        headlessBot.choices,
        headlessBot.message,
    );
    assert.equal(combat.turn, headlessBot.finalTurn);
    assert.equal(combat.phase, phases.player);
    assert.equal(CountOf(combat.eventLog, { type: events.cardPlayed }), counts.none);
});

function playerContacts(rows)
{
    return rows
        .map((event, index) => ({ event, index }))
        .filter(({ event }) => event.type === events.damage && event.targetId === ids.player);
}

test(cases.oneCounter.title, () =>
{
    const { oneCounter } = cases;
    const { combat } = endTurnOf({ enemyCount: counts.one });
    const option = OptionOf(combat, oneCounter.optionCard);
    assert.ok(option);
    const outcome = Answer(combat, option.id);
    assert.equal(CountOf(outcome.events, { type: events.cardPlayed }), counts.one);
    assert.equal(CountOf(outcome.events, { type: events.counterTriggered }), counts.one);
    const trigger = outcome.events.findIndex(event => event.type === events.counterTriggered);
    const contacts = playerContacts(outcome.events);
    assert.equal(
        contacts.length,
        oneCounter.firstSlashHits,
        oneCounter.messages.bothHits,
    );
    assert.ok(contacts.every(({ index }) => index < trigger));
    assert.equal(
        combat.pendingReaction?.sourceId,
        ids.firstEnemy,
        oneCounter.messages.second,
    );
    Answer(combat);
    assert.equal(
        combat.pendingReaction?.sourceId,
        ids.firstEnemy,
        oneCounter.messages.third,
    );
    Answer(combat);
    const later = playerContacts(combat.eventLog).length >= oneCounter.laterSlashHits;
    assert.equal(
        later,
        true,
        oneCounter.messages.later,
    );
    assert.equal(combat.pendingReaction, undefined);
});

test(cases.reload.title, () =>
{
    const { reload } = cases;
    const { combat, registries } = endTurnOf({ enemyCount: reload.enemyCount });
    const snapshot = Persist(serializeCombatSnapshot(combat));
    const rng = createRng(combat.rng.seed, combat.rng.getCounters());
    const restored = restoreCombatSnapshot({
        registries,
        rng,
        snapshot,
    });
    const option = OptionOf(combat, reload.optionCard);
    assert.deepEqual(Answer(combat, option.id), Answer(restored, option.id));
    assert.deepEqual(
        Persist(serializeCombatSnapshot(combat)),
        Persist(serializeCombatSnapshot(restored)),
    );
    assert.deepEqual(combat.rng.getCounters(), restored.rng.getCounters());
});

test(cases.missingCursor.title, () =>
{
    const { missingCursor } = cases;
    const { registries } = ReactionFight();
    const { combat } = endTurnOf();
    assert.ok(combat.pendingReaction);
    const saved = serializeCombatSnapshot(combat);
    for (const field of missingCursor.fields)
    {
        const broken = structuredClone(saved);
        delete broken[field];
        assert.throws(
            () => restoreCombatSnapshot({
                registries,
                rng: createRng(fight.seed),
                snapshot: broken,
            }),
            new RegExp(missingCursor.pattern),
        );
    }
});

test(cases.historical.title, () =>
{
    const { combat } = endTurnOf({
        version: null,
        enemyCount: counts.one,
    });
    assert.equal(combat.pendingReaction, undefined);
    assert.equal(combat.phase, phases.player);
    assert.equal(combat.turn, cases.historical.finalTurn);
});

test(cases.preference.title, () =>
{
    const { combat } = ReactionFight();
    for (const enabled of cases.preference.bad)
    {
        const mark = stateMark(combat);
        assert.throws(() =>
            Send(
                combat,
                commands.setReactions,
                { enabled },
            )
        );
        assertUnchanged(combat, mark);
    }
    Send(combat, commands.endTurn);
    const mark = stateMark(combat);
    assert.throws(() =>
        Send(
            combat,
            commands.setReactions,
            { enabled: false },
        )
    );
    assertUnchanged(combat, mark);
});

test(cases.unaffordable.title, () =>
{
    for (const cardIds of cases.unaffordable.hands)
    {
        const { combat } = ReactionFight({
            enemyCount: counts.one,
            cardIds,
        });
        Object.assign(combat.player, {
            energy: counts.none,
            stamina: counts.none,
            mana: counts.none,
        });
        Send(combat, commands.endTurn);
        assert.equal(combat.pendingReaction, undefined);
        assert.equal(combat.turn, cases.unaffordable.finalTurn);
    }
});

test(cases.tampered.title, () =>
{
    const { tampered } = cases;
    const { combat } = ReactionFight({ enemyCount: counts.one });
    combat.piles.hand.push(structuredClone(tampered.extraCard));
    Send(combat, commands.endTurn);
    const option = OptionOf(combat, tampered.optionCard);
    option.play = {
        ...commands.playCard,
        cardInstanceId: tampered.extraCard.instanceId,
        targetId: ids.firstEnemy,
    };
    const mark = stateMark(combat);
    assert.throws(() => Answer(combat, option.id), new RegExp(tampered.pattern));
    assertUnchanged(combat, mark);
});

test(cases.price.title, () =>
{
    const { price } = cases;
    const { combat } = endTurnOf({ enemyCount: counts.one });
    const option = OptionOf(combat, price.optionCard);
    option.staminaCost += price.extraCost;
    const mark = stateMark(combat);
    assert.throws(() => Answer(combat, option.id), new RegExp(price.pattern));
    assertUnchanged(combat, mark);
});

test(cases.sweep.title, () =>
{
    const { sweep } = cases;
    const { combat } = ReactionFight();
    LandedContacts(combat);
    combat.enemies[counts.none].hp = sweep.enemyHp;
    Send(combat, commands.endTurn);
    const option = OptionOf(combat, sweep.optionCard);
    assert.ok(option);
    Answer(combat, option.id);
    assert.equal(combat.enemies[counts.none].alive, false);
    assert.deepEqual(combat.enemies[counts.none].performedMoves || [], []);
    const started = {
        type: events.moveStarted,
        sourceId: ids.firstEnemy,
    };
    assert.equal(CountOf(combat.eventLog, started), counts.none);
});

// ---- a Counter answering an automatic Counter ----

function armEnemyCounter(combat, enemy)
{
    const { chain } = cases;
    enemy.block = chain.enemyBlock;
    enemy.combatStance = structuredClone(chain.stance);
    armCombatCounter(
        combat,
        enemy,
        {
            moveId: chain.carrier.moveId,
            tags: chain.carrier.tags,
            combatProfile: {
                ...enemy.combatStance,
                damageType: chain.carrier.damageType,
            },
        },
        { payload: structuredClone(chain.payload) },
    );
}

function assertCoverage(combat)
{
    const { chain } = cases;
    const coverage =
        combat.combatExpansionRules.matchups.counter.defaultCoverage[chain.coverageKind];
    const returnProfile = {
        ...chain.stance,
        [chain.returnFlag]: true,
    };
    assert.equal(
        counterCoverageMatches(coverage, returnProfile),
        true,
        chain.messages.automatic,
    );
    const ordinary = {
        ...returnProfile,
        [chain.returnFlag]: false,
    };
    assert.equal(
        counterCoverageMatches(coverage, ordinary),
        false,
        chain.messages.ordinary,
    );
}

test(cases.chain.title, () =>
{
    const { chain } = cases;
    const { combat } = ReactionFight({
        cardIds: chain.cardIds,
        enemyCount: counts.one,
    });
    LandedContacts(combat);
    primeAccuracyRolls(combat, { count: fight.rollCount });
    const [enemy] = combat.enemies;
    armEnemyCounter(combat, enemy);
    assertCoverage(combat);
    Send(
        combat,
        commands.playCard,
        {
            cardInstanceId: chain.playCard,
            targetId: enemy.id,
        },
    );
    assert.ok(combat.pendingReaction?.options.length, chain.messages.reply);
    const outcome = Answer(combat, OptionOf(combat, chain.optionCard).id);
    const triggered = Select(outcome.events, { type: events.counterTriggered });
    assert.deepEqual(triggered.map(event => event.sourceKind), chain.sourceKinds);
    assert.equal(CountOf(outcome.events, { type: events.cardPlayed }), counts.one);
    assert.equal(combat.pendingReaction, undefined);
    assert.equal(combat.queue.length, counts.none);
    assert.equal(combat.pendingExpansionActions, counts.none);
});

// ---- a terminal Blight play ----

function blightSeed()
{
    const { blight } = cases;
    const seeds = Array.from(
        { length: blight.seeds.count },
        (unused, index) => index + blight.seeds.first,
    );
    return seeds.find(value => createRng(value).float(blight.stream) < blight.maxFloat);
}

function blightFight(seed)
{
    const { blight } = cases;
    const base = FixtureContent();
    const content = {
        ...base,
        cards: base.cards.map(card =>
            card.id === blight.cardId
                ? {
                    ...card,
                    ashenBlightCost: blight.cardCost,
                }
                : card
        ),
    };
    const registries = SoldierRegistries(blight.enemyRow, content);
    const combat = createCombat({
        registries,
        rng: createRng(seed),
        enemyIds: [fight.enemyId],
        combatExpansionVersion: fight.combatExpansionVersion,
        reactionRulesVersion: blight.version,
        player: {
            ...blight.player,
            deck: [{
                cardId: blight.cardId,
                instanceId: blight.instanceId,
                upgraded: false,
            }],
        },
    });
    return {
        combat,
        registries,
    };
}

function prepareBlight(combat)
{
    const { blight } = cases;
    const prior = {
        combatExpansionVersion: fight.combatExpansionVersion,
        draw: () => blight.prior.drawValue,
    };
    payAshenBlight(
        prior,
        combat.player,
        blight.prior.payment,
    );
    for (const threshold of blight.thresholds)
    {
        chooseAshenBlightFeat(
            combat,
            combat.player,
            {
                threshold,
                path: blight.path,
            },
        );
    }
}

test(cases.blight.title, () =>
{
    const { blight } = cases;
    const seed = blightSeed();
    const { combat, registries } = blightFight(seed);
    prepareBlight(combat);
    let terminal;
    combat.beforeCombatCommit = candidate =>
    {
        if (candidate.result)
        {
            terminal = Persist(serializeCombatSnapshot(candidate));
        }
    };
    assert.equal(combat.reactionRulesVersion, blight.version);
    Send(
        combat,
        commands.playCard,
        { cardInstanceId: blight.instanceId },
    );
    assert.equal(combat.result, blight.result);
    assert.equal(combat.player.ashenBlight.thresholdOutcome, blight.outcome);
    assert.ok(terminal);
    assert.equal(combat.queue.length, counts.none);
    assert.equal((terminal.queue || []).length, counts.none);
    for (const field of blight.clearedFields)
    {
        assert.equal(terminal[field], undefined);
    }
    assert.equal(CountOf(combat.eventLog, { type: events.moveStarted }), counts.none);
    const rng = createRng(seed, combat.rng.getCounters());
    const restored = restoreCombatSnapshot({
        registries,
        rng,
        snapshot: terminal,
    });
    assert.deepEqual(Persist(serializeCombatSnapshot(restored)), terminal);
    assert.deepEqual(rng.getCounters(), combat.rng.getCounters());
});
