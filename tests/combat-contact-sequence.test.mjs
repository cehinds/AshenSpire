import test from 'node:test';
import assert from 'node:assert/strict';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import { applyGameProfileToContent, bindGameProfileRegistries } from '../src/model/gameProfile.js';
import { createRng } from '../src/engine/rng.js';
import { createCombat } from '../src/engine/combat.js';
import { reactionRulesSnapshot } from '../src/content/combatCardTraits.js';
import { combatSnapshotProblems } from '../src/model/combatSnapshot.js';
import { playTimeline, setAnimSpeed } from '../src/ui/fx.js';
import { startQueuedEnemy } from '../src/engine/combatReactions.js';
import { prepareTacticalCard, tacticalCarrier } from '../src/engine/combatCardTactics.js';
import { resolveCombatCard } from '../src/engine/combatExpansion.js';
import {
    applyCombatIntentReceipt,
    projectCombatIntent,
} from '../src/ui/models/CombatIntentProjectionModel.js';
import { withKitDom } from './helpers/dom.mjs';
import { WithDefenseMitigation } from './helpers/mech-b.mjs';
import { CountOf, Persist, Select, Steps } from './helpers/combat-test-kit.mjs';
import {
    Answer,
    CounterId,
    CounterOption,
    FIXTURE,
    GiveCounters,
    LiveFight,
    PatchSoldier,
    PlayerDamage,
    PROFILE,
    PrimeRolls,
    Registries,
    RestoreFrom,
    Send,
    Snapshot,
    WithEnemyRows,
} from './helpers/contact-sequence-fight.mjs';

const {
    cases,
    commands,
    counts,
    events,
    fight,
    ids,
    messages,
    policies,
    reasons,
    results,
    scopes,
} = FIXTURE;
const hitCount = fight.enemy.slashChange.hits;
const hitDamage = fight.enemy.slashChange.damage;

function startPausedFight(options)
{
    const combat = LiveFight(options);
    GiveCounters(combat);
    PrimeRolls(combat);
    Send(combat, commands.endTurn);
    return combat;
}

function damageAmounts(combat)
{
    return PlayerDamage(combat.eventLog).map(row => row.amount);
}

// ---- one Counter per hit ----

function assertAnnounced(combat)
{
    assert.equal(combat.reactionRules.contactPolicy, policies.perHit);
    assert.equal(PlayerDamage(combat.eventLog).length, counts.none);
    const prepared = combat.eventLog.findIndex(row => row.type === events.prepared);
    const offered = combat.eventLog.findIndex(row => row.type === events.offered);
    assert.ok(prepared < offered, messages.publicBeforeChoice);
}

function assertReturnOrder(combat, landed)
{
    const incomingAt = landed.findIndex(
        row => row.type === events.damage && row.targetId === ids.player,
    );
    const returnedAt = landed.findIndex(row => row.type === events.counterTriggered);
    assert.ok(incomingAt < returnedAt);
    const nextAt = landed.findIndex(row => row.type === events.prepared);
    assert.ok(nextAt < counts.none || returnedAt < nextAt, messages.nextAfterReturn);
    assert.equal(
        combat.reactionStack,
        undefined,
        messages.noStack,
    );
}

function assertHitSettled(
    combat,
    before,
    hit,
)
{
    const landed = combat.eventLog.slice(before);
    const played = CountOf(landed, { type: events.cardPlayed });
    assert.equal(
        played,
        counts.one,
        messages.paysOnce,
    );
    const kinds = landed.map(row => row.type).join(messages.joiner);
    assert.equal(
        PlayerDamage(landed).length,
        counts.one,
        messages.onlyOneContact + hit + kinds,
    );
    assert.equal(
        CountOf(landed, { type: events.counterTriggered }),
        counts.one,
        messages.ownHit,
    );
    const blocks = { type: events.blockGained, source: fight.counters.source };
    assert.equal(
        CountOf(landed, blocks),
        counts.one,
        messages.hitBlock + hit,
    );
    assertReturnOrder(combat, landed);
}

function answerHit(combat, hit)
{
    assert.ok(combat.pendingReaction, messages.offersOwn + hit);
    const before = combat.eventLog.length;
    const picked = CounterOption(combat, hit);
    assert.ok(picked);
    PrimeRolls(combat);
    Answer(combat, picked.id);
    assertHitSettled(
        combat,
        before,
        hit,
    );
}

test(cases.perHit.title, () =>
{
    const combat = LiveFight({ damage: cases.perHit.damage });
    GiveCounters(combat);
    PrimeRolls(combat);
    Send(combat, commands.endTurn);
    assertAnnounced(combat);
    for (const hit of Steps(hitCount))
    {
        answerHit(combat, hit);
    }
    assert.equal(combat.pendingReaction, undefined);
    const counterPlays = { type: events.cardPlayed, cardId: fight.counters.cardId };
    assert.equal(CountOf(combat.eventLog, counterPlays), hitCount);
    assert.equal(
        CountOf(combat.eventLog, { type: events.moveStarted }),
        counts.one,
        messages.rootOnce,
    );
    const refused = {
        type: events.unavailable,
        reason: reasons.alreadyAnswered,
    };
    assert.equal(
        CountOf(combat.eventLog, refused),
        counts.none,
        messages.noRefusal,
    );
});

// ---- skipping and reloading ----

function skipWithReload(combat)
{
    const saved = Snapshot(combat);
    assert.deepEqual(combatSnapshotProblems(saved), []);
    const restored = RestoreFrom(combat, saved);
    Answer(combat);
    Answer(restored);
    assert.deepEqual(Snapshot(restored), Snapshot(combat));
    assert.deepEqual(restored.rng.getCounters(), combat.rng.getCounters());
    return restored;
}

test(cases.skip.title, () =>
{
    const combat = startPausedFight();
    const initial = combat.player.hp;
    const finished = Steps(hitCount).reduce(current => skipWithReload(current), combat);
    assert.equal(finished.pendingReaction, undefined);
    assert.equal(initial - finished.player.hp, hitDamage * hitCount);
    assert.deepEqual(damageAmounts(finished), Array(hitCount).fill(hitDamage));
});

test(cases.ancillary.title, () =>
{
    const combat = startPausedFight({ effects: [structuredClone(FIXTURE.effects.vulnerable)] });
    for (const hit of Steps(hitCount))
    {
        assert.ok(combat.pendingReaction, messages.ownResponse + hit);
        PrimeRolls(combat);
        Answer(combat, CounterOption(combat, hit).id);
    }
    const refused = {
        type: events.unavailable,
        reason: reasons.alreadyAnswered,
    };
    assert.equal(CountOf(combat.eventLog, refused), counts.none);
});

// ---- readouts ----

function floatLayer(dom, floats)
{
    const patterns = cases.readouts.patterns.map(source => new RegExp(source));
    const layer = dom.document.createElement(cases.readouts.element);
    const append = layer.appendChild.bind(layer);
    layer.appendChild = node =>
    {
        if (patterns.every(pattern => pattern.test(node.className)))
        {
            floats.push(node.textContent);
        }
        return append(node);
    };
    return layer;
}

function tickWhile(
    testContext,
    limit,
    keepGoing,
)
{
    for (const step of Steps(limit))
    {
        if (!keepGoing())
        {
            return;
        }
        testContext.mock.timers.tick(cases.readouts.tickStep);
    }
}

function readoutStage(dom, floats)
{
    const { readouts } = cases;
    const anchors = new Map(
        readouts.anchorIds.map(id => [id, dom.document.createElement(readouts.element)]),
    );
    return {
        layer: floatLayer(dom, floats),
        anchorFor: id => anchors.get(id),
        onBeatApplied()
        {
        },
    };
}

function playReadouts(
    testContext,
    dom,
    battle,
    floats,
)
{
    const { readouts } = cases;
    let finished = false;
    setAnimSpeed(readouts.speedInstant);
    try
    {
        playTimeline(
            battle,
            readoutStage(dom, floats),
            () =>
            {
                finished = true;
            },
        );
        tickWhile(
            testContext,
            readouts.maxTicks,
            () => !finished,
        );
        assert.equal(finished, true);
        tickWhile(
            testContext,
            readouts.settleTicks,
            () => true,
        );
    }
    finally
    {
        setAnimSpeed(readouts.speedNormal);
    }
}

test(cases.readouts.title, testContext =>
{
    const { readouts } = cases;
    const combat = LiveFight();
    PrimeRolls(combat);
    Send(combat, commands.reactionsOff);
    const before = combat.eventLog.length;
    Send(combat, commands.endTurn);
    assert.equal(combat.player.hp, fight.reset.values.hp - hitDamage * hitCount);
    testContext.mock.timers.enable({
        apis: readouts.timerApis,
        now: readouts.startTime,
    });
    testContext.mock.method(
        globalThis.performance,
        readouts.clockMethod,
        () => Date.now(),
    );
    const floats = [];
    const battle = combat.eventLog.slice(before);
    withKitDom(dom =>
        playReadouts(
            testContext,
            dom,
            battle,
            floats,
        )
    );
    assert.deepEqual(floats, Array(hitCount).fill(readouts.text));
});

// ---- the save boundary ----

test(cases.boundary.title, () =>
{
    const { boundary } = cases;
    const combat = LiveFight();
    GiveCounters(combat);
    Send(combat, commands.endTurn);
    const saved = Snapshot(combat);
    const cursor = Persist(saved);
    cursor.abilityQueue[counts.none].meta.expansionGroup.contactSequence.index = boundary.badCursor;
    assert.ok(combatSnapshotProblems(cursor).includes(messages.problemCursor));
    const policy = Persist(saved);
    policy.reactionRules.contactPolicy = boundary.badPolicy;
    assert.ok(
        combatSnapshotProblems(policy).some(problem => problem.includes(messages.problemPolicy)),
    );
    const queued = Persist(saved);
    queued.abilityQueue[counts.none].meta.contactIndex = boundary.badContact;
    assert.ok(combatSnapshotProblems(queued).includes(messages.problemQueued));
});

test(cases.missingPolicy.title, () =>
{
    const combat = LiveFight();
    delete combat.reactionRules.contactPolicy;
    GiveCounters(combat);
    Send(combat, commands.endTurn);
    const restored = RestoreFrom(combat, Snapshot(combat));
    const group = restored.queue[counts.none].meta.expansionGroup;
    assert.equal(restored.reactionRules.contactPolicy, undefined);
    assert.equal(group.contactSequence, undefined);
    assert.equal(Object.values(group.targets)[counts.none].contacts.length, hitCount);
    assert.equal(
        LiveFight().reactionRules.contactPolicy,
        policies.perHit,
        messages.newFightPolicy,
    );
});

// ---- a paid Counter with a nested discard ----

function nestedRegistries()
{
    const { nested } = cases;
    const base = contentBundle.cards.find(card => card.id === nested.baseCardId);
    const clone = {
        ...base,
        id: nested.cardId,
        name: nested.name,
        gradeProfiles: undefined,
        legacyFace: undefined,
        effects: [structuredClone(nested.effect), ...base.effects],
    };
    const baseTags = Select(contentBundle.tagging, nested.baseTagMatch)
        .filter(row => row.objectId === nested.baseCardId);
    const registries = createRegistries({
        ...contentBundle,
        cards: [...contentBundle.cards, clone],
        tagging: [
            ...contentBundle.tagging,
            ...baseTags.map(row => ({ ...row, objectId: nested.cardId })),
            {
                ...nested.reactionTag,
                objectId: nested.cardId,
            },
        ],
    });
    return WithEnemyRows(registries, row => PatchSoldier(row, { hits: hitCount }));
}

function nestedPlayer()
{
    const { nested } = cases;
    const fillers = nested.fillerIds.map(instanceId => ({
        cardId: nested.fillerCardId,
        instanceId,
        upgraded: false,
    }));
    const counter = {
        cardId: nested.cardId,
        instanceId: nested.instanceId,
        upgraded: false,
    };
    return {
        ...nested.player,
        deck: [counter, ...fillers],
    };
}

function nestedCombat(registries)
{
    const { nested } = cases;
    const combat = createCombat({
        registries,
        rng: createRng(fight.seed),
        combatExpansionVersion: nested.combatExpansionVersion,
        reactionRulesVersion: nested.reactionRulesVersion,
        reactionRules: {
            ...reactionRulesSnapshot(),
            contactPolicy: policies.perHit,
        },
        enemyIds: fight.enemyIds,
        player: nestedPlayer(),
    });
    Object.assign(combat.player, nested.playerState);
    const [enemy] = combat.enemies;
    enemy.basePrecisionBonus = nested.enemy.precision;
    enemy.hp = nested.enemy.hp;
    enemy.maxHp = nested.enemy.hp;
    enemy.persistentPoise = structuredClone(nested.enemy.poise);
    return combat;
}

test(cases.nested.title, () =>
{
    const { nested } = cases;
    const registries = nestedRegistries();
    const combat = nestedCombat(registries);
    Send(combat, commands.endTurn);
    const option = combat.pendingReaction.options
        .find(row => row.play.cardInstanceId === nested.instanceId);
    assert.ok(option);
    Answer(combat, option.id);
    assert.ok(combat.pendingAbilityDiscard, JSON.stringify(combat.eventLog.slice(nested.logTail)));
    assert.ok(combat.reactionResume);
    const paused = projectCombatIntent(combat, combat.enemies[counts.none].id);
    assert.equal(paused.damageScope, scopes.contact);
    assert.equal(paused.hits, counts.one);
    assert.equal(paused.contactIndex, counts.none);
    const restored = RestoreFrom(
        combat,
        Snapshot(combat),
        registries,
    );
    for (const side of [combat, restored])
    {
        Send(
            side,
            commands.chooseDiscard,
            { cardInstanceIds: nested.discard },
        );
    }
    assert.deepEqual(Snapshot(restored), Snapshot(combat));
    assert.deepEqual(restored.rng.getCounters(), combat.rng.getCounters());
    const played = {
        type: events.cardPlayed,
        cardInstanceId: nested.instanceId,
    };
    assert.equal(CountOf(combat.eventLog, played), counts.one);
});

// ---- lethal answers ----

test(cases.lethalCounter.title, () =>
{
    const combat = LiveFight();
    GiveCounters(combat);
    combat.enemies[counts.none].hp = cases.lethalCounter.enemyHp;
    Send(combat, commands.endTurn);
    PrimeRolls(combat);
    Answer(combat, CounterOption(combat, counts.none).id);
    assert.equal(combat.result, results.victory);
    assert.equal(combat.pendingReaction, undefined);
    assert.equal(combat.queue.length, counts.none);
    assert.equal(CountOf(combat.eventLog, { type: events.counterTriggered }), counts.one);
    assert.equal(CountOf(combat.eventLog, { type: events.prepared }), counts.one);
    assert.deepEqual(combatSnapshotProblems(Snapshot(combat)), []);
});

test(cases.lethalIncoming.title, () =>
{
    const combat = LiveFight();
    combat.player.hp = cases.lethalIncoming.playerHp;
    Send(combat, commands.reactionsOff);
    PrimeRolls(combat);
    Send(combat, commands.endTurn);
    assert.equal(combat.result, results.defeat);
    assert.equal(PlayerDamage(combat.eventLog).length, counts.one);
    assert.equal(CountOf(combat.eventLog, { type: events.prepared }), counts.one);
    assert.equal(CountOf(combat.eventLog, { type: events.hitStarted }), counts.none);
    assert.equal(CountOf(combat.eventLog, { type: events.moveStarted }), counts.one);
});

test(cases.finalHit.title, () =>
{
    const combat = LiveFight({ effects: [structuredClone(FIXTURE.effects.vulnerable)] });
    GiveCounters(combat);
    combat.enemies[counts.none].hp = cases.finalHit.enemyHp;
    PrimeRolls(combat);
    Send(combat, commands.endTurn);
    Answer(combat);
    Answer(combat);
    PrimeRolls(combat);
    Answer(combat, CounterOption(combat, counts.none).id);
    const status = FIXTURE.effects.vulnerable.status;
    assert.equal(combat.result, results.victory);
    assert.equal(combat.pendingReaction, undefined);
    assert.equal(combat.player.statuses[status], undefined);
    assert.equal(CountOf(combat.eventLog, { type: events.statusApplied, status }), counts.none);
    assert.equal(combat.pendingExpansionActions, counts.none);
    assert.equal(combat.queue.length, counts.none);
    assert.deepEqual(combatSnapshotProblems(Snapshot(combat)), []);
});

function swingBundle()
{
    const { swing } = cases;
    const base = contentBundle.cards.find(card => card.id === swing.baseCardId);
    const card = {
        ...base,
        ...swing.fields,
        id: swing.cardId,
        gradeProfiles: undefined,
        legacyFace: undefined,
        effects: structuredClone(swing.effects),
    };
    const baseTags = Select(contentBundle.tagging, swing.baseTagMatch)
        .filter(row => row.objectId === swing.baseCardId);
    return {
        ...contentBundle,
        cards: [...contentBundle.cards, card],
        tagging: [
            ...contentBundle.tagging,
            ...baseTags.map(row => ({ ...row, objectId: swing.cardId })),
        ],
    };
}

test(cases.swing.title, () =>
{
    const { swing } = cases;
    const combat = LiveFight();
    const profiled = applyGameProfileToContent(swingBundle(), PROFILE);
    combat.registries = bindGameProfileRegistries(createRegistries(profiled), PROFILE);
    const [enemy] = combat.enemies;
    combat.player.hp = swing.playerHp;
    enemy.block = swing.enemyBlock;
    const counter = resolveCombatCard(combat, { cardId: swing.counterCardId });
    const carrier = tacticalCarrier(
        counter,
        { instanceId: swing.counterInstance },
        combat,
        enemy,
    );
    prepareTacticalCard(
        combat,
        enemy,
        combat.player,
        carrier,
        counter.effects,
        {},
    );
    combat.piles.hand = [{
        instanceId: swing.instanceId,
        cardId: swing.cardId,
        upgraded: false,
    }];
    PrimeRolls(combat);
    Send(
        combat,
        commands.playCard,
        {
            cardInstanceId: swing.instanceId,
            targetId: enemy.id,
        },
    );
    assertSwingStopped(combat, enemy);
});

function assertSwingStopped(combat, enemy)
{
    const { swing } = cases;
    const playerHits = {
        type: events.damage,
        sourceId: combat.player.id,
    };
    const swingPlayed = {
        type: events.cardPlayed,
        cardInstanceId: swing.instanceId,
    };
    assert.equal(combat.result, results.defeat);
    assert.equal(combat.player.alive, false);
    assert.equal(CountOf(combat.eventLog, playerHits), counts.one);
    assert.equal(enemy.statuses[swing.status], undefined);
    assert.equal(CountOf(combat.eventLog, swingPlayed), counts.one);
    assert.equal(Select(combat.piles.discard, { instanceId: swing.instanceId }).length, counts.one);
    assert.equal(combat.pendingExpansionActions, counts.none);
    assert.equal(combat.queue.length, counts.none);
    assert.deepEqual(combatSnapshotProblems(Snapshot(combat)), []);
}

// ---- a contact whose target is absent ----

function absentRow(id)
{
    return {
        id,
        contacts: structuredClone(cases.absent.contacts),
    };
}

function absentGroup()
{
    const { absent } = cases;
    return {
        targets: {
            [ids.player]: absentRow(ids.player),
        },
        enemyMoveStart: {
            sourceId: absent.attackerId,
            moveId: fight.enemy.moveId,
        },
        contactSequence: structuredClone(absent.contactSequence),
    };
}

function absentFight()
{
    const { absent } = cases;
    const source = {
        id: absent.attackerId,
        alive: true,
        statuses: {},
    };
    const emitted = [];
    const combat = {
        player: {
            id: ids.player,
            alive: false,
        },
        enemies: [source, {
            id: absent.otherId,
            alive: true,
        }],
        emit: (type, event) => emitted.push({ type, ...event }),
    };
    const group = absentGroup();
    const action = {
        source,
        meta: {
            expansionGroup: group,
        },
    };
    return {
        combat,
        group,
        action,
        emitted,
    };
}

test(cases.absent.title, () =>
{
    const { absent } = cases;
    const {
        combat,
        group,
        action,
        emitted,
    } = absentFight();
    startQueuedEnemy(combat, action);
    assert.deepEqual(emitted, []);
    assert.equal(group.cancelled, false);
    group.targets = { [absent.otherId]: absentRow(absent.otherId) };
    group.contactSequence.index = absent.laterIndex;
    group.payloadStarted = false;
    startQueuedEnemy(combat, action);
    const started = emitted.map(row => [row.type, row.contactIndex]);
    assert.deepEqual(started, [[events.hitStarted, absent.laterIndex]]);
});

test(cases.armed.title, () =>
{
    const combat = LiveFight();
    GiveCounters(combat);
    PrimeRolls(combat);
    Send(
        combat,
        commands.playCard,
        { cardInstanceId: CounterId(counts.none) },
    );
    Send(combat, commands.reactionsOff);
    Send(combat, commands.endTurn);
    assert.equal(combat.pendingReaction, undefined);
    assert.equal(CountOf(combat.eventLog, { type: events.counterTriggered }), counts.one);
    assert.equal(CountOf(combat.eventLog, { type: events.counterConsumed }), counts.one);
});

// ---- forecasts that survive pauses and reloads ----

function lastPrepared(combat)
{
    return combat.eventLog.findLast(event => event.type === events.prepared);
}

function stateDigest(combat)
{
    return JSON.stringify({
        player: combat.player,
        enemies: combat.enemies,
        events: combat.eventLog,
        counters: combat.rng.getCounters(),
    });
}

function assertShownContact(
    combat,
    id,
    hit,
)
{
    const before = stateDigest(combat);
    const shown = projectCombatIntent(combat, id);
    assert.equal(stateDigest(combat), before);
    assert.equal(shown.damageScope, scopes.contact);
    assert.equal(shown.hits, counts.one);
    assert.equal(shown.contactIndex, hit);
    assert.equal(shown.contactCount, hitCount);
    return shown;
}

function applyReceipts(
    entities,
    id,
    receipts,
)
{
    for (const event of receipts)
    {
        applyCombatIntentReceipt(entities, event);
        const completed = event.type === events.damage && event.sourceId === id;
        if (completed)
        {
            assert.equal(
                entities[id].intentPreview.damage,
                undefined,
                messages.noForecast,
            );
        }
    }
}

function landContact(
    restored,
    id,
    totals,
)
{
    const start = restored.eventLog.length;
    PrimeRolls(restored);
    Answer(restored);
    const landed = restored.eventLog.slice(start);
    const damage = landed.find(event => event.type === events.damage && event.sourceId === id);
    totals.loss += damage.amount - damage.blocked;
    totals.raw += damage.damageReceipt.hits[counts.none].incoming;
    return {
        landed,
        damage,
    };
}

function forecastHit(
    combat,
    hit,
    entities,
    totals,
)
{
    const id = combat.enemies[counts.none].id;
    assert.ok(combat.pendingReaction);
    const shown = assertShownContact(
        combat,
        id,
        hit,
    );
    const prepared = lastPrepared(combat);
    assert.deepEqual(
        shown.projectedDamage,
        prepared.intentPreview.projectedDamage,
        messages.sameMath,
    );
    const restored = RestoreFrom(combat, Snapshot(combat));
    assert.deepEqual(projectCombatIntent(restored, id), shown);
    const { landed, damage } = landContact(
        restored,
        id,
        totals,
    );
    assert.equal(
        damage.hpLoss,
        shown.projectedDamage.max,
        messages.hpLands,
    );
    applyReceipts(
        entities,
        id,
        [prepared, ...landed],
    );
    return restored;
}

function forecastFight()
{
    const { forecast } = cases;
    const combat = LiveFight({ damage: forecast.damage });
    GiveCounters(combat);
    combat.player.block = forecast.block;
    const [enemy] = combat.enemies;
    enemy.intent.damage = forecast.damage;
    enemy.intent.hits = hitCount;
    return combat;
}

test(cases.forecast.title, () =>
{
    const { forecast } = cases;
    const combat = forecastFight();
    const [enemy] = combat.enemies;
    const whole = projectCombatIntent(combat, enemy.id);
    const entities = {
        [enemy.id]: {
            kind: ids.enemyKind,
            intentPreview: projectCombatIntent(combat, enemy.id),
        },
    };
    PrimeRolls(combat);
    Send(combat, commands.endTurn);
    const totals = { loss: counts.none, raw: counts.none };
    Steps(hitCount).reduce((current, hit) =>
        forecastHit(
            current,
            hit,
            entities,
            totals,
        ), combat);
    const raw = forecast.damage * hitCount;
    assert.equal(
        totals.raw,
        raw,
        messages.threeContacts,
    );
    assert.equal(
        totals.loss,
        whole.projectedDamage.max,
        messages.wholeForecast,
    );
    assert.equal(
        totals.loss,
        raw - forecast.block,
        messages.blockCuts,
    );
});

test(cases.poise.title, () =>
{
    const { poise } = cases;
    const combat = LiveFight({ damage: poise.damage });
    GiveCounters(combat);
    combat.player.persistentPoise = structuredClone(poise.pool);
    const id = combat.enemies[counts.none].id;
    Send(combat, commands.endTurn);
    assert.ok(combat.pendingReaction);
    const shown = projectCombatIntent(combat, id);
    assert.ok(shown.projectedPoise.max > counts.none, messages.takesPoise);
    const prepared = lastPrepared(combat);
    assert.equal(Object.hasOwn(prepared.intentPreview, fight.fields.projectedPoise), false);
    const entities = {
        [id]: {
            kind: ids.enemyKind,
        },
    };
    applyCombatIntentReceipt(entities, prepared);
    assert.deepEqual({ ...entities[id].intentPreview }.projectedPoise, shown.projectedPoise);
    const saved = Snapshot(combat);
    assert.equal(
        Object.hasOwn(saved.pendingReaction.intentPreview, fight.fields.projectedPoise),
        false,
    );
    const restored = RestoreFrom(combat, saved);
    assert.deepEqual(projectCombatIntent(restored, id), shown);
});

// ---- intent playback receipts ----

function resolveReceipt(receipt, previews)
{
    const { previewRef, ...rest } = receipt;
    return previewRef === undefined
        ? rest
        : {
            ...rest,
            intentPreview: previews[previewRef],
        };
}

function checkExpectation(
    entities,
    previews,
    expectation,
)
{
    const preview = entities[expectation.entity].intentPreview;
    if (expectation.preview !== undefined)
    {
        assert.equal(
            preview,
            previews[expectation.preview],
            expectation.message,
        );
        return;
    }
    assert.equal(
        preview[expectation.field],
        expectation.value,
        expectation.message,
    );
}

function runPlaybackStep(
    entities,
    previews,
    step,
)
{
    if (step.reset)
    {
        entities[step.reset.entity].intentPreview = previews[step.reset.preview];
    }
    for (const receipt of step.apply ?? [])
    {
        applyCombatIntentReceipt(entities, resolveReceipt(receipt, previews));
    }
    for (const expectation of step.expect ?? [])
    {
        checkExpectation(
            entities,
            previews,
            expectation,
        );
    }
}

test(cases.playback.title, () =>
{
    const { playback } = cases;
    const previews = structuredClone(playback.previews);
    const entities = {};
    for (const [id, previewName] of Object.entries(playback.entities))
    {
        entities[id] = {
            kind: ids.enemyKind,
            intentPreview: previews[previewName],
        };
    }
    for (const step of playback.steps)
    {
        runPlaybackStep(
            entities,
            previews,
            step,
        );
    }
});

// ---- pricing an armed Counter ----

test(cases.priced.title, () =>
{
    const { priced } = cases;
    const combat = LiveFight({ damage: priced.damage });
    GiveCounters(combat);
    PrimeRolls(combat);
    WithDefenseMitigation(combat);
    Send(
        combat,
        commands.playCard,
        { cardInstanceId: CounterId(counts.none) },
    );
    const [enemy] = combat.enemies;
    combat.player.block = counts.none;
    enemy.hp = priced.enemyHp;
    enemy.maxHp = priced.enemyHp;
    enemy.actorIntentRevealed = true;
    const before = projectCombatIntent(combat, enemy.id);
    assert.ok(before.projectedDamage, JSON.stringify({ before, intent: enemy.intent }));
    Send(combat, commands.endTurn);
    const first = projectCombatIntent(combat, enemy.id);
    const trace = {
        first,
        before,
        pending: combat.pendingReaction,
        events: combat.eventLog.slice(priced.logTail),
    };
    assert.ok(first.projectedDamage, JSON.stringify(trace));
    assertPriced(
        combat,
        enemy,
        before,
        first,
    );
});

function assertPriced(
    combat,
    enemy,
    before,
    first,
)
{
    const { priced } = cases;
    const initialHp = combat.player.hp;
    const start = combat.eventLog.length;
    while (combat.pendingReaction)
    {
        PrimeRolls(combat);
        Answer(combat);
    }
    const dealt = { type: events.damage, sourceId: enemy.id };
    const actual = Select(combat.eventLog.slice(start), dealt);
    assert.equal(
        actual[counts.none].damageReceipt.hits[counts.none].incoming,
        priced.incoming,
        messages.cutByStance,
    );
    assert.equal(
        first.projectedDamage.max,
        actual[counts.none].hpLoss,
        messages.contactShows,
    );
    assert.equal(
        before.projectedDamage.max,
        initialHp - combat.player.hp,
        messages.actionShows,
    );
}

// ---- pooled and paired enemies ----

test(cases.pooled.title, () =>
{
    const { pooled } = cases;
    const combat = LiveFight({ enemyIds: pooled.enemyIds });
    GiveCounters(combat);
    const [first, second] = combat.enemies;
    second.intent = structuredClone(first.intent);
    Object.assign(
        second,
        structuredClone(fight.enemy.pool),
        { actorIntentRevealed: true },
    );
    PrimeRolls(combat);
    Send(combat, commands.endTurn);
    answerEveryHit(combat);
    assert.equal(combat.pendingReaction.sourceId, second.id);
    assert.equal(
        projectCombatIntent(combat, first.id).damage,
        undefined,
        messages.noRepeat,
    );
    assert.equal(projectCombatIntent(combat, second.id).contactIndex, counts.none);
    assertPooledFollowUp();
});

function answerEveryHit(combat)
{
    for (const hit of Steps(hitCount))
    {
        PrimeRolls(combat);
        Answer(combat);
    }
}

function assertPooledFollowUp()
{
    const { pooled } = cases;
    const combat = LiveFight();
    GiveCounters(combat);
    const [enemy] = combat.enemies;
    Object.assign(enemy, structuredClone(pooled.enemy));
    PrimeRolls(combat);
    Send(combat, commands.endTurn);
    answerEveryHit(combat);
    assert.ok(combat.pendingReaction);
    const follow = projectCombatIntent(combat, enemy.id);
    assert.equal(
        follow.contactIndex,
        counts.none,
        messages.successorFirst,
    );
    assert.equal(follow.moveId, fight.enemy.moveId);
    assert.equal(follow.hits, counts.one);
    assert.equal(
        enemy.intent.resolved,
        undefined,
        messages.successorReplaces,
    );
}
